import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DEFAULT_TENANT_ID } from "@linggo/core";
import type { AppDb, NoteVersionRow, ProjectRow, SourceDocRow } from "@linggo/db";
import type { ApplicationService } from "./application-service.js";
import { normalizeRelativePath } from "./path.js";
import { SORT_STEP, midpointSortOrder, nextAppendSortOrder } from "./sort-order.js";
import { now, sha256Text } from "./util.js";

/** Max files per importLibraryContents / HTTP batch request. */
export const MAX_IMPORT_FILES_PER_REQUEST = 100;

export type LibraryStage = "material" | "organizing" | "editing" | "ready" | "published" | "failed";

export type LibraryStageAction = "drafting" | "ready" | "published";

export type LibraryProject = {
  id: string;
  name: string;
  createdAt: string;
};

export type LibraryContent = {
  id: string;
  title: string;
  status: string;
  libraryStage: LibraryStage;
  source: string;
  projectId: string;
  updatedAt: string;
  bodyMarkdown: string;
  trash: boolean;
  localPath: string | null;
  localHash: string | null;
  localImportedAt: string | null;
  sortOrder: number;
};

export type ImportFileInput = {
  title?: string;
  bodyMarkdown: string;
  /** Relative path; normalized + validated in Application. */
  path?: string;
  /** Optional precomputed hash (e.g. sha256 hex). */
  hash?: string;
};

export type ImportLibraryResult = {
  created: number;
  skipped: number;
  items: LibraryContent[];
  errors: Array<{ path?: string; error: string }>;
};

function asLibraryStage(raw: string | null | undefined): LibraryStage {
  switch (raw) {
    case "material":
    case "organizing":
    case "editing":
    case "ready":
    case "published":
    case "failed":
      return raw;
    default:
      return "editing";
  }
}

function stageFromAction(action: LibraryStageAction): LibraryStage {
  if (action === "ready") return "ready";
  if (action === "published") return "published";
  return "editing";
}

/** Best-effort ContentStatus sync for review pipeline compatibility. */
function contentStatusForStage(stage: LibraryStage): string {
  if (stage === "ready" || stage === "published") return "approved";
  if (stage === "organizing") return "organizing";
  if (stage === "material") return "ingested";
  return "organized";
}

function providerToSource(provider: string): string {
  if (provider === "notion" || provider === "yuque" || provider === "obsidian") return provider;
  return "local";
}

function rowToProject(row: ProjectRow): LibraryProject {
  return { id: row.id, name: row.name, createdAt: row.created_at };
}

function toLibraryContent(
  doc: SourceDocRow,
  bodyMarkdown: string,
): LibraryContent {
  return {
    id: doc.id,
    title: doc.title,
    status: doc.status,
    libraryStage: asLibraryStage(doc.library_stage),
    source: providerToSource(doc.provider),
    projectId: doc.project_id ?? "",
    updatedAt: doc.updated_at,
    bodyMarkdown,
    trash: Boolean(doc.trashed_at),
    localPath: doc.local_source_path ?? null,
    localHash: doc.local_source_hash ?? null,
    localImportedAt: doc.local_imported_at ?? null,
    sortOrder: doc.sort_order ?? 0,
  };
}

export async function listProjects(
  db: AppDb,
  tenantId = DEFAULT_TENANT_ID,
): Promise<LibraryProject[]> {
  const rows = db.all<ProjectRow>(
    `SELECT * FROM projects
     WHERE tenant_id = ? AND archived_at IS NULL
     ORDER BY name COLLATE NOCASE ASC`,
    [tenantId],
  );
  return rows.map(rowToProject);
}

export async function createProject(
  svc: ApplicationService,
  input: { name: string; tenantId?: string },
): Promise<LibraryProject> {
  await svc.ensureDefaultTenant();
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const name = input.name.trim() || "未命名项目";
  const id = randomUUID();
  const ts = now();
  svc.db.run(
    `INSERT INTO projects (id, tenant_id, name, created_at, archived_at)
     VALUES (?, ?, ?, ?, NULL)`,
    [id, tenantId, name, ts],
  );
  return { id, name, createdAt: ts };
}

