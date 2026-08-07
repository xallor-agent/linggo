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
 */

import {
  cookiePresent,
  fetchJsonWithCreds,
  fetchTextWithCreds,
  pickHumanLabel,
} from "../shared/probe.js";
import { ensureCnblogsHeaderRules } from "../shared/header-rules.js";

export const CNBLOGS_SETUP_URL = "https://i.cnblogs.com";
export const CNBLOGS_EXTENSIONS_URL = "chrome://extensions/";
export const CNBLOGS_MSG_BLOG_NOT_OPENED =
  "当前账号还没有开通博客园博客。请前往 https://i.cnblogs.com 申请开通，开通完成后再重试。";
export const CNBLOGS_MSG_DNR_MISSING =
  "扩展请求头规则未生效，请到 chrome://extensions 重新加载「Linggo 发布助手」后重试";
export const CNBLOGS_MSG_NEED_LOGIN = "未登录或登录已过期，请重新登录博客园";

/**
 * Identifiable non-empty probe title (empty title may only say「标题不能为空」).
 * Prefix lets users spot leftover probe drafts if DELETE fails.
 */
export const CNBLOGS_BLOG_PROBE_TITLE = "[Linggo] 写探测 ·";

/** Community markdown editor id used by the posts API. */
export const CNBLOGS_USING_EDITOR_ID = 5;

