import { EnvCredentialStore, type PlatformId } from "@linggo/core";
import { openDb } from "@linggo/db";
import { LocalMdSourceAdapter, readSingleMarkdownFile } from "@linggo/ingest";
import {
  ApplicationService,
  MAX_IMPORT_FILES_PER_REQUEST,
  normalizeRelativePath,
} from "@linggo/application";
import fs from "node:fs/promises";
import path from "node:path";

function usage(): never {
  console.log(`Linggo cli

Commands:
  ingest-file <path.md>
  ingest-vault <vaultDir>
  review <sourceDocId> <noteVersionId> approve|reject [--platforms stub,wechat_oa,zhihu]
  worker-tick
  e2e-stub [optional.md]
  e2e-official
  list-queue
  list-jobs
  project create <name>
  project list
  content create --project <id|name> [--title <title>]
  content list [--project <id>]
  content import --project <id|name> --file <path.md>
  content import --project <id|name> --dir <directory>
  library
`);
  process.exit(1);
}

async function collectMdFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(current: string): Promise<void> {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(current, ent.name);
      if (ent.isDirectory()) {
        if (ent.name === ".git" || ent.name === "node_modules") continue;
        await walk(full);
      } else if (ent.isFile() && /\.md$/i.test(ent.name)) {
        out.push(full);
      }
    }
  }
  await walk(dir);
  return out;
}

function flagValue(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  if (i >= 0 && argv[i + 1]) return argv[i + 1];
  return undefined;
}

const args = process.argv.slice(2);
if (!args.length) usage();

const root = process.cwd().includes("apps\\cli") || process.cwd().includes("apps/cli")
  ? path.resolve(process.cwd(), "../..")
  : process.cwd();

const cmd = args[0];

if (cmd === "e2e-stub" || cmd === "e2e-official") {
  process.env.LINGGO_OUTBOX = process.env.LINGGO_OUTBOX ?? path.join(root, "outbox");
  process.env.LINGGO_DB_PATH =
    process.env.LINGGO_DB_PATH ??
    path.join(root, "data", cmd === "e2e-official" ? "e2e-official.db" : "linggo.db");
  if (cmd === "e2e-stub") process.env.LINGGO_DRY_RUN = "1";
  if (cmd === "e2e-official") {
    process.env.LINGGO_WECHAT_DRY_RUN = process.env.LINGGO_WECHAT_DRY_RUN ?? "1";
  }
}

const dbPath = process.env.LINGGO_DB_PATH ?? path.join(root, "data", "linggo.db");
const db = openDb(dbPath);
const workflow = new ApplicationService(db, new EnvCredentialStore());
await workflow.ensureDefaultTenant();

async function resolveProject(ref: string) {
  const projects = await workflow.listProjects();
  return projects.find((p) => p.id === ref) ?? projects.find((p) => p.name === ref);
}

