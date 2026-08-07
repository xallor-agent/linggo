/**
 * 博客园 BestEffort — clean-room rewrite of community control flow (no GPL source).
 *
 * Community order (Wechatsync CnblogsAdapter behavior):
 * 1) DNR force Origin/Referer on i.cnblogs.com (extension-initiated only)
 * 2) GET i.cnblogs.com/posts/edit → read raw cookie XSRF-TOKEN (no decodeURIComponent)
 * 3) POST i.cnblogs.com/api/posts with Content-Type + x-xsrf-token only
 *
 * Three questions (do not collapse into one ok):
 * - identity: probeCnblogsSession / checkAuth nick enrichment
 * - writeReady: probeCnblogsBlogOpened (same write gate as deliver)
 * - deliver: community POST only — no api/user gate, no sidebar write-probe replay
 *
 * Modules: constants · errors · write · auth (this file = thin adapter + barrel).
 */

import { ensureTransportSpec } from "../shared/transport.js";
import {
  probeCnblogsLogin,
  probeCnblogsWriteGateWithTimeout,
} from "./auth.js";
import {
  CNBLOGS_EXTENSIONS_URL,
  CNBLOGS_MSG_DNR_MISSING,
  CNBLOGS_MSG_NEED_LOGIN,
  CNBLOGS_SETUP_URL,
} from "./constants.js";
import { formatCnblogsWriteError } from "./errors.js";
import { postCnblogsDraft } from "./write.js";

/** @type {import('../types.js').PlatformAdapter} */
export const cnblogs = {
  id: "cnblogs",
  name: "博客园",
  color: "#2e7d32",
  loginUrl: "https://account.cnblogs.com/signin",
  authMode: "browser",
  capabilities: ["detect", "draft"],
  transportSpecId: "cnblogs",
  hostPermissions: [
    "https://i.cnblogs.com/*",
    "https://home.cnblogs.com/*",
    "https://account.cnblogs.com/*",
    "https://www.cnblogs.com/*",
  ],

  async checkAuth() {
    // Overlap DNR install with identity probes (zhihu/csdn are 1 request; cnblogs needs more).
    const dnrPromise = ensureTransportSpec("cnblogs");
    const labeled = await probeCnblogsLogin({ enrichApiUser: true });
    if (!labeled.ok) {
      void dnrPromise.catch(() => false);
      return labeled;
    }

    const dnrOk = await dnrPromise.catch(() => false);
    const gate = await probeCnblogsWriteGateWithTimeout({ dnrOk });

    if (gate.kind === "need_reload") {
      return {
        ok: false,
        code: "need_reload",
        name: labeled.name,
        id: labeled.id,
        setupUrl: CNBLOGS_EXTENSIONS_URL,
        error: CNBLOGS_MSG_DNR_MISSING,
      };
    }
    if (gate.kind === "need_login") {
      return {
        ok: false,
        name: labeled.name,
        id: labeled.id,
        error: CNBLOGS_MSG_NEED_LOGIN,
      };
    }
    if (gate.kind === "need_blog") {
      return {
        ok: false,
        code: "need_blog",
        name: labeled.name,
        id: labeled.id,
        setupUrl: CNBLOGS_SETUP_URL,
        error: "未开通博客",
      };
    }
    if (gate.kind !== "ready") {
      return {
        ok: false,
        code: "inconclusive",
        name: labeled.name,
        id: labeled.id,
        setupUrl: CNBLOGS_SETUP_URL,
        error: "未确认是否开通博客",
      };
    }
    return labeled;
  },

  async deliver(job) {
    // Community: withHeaderRules → getXsrf → POST.
    // Do not re-run sidebar write-probe (avoids double POST / accidental drafts).
    const dnrOk = await ensureTransportSpec("cnblogs");
    if (!dnrOk) {
      throw new Error(CNBLOGS_MSG_DNR_MISSING);
    }

    // Last-line defense: claim/SW should already degrade publish→draft via capabilities.
    if (job.deliveryMode !== "draft") {
      throw new Error(
        "博客园当前仅支持草稿。请在设置将 BestEffort 改为「发送到编辑区」，或在博客园后台手动发布。",
      );
    }

    // Session only — never hit i.cnblogs.com/api/user on the deliver path.
    const auth = await probeCnblogsLogin({ enrichApiUser: false });
    if (!auth.ok) throw new Error(auth.error || "cnblogs not logged in");

    const markdown = String(job.contentMarkdown || "").trim();
    if (!markdown) {
      throw new Error("cnblogs deliver requires contentMarkdown from Linggo claim");
    }

    const posted = await postCnblogsDraft({
      title: job.title,
      postBody: markdown,
    });

    if (posted.error) throw new Error(posted.error);
    if (!posted.ok) {
      throw new Error(formatCnblogsWriteError(posted.status, posted.text));
    }

    const postId = posted.json?.id;
    if (!postId) {
      throw new Error(posted.json?.error || "cnblogs create draft: missing id");
    }

    const draftUrl = `https://i.cnblogs.com/articles/edit;postId=${postId}`;
    return {
      externalId: String(postId),
      draftUrl,
      articleUrl: draftUrl,
      published: false,
    };
  },
};

/* ---------- barrel re-exports (tests / external import surface) ---------- */

export {
  CNBLOGS_BLOG_PROBE_TITLE,
  CNBLOGS_EXTENSIONS_URL,
  CNBLOGS_MSG_BLOG_NOT_OPENED,
  CNBLOGS_MSG_DNR_MISSING,
  CNBLOGS_MSG_NEED_LOGIN,
  CNBLOGS_SETUP_URL,
  CNBLOGS_USING_EDITOR_ID,
  CNBLOGS_WRITE_GATE_TIMEOUT_MS,
  CNBLOGS_XSRF_DOMAINS,
} from "./constants.js";

export { formatCnblogsWriteError, parseCnblogsApiErrors } from "./errors.js";

export {
  buildCnblogsDeliverBody,
  buildCnblogsProbeBody,
  pickRawCnblogsXsrf,
  postCnblogsDraft,
} from "./write.js";

export {
  detectCnblogsBlogOpened,
  interpretCnblogsBlogProbeResponse,
  parseAccountUserInfoHtml,
  parseAccountUserInfoJson,
  resolveCnblogsAuthLabel,
} from "./auth.js";
