/**
 * Shared markdown/HTML image rewrite for MediaProviders.
 *
 * Contract:
 * - Soft-fail: upload errors → warnings + keep original src (never throw from rewrite*).
 * - Per-src cache within one pass.
 * - Platform keeps upload protocol + shouldSkip (CDN / equation / …).
 */

/**
 * @param {string} src
 */
export function isHttpOrDataImageSrc(src) {
  const s = String(src || "").trim();
  return s.startsWith("data:image/") || /^https?:\/\//i.test(s);
}

/**
 * @typedef {{
 *   shouldSkip?: (src: string) => boolean,
 *   upload: (src: string) => Promise<string>,
 *   logTag?: string,
 * }} RewriteImageOpts
 */

/**
 * Rewrite `![alt](src)` images. Soft-fail keeps original markdown for that image.
 * @param {string} markdown
 * @param {RewriteImageOpts} opts
 * @returns {Promise<{ markdown: string, warnings: string[] }>}
 */
export async function rewriteMarkdownImages(markdown, opts) {
  const warnings = [];
  const logTag = opts.logTag || "media";
  const re = /!\[([^\]]*)\]\(([^)]+)\)/g;
  const found = [...markdown.matchAll(re)];
  if (!found.length) return { markdown, warnings };

  const cache = new Map();
  let out = markdown;

  for (const m of found) {
    const full = m[0];
    const alt = m[1] ?? "";
    const src = (m[2] ?? "").trim();
    if (!src || !isHttpOrDataImageSrc(src)) continue;
    if (opts.shouldSkip?.(src)) continue;

    let cdn = cache.get(src);
    if (!cdn) {
      try {
        cdn = await opts.upload(src);
        cache.set(src, cdn);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(msg);
        console.warn(`[linggo-ext] ${logTag} md image`, src.slice(0, 48), err);
        continue;
      }
    }
    out = out.replace(full, `![${alt}](${cdn})`);
  }

  return { markdown: out, warnings };
}

/**
 * Rewrite `<img … src="…">` attributes. Soft-fail keeps original src.
 * @param {string} html
 * @param {RewriteImageOpts} opts
 * @returns {Promise<{ html: string, warnings: string[] }>}
 */
export async function rewriteHtmlImages(html, opts) {
  const warnings = [];
  const logTag = opts.logTag || "media";
  const re = /(<img\b[^>]*?\bsrc=")([^"]+)(")/gi;
  const found = [...html.matchAll(re)];
  if (!found.length) return { html, warnings };

  const cache = new Map();
  let out = html;

  for (const m of found) {
    const full = m[0];
    const prefix = m[1];
    const src = m[2];
    const suffix = m[3];
    if (!src || !isHttpOrDataImageSrc(src)) continue;
    if (opts.shouldSkip?.(src)) continue;

    let cdn = cache.get(src);
    if (!cdn) {
      try {
        cdn = await opts.upload(src);
        cache.set(src, cdn);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(msg);
        console.warn(`[linggo-ext] ${logTag} html image`, src.slice(0, 48), err);
        continue;
      }
    }
    out = out.replace(full, `${prefix}${cdn}${suffix}`);
  }

  return { html: out, warnings };
}
