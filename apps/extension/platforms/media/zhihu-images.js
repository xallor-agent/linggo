import { dataImageToBlob } from "./image-data.js";
/**
 * Zhihu article image MediaProvider — upload via zhuanlan uploaded_images.
 * Soft-fail via media/rewrite.js (keep original src + warnings).
 */

import { rewriteHtmlImages } from "./rewrite.js";

/**
 * @param {Blob} blob
 * @param {string} [filename]
 */
async function uploadZhihuImageBlob(blob, filename = "diagram.png") {
  const form = new FormData();
  form.append("source", "article");
  form.append("url", "");
  form.append("picture", blob, filename);

  const res = await fetch("https://zhuanlan.zhihu.com/api/uploaded_images", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json, text/plain, */*",
      "x-requested-with": "fetch",
      Origin: "https://zhuanlan.zhihu.com",
      Referer: "https://zhuanlan.zhihu.com/write",
    },
    body: form,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`image upload ${res.status}: ${text.slice(0, 160)}`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`image upload: bad JSON ${text.slice(0, 80)}`);
  }
  const src = data.src || data.url || data.data?.src;
  if (!src) throw new Error("image upload: missing src");
  return String(src);
}

/**
 * @param {string} src
 */
export function isZhihuHostedImage(src) {
  return /zhimg\.com/i.test(src) || /zhihu\.com\/equation/i.test(src);
}

/**
 * @param {string} src
 */
async function uploadZhihuImageSrc(src) {
  let blob;
  let name = `linggo-${Date.now()}.png`;
  if (src.startsWith("data:image/")) {
    blob = dataImageToBlob(src);
    if (src.startsWith("data:image/svg+xml")) name = name.replace(/\.png$/, ".svg");
  } else {
    const r = await fetch(src, { credentials: "omit" });
    if (!r.ok) throw new Error(`fetch image ${r.status}`);
    blob = await r.blob();
  }
  return uploadZhihuImageBlob(blob, name);
}

/**
 * @param {string} html
 * @returns {Promise<{ html: string, warnings: string[] }>}
 */
export async function materializeZhihuHtmlImages(html) {
  return rewriteHtmlImages(html, {
    shouldSkip: isZhihuHostedImage,
    upload: uploadZhihuImageSrc,
    logTag: "zhihu-images",
  });
}

/** @type {import('../types.js').MediaProvider} */
export const zhihuImagesProvider = {
  id: "zhihu-images",
  async upload(dataUri) {
    return uploadZhihuImageBlob(dataImageToBlob(dataUri));
  },
  async materialize(input) {
    const html = String(input.html || "");
    const result = await materializeZhihuHtmlImages(html);
    return { html: result.html, warnings: result.warnings };
  },
};
