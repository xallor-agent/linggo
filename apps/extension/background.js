/**
 * Linggo BestEffort bridge — service worker orchestration only.
 *
 * Platform login / deliver live under `platforms/`.
 * Formatting (MD→HTML / Mermaid) is done by `@linggo/formatter` before claim.
 */

import {
  checkAllAuth,
  checkPlatformAuth,
  deliverablePlatformIds,
  ensureAllTransports,
  getPlatform,
  listUiMeta,
} from "./platforms/registry.js";
import {
  DEFAULT_API_CANDIDATES,
  discoverLinggoApiBase,
  probeLinggoStatus,
} from "./platforms/shared/linggo-api.js";

const DEFAULT_API = "http://127.0.0.1:5173";
const ALARM = "linggo-tick";
const VERSION = "0.7.16";

/** Open UI in the browser side panel when the toolbar icon is clicked. */
if (chrome.sidePanel?.setPanelBehavior) {
  void chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.warn("[linggo] sidePanel behavior", err));
}

void ensureAllTransports();
chrome.runtime.onInstalled?.addListener(() => {
  void ensureAllTransports();
});
chrome.runtime.onStartup?.addListener(() => {
  void ensureAllTransports();
});

async function getApiBase() {
  const { apiBase } = await chrome.storage.local.get(["apiBase"]);
  return (apiBase || DEFAULT_API).replace(/\/$/, "");
}

/** Prefer saved apiBase; if unreachable, try common local ports and persist the winner. */
async function resolveApiBase({ forceDiscover = false } = {}) {
  const saved = await getApiBase();
  const normalized = await discoverLinggoApiBase({
    saved,
    candidates: [...DEFAULT_API_CANDIDATES],
    forceDiscover,
  });
  if (normalized !== saved) {
    await chrome.storage.local.set({ apiBase: normalized });
  }
  await probeLinggoStatus(normalized);
  return normalized;
}

async function api(path, options = {}) {
  const base = await getApiBase();
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    throw new Error(json?.error || `API ${res.status}: ${text.slice(0, 160)}`);
  }
  return json;
}

async function publishJob(job) {
  const platform = getPlatform(job.platform);
  if (!platform?.deliver) {
    throw new Error(`unsupported platform in extension: ${job.platform}`);
  }
  return platform.deliver(job);
}

/**
 * Best-effort complete so a down API does not leave the job stuck in claimed forever.
 */
