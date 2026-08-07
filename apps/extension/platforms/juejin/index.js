/**
 * 掘金 BestEffort — clean-room from Wechatsync juejin + community publish flow.
 *
 * - Auth: GET api.juejin.cn/user_api/v1/user/get
 * - CSRF: HEAD user_api/v1/sys/token → x-ware-csrf-token
 * - Draft: POST content_api/v1/article_draft/create (mark_content markdown)
 * - Publish: POST content_api/v1/article/publish { draft_id } (community; Wechatsync upstream draft-only)
 * - Transport: TransportSpec `juejin` (DNR Origin/Referer)
 * - Images: MediaProvider `juejin-imagex` (not inlined here)
 */

import { applyMediaProvider } from "../media/apply.js";
import { fetchJsonWithCreds } from "../shared/probe.js";
import { ensureTransportSpec } from "../shared/transport.js";

export const JUEJIN_MSG_DNR_MISSING =
  "掘金运输层未就绪，请重载 Linggo 扩展后再试";
export const JUEJIN_MSG_NEED_LOGIN = "未登录掘金，请打开 juejin.cn 登录后再投递";
export const JUEJIN_MSG_NEED_MARKDOWN = "掘金投递需要 Markdown 正文（claim 未提供 contentMarkdown）";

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

/**
 * Prefer platform err_msg; never use stack traces as primary copy.
 * @param {unknown} json
 * @param {string} [text]
 * @param {number} [status]
 * @returns {string | null}
 */
export function parseJuejinApiError(json, text, status) {
  if (json && typeof json === "object") {
    const msg = /** @type {{ err_msg?: unknown, err_no?: unknown }} */ (json).err_msg;
    if (typeof msg === "string" && msg.trim()) return msg.trim();
  }
  const snippet = String(text || "").trim().slice(0, 160);
  if (snippet && !snippet.startsWith("{") && !snippet.startsWith("<")) return snippet;
  if (status) return `掘金接口失败（HTTP ${status}）`;
  return null;
}

/**
 * Product-facing write/publish error. Includes draft editor URL when available.
 * @param {{ status?: number, json?: unknown, text?: string, draftUrl?: string, phase?: 'create' | 'publish' }} opts
 */
export function formatJuejinWriteError(opts) {
  const phase = opts.phase || "create";
  const apiMsg = parseJuejinApiError(opts.json, opts.text, opts.status);
  let base = apiMsg;
  if (!base) {
    base =
      phase === "publish"
        ? "掘金发布失败"
        : "掘金创建草稿失败";
  }
  if (opts.draftUrl) {
    return `${base}（草稿已创建，可打开 ${opts.draftUrl} 补全分类/标签后发布）`;
  }
  return base;
}

/** @type {import('../types.js').PlatformAdapter} */
export const juejin = {
  id: "juejin",
  name: "掘金",
  color: "#1e80ff",
  loginUrl: "https://juejin.cn/login",
  authMode: "browser",
  capabilities: ["detect", "draft", "publish"],
  transportSpecId: "juejin",
  mediaProviderId: "juejin-imagex",
  hostPermissions: [
    "https://juejin.cn/*",
    "https://api.juejin.cn/*",
    "https://*.juejin.cn/*",
    "https://imagex.bytedanceapi.com/*",
    "https://*.douyin.com/*",
    "https://*.byteimg.com/*",
  ],

  async checkAuth() {
    const dnrOk = await ensureTransportSpec("juejin");
    if (!dnrOk) {
      return {
        ok: false,
        code: "need_reload",
        error: JUEJIN_MSG_DNR_MISSING,
        setupUrl: "chrome://extensions",
      };
    }
    const { ok, status, json } = await fetchJsonWithCreds(
      "https://api.juejin.cn/user_api/v1/user/get",
      { headers: juejinHeaders() },
    );
    if (!ok) return { ok: false, error: status === 401 || status === 403 ? JUEJIN_MSG_NEED_LOGIN : `掘金登录探测失败（HTTP ${status}）` };
    const userId = json?.data?.user_id;
    if (!userId) return { ok: false, error: JUEJIN_MSG_NEED_LOGIN };
    return {
      ok: true,
      id: String(userId),
      name: String(json.data.user_name || userId),
    };
  },

  async deliver(job) {
    const dnrOk = await ensureTransportSpec("juejin");
    if (!dnrOk) throw new Error(JUEJIN_MSG_DNR_MISSING);

    const auth = await this.checkAuth();
    if (!auth.ok) throw new Error(auth.error || JUEJIN_MSG_NEED_LOGIN);

    let markdown = String(job.contentMarkdown || "").trim();
    if (!markdown) {
      throw new Error(JUEJIN_MSG_NEED_MARKDOWN);
    }

    const media = await applyMediaProvider(this.mediaProviderId, { markdown });
    if (media.markdown !== undefined) markdown = String(media.markdown);
    const mediaWarnings = media.warnings;

    const csrf = await getCsrfToken();
    const draftOnly = job.deliveryMode === "draft";
    const brief = makeJuejinBrief(markdown, job.title);
    const categoryId =
      job.taxonomy?.categoryId != null && String(job.taxonomy.categoryId).trim()
        ? String(job.taxonomy.categoryId).trim()
        : "0";
    const tagIds = Array.isArray(job.taxonomy?.tagIds)
      ? job.taxonomy.tagIds.map(String)
      : [];

    const createRes = await fetch("https://api.juejin.cn/content_api/v1/article_draft/create", {
      method: "POST",
      credentials: "include",
      headers: {
        ...juejinHeaders(),
        "Content-Type": "application/json",
        "x-secsdk-csrf-token": csrf,
      },
      body: JSON.stringify({
        brief_content: brief,
        category_id: categoryId,
        cover_image: "",
        edit_type: 10,
        html_content: "deprecated",
        link_url: "",
        mark_content: markdown,
        tag_ids: tagIds,
        title: job.title,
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
    const draftUrl = `https://juejin.cn/editor/drafts/${draftId}`;

    if (draftOnly) {
      return {
        externalId: draftId,
        draftUrl,
        articleUrl: draftUrl,
        published: false,
        warnings: mediaWarnings.length ? mediaWarnings : undefined,
      };
    }

    const columnIds = Array.isArray(job.taxonomy?.columnIds)
      ? job.taxonomy.columnIds.map(String)
      : [];

    const pubRes = await fetch("https://api.juejin.cn/content_api/v1/article/publish", {
      method: "POST",
      credentials: "include",
      headers: {
        ...juejinHeaders(),
        "Content-Type": "application/json",
        "x-secsdk-csrf-token": csrf,
      },
      body: JSON.stringify({
        draft_id: draftId,
        sync_to_org: false,
        column_ids: columnIds,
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
          draftUrl,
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
          draftUrl,
          phase: "publish",
        }),
      );
    }

    const articleId = String(pubJson?.data?.article_id || draftId);
    const articleUrl = `https://juejin.cn/post/${articleId}`;
    return {
      externalId: articleId,
      draftUrl: articleUrl,
      articleUrl,
      published: true,
      warnings: mediaWarnings.length ? mediaWarnings : undefined,
    };
  },
};

function juejinHeaders() {
  return {
    Accept: "application/json, text/plain, */*",
    Origin: "https://juejin.cn",
    Referer: "https://juejin.cn/",
  };
}

async function getCsrfToken() {
  const res = await fetch("https://api.juejin.cn/user_api/v1/sys/token", {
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
