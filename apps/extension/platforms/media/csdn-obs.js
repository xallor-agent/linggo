import { dataImageToBlob, cachedImageUpload } from "./image-data.js";
/**
 * CSDN Huawei OBS MediaProvider — signature → form upload → CDN URL.
 * Soft-fail via media/rewrite.js (keep original src + warnings).
 */

import { signCsdnRequest } from "../csdn/sign.js";
import { rewriteHtmlImages, rewriteMarkdownImages } from "./rewrite.js";

/**
 * @param {string} src
 */
export function isCsdnHostedImage(src) {
  return /csdnimg\.cn|csdn\.net|myhuaweicloud\.com/i.test(src);
}

/**
 * @param {string} raw
 */
function normalizeExt(raw) {
  const e = String(raw || "png")
    .toLowerCase()
    .replace("jpeg", "jpg")
    .replace("svg+xml", "svg");
  return ["jpg", "jpeg", "png", "gif", "webp"].includes(e) ? (e === "jpeg" ? "jpg" : e) : "png";
}

/**
 * @param {string} src
 * @returns {Promise<string>}
 */
export async function uploadCsdnImage(src) {
  let blob;
  let ext = "png";
  if (src.startsWith("data:image/")) {
    blob = dataImageToBlob(src);
    const m = src.match(/^data:image\/([a-z0-9+.-]+);/i);
    if (m) ext = normalizeExt(m[1]);
  } else {
    const r = await fetch(src, { credentials: "omit" });
    if (!r.ok) throw new Error(`fetch image ${r.status}`);
    blob = await r.blob();
    const pathExt = src.split("?")[0]?.split(".").pop()?.toLowerCase();
    if (pathExt) ext = normalizeExt(pathExt);
  }

  const apiPath = "/resource-api/v1/image/direct/upload/signature";
  const headers = await signCsdnRequest(apiPath, "POST");
  const sigRes = await fetch(`https://bizapi.csdn.net${apiPath}`, {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    credentials: "include",
    headers,
    body: JSON.stringify({
      imageTemplate: "",
      appName: "direct_blog_markdown",
      imageSuffix: ext,
    }),
  });
  const sigJson = await sigRes.json();
  if (Number(sigJson?.code) !== 200 || !sigJson?.data) {
    throw new Error(sigJson?.msg || sigJson?.message || "csdn upload signature failed");
  }

  const uploadData = sigJson.data;
  const customParam = uploadData.customParam || {};
  const form = new FormData();
  form.append("key", uploadData.filePath);
  form.append("policy", uploadData.policy);
  form.append("signature", uploadData.signature);
  form.append("callbackBody", uploadData.callbackBody);
  form.append("callbackBodyType", uploadData.callbackBodyType);
  form.append("callbackUrl", uploadData.callbackUrl);
  form.append("AccessKeyId", uploadData.accessId);
  form.append("x:rtype", customParam.rtype ?? "");
  form.append("x:filePath", customParam.filePath ?? "");
  form.append("x:isAudit", String(customParam.isAudit ?? ""));
  form.append("x:x-image-app", customParam["x-image-app"] ?? "");
  form.append("x:type", customParam.type ?? "");
  form.append("x:x-image-suffix", customParam["x-image-suffix"] ?? ext);
  form.append("x:username", customParam.username ?? "");
  form.append("file", blob, `image.${ext}`);

  const obsRes = await fetch(uploadData.host, { method: "POST", body: form, signal: AbortSignal.timeout(60000) });
  const obsJson = await obsRes.json();
  const imageUrl = obsJson?.data?.imageUrl;
  if (Number(obsJson?.code) !== 200 || !imageUrl) {
    throw new Error(obsJson?.msg || obsJson?.message || "csdn OBS upload failed");
  }
  return String(imageUrl);
}

/**
 * @param {string} markdown
 * @returns {Promise<{ markdown: string, warnings: string[] }>}
 */
export async function materializeCsdnMarkdownImages(markdown, upload = uploadCsdnImage) {
  return rewriteMarkdownImages(markdown, {
    shouldSkip: isCsdnHostedImage,
    upload,
    logTag: "csdn-obs",
  });
}

/**
 * @param {string} html
 * @returns {Promise<{ html: string, warnings: string[] }>}
 */
export async function materializeCsdnHtmlImages(html, upload = uploadCsdnImage) {
  return rewriteHtmlImages(html, {
    shouldSkip: isCsdnHostedImage,
    upload,
    logTag: "csdn-obs",
  });
}

/** @type {import('../types.js').MediaProvider} */
export const csdnObsProvider = {
  id: "csdn-obs",
  upload: uploadCsdnImage,
  async materialize(input) {
    const warnings = [];
    const upload = cachedImageUpload(uploadCsdnImage);
    let markdown = input.markdown;
    let html = input.html;
    if (markdown != null) {
      const md = await materializeCsdnMarkdownImages(String(markdown), upload);
      markdown = md.markdown;
      warnings.push(...md.warnings);
    }
    if (html != null) {
      const h = await materializeCsdnHtmlImages(String(html), upload);
      html = h.html;
      warnings.push(...h.warnings);
    }
    return { markdown, html, warnings };
  },
};
