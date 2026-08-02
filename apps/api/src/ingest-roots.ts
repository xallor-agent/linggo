import path from "node:path";

/** Optional allowlist roots for local path ingest (comma-separated). Default: cwd. */
export function ingestRoots(): string[] {
  const raw = process.env.LINGGO_INGEST_ROOTS;
  if (raw?.trim()) {
    return raw.split(",").map((p) => path.resolve(p.trim()));
  }
  return [path.resolve(process.cwd())];
}

export function assertInsideRoots(targetPath: string, label: string): string {
  const abs = path.resolve(targetPath);
  const roots = ingestRoots();
  const ok = roots.some((root) => {
    const rel = path.relative(root, abs);
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  });
  if (!ok) {
    throw new Error(`${label} outside allowed ingest roots`);
  }
  return abs;
}
