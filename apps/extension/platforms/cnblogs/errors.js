/**
 * Product-facing cnblogs write errors — prefer business errors[] over CSRF guesswork.
 */

import {
  CNBLOGS_MSG_BLOG_NOT_OPENED,
  CNBLOGS_MSG_NEED_LOGIN,
} from "./constants.js";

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
