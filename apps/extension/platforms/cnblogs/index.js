import { executionContext } from '../../local/context.js';
/**
 * 博客园 BestEffort — clean-room rewrite of community control flow (no GPL source).
 *
 * Cookie draft (Wechatsync-aligned):
 * 1) DNR force Origin/Referer on i.cnblogs.com
 * 2) XSRF-TOKEN from cookies (warm posts/edit only if missing)
 * 3) POST /api/posts isDraft:true
 *
 * OpenAPI publish (official PAT):
 * POST /openapi/v1/posts with Bearer + Authorization-Type: pat
 * Credential SoT: chrome.storage only (never claim/complete).
 *
 * Modules: constants · errors · write · auth · pat · delivery · openapi
 */

import { assertDeliverSession } from "../shared/deliver-session.js";
import { deliveryLog } from "../shared/delivery-log.js";
import { ensureTransportSpec } from "../shared/transport.js";
import {
  probeCnblogsLogin,
  probeCnblogsIdentity,
  probeCnblogsSession,
  probeCnblogsWriteGateWithTimeout,
} from "./auth.js";
import {
  CNBLOGS_EXTENSIONS_URL,
  CNBLOGS_MSG_DNR_MISSING,
  CNBLOGS_MSG_NEED_LOGIN,
  CNBLOGS_MSG_PAT_INVALID,
  CNBLOGS_MSG_PAT_MISSING_DEGRADED,
  CNBLOGS_SETUP_URL,
  CNBLOGS_TOKENS_URL,
} from "./constants.js";
import { resolveCnblogsDelivery } from "./delivery.js";
import { formatCnblogsWriteError } from "./errors.js";
import { postCnblogsOpenApiPublish } from "./openapi.js";
import {
  getCnblogsPatStatus,
  getCnblogsPatToken,
  markCnblogsPatInvalid,
} from "./pat.js";
import { postCnblogsDraft } from "./write.js";

