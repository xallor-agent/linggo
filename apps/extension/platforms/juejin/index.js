/**
 * 掘金 BestEffort — clean-room from Wechatsync juejin + community publish flow.
 *
 * - Auth: GET api.juejin.cn/user_api/v1/user/get
 * - CSRF: HEAD user_api/v1/sys/token → x-ware-csrf-token
 * - Draft: POST content_api/v1/article_draft/create (mark_content markdown)
 * - Publish: POST content_api/v1/article/publish { draft_id } (community; Wechatsync upstream draft-only)
 * - Transport: TransportSpec `juejin` (DNR Origin/Referer)
 * - Images: MediaProvider `juejin-imagex` (not inlined here)
 * - Taxonomy: deliver reads job.taxonomy (features.taxonomy); claim fills category/column (T2)
 * - Categories list: listJuejinCategories (J4); Web mapping is paste-ID, not this list
 *
 * Modules: constants · errors · write · categories (this file = thin adapter + barrel).
 */

import { assertDeliverSession } from "../shared/deliver-session.js";
import { packDeliverWarnings, prepareDeliverMedia } from "../shared/deliver-prepare.js";
import { DELIVER_FETCH_TIMEOUT_MS, fetchJsonWithCreds } from "../shared/probe.js";
import { ensureTransportSpec } from "../shared/transport.js";
import {
  JUEJIN_MSG_DNR_MISSING,
  JUEJIN_MSG_NEED_LOGIN,
  JUEJIN_MSG_NEED_MARKDOWN,
  juejinApiUrl,
} from "./constants.js";
import {
  createJuejinDraft,
  getJuejinCsrfToken,
  juejinHeaders,
  makeJuejinBrief,
  publishJuejinDraft,
} from "./write.js";

export {
  JUEJIN_AID,
  JUEJIN_MSG_DNR_MISSING,
  JUEJIN_MSG_NEED_LOGIN,
  JUEJIN_MSG_NEED_MARKDOWN,
  juejinApiUrl,
} from "./constants.js";
export { formatJuejinWriteError, parseJuejinApiError } from "./errors.js";
export {
  makeJuejinBrief,
  parseJuejinCsrfWareToken,
} from "./write.js";
export {
  listJuejinCategories,
  parseJuejinCategoryBriefs,
  JUEJIN_CATEGORY_BRIEFS_URL,
} from "./categories.js";

/** @type {import('../types.js').PlatformAdapter} */
export const juejin = {
  id: "juejin",
  name: "掘金",
  color: "#1e80ff",
  loginUrl: "https://juejin.cn/login",
  authMode: "browser",
  capabilities: ["detect", "draft", "publish"],
  features: { taxonomy: true },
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
    return probeJuejinUser();
  },

  /**
   * Deliver-time identity without re-running DNR install (deliver ensures transport once).
   */
  async checkSession() {
    return probeJuejinUser({ timeoutMs: DELIVER_FETCH_TIMEOUT_MS });
  },

  async deliver(job) {
    const dnrOk = await ensureTransportSpec("juejin");
    if (!dnrOk) throw new Error(JUEJIN_MSG_DNR_MISSING);

    await assertDeliverSession(this);

    let markdown = String(job.contentMarkdown || "").trim();
    if (!markdown) {
      throw new Error(JUEJIN_MSG_NEED_MARKDOWN);
    }

    const media = await prepareDeliverMedia(this, { markdown });
    if (media.markdown !== undefined) markdown = String(media.markdown);
    const mediaWarnings = packDeliverWarnings(media.warnings);

    const csrf = await getJuejinCsrfToken();
    const draftOnly = job.deliveryMode === "draft";
    const brief = makeJuejinBrief(markdown, job.title);
    const categoryId =
      job.taxonomy?.categoryId != null && String(job.taxonomy.categoryId).trim()
        ? String(job.taxonomy.categoryId).trim()
        : "0";
    const tagIds = Array.isArray(job.taxonomy?.tagIds)
      ? job.taxonomy.tagIds.map(String)
      : [];

    const { draftId, draftUrl } = await createJuejinDraft({
      title: job.title,
      markdown,
      brief,
      categoryId,
      tagIds,
      csrf,
    });

    if (draftOnly) {
      return {
        externalId: draftId,
        draftUrl,
        articleUrl: draftUrl,
        published: false,
        warnings: mediaWarnings,
      };
    }

    const columnIds = Array.isArray(job.taxonomy?.columnIds)
      ? job.taxonomy.columnIds.map(String)
      : [];

    const { articleId, articleUrl } = await publishJuejinDraft({
      draftId,
      draftUrl,
      columnIds,
      csrf,
    });

    return {
      externalId: articleId,
      draftUrl: articleUrl,
      articleUrl,
      published: true,
      warnings: mediaWarnings,
    };
  },
};

/**
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<import('../types.js').AuthResult>}
 */
async function probeJuejinUser(opts = {}) {
  // aid=2608 required — bare /user/get returns err_no=2「参数错误」and was
  // wrongly mapped to「需登录」while the site tab still showed an avatar.
  const { ok, status, json } = await fetchJsonWithCreds(juejinApiUrl("/user_api/v1/user/get"), {
    headers: juejinHeaders(),
    ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}),
  });
  if (!ok) {
    return {
      ok: false,
      error:
        status === 401 || status === 403
          ? JUEJIN_MSG_NEED_LOGIN
          : `掘金登录探测失败（HTTP ${status}）`,
    };
  }
  const errNo = Number(json?.err_no);
  if (Number.isFinite(errNo) && errNo !== 0) {
    const msg = String(json?.err_msg || "");
    if (errNo === 401 || errNo === 403 || /登录|未登录|请登录/i.test(msg)) {
      return { ok: false, error: JUEJIN_MSG_NEED_LOGIN };
    }
    // Do not call 「需登录」for 参数错误 / other business codes.
    return {
      ok: false,
      error: msg ? `掘金登录探测失败（${msg}）` : `掘金登录探测失败（err_no=${errNo}）`,
    };
  }
  const userId = json?.data?.user_id;
  if (!userId) return { ok: false, error: JUEJIN_MSG_NEED_LOGIN };
  return {
    ok: true,
    id: String(userId),
    name: String(json.data.user_name || userId),
  };
}
