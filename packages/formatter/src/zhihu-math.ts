/**
 * LaTeX → Zhihu equation images (community convention:
 * Obsidian zhihu / markdown-it-zhihu / md2zhihu).
 *
 * Inline:  $...$  → <img eeimg="1" src="https://www.zhihu.com/equation?tex=…">
 * Block:   $$...$$ → <p><img eeimg="2" …></p>  (+ \displaystyle prefix)
 *
 * Uses encodeURIComponent (VSCode-Zhihu fix for `&` in aligned envs).
 */

const FENCE_PLACEHOLDER = (i: number) => `%%LINGGO_FENCE_${i}%%`;
const INLINE_CODE_PLACEHOLDER = (i: number) => `%%LINGGO_ICODE_${i}%%`;

function protectCode(md: string): { text: string; fences: string[]; inlines: string[] } {
  const fences: string[] = [];
  const inlines: string[] = [];
  let text = md.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, (m) => {
    const i = fences.length;
    fences.push(m);
    return FENCE_PLACEHOLDER(i);
  });
  text = text.replace(/`[^`\n]+`/g, (m) => {
    const i = inlines.length;
    inlines.push(m);
    return INLINE_CODE_PLACEHOLDER(i);
  });
  return { text, fences, inlines };
}

function restoreCode(text: string, fences: string[], inlines: string[]): string {
  let out = text.replace(/%%LINGGO_ICODE_(\d+)%%/g, (_, n) => inlines[Number(n)] ?? "");
  out = out.replace(/%%LINGGO_FENCE_(\d+)%%/g, (_, n) => fences[Number(n)] ?? "");
  return out;
}

function equationImg(tex: string, block: boolean): string {
  const trimmed = tex.trim();
  const body = block && !/^\s*\\displaystyle\b/.test(trimmed) ? `\\displaystyle ${trimmed}` : trimmed;
  const alt = body.replace(/[\n\r]+/g, " ");
  const src = `https://www.zhihu.com/equation?tex=${encodeURIComponent(body)}`;
  const eeimg = block ? "2" : "1";
  const img = `<img eeimg="${eeimg}" src="${src}" alt="${escapeAttr(alt)}">`;
  return block ? `\n<p>${img}</p>\n` : img;
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/**
 * Replace `$…$` / `$$…$$` with Zhihu equation <img> HTML (passed through by marked).
 */
export function replaceMathWithZhihuHtml(markdown: string): string {
  const { text, fences, inlines } = protectCode(markdown);

  // Block math first ($$ … $$), then inline ($ … $)
  let out = text.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => equationImg(tex, true));

  out = out.replace(/\$((?:\\\$|[^$\n])+?)\$/g, (m, tex: string, offset: number, whole: string) => {
    // Skip currency-like `$12` / `$12.5` (digit after closing is rare; digit-only content)
    if (/^\d+(?:\.\d+)?$/.test(tex.trim())) return m;
    // Skip if previous char is digit (e.g. 12$ leftover) — already handled by open delim
    const prev = offset > 0 ? whole[offset - 1] : "";
    if (prev && /\d/.test(prev)) return m;
    return equationImg(tex, false);
  });

  return restoreCode(out, fences, inlines);
}
