import { zipSync, strToU8 } from "fflate";

export const MAX_ZIP_EXPORT = 200;

export function sanitizeZipEntryName(title: string): string {
  const base = title.trim() || "未命名内容";
  return (
    base
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
      .replace(/\s+/g, " ")
      .slice(0, 120) || "未命名内容"
  );
}

export function uniqueMdNames(titles: string[]): string[] {
  const seen = new Map<string, number>();
  return titles.map((t) => {
    const safe = sanitizeZipEntryName(t);
    const n = (seen.get(safe) ?? 0) + 1;
    seen.set(safe, n);
    return n === 1 ? `${safe}.md` : `${safe} (${n}).md`;
  });
}

export function zipFileName(scopeLabel: string, at = new Date()): string {
  const label = sanitizeZipEntryName(scopeLabel).replace(/\s+/g, "");
  const y = at.getFullYear();
  const m = String(at.getMonth() + 1).padStart(2, "0");
  const d = String(at.getDate()).padStart(2, "0");
  const hh = String(at.getHours()).padStart(2, "0");
  const mm = String(at.getMinutes()).padStart(2, "0");
  return `${label}_${y}${m}${d}-${hh}${mm}.zip`;
}

export function buildMarkdownZip(files: Array<{ title: string; bodyMarkdown: string }>): Uint8Array {
  if (files.length > MAX_ZIP_EXPORT) {
    throw new Error(`一次最多导出 ${MAX_ZIP_EXPORT} 篇，请分批选择`);
  }
  const names = uniqueMdNames(files.map((f) => f.title));
  const record: Record<string, Uint8Array> = {};
  files.forEach((f, i) => {
    record[names[i]!] = strToU8(f.bodyMarkdown ?? "");
  });
  return zipSync(record, { level: 6 });
}

export function downloadBlob(filename: string, data: Uint8Array): void {
  const copy = new Uint8Array(data);
  const blob = new Blob([copy], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