export async function renameProject(
  svc: ApplicationService,
  input: { projectId: string; name: string; tenantId?: string },
): Promise<LibraryProject> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const name = input.name.trim() || "未命名项目";
  const row = svc.db.get<ProjectRow>(
    `SELECT * FROM projects WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`,
    [input.projectId, tenantId],
  );
  if (!row) throw new Error("project not found");
  svc.db.run(`UPDATE projects SET name = ? WHERE id = ?`, [name, input.projectId]);
  return { id: row.id, name, createdAt: row.created_at };
}

export async function deleteProject(
  svc: ApplicationService,
  input: { projectId: string; tenantId?: string },
): Promise<void> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const row = svc.db.get<ProjectRow>(
    `SELECT * FROM projects WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`,
    [input.projectId, tenantId],
  );
  if (!row) throw new Error("project not found");
  const ts = now();
  svc.db.transaction(() => {
    svc.db.run(`UPDATE projects SET archived_at = ? WHERE id = ?`, [ts, input.projectId]);
    svc.db.run(
      `UPDATE source_docs SET trashed_at = ?, updated_at = ?
       WHERE project_id = ? AND tenant_id = ? AND trashed_at IS NULL`,
      [ts, ts, input.projectId, tenantId],
    );
  });
}

export async function listLibraryContents(
  db: AppDb,
  input: { tenantId?: string; projectId?: string; includeTrash?: boolean } = {},
): Promise<LibraryContent[]> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const params: Array<string> = [tenantId];
  let sql = `SELECT * FROM source_docs WHERE tenant_id = ? AND project_id IS NOT NULL`;
  if (!input.includeTrash) {
    sql += ` AND trashed_at IS NULL`;
  }
  if (input.projectId) {
    sql += ` AND project_id = ?`;
    params.push(input.projectId);
  }
  sql += ` ORDER BY sort_order ASC, updated_at DESC`;
  const docs = db.all<SourceDocRow>(sql, params);
  return docs.map((doc) => {
    const latest = db.get<NoteVersionRow>(
      `SELECT * FROM note_versions WHERE source_doc_id = ? ORDER BY created_at DESC LIMIT 1`,
      [doc.id],
    );
    return toLibraryContent(doc, latest?.body_markdown ?? `# ${doc.title}\n`);
  });
}

export async function getLibraryContent(
  db: AppDb,
  contentId: string,
  tenantId = DEFAULT_TENANT_ID,
): Promise<LibraryContent | null> {
  const doc = db.get<SourceDocRow>(
    `SELECT * FROM source_docs WHERE id = ? AND tenant_id = ? AND project_id IS NOT NULL`,
    [contentId, tenantId],
  );
  if (!doc) return null;
  const latest = db.get<NoteVersionRow>(
    `SELECT * FROM note_versions WHERE source_doc_id = ? ORDER BY created_at DESC LIMIT 1`,
    [doc.id],
  );
  return toLibraryContent(doc, latest?.body_markdown ?? `# ${doc.title}\n`);
}

