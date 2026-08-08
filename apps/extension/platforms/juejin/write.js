/**
 * Juejin write helpers — CSRF, brief, create draft, publish.
 */

import { JUEJIN_SITE_ORIGIN, juejinApiUrl } from "./constants.js";
import { formatJuejinWriteError } from "./errors.js";

/**
 * Parse x-ware-csrf-token header (comma-separated; community uses 2nd segment).
 * @param {string | null | undefined} wareToken
 * @returns {string}
 */
export function parseJuejinCsrfWareToken(wareToken) {
  const raw = String(wareToken || "").trim();
  if (!raw) throw new Error("掘金 CSRF 缺失（x-ware-csrf-token），请重试或重新登录");
  const parts = raw.split(",");
  if (parts.length < 2 || !String(parts[1] || "").trim()) {
    throw new Error("掘金 CSRF 无效，请重试或重新登录");
  }
  return String(parts[1]).trim();
}

/**
 * Community publish prefers brief ≈ 50–100 chars.
 * @param {string} markdown
 * @param {string} [title]
 */
export function makeJuejinBrief(markdown, title) {
  const text = String(markdown)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/[#>*_`~\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let brief = (text || title || "分享").slice(0, 100);
  const padUnit = ` ${title || "技术分享"}`;
  while (brief.length < 50) {
    brief += padUnit;
  }
  return brief.slice(0, 100);
}

export function juejinHeaders() {
  return {
    Accept: "application/json, text/plain, */*",
    Origin: JUEJIN_SITE_ORIGIN,
    Referer: `${JUEJIN_SITE_ORIGIN}/`,
  };
}

export async function getJuejinCsrfToken() {
  const res = await fetch(juejinApiUrl("/user_api/v1/sys/token"), {
    method: "HEAD",
    credentials: "include",
    headers: {
      ...juejinHeaders(),
      "x-secsdk-csrf-request": "1",
      "x-secsdk-csrf-version": "1.2.10",
    },
  });
  return parseJuejinCsrfWareToken(res.headers.get("x-ware-csrf-token"));
}

/**
 * @param {{ title: string, markdown: string, brief: string, categoryId: string, tagIds: string[], csrf: string }} opts
 * @returns {Promise<{ draftId: string, draftUrl: string }>}
 */
export async function createJuejinDraft(opts) {
  const createRes = await fetch(juejinApiUrl("/content_api/v1/article_draft/create"), {
    method: "POST",
    credentials: "include",
    headers: {
      ...juejinHeaders(),
      "Content-Type": "application/json",
      "x-secsdk-csrf-token": opts.csrf,
    },
    body: JSON.stringify({
      brief_content: opts.brief,
      category_id: opts.categoryId,
      cover_image: "",
      edit_type: 10,
      html_content: "deprecated",
      link_url: "",
      mark_content: opts.markdown,
      tag_ids: opts.tagIds,
      title: opts.title,
    }),
  });
  const createText = await createRes.text();
  let createJson;
  try {
    createJson = JSON.parse(createText);
  } catch {
    throw new Error(
      formatJuejinWriteError({
        status: createRes.status,
        text: createText,
        phase: "create",
      }),
    );
  }
  if (!createRes.ok || (createJson.err_no && createJson.err_no !== 0) || !createJson?.data?.id) {
    throw new Error(
      formatJuejinWriteError({
        status: createRes.status,
        json: createJson,
        text: createText,
        phase: "create",
      }),
    );
  }

  const draftId = String(createJson.data.id);
  return {
    draftId,
    draftUrl: `${JUEJIN_SITE_ORIGIN}/editor/drafts/${draftId}`,
  };
}

/**
 * @param {{ draftId: string, draftUrl: string, columnIds: string[], csrf: string }} opts
 * @returns {Promise<{ articleId: string, articleUrl: string }>}
 */
export async function publishJuejinDraft(opts) {
  const pubRes = await fetch(juejinApiUrl("/content_api/v1/article/publish"), {
    method: "POST",
    credentials: "include",
    headers: {
      ...juejinHeaders(),
      "Content-Type": "application/json",
      "x-secsdk-csrf-token": opts.csrf,
    },
    body: JSON.stringify({
      draft_id: opts.draftId,
      sync_to_org: false,
      column_ids: opts.columnIds,
      theme_ids: [],
    }),
  });
  const pubText = await pubRes.text();
  let pubJson;
  try {
    pubJson = JSON.parse(pubText);
  } catch {
    throw new Error(
      formatJuejinWriteError({
        status: pubRes.status,
        text: pubText,
        draftUrl: opts.draftUrl,
        phase: "publish",
      }),
    );
  }
  if (!pubRes.ok || (pubJson.err_no && pubJson.err_no !== 0)) {
    throw new Error(
      formatJuejinWriteError({
        status: pubRes.status,
        json: pubJson,
        text: pubText,
        draftUrl: opts.draftUrl,
        phase: "publish",
      }),
    );
  }

  const articleId = String(pubJson?.data?.article_id || opts.draftId);
  return {
    articleId,
    articleUrl: `${JUEJIN_SITE_ORIGIN}/post/${articleId}`,
  };
}
