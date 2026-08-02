/**
 * Thin Official worker: only official-tier platforms.
 */
import { EnvCredentialStore } from "@linggo/core";
import { openDb } from "@linggo/db";
import { ApplicationService, wireDefaultIntegrations } from "@linggo/application";

const intervalMs = Number(process.env.LINGGO_WORKER_INTERVAL_MS ?? 2000);
const db = openDb();
const app = new ApplicationService(db, new EnvCredentialStore());
wireDefaultIntegrations(app);
await app.ensureDefaultTenant();

console.log(`Linggo worker (Official) polling every ${intervalMs}ms`);

async function tick() {
  try {
    const n = await app.processQueue(10, { tiers: ["official"] });
    if (n > 0) console.log(`processed ${n} official job(s)`);
  } catch (err) {
    console.error("worker tick failed", err);
  }
}

await tick();
setInterval(tick, intervalMs);
