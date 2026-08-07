/**
 * Skip rewrite when the image is already on Juejin / ByteDance CDN.
 * @param {string} src
 */
export function isJuejinHostedImage(src) {
  const s = String(src || "");
  return /juejin\.cn|byteimg\.com|p\d+-juejin/i.test(s);
}

/**
 * Only upload absolute http(s) or data:image sources.
 * @param {string} src
 */
export function isUploadableImageSrc(src) {
  const s = String(src || "").trim();
  if (!s) return false;
  if (isJuejinHostedImage(s)) return false;
  return s.startsWith("data:image/") || /^https?:\/\//i.test(s);
}
