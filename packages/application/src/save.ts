import { createHash, randomUUID } from "node:crypto";
import { DEFAULT_TENANT_ID, type ContentStatus } from "@linggo/core";
import type { NoteVersionRow, SourceDocRow } from "@linggo/db";
import type { ApplicationService } from "./application-service.js";
import { now } from "./util.js";

function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Save editor content as a new note version (or reuse latest if unchanged).
 * Brings the document back to in_review when needed.
 */
export async function saveNoteVersion(
  svc: ApplicationService,
  input: {
    sourceDocId: string;
    title: string;
    bodyMarkdown: string;
    tenantId?: string;
  },
): Promise<{ noteVersionId: string; reused: boolean }> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const doc = svc.db.get<SourceDocRow>("SELECT * FROM source_docs WHERE id = ? LIMIT 1", [
    input.sourceDocId,
  ]);
  if (!doc) throw new Error(`sourceDoc not found: ${input.sourceDocId}`);
  if (doc.tenant_id !== tenantId) throw new Error("tenant mismatch");

  const hash = sha256Text(input.bodyMarkdown);
  const latest = svc.db.get<NoteVersionRow>(
    `SELECT * FROM note_versions WHERE source_doc_id = ? ORDER BY created_at DESC LIMIT 1`,
    [input.sourceDocId],
  );
  if (latest && latest.content_hash === hash && latest.title === input.title) {
    // Content unchanged — still move toward a reviewable status when needed.
    const status = doc.status as ContentStatus;
    if (status === "approved" || status === "in_review") {
      return { noteVersionId: latest.id, reused: true };
    }
    svc.db.transaction(() => {
      if (status === "ingested") {
        svc.transitionContentSync(input.sourceDocId, "organizing");
        svc.transitionContentSync(input.sourceDocId, "organized");
        svc.transitionContentSync(input.sourceDocId, "in_review");
      } else if (status === "organizing") {
        svc.transitionContentSync(input.sourceDocId, "organized");
        svc.transitionContentSync(input.sourceDocId, "in_review");
      } else if (status === "organized" || status === "rejected") {
        svc.transitionContentSync(input.sourceDocId, "in_review");
      }
    });
    return { noteVersionId: latest.id, reused: true };
  }

  const ts = now();
  const noteVersionId = randomUUID();
  svc.db.transaction(() => {
    svc.db.run("UPDATE source_docs SET title = ?, updated_at = ? WHERE id = ?", [
      input.title,
      ts,
      input.sourceDocId,
    ]);
    svc.db.run(
      `INSERT INTO note_versions
      (id, tenant_id, source_doc_id, content_hash, title, body_markdown, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [noteVersionId, tenantId, input.sourceDocId, hash, input.title, input.bodyMarkdown, ts],
    );
    const status = doc.status as ContentStatus;
    if (status === "approved") {
      svc.transitionContentSync(input.sourceDocId, "in_review");
    } else if (status === "rejected") {
      svc.transitionContentSync(input.sourceDocId, "in_review");
    } else if (status !== "in_review") {
      // organizing etc. — force toward review for editor send
      if (status === "ingested") {
        svc.transitionContentSync(input.sourceDocId, "organizing");
        svc.transitionContentSync(input.sourceDocId, "organized");
        svc.transitionContentSync(input.sourceDocId, "in_review");
      } else if (status === "organizing") {
        svc.transitionContentSync(input.sourceDocId, "organized");
        svc.transitionContentSync(input.sourceDocId, "in_review");
      } else if (status === "organized") {
        svc.transitionContentSync(input.sourceDocId, "in_review");
      }
    }
  });

  return { noteVersionId, reused: false };
}
