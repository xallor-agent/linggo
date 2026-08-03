/**
 * Post-process generic HTML into Zhihu Draft.js–friendly markup.
 * Rules aligned with Wechatsync zhihu adapter + Obsidian md-to-zhihu handlers.
 */

import { preprocessDraftHtml } from "./shared/dom-preprocess.js";

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function getAttr(tag: string, name: string): string | null {
  const re = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i");
  const m = tag.match(re);
  return m ? m[1]! : null;
}

function setOrReplaceAttr(tagInner: string, name: string, value: string): string {
  const re = new RegExp(`\\s*\\b${name}\\s*=\\s*"[^"]*"`, "i");
  if (re.test(tagInner)) {
    return tagInner.replace(re, ` ${name}="${escapeAttr(value)}"`);
  }
  return `${tagInner} ${name}="${escapeAttr(value)}"`;
}

/** PNG IHDR width/height from data URI (browser + Node). */
function pngSizeFromDataUri(src: string): { width: number; height: number } | null {
  const m = src.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)/i);
  if (!m?.[1]) return null;
  try {
    let bytes: Uint8Array;
    if (typeof Buffer !== "undefined") {
      bytes = Buffer.from(m[1], "base64");
    } else {
      const bin = atob(m[1]);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    }
    if (bytes.length < 24) return null;
    // PNG signature + IHDR length/type; width/height at bytes 16..23
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16);
    const height = view.getUint32(20);
    if (!width || !height) return null;
    return { width, height };
  } catch {
    return null;
  }
}

function transformTables(html: string): string {
  // Unwrap figure-wrapped tables (Wechatsync)
  let result = html.replace(
    /<figure[^>]*>\s*(<table[\s\S]*?<\/table>)\s*<\/figure>/gi,
    "$1",
  );

  result = result.replace(/<table[^>]*>([\s\S]*?)<\/table>/gi, (_match, tableContent: string) => {
    const theadMatch = tableContent.match(/<thead[^>]*>([\s\S]*?)<\/thead>/i);
    const tbodyMatch = tableContent.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);

    let headerRows = "";
    let bodyRows = "";

    if (theadMatch) {
      headerRows = theadMatch[1]!
        .replace(/<td([^>]*)>/gi, "<th$1>")
        .replace(/<\/td>/gi, "</th>");
    }

    if (tbodyMatch) {
      bodyRows = tbodyMatch[1]!;
    } else {
      bodyRows = tableContent
        .replace(/<thead[^>]*>[\s\S]*?<\/thead>/gi, "")
        .replace(/<\/?tbody[^>]*>/gi, "");
    }

    if (!theadMatch) {
      const firstRowMatch = bodyRows.match(/<tr[^>]*>([\s\S]*?)<\/tr>/i);
      if (firstRowMatch) {
        const firstRowContent = firstRowMatch[1]!;
        if (/<th[^>]*>/i.test(firstRowContent) && !/<td[^>]*>/i.test(firstRowContent)) {
          headerRows = firstRowMatch[0];
          bodyRows = bodyRows.replace(firstRowMatch[0], "");
        }
      }
    }

    return (
      `<table data-draft-node="block" data-draft-type="table" data-size="normal" data-row-style="normal">` +
      `<tbody>${headerRows}${bodyRows}</tbody></table>`
    );
  });

  return result;
}

