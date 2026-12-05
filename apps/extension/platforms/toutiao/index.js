/**
 * 头条号 BestEffort — draft (Wechatsync tutorial) + publish (live mp capture 2026-08-08).
 *
 * - Auth: GET mp/agw/media/get_media_info
 * - Draft: warm publish page → POST article/publish save:0 → pgc_id
 * - Publish: draft then same POST save:1 + entrance=main → 提交成功
 * - Covers: v1 empty pgc_feed_covers + draft_form_data.coverType=1 (as live)
 * - Anti-bot: _signature / challenge → product error (no fake published)
 */

import { assertDeliverSession } from "../shared/deliver-session.js";
import { ensureTransportSpec } from "../shared/transport.js";
import { checkToutiaoAuth, checkToutiaoIdentity } from "./auth.js";
import {
  TOUTIAO_MANAGE_URL,
  TOUTIAO_MSG_DNR_MISSING,
  TOUTIAO_MSG_NEED_HTML,
  TOUTIAO_MSG_NEED_LOGIN,
  TOUTIAO_MSG_PARTIAL_PUBLISH,
} from "./constants.js";
import { formatToutiaoWriteError } from "./errors.js";
import { postToutiaoArticleDraft, postToutiaoArticlePublish } from "./write.js";

export { checkToutiaoAuth } from "./auth.js";
export { interpretToutiaoMediaInfoResponse } from "./auth.js";
export { postToutiaoArticleDraft, postToutiaoArticlePublish } from "./write.js";
export { formatToutiaoWriteError } from "./errors.js";

/** @type {import('../types.js').PlatformAdapter} */
export const toutiao = {
  id: "toutiao",
  name: "头条号",
  color: "#ed4040",
  loginUrl: "https://mp.toutiao.com/",
  authMode: "browser",
  /** Live capture: save:0 draft, save:1 submit on same article/publish. */
  capabilities: ["detect", "draft", "publish"],
  transportSpecId: "toutiao",
  hostPermissions: ["https://mp.toutiao.com/*"],
  note: "可检登录；图文草稿 + 直发（save:0→save:1）",

  async checkAuth() {
    const dnrOk = await ensureTransportSpec("toutiao");
    if (!dnrOk) {
      return {
        ok: false,
        code: "need_reload",
        error: TOUTIAO_MSG_DNR_MISSING,
        setupUrl: "chrome://extensions",
      };
    }
    return checkToutiaoAuth();
  },

  async checkIdentity() { return checkToutiaoIdentity(); },

  async checkSession() {
    const dnrOk = await ensureTransportSpec("toutiao");
    if (!dnrOk) {
      throw new Error(TOUTIAO_MSG_DNR_MISSING);
    }
    const auth = await checkToutiaoAuth();
    if (!auth.ok) {
      if (auth.code === "probe_blocked" || auth.code === "probe_network") {
        throw new Error(auth.error || "头条号探测失败，无法投递");
      }
      throw new Error(auth.error || TOUTIAO_MSG_NEED_LOGIN);
    }
    return auth;
  },

  async deliver(job) {
    await assertDeliverSession(this);

    const mode = job.deliveryMode === "publish" ? "publish" : "draft";
    const html = String(job.contentHtml || "").trim();
    if (!html) throw new Error(TOUTIAO_MSG_NEED_HTML);

    let draft;
    try {
      draft = await postToutiaoArticleDraft({
        title: job.title,
        contentHtml: html,
        covers: [],
      });
    } catch (err) {
      throw new Error(formatToutiaoWriteError(err));
    }

    if (mode === "draft") {
      return {
        externalId: draft.pgcId,
        draftUrl: draft.draftUrl,
        articleUrl: draft.draftUrl,
        published: false,
      };
    }

    try {
      const pub = await postToutiaoArticlePublish({
        pgcId: draft.pgcId,
        title: job.title,
        contentHtml: html,
        covers: [],
      });
      return {
        externalId: pub.pgcId,
        draftUrl: pub.draftUrl,
        articleUrl: TOUTIAO_MANAGE_URL,
        published: true,
      };
    } catch (err) {
      throw new Error(
        formatToutiaoWriteError(
          new Error(`${TOUTIAO_MSG_PARTIAL_PUBLISH}：${err instanceof Error ? err.message : err}`),
          { draftUrl: draft.draftUrl },
        ),
      );
    }
  },
};
