/**
 * Adapter-facing MediaProvider helper — one call site for deliver paths.
 */

import { getMediaProvider } from "./registry.js";

/**
 * @param {string | undefined} mediaProviderId
 * @param {{ markdown?: string, html?: string }} input
 * @returns {Promise<{ markdown?: string, html?: string, warnings: string[] }>}
 */
export async function applyMediaProvider(mediaProviderId, input) {
  /** @type {string[]} */
  const warnings = [];
  let markdown = input.markdown;
  let html = input.html;

  if (!mediaProviderId) {
    return { markdown, html, warnings };
  }

  const provider = getMediaProvider(mediaProviderId);
  if (!provider) {
    console.warn(`[linggo-ext] media provider missing: ${mediaProviderId}`);
    warnings.push(`图床未就绪（${mediaProviderId}）`);
    return { markdown, html, warnings };
  }

  const media = await provider.materialize({ markdown, html });
  if (media.markdown !== undefined) markdown = media.markdown;
  if (media.html !== undefined) html = media.html;
  if (Array.isArray(media.warnings) && media.warnings.length) {
    warnings.push(...media.warnings);
  }
  return { markdown, html, warnings };
}
