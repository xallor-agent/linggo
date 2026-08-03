/**
 * CSDN markdown prep (clean-room from Wechatsync csdn adapter).
 * CSDN md editor wants Markdown; HTML is a derived preview.
 */

import { prepareMarkdown } from "../../shared/md.js";

/** Normalize markdown for CSDN md editor / API `markdowncontent`. */
export function prepareCsdnMarkdown(bodyMarkdown: string, title?: string): string {
  let md = prepareMarkdown(bodyMarkdown, { dropLeadingH1: true });

  // Ensure a title heading exists when body has none (CSDN editor UX).
  if (title?.trim() && !/^#\s+/m.test(md)) {
    /* title is a separate API field — do not inject into body */
  }

  // Normalize newlines; trim trailing spaces on lines (harmless for fences via line-wise).
  md = md.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "");

  return md.trim();
}
