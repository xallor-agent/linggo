/**
 * Cnblogs identity + write-gate probes (sidebar SoT).
 * Deliver uses probeCnblogsSession / checkSession — not probeCnblogsLogin or write-gate.
 */

import {
  cookiePresent,
  fetchJsonWithCreds,
  fetchTextWithCreds,
  pickHumanLabel,
} from "../shared/probe.js";
import { ensureTransportSpec } from "../shared/transport.js";
import {
  CNBLOGS_BLOG_PROBE_TITLE,
  CNBLOGS_SIDEBAR_FETCH_TIMEOUT_MS,
  CNBLOGS_WRITE_GATE_TIMEOUT_MS,
} from "./constants.js";
import { parseCnblogsApiErrors } from "./errors.js";
import {
  deleteCnblogsDraft,
  getXsrfToken,
  postCnblogsDraft,
  readXsrfFromCookies,
} from "./write.js";

/**
 * Validation errors (from parsed errors[]) that mean the write gate ran.
 * Matched against business text only — never raw HTML/body.
 */
const WRITE_GATE_PASSED_RE = /内容包含敏感词|含有敏感|违规内容/i;

/**
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @returns {Promise<T>}
 */
export function raceTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("cnblogs-probe-timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Official navbar userinfo (cdn-www aggsite-new.min.js).
 * @returns {Promise<{ displayName?: string, blogApp?: string } | null>}
 */
async function probeAccountUserInfo() {
  try {
    const [htmlProbe, jsonProbe] = await Promise.all([
      fetchTextWithCreds("https://account.cnblogs.com/user/userinfo", {
        timeoutMs: CNBLOGS_SIDEBAR_FETCH_TIMEOUT_MS,
        headers: {
          Accept: "text/html, */*;q=0.01",
          Referer: "https://www.cnblogs.com/",
        },
      }).catch(() => null),
      fetchJsonWithCreds("https://account.cnblogs.com/user/userinfo", {
        timeoutMs: CNBLOGS_SIDEBAR_FETCH_TIMEOUT_MS,
        headers: {
          Accept: "application/json",
          Referer: "https://www.cnblogs.com/",
        },
      }).catch(() => null),
    ]);
    if (htmlProbe?.ok && htmlProbe.text?.trim()) {
      const parsed = parseAccountUserInfoHtml(htmlProbe.text);
      if (parsed) return parsed;
    }
    if (jsonProbe) return parseAccountUserInfoJson(jsonProbe.status, jsonProbe.json);
    return null;
  } catch (err) {
    console.warn("[linggo-ext] cnblogs account userinfo", err);
    return null;
  }
}

/**
 * @param {string} raw
 * @returns {{ displayName?: string, blogApp?: string } | null}
 */
export function parseAccountUserInfoHtml(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (/onclick=["']?login\(\)/i.test(text)) return null;

  const withBlog = text.match(
    /<a[^>]+href=["'][^"']*\/u\/([^/"'#?]+)\/?["'][^>]*>([^<]+)<\/a>/i,
  );
  if (withBlog) {
    const blogApp = pickHumanLabel([decodeURIComponent(withBlog[1])]);
    const displayName = pickHumanLabel([withBlog[2].replace(/&amp;/g, "&").trim()]);
    if (displayName || blogApp) {
      return {
        displayName: displayName || undefined,
        blogApp: blogApp || undefined,
      };
    }
  }

  const any = text.match(/<a[^>]+>([^<]{1,32})<\/a>/i);
  const displayName = pickHumanLabel([any?.[1]?.replace(/&amp;/g, "&").trim()]);
  // Reject anonymous chrome labels (plain「登录」link without onclick=login).
  if (displayName && /^(登录|登錄|注册|註冊)$/i.test(displayName)) return null;
  if (displayName) return { displayName };
  return null;
}

/**
 * @param {number} status
 * @param {any} data
 * @returns {{ displayName?: string, blogApp?: string } | null}
 */
export function parseAccountUserInfoJson(status, data) {
  if (status === 204 || !data || typeof data !== "object") return null;
  const displayName = pickHumanLabel([
    data.displayName,
    data.DisplayName,
    data.userName,
    data.nickName,
    data.nickname,
  ]);
  const blogApp = pickHumanLabel([data.blogApp, data.BlogApp]);
  if (!displayName && !blogApp) return null;
  return {
    displayName: displayName || undefined,
    blogApp: blogApp || undefined,
  };
}

/**
 * @param {{
 *   account?: { displayName?: string, blogApp?: string } | null,
 *   api?: { id?: string, name?: string, displayName?: string, blogApp?: string } | null,
 *   home?: { name?: string } | null,
 * }} parts
 */
export function resolveCnblogsAuthLabel(parts) {
  const { account, api, home } = parts;
  if (!account && !api && !home) return null;
  const name =
    pickHumanLabel([
      account?.displayName,
      home?.name,
      account?.blogApp,
      api?.displayName,
      api?.blogApp,
      api?.name,
    ]) || "已登录";
  const id = String(
    account?.blogApp || api?.id || home?.name || account?.displayName || "cnblogs",
  );
  return { ok: true, name, id };
}

/**
 * Sidebar nick enrichment only — never a deliver hard gate.
 * @returns {Promise<{ id: string, name?: string, displayName?: string, blogApp?: string } | null>}
 */
async function probeApiUser() {
  try {
    const { ok, status, json } = await fetchJsonWithCreds("https://i.cnblogs.com/api/user", {
      timeoutMs: CNBLOGS_SIDEBAR_FETCH_TIMEOUT_MS,
      headers: { Referer: "https://i.cnblogs.com/" },
    });
    if (status === 401 || status === 403 || !ok) return null;
    if (!json || typeof json !== "object") return null;

    const id = String(
      json.spaceUserId ?? json.SpaceUserId ?? json.blogId ?? json.BlogId ?? "",
    ).trim();
    const displayName = pickHumanLabel([
      json.displayName,
      json.DisplayName,
      json.loginName,
      json.LoginName,
      json.account,
      json.Account,
      json.nickName,
      json.nickname,
    ]);
    const blogApp = pickHumanLabel([json.blogApp, json.BlogApp]);
    const name = pickHumanLabel([displayName, blogApp]);
    // Empty 200 must not fabricate「已登录」identity.
    if (!id && !name) return null;
    return {
      id: id || name || "cnblogs",
      name: name || undefined,
      displayName: displayName || undefined,
      blogApp: blogApp || undefined,
    };
  } catch (err) {
    console.warn("[linggo-ext] cnblogs api/user", err);
    return null;
  }
}

/** @returns {Promise<{ name: string } | null>} */
async function probeHomeCurrentUserInfo() {
  try {
    const { ok, text } = await fetchTextWithCreds(
      "https://home.cnblogs.com/user/CurrentUserInfo",
      { timeoutMs: CNBLOGS_SIDEBAR_FETCH_TIMEOUT_MS },
    );
    if (!ok) return null;
    if (/onclick=["']return login\(\)/i.test(text) && !/\/u\//i.test(text)) {
      return null;
    }
    const linkMatch = text.match(
      /href=["'](?:https?:)?(?:\/\/(?:home\.)?cnblogs\.com)?\/u\/([^/"'?#]+)\/?["'][^>]*>([^<]*)<\/a>/i,
    );
    if (linkMatch) {
      const blogApp = pickHumanLabel([decodeURIComponent(linkMatch[1])]);
      const displayName = pickHumanLabel([linkMatch[2]?.replace(/&amp;/g, "&").trim()]);
      const name = pickHumanLabel([displayName, blogApp]);
      if (name) return { name };
    }
    const hrefOnly = text.match(
      /href=["'](?:https?:)?(?:\/\/(?:home\.)?cnblogs\.com)?\/u\/([^/"'?#]+)\/?["']/i,
    );
    if (!hrefOnly?.[1]) return null;
    const blogApp = pickHumanLabel([decodeURIComponent(hrefOnly[1])]);
    if (!blogApp) return null;
    return { name: blogApp };
  } catch (err) {
    console.warn("[linggo-ext] cnblogs CurrentUserInfo", err);
    return null;
  }
}

async function probeLoginCookies() {
  const c = await cookiePresent({
    urls: [
      "https://www.cnblogs.com/",
      "https://i.cnblogs.com/",
      "https://home.cnblogs.com/",
      "https://account.cnblogs.com/",
    ],
    names: [
      ".Cnblogs.AspNetCore.Cookies",
      ".CNBlogsCookie",
      "CNBlogsCookie",
      ".CNBlogCookie",
    ],
  });
  if (!c) return null;
  return { ok: true, name: "已登录", id: "cookie" };
}

/**
 * Deliver-time identity only (cookie). No account HTML / home / api/user.
 * Sidebar still uses probeCnblogsLogin + write-gate.
 */
export async function probeCnblogsSession() {
  return (
    (await probeLoginCookies()) || {
      ok: false,
      error: "not logged in — open cnblogs.com and sign in",
    }
  );
}

/**
 * Login / nick for sidebar (includes optional api/user nick enrichment).
 * Deliver must use probeCnblogsSession — never this.
 * @returns {Promise<import('../types.js').AuthResult>}
 */
export async function probeCnblogsLogin() {
  // Account is primary nick; api/home enrich with a short budget so a slow
  // enrichment host does not stall sidebar when account already labeled.
  const accountPromise = probeAccountUserInfo();
  const apiPromise = probeApiUser();
  const homePromise = probeHomeCurrentUserInfo();

  const account = await accountPromise;
  /** @type {{ id?: string, name?: string, displayName?: string, blogApp?: string } | null} */
  let api = null;
  /** @type {{ name: string } | null} */
  let home = null;

  if (account?.displayName || account?.blogApp) {
    try {
      const enrich = await raceTimeout(
        Promise.all([apiPromise, homePromise]),
        Math.min(800, CNBLOGS_SIDEBAR_FETCH_TIMEOUT_MS),
      );
      api = enrich[0];
      home = enrich[1];
    } catch {
      // Timed out — keep account nick; enrichment continues unused.
      void apiPromise.catch(() => null);
      void homePromise.catch(() => null);
    }
  } else {
    [api, home] = await Promise.all([apiPromise, homePromise]);
  }

  return (
    resolveCnblogsAuthLabel({ account, api, home }) ||
    (await probeLoginCookies()) || {
      ok: false,
      error: "not logged in — open cnblogs.com and sign in",
    }
  );
}

/**
 * Detect「未开通博客」from HTML / JSON. Positive HTML hints are weak — never sole「可用」basis.
 * @param {string} text
 * @returns {boolean|null} false = not opened; true = weak editor hint; null = unknown
 */
export function detectCnblogsBlogOpened(text) {
  const t = String(text || "");
  if (!t.trim()) return null;
  const business = parseCnblogsApiErrors(t);
  if (/没有开启博客|未开通博客|申请开通/i.test(business || t)) return false;
  if (/立即申请开通|帐户未开通博客|账户未开通博客/i.test(t)) return false;
  // Tight editor markers only (not free-text「博客园后台」).
  if (/(data-isMarkdown|markdown-editor|#postBody|name=["']postBody["'])/i.test(t)) return true;
  return null;
}

/**
 * Pure decision for write-gate probe body. Locked by live fixtures.
 *
 * `unknown` = no hard signal (not 未开通 / not 401 / not positive id|whitelist).
 * Sidebar must NOT surface `unknown` as「待确认」— map to ready (optimistic);
 * deliver remains fail-closed with product errors.
 *
 * @param {{ status: number, text?: string, ok?: boolean, json?: any }} res
 * @returns {'opened'|'not_opened'|'need_login'|'unknown'}
 */
export function interpretCnblogsBlogProbeResponse(res) {
  const status = Number(res?.status) || 0;
  const text = String(res?.text || "");
  if (detectCnblogsBlogOpened(text) === false) return "not_opened";
  if (status === 401) return "need_login";
  if (status === 403) {
    // Explicit 未开通 already returned not_opened; other 403 → unknown (not need_blog).
    return "unknown";
  }

  const business = parseCnblogsApiErrors(text);
  // Empty-title must never mean blog-open (0.7.12 regression) — still not a positive.
  if (/标题不能为空|标题.*必填|title.*required/i.test(business)) return "unknown";

  if (res?.ok && res?.json?.id) return "opened";

  // Whitelist against parsed business errors only (never raw body).
  if (status >= 400 && status < 500 && business && WRITE_GATE_PASSED_RE.test(business)) {
    return "opened";
  }

  return "unknown";
}

/**
 * Write-gate for sidebar. Hard negatives only: need_blog / need_login / need_reload.
 * Gray zone (no XSRF, timeout, unknown 4xx) → ready so PAT「仅草稿/配置令牌」can show.
 *
 * Hot path: cookie XSRF ∥ posts/edit — start POST before edit settles when cookie present.
 * HTML「未开通」still wins if edit returns need_blog (probe POST may already be in flight).
 *
 * @param {{ dnrOk?: boolean }} [opts]  Pass precomputed DNR result from checkAuth overlap.
 * @returns {Promise<{ kind: 'ready'|'need_blog'|'need_login'|'need_reload' }>}
 */
export async function probeCnblogsWriteGate(opts = {}) {
  try {
    const dnrOk =
      typeof opts.dnrOk === "boolean" ? opts.dnrOk : await ensureTransportSpec("cnblogs");
    if (!dnrOk) {
      console.warn("[linggo-ext] cnblogs DNR unavailable during write probe");
      return { kind: "need_reload" };
    }

    const pagePromise = fetchTextWithCreds("https://i.cnblogs.com/posts/edit", {
      timeoutMs: CNBLOGS_SIDEBAR_FETCH_TIMEOUT_MS,
    }).catch(() => null);
    const earlyXsrf = await readXsrfFromCookies();

    /** @type {Promise<Awaited<ReturnType<typeof postCnblogsDraft>>> | null} */
    let postPromise = null;
    if (earlyXsrf) {
      postPromise = postCnblogsDraft({
        title: CNBLOGS_BLOG_PROBE_TITLE,
        postBody: CNBLOGS_BLOG_PROBE_TITLE,
        xsrf: earlyXsrf,
      });
    }

    const page = await pagePromise;
    const fromHtml = page?.text ? detectCnblogsBlogOpened(page.text) : null;
    if (fromHtml === false) {
      // Soft-cancel: ignore in-flight probe; DELETE if it created a draft.
      if (postPromise) {
        void postPromise.then((posted) => {
          if (posted?.ok && posted.json?.id && earlyXsrf) {
            void deleteCnblogsDraft(posted.json.id, earlyXsrf);
          }
        });
      }
      return { kind: "need_blog" };
    }

    const xsrf = earlyXsrf || (await getXsrfToken({ warmed: Boolean(page) }));
    if (!xsrf) {
      console.warn("[linggo-ext] cnblogs write-gate: no XSRF → optimistic ready");
      return { kind: "ready" };
    }

    const posted = postPromise
      ? await postPromise
      : await postCnblogsDraft({
          title: CNBLOGS_BLOG_PROBE_TITLE,
          postBody: CNBLOGS_BLOG_PROBE_TITLE,
          xsrf,
        });

    const verdict = interpretCnblogsBlogProbeResponse(posted);
    if (posted.ok && posted.json?.id) {
      // Don't block sidebar on DELETE retries — leftover title is identifiable ([Linggo]).
      console.warn("[linggo-ext] cnblogs blog probe created draft, deleting", posted.json.id);
      void deleteCnblogsDraft(posted.json.id, xsrf);
    }

    if (verdict === "opened") return { kind: "ready" };
    if (verdict === "not_opened") return { kind: "need_blog" };
    if (verdict === "need_login") return { kind: "need_login" };
    console.warn("[linggo-ext] cnblogs write-gate unknown → optimistic ready", {
      status: posted.status,
    });
    return { kind: "ready" };
  } catch (err) {
    console.warn("[linggo-ext] cnblogs write-gate probe error → optimistic ready", err);
    return { kind: "ready" };
  }
}

/** @returns {Promise<{ kind: string }>} */
export async function probeCnblogsWriteGateWithTimeout(opts = {}) {
  try {
    return await raceTimeout(
      probeCnblogsWriteGate(opts),
      CNBLOGS_WRITE_GATE_TIMEOUT_MS,
    );
  } catch (err) {
    if (err instanceof Error && err.message === "cnblogs-probe-timeout") {
      console.warn("[linggo-ext] cnblogs write-gate timed out → optimistic ready");
      return { kind: "ready" };
    }
    throw err;
  }
}

/** Read-only stable account for confirmed local publishing; no write probe or api/user. */
export async function probeCnblogsIdentity() {
 const session=await probeLoginCookies();if(!session)return {ok:false,error:'博客园未登录'};
 const account=await probeAccountUserInfo();
 if(!account?.blogApp)return {ok:false,error:'无法核实博客园账号标识，请打开平台后重试'};
 return {ok:true,id:account.blogApp,name:account.displayName||account.blogApp};
}
