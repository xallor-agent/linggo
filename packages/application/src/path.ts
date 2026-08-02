/**
 * Normalize and validate a relative source path for library import metadata.
 * Throws if the path escapes or is absolute.
 */
export function normalizeRelativePath(raw: string): string {
  let p = raw.replace(/\\/g, "/").trim();
  while (p.startsWith("./")) p = p.slice(2);
  if (!p) throw new Error("invalid path: empty");
  // Reject absolute / UNC / drive paths before stripping slashes.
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
