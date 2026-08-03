/**
 * Document outline from ATX headings (# … ######).
 * Skips YAML frontmatter; ignores setext / headings inside fences.
 */

import { marked } from "marked";

export type OutlineItem = {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  /** Raw heading text as written in Markdown (may include `code`, **bold**, …). */
  text: string;
  /** 0-based line index in the source markdown. */
  line: number;
};

const FENCE_RE = /^(`{3,}|~{3,})/;

marked.setOptions({ gfm: true, breaks: false });

/** Inline MD → HTML for outline labels (`code`, emphasis, links…). */
export function outlineLabelHtml(inlineMarkdown: string): string {
  const html = marked.parseInline(inlineMarkdown, { async: false });
  if (typeof html !== "string") {
    throw new Error("marked.parseInline returned non-string");
  }
  return html.trim();
}

/** Inline MD → plain text (tooltip + scroll match against DOM textContent). */
export function outlinePlainText(inlineMarkdown: string): string {
  return outlineLabelHtml(inlineMarkdown)
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function bodyStartLine(lines: string[]): number {
  if (lines[0]?.trim() !== "---") return 0;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i]!.trim() === "---") return i + 1;
  }
  return 0;
}

export function extractOutline(
  markdown: string,
  opts?: { dropLeadingH1?: boolean },
): OutlineItem[] {
  const lines = markdown.split(/\r?\n/);
  const start = bodyStartLine(lines);
  const items: OutlineItem[] = [];
  let inFence = false;
  let fenceMark = "";

  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const fence = FENCE_RE.exec(line.trimStart());
    if (fence) {
      const mark = fence[1]!;
      if (!inFence) {
        inFence = true;
        fenceMark = mark[0]!;
      } else if (mark[0] === fenceMark) {
        inFence = false;
        fenceMark = "";
      }
      continue;
    }
    if (inFence) continue;

    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const text = m[2]!.replace(/\s+/g, " ").trim();
    if (!text) continue;
    items.push({
      level: m[1]!.length as OutlineItem["level"],
      text,
      line: i,
    });
  }

  if (opts?.dropLeadingH1 && items[0]?.level === 1) {
    return items.slice(1);
  }
  return items;
}

export function countDirectChildren(items: OutlineItem[], index: number): number {
  const parent = items[index];
  if (!parent) return 0;
  let minChildLevel = Infinity;
  let count = 0;
  for (let j = index + 1; j < items.length; j += 1) {
    const child = items[j]!;
    if (child.level <= parent.level) break;
    if (child.level < minChildLevel) {
      minChildLevel = child.level;
      count = 1;
    } else if (child.level === minChildLevel) {
      count += 1;
    }
  }
  return count;
}

export function canCollapseOutline(items: OutlineItem[], index: number): boolean {
  return countDirectChildren(items, index) >= 2;
}

export function isOutlineItemHidden(
  items: OutlineItem[],
  index: number,
  collapsedLines: ReadonlySet<number>,
): boolean {
  if (!collapsedLines.size) return false;
  const item = items[index];
  if (!item) return false;

  let guardLevel = item.level;
  for (let i = index - 1; i >= 0; i -= 1) {
    const prev = items[i]!;
    if (prev.level >= guardLevel) continue;
    if (collapsedLines.has(prev.line)) return true;
    guardLevel = prev.level;
  }
  return false;
}

export const OUTLINE_INDENT_REM = 1.05;

export function outlineDisplayDepth(items: OutlineItem[], index: number): number {
  const item = items[index];
  if (!item || !items.length) return 0;
  const min = Math.min(...items.map((i) => i.level));
  return Math.max(0, item.level - min);
}

function contentTop(el: HTMLElement, scrollParent: HTMLElement): number {
  return (
    el.getBoundingClientRect().top -
    scrollParent.getBoundingClientRect().top +
    scrollParent.scrollTop
  );
}

function normalizeHeadingText(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function scrollToOutlineItem(
  scrollRoot: HTMLElement,
  item: OutlineItem,
  totalLines: number,
): boolean {
  const want = normalizeHeadingText(outlinePlainText(item.text));
  const heads = [...scrollRoot.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")];
  const hit = heads.find((el) => normalizeHeadingText(el.textContent || "") === want);
  if (hit) {
    const top = contentTop(hit, scrollRoot);
    scrollRoot.scrollTo({ top: Math.max(0, top - 12), behavior: "smooth" });
    return true;
  }

  const max = scrollRoot.scrollHeight - scrollRoot.clientHeight;
  if (max <= 0 || totalLines <= 1) return false;
  const ratio = Math.min(1, Math.max(0, item.line / (totalLines - 1)));
  scrollRoot.scrollTo({ top: ratio * max, behavior: "smooth" });
  return true;
}
