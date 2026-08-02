/**
 * linggo BestEffort bridge — clean-room Zhihu draft client.
 * Protocol: zhuanlan drafts create + PATCH (same public endpoints as browser editor).
 * No GPL source vendored from Wechatsync.
 */

const DEFAULT_API = "http://127.0.0.1:3000";
const ALARM = "linggo-tick";
const VERSION = "0.1.0";

async function getApiBase() {
  const { apiBase } = await chrome.storage.local.get(["apiBase"]);
  return (apiBase || DEFAULT_API).replace(/\/$/, "");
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

function zhihuHeaders() {
  return {
    "Content-Type": "application/json",
    Accept: "application/json, text/plain, */*",
    "x-requested-with": "fetch",
    Origin: "https://zhuanlan.zhihu.com",
    Referer: "https://zhuanlan.zhihu.com/write",
  };
}

async function checkZhihuAuth() {
  const res = await fetch("https://www.zhihu.com/api/v4/me", {
    method: "GET",
    credentials: "include",
    headers: zhihuHeaders(),
  });
  if (!res.ok) return { ok: false, error: `auth HTTP ${res.status}` };
  const data = await res.json();
  if (!data?.id) return { ok: false, error: "not logged in — open zhihu.com and sign in" };
  return { ok: true, name: data.name, id: data.id };
}

async function createZhihuDraft(title, contentHtml) {
  const createRes = await fetch("https://zhuanlan.zhihu.com/api/articles/drafts", {
    method: "POST",
    credentials: "include",
    headers: zhihuHeaders(),
    body: JSON.stringify({ title, content: "", delta_time: 0 }),
  });
  const createText = await createRes.text();
  if (!createRes.ok) {
    throw new Error(`create draft ${createRes.status}: ${createText.slice(0, 200)}`);
  }
  const created = JSON.parse(createText);
  const draftId = created.id != null ? String(created.id) : "";
  if (!draftId) throw new Error("create draft: missing id");

  const patchRes = await fetch(`https://zhuanlan.zhihu.com/api/articles/${draftId}/draft`, {
    method: "PATCH",
    credentials: "include",
    headers: zhihuHeaders(),
    body: JSON.stringify({ title, content: contentHtml }),
  });
  if (!patchRes.ok) {
    const t = await patchRes.text();
    throw new Error(`update draft ${patchRes.status}: ${t.slice(0, 200)}`);
  }

  return {
    externalId: draftId,
    draftUrl: `https://zhuanlan.zhihu.com/p/${draftId}/edit`,
  };
}

async function publishJob(job) {
  if (job.platform !== "zhihu") {
    throw new Error(`unsupported platform in extension: ${job.platform}`);
  }
  const auth = await checkZhihuAuth();
  if (!auth.ok) throw new Error(auth.error);
  return createZhihuDraft(job.title, job.contentHtml);
}

async function tick() {
  try {
    await api("/api/extension/heartbeat", {
      method: "POST",
      body: JSON.stringify({ version: VERSION, platforms: ["zhihu"] }),
    });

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
      return;
    }

    for (const job of jobs) {
      try {
        const result = await publishJob(job);
        await api("/api/extension/complete", {
          method: "POST",
          body: JSON.stringify({
            jobId: job.jobId,
            outboxId: job.outboxId,
            ok: true,
            externalId: result.externalId,
            draftUrl: result.draftUrl,
          }),
        });
        await chrome.storage.local.set({
          lastTickAt: new Date().toISOString(),
          lastError: null,
          lastResult: `drafted ${job.platform} ${result.externalId}`,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await api("/api/extension/complete", {
          method: "POST",
          body: JSON.stringify({
            jobId: job.jobId,
            outboxId: job.outboxId,
            ok: false,
            error: message,
          }),
        });
        await chrome.storage.local.set({
          lastTickAt: new Date().toISOString(),
          lastError: message,
          lastResult: "failed",
        });
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[linggo]", message);
    await chrome.storage.local.set({
      lastTickAt: new Date().toISOString(),
      lastError: message,
    });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  // Unpacked extensions allow sub-minute alarms (Chrome 120+); store builds may clamp to 1m.
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
});

chrome.runtime.onStartup?.addListener?.(() => {
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) void tick();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "tick-now") {
    void tick().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg?.type === "check-zhihu") {
    void checkZhihuAuth().then(sendResponse);
    return true;
  }
  if (msg?.type === "get-status") {
    void chrome.storage.local.get(["apiBase", "lastTickAt", "lastError", "lastResult"]).then(sendResponse);
    return true;
  }
  if (msg?.type === "set-api") {
    void chrome.storage.local.set({ apiBase: msg.apiBase }).then(() => sendResponse({ ok: true }));
    return true;
  }
});

void tick();
