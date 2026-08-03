import { marked } from "marked";

marked.setOptions({
  gfm: true,
  breaks: false,
});

/** CommonMark/GFM → HTML via marked. */
export function mdToHtml(md: string): string {
  const html = marked.parse(md, { async: false });
  if (typeof html !== "string") {
    throw new Error("marked.parse returned non-string; expected sync mode");
  }
  return html.trim();
}

export function stripFrontmatter(md: string): string {
  return md.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
}

export function stripWikilinks(md: string): string {
  return md.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, "$1");
}

/** Shared markdown prep before platform-specific reshape. */
export function prepareMarkdown(
  bodyMarkdown: string,
  opts?: { dropLeadingH1?: boolean },
): string {
  let md = stripFrontmatter(bodyMarkdown);
  md = stripWikilinks(md).trim();
  if (opts?.dropLeadingH1) {
    md = md.replace(/^#\s+.+(?:\r?\n)+/, "");
  }
  return md.trim();
}