export async function createLibraryContent(
  svc: ApplicationService,
  input: {
    projectId: string;
    title?: string;
    bodyMarkdown?: string;
    source?: string;
    libraryStage?: LibraryStage;
    tenantId?: string;
  },
): Promise<LibraryContent> {
  await svc.ensureDefaultTenant();
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const project = svc.db.get<ProjectRow>(
    `SELECT * FROM projects WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`,
    [input.projectId, tenantId],
  );
  if (!project) throw new Error("project not found");

  const title = input.title?.trim() || "未命名内容";
  const bodyMarkdown = input.bodyMarkdown ?? `# ${title}\n\n开始写作…\n`;
  const libraryStage = input.libraryStage ?? "editing";
  const provider =
    input.source === "notion" || input.source === "yuque" || input.source === "obsidian"
      ? input.source
      : "local";
  const sourceDocId = randomUUID();
  const noteVersionId = randomUUID();
  const remoteId = `library:${sourceDocId}`;
  const ts = now();
  const hash = sha256Text(bodyMarkdown);
  const status = contentStatusForStage(libraryStage);
  const sortOrder = allocAppendSortOrder(svc.db, tenantId);

  svc.db.transaction(() => {
    svc.db.run(
      `INSERT INTO source_docs
      (id, tenant_id, provider, remote_id, title, status, cursor, created_at, updated_at, project_id, library_stage, trashed_at, local_source_path, local_source_hash, local_imported_at, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?)`,
      [
        sourceDocId,
        tenantId,
        provider,
        remoteId,
        title,
        status,
        ts,
        ts,
        input.projectId,
        libraryStage,
        sortOrder,
      ],
    );
    svc.db.run(
      `INSERT INTO note_versions
      (id, tenant_id, source_doc_id, content_hash, title, body_markdown, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [noteVersionId, tenantId, sourceDocId, hash, title, bodyMarkdown, ts],
    );
  });

  return {
    id: sourceDocId,
    title,
    status,
    libraryStage,
    source: providerToSource(provider),
    projectId: input.projectId,
    updatedAt: ts,
    bodyMarkdown,
    trash: false,
    localPath: null,
    localHash: null,
    localImportedAt: null,
    sortOrder,
  };
}

function localRemoteId(projectId: string, normalizedPath: string): string {
  return `local:${projectId}:${normalizedPath}`;
}

/**
 * Recompute local remote_id after cross-project move.
 * Throws if the new remote_id would collide with another row.
 */
export function resolveLocalRemoteIdAfterMove(
  db: AppDb,
  doc: SourceDocRow,
  newProjectId: string,
  tenantId: string,
): string {
  if (doc.provider !== "local" || !doc.local_source_path) {
    return doc.remote_id;
  }
  const next = localRemoteId(newProjectId, doc.local_source_path);
  if (next === doc.remote_id) return doc.remote_id;
  const clash = db.get<SourceDocRow>(
    `SELECT id FROM source_docs
     WHERE tenant_id = ? AND provider = ? AND remote_id = ? AND id != ?
     LIMIT 1`,
    [tenantId, "local", next, doc.id],
  );
  if (clash) {
    throw new Error(`remote_id_conflict: ${next}`);
  }
  return next;
}

function maxSortOrder(db: AppDb, tenantId: string): number {
  const row = db.get<{ m: number | null }>(
    `SELECT MAX(sort_order) AS m FROM source_docs WHERE tenant_id = ? AND project_id IS NOT NULL`,
    [tenantId],
  );
  return row?.m ?? 0;
}

function allocAppendSortOrder(db: AppDb, tenantId: string): number {
  return nextAppendSortOrder(maxSortOrder(db, tenantId));
}

function restoreTrashedLocalImport(
  svc: ApplicationService,
  input: {
    tenantId: string;
    projectId: string;
    doc: SourceDocRow;
    title: string;
    bodyMarkdown: string;
    contentHash: string;
    normalizedPath: string | null;
  },
): LibraryContent {
  const noteVersionId = randomUUID();
  const ts = now();
  const libraryStage: LibraryStage = "editing";
  const status = contentStatusForStage(libraryStage);
  let sortOrder = input.doc.sort_order ?? 0;
  if (!sortOrder) {
    sortOrder = allocAppendSortOrder(svc.db, input.tenantId);
  }
  svc.db.transaction(() => {
    svc.db.run(
      `UPDATE source_docs
       SET trashed_at = NULL, title = ?, status = ?, updated_at = ?, project_id = ?,
           library_stage = ?, local_source_path = ?, local_source_hash = ?, local_imported_at = ?,
           sort_order = ?
       WHERE id = ?`,
      [
        input.title,
        status,
        ts,
        input.projectId,
        libraryStage,
        input.normalizedPath,
        input.contentHash,
        input.normalizedPath ? ts : null,
        sortOrder,
        input.doc.id,
      ],
    );
    svc.db.run(
      `INSERT INTO note_versions
      (id, tenant_id, source_doc_id, content_hash, title, body_markdown, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        noteVersionId,
        input.tenantId,
        input.doc.id,
        input.contentHash,
        input.title,
        input.bodyMarkdown,
        ts,
      ],
    );
  });
  return {
    id: input.doc.id,
    title: input.title,
    status,
    libraryStage,
    source: "local",
    projectId: input.projectId,
    updatedAt: ts,
    bodyMarkdown: input.bodyMarkdown,
    trash: false,
    localPath: input.normalizedPath,
    localHash: input.contentHash,
    localImportedAt: input.normalizedPath ? ts : null,
    sortOrder,
  };
}

