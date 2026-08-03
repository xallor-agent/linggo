import { randomUUID } from "node:crypto";
import {
  DEFAULT_TENANT_ID,
  makeIdempotencyKey,
  type PlatformId,
} from "@linggo/core";
import type { NoteVersionRow, PublishJobRow, SourceDocRow } from "@linggo/db";
import { PLATFORM_IDS } from "@linggo/publisher";
import type { ApplicationService } from "./application-service.js";
import { asPublishStatus, now } from "./util.js";

export async function review(
  svc: ApplicationService,
  input: {
    sourceDocId: string;
    noteVersionId: string;
    decision: "approve" | "reject";
    comment?: string;
    actor?: string;
    platforms?: PlatformId[];
    tenantId?: string;
  },
): Promise<{ jobIds: string[]; enqueued: number }> {
  const tenantId = input.tenantId ?? DEFAULT_TENANT_ID;
  const ts = now();
  const db = svc.db;

  const version = db.get<NoteVersionRow>("SELECT * FROM note_versions WHERE id = ? LIMIT 1", [
    input.noteVersionId,
  ]);
  if (!version || version.source_doc_id !== input.sourceDocId) {
    throw new Error(
      `noteVersion ${input.noteVersionId} does not belong to sourceDoc ${input.sourceDocId}`,
    );
  }
  if (version.tenant_id !== tenantId) {
    throw new Error(`noteVersion tenant mismatch`);
  }

  const latest = db.get<NoteVersionRow>(
    `SELECT * FROM note_versions
     WHERE source_doc_id = ?
     ORDER BY created_at DESC LIMIT 1`,
    [input.sourceDocId],
  );
  if (!latest || latest.id !== input.noteVersionId) {
    throw new Error(`noteVersion must be the latest version for this document`);
  }

  const doc = db.get<SourceDocRow>("SELECT * FROM source_docs WHERE id = ? LIMIT 1", [
    input.sourceDocId,
  ]);
  if (!doc) throw new Error(`sourceDoc not found: ${input.sourceDocId}`);

  const isRetryOnly = doc.status === "approved" && input.decision === "approve";
  if (!isRetryOnly && doc.status !== "in_review") {
    throw new Error(`sourceDoc must be in_review to review (got ${doc.status})`);
  }
  if (input.decision === "reject" && doc.status !== "in_review") {
    throw new Error(`sourceDoc must be in_review to reject (got ${doc.status})`);
  }

  const platforms = input.platforms?.length ? input.platforms : (["stub"] as PlatformId[]);
  for (const platform of platforms) {
    if (!PLATFORM_IDS.includes(platform)) {
      throw new Error(`unsupported platform: ${platform}`);
    }
  }

  const outcome = db.transaction(() => {
    db.run(
      `INSERT INTO review_decisions
      (id, tenant_id, source_doc_id, note_version_id, decision, comment, actor, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        randomUUID(),
        tenantId,
        input.sourceDocId,
        input.noteVersionId,
        input.decision,
        input.comment ?? null,
        input.actor ?? "web",
        ts,
      ],
    );

    if (input.decision === "reject") {
      svc.transitionContentSync(input.sourceDocId, "rejected");
      return {
        kind: "reject" as const,
        jobIds: [] as string[],
        enqueued: 0,
        enqueuePayloads: [] as Array<{ jobId: string; platform: PlatformId }>,
      };
    }

    if (!isRetryOnly) {
      svc.transitionContentSync(input.sourceDocId, "approved");
    }

    const jobIds: string[] = [];
    const enqueuePayloads: Array<{ jobId: string; platform: PlatformId }> = [];

    for (const platform of platforms) {
      const idempotencyKey = makeIdempotencyKey({
        tenantId,
        noteVersionId: input.noteVersionId,
        platform,
      });
      const existing = db.get<PublishJobRow>(
        "SELECT * FROM publish_jobs WHERE idempotency_key = ? LIMIT 1",
        [idempotencyKey],
      );
      if (existing) {
        const st = asPublishStatus(existing.status);
        // Re-send: even drafted/published must go back to pending + outbox,
        // otherwise UI toasts "已入队" while extension never claims again.
        if (
          st === "failed" ||
          st === "simulated" ||
          st === "pending" ||
          st === "drafted" ||
          st === "published"
        ) {
          if (st === "failed" || st === "simulated" || st === "drafted" || st === "published") {
            svc.transitionPublishSync(existing.id, "pending");
            db.run(
              "UPDATE publish_jobs SET error = NULL, attempts = 0, updated_at = ? WHERE id = ?",
              [ts, existing.id],
            );
          }
          svc.enqueuePublishJobSync(tenantId, existing.id);
          enqueuePayloads.push({ jobId: existing.id, platform });
        }
        jobIds.push(existing.id);
        continue;
      }
      // New platform for an already-approved doc: still create the job.
      const jobId = randomUUID();
      db.run(
        `INSERT INTO publish_jobs
        (id, tenant_id, note_version_id, platform, status, idempotency_key, error, attempts, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [jobId, tenantId, input.noteVersionId, platform, "pending", idempotencyKey, null, 0, ts, ts],
      );
      svc.enqueuePublishJobSync(tenantId, jobId);
      enqueuePayloads.push({ jobId, platform });
      jobIds.push(jobId);
    }

    return {
      kind: "approve" as const,
      jobIds,
      enqueued: enqueuePayloads.length,
      enqueuePayloads,
      skipApprovedEvent: isRetryOnly,
    };
  });

  if (outcome.kind === "reject") {
    await svc.domainEvents.emit({
      type: "NoteRejected",
      at: now(),
      payload: {
        sourceDocId: input.sourceDocId,
        noteVersionId: input.noteVersionId,
      },
    });
    return { jobIds: [], enqueued: 0 };
  }

  if (!outcome.skipApprovedEvent) {
    await svc.domainEvents.emit({
      type: "NoteApproved",
      at: now(),
      payload: {
        sourceDocId: input.sourceDocId,
        noteVersionId: input.noteVersionId,
      },
    });
  }

  for (const { jobId, platform } of outcome.enqueuePayloads) {
    await svc.domainEvents.emit({
      type: "PublishRequested",
      at: now(),
      payload: { jobId, platform, noteVersionId: input.noteVersionId },
    });
  }

  return { jobIds: outcome.jobIds, enqueued: outcome.enqueued };
}
