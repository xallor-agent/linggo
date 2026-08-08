import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import fs from "node:fs";
import path from "node:path";
import { EnvCredentialStore, type PlatformId, type SupportTier } from "@linggo/core";
import { openDb } from "@linggo/db";
import { LocalMdSourceAdapter, readSingleMarkdownFile } from "@linggo/ingest";
import {
  ApplicationService,
  appendExtensionDeliveryLog,
  wireDefaultIntegrations,
} from "@linggo/application";
import { getPublisherCapabilities, listPlatformCatalog } from "@linggo/publisher";
import { assertInsideRoots, ingestRoots } from "./ingest-roots.js";
import { createLibraryRoutes } from "./library-routes.js";

const db = openDb();
const appSvc = new ApplicationService(db, new EnvCredentialStore());
wireDefaultIntegrations(appSvc);
await appSvc.ensureDefaultTenant();
const deliveryLogOpts = {
  dbPath: process.env.LINGGO_DB_PATH ?? path.resolve("data", "linggo.db"),
};

const app = new Hono();
const webOrigin = process.env.LINGGO_WEB_URL ?? "http://localhost:5173";
app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return webOrigin;
      if (origin === webOrigin) return origin;
      if (origin.startsWith("chrome-extension://") || origin.startsWith("moz-extension://")) {
        return origin;
      }
      return webOrigin;
    },
  }),
);

app.get("/health", (c) => c.json({ ok: true, service: "linggo-api" }));

app.get("/api/extension/status", (c) => c.json(appSvc.extensionStatus()));

app.post("/api/extension/heartbeat", async (c) => {
  const body = await c.req
    .json<{ version?: string; platforms?: string[] }>()
    .catch(() => ({}) as { version?: string; platforms?: string[] });
  appSvc.extensionHeartbeat(body);
  return c.json({ ok: true, ...appSvc.extensionStatus() });
});

app.post("/api/extension/claim", async (c) => {
  const t0 = Date.now();
  try {
    const body = await c.req
      .json<{ limit?: number }>()
      .catch(() => ({}) as { limit?: number });
    const jobs = await appSvc.claimExtensionJobs(body.limit ?? 3);
    appendExtensionDeliveryLog(
      [
        {
          stage: "api.claim",
          count: jobs.length,
          ms: Date.now() - t0,
          jobs: jobs.map((j) => ({
            jobId: j.jobId,
            platform: j.platform,
            deliveryMode: j.deliveryMode,
          })),
        },
      ],
      { ...deliveryLogOpts, source: "api" },
    );
    return c.json({ jobs });
  } catch (err) {
    console.error(err);
    appendExtensionDeliveryLog(
      [
        {
          stage: "api.claim.error",
          ms: Date.now() - t0,
          error: err instanceof Error ? err.message : String(err),
        },
      ],
      { ...deliveryLogOpts, source: "api" },
    );
    return c.json(
      { error: err instanceof Error ? err.message : "claim failed" },
      500,
    );
  }
});

app.post("/api/extension/complete", async (c) => {
  const t0 = Date.now();
  try {
    const body = await c.req.json<{
      jobId: string;
      outboxId: string;
      ok: boolean;
      externalId?: string;
      draftUrl?: string;
      published?: boolean;
      error?: string;
      note?: string;
      warnings?: string[];
    }>();
    await appSvc.completeExtensionJob(body);
    appendExtensionDeliveryLog(
      [
        {
          stage: "api.complete",
          ms: Date.now() - t0,
          jobId: body.jobId,
          ok: body.ok,
          published: Boolean(body.published),
          externalId: body.externalId,
          error: body.error,
        },
      ],
      { ...deliveryLogOpts, source: "api" },
    );
    return c.json({ ok: true });
  } catch (err) {
    console.error(err);
    appendExtensionDeliveryLog(
      [
        {
          stage: "api.complete.error",
          ms: Date.now() - t0,
          error: err instanceof Error ? err.message : String(err),
        },
      ],
      { ...deliveryLogOpts, source: "api" },
    );
    return c.json(
      { error: err instanceof Error ? err.message : "complete failed" },
      400,
    );
  }
});

