import { DEFAULT_TENANT_ID, type PlatformId, type SupportTier } from "@linggo/core";
import type {
  AppDb,
  NoteVersionRow,
  PlatformPostRow,
  PublishJobRow,
  SourceDocRow,
} from "@linggo/db";
import { getFormatter } from "@linggo/formatter";
import { getPublisher } from "@linggo/publisher";
import { listAssetsForVersion } from "./ingest.js";

export function listInReview(db: AppDb, tenantId = DEFAULT_TENANT_ID): SourceDocRow[] {
  return db.all<SourceDocRow>(
    "SELECT * FROM source_docs WHERE tenant_id = ? AND status = ? ORDER BY updated_at DESC",
    [tenantId, "in_review"],
  );
}

export function listSourceDocs(db: AppDb, tenantId = DEFAULT_TENANT_ID): SourceDocRow[] {
  return db.all<SourceDocRow>(
    "SELECT * FROM source_docs WHERE tenant_id = ? ORDER BY updated_at DESC LIMIT 100",
    [tenantId],
  );
}

export function getSourceDoc(db: AppDb, id: string) {
  const doc = db.get<SourceDocRow>("SELECT * FROM source_docs WHERE id = ? LIMIT 1", [id]);
  if (!doc) return null;
  const versions = db.all<NoteVersionRow>(
    "SELECT * FROM note_versions WHERE source_doc_id = ? ORDER BY created_at ASC",
    [id],
  );
  const latest = versions[versions.length - 1];
  const assets = latest ? listAssetsForVersion(db, latest.id) : [];
  return { doc, versions, assets };
}

export function listJobs(db: AppDb, tenantId = DEFAULT_TENANT_ID): PublishJobRow[] {
  return db.all<PublishJobRow>(
    "SELECT * FROM publish_jobs WHERE tenant_id = ? ORDER BY created_at DESC",
    [tenantId],
  );
}

export function listPosts(db: AppDb, tenantId = DEFAULT_TENANT_ID): PlatformPostRow[] {
  return db.all<PlatformPostRow>(
    "SELECT * FROM platform_posts WHERE tenant_id = ? ORDER BY created_at DESC",
    [tenantId],
  );
}

export function previewFormat(input: {
  platform: PlatformId;
  title: string;
  bodyMarkdown: string;
}): {
  platform: PlatformId;
  title: string;
  body: string;
  contentType: string;
  meta?: Record<string, string>;
} {
  const payload = getFormatter(input.platform).format({
    title: input.title,
    bodyMarkdown: input.bodyMarkdown,
  });
  return {
    platform: input.platform,
    title: payload.title,
    body: payload.body,
    contentType: payload.contentType,
    meta: payload.meta,
  };
}

export function getJobDetail(db: AppDb, jobId: string) {
  const job = db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [jobId]);
  if (!job) return null;
  const post = db.get<PlatformPostRow>(
    "SELECT * FROM platform_posts WHERE publish_job_id = ? LIMIT 1",
    [jobId],
  );
  const outbox = db.all<{
    id: string;
    type: string;
    available_at: string;
    processed_at: string | null;
    lease_owner: string | null;
    created_at: string;
    payload_json: string;
  }>(
    `SELECT id, type, available_at, processed_at, lease_owner, created_at, payload_json
     FROM outbox
     WHERE payload_json LIKE ?
     ORDER BY created_at DESC
     LIMIT 20`,
    [`%${jobId}%`],
  );
  let tier: SupportTier = "unsupported";
  try {
    tier = getPublisher(job.platform as PlatformId).tier;
  } catch {
    /* unknown platform */
  }
  return { job, post: post ?? null, outbox, tier };
}

export function listJobsDetailed(db: AppDb, tenantId = DEFAULT_TENANT_ID) {
  return listJobs(db, tenantId).map((job) => {
    let tier: SupportTier = "unsupported";
    try {
      tier = getPublisher(job.platform as PlatformId).tier;
    } catch {
      /* ignore */
    }
    const post = db.get<PlatformPostRow>(
      "SELECT * FROM platform_posts WHERE publish_job_id = ? LIMIT 1",
      [job.id],
    );
    const version = db.get<NoteVersionRow>(
      "SELECT * FROM note_versions WHERE id = ? LIMIT 1",
      [job.note_version_id],
    );
    return {
      ...job,
      tier,
      draftUrl: post?.draft_url ?? null,
      externalId: post?.external_id ?? null,
      sourceDocId: version?.source_doc_id ?? null,
      title: version?.title ?? "(无标题)",
    };
  });
}

export function listOutbox(db: AppDb, limit = 50) {
  return db.all<{
    id: string;
    tenant_id: string;
    type: string;
    payload_json: string;
    available_at: string;
    processed_at: string | null;
    lease_owner: string | null;
    created_at: string;
  }>(`SELECT * FROM outbox ORDER BY created_at DESC LIMIT ?`, [limit]);
}
