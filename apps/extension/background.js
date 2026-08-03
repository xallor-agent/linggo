/**
 * linggo BestEffort bridge — thin transport only.
 *
 * Responsibilities:
 * - check platform login (cookies)
 * - claim pre-formatted contentHtml from Linggo
 * - upload data:/non-zhimg images to Zhihu CDN (transport rewrite)
 * - PATCH draft / optional publish → complete
 *
 * NOT responsible for MD→HTML or Mermaid rendering
 * (done by `@linggo/formatter` before claim).
 */

const DEFAULT_API = "http://127.0.0.1:5173";
const API_CANDIDATES = [
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "http://127.0.0.1:3000",
  "http://localhost:3000",
];
const ALARM = "linggo-tick";
const VERSION = "0.3.6";

async function getApiBase() {
  const { apiBase } = await chrome.storage.local.get(["apiBase"]);
  return (apiBase || DEFAULT_API).replace(/\/$/, "");
}

async function probeBase(base) {
  const url = `${base.replace(/\/$/, "")}/api/extension/status`;
  const res = await fetch(url, { method: "GET" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json().catch(() => ({}));
}

/** Prefer saved apiBase; if unreachable, try common local ports and persist the winner. */
async function resolveApiBase({ forceDiscover = false } = {}) {
  const saved = await getApiBase();
  const ordered = [
    saved,
    ...API_CANDIDATES.filter((c) => c.replace(/\/$/, "") !== saved),
  ];
  const list = forceDiscover ? ordered : [saved, ...ordered.slice(1)];
  let lastError = "无法连接 Linggo API";
  for (const candidate of list) {
    try {
      await probeBase(candidate);
      const normalized = candidate.replace(/\/$/, "");
      if (normalized !== saved) {
        await chrome.storage.local.set({ apiBase: normalized });
      }
      return normalized;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(
    `无法连接 Linggo（已试 ${list.join("、")}）。请先 pnpm dev，或点刷新重试。原错误：${lastError}`,
  );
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

/** Upload a data: / blob image to Zhihu CDN; returns zhimg URL. */
async function uploadZhihuImageBlob(blob, filename = "diagram.png") {
  const form = new FormData();
  form.append("source", "article");
  form.append("url", "");
  form.append("picture", blob, filename);

  const res = await fetch("https://zhuanlan.zhihu.com/api/uploaded_images", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json, text/plain, */*",
      "x-requested-with": "fetch",
      Origin: "https://zhuanlan.zhihu.com",
      Referer: "https://zhuanlan.zhihu.com/write",
    },
    body: form,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`image upload ${res.status}: ${text.slice(0, 160)}`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`image upload: bad JSON ${text.slice(0, 80)}`);
  }
  const src = data.src || data.url || data.data?.src;
  if (!src) throw new Error("image upload: missing src");
  return String(src);
}

/**
 * Rewrite data:image… and non-zhimg http(s) imgs onto Zhihu CDN.
 * Formatting already done by Linggo; this is CDN transport only.
 */
async function materializeZhihuImages(html) {
  const re = /(<img\b[^>]*?\bsrc=")([^"]+)(")/gi;
  const found = [...html.matchAll(re)];
  if (!found.length) return html;

  const cache = new Map();
  let out = html;
  let i = 0;
  for (const m of found) {
    const full = m[0];
    const prefix = m[1];
    const src = m[2];
    const suffix = m[3];
    if (!src) continue;
    if (/zhimg\.com/i.test(src)) continue;
    // Zhihu equation endpoint — already hosted; do not re-upload
    if (/zhihu\.com\/equation/i.test(src)) continue;
    if (!(src.startsWith("data:image/") || /^https?:\/\//i.test(src))) continue;

    let cdn = cache.get(src);
    if (!cdn) {
      try {
        let blob;
        let name = `linggo-${Date.now()}-${i}.png`;
        if (src.startsWith("data:image/")) {
          blob = await fetch(src).then((r) => r.blob());
          if (src.startsWith("data:image/svg+xml")) name = name.replace(/\.png$/, ".svg");
        } else {
          const r = await fetch(src, { credentials: "omit" });
          if (!r.ok) throw new Error(`fetch image ${r.status}`);
          blob = await r.blob();
        }
        cdn = await uploadZhihuImageBlob(blob, name);
        cache.set(src, cdn);
      } catch (err) {
        console.warn("[linggo-ext] image materialize failed", src.slice(0, 48), err);
        continue;
      }
    }
    out = out.replace(full, `${prefix}${cdn}${suffix}`);
    i += 1;
  }
  return out;
}

/** Create draft + write HTML content. Returns draft id and editor URL. */
async function createZhihuDraft(title, contentHtml) {
  const html = await materializeZhihuImages(contentHtml);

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
    body: JSON.stringify({ title, content: html }),
  });
  if (!patchRes.ok) {
    const t = await patchRes.text();
    throw new Error(`update draft ${patchRes.status}: ${t.slice(0, 200)}`);
  }

  return {
    externalId: draftId,
    draftUrl: `https://zhuanlan.zhihu.com/p/${draftId}/edit`,
    articleUrl: `https://zhuanlan.zhihu.com/p/${draftId}/edit`,
    published: false,
  };
}

/** Create draft, write content, then publish publicly. */
async function createAndPublishZhihu(title, contentHtml) {
  const draft = await createZhihuDraft(title, contentHtml);
  const draftId = draft.externalId;

  const publishRes = await fetch(`https://zhuanlan.zhihu.com/api/articles/${draftId}/publish`, {
    method: "PUT",
    credentials: "include",
    headers: zhihuHeaders(),
    body: JSON.stringify({}),
  });
  if (!publishRes.ok) {
    const t = await publishRes.text();
    throw new Error(
      `publish ${publishRes.status}: ${t.slice(0, 220)}（草稿已创建 ${draftId}，可打开编辑页补话题后发布）`,
    );
  }

  const articleUrl = `https://zhuanlan.zhihu.com/p/${draftId}`;
  return {
    externalId: draftId,
    draftUrl: articleUrl,
    articleUrl,
    published: true,
  };
}

async function publishJob(job) {
  if (job.platform !== "zhihu") {
    throw new Error(`unsupported platform in extension: ${job.platform}`);
  }
  const auth = await checkZhihuAuth();
  if (!auth.ok) throw new Error(auth.error);
  const mode = job.deliveryMode === "draft" ? "draft" : "publish";
  if (mode === "draft") {
    return createZhihuDraft(job.title, job.contentHtml);
  }
  return createAndPublishZhihu(job.title, job.contentHtml);
}

/**
 * Heartbeat only — marks extension as connected on the Linggo side.
 * Discovers a working local API base when the saved one is down.
 */
async function connect() {
  try {
    await resolveApiBase({ forceDiscover: true });
    await api("/api/extension/heartbeat", {
      method: "POST",
      body: JSON.stringify({ version: VERSION, platforms: ["zhihu"] }),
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
      body: JSON.stringify({ version: VERSION, platforms: ["zhihu"] }),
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
        await api("/api/extension/complete", {
          method: "POST",
          body: JSON.stringify({
            jobId: job.jobId,
            outboxId: job.outboxId,
            ok: true,
            externalId: result.externalId,
            draftUrl: result.articleUrl || result.draftUrl,
            published: Boolean(result.published),
          }),
        });
        const mode = job.deliveryMode === "draft" ? "draft" : "publish";
        lastResult = `${mode} ${job.platform} ${result.externalId}`;
        await chrome.storage.local.set({
          lastTickAt: new Date().toISOString(),
          lastError: null,
          lastResult,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        lastPublishError = message;
        lastResult = "failed";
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

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
});

chrome.runtime.onStartup?.addListener?.(() => {
  chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
});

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
  if (msg?.type === "check-zhihu") {
    void checkZhihuAuth().then(sendResponse);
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
