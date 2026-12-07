/**
 * Local brand icons — files downloaded from the same favicon URLs as
 * Wechatsync public adapters (`references/wechatsync/.../adapters/platforms/*.ts`).
 * Do not invent glyph placeholders.
 */
export const PLATFORM_ICON_FILES = Object.freeze({
  zhihu: "zhihu.ico",
  csdn: "csdn.ico",
  juejin: "juejin.png",
  cnblogs: "cnblogs.ico",
  xiaohongshu: "xiaohongshu.ico",
  wechat_oa: "wechat_oa.png",
  toutiao: "toutiao.ico",
  bilibili: "bilibili.ico",
});

/** @param {string} platformId */
export function platformIconUrl(platformId) {
  const file = PLATFORM_ICON_FILES[platformId];
  if (!file || typeof chrome === "undefined" || !chrome.runtime?.getURL) return "";
  return chrome.runtime.getURL(`icons/platforms/${file}`);
}