app.post("/api/extension/delivery-log", async (c) => {
  try {
    const body = await c.req.json<{
      source?: string;
      entries?: Array<Record<string, unknown> & { stage: string }>;
    }>();
    const result = appendExtensionDeliveryLog(body.entries || [], {
      ...deliveryLogOpts,
      source: body.source || "extension",
    });
    return c.json({ ok: result.ok, wrote: result.wrote, path: result.path });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "delivery-log failed" },
      400,
    );
  }
});

app.get("/api/platforms", (c) => c.json({ items: listPlatformCatalog() }));

app.get("/api/platforms/:id/capabilities", (c) => {
  const id = c.req.param("id") as PlatformId;
  try {
    const caps = getPublisherCapabilities(id);
    const row = listPlatformCatalog().find((p) => p.platform === id);
    return c.json({
      platform: id,
      tier: row?.tier ?? "unsupported",
      draft: caps.supportsDraft(),
      asset: caps.supportsAsset(),
      preview: caps.supportsPreview(),
      publish: caps.supportsPublish(),
    });
  } catch {
    return c.json({ error: "unknown platform" }, 404);
  }
});

app.post("/api/preview", async (c) => {
  const body = await c.req.json<{
    platform: PlatformId;
    title: string;
    bodyMarkdown: string;
  }>();
  try {
    return c.json(appSvc.previewFormat(body));
  } catch (err) {
    console.error(err);
    return c.json({ error: "preview failed" }, 400);
  }
});

app.get("/api/review-queue", async (c) => {
  const items = (await appSvc.listInReview()).map((d) => ({
    id: d.id,
    title: d.title,
    status: d.status,
    provider: d.provider,
    updatedAt: d.updated_at,
  }));
  return c.json({ items });
});

app.get("/api/docs", async (c) => {
  const items = (await appSvc.listSourceDocs()).map((d) => ({
    id: d.id,
    title: d.title,
    status: d.status,
    provider: d.provider,
    updatedAt: d.updated_at,
  }));
  return c.json({ items });
});

app.post("/api/docs/:id/save", async (c) => {
  try {
    const body = await c.req.json<{ title: string; bodyMarkdown: string }>();
    const result = await appSvc.saveNoteVersion({
      sourceDocId: c.req.param("id"),
      title: body.title,
      bodyMarkdown: body.bodyMarkdown,
    });
    return c.json(result);
  } catch (err) {
    console.error(err);
    return c.json(
      { error: err instanceof Error ? err.message : "save failed" },
      400,
    );
  }
});

app.get("/api/docs/:id", async (c) => {
  const data = await appSvc.getSourceDoc(c.req.param("id"));
  if (!data) return c.json({ error: "not found" }, 404);
  return c.json({
    doc: {
      id: data.doc.id,
      title: data.doc.title,
      status: data.doc.status,
      provider: data.doc.provider,
      updatedAt: data.doc.updated_at,
    },
    versions: data.versions.map((v) => ({
      id: v.id,
      title: v.title,
      bodyMarkdown: v.body_markdown,
      createdAt: v.created_at,
    })),
    assets: data.assets.map((a) => ({
      id: a.id,
      localPath: a.local_path,
      contentType: a.content_type,
      sha256: a.sha256,
      sourceRef: a.source_ref,
      role: a.role,
      createdAt: a.created_at,
    })),
  });
});

app.get("/api/note-versions/:id/assets", async (c) => {
  const items = await appSvc.listAssetsForVersion(c.req.param("id"));
  return c.json({
    items: items.map((a) => ({
      id: a.id,
      localPath: a.local_path,
      contentType: a.content_type,
      sha256: a.sha256,
      sourceRef: a.source_ref,
      role: a.role,
      createdAt: a.created_at,
    })),
  });
});

