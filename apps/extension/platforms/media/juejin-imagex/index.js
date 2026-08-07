/**
 * Juejin ImageX MediaProvider — markdown image rewrite for mark_content.
 *
 * Soft-fail via media/rewrite.js. Adapter only declares mediaProviderId: "juejin-imagex".
 */

import { rewriteMarkdownImages } from "../rewrite.js";
import { isJuejinHostedImage } from "./hosted.js";
import { createImageXSession, uploadSrcViaImageX } from "./upload.js";

export { isJuejinHostedImage, isUploadableImageSrc } from "./hosted.js";
export { crc32Hex } from "./crc32.js";
export { signAws4Request, canonicalQueryString } from "./aws4.js";
export { uploadBlobViaImageX, uploadSrcViaImageX, createImageXSession } from "./upload.js";

/**
 * @param {string} markdown
 * @returns {Promise<{ markdown: string, warnings: string[] }>}
 */
export async function materializeJuejinMarkdownImages(markdown) {
  const session = createImageXSession();
  return rewriteMarkdownImages(markdown, {
    shouldSkip: isJuejinHostedImage,
    upload: (src) => uploadSrcViaImageX(src, { session }),
    logTag: "juejin-imagex",
  });
}

/** @type {import('../../types.js').MediaProvider} */
export const juejinImagexProvider = {
  id: "juejin-imagex",
  async materialize(input) {
    const warnings = [];
    let markdown = input.markdown;
    if (markdown != null) {
      const md = await materializeJuejinMarkdownImages(String(markdown));
      markdown = md.markdown;
      warnings.push(...md.warnings);
    }
    // Juejin deliver uses mark_content (markdown); html is unused but accepted for contract parity.
    return { markdown, html: input.html, warnings };
  },
};