/** Sidebar write-gate budget — hang → inconclusive instead of endless「检测中」. */
export const CNBLOGS_WRITE_GATE_TIMEOUT_MS = 10_000;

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
function raceTimeout(promise, ms) {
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

/** @type {import('../types.js').PlatformAdapter} */
export const cnblogs = {
  id: "cnblogs",
  name: "博客园",
  color: "#2e7d32",
  loginUrl: "https://account.cnblogs.com/signin",
  authMode: "browser",
  capabilities: ["detect", "draft"],
  hostPermissions: [
    "https://i.cnblogs.com/*",
    "https://home.cnblogs.com/*",
    "https://account.cnblogs.com/*",
    "https://www.cnblogs.com/*",
  ],

  async ensureTransport() {
    return ensureCnblogsHeaderRules();
  },

  async checkAuth() {
    // Overlap DNR install with identity probes (zhihu/csdn are 1 request; cnblogs needs more).
    const dnrPromise = ensureCnblogsHeaderRules();
    const labeled = await probeCnblogsLogin({ enrichApiUser: true });
    if (!labeled.ok) {
      void dnrPromise.catch(() => false);
      return labeled;
    }

    const dnrOk = await dnrPromise.catch(() => false);
    let gate;
    try {
      gate = await raceTimeout(
        probeCnblogsWriteGate({ dnrOk }),
        CNBLOGS_WRITE_GATE_TIMEOUT_MS,
      );
    } catch (err) {
      if (err instanceof Error && err.message === "cnblogs-probe-timeout") {
        console.warn("[linggo-ext] cnblogs write-gate timed out");
        gate = { kind: "inconclusive" };
      } else {
        throw err;
      }
    }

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
    const dnrOk = await ensureCnblogsHeaderRules();
    if (!dnrOk) {
      throw new Error(CNBLOGS_MSG_DNR_MISSING);
    }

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

/**
 * Shared write client — probe and deliver use the same community POST shape.
 * @param {{ title: string, postBody: string, xsrf?: string|null }} opts
 */
export async function postCnblogsDraft(opts) {
  const xsrf = opts.xsrf ?? (await getXsrfToken());
  if (!xsrf) {
    return {
      ok: false,
      status: 0,
      text: "",
      json: null,
      error: "获取 XSRF-TOKEN 失败，请打开 https://i.cnblogs.com/posts/edit 后重试",
      xsrf: null,
    };
  }

  const body = buildCnblogsDeliverBody(opts.title, opts.postBody);

  const res = await fetchJsonWithCreds("https://i.cnblogs.com/api/posts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-xsrf-token": xsrf,
    },
    body: JSON.stringify(body),
  });

  return { ...res, xsrf, error: res.ok ? null : undefined };
}

/** Alias — probe uses the same body as deliver (no field divergence). */
export function buildCnblogsProbeBody(title, postBody) {
  return buildCnblogsDeliverBody(title, postBody);
}

/** @param {string} title @param {string} postBody */
export function buildCnblogsDeliverBody(title, postBody) {
  return {
    id: null,
    postType: 2,
    accessPermission: 0,
    title,
    url: null,
    postBody,
    categoryIds: null,
    categories: null,
    collectionIds: [],
    inSiteCandidate: false,
    inSiteHome: false,
    siteCategoryId: null,
    blogTeamIds: null,
    isPublished: false,
    displayOnHomePage: false,
    isAllowComments: true,
    includeInMainSyndication: false,
    isPinned: false,
    showBodyWhenPinned: false,
    isOnlyForRegisterUser: false,
    isUpdateDateAdded: false,
    entryName: null,
    description: null,
    featuredImage: null,
    tags: null,
    password: null,
    publishAt: null,
    datePublished: new Date().toISOString(),
    dateUpdated: null,
    isMarkdown: true,
    isDraft: true,
    autoDesc: null,
    changePostType: false,
    blogId: 0,
    author: null,
    removeScript: false,
    clientInfo: null,
    changeCreatedTime: false,
    canChangeCreatedTime: false,
    isContributeToImpressiveBugActivity: false,
    usingEditorId: CNBLOGS_USING_EDITOR_ID,
    sourceUrl: null,
  };
}

/**
 * Official navbar userinfo (cdn-www aggsite-new.min.js).
 * @returns {Promise<{ displayName?: string, blogApp?: string } | null>}
 */
async function probeAccountUserInfo() {
  try {
    const [htmlProbe, jsonProbe] = await Promise.all([
      fetchTextWithCreds("https://account.cnblogs.com/user/userinfo", {
        headers: {
          Accept: "text/html, */*;q=0.01",
          Referer: "https://www.cnblogs.com/",
        },
      }).catch(() => null),
      fetchJsonWithCreds("https://account.cnblogs.com/user/userinfo", {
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
 * Login / nick. Deliver must use enrichApiUser:false (no community-absent api/user).
 * @param {{ enrichApiUser?: boolean }} [opts]
 * @returns {Promise<import('../types.js').AuthResult>}
 */
async function probeCnblogsLogin(opts = {}) {
  const enrichApiUser = opts.enrichApiUser !== false;
  // Parallel identity probes — sequential account→api→home added ~1–2 RTT for little gain.
  const [account, api, home] = await Promise.all([
    probeAccountUserInfo(),
    enrichApiUser ? probeApiUser() : Promise.resolve(null),
    probeHomeCurrentUserInfo(),
  ]);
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
 * Pure decision for sidebar write-gate probe. Locked by unit tests against live fixtures.
 *
 * @param {{ status: number, text?: string, ok?: boolean, json?: any }} res
 * @returns {'opened'|'not_opened'|'need_login'|'inconclusive'}
 */
export function interpretCnblogsBlogProbeResponse(res) {
  const status = Number(res?.status) || 0;
  const text = String(res?.text || "");
  if (detectCnblogsBlogOpened(text) === false) return "not_opened";
  if (status === 401) return "need_login";
  if (status === 403) {
    // Explicit 未开通 already returned not_opened; other 403 → unknown.
    return "inconclusive";
  }

  const business = parseCnblogsApiErrors(text);
  // Empty-title must never mean blog-open (0.7.12 regression).
  if (/标题不能为空|标题.*必填|title.*required/i.test(business)) return "inconclusive";

  if (res?.ok && res?.json?.id) return "opened";

  // Whitelist against parsed business errors only (never raw body).
  if (status >= 400 && status < 500 && business && WRITE_GATE_PASSED_RE.test(business)) {
    return "opened";
  }

  return "inconclusive";
}

/**
 * Write-ready probe for draft platforms. Same POST shape as deliver.
 * HTML-only "opened" hints never promote when write probe is missing/inconclusive.
 *
 * @param {{ dnrOk?: boolean }} [opts]  Pass precomputed DNR result from checkAuth overlap.
 * @returns {Promise<{ kind: 'ready'|'need_blog'|'need_login'|'need_reload'|'inconclusive' }>}
 */
async function probeCnblogsWriteGate(opts = {}) {
  try {
    const dnrOk =
      typeof opts.dnrOk === "boolean" ? opts.dnrOk : await ensureCnblogsHeaderRules();
    if (!dnrOk) {
      console.warn("[linggo-ext] cnblogs DNR unavailable during write probe");
      return { kind: "need_reload" };
    }

    // One posts/edit warm: HTML「未开通」short-circuit + XSRF cookie.
    const page = await fetchTextWithCreds("https://i.cnblogs.com/posts/edit").catch(() => null);
    const fromHtml = page?.text ? detectCnblogsBlogOpened(page.text) : null;
    if (fromHtml === false) return { kind: "need_blog" };

    const xsrf = await getXsrfToken({ warmed: Boolean(page) });
    if (!xsrf) return { kind: "inconclusive" };

    const posted = await postCnblogsDraft({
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
    return { kind: "inconclusive" };
  } catch (err) {
    console.warn("[linggo-ext] cnblogs write-gate probe", err);
    return { kind: "inconclusive" };
  }
}

/**
 * @param {string|number} postId
 * @param {string} xsrf
 */
async function deleteCnblogsDraft(postId, xsrf) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchJsonWithCreds(`https://i.cnblogs.com/api/posts/${postId}`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-xsrf-token": xsrf,
        },
      });
      if (res.ok || res.status === 404) return;
    } catch (err) {
      console.warn("[linggo-ext] cnblogs probe DELETE", err);
    }
  }
  console.warn("[linggo-ext] cnblogs probe draft may remain", postId);
}

/**
 * Prefer server business errors (e.g. 未开通博客) over guessing CSRF/login.
 * Fixture from live 403: {"errors":["您没有开启博客！"],"type":2}
 *
 * @param {number} status
 * @param {string} text
 */
export function formatCnblogsWriteError(status, text) {
  const raw = String(text || "").trim();
  const business = parseCnblogsApiErrors(raw);
  if (business) {
    if (/没有开启博客|未开通博客|申请开通/i.test(business)) {
      return CNBLOGS_MSG_BLOG_NOT_OPENED;
    }
    if (business.length <= 80) {
      return `博客园返回：${business}`;
    }
    return "创建博客园草稿失败，请稍后重试";
  }

  if (status === 401) {
    return CNBLOGS_MSG_NEED_LOGIN;
  }
  if (status === 403) {
    return "博客园暂时拒绝了本次投递。请打开博客园后台确认登录状态后重试。";
  }
  return "创建博客园草稿失败，请稍后重试";
}

/**
 * @param {string} text
 * @returns {string}
 */
export function parseCnblogsApiErrors(text) {
  try {
    const json = JSON.parse(String(text || ""));
    if (Array.isArray(json?.errors) && json.errors.length) {
      return json.errors.map((e) => String(e).trim()).filter(Boolean).join("；");
    }
    if (typeof json?.error === "string" && json.error.trim()) return json.error.trim();
    if (typeof json?.message === "string" && json.message.trim()) return json.message.trim();
  } catch {
    /* not JSON */
  }
  return "";
}

/** Domains community tries for XSRF-TOKEN via cookies.getAll({ domain, name }). */
export const CNBLOGS_XSRF_DOMAINS = Object.freeze([
  "i.cnblogs.com",
  ".cnblogs.com",
  "cnblogs.com",
]);

/**
 * Pick raw XSRF cookie value — must NOT decodeURIComponent (community getCookie returns raw).
 * @param {Array<{ domain?: string, name?: string, value?: string }>} cookies
 * @param {string[]} [domainOrder]
 */
export function pickRawCnblogsXsrf(cookies, domainOrder = CNBLOGS_XSRF_DOMAINS) {
  const list = Array.isArray(cookies) ? cookies : [];
  for (const domain of domainOrder) {
    const needle = domain.replace(/^\./, "");
    const hit = list.find(
      (c) =>
        c?.name === "XSRF-TOKEN" &&
        c?.value &&
        String(c.domain || "").replace(/^\./, "").endsWith(needle),
    );
    if (hit?.value) return String(hit.value);
  }
  const any = list.find((c) => c?.name === "XSRF-TOKEN" && c?.value);
  return any?.value ? String(any.value) : null;
}

/**
 * Community getXsrfToken: warm posts/edit, then domain getAll — raw value.
 * Fail closed if getAll unavailable (url cookie API may decode %2B).
 * @param {{ warmed?: boolean }} [opts]
 */
async function getXsrfToken(opts = {}) {
  if (!opts.warmed) {
    await fetchTextWithCreds("https://i.cnblogs.com/posts/edit").catch(() => null);
  }

  if (!chrome.cookies?.getAll) return null;

  try {
    for (const domain of CNBLOGS_XSRF_DOMAINS) {
      const list = await chrome.cookies.getAll({ domain, name: "XSRF-TOKEN" });
      const raw = pickRawCnblogsXsrf(list, [domain]);
      if (raw) return raw;
    }
    const all = await chrome.cookies.getAll({ name: "XSRF-TOKEN" });
    return pickRawCnblogsXsrf(all);
  } catch (err) {
    console.warn("[linggo-ext] cnblogs XSRF cookie", err);
    return null;
  }
}