async function completeJob(payload) {
  try {
    await api("/api/extension/complete", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return true;
  } catch (err) {
    console.error("[linggo] complete failed", err);
    return false;
  }
}

/**
 * Heartbeat only — marks extension as connected on the Linggo side.
 */
async function connect() {
  try {
    await resolveApiBase({ forceDiscover: true });
    await api("/api/extension/heartbeat", {
      method: "POST",
      body: JSON.stringify({
        version: VERSION,
        platforms: deliverablePlatformIds(),
      }),
    });
    const at = new Date().toISOString();
    await chrome.storage.local.set({
      lastTickAt: at,
      lastError: null,
      lastConnectAt: at,
    });
    return { ok: true, apiBase: await getApiBase() };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[linggo] connect", message);
    await chrome.storage.local.set({
      lastTickAt: new Date().toISOString(),
      lastError: message,
    });
    return { ok: false, error: message, apiBase: await getApiBase() };
  }
}

async function tick({ claim = true } = {}) {
  try {
    await resolveApiBase({ forceDiscover: true });
    await api("/api/extension/heartbeat", {
      method: "POST",
      body: JSON.stringify({
        version: VERSION,
        platforms: deliverablePlatformIds(),
      }),
    });

    if (!claim) {
      const at = new Date().toISOString();
      await chrome.storage.local.set({
        lastTickAt: at,
        lastError: null,
        lastResult: "connected",
      });
      return { ok: true, connected: true, claimed: 0, result: "connected" };
    }

    const { jobs } = await api("/api/extension/claim", {
      method: "POST",
      body: JSON.stringify({ limit: 2 }),
    });

    if (!jobs?.length) {
      await chrome.storage.local.set({
        lastTickAt: new Date().toISOString(),
        lastError: null,
        lastResult: "idle",
      });
      return { ok: true, connected: true, claimed: 0, result: "idle" };
    }

    let lastResult = "idle";
    let lastPublishError = null;
    for (const job of jobs) {
      try {
        const result = await publishJob(job);
        const completed = await completeJob({
          jobId: job.jobId,
          outboxId: job.outboxId,
          ok: true,
          externalId: result.externalId,
          draftUrl: result.articleUrl || result.draftUrl,
          published: Boolean(result.published),
        });
        const mode = job.deliveryMode === "draft" ? "draft" : "publish";
        lastResult = `${mode} ${job.platform} ${result.externalId}`;
        if (!completed) {
          lastPublishError = "投递成功但回报 Linggo 失败，请检查 API 后重试";
          lastResult = "failed";
        }
        await chrome.storage.local.set({
          lastTickAt: new Date().toISOString(),
          lastError: completed ? null : lastPublishError,
          lastResult,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        lastPublishError = message;
        lastResult = "failed";
        const completed = await completeJob({
          jobId: job.jobId,
          outboxId: job.outboxId,
          ok: false,
          error: message,
        });
        const storeError = completed
          ? message
          : `${message}（且回报 Linggo 失败）`;
        await chrome.storage.local.set({
          lastTickAt: new Date().toISOString(),
          lastError: storeError,
          lastResult: "failed",
        });
      }
    }
    if (lastPublishError) {
      return {
        ok: false,
        connected: true,
        claimed: jobs.length,
        result: lastResult,
        error: lastPublishError,
      };
    }
    return {
      ok: true,
      connected: true,
      claimed: jobs.length,
      result: lastResult,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[linggo]", message);
    await chrome.storage.local.set({
      lastTickAt: new Date().toISOString(),
      lastError: message,
    });
    return { ok: false, connected: false, claimed: 0, error: message };
  }
}

function ensureSidePanel() {
  if (!chrome.sidePanel?.setOptions) return;
  void chrome.sidePanel
    .setOptions({ path: "popup.html", enabled: true })
    .catch((err) => console.warn("[linggo] sidePanel options", err));
}

chrome.runtime.onInstalled.addListener(() => {
  ensureSidePanel();
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
});

chrome.runtime.onStartup?.addListener?.(() => {
  ensureSidePanel();
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
});

ensureSidePanel();

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) void tick();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "connect-now") {
    void connect().then(sendResponse);
    return true;
  }
  if (msg?.type === "tick-now") {
    void tick({ claim: msg.claim !== false }).then(sendResponse);
    return true;
  }
  if (msg?.type === "list-platforms") {
    sendResponse({ platforms: listUiMeta() });
    return false;
  }
  if (msg?.type === "check-auth-all") {
    void checkAllAuth().then((states) => sendResponse({ ok: true, states }));
    return true;
  }
  if (msg?.type === "check-platform") {
    void checkPlatformAuth(msg.platformId)
      .then((state) => sendResponse({ ok: true, state }))
      .catch((err) =>
        sendResponse({
          ok: false,
          state: {
            kind: "need_login",
            error: err instanceof Error ? err.message : String(err),
          },
        }),
      );
    return true;
  }
  if (msg?.type === "get-status") {
    void chrome.storage.local
      .get(["apiBase", "lastTickAt", "lastError", "lastResult", "lastConnectAt"])
      .then(sendResponse);
    return true;
  }
  if (msg?.type === "set-api") {
    void chrome.storage.local.set({ apiBase: msg.apiBase }).then(() => sendResponse({ ok: true }));
    return true;
  }
});

void connect().then((r) => {
  if (r.ok) void tick({ claim: true });
});
