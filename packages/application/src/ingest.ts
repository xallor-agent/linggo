import { randomUUID } from "node:crypto";
import path from "node:path";
import { DEFAULT_TENANT_ID, type ContentStatus, type SourceChange } from "@linggo/core";
import type { AppDb, AssetRow, NoteVersionRow, PublishJobRow, SourceDocRow } from "@linggo/db";
import { collectNoteAssets } from "@linggo/formatter/assets";
import type { ApplicationService } from "./application-service.js";
import { now, sha256Text } from "./util.js";

export async function ingestChange(
  svc: ApplicationService,
  change: SourceChange,
  tenantId = DEFAULT_TENANT_ID,
): Promise<{ sourceDocId: string; noteVersionId: string }> {
  await svc.ensureDefaultTenant();
  const hash = sha256Text(change.bodyMarkdown);
  const ts = now();
  const db = svc.db;

  const result = db.transaction(() => {
    const existing = db.get<SourceDocRow>(
      "SELECT * FROM source_docs WHERE tenant_id = ? AND provider = ? AND remote_id = ? LIMIT 1",
      [tenantId, change.provider, change.remoteId],
    );

    if (existing) {
      const latest = db.get<NoteVersionRow>(
        `SELECT * FROM note_versions
         WHERE source_doc_id = ?
         ORDER BY created_at DESC LIMIT 1`,
        [existing.id],
      );
      if (latest?.content_hash === hash) {
        return {
          sourceDocId: existing.id,
          noteVersionId: latest.id,
          emit: false as const,
        };
      }

      db.run("UPDATE source_docs SET title = ?, updated_at = ? WHERE id = ?", [
        change.title,
        ts,
        existing.id,
      ]);

      const noteVersionId = randomUUID();
      db.run(
        `INSERT INTO note_versions
        (id, tenant_id, source_doc_id, content_hash, title, body_markdown, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [noteVersionId, tenantId, existing.id, hash, change.title, change.bodyMarkdown, ts],
      );

      advanceContentForNewVersion(svc, existing.id, existing.status as ContentStatus);
      supersedeOpenJobsForDoc(db, existing.id, noteVersionId);

      return {
        sourceDocId: existing.id,
        noteVersionId,
        emit: true as const,
        title: change.title,
        tenantId,
      };
    }

    const sourceDocId = randomUUID();
    db.run(
      `INSERT INTO source_docs
      (id, tenant_id, provider, remote_id, title, status, cursor, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sourceDocId, tenantId, change.provider, change.remoteId, change.title, "ingested", null, ts, ts],
    );

    const noteVersionId = randomUUID();
    db.run(
      `INSERT INTO note_versions
      (id, tenant_id, source_doc_id, content_hash, title, body_markdown, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [noteVersionId, tenantId, sourceDocId, hash, change.title, change.bodyMarkdown, ts],
    );

    svc.transitionContentSync(sourceDocId, "organizing");
    svc.transitionContentSync(sourceDocId, "organized");
    svc.transitionContentSync(sourceDocId, "in_review");

    return {
      sourceDocId,
      noteVersionId,
      emit: true as const,
      title: change.title,
      tenantId,
    };
  });

  if (result.emit) {
    await materializeAssetsForVersion(svc, {
      tenantId,
      noteVersionId: result.noteVersionId,
      bodyMarkdown: change.bodyMarkdown,
      sourceFilePath: change.path,
    });
    await svc.domainEvents.emit({
      type: "NoteIngested",
      at: now(),
      payload: {
        sourceDocId: result.sourceDocId,
        noteVersionId: result.noteVersionId,
        title: result.title,
        tenantId: result.tenantId,
      },
    });
  }

  return { sourceDocId: result.sourceDocId, noteVersionId: result.noteVersionId };
}

export async function materializeAssetsForVersion(
  svc: ApplicationService,
  input: {
    tenantId: string;
    noteVersionId: string;
    bodyMarkdown: string;
    sourceFilePath?: string;
  },
): Promise<{ assets: AssetRow[]; warnings: string[] }> {
  const root =
    process.env.LINGGO_ASSETS_DIR ??
    path.join(
      path.dirname(path.resolve(process.env.LINGGO_DB_PATH ?? path.resolve("data", "linggo.db"))),
      "assets",
    );
  const destDir = path.join(root, input.tenantId, input.noteVersionId);
  const fetchRemote = process.env.LINGGO_FETCH_REMOTE_ASSETS === "1";

  const collected = await collectNoteAssets({
    bodyMarkdown: input.bodyMarkdown,
    sourceFilePath: input.sourceFilePath,
    destDir,
    fetchRemote,
  });

  const rows: AssetRow[] = [];
  const ts = now();
  const db = svc.db;
  for (const a of collected.assets) {
    const existing = db.get<AssetRow>(
      `SELECT * FROM assets
       WHERE note_version_id = ? AND sha256 = ? AND role = ? LIMIT 1`,
      [input.noteVersionId, a.sha256, a.role],
    );
    if (existing) {
      rows.push(existing);
      continue;
    }
    const id = randomUUID();
    db.run(
      `INSERT INTO assets
      (id, tenant_id, note_version_id, local_path, content_type, sha256, source_ref, role, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.tenantId,
        input.noteVersionId,
        a.localPath,
        a.contentType ?? null,
        a.sha256,
        a.sourceRef,
        a.role,
        ts,
      ],
    );
    rows.push({
      id,
      tenant_id: input.tenantId,
      note_version_id: input.noteVersionId,
      local_path: a.localPath,
      content_type: a.contentType ?? null,
      sha256: a.sha256,
      source_ref: a.sourceRef,
      role: a.role,
      created_at: ts,
    });
  }

  if (collected.cover) {
    const coverSha = collected.cover.sha256;
    const hasCover = rows.some((r) => r.role === "cover");
    if (!hasCover) {
      const inline = rows.find((r) => r.sha256 === coverSha && r.role === "inline");
      if (inline) {
        const id = randomUUID();
        db.run(
          `INSERT INTO assets
          (id, tenant_id, note_version_id, local_path, content_type, sha256, source_ref, role, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            input.tenantId,
            input.noteVersionId,
            inline.local_path,
            inline.content_type,
            inline.sha256,
            inline.source_ref,
            "cover",
            ts,
          ],
        );
        rows.push({
          ...inline,
          id,
          role: "cover",
          created_at: ts,
        });
      }
    }
  }

  if (collected.warnings.length) {
    console.warn("[assets]", collected.warnings.join("; "));
  }
  return { assets: rows, warnings: collected.warnings };
}

export function listAssetsForVersion(db: AppDb, noteVersionId: string): AssetRow[] {
  return db.all<AssetRow>(
    "SELECT * FROM assets WHERE note_version_id = ? ORDER BY created_at ASC",
    [noteVersionId],
  );
}

function supersedeOpenJobsForDoc(
  db: AppDb,
  sourceDocId: string,
  keepNoteVersionId: string,
): void {
  const open = db.all<PublishJobRow>(
    `SELECT pj.* FROM publish_jobs pj
     INNER JOIN note_versions nv ON nv.id = pj.note_version_id
     WHERE nv.source_doc_id = ?
       AND pj.note_version_id != ?
       AND pj.status NOT IN ('drafted', 'published')`,
    [sourceDocId, keepNoteVersionId],
  );
  const ts = now();
  for (const job of open) {
    db.run("UPDATE publish_jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?", [
      "failed",
      "superseded by newer note version",
      ts,
      job.id,
    ]);
    db.run(
      `UPDATE outbox
       SET processed_at = ?, lease_owner = NULL, lease_expires_at = NULL
       WHERE processed_at IS NULL
         AND json_extract(payload_json, '$.jobId') = ?`,
      [ts, job.id],
    );
  }
}

function advanceContentForNewVersion(
  svc: ApplicationService,
  sourceDocId: string,
  from: ContentStatus,
): void {
  switch (from) {
    case "ingested":
      svc.transitionContentSync(sourceDocId, "organizing");
      svc.transitionContentSync(sourceDocId, "organized");
      svc.transitionContentSync(sourceDocId, "in_review");
      break;
    case "organizing":
      svc.transitionContentSync(sourceDocId, "organized");
      svc.transitionContentSync(sourceDocId, "in_review");
      break;
    case "organized":
      svc.transitionContentSync(sourceDocId, "in_review");
      break;
    case "in_review":
      break;
    case "approved":
      svc.transitionContentSync(sourceDocId, "in_review");
      break;
    case "rejected":
      svc.transitionContentSync(sourceDocId, "in_review");
      break;
    default:
      throw new Error(`unexpected content status: ${from}`);
  }
}
