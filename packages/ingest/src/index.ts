import fs from "node:fs/promises";
import path from "node:path";
import type { SourceAdapter, SourceChange } from "@linggo/core";

function parseTitle(markdown: string, fallback: string): string {
  const fm = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fm) {
    const m = fm[1].match(/^title:\s*(.+)$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  const h1 = markdown.match(/^#\s+(.+)$/m);
  if (h1) return h1[1].trim();
  return fallback;
}

export class LocalMdSourceAdapter implements SourceAdapter {
  readonly id = "local-md";

  constructor(private readonly vaultRoot: string) {}

  async listChanges(sinceCursor: string | null): Promise<{
    changes: SourceChange[];
    nextCursor: string | null;
  }> {
    const root = path.resolve(this.vaultRoot);
    const files = await walkMarkdown(root);
    const since = sinceCursor ? Number(sinceCursor) : 0;
    const changes: SourceChange[] = [];
    let maxMtime = since;

    for (const file of files) {
      const st = await fs.stat(file);
      const mtimeMs = Math.floor(st.mtimeMs);
      if (mtimeMs <= since) continue;
      const body = await fs.readFile(file, "utf8");
      const rel = path.relative(root, file).replace(/\\/g, "/");
      changes.push({
        provider: this.id,
        remoteId: rel,
        title: parseTitle(body, path.basename(file, ".md")),
        bodyMarkdown: body,
        updatedAt: new Date(mtimeMs).toISOString(),
        path: file,
      });
      if (mtimeMs > maxMtime) maxMtime = mtimeMs;
    }

    return {
      changes,
      nextCursor: changes.length ? String(maxMtime) : sinceCursor,
    };
  }
}

async function walkMarkdown(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    if (ent.name.startsWith(".")) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "node_modules" || ent.name === ".obsidian") continue;
      out.push(...(await walkMarkdown(full)));
    } else if (ent.isFile() && ent.name.endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}

export async function readSingleMarkdownFile(filePath: string): Promise<SourceChange> {
  const abs = path.resolve(filePath);
  const body = await fs.readFile(abs, "utf8");
  const st = await fs.stat(abs);
  return {
    provider: "local-md",
    remoteId: abs,
    title: parseTitle(body, path.basename(abs, ".md")),
    bodyMarkdown: body,
    updatedAt: st.mtime.toISOString(),
    path: abs,
  };
}
