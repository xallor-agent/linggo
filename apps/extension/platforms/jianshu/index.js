/**
 * 简书 BestEffort — clean-room from Wechatsync old JianShuAdapter.
 *
 * - Auth: GET www.jianshu.com/settings/basic.json
 * - Draft: POST /author/notes → PUT /author/notes/{id} with HTML content
 * - Notebook: prefer job.taxonomy (S5a); else notebooks[0] + honest warning
 * - Publish: community old driver has no publicize API → publish mode creates draft
 *   then fails with guidance to finish in writer (honest; do not invent endpoints).
 */

import { assertDeliverSession } from "../shared/deliver-session.js";

/** @type {import('../types.js').PlatformAdapter} */
export const jianshu = {
  id: "jianshu",
  name: "简书",
  color: "#ea6f5a",
  loginUrl: "https://www.jianshu.com/sign_in",
  authMode: "browser",
  /** Community public driver is draft-only; publish capability omitted. */
  capabilities: ["detect", "draft"],
  features: { taxonomy: true },
  hostPermissions: [
    "https://www.jianshu.com/*",
    "https://upload.jianshu.io/*",
    "https://upload.qiniup.com/*",
  ],

  async checkAuth() {
    return probeJianshuSettings();
  },

  /** Same settings probe — deliver stays clear of future sidebar enrichments. */
  async checkSession() {
    return probeJianshuSettings();
  },

  async deliver(job) {
    await assertDeliverSession(this);

    // Last-line defense: claim/SW should already degrade publish→draft via capabilities.
    if (job.deliveryMode !== "draft") {
      throw new Error(
        "简书社区公开驱动仅支持草稿。请在设置将 BestEffort 改为「发送到编辑区」，或在 Writer 手动发布。",
      );
    }

    const html = String(job.contentHtml || "").trim();
    if (!html) {
      throw new Error("jianshu deliver requires contentHtml from Linggo claim");
    }

    const resolved = await resolveJianshuNotebookId(job.taxonomy);
    const notebookId = resolved.notebookId;
    /** @type {string[]} */
    const warnings = [...resolved.warnings];

    const created = await fetchJson("https://www.jianshu.com/author/notes", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        at_bottom: false,
        notebook_id: notebookId,
        title: job.title,
      }),
    });
    const noteId = created?.id;
    if (!noteId) throw new Error("jianshu create note: missing id");

    const notes = await fetchJson(
      `https://www.jianshu.com/author/notebooks/${notebookId}/notes`,
    );
    const current = Array.isArray(notes) ? notes.find((n) => String(n.id) === String(noteId)) : null;
    const autosave = Number(current?.autosave_control ?? 0) + 1;

    await fetchJson(`https://www.jianshu.com/author/notes/${noteId}`, {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: noteId,
        title: job.title,
        content: html,
        autosave_control: autosave,
      }),
    });

    const draftUrl = `https://www.jianshu.com/writer#/notebooks/${notebookId}/notes/${noteId}`;

    return {
      externalId: String(noteId),
      draftUrl,
      articleUrl: draftUrl,
      published: false,
      warnings: warnings.length ? warnings : undefined,
    };
  },
};

/** @returns {Promise<import('../types.js').AuthResult>} */
async function probeJianshuSettings() {
  const res = await fetch("https://www.jianshu.com/settings/basic.json", {
    method: "GET",
    credentials: "include",
    headers: {
      Accept: "application/json",
    },
  });
  if (!res.ok) return { ok: false, error: `auth HTTP ${res.status}` };
  const data = await res.json().catch(() => null);
  const nickname = data?.data?.nickname;
  if (!nickname) return { ok: false, error: "not logged in — open jianshu.com and sign in" };
  const avatar = String(data?.data?.avatar || "");
  const uid = avatar.split("/")[5] || nickname;
  return { ok: true, name: String(nickname), id: String(uid) };
}

/**
 * Prefer pre-resolved taxonomy; else first notebook + honest tip (S5a).
 * @param {import('../types.js').DeliveryTaxonomy | undefined} taxonomy
 * @returns {Promise<{ notebookId: string | number, warnings: string[] }>}
 */
export async function resolveJianshuNotebookId(taxonomy) {
  const fromJob =
    taxonomy?.extra?.notebookId ??
    taxonomy?.columnIds?.[0] ??
    taxonomy?.categoryId;
  if (fromJob != null && String(fromJob).trim()) {
    return { notebookId: fromJob, warnings: [] };
  }

  const notebooks = await fetchJson("https://www.jianshu.com/author/notebooks");
  if (!Array.isArray(notebooks) || !notebooks[0]?.id) {
    throw new Error("jianshu: no notebook (请先在简书创建文集)");
  }
  return {
    notebookId: notebooks[0].id,
    warnings: ["未指定文集，已写入默认文集（列表第一项）；可在项目设置粘贴文集 ID"],
  };
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    credentials: "include",
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`jianshu non-JSON (${res.status}): ${text.slice(0, 160)}`);
  }
  if (!res.ok) {
    const msg = json?.error?.[0]?.message || json?.message || text.slice(0, 120);
    throw new Error(`jianshu HTTP ${res.status}: ${msg}`);
  }
  return json;
}
