/**
 * Cnblogs write path — POST /api/posts + XSRF (community control flow).
 */

import {
  DELIVER_FETCH_TIMEOUT_MS,
  fetchJsonWithCreds,
  fetchTextWithCreds,
} from "../shared/probe.js";
import { CNBLOGS_USING_EDITOR_ID, CNBLOGS_XSRF_DOMAINS } from "./constants.js";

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
    timeoutMs: DELIVER_FETCH_TIMEOUT_MS,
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
 * Read raw XSRF via cookies.getAll (fail closed if unavailable — url API may decode %2B).
 * Exported for sidebar write-gate to overlap cookie read with posts/edit.
 * @returns {Promise<string|null>}
 */
export async function readXsrfFromCookies() {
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

/**
 * XSRF for write path:
 * - Prefer existing cookie (deliver hot path — skip posts/edit when possible)
 * - Warm posts/edit only when cookie missing (or caller already warmed write-gate)
 * @param {{ warmed?: boolean }} [opts]
 */
export async function getXsrfToken(opts = {}) {
  if (opts.warmed) {
    return readXsrfFromCookies();
  }

  const existing = await readXsrfFromCookies();
  if (existing) return existing;

  await fetchTextWithCreds("https://i.cnblogs.com/posts/edit", {
    timeoutMs: DELIVER_FETCH_TIMEOUT_MS,
  }).catch(() => null);
  return readXsrfFromCookies();
}

/**
 * @param {string|number} postId
 * @param {string} xsrf
 */
export async function deleteCnblogsDraft(postId, xsrf) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetchJsonWithCreds(`https://i.cnblogs.com/api/posts/${postId}`, {
        method: "DELETE",
        timeoutMs: DELIVER_FETCH_TIMEOUT_MS,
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
