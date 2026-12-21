/**
 * Zhihu BestEffort adapter — login probe + draft/publish transport.
 * Formatting (MD→HTML / Mermaid) is done by Linggo before claim.
 * Images: MediaProvider `zhihu-images` (not inlined upload logic).
 */

import { assertDeliverSession } from "../shared/deliver-session.js";
import { prepareDeliverMedia } from "../shared/deliver-prepare.js";
import { DELIVER_FETCH_TIMEOUT_MS, fetchJsonWithCreds } from "../shared/probe.js";
import { zhihuEditorCommand } from "./editor.js";

/** @type {import('../types.js').PlatformAdapter} */
export const zhihu = {
  id: "zhihu",
  name: "知乎",
  color: "#0066ff",
  loginUrl: "https://www.zhihu.com/signin",
  authMode: "browser",
  capabilities: ["detect", "draft", "publish"],
  mediaProviderId: "zhihu-images",
  manualImport: {
    command: zhihuEditorCommand,
    formats: { richtext: "draft-html" },
  },
  hostPermissions: [
    "https://www.zhihu.com/*",
    "https://zhuanlan.zhihu.com/*",
    "https://api.zhihu.com/*",
  ],

  async checkAuth() {
    return probeZhihuMe();
  },

  /** Same cheap /me probe — keep deliver off any future sidebar enrichments. */
  async checkSession() {
    return probeZhihuMe({ timeoutMs: DELIVER_FETCH_TIMEOUT_MS });
  },

  async deliver(job) {
    await assertDeliverSession(this);
    const mode = job.deliveryMode === "draft" ? "draft" : "publish";
    const media = await prepareDeliverMedia(this, {
      html: job.contentHtml,
    });
    const html = String(media.html ?? job.contentHtml ?? "");
    if (mode === "draft") {
      return createZhihuDraft(job.title, html, media.warnings);
    }
    return createAndPublishZhihu(job.title, html, media.warnings);
  },
};

/**
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<import('../types.js').AuthResult>}
 */
async function probeZhihuMe(opts = {}) {
  const { ok, status, json } = await fetchJsonWithCreds("https://www.zhihu.com/api/v4/me", {
    headers: zhihuHeaders(),
    ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}),
  });
  if (!ok) return { ok: false, error: `auth HTTP ${status}` };
  if (!json?.id) {
    return { ok: false, error: "not logged in — open zhihu.com and sign in" };
  }
  return { ok: true, name: json.name, id: String(json.id) };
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

async function createZhihuDraft(title, html, warnings = []) {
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
    warnings: warnings.length ? warnings : undefined,
  };
}

async function createAndPublishZhihu(title, html, warnings = []) {
  const draft = await createZhihuDraft(title, html, warnings);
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
    warnings: draft.warnings,
  };
}
