import { randomUUID } from "node:crypto";
import type { PlatformId } from "@linggo/core";
import type { NoteVersionRow, PlatformPostRow, PublishJobRow } from "@linggo/db";
import {
  formatCnblogsPublishAsync,
  formatCsdnPublishAsync,
  formatJianshuPublishAsync,
  formatJuejinPublishAsync,
  formatToutiaoPublishAsync,
  formatZhihuAsync,
  getFormatter,
} from "@linggo/formatter";
import { rewriteMarkdownImages, assetRowsToDataUriMapping } from "@linggo/formatter/assets";
import { getPublisher } from "@linggo/publisher";
import type { ApplicationService } from "./application-service.js";
import { listAssetsForVersion } from "./ingest.js";
import {
  degradedPublishToDraftMessage,
  resolveClaimDeliveryMode,
} from "./best-effort-capabilities.js";
import {
  getProjectPlatformTarget,
  projectIdForPublishJob,
} from "./project-platform-targets.js";
import { getAppSettings, type BestEffortDelivery } from "./settings.js";
import { asPublishStatus, now } from "./util.js";

const PLATFORM_LABEL: Partial<Record<PlatformId, string>> = {
  zhihu: "知乎",
  csdn: "CSDN",
  juejin: "掘金",
  jianshu: "简书",
  cnblogs: "博客园",
  toutiao: "头条号",
};

export type ExtensionClaimTaxonomy = {
  categoryId?: string;
  tagIds?: string[];
  columnIds?: string[];
  extra?: Record<string, unknown>;
};

export type ExtensionClaimedJob = {
  outboxId: string;
  jobId: string;
  platform: PlatformId;
  title: string;
  contentHtml: string;
  /** CSDN saveArticle.markdowncontent / juejin mark_content (Zhihu ignores). */
  contentMarkdown?: string;
  /** draft = 只写编辑区/草稿；publish = 直接上线（claim 已按平台能力裁剪） */
  deliveryMode: BestEffortDelivery;
  /** Product-facing tip when capability-degraded at claim (also echoed on complete note). */
  deliveryNote?: string;
  /**
   * SW deliver dedupe key. Includes outbox id so 重新推送 (new outbox) never hits a
   * stale in-memory guard from a prior successful deliver of the same attempts.
   */
  clientDeliveryKey: string;
  /** Pre-resolved platform landing; adapters must not resolve projects. */
  taxonomy?: ExtensionClaimTaxonomy;
};

/** In-process heartbeat — single local API process. */
let lastExtensionHeartbeatAt = 0;
let lastExtensionMeta: { version?: string; platforms?: string[] } = {};

export function recordExtensionHeartbeat(meta?: { version?: string; platforms?: string[] }): void {
  lastExtensionHeartbeatAt = Date.now();
  if (meta) lastExtensionMeta = meta;
}

export function getExtensionStatus(staleMs = 20_000): {
  connected: boolean;
  lastSeenAt: string | null;
  staleMs: number;
  meta: { version?: string; platforms?: string[] };
} {
  const connected =
    lastExtensionHeartbeatAt > 0 && Date.now() - lastExtensionHeartbeatAt < staleMs;
  return {
    connected,
    lastSeenAt: lastExtensionHeartbeatAt
      ? new Date(lastExtensionHeartbeatAt).toISOString()
      : null,
    staleMs,
    meta: lastExtensionMeta,
  };
}

/**
 * Claim BestEffort outbox jobs for the browser extension.
 * Node Worker must never process these platforms.
 */
/** Move legacy BestEffort outbox rows onto the extension lane and unblock deferred available_at. */
function prepareExtensionOutbox(svc: ApplicationService): void {
  const rows = svc.db.all<{ id: string; payload_json: string; type: string }>(
    `SELECT id, payload_json, type FROM outbox WHERE processed_at IS NULL`,
  );
  const ts = now();
  for (const row of rows) {
    let jobId = "";
    try {
      jobId = String((JSON.parse(row.payload_json) as { jobId?: string }).jobId ?? "");
    } catch {
      continue;
    }
    if (!jobId) continue;
    const job = svc.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [
      jobId,
    ]);
    if (!job) continue;
    let tier = "";
    try {
      tier = getPublisher(job.platform as PlatformId).tier;
    } catch {
      continue;
    }
    if (tier !== "best_effort") continue;
    if (row.type !== "publish_job_ext") {
      svc.db.run(
        `UPDATE outbox
         SET type = 'publish_job_ext', lease_owner = NULL, lease_expires_at = NULL, available_at = ?
         WHERE id = ?`,
        [ts, row.id],
      );
    } else {
      // Unstick rows deferred by the old Worker race.
      svc.db.run(
        `UPDATE outbox
         SET lease_owner = NULL, lease_expires_at = NULL, available_at = ?
         WHERE id = ? AND available_at > ?`,
        [ts, row.id, ts],
      );
    }
  }
}

