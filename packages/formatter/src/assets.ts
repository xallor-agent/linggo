import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

export interface MaterializedAsset {
  localPath: string;
  sha256: string;
  contentType?: string;
  sourceRef: string;
  role: "inline" | "cover";
}

export interface MarkdownImageRef {
  raw: string;
  alt: string;
  target: string;
}

const IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

/** Extract markdown image targets (local paths or URLs). */
export function extractMarkdownImageRefs(markdown: string): MarkdownImageRef[] {
  const out: MarkdownImageRef[] = [];
  for (const m of markdown.matchAll(IMAGE_RE)) {
    out.push({ raw: m[0], alt: m[1] ?? "", target: m[2].trim() });
  }
  return out;
}

/** Parse optional cover from YAML frontmatter: cover: ./x.png */
export function extractCoverFromFrontmatter(markdown: string): string | null {
  const fm = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return null;
  const m = fm[1].match(/^cover:\s*(.+)$/m);
  if (!m) return null;
  return m[1].trim().replace(/^["']|["']$/g, "");
}

function guessContentType(filePath: string): string | undefined {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
  };
  return map[ext];
}

/** Read a local image file into a data URI for extension CDN upload. */
export async function localFileToDataUri(
  localPath: string,
  contentType?: string | null,
): Promise<string> {
  const buf = await fs.readFile(localPath);
  const mime = contentType || guessContentType(localPath) || "application/octet-stream";
  return `data:${mime};base64,${buf.toString("base64")}`;
}

/**
 * Build source_ref → data-URI map so BestEffort HTML never embeds bare filesystem paths.
 * Extension materialize already uploads data:image/* to platform CDN.
 */
export async function assetRowsToDataUriMapping(
  rows: Array<{ source_ref: string | null; local_path: string; content_type?: string | null }>,
): Promise<Record<string, string>> {
  const mapping: Record<string, string> = {};
  for (const a of rows) {
    if (!a.source_ref || !a.local_path) continue;
    try {
      mapping[a.source_ref] = await localFileToDataUri(a.local_path, a.content_type);
    } catch (err) {
      console.warn(`[formatter] skip asset data-uri ${a.local_path}`, err);
    }
  }
  return mapping;
}

export async function materializeUrlAsset(input: {
  url: string;
  destDir: string;
  fileName?: string;
}): Promise<MaterializedAsset> {
  const res = await fetch(input.url);
  if (!res.ok) throw new Error(`asset fetch failed: ${res.status} ${input.url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const name = input.fileName ?? `${sha256.slice(0, 16)}.bin`;
  await fs.mkdir(input.destDir, { recursive: true });
  const localPath = path.join(input.destDir, name);
  await fs.writeFile(localPath, buf);
  return {
    localPath,
    sha256,
    contentType: res.headers.get("content-type") ?? undefined,
    sourceRef: input.url,
    role: "inline",
  };
}

export async function materializeLocalAsset(input: {
  sourcePath: string;
  destDir: string;
  sourceRef: string;
  role?: "inline" | "cover";
}): Promise<MaterializedAsset> {
  const buf = await fs.readFile(input.sourcePath);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const ext = path.extname(input.sourcePath) || ".bin";
  const name = `${sha256.slice(0, 16)}${ext}`;
  await fs.mkdir(input.destDir, { recursive: true });
  const localPath = path.join(input.destDir, name);
  try {
    await fs.access(localPath);
  } catch {
    await fs.writeFile(localPath, buf);
  }
  return {
    localPath,
    sha256,
    contentType: guessContentType(input.sourcePath),
    sourceRef: input.sourceRef,
    role: input.role ?? "inline",
  };
}

function isRemote(target: string): boolean {
  return /^https?:\/\//i.test(target) || target.startsWith("//");
}

/**
 * Collect local (and optional remote) images referenced by a note.
 * Local paths resolve relative to `sourceFilePath`'s directory.
 */
export async function collectNoteAssets(input: {
  bodyMarkdown: string;
  sourceFilePath?: string;
  destDir: string;
  fetchRemote?: boolean;
}): Promise<{
  assets: MaterializedAsset[];
  cover: MaterializedAsset | null;
  mapping: Record<string, string>;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const assets: MaterializedAsset[] = [];
  const mapping: Record<string, string> = {};
  const seen = new Set<string>();
  const baseDir = input.sourceFilePath ? path.dirname(path.resolve(input.sourceFilePath)) : null;

  const coverRef = extractCoverFromFrontmatter(input.bodyMarkdown);
  let cover: MaterializedAsset | null = null;

  async function addLocal(ref: string, role: "inline" | "cover") {
    if (!baseDir) {
      warnings.push(`cannot resolve local asset without source path: ${ref}`);
      return;
    }
    if (ref.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(ref) || ref.includes("\0")) {
      warnings.push(`absolute or unsafe asset path rejected: ${ref}`);
      return;
    }
    const abs = path.resolve(baseDir, ref);
    const rel = path.relative(baseDir, abs);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      warnings.push(`asset path escapes note directory: ${ref}`);
      return;
    }
    const key = `${role}:${abs}`;
    if (seen.has(key)) return;
    seen.add(key);
    try {
      const mat = await materializeLocalAsset({
        sourcePath: abs,
        destDir: input.destDir,
        sourceRef: ref,
        role,
      });
      assets.push(mat);
      mapping[ref] = mat.localPath;
      if (role === "cover") cover = mat;
    } catch (err) {
      warnings.push(
        `missing asset ${ref}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  if (coverRef && !isRemote(coverRef)) {
    await addLocal(coverRef, "cover");
  } else if (coverRef && isRemote(coverRef) && input.fetchRemote) {
    try {
      const mat = await materializeUrlAsset({ url: coverRef, destDir: input.destDir });
      mat.role = "cover";
      assets.push(mat);
      cover = mat;
      mapping[coverRef] = mat.localPath;
    } catch (err) {
      warnings.push(`cover fetch failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  for (const img of extractMarkdownImageRefs(input.bodyMarkdown)) {
    if (isRemote(img.target)) {
      if (!input.fetchRemote) {
        warnings.push(`skip remote image (fetchRemote=false): ${img.target}`);
        continue;
      }
      try {
        const mat = await materializeUrlAsset({ url: img.target, destDir: input.destDir });
        assets.push(mat);
        mapping[img.target] = mat.localPath;
      } catch (err) {
        warnings.push(
          `remote image failed ${img.target}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      continue;
    }
    await addLocal(img.target, "inline");
  }

  // Default cover = first inline image if none set
  if (!cover) {
    const first = assets.find((a) => a.role === "inline");
    if (first) {
      cover = { ...first, role: "cover" };
    }
  }

  return { assets, cover, mapping, warnings };
}

/** Rewrite markdown image URLs that we have localized. */
export function rewriteMarkdownImages(
  markdown: string,
  mapping: Record<string, string>,
): string {
  let out = markdown;
  for (const [from, to] of Object.entries(mapping)) {
    out = out.split(from).join(to);
  }
  return out;
}
