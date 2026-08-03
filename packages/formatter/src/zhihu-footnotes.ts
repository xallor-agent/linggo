/**
 * GFM-style footnotes → Zhihu reference supers
 * (Obsidian zhihu / VSCode-Zhihu convention).
 *
 * [^id] → <sup data-draft-type="reference" data-numero="N" data-url data-text>[N]</sup>
 * [^id]: url optional-text  (definition lines removed from body)
 */

const FENCE_PLACEHOLDER = (i: number) => `%%LINGGO_FN_FENCE_${i}%%`;

type FootDef = { url: string; text: string };

function protectFences(md: string): { text: string; fences: string[] } {
  const fences: string[] = [];
  const text = md.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, (m) => {
    const i = fences.length;
    fences.push(m);
    return FENCE_PLACEHOLDER(i);
  });
  return { text, fences };
}

function restoreFences(text: string, fences: string[]): string {
  return text.replace(/%%LINGGO_FN_FENCE_(\d+)%%/g, (_, n) => fences[Number(n)] ?? "");
}

function parseDefinition(raw: string): FootDef {
  const line = raw.trim();
  const urlMatch = line.match(/^(https?:\/\/\S+)\s*(.*)$/);
  if (urlMatch) {
    return { url: urlMatch[1] ?? "", text: (urlMatch[2] ?? "").trim() };
  }
  // `[text](url)` form
  const mdLink = line.match(/^\[([^\]]*)\]\(([^)]+)\)\s*(.*)$/);
  if (mdLink) {
    return {
      url: mdLink[2] ?? "",
      text: [mdLink[1], mdLink[3]].filter(Boolean).join(" ").trim(),
    };
  }
  return { url: "", text: line };
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/**
 * Convert footnote refs/defs to Zhihu <sup data-draft-type="reference"> HTML.
 */
export function replaceFootnotesWithZhihuHtml(markdown: string): string {
  const { text, fences } = protectFences(markdown);

  const defs = new Map<string, FootDef>();
  let body = text.replace(
    /^\[\^([^\]]+)\]:\s*(.+)$/gm,
    (_m, id: string, rest: string) => {
      defs.set(String(id).toUpperCase(), parseDefinition(rest));
      return "";
    },
  );

  const idMap = new Map<string, number>();
  body = body.replace(/\[\^([^\]]+)\]/g, (_m, id: string) => {
    const rawId = String(id).toUpperCase();
    let numero = idMap.get(rawId);
    if (!numero) {
      numero = idMap.size + 1;
      idMap.set(rawId, numero);
    }
    const def = defs.get(rawId);
    if (!def) {
      return `<sup>[${numero}]</sup>`;
    }
    return (
      `<sup data-text="${escapeAttr(def.text)}" data-url="${escapeAttr(def.url)}"` +
      ` data-draft-node="inline" data-draft-type="reference" data-numero="${numero}">` +
      `[${numero}]</sup>`
    );
  });

  // Collapse leftover blank lines from removed defs
  body = body.replace(/\n{3,}/g, "\n\n");
  return restoreFences(body, fences);
}