export async function claimExtensionJobs(
  svc: ApplicationService,
  limit = 3,
): Promise<ExtensionClaimedJob[]> {
  recordExtensionHeartbeat();
  prepareExtensionOutbox(svc);
  const reserved = await svc.queue.reserve(limit, `extension:${randomUUID()}`, {
    types: ["publish_job_ext"],
  });
  const claimed: ExtensionClaimedJob[] = [];

  for (const qj of reserved) {
    const jobId = String(qj.payload.jobId ?? "");
    if (!jobId) {
      await svc.queue.fail(qj.id, "missing jobId", { permanent: true });
      continue;
    }

    const job = svc.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [
      jobId,
    ]);
    if (!job) {
      await svc.queue.fail(qj.id, "job row missing", { permanent: true });
      continue;
    }

    let tier: string;
    try {
      tier = getPublisher(job.platform as PlatformId).tier;
    } catch {
      await svc.queue.fail(qj.id, `unsupported platform ${job.platform}`, { permanent: true });
      continue;
    }

    if (tier !== "best_effort") {
      await svc.queue.release(qj.id, { deferMs: 2_000 });
      continue;
    }

    const st = asPublishStatus(job.status);
    if (st === "drafted" || st === "published") {
      await svc.queue.ack(qj.id);
      continue;
    }

    try {
      const prepared = await prepareBestEffortPayload(svc, job);
      if (st === "pending" || st === "failed" || st === "simulated") {
        if (st === "failed" || st === "simulated") {
          svc.transitionPublishSync(jobId, "pending");
        }
        svc.transitionPublishSync(jobId, "rendering");
        svc.db.run(
          "UPDATE publish_jobs SET attempts = attempts + 1, error = NULL, updated_at = ? WHERE id = ?",
          [now(), jobId],
        );
        svc.transitionPublishSync(jobId, "submitting");
      } else if (st === "rendering") {
        svc.transitionPublishSync(jobId, "submitting");
      } else if (st !== "submitting") {
        throw new Error(`cannot claim job in status ${st}`);
      }

      const requested = getAppSettings(svc).bestEffortDelivery;
      const platform = job.platform as PlatformId;
      const resolved = resolveClaimDeliveryMode(platform, requested);
      if (resolved.error) {
        throw new Error(resolved.error);
      }
      const deliveryNote = resolved.degradedFromPublish
        ? degradedPublishToDraftMessage(PLATFORM_LABEL[platform] || platform)
        : undefined;
      const attemptsRow = svc.db.get<{ attempts: number }>(
        "SELECT attempts FROM publish_jobs WHERE id = ? LIMIT 1",
        [jobId],
      );
      const attempts = Number(attemptsRow?.attempts ?? 0);
      const taxonomy = resolveClaimTaxonomy(svc, job);
      claimed.push({
        outboxId: qj.id,
        jobId,
        platform,
        title: prepared.title,
        contentHtml: prepared.contentHtml,
        contentMarkdown: prepared.contentMarkdown,
        deliveryMode: resolved.deliveryMode,
        deliveryNote,
        clientDeliveryKey: `${jobId}:${attempts}:${qj.id}`,
        ...(taxonomy ? { taxonomy } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      try {
        svc.transitionPublishSync(jobId, "failed");
      } catch {
        svc.db.run(
          "UPDATE publish_jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?",
          ["failed", message, now(), jobId],
        );
      }
      svc.db.run("UPDATE publish_jobs SET error = ?, updated_at = ? WHERE id = ?", [
        message,
        now(),
        jobId,
      ]);
      // Permanent: never auto re-queue — failures need diagnosis; retries are manual only.
      await svc.queue.fail(qj.id, message, { permanent: true });
    }
  }

  return claimed;
}

type PreparedClaimPayload = {
  title: string;
  contentHtml: string;
  contentMarkdown?: string;
};

/**
 * Fill claim taxonomy from project_platform_targets (S5b / T1 / T2).
 * Adapter must not resolve. `features.taxonomy` means deliver reads taxonomy;
 * claim fill is per-platform (jianshu notebook; juejin category + column).
 */
function resolveClaimTaxonomy(
  svc: ApplicationService,
  job: PublishJobRow,
): ExtensionClaimTaxonomy | undefined {
  const platform = job.platform as PlatformId;
  if (platform !== "jianshu" && platform !== "juejin") return undefined;

  const projectId = projectIdForPublishJob(svc.db, job.note_version_id);
  if (!projectId) return undefined;

  if (platform === "jianshu") {
    const target = getProjectPlatformTarget(svc.db, {
      projectId,
      platform: "jianshu",
      containerKind: "notebook",
      tenantId: job.tenant_id,
    });
    if (!target?.remoteId) return undefined;
    return {
      columnIds: [target.remoteId],
      extra: { notebookId: target.remoteId },
    };
  }

  const category = getProjectPlatformTarget(svc.db, {
    projectId,
    platform: "juejin",
    containerKind: "category",
    tenantId: job.tenant_id,
  });
  const column = getProjectPlatformTarget(svc.db, {
    projectId,
    platform: "juejin",
    containerKind: "column",
    tenantId: job.tenant_id,
  });
  const categoryId = category?.remoteId?.trim() || undefined;
  const columnId = column?.remoteId?.trim() || undefined;
  if (!categoryId && !columnId) return undefined;

  const taxonomy: ExtensionClaimTaxonomy = {};
  if (categoryId) taxonomy.categoryId = categoryId;
  if (columnId) taxonomy.columnIds = [columnId];
  return taxonomy;
}

type ClaimPrepareFn = (input: {
  title: string;
  bodyMarkdown: string;
}) => Promise<PreparedClaimPayload>;

/** Per-platform claim formatters — add a platform here instead of growing if-chains. */
const CLAIM_PREPARE: Partial<Record<PlatformId, ClaimPrepareFn>> = {
  zhihu: async ({ title, bodyMarkdown }) => {
    const payload = await formatZhihuAsync({ title, bodyMarkdown });
    return { title: payload.title, contentHtml: payload.body };
  },
  csdn: async ({ title, bodyMarkdown }) => {
    const payload = await formatCsdnPublishAsync({ title, bodyMarkdown });
    return {
      title: payload.title,
      contentHtml: payload.html,
      contentMarkdown: payload.markdown,
    };
  },
  juejin: async ({ title, bodyMarkdown }) => {
    const payload = await formatJuejinPublishAsync({ title, bodyMarkdown });
    return {
      title: payload.title,
      contentHtml: "",
      contentMarkdown: payload.markdown,
    };
  },
  jianshu: async ({ title, bodyMarkdown }) => {
    const payload = await formatJianshuPublishAsync({ title, bodyMarkdown });
    return { title: payload.title, contentHtml: payload.html };
  },
  toutiao: async ({ title, bodyMarkdown }) => {
    const payload = await formatToutiaoPublishAsync({ title, bodyMarkdown });
    return { title: payload.title, contentHtml: payload.html };
  },
  cnblogs: async ({ title, bodyMarkdown }) => {
    const payload = await formatCnblogsPublishAsync({ title, bodyMarkdown });
    return {
      title: payload.title,
      contentHtml: "",
      contentMarkdown: payload.markdown,
    };
  },
};

async function prepareBestEffortPayload(
  svc: ApplicationService,
  job: PublishJobRow,
): Promise<PreparedClaimPayload> {
  const version = svc.db.get<NoteVersionRow>("SELECT * FROM note_versions WHERE id = ? LIMIT 1", [
    job.note_version_id,
  ]);
  if (!version) throw new Error(`note version not found: ${job.note_version_id}`);

  const platform = job.platform as PlatformId;
  const assetRows = listAssetsForVersion(svc.db, version.id);
  // Prefer data URIs (not bare local_path) so the extension can upload to platform CDN.
  const mapping = await assetRowsToDataUriMapping(assetRows);
  const bodyMarkdown = Object.keys(mapping).length
    ? rewriteMarkdownImages(version.body_markdown, mapping)
    : version.body_markdown;

  const prepare = CLAIM_PREPARE[platform];
  if (prepare) {
    return prepare({ title: version.title, bodyMarkdown });
  }

  const payload = getFormatter(platform).format({ title: version.title, bodyMarkdown });
  const contentHtml =
    payload.contentType === "html"
      ? payload.body
      : `<p>${payload.body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br/>")}</p>`;

  return { title: payload.title, contentHtml };
}

/** Soft tip stored in publish_jobs.error for success rows (UI shows muted, not danger). */
export const COMPLETE_TIP_PREFIX = "提示：";

/**
 * Join claim/SW delivery notes + deliver warnings into one tip (segment-deduped).
 * SW must not also expand warnings into `note` — single channel per Plan H1.
 */
export function buildCompleteSoftTip(
  note?: string | null,
  warnings?: string[] | null,
): string | null {
  const seen = new Set<string>();
  const tipParts: string[] = [];
  const push = (raw: string | undefined | null) => {
    const s = String(raw || "").trim();
    if (!s || seen.has(s)) return;
    seen.add(s);
    tipParts.push(s);
  };
  if (note?.trim()) {
    for (const part of note.split("；")) push(part);
  }
  for (const w of warnings || []) push(w);
  return tipParts.length ? `${COMPLETE_TIP_PREFIX}${tipParts.join("；")}` : null;
}

export async function completeExtensionJob(
  svc: ApplicationService,
  input: {
    jobId: string;
    outboxId: string;
    ok: boolean;
    externalId?: string;
    draftUrl?: string;
    /** true = went live on platform; false/omit = draft box only */
    published?: boolean;
    error?: string;
    /** Non-fatal product tip (degrade / media soft-fail). */
    note?: string;
    warnings?: string[];
  },
): Promise<void> {
  recordExtensionHeartbeat();
  const job = svc.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [
    input.jobId,
  ]);
  if (!job) throw new Error(`job not found: ${input.jobId}`);

  if (!input.ok) {
    const message = input.error ?? "extension publish failed";
    try {
      const st = asPublishStatus(job.status);
      if (st !== "failed") svc.transitionPublishSync(input.jobId, "failed");
    } catch {
      svc.db.run(
        "UPDATE publish_jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?",
        ["failed", message, now(), input.jobId],
      );
    }
    svc.db.run("UPDATE publish_jobs SET error = ?, updated_at = ? WHERE id = ?", [
      message,
      now(),
      input.jobId,
    ]);
    // Permanent: never auto re-queue — failures need diagnosis; retries are manual only.
    await svc.queue.fail(input.outboxId, message, { permanent: true });
    await svc.domainEvents.emit({
      type: "PublishFailed",
      at: now(),
      payload: { jobId: input.jobId, error: message },
    });
    return;
  }

  const externalId = input.externalId?.trim();
  if (!externalId) throw new Error("externalId required on success");
  const outcome = input.published ? "published" : "drafted";

  const existing = svc.db.get<PlatformPostRow>(
    "SELECT * FROM platform_posts WHERE publish_job_id = ? LIMIT 1",
    [input.jobId],
  );
  if (existing?.status === "simulated") {
    svc.db.run("DELETE FROM platform_posts WHERE publish_job_id = ?", [input.jobId]);
  }
  if (!existing || existing.status === "simulated") {
    try {
      svc.db.run(
        `INSERT INTO platform_posts
        (id, tenant_id, publish_job_id, platform, external_id, draft_url, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          randomUUID(),
          job.tenant_id,
          input.jobId,
          job.platform,
          externalId,
          input.draftUrl ?? null,
          outcome,
          now(),
        ],
      );
    } catch {
      /* race */
    }
  } else {
    svc.db.run(
      "UPDATE platform_posts SET external_id = ?, draft_url = ?, status = ? WHERE publish_job_id = ?",
      [externalId, input.draftUrl ?? existing.draft_url, outcome, input.jobId],
    );
  }

  const after = asPublishStatus(job.status);
  if (after === "submitting" || after === "rendering" || after === "pending") {
    if (after === "pending") {
      svc.transitionPublishSync(input.jobId, "rendering");
      svc.transitionPublishSync(input.jobId, "submitting");
    } else if (after === "rendering") {
      svc.transitionPublishSync(input.jobId, "submitting");
    }
    svc.transitionPublishSync(input.jobId, outcome);
  } else if (after === "drafted" && outcome === "published") {
    svc.transitionPublishSync(input.jobId, "published");
  } else if (after !== "drafted" && after !== "published") {
    svc.transitionPublishSync(input.jobId, outcome);
  }
  const tip = buildCompleteSoftTip(input.note, input.warnings);
  svc.db.run("UPDATE publish_jobs SET error = ?, updated_at = ? WHERE id = ?", [
    tip,
    now(),
    input.jobId,
  ]);
  await svc.queue.ack(input.outboxId);

  if (outcome === "published") {
    const version = svc.db.get<NoteVersionRow>(
      "SELECT * FROM note_versions WHERE id = ? LIMIT 1",
      [job.note_version_id],
    );
    if (version?.source_doc_id) {
      try {
        await svc.setLibraryContentStage({
          contentId: version.source_doc_id,
          stage: "published",
        });
      } catch {
        /* library stage is best-effort */
      }
    }
    await svc.domainEvents.emit({
      type: "Published",
      at: now(),
      payload: {
        jobId: input.jobId,
        platform: job.platform,
        externalId,
        url: input.draftUrl,
        via: "extension",
      },
    });
  } else {
    await svc.domainEvents.emit({
      type: "DraftCreated",
      at: now(),
      payload: {
        jobId: input.jobId,
        platform: job.platform,
        externalId,
        draftUrl: input.draftUrl,
        simulated: false,
        via: "extension",
      },
    });
  }
}
