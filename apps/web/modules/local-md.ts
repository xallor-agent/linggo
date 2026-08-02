/** Browser-side local Markdown helpers. No fetch / no DOM. */

export const MAX_IMPORT_FILES_PER_REQUEST = 100;
export const SCAN_INTERVAL_MS = 30_000;

export type ImportPayloadFile = {
  title: string;
  bodyMarkdown: string;
  path: string;
  hash: string;
};

export type LocalScanStatus = "idle" | "connected" | "scanning";

/**
 * Normalize and validate a relative source path (mirrors Application).
 * Throws if the path escapes or is absolute.
 */
export function normalizeRelativePath(raw: string): string {
  let p = raw.replace(/\\/g, "/").trim();
  while (p.startsWith("./")) p = p.slice(2);
  if (!p) throw new Error("invalid path: empty");
  if (p.startsWith("/") || p.startsWith("//") || /^[a-zA-Z]:/.test(p)) {
    throw new Error("invalid path: absolute not allowed");
  }
  p = p.replace(/\/+$/, "");
  if (!p) throw new Error("invalid path: empty");
  const parts = p.split("/");
  if (parts.some((seg) => seg === ".." || seg === "")) {
    throw new Error("invalid path: escape or empty segment");
  }
  return parts.join("/");
}

export function isMarkdownFileName(name: string): boolean {
  return /\.md$/i.test(name);
}

export async function sha256Text(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function titleFromPath(relPath: string): string {
  const base = relPath.split("/").pop() ?? relPath;
  return base.replace(/\.md$/i, "") || "未命名内容";
}

/** Loose drops (no folder path) land under upload/ so re-drops of the same name skip (B2). */
export function pathForLooseFile(fileName: string): string {
  const safe = fileName.replace(/\\/g, "/").split("/").pop() || "untitled.md";
  return normalizeRelativePath(`upload/${safe}`);
}

export async function fileToImportPayload(
  file: File,
  relativePath?: string,
): Promise<ImportPayloadFile | null> {
  const name = relativePath?.split(/[/\\]/).pop() || file.name;
  if (!isMarkdownFileName(name)) return null;
  let path: string;
  try {
    if (relativePath && relativePath.trim()) {
      path = normalizeRelativePath(relativePath);
    } else {
      path = pathForLooseFile(file.name);
    }
  } catch {
    return null;
  }
  const bodyMarkdown = await file.text();
  const hash = await sha256Text(bodyMarkdown);
  return {
    title: titleFromPath(path),
    bodyMarkdown,
    path,
    hash,
  };
}

export function chunkImportFiles<T>(files: T[], size = MAX_IMPORT_FILES_PER_REQUEST): T[][] {
  if (size < 1) throw new Error("chunk size must be >= 1");
  const out: T[][] = [];
  for (let i = 0; i < files.length; i += size) {
    out.push(files.slice(i, i + size));
  }
  return out;
}

/**
 * Snapshot a FileList before clearing `<input type="file">`.
 * Chromium empties the live FileList when `input.value = ""`.
 */
export function snapshotFileList(files: ArrayLike<File> | null | undefined): File[] {
  if (!files || files.length === 0) return [];
  return Array.from(files);
}

export async function collectMarkdownFromFileList(
  files: ArrayLike<File>,
): Promise<{ files: ImportPayloadFile[]; rejected: number }> {
  const out: ImportPayloadFile[] = [];
  let rejected = 0;
  const list = snapshotFileList(files);
  for (const file of list) {
    const rel =
      "webkitRelativePath" in file &&
      typeof (file as File & { webkitRelativePath?: string }).webkitRelativePath === "string" &&
      (file as File & { webkitRelativePath: string }).webkitRelativePath
        ? (file as File & { webkitRelativePath: string }).webkitRelativePath
        : undefined;
    const payload = await fileToImportPayload(file, rel);
    if (!payload) {
      if (isMarkdownFileName(file.name) || (rel && isMarkdownFileName(rel))) rejected += 1;
      continue;
    }
    out.push(payload);
  }
  return { files: out, rejected };
}

async function walkDirectoryHandle(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  out: ImportPayloadFile[],
): Promise<void> {
  for await (const [name, handle] of dir.entries()) {
    const rel = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === "directory") {
      await walkDirectoryHandle(handle as FileSystemDirectoryHandle, rel, out);
      continue;
    }
    if (!isMarkdownFileName(name)) continue;
    try {
      const file = await (handle as FileSystemFileHandle).getFile();
      const payload = await fileToImportPayload(file, rel);
      if (payload) out.push(payload);
    } catch {
      /* skip unreadable */
    }
  }
}

export async function collectMarkdownFromDirectoryHandle(
  root: FileSystemDirectoryHandle,
): Promise<ImportPayloadFile[]> {
  const out: ImportPayloadFile[] = [];
  await walkDirectoryHandle(root, "", out);
  return out;
}