/**
 * Batch import into a project.
 * Identity key = unique (tenant_id, provider, remote_id). Active → skip; trashed → restore.
 */
export async function importLibraryContents(
  svc: ApplicationService,
  input: { projectId: string; files: ImportFileInput[]; tenantId?: string },
): Promise<ImportLibraryResult> {
  await svc.ensureDefaultTenant();
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  if (!input.files?.length) {
    return { created: 0, skipped: 0, items: [], errors: [] };
  }
  if (input.files.length > MAX_IMPORT_FILES_PER_REQUEST) {
    throw new Error(`too many files: max ${MAX_IMPORT_FILES_PER_REQUEST} per request`);
  }
  const project = svc.db.get<ProjectRow>(
    `SELECT * FROM projects WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`,
    [input.projectId, tenantId],
  );
  if (!project) throw new Error("project not found");

  const result: ImportLibraryResult = { created: 0, skipped: 0, items: [], errors: [] };

  for (const file of input.files) {
    let normalizedPath: string | null = null;
    try {
      if (file.path != null && file.path.trim() !== "") {
        normalizedPath = normalizeRelativePath(file.path);
      }
      const bodyMarkdown = file.bodyMarkdown ?? "";
      const title =
        file.title?.trim() ||
        (normalizedPath
          ? normalizedPath.split("/").pop()?.replace(/\.md$/i, "") || "未命名内容"
          : "未命名内容");
      const contentHash = file.hash?.trim() || sha256Text(bodyMarkdown);

      // Resolve against the UNIQUE key before INSERT — path-only lookup can miss
      // and then collide on (tenant_id, provider, remote_id).
      if (normalizedPath) {
        const remoteId = localRemoteId(input.projectId, normalizedPath);
        const byRemote = svc.db.get<SourceDocRow>(
          `SELECT * FROM source_docs
           WHERE tenant_id = ? AND provider = ? AND remote_id = ?
           LIMIT 1`,
          [tenantId, "local", remoteId],
        );
        if (byRemote) {
          if (!byRemote.trashed_at) {
            result.skipped += 1;
            const latest = svc.db.get<NoteVersionRow>(
              `SELECT * FROM note_versions WHERE source_doc_id = ? ORDER BY created_at DESC LIMIT 1`,
              [byRemote.id],
            );
            result.items.push(
              toLibraryContent(byRemote, latest?.body_markdown ?? `# ${byRemote.title}\n`),
            );
            continue;
          }
          result.created += 1;
          result.items.push(
            restoreTrashedLocalImport(svc, {
              tenantId,
              projectId: input.projectId,
              doc: byRemote,
              title,
              bodyMarkdown,
              contentHash,
              normalizedPath,
            }),
          );
          continue;
        }
      }

      const sourceDocId = randomUUID();
      const noteVersionId = randomUUID();
      const remoteId = normalizedPath
        ? localRemoteId(input.projectId, normalizedPath)
        : `library:${sourceDocId}`;
      const ts = now();
      const libraryStage: LibraryStage = "editing";
      const status = contentStatusForStage(libraryStage);
      const sortOrder = allocAppendSortOrder(svc.db, tenantId);

      svc.db.transaction(() => {
        svc.db.run(
          `INSERT INTO source_docs
          (id, tenant_id, provider, remote_id, title, status, cursor, created_at, updated_at, project_id, library_stage, trashed_at, local_source_path, local_source_hash, local_imported_at, sort_order)
          VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
          [
            sourceDocId,
            tenantId,
            "local",
            remoteId,
            title,
            status,
            ts,
            ts,
            input.projectId,
            libraryStage,
            normalizedPath,
            contentHash,
            normalizedPath ? ts : null,
            sortOrder,
          ],
        );
        svc.db.run(
          `INSERT INTO note_versions
          (id, tenant_id, source_doc_id, content_hash, title, body_markdown, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [noteVersionId, tenantId, sourceDocId, contentHash, title, bodyMarkdown, ts],
        );
      });

      result.created += 1;
      result.items.push({
        id: sourceDocId,
        title,
        status,
        libraryStage,
        source: "local",
        projectId: input.projectId,
        updatedAt: ts,
        bodyMarkdown,
        trash: false,
        localPath: normalizedPath,
        localHash: contentHash,
        localImportedAt: normalizedPath ? ts : null,
        sortOrder,
      });
    } catch (err) {
      result.errors.push({
        path: file.path,
        error: err instanceof Error ? err.message : "import failed",
      });
    }
  }

  return result;
}

export async function updateLibraryContent(
  svc: ApplicationService,
  input: {
    contentId: string;
    title?: string;
    bodyMarkdown?: string;
    tenantId?: string;
  },
): Promise<LibraryContent> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const doc = svc.db.get<SourceDocRow>(
    `SELECT * FROM source_docs WHERE id = ? AND tenant_id = ? AND project_id IS NOT NULL AND trashed_at IS NULL`,
    [input.contentId, tenantId],
  );
  if (!doc) throw new Error("content not found");

  const title = input.title?.trim() || doc.title;
  const latest = svc.db.get<NoteVersionRow>(
    `SELECT * FROM note_versions WHERE source_doc_id = ? ORDER BY created_at DESC LIMIT 1`,
    [doc.id],
  );
  const bodyMarkdown = input.bodyMarkdown ?? latest?.body_markdown ?? `# ${title}\n`;
  const hash = sha256Text(bodyMarkdown);
  const ts = now();

  if (latest && latest.content_hash === hash && latest.title === title) {
    svc.db.run(`UPDATE source_docs SET title = ?, updated_at = ? WHERE id = ?`, [
      title,
      ts,
      doc.id,
    ]);
    return toLibraryContent({ ...doc, title, updated_at: ts }, bodyMarkdown);
  }

  const noteVersionId = randomUUID();
  svc.db.transaction(() => {
    svc.db.run(`UPDATE source_docs SET title = ?, updated_at = ? WHERE id = ?`, [
      title,
      ts,
      doc.id,
    ]);
    svc.db.run(
      `INSERT INTO note_versions
      (id, tenant_id, source_doc_id, content_hash, title, body_markdown, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [noteVersionId, tenantId, doc.id, hash, title, bodyMarkdown, ts],
    );
  });

  return toLibraryContent({ ...doc, title, updated_at: ts }, bodyMarkdown);
}

export async function moveLibraryContent(
  svc: ApplicationService,
  input: { contentId: string; projectId: string; tenantId?: string },
): Promise<LibraryContent> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const project = svc.db.get<ProjectRow>(
    `SELECT * FROM projects WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`,
    [input.projectId, tenantId],
  );
  if (!project) throw new Error("project not found");
  const doc = svc.db.get<SourceDocRow>(
    `SELECT * FROM source_docs WHERE id = ? AND tenant_id = ? AND project_id IS NOT NULL AND trashed_at IS NULL`,
    [input.contentId, tenantId],
  );
  if (!doc) throw new Error("content not found");
  const remoteId = resolveLocalRemoteIdAfterMove(svc.db, doc, input.projectId, tenantId);
  const ts = now();
  svc.db.run(
    `UPDATE source_docs SET project_id = ?, remote_id = ?, updated_at = ? WHERE id = ?`,
    [input.projectId, remoteId, ts, doc.id],
  );
  const latest = svc.db.get<NoteVersionRow>(
    `SELECT * FROM note_versions WHERE source_doc_id = ? ORDER BY created_at DESC LIMIT 1`,
    [doc.id],
  );
  return toLibraryContent(
    {
      ...doc,
      project_id: input.projectId,
      remote_id: remoteId,
      updated_at: ts,
    },
    latest?.body_markdown ?? `# ${doc.title}\n`,
  );
}

export type BatchMutationResult = {
  ok: string[];
  failed: Array<{ id: string; error: string }>;
};

export async function batchDeleteLibraryContents(
  svc: ApplicationService,
  input: { ids: string[]; tenantId?: string },
): Promise<BatchMutationResult> {
  const result: BatchMutationResult = { ok: [], failed: [] };
  for (const id of input.ids) {
    try {
      svc.db.transaction(() => {
        // deleteLibraryContent is async but sync underneath — call logic inline
        const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
        const doc = svc.db.get<SourceDocRow>(
          `SELECT * FROM source_docs WHERE id = ? AND tenant_id = ? AND project_id IS NOT NULL`,
          [id, tenantId],
        );
        if (!doc) throw new Error("content not found");
        const ts = now();
        svc.db.run(`UPDATE source_docs SET trashed_at = ?, updated_at = ? WHERE id = ?`, [
          ts,
          ts,
          doc.id,
        ]);
      });
      result.ok.push(id);
    } catch (err) {
      result.failed.push({
        id,
        error: err instanceof Error ? err.message : "delete failed",
      });
    }
  }
  return result;
}

export async function batchMoveLibraryContents(
  svc: ApplicationService,
  input: { ids: string[]; targetProjectId: string; tenantId?: string },
): Promise<BatchMutationResult> {
  const result: BatchMutationResult = { ok: [], failed: [] };
  for (const id of input.ids) {
    try {
      svc.db.transaction(() => {
        // sync path inside transaction
        const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
        const project = svc.db.get<ProjectRow>(
          `SELECT * FROM projects WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`,
          [input.targetProjectId, tenantId],
        );
        if (!project) throw new Error("project not found");
        const doc = svc.db.get<SourceDocRow>(
          `SELECT * FROM source_docs WHERE id = ? AND tenant_id = ? AND project_id IS NOT NULL AND trashed_at IS NULL`,
          [id, tenantId],
        );
        if (!doc) throw new Error("content not found");
        const remoteId = resolveLocalRemoteIdAfterMove(
          svc.db,
          doc,
          input.targetProjectId,
          tenantId,
        );
        const ts = now();
        svc.db.run(
          `UPDATE source_docs SET project_id = ?, remote_id = ?, updated_at = ? WHERE id = ?`,
          [input.targetProjectId, remoteId, ts, doc.id],
        );
      });
      result.ok.push(id);
    } catch (err) {
      result.failed.push({
        id,
        error: err instanceof Error ? err.message : "move failed",
      });
    }
  }
  return result;
}

export type ReorderScope =
  | { type: "all" }
  | { type: "project"; projectId: string };

/**
 * Move one content between neighbors using gap indexing.
 * beforeId/afterId may be null for list ends.
 */
export async function reorderLibraryContent(
  svc: ApplicationService,
  input: {
    scope: ReorderScope;
    movingId: string;
    beforeId?: string | null;
    afterId?: string | null;
    tenantId?: string;
  },
): Promise<LibraryContent> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const moving = svc.db.get<SourceDocRow>(
    `SELECT * FROM source_docs WHERE id = ? AND tenant_id = ? AND project_id IS NOT NULL AND trashed_at IS NULL`,
    [input.movingId, tenantId],
  );
  if (!moving) throw new Error("content not found");
  if (input.scope.type === "project" && moving.project_id !== input.scope.projectId) {
    throw new Error("content not in scope");
  }

  const loadNeighbor = (id: string | null | undefined): SourceDocRow | null => {
    if (!id) return null;
    const row = svc.db.get<SourceDocRow>(
      `SELECT * FROM source_docs WHERE id = ? AND tenant_id = ? AND project_id IS NOT NULL AND trashed_at IS NULL`,
      [id, tenantId],
    );
    if (!row) throw new Error(`neighbor not found: ${id}`);
    if (input.scope.type === "project" && row.project_id !== input.scope.projectId) {
      throw new Error("neighbor not in scope");
    }
    return row;
  };

  const before = loadNeighbor(input.beforeId);
  const after = loadNeighbor(input.afterId);
  if (before && after && before.sort_order >= after.sort_order) {
    throw new Error("invalid neighbors");
  }

  const applyOrder = (order: number) => {
    const ts = now();
    svc.db.run(`UPDATE source_docs SET sort_order = ?, updated_at = ? WHERE id = ?`, [
      order,
      ts,
      moving.id,
    ]);
    return toLibraryContent({ ...moving, sort_order: order, updated_at: ts }, loadBody(svc, moving));
  };

  try {
    const order = midpointSortOrder(before?.sort_order ?? null, after?.sort_order ?? null);
    return applyOrder(order);
  } catch {
    // Local rebalance between before and after, then retry midpoint.
    rebalanceBetween(svc.db, tenantId, before, after, moving.id);
    const before2 = before
      ? svc.db.get<SourceDocRow>(`SELECT * FROM source_docs WHERE id = ?`, [before.id])
      : null;
    const after2 = after
      ? svc.db.get<SourceDocRow>(`SELECT * FROM source_docs WHERE id = ?`, [after.id])
      : null;
    const order = midpointSortOrder(before2?.sort_order ?? null, after2?.sort_order ?? null);
    return applyOrder(order);
  }
}

function loadBody(svc: ApplicationService, doc: SourceDocRow): string {
  const latest = svc.db.get<NoteVersionRow>(
    `SELECT * FROM note_versions WHERE source_doc_id = ? ORDER BY created_at DESC LIMIT 1`,
    [doc.id],
  );
  return latest?.body_markdown ?? `# ${doc.title}\n`;
}

/** Stretch sort_order gaps for rows strictly between before and after (excluding moving). */
function rebalanceBetween(
  db: AppDb,
  tenantId: string,
  before: SourceDocRow | null,
  after: SourceDocRow | null,
  movingId: string,
): void {
  let sql = `SELECT * FROM source_docs
    WHERE tenant_id = ? AND project_id IS NOT NULL AND trashed_at IS NULL AND id != ?`;
  const params: Array<string | number> = [tenantId, movingId];
  if (before) {
    sql += ` AND sort_order > ?`;
    params.push(before.sort_order);
  }
  if (after) {
    sql += ` AND sort_order < ?`;
    params.push(after.sort_order);
  }
  sql += ` ORDER BY sort_order ASC`;
  const middle = db.all<SourceDocRow>(sql, params);
  const lo = before ? before.sort_order : 0;
  const hi = after ? after.sort_order : lo + SORT_STEP * (middle.length + 2);
  const span = hi - lo;
  const slots = middle.length + 1;
  if (span <= slots) {
    // Expand: rewrite a wider window including neighbors by shifting after side.
    const all = db.all<SourceDocRow>(
      `SELECT * FROM source_docs
       WHERE tenant_id = ? AND project_id IS NOT NULL AND trashed_at IS NULL
       ORDER BY sort_order ASC, id ASC`,
      [tenantId],
    );
    let i = 1;
    for (const row of all) {
      db.run(`UPDATE source_docs SET sort_order = ? WHERE id = ?`, [i * SORT_STEP, row.id]);
      i += 1;
    }
    return;
  }
  let i = 1;
  for (const row of middle) {
    const ord = lo + Math.floor((span * i) / (middle.length + 1));
    db.run(`UPDATE source_docs SET sort_order = ? WHERE id = ?`, [ord, row.id]);
    i += 1;
  }
}

export async function setLibraryContentStage(
  svc: ApplicationService,
  input: { contentId: string; stage: LibraryStageAction; tenantId?: string },
): Promise<LibraryContent> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const doc = svc.db.get<SourceDocRow>(
    `SELECT * FROM source_docs WHERE id = ? AND tenant_id = ? AND project_id IS NOT NULL AND trashed_at IS NULL`,
    [input.contentId, tenantId],
  );
  if (!doc) throw new Error("content not found");
  const libraryStage = stageFromAction(input.stage);
  const status = contentStatusForStage(libraryStage);
  const ts = now();
  svc.db.run(
    `UPDATE source_docs SET library_stage = ?, status = ?, updated_at = ? WHERE id = ?`,
    [libraryStage, status, ts, doc.id],
  );
  const latest = svc.db.get<NoteVersionRow>(
    `SELECT * FROM note_versions WHERE source_doc_id = ? ORDER BY created_at DESC LIMIT 1`,
    [doc.id],
  );
  return toLibraryContent(
    { ...doc, library_stage: libraryStage, status, updated_at: ts },
    latest?.body_markdown ?? `# ${doc.title}\n`,
  );
}

