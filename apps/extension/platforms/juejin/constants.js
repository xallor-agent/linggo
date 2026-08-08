/** Shared juejin product copy / API hosts (non-ImageX). */

export const JUEJIN_MSG_DNR_MISSING =
  "掘金运输层未就绪，请重载 Linggo 扩展后再试";
export const JUEJIN_MSG_NEED_LOGIN = "未登录掘金，请打开 juejin.cn 登录后再投递";
export const JUEJIN_MSG_NEED_MARKDOWN = "掘金投递需要 Markdown 正文（claim 未提供 contentMarkdown）";

export const JUEJIN_API_ORIGIN = "https://api.juejin.cn";
export const JUEJIN_SITE_ORIGIN = "https://juejin.cn";
/** ByteDance app id — required query on api.juejin.cn (omit → err_no=2 参数错误). */
export const JUEJIN_AID = "2608";

/**
 * Build api.juejin.cn URL with aid (+ optional spider=0).
 * @param {string} path  e.g. `/user_api/v1/user/get` or full path with leading /
 * @param {Record<string, string>} [extraQuery]
 */
export function juejinApiUrl(path, extraQuery = {}) {
  const p = path.startsWith("/") ? path : `/${path}`;
  const u = new URL(`${JUEJIN_API_ORIGIN}${p}`);
  u.searchParams.set("aid", JUEJIN_AID);
  u.searchParams.set("spider", "0");
  for (const [k, v] of Object.entries(extraQuery)) {
    if (v != null && String(v).trim()) u.searchParams.set(k, String(v));
  }
  return u.toString();
}