/** @type {import('../types.js').PlatformAdapter} */
export const cnblogs = {
  id: "cnblogs",
  name: "博客园",
  color: "#2e7d32",
  loginUrl: "https://account.cnblogs.com/signin",
  authMode: "browser",
  // publish = platform capability; runtime PAT is publishCredentialStatus (extension SoT).
  capabilities: ["detect", "draft", "publish"],
  transportSpecId: "cnblogs",
  hostPermissions: [
    "https://i.cnblogs.com/*",
    "https://home.cnblogs.com/*",
    "https://account.cnblogs.com/*",
    "https://www.cnblogs.com/*",
  ],

  async checkAuth() {
    // Wall clock ≈ max(identity, write-gate), not sum — keep 未开通 write-gate contract.
    const dnrPromise = ensureTransportSpec("cnblogs");
    const loginPromise = probeCnblogsLogin();
    const gatePromise = dnrPromise
      .catch(() => false)
      .then((dnrOk) => probeCnblogsWriteGateWithTimeout({ dnrOk }));

    const labeled = await loginPromise;
    if (!labeled.ok) {
      void gatePromise.catch(() => null);
      return labeled;
    }

    const gate = await gatePromise;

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
    // ready (incl. former gray/unknown — no「待确认」UI). Hard stops above only.

    const publishCredentialStatus = await getCnblogsPatStatus();
    /** @type {import('../types.js').AuthResult} */
    const result = {
      ...labeled,
      publishCredentialStatus,
    };
    if (publishCredentialStatus === "none") {
      result.actionLabel = "配置令牌";
      result.actionUrl = CNBLOGS_TOKENS_URL;
    } else if (publishCredentialStatus === "invalid") {
      result.actionLabel = "重新配置";
      result.actionUrl = CNBLOGS_TOKENS_URL;
    }
    return result;
  },

  /** Deliver-time: cookie only (no sidebar nick / write-gate). */
  async checkIdentity() { return probeCnblogsIdentity(); },

  async checkSession() {
    return probeCnblogsSession();
  },

  async deliver(job) {
    const patStatus = await getCnblogsPatStatus();
    const plan = resolveCnblogsDelivery({
      requestedMode: job.deliveryMode,
      patStatus,
    });
    await deliveryLog("cnblogs.plan", {
      jobId: job.jobId,
      requestedMode: job.deliveryMode,
      patStatus,
      mode: plan.mode,
      transport: plan.transport,
      degraded: plan.degraded,
      reason: plan.reason,
      error: plan.error,
    });

    if (executionContext() && plan.degraded) throw new Error("发布凭证已变化，请重新准备发布意图");

    if (plan.error === "credential_invalid") {
      throw new Error(CNBLOGS_MSG_PAT_INVALID);
    }

    const markdown = String(job.contentMarkdown || "").trim();
    if (!markdown) {
      throw new Error("cnblogs deliver requires contentMarkdown from Linggo claim");
    }

    if (plan.transport === "openapi") {
      const token = await getCnblogsPatToken();
      const t0 = Date.now();
      await deliveryLog("cnblogs.openapi.start", { jobId: job.jobId });
      const posted = await postCnblogsOpenApiPublish({
        title: job.title,
        body: markdown,
        token,
      });
      await deliveryLog("cnblogs.openapi.done", {
        jobId: job.jobId,
        ms: Date.now() - t0,
        ok: Boolean(posted.ok),
        status: posted.status,
        credentialInvalid: Boolean(posted.credentialInvalid),
        postId: posted.postId,
        error: posted.error,
      });
      if (posted.credentialInvalid) {
        await markCnblogsPatInvalid();
        throw new Error(posted.error || CNBLOGS_MSG_PAT_INVALID);
      }
      if (!posted.ok || !posted.postId) {
        throw new Error(posted.error || "博客园直发失败，请稍后重试");
      }
      const articleUrl =
        posted.postUrl || `https://www.cnblogs.com/p/${posted.postId}`;
      return {
        externalId: posted.postId,
        articleUrl,
        draftUrl: articleUrl,
        published: true,
      };
    }

    // Cookie draft path — community control flow.
    const tDnr = Date.now();
    const dnrOk = await ensureTransportSpec("cnblogs");
    await deliveryLog("cnblogs.dnr", {
      jobId: job.jobId,
      ok: Boolean(dnrOk),
      ms: Date.now() - tDnr,
    });
    if (!dnrOk) {
      throw new Error(CNBLOGS_MSG_DNR_MISSING);
    }

    const tAuth = Date.now();
    await assertDeliverSession(this);
    await deliveryLog("cnblogs.auth", {
      jobId: job.jobId,
      ok: true,
      ms: Date.now() - tAuth,
      via: "checkSession",
    });

    const tPost = Date.now();
    await deliveryLog("cnblogs.cookie_post.start", { jobId: job.jobId });
    const posted = await postCnblogsDraft({
      title: job.title,
      postBody: markdown,
    });
    await deliveryLog("cnblogs.cookie_post.done", {
      jobId: job.jobId,
      ms: Date.now() - tPost,
      ok: Boolean(posted.ok),
      status: posted.status,
      error: posted.error,
      postId: posted.json?.id,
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
    /** @type {import('../types.js').DeliverResult} */
    const result = {
      externalId: String(postId),
      draftUrl,
      articleUrl: draftUrl,
      published: false,
    };
    if (plan.degraded && plan.reason === "missing_pat") {
      result.deliveryNote = CNBLOGS_MSG_PAT_MISSING_DEGRADED;
    }
    return result;
  },
};

/* ---------- barrel re-exports (tests / external import surface) ---------- */

export {
  CNBLOGS_BLOG_PROBE_TITLE,
  CNBLOGS_EXTENSIONS_URL,
  CNBLOGS_MSG_BLOG_NOT_OPENED,
  CNBLOGS_MSG_DNR_MISSING,
  CNBLOGS_MSG_NEED_LOGIN,
  CNBLOGS_MSG_PAT_FORBIDDEN,
  CNBLOGS_MSG_PAT_INVALID,
  CNBLOGS_MSG_PAT_MISSING_DEGRADED,
  CNBLOGS_SETUP_URL,
  CNBLOGS_TOKENS_URL,
  CNBLOGS_USING_EDITOR_ID,
  CNBLOGS_SIDEBAR_FETCH_TIMEOUT_MS,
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

export { resolveCnblogsDelivery } from "./delivery.js";

export {
  buildCnblogsOpenApiBody,
  formatCnblogsOpenApiError,
  pickOpenApiPostResult,
  postCnblogsOpenApiPublish,
} from "./openapi.js";

export {
  CNBLOGS_PAT_STATUS_KEY,
  CNBLOGS_PAT_STORAGE_KEY,
  getCnblogsPatStatus,
  getCnblogsPatToken,
  interpretCnblogsPatStorage,
  markCnblogsPatInvalid,
  saveCnblogsPat,
  setCnblogsPatStatus,
} from "./pat.js";