export async function deleteLibraryContent(
  svc: ApplicationService,
  input: { contentId: string; tenantId?: string },
): Promise<void> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const doc = svc.db.get<SourceDocRow>(
    `SELECT * FROM source_docs WHERE id = ? AND tenant_id = ? AND project_id IS NOT NULL`,
    [input.contentId, tenantId],
  );
  if (!doc) throw new Error("content not found");
  const ts = now();
  svc.db.run(`UPDATE source_docs SET trashed_at = ?, updated_at = ? WHERE id = ?`, [
    ts,
    ts,
    doc.id,
  ]);
}

export type ImportDirectoryResult = ImportLibraryResult & { scanned: number };

async function collectMarkdownFiles(
  dir: string,
): Promise<Array<{ abs: string; rel: string }>> {
  const out: Array<{ abs: string; rel: string }> = [];
  async function walk(current: string, prefix: string): Promise<void> {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.name === ".git" || ent.name === "node_modules") continue;
      const abs = path.join(current, ent.name);
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        await walk(abs, rel);
      } else if (ent.isFile() && /\.md$/i.test(ent.name)) {
        out.push({ abs, rel });
      }
    }
  }
  await walk(dir, "");
  return out;
}

/**
 * One-shot directory import from a local absolute path (server/CLI side).
 * Caller must enforce ingest-root allowlist before invoking.
 */
