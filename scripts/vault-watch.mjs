/**
 * Poll a local markdown vault and ingest changes into linggo API.
 * Usage: node scripts/vault-watch.mjs <vaultDir> [--interval 15] [--api http://localhost:3000]
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
if (!args[0] || args[0].startsWith("-")) {
  console.error(
    "Usage: node scripts/vault-watch.mjs <vaultDir> [--interval 15] [--api http://localhost:3000]",
  );
  process.exit(1);
}

const vaultPath = path.resolve(args[0]);
let intervalSec = 15;
let api = process.env.LINGGO_API_URL ?? "http://localhost:3000";
for (let i = 1; i < args.length; i++) {
  if (args[i] === "--interval") intervalSec = Number(args[++i] ?? 15);
  if (args[i] === "--api") api = args[++i] ?? api;
}

if (!fs.existsSync(vaultPath)) {
  console.error(`vault not found: ${vaultPath}`);
  process.exit(1);
}

let cursor = null;
console.log(`watching ${vaultPath} every ${intervalSec}s → ${api}`);

async function tick() {
  try {
    const res = await fetch(`${api}/api/ingest/vault`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vaultPath, cursor }),
    });
    const data = await res.json();
    if (!res.ok) {
      console.error("ingest failed", data);
      return;
    }
    if (data.nextCursor) cursor = data.nextCursor;
    if (data.count > 0) {
      console.log(`ingested ${data.count} change(s), cursor=${cursor}`);
    }
  } catch (err) {
    console.error("tick error", err instanceof Error ? err.message : err);
  }
}

await tick();
setInterval(() => void tick(), intervalSec * 1000);
