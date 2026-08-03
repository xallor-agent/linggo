/**
 * WeChat OA math: $ / $$ → CodeCogs PNG (Wechatsync weixin processLatex).
 * Runs on markdown before marked so fences stay untouched.
 */

const LATEX_API = "https://latex.codecogs.com/png.latex";

function isLatexFormula(text: string): boolean {
  if (/[\\^_{}]/.test(text)) return true;
  if (/[α-ωΑ-Ω]/.test(text)) return true;
  if (/[∑∏∫∂∇∞≠≤≥±×÷√]/.test(text)) return true;
  return false;
}

function splitByFences(md: string): Array<{ kind: "fence" | "text"; value: string }> {
  const parts: Array<{ kind: "fence" | "text"; value: string }> = [];
  const re = /(```[\s\S]*?```|`[^`\n]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(md)) !== null) {
    if (m.index > last) {
      parts.push({ kind: "text", value: md.slice(last, m.index) });
    }
    parts.push({ kind: "fence", value: m[0]! });
    last = m.index + m[0]!.length;
  }
  if (last < md.length) parts.push({ kind: "text", value: md.slice(last) });
  return parts;
}

function replaceInText(text: string): string {
  let out = text.replace(/\$\$([^$]+)\$\$/g, (match, latex: string) => {
    if (!isLatexFormula(latex)) return match;
    const encoded = encodeURIComponent(latex.trim());
    return `<p style="text-align: center;"><img src="${LATEX_API}?\\dpi{150}${encoded}" alt="formula" style="vertical-align: middle; max-width: 100%;"></p>`;
  });
  out = out.replace(/\$([^$\n]+)\$/g, (match, latex: string) => {
    if (!isLatexFormula(latex)) return match;
    const encoded = encodeURIComponent(latex.trim());
    return `<img src="${LATEX_API}?\\dpi{120}${encoded}" alt="formula" style="vertical-align: middle;">`;
  });
  return out;
}

export function replaceMathWithWechatHtml(markdown: string): string {
  return splitByFences(markdown)
    .map((p) => (p.kind === "text" ? replaceInText(p.value) : p.value))
    .join("");
}
