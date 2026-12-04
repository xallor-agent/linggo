/**
 * One-shot local stack: api + worker; local Agents edit through HTTP/CLI.
 * BestEffort = browser extension (apps/extension).
 * Ctrl+C stops all children.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const children = [];

/** Shared SQLite + ingest roots so api/worker/cli see the same data. */
const sharedEnv = {
  ...process.env,
  LINGGO_DB_PATH: process.env.LINGGO_DB_PATH ?? path.join(root, "data", "linggo.db"),
  LINGGO_OUTBOX: process.env.LINGGO_OUTBOX ?? path.join(root, "outbox"),
  LINGGO_INGEST_ROOTS: process.env.LINGGO_INGEST_ROOTS ?? root,
};

let shuttingDown = false;

function run(label, script, extraEnv = {}) {
  console.log(`[dev] starting ${label}`);
  const child = spawn("pnpm", ["run", script], {
    cwd: root,
    stdio: "inherit",
    shell: true,
    env: { ...sharedEnv, ...extraEnv },
  });
  child.on("exit", (code, signal) => {
    console.log(`[dev] ${label} exited code=${code} signal=${signal}`);
    // Keep the local API available to the extension and Agents.
    if (!shuttingDown && label === "api") {
      console.warn("[dev] api died — restarting in 1s (keep :3000 up for extension)");
      setTimeout(() => run("api", "dev:api"), 1000);
    }
  });
  children.push(child);
}

run("api", "dev:api");
run("worker", "dev:worker");

console.log(`
linggo daily stack
  API     http://localhost:3000/health
  Agent   HTTP / CLI (docs/AGENT_SURFACE.md)
  Worker  Official only
  BestEffort  load apps/extension (Chrome developer mode)

  Ingest:  pnpm cli ingest-file fixtures/sample-note.md
  Docs:    docs/DAILY_USE.md · apps/extension/README.md
`);

function shutdown() {
  shuttingDown = true;
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      /* ignore */
    }
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
