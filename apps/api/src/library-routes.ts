import type { ApplicationService, LibraryContent } from "@linggo/application";
import type { PlatformId } from "@linggo/core";
import { PLATFORM_IDS } from "@linggo/publisher";
import { Hono } from "hono";
import { assertInsideRoots, ingestRoots } from "./ingest-roots.js";

const PUBLISHABLE = new Set<string>(PLATFORM_IDS);

function jsonContent(item: LibraryContent) {
  return {
    id: item.id,
    title: item.title,
    status: item.status,
    stage: item.libraryStage,
    source: item.source,
    projectId: item.projectId,
    updatedAt: item.updatedAt,
    bodyMarkdown: item.bodyMarkdown,
    trash: item.trash,
    localPath: item.localPath,
    localHash: item.localHash,
    localImportedAt: item.localImportedAt,
    sortOrder: item.sortOrder,
  };
}

/** Content-library HTTP surface shared by Web / Agent / OpenClaw. */
export function createLibraryRoutes(appSvc: ApplicationService): Hono {
  const app = new Hono();

  app.get("/api/settings", (c) => c.json(appSvc.getSettings()));

  app.put("/api/settings", async (c) => {
    try {
      const body = await c.req.json<{ bestEffortDelivery?: "draft" | "publish" }>();
      const next = appSvc.updateSettings({
        bestEffortDelivery:
          body.bestEffortDelivery === "draft" || body.bestEffortDelivery === "publish"
            ? body.bestEffortDelivery
            : undefined,
      });
      return c.json(next);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "settings update failed" },
        400,
      );
    }
  });

  app.get("/api/library", async (c) => {
    const snap = await appSvc.getLibrarySnapshot();
    return c.json({
      projects: snap.projects,
      contents: snap.contents.map(jsonContent),
    });
  });

  app.get("/api/projects", async (c) => {
    const items = await appSvc.listProjects();
    return c.json({ items });
  });

  app.post("/api/projects", async (c) => {
    try {
      const body = await c.req.json<{ name?: string }>();
      const project = await appSvc.createProject({ name: body.name ?? "" });
      return c.json(project, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "create failed" }, 400);
    }
  });

  app.patch("/api/projects/:id", async (c) => {
    try {
      const body = await c.req.json<{ name: string }>();
      const project = await appSvc.renameProject({
        projectId: c.req.param("id"),
        name: body.name,
      });
      return c.json(project);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "rename failed" }, 400);
    }
  });

  app.delete("/api/projects/:id", async (c) => {
    try {
      await appSvc.deleteProject({ projectId: c.req.param("id") });
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "delete failed" }, 400);
    }
  });

  app.get("/api/projects/:id/platform-targets", async (c) => {
    try {
      const items = await appSvc.listProjectPlatformTargets({
        projectId: c.req.param("id"),
      });
      return c.json({ items });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "list failed" }, 400);
    }
  });

  app.put("/api/projects/:id/platform-targets", async (c) => {
    try {
      const body = await c.req.json<{
        platform?: string;
        containerKind?: string;
        remoteId?: string;
        remoteName?: string | null;
      }>();
      const platform = String(body.platform || "").trim();
      const containerKind = String(body.containerKind || "").trim();
      if (!platform || !containerKind) {
        return c.json({ error: "platform and containerKind required" }, 400);
      }
      const item = await appSvc.upsertProjectPlatformTarget({
        projectId: c.req.param("id"),
        platform,
        containerKind,
        remoteId: String(body.remoteId ?? ""),
        remoteName: body.remoteName,
      });
      return c.json({ item });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "upsert failed" }, 400);
    }
  });

  app.delete("/api/projects/:id/platform-targets", async (c) => {
    try {
      const platform = String(c.req.query("platform") || "").trim();
      const containerKind = String(c.req.query("containerKind") || "").trim();
      if (!platform || !containerKind) {
        return c.json({ error: "platform and containerKind query required" }, 400);
      }
      await appSvc.deleteProjectPlatformTarget({
        projectId: c.req.param("id"),
        platform,
        containerKind,
      });
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "delete failed" }, 400);
    }
  });

  app.get("/api/contents", async (c) => {
    const projectId = c.req.query("projectId") || undefined;
    const items = await appSvc.listLibraryContents({ projectId });
    return c.json({ items: items.map(jsonContent) });
  });

  app.post("/api/contents", async (c) => {
    try {
      const body = await c.req.json<{
        projectId: string;
        title?: string;
        bodyMarkdown?: string;
        source?: string;
      }>();
      if (!body.projectId) return c.json({ error: "projectId required" }, 400);
      const item = await appSvc.createLibraryContent({
        projectId: body.projectId,
        title: body.title,
        bodyMarkdown: body.bodyMarkdown,
        source: body.source,
      });
      return c.json(jsonContent(item), 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "create failed" }, 400);
    }
  });

  app.post("/api/contents/import", async (c) => {
    try {
      const body = await c.req.json<{
        projectId: string;
        files: Array<{
          title?: string;
          bodyMarkdown: string;
          path?: string;
          hash?: string;
        }>;
      }>();
      if (!body.projectId) return c.json({ error: "projectId required" }, 400);
      if (!Array.isArray(body.files)) return c.json({ error: "files required" }, 400);
      const result = await appSvc.importLibraryContents({
        projectId: body.projectId,
        files: body.files,
      });
      return c.json({
        created: result.created,
        skipped: result.skipped,
        errors: result.errors,
        items: result.items.map(jsonContent),
      });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "import failed" }, 400);
    }
  });

  app.get("/api/ingest/roots", (c) => c.json({ roots: ingestRoots() }));

  app.post("/api/contents/import-dir", async (c) => {
    try {
      const body = await c.req.json<{ projectId: string; dirPath: string }>();
      if (!body.projectId) return c.json({ error: "projectId required" }, 400);
      if (!body.dirPath?.trim()) return c.json({ error: "dirPath required" }, 400);
      const safe = assertInsideRoots(body.dirPath, "dirPath");
      const result = await appSvc.importLibraryFromDirectory({
        projectId: body.projectId,
        dirPath: safe,
      });
      return c.json({
        scanned: result.scanned,
        created: result.created,
        skipped: result.skipped,
        errors: result.errors,
        items: result.items.map(jsonContent),
      });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "import-dir failed" }, 400);
    }
  });

  app.get("/api/contents/:id", async (c) => {
    const item = await appSvc.getLibraryContent(c.req.param("id"));
    if (!item) return c.json({ error: "not found" }, 404);
    return c.json(jsonContent(item));
  });

  /** Content library → review → enqueue publish jobs (extension / worker claim). */
  app.post("/api/contents/:id/publish", async (c) => {
    try {
      const body = await c.req.json<{
        platforms?: string[];
        title?: string;
        bodyMarkdown?: string;
      }>();
      const platforms = Array.isArray(body.platforms)
        ? body.platforms.filter((p): p is PlatformId => PUBLISHABLE.has(p))
        : [];
      if (!platforms.length) {
        return c.json(
          { error: `platforms required (${PLATFORM_IDS.join(" / ")})` },
          400,
        );
      }
      const result = await appSvc.publishFromLibrary({
        contentId: c.req.param("id"),
        platforms,
        title: body.title,
        bodyMarkdown: body.bodyMarkdown,
        actor: "web",
      });
      return c.json(result);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "publish failed" },
        400,
      );
    }
  });

  app.patch("/api/contents/:id", async (c) => {
    try {
      const body = await c.req.json<{
        title?: string;
        bodyMarkdown?: string;
        projectId?: string;
        stage?: "drafting" | "ready" | "published";
      }>();
      const id = c.req.param("id");
      if (body.projectId) {
        await appSvc.moveLibraryContent({ contentId: id, projectId: body.projectId });
      }
      if (body.stage) {
        await appSvc.setLibraryContentStage({ contentId: id, stage: body.stage });
      }
      if (body.title !== undefined || body.bodyMarkdown !== undefined) {
        await appSvc.updateLibraryContent({
          contentId: id,
          title: body.title,
          bodyMarkdown: body.bodyMarkdown,
        });
      }
      const item = await appSvc.getLibraryContent(id);
      if (!item) return c.json({ error: "not found" }, 404);
      return c.json(jsonContent(item));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "update failed" }, 400);
    }
  });

  app.delete("/api/contents/:id", async (c) => {
    try {
      await appSvc.deleteLibraryContent({ contentId: c.req.param("id") });
      return c.json({ ok: true });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "delete failed" }, 400);
    }
  });

  app.post("/api/contents/batch-delete", async (c) => {
    try {
      const body = await c.req.json<{ ids?: string[] }>();
      if (!Array.isArray(body.ids) || !body.ids.length) {
        return c.json({ error: "ids required" }, 400);
      }
      const result = await appSvc.batchDeleteLibraryContents({ ids: body.ids });
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "batch-delete failed" }, 400);
    }
  });

  app.post("/api/contents/batch-move", async (c) => {
    try {
      const body = await c.req.json<{ ids?: string[]; targetProjectId?: string }>();
      if (!Array.isArray(body.ids) || !body.ids.length) {
        return c.json({ error: "ids required" }, 400);
      }
      if (!body.targetProjectId) return c.json({ error: "targetProjectId required" }, 400);
      const result = await appSvc.batchMoveLibraryContents({
        ids: body.ids,
        targetProjectId: body.targetProjectId,
      });
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "batch-move failed" }, 400);
    }
  });

  app.post("/api/contents/reorder", async (c) => {
    try {
      const body = await c.req.json<{
        scope?: { type: "all" } | { type: "project"; projectId: string };
        movingId?: string;
        beforeId?: string | null;
        afterId?: string | null;
      }>();
      if (!body.movingId) return c.json({ error: "movingId required" }, 400);
      if (!body.scope || (body.scope.type !== "all" && body.scope.type !== "project")) {
        return c.json({ error: "scope required" }, 400);
      }
      if (body.scope.type === "project" && !body.scope.projectId) {
        return c.json({ error: "scope.projectId required" }, 400);
      }
      const item = await appSvc.reorderLibraryContent({
        scope: body.scope,
        movingId: body.movingId,
        beforeId: body.beforeId ?? null,
        afterId: body.afterId ?? null,
      });
      return c.json(jsonContent(item));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "reorder failed" }, 400);
    }
  });

  return app;
}
