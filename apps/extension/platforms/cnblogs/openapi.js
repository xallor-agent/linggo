/**
 * Cnblogs OpenAPI PAT publish — official blog backend API.
 * Docs: https://www.cnblogs.com/cmt/articles/19246558
 *
 * POST https://i.cnblogs.com/openapi/v1/posts
 * Authorization: Bearer <PAT>
 * Authorization-Type: pat
 */

import { fetchJsonWithCreds } from "../shared/probe.js";
import {
  CNBLOGS_MSG_PAT_FORBIDDEN,
  CNBLOGS_MSG_PAT_INVALID,
} from "./constants.js";
import { parseCnblogsApiErrors } from "./errors.js";

/**
 * @param {{ title: string, body: string, token: string }} opts
 * @returns {Promise<{
 *   ok: boolean,
 *   status: number,
 *   text: string,
 *   json: any,
 *   postId?: string,
 *   postUrl?: string,
 *   error?: string,
 *   credentialInvalid?: boolean,
 * }>}
 */
export async function postCnblogsOpenApiPublish(opts) {
  const token = String(opts.token || "").trim();
  if (!token) {
    return {
      ok: false,
      status: 0,
      text: "",
      json: null,
      error: CNBLOGS_MSG_PAT_INVALID,
      credentialInvalid: true,
    };
  }

  const res = await fetchJsonWithCreds("https://i.cnblogs.com/openapi/v1/posts", {
    method: "POST",
    credentials: "omit",
    headers: {
      Authorization: `Bearer ${token}`,
      "Authorization-Type": "pat",
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(buildCnblogsOpenApiBody(opts.title, opts.body)),
  });

  if (res.status === 401) {
    return {
      ...res,
      error: CNBLOGS_MSG_PAT_INVALID,
      credentialInvalid: true,
    };
  }
  if (res.status === 403) {
    return {
      ...res,
      error: CNBLOGS_MSG_PAT_FORBIDDEN,
      credentialInvalid: true,
    };
  }

  if (!res.ok) {
    return {
      ...res,
      error: formatCnblogsOpenApiError(res.status, res.text),
    };
  }

  const parsed = pickOpenApiPostResult(res.json);
  if (!parsed.postId) {
    return {
      ...res,
      ok: false,
      error: "博客园直发成功但未返回文章 id，请到博客园后台确认",
    };
  }

  return {
    ...res,
    ok: true,
    postId: parsed.postId,
    postUrl: parsed.postUrl,
  };
}

/** @param {string} title @param {string} body */
export function buildCnblogsOpenApiBody(title, body) {
  return {
    title: String(title || "").trim(),
    body: String(body || ""),
    postFormat: "Markdown",
    isPublished: true,
  };
}

/**
 * @param {any} json
 * @returns {{ postId?: string, postUrl?: string }}
 */
export function pickOpenApiPostResult(json) {
  const value = json?.value && typeof json.value === "object" ? json.value : json;
  const postId = value?.postId ?? value?.id ?? value?.PostId;
  const postUrl = value?.postUrl ?? value?.url ?? value?.PostUrl;
  return {
    postId: postId != null && String(postId).trim() ? String(postId) : undefined,
    postUrl: typeof postUrl === "string" && postUrl.trim() ? postUrl.trim() : undefined,
  };
}

/**
 * @param {number} status
 * @param {string} text
 */
export function formatCnblogsOpenApiError(status, text) {
  const business = parseCnblogsApiErrors(text);
  if (business) {
    if (business.length <= 80) return `博客园返回：${business}`;
    return "博客园直发失败，请稍后重试";
  }
  if (status === 401) return CNBLOGS_MSG_PAT_INVALID;
  if (status === 403) return CNBLOGS_MSG_PAT_FORBIDDEN;
  return "博客园直发失败，请稍后重试";
}