app.post("/api/docs/:id/review", async (c) => {
  try {
    const body = await c.req.json<{
      noteVersionId: string;
      decision: "approve" | "reject";
      comment?: string;
      platforms?: PlatformId[];
    }>();
    const result = await appSvc.review({
      sourceDocId: c.req.param("id"),
      noteVersionId: body.noteVersionId,
      decision: body.decision,
      comment: body.comment,
      platforms: body.platforms,
      actor: "api",
    });
    return c.json(result);
  } catch (err) {
    console.error(err);
    return c.json(
      { error: err instanceof Error ? err.message : "review failed" },
      400,
    );
  }
});

app.post("/api/ingest/file", async (c) => {
  try {
    const body = await c.req.json<{ path: string }>();
    const safe = assertInsideRoots(body.path, "path");
    if (!fs.existsSync(safe) || !fs.statSync(safe).isFile()) {
      throw new Error("file not found");
    }
    const change = await readSingleMarkdownFile(safe);
    const result = await appSvc.ingestChange(change);
    return c.json(result);
  } catch (err) {
    console.error(err);
    return c.json(
      { error: err instanceof Error ? err.message : "ingest failed" },
      400,
    );
  }
});

app.post("/api/ingest/vault", async (c) => {
  try {
    const body = await c.req.json<{ vaultPath: string; cursor?: string | null }>();
    const safe = assertInsideRoots(body.vaultPath, "vaultPath");
    if (!fs.existsSync(safe) || !fs.statSync(safe).isDirectory()) {
      throw new Error("vault not found");
    }
    const adapter = new LocalMdSourceAdapter(safe);
    const { changes, nextCursor } = await adapter.listChanges(body.cursor ?? null);
    const ingested = [];
    for (const change of changes) {
      ingested.push(await appSvc.ingestChange(change));
    }
    return c.json({ count: ingested.length, nextCursor, ingested });
  } catch (err) {
    console.error(err);
    return c.json(
      { error: err instanceof Error ? err.message : "ingest failed" },
      400,
    );
  }
});

app.get("/api/jobs", async (c) => {
  const tier = c.req.query("tier") as SupportTier | undefined;
  const status = c.req.query("status");
  let items = await appSvc.listJobsDetailed();
  if (tier) items = items.filter((j) => j.tier === tier);
  if (status) items = items.filter((j) => j.status === status);
  return c.json({ items });
});

app.get("/api/jobs/:id", async (c) => {
  const detail = await appSvc.getJobDetail(c.req.param("id"));
  if (!detail) return c.json({ error: "not found" }, 404);
  return c.json(detail);
});

app.post("/api/jobs/:id/retry", async (c) => {
  try {
    await appSvc.retryPublishJob(c.req.param("id"));
    return c.json({ ok: true });
  } catch (err) {
    console.error(err);
    return c.json(
      { error: err instanceof Error ? err.message : "retry failed" },
      400,
    );
  }
});

app.get("/api/posts", async (c) => c.json({ items: await appSvc.listPosts() }));

app.route("/", createLibraryRoutes(appSvc));

app.get("/api/outbox", async (c) => {
  const items = await appSvc.listOutbox(80);
  const nowIso = new Date().toISOString();
  const summary = {
    pending: items.filter(
      (i) => !i.processed_at && !i.lease_owner && i.available_at <= nowIso,
    ).length,
    leased: items.filter((i) => !i.processed_at && i.lease_owner).length,
    deferred: items.filter(
      (i) => !i.processed_at && !i.lease_owner && i.available_at > nowIso,
    ).length,
    done: items.filter((i) => i.processed_at).length,
  };
  return c.json({ summary, items });
});

app.post("/api/worker/tick", async (c) => {
  const body = await c.req
    .json<{ tiers?: SupportTier[]; limit?: number }>()
    .catch(() => ({}) as { tiers?: SupportTier[]; limit?: number });
  const processed = await appSvc.processQueue(body.limit ?? 10, {
    tiers: body.tiers,
  });
  return c.json({ processed });
});

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.LINGGO_API_HOST ?? "127.0.0.1";
console.log(`Linggo api listening on http://${hostname}:${port}`);
serve({ fetch: app.fetch, port, hostname });
