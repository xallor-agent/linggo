/**
 * WeChat OA HTML reshape (clean-room, behavior from Wechatsync weixin adapter).
 *
 * Rules:
 * - Inline platform CSS onto tags (mp editor prefers inline styles; juice-equivalent)
 * - Strip non-WeChat external links (keep text)
 * - Compact whitespace between tags
 * - Wrap body in a section shell
 */

import { compactHtmlOutsidePre } from "../../shared/dom-preprocess.js";

const KEEP_LINK_HOSTS = ["mp.weixin.qq.com", "weixin.qq.com"];

/** Default reading styles used by community weixin adapter. */
const TAG_STYLES: Record<string, string> = {
  p: "color: rgb(51, 51, 51); font-size: 15px; line-height: 1.75em; margin: 0 0 1em 0;",
  h1: "font-weight: bold; font-size: 1.25em; line-height: 1.4em; margin: 1em 0 0.5em 0;",
  h2: "font-weight: bold; font-size: 1.125em; margin: 1em 0 0.5em 0;",
  h3: "font-weight: bold; font-size: 1.05em; margin: 0.8em 0 0.4em 0;",
  h4: "font-weight: bold; font-size: 1em; margin: 0.8em 0 0.4em 0;",
  h5: "font-weight: bold; font-size: 1em; margin: 0.8em 0 0.4em 0;",
  h6: "font-weight: bold; font-size: 1em; margin: 0.8em 0 0.4em 0;",
  ul: "margin: 1em 0; padding-left: 2em;",
  ol: "margin: 1em 0; padding-left: 2em;",
  li: "margin-bottom: 0.4em;",
  blockquote: "border-left: 4px solid #ddd; padding-left: 1em; margin: 1em 0; color: #666;",
  pre: "font-family: monospace; white-space: pre; margin: 1em 0;",
  code: "font-family: monospace;",
  hr: "border: none; border-top: 1px solid #ddd; margin: 1.5em 0;",
  img: "max-width: 100%; vertical-align: middle;",
  strong: "font-weight: bolder;",
  b: "font-weight: bolder;",
  em: "font-style: italic;",
  i: "font-style: italic;",
};

function mergeStyle(existing: string | null, next: string): string {
  const a = (existing || "").trim().replace(/;?\s*$/, "");
  if (!a) return next;
  return `${a}; ${next}`;
}

/** Apply WeChat reading styles as inline style attrs (no juice dependency). */
export function applyWechatInlineStyles(html: string): string {
  const tags = Object.keys(TAG_STYLES).join("|");
  const re = new RegExp(`<(${tags})(\\s[^>]*)?>`, "gi");
  return html.replace(re, (full, tag: string, attrs = "") => {
    const key = tag.toLowerCase();
    const style = TAG_STYLES[key];
    if (!style) return full;
    if (/\sstyle\s*=\s*"/i.test(attrs)) {
      const merged = attrs.replace(/\sstyle\s*=\s*"([^"]*)"/i, (_m: string, cur: string) => {
        return ` style="${mergeStyle(cur, style)}"`;
      });
      return `<${tag}${merged}>`;
    }
    return `<${tag}${attrs} style="${style}">`;
  });
}

/** Remove non-WeChat <a href>; keep inner text. */
export function stripWechatExternalLinks(html: string): string {
  return html.replace(
    /<a\s+[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (match, href: string, text: string) => {
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("javascript:") ||
        KEEP_LINK_HOSTS.some((h) => href.includes(h))
      ) {
        return match;
      }
      return text;
    },
  );
}

/**
 * Final WeChat HTML shell: strip external links → styles → compact → section wrap.
 */
export function toWechatHtml(html: string): string {
  let body = stripWechatExternalLinks(html);
  body = applyWechatInlineStyles(body);
  body = compactHtmlOutsidePre(body);
  return `<section style="margin-left: 6px; margin-right: 6px; line-height: 1.75em;">${body}</section>`;
}
