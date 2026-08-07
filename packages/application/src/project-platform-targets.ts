import { randomUUID } from "node:crypto";
import { DEFAULT_TENANT_ID } from "@linggo/core";
import type { AppDb, ProjectPlatformTargetRow, ProjectRow } from "@linggo/db";
import type { ApplicationService } from "./application-service.js";
import { now } from "./util.js";

export type ProjectPlatformTarget = {
  id: string;
  projectId: string;
  platform: string;
  containerKind: string;
  remoteId: string;
  remoteName: string | null;
  updatedAt: string;
};

function rowToTarget(row: ProjectPlatformTargetRow): ProjectPlatformTarget {
  return {
    id: row.id,
    projectId: row.project_id,
    platform: row.platform,
    containerKind: row.container_kind,
    remoteId: row.remote_id,
    remoteName: row.remote_name,
    updatedAt: row.updated_at,
  };
}

export function listProjectPlatformTargets(
  db: AppDb,
  input: { projectId: string; tenantId?: string },
): ProjectPlatformTarget[] {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const rows = db.all<ProjectPlatformTargetRow>(
    `SELECT * FROM project_platform_targets
     WHERE project_id = ? AND tenant_id = ?
     ORDER BY platform ASC, container_kind ASC`,
    [input.projectId, tenantId],
  );
  return rows.map(rowToTarget);
}

export function getProjectPlatformTarget(
  db: AppDb,
  input: {
    projectId: string;
    platform: string;
    containerKind: string;
    tenantId?: string;
  },
): ProjectPlatformTarget | undefined {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const row = db.get<ProjectPlatformTargetRow>(
    `SELECT * FROM project_platform_targets
     WHERE project_id = ? AND platform = ? AND container_kind = ? AND tenant_id = ?
     LIMIT 1`,
    [input.projectId, input.platform, input.containerKind, tenantId],
  );
  return row ? rowToTarget(row) : undefined;
}

/**
 * Upsert mapping. Empty remoteId deletes the row (unbind).
 */
export async function upsertProjectPlatformTarget(
  svc: ApplicationService,
  input: {
    projectId: string;
    platform: string;
    containerKind: string;
    remoteId: string;
    remoteName?: string | null;
    tenantId?: string;
  },
): Promise<ProjectPlatformTarget | null> {
  await svc.ensureDefaultTenant();
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const project = svc.db.get<ProjectRow>(
    `SELECT * FROM projects WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`,
    [input.projectId, tenantId],
  );
  if (!project) throw new Error("project not found");

  const platform = input.platform.trim();
  const containerKind = input.containerKind.trim();
  if (!platform || !containerKind) throw new Error("platform and containerKind required");

  const remoteId = String(input.remoteId ?? "").trim();
  const existing = getProjectPlatformTarget(svc.db, {
    projectId: input.projectId,
    platform,
    containerKind,
    tenantId,
  });

  if (!remoteId) {
    if (existing) {
      svc.db.run(`DELETE FROM project_platform_targets WHERE id = ?`, [existing.id]);
    }
    return null;
  }

  const ts = now();
  const remoteName =
    input.remoteName === undefined
      ? (existing?.remoteName ?? null)
      : input.remoteName === null || input.remoteName === ""
        ? null
        : String(input.remoteName);

  if (existing) {
    svc.db.run(
      `UPDATE project_platform_targets
       SET remote_id = ?, remote_name = ?, updated_at = ?
       WHERE id = ?`,
      [remoteId, remoteName, ts, existing.id],
    );
    return {
      ...existing,
      remoteId,
      remoteName,
      updatedAt: ts,
    };
  }

  const id = randomUUID();
  svc.db.run(
    `INSERT INTO project_platform_targets
      (id, tenant_id, project_id, platform, container_kind, remote_id, remote_name, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, tenantId, input.projectId, platform, containerKind, remoteId, remoteName, ts],
  );
  return {
    id,
    projectId: input.projectId,
    platform,
    containerKind,
    remoteId,
    remoteName,
    updatedAt: ts,
  };
}

export function deleteProjectPlatformTarget(
  svc: ApplicationService,
  input: {
    projectId: string;
    platform: string;
    containerKind: string;
    tenantId?: string;
  },
): void {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  svc.db.run(
    `DELETE FROM project_platform_targets
     WHERE project_id = ? AND platform = ? AND container_kind = ? AND tenant_id = ?`,
    [input.projectId, input.platform, input.containerKind, tenantId],
  );
}

/** Resolve project_id for a publish job via note_version → source_doc. */
export function projectIdForPublishJob(
  db: AppDb,
  noteVersionId: string,
): string | null {
  const row = db.get<{ project_id: string | null }>(
    `SELECT sd.project_id AS project_id
     FROM note_versions nv
     JOIN source_docs sd ON sd.id = nv.source_doc_id
     WHERE nv.id = ?
     LIMIT 1`,
    [noteVersionId],
  );
  return row?.project_id ?? null;
}