switch (cmd) {
  case "ingest-file": {
    const file = args[1];
    if (!file) usage();
    const change = await readSingleMarkdownFile(file);
    const res = await workflow.ingestChange(change);
    console.log(JSON.stringify(res, null, 2));
    break;
  }
  case "ingest-vault": {
    const vault = args[1];
    if (!vault) usage();
    const adapter = new LocalMdSourceAdapter(vault);
    const { changes, nextCursor } = await adapter.listChanges(null);
    const out = [];
    for (const c of changes) out.push(await workflow.ingestChange(c));
    console.log(JSON.stringify({ count: out.length, nextCursor, out }, null, 2));
    break;
  }
  case "review": {
    const sourceDocId = args[1];
    const noteVersionId = args[2];
    const decision = args[3] as "approve" | "reject";
    if (!sourceDocId || !noteVersionId || !decision) usage();
    let platforms: PlatformId[] = ["stub"];
    const pIdx = args.indexOf("--platforms");
    if (pIdx >= 0 && args[pIdx + 1]) {
      platforms = args[pIdx + 1].split(",") as PlatformId[];
    }
    const res = await workflow.review({
      sourceDocId,
      noteVersionId,
      decision,
      platforms,
      actor: "cli",
    });
    console.log(JSON.stringify(res, null, 2));
    break;
  }
  case "worker-tick": {
    const n = await workflow.processQueue();
    console.log(JSON.stringify({ processed: n }));
    break;
  }
  case "list-queue": {
    console.log(JSON.stringify(await workflow.listInReview(), null, 2));
    break;
  }
  case "list-jobs": {
    console.log(JSON.stringify(await workflow.listJobs(), null, 2));
    break;
  }
  case "library": {
    console.log(JSON.stringify(await workflow.getLibrarySnapshot(), null, 2));
    break;
  }
  case "project": {
    const sub = args[1];
    if (sub === "list") {
      console.log(JSON.stringify(await workflow.listProjects(), null, 2));
      break;
    }
    if (sub === "create") {
      const name = args.slice(2).join(" ").trim();
      if (!name) usage();
      const project = await workflow.createProject({ name });
      console.log(JSON.stringify(project, null, 2));
      break;
    }
    usage();
    break;
  }
  case "content": {
    const sub = args[1];
    if (sub === "list") {
      const projectId = flagValue(args, "--project");
      console.log(JSON.stringify(await workflow.listLibraryContents({ projectId }), null, 2));
      break;
    }
    if (sub === "create") {
      const projectRef = flagValue(args, "--project");
      const title = flagValue(args, "--title") ?? "未命名内容";
      if (!projectRef) usage();
      const project = await resolveProject(projectRef);
      if (!project) {
        console.error(JSON.stringify({ error: `project not found: ${projectRef}` }));
        process.exit(2);
      }
      const item = await workflow.createLibraryContent({
        projectId: project.id,
        title,
      });
      console.log(JSON.stringify(item, null, 2));
      break;
    }
    if (sub === "import") {
      const projectRef = flagValue(args, "--project");
      const fileArg = flagValue(args, "--file");
      const dirArg = flagValue(args, "--dir");
      if (!projectRef || (!fileArg && !dirArg) || (fileArg && dirArg)) usage();
      const project = await resolveProject(projectRef);
      if (!project) {
        console.error(JSON.stringify({ error: `project not found: ${projectRef}` }));
        process.exit(2);
      }
      const absFiles: string[] = [];
      if (fileArg) {
        const abs = path.isAbsolute(fileArg) ? fileArg : path.resolve(root, fileArg);
        absFiles.push(abs);
      } else if (dirArg) {
        const absDir = path.isAbsolute(dirArg) ? dirArg : path.resolve(root, dirArg);
        absFiles.push(...(await collectMdFiles(absDir)));
      }
      let created = 0;
      let skipped = 0;
      const errors: Array<{ path?: string; error: string }> = [];
      const batch: Array<{ title: string; bodyMarkdown: string; path: string }> = [];

      const flush = async () => {
        if (!batch.length) return;
        const result = await workflow.importLibraryContents({
          projectId: project.id,
          files: batch.splice(0, batch.length),
        });
        created += result.created;
        skipped += result.skipped;
        errors.push(...result.errors);
      };

      for (const abs of absFiles) {
        try {
          const bodyMarkdown = await fs.readFile(abs, "utf8");
          const relRaw = dirArg
            ? path.relative(
                path.isAbsolute(dirArg) ? dirArg : path.resolve(root, dirArg),
                abs,
              )
            : path.basename(abs);
          const rel = normalizeRelativePath(relRaw);
          const title = path.basename(rel, path.extname(rel)) || "未命名内容";
          batch.push({ title, bodyMarkdown, path: rel });
          if (batch.length >= MAX_IMPORT_FILES_PER_REQUEST) await flush();
        } catch (err) {
          errors.push({
            path: abs,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      await flush();
      console.log(
        JSON.stringify(
          {
            ok: true,
            mode: dirArg ? "dir-oneshot" : "file",
            projectId: project.id,
            scanned: absFiles.length,
            created,
            skipped,
            errors,
          },
          null,
          2,
        ),
      );
      break;
    }
    usage();
    break;
  }
  case "e2e-stub": {
    let samplePath = args[1]
      ? path.isAbsolute(args[1])
        ? args[1]
        : path.resolve(root, args[1])
      : path.join(root, "fixtures", "sample-note.md");
    try {
      await fs.access(samplePath);
    } catch {
      await fs.mkdir(path.dirname(samplePath), { recursive: true });
      await fs.writeFile(
        samplePath,
        `---\ntitle: Linggo sample\n---\n\n# Linggo sample\n\nHello from **Linggo** stub E2E.\n`,
        "utf8",
      );
    }
    const change = await readSingleMarkdownFile(samplePath);
    const ingested = await workflow.ingestChange(change);
    const reviewed = await workflow.review({
      sourceDocId: ingested.sourceDocId,
      noteVersionId: ingested.noteVersionId,
      decision: "approve",
      platforms: ["stub"],
      actor: "e2e",
    });
    const processed = await workflow.processQueue();
    const posts = await workflow.listPosts();
    console.log(JSON.stringify({ ok: true, ingested, reviewed, processed, posts }, null, 2));
    if (!posts.length) process.exit(2);
    break;
  }
  case "e2e-official": {
    const samplePath = path.join(root, "fixtures", "sample-note.md");
    const change = await readSingleMarkdownFile(samplePath);
    const ingested = await workflow.ingestChange(change);
    const reviewed = await workflow.review({
      sourceDocId: ingested.sourceDocId,
      noteVersionId: ingested.noteVersionId,
      decision: "approve",
      platforms: ["wechat_oa"],
      actor: "e2e-official",
    });
    const processed = await workflow.processQueue(10);
    const posts = await workflow.listPosts();
    console.log(JSON.stringify({ ok: true, ingested, reviewed, processed, posts }, null, 2));
    if (!posts.length) process.exit(2);
    break;
  }
  default:
    usage();
}