function transformLinkCards(html: string): string {
  let result = html.replace(
    /<a\b([^>]*)>([\s\S]*?)<\/a>/gi,
    (_m, attrs: string, inner: string) => {
      if (!/\btitle\s*=\s*"card"/i.test(attrs)) return _m;
      const href = getAttr(`a ${attrs}`, "href") ?? "";
      const titleText = inner.replace(/<[^>]+>/g, "").trim();
      let a = attrs;
      a = a.replace(/\s*\btitle\s*=\s*"card"/i, "");
      a = setOrReplaceAttr(a, "href", href);
      if (!/data-draft-node=/i.test(a)) a += ' data-draft-node="block"';
      if (!/data-draft-type=/i.test(a)) a += ' data-draft-type="link-card"';
      if (!/data-draft-title=/i.test(a)) a += ` data-draft-title="${escapeAttr(titleText)}"`;
      if (!/data-draft-cover=/i.test(a)) a += ' data-draft-cover=""';
      return `<a${a}>${inner}</a>`;
    },
  );

  // Card links must not sit inside <p> (Obsidian paragraph handler)
  result = result.replace(
    /<p>\s*(<a\b[^>]*data-draft-type="link-card"[^>]*>[\s\S]*?<\/a>)\s*<\/p>/gi,
    "$1",
  );
  return result;
}

function enrichImgTag(imgTag: string): string {
  if (/\beeimg\s*=/i.test(imgTag)) return imgTag;

  let attrs = imgTag.replace(/^<img\b/i, "").replace(/\/?>$/i, "");
  const alt = getAttr(`img ${attrs}`, "alt") ?? "";
  const src = getAttr(`img ${attrs}`, "src") ?? "";

  if (alt && !/\bdata-caption\s*=/i.test(attrs)) {
    attrs = setOrReplaceAttr(attrs, "data-caption", alt);
  }

  if (src && !/\bdata-rawwidth\s*=/i.test(attrs)) {
    const size = pngSizeFromDataUri(src);
    if (size) {
      attrs = setOrReplaceAttr(attrs, "data-rawwidth", String(size.width));
      attrs = setOrReplaceAttr(attrs, "data-rawheight", String(size.height));
    }
  }

  return `<img${attrs}>`;
}

function transformFigures(html: string): string {
  // <p><img></p> → figure (skip equation eeimg)
  let result = html.replace(/<p>\s*(<img\b[^>]*>)\s*<\/p>/gi, (_m, img: string) => {
    if (/\beeimg\s*=/i.test(img)) return _m;
    return `<figure data-size="normal">${enrichImgTag(img)}</figure>`;
  });

  // Existing figures: enrich inner img
  result = result.replace(
    /<figure\b([^>]*)>([\s\S]*?)<\/figure>/gi,
    (_m, fAttrs: string, inner: string) => {
      let fa = fAttrs;
      if (!/\bdata-size\s*=/i.test(fa)) fa += ' data-size="normal"';
      const nextInner = inner.replace(/<img\b[^>]*>/gi, (img) => enrichImgTag(img));
      return `<figure${fa}>${nextInner}</figure>`;
    },
  );

  return result;
}

function transformCodeBlocks(html: string): string {
  return html.replace(
    /<pre><code class="language-([^"]+)">/gi,
    '<pre lang="$1"><code class="language-$1">',
  );
}

/**
 * Strip inline style and non-draft data-* (keep data-draft-* + figure sizing attrs).
 * Clean-room of Wechatsync transformContent attr cleanup.
 */
export function stripZhihuUnsafeAttrs(html: string): string {
  return html
    // Require whitespace before `style=` so `data-row-style` is not mangled.
    .replace(/\sstyle="[^"]*"/gi, "")
    .replace(/\sdata-(?!draft|caption|rawwidth|rawheight|size|row-style)[a-z0-9-]+="[^"]*"/gi, "");
}

/**
 * Final publish-safe cleanup after Draft transforms / diagram inject.
 * Empty-block + compact use DOM TreeWalker rules (Wechatsync content-processor).
 */
export function sanitizeZhihuPublishHtml(html: string): string {
  let result = stripZhihuUnsafeAttrs(html);
  result = preprocessDraftHtml(result);
  return result;
}

/**
 * Reshape generic HTML into Zhihu Draft.js–friendly markup.
 */
export function toZhihuHtml(html: string): string {
  let result = html;
  result = transformTables(result);
  result = transformLinkCards(result);
  result = transformCodeBlocks(result);
  result = transformFigures(result);
  return sanitizeZhihuPublishHtml(result);
}
