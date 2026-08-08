import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Connect, Plugin } from "vite";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * Dev-only: serve content-library HTTP against the same SQLite SSOT inside Vite.
 * So `pnpm --filter @linggo/web dev` works without a separate API process.
 * Agent / CLI still use apps/api or `pnpm cli` on the same DB file.
 */
export function embeddedApiPlugin(): Plugin {
  return {
    name: "linggo-embedded-api",
    apply: "serve",
    async configureServer(server) {
      if (process.env.VITE_PROXY_API) {
        console.log(`[embedded-api] skipped (VITE_PROXY_API=${process.env.VITE_PROXY_API})`);
        return;
      }

      const { openDb } = await import("@linggo/db");
      const {
        ApplicationService,
        appendExtensionDeliveryLog,
        wireDefaultIntegrations,
      } = await import("@linggo/application");
      const { createLibraryRoutes } = await import("../api/src/library-routes.ts");

      const dbPath = process.env.LINGGO_DB_PATH ?? path.join(repoRoot, "data", "linggo.db");
      // Allow server-side directory import without browser folder picker.
      process.env.LINGGO_INGEST_ROOTS =
        process.env.LINGGO_INGEST_ROOTS ?? [repoRoot, path.dirname(repoRoot)].join(",");
      const svc = new ApplicationService(openDb(dbPath));
      wireDefaultIntegrations(svc);
      await svc.ensureDefaultTenant();

      const hono = createLibraryRoutes(svc);
      const deliveryLogOpts = { dbPath };

      // Publish / extension bridge (same contract as apps/api — so Vite-only or dual-port both work)
      hono.get("/api/extension/status", (c) => c.json(svc.extensionStatus()));
      hono.post("/api/extension/heartbeat", async (c) => {
        const body = await c.req
          .json<{ version?: string; platforms?: string[] }>()
          .catch(() => ({}) as { version?: string; platforms?: string[] });
        svc.extensionHeartbeat(body);
        return c.json({ ok: true, ...svc.extensionStatus() });
      });
      hono.post("/api/extension/claim", async (c) => {
        const t0 = Date.now();
        try {
          const body = await c.req
            .json<{ limit?: number }>()
            .catch(() => ({}) as { limit?: number });
          const jobs = await svc.claimExtensionJobs(body.limit ?? 3);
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
      hono.post("/api/extension/complete", async (c) => {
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
          await svc.completeExtensionJob(body);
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
      hono.post("/api/extension/delivery-log", async (c) => {
        try {
          const body = await c.req.json<{
            source?: string;
            version?: string;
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
      hono.get("/api/jobs", async (c) => {
        const items = await svc.listJobsDetailed();
        return c.json({ items });
      });
      hono.post("/api/jobs/:id/retry", async (c) => {
        try {
          await svc.retryPublishJob(c.req.param("id"));
          return c.json({ ok: true });
        } catch (err) {
          return c.json(
            { error: err instanceof Error ? err.message : "retry failed" },
            400,
          );
        }
      });
      hono.get("/health", (c) =>
        c.json({ ok: true, service: "linggo-web-embedded-api", dbPath }),
      );

      console.log(`[embedded-api] SQLite SSOT → ${dbPath}`);
      console.log(
        "[embedded-api] @linggo/application is loaded once at Vite start; rebuilds need a full Vite restart (browser refresh is not enough)",
      );

      const appDist = path.join(repoRoot, "packages/application/dist");
      server.watcher.add(appDist);
      server.watcher.on("change", (file) => {
        if (file.replace(/\\/g, "/").includes("/packages/application/")) {
          console.warn(
            "[embedded-api] @linggo/application changed — restart `pnpm --filter @linggo/web dev` to load server-side import fixes",
          );
        }
      });

      const handler: Connect.NextHandleFunction = async (req, res, next) => {
        const urlPath = req.url ?? "/";
        if (!urlPath.startsWith("/api") && !urlPath.startsWith("/health")) {
          return next();
        }

        try {
          const host = req.headers.host ?? "localhost:5173";
          const url = new URL(urlPath, `http://${host}`);
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (value === undefined) continue;
            if (Array.isArray(value)) {
              for (const item of value) headers.append(key, item);
            } else {
              headers.set(key, value);
            }
          }

          const method = req.method ?? "GET";
          let body: Buffer | undefined;
          if (method !== "GET" && method !== "HEAD") {
            body = await new Promise<Buffer>((resolve, reject) => {
              const chunks: Buffer[] = [];
              req.on("data", (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
              req.on("end", () => resolve(Buffer.concat(chunks)));
              req.on("error", reject);
            });
          }

          const requestInit: RequestInit & { duplex?: "half" } = {
            method,
            headers,
          };
          if (body && body.length > 0) {
            requestInit.body = body;
            requestInit.duplex = "half";
          }

          const response = await hono.fetch(new Request(url, requestInit));
          res.statusCode = response.status;
          response.headers.forEach((value, key) => {
            if (key.toLowerCase() === "transfer-encoding") return;
            res.setHeader(key, value);
          });
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (err) {
          console.error("[embedded-api]", err);
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : "embedded api failed",
            }),
          );
        }
      };

      server.middlewares.use(handler);
    },
  };
}