export async function importLibraryFromDirectory(
  svc: ApplicationService,
  input: { projectId: string; dirPath: string; tenantId?: string },
): Promise<ImportDirectoryResult> {
  const absDir = path.resolve(input.dirPath);
  const st = await fs.stat(absDir).catch(() => null);
  if (!st?.isDirectory()) throw new Error("directory not found");

  const found = await collectMarkdownFiles(absDir);
  const aggregated: ImportDirectoryResult = {
    scanned: found.length,
    created: 0,
    skipped: 0,
    items: [],
    errors: [],
  };

  for (let i = 0; i < found.length; i += MAX_IMPORT_FILES_PER_REQUEST) {
    const slice = found.slice(i, i + MAX_IMPORT_FILES_PER_REQUEST);
    const files: ImportFileInput[] = [];
    for (const entry of slice) {
      try {
        const bodyMarkdown = await fs.readFile(entry.abs, "utf8");
        const rel = normalizeRelativePath(entry.rel);
        const title = path.basename(rel, path.extname(rel)) || "未命名内容";
        files.push({ title, bodyMarkdown, path: rel });
      } catch (err) {
        aggregated.errors.push({
          path: entry.rel,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (!files.length) continue;
    const batch = await importLibraryContents(svc, {
      projectId: input.projectId,
      files,
      tenantId: input.tenantId,
    });
    aggregated.created += batch.created;
    aggregated.skipped += batch.skipped;
    aggregated.items.push(...batch.items);
    aggregated.errors.push(...batch.errors);
  }

  return aggregated;
}

export async function getLibrarySnapshot(
  db: AppDb,
  tenantId = DEFAULT_TENANT_ID,
): Promise<{ projects: LibraryProject[]; contents: LibraryContent[] }> {
  const projects = await listProjects(db, tenantId);
  const contents = await listLibraryContents(db, { tenantId });
  return { projects, contents };
}
