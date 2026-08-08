import { randomUUID } from "node:crypto";
import type { PlatformId, PublishJobStatus, SupportTier } from "@linggo/core";
import type { NoteVersionRow, PlatformPostRow, PublishJobRow } from "@linggo/db";
import { formatZhihuAsync, getFormatter } from "@linggo/formatter";
import { rewriteMarkdownImages } from "@linggo/formatter/assets";
import { PLATFORM_IDS, getPublisher } from "@linggo/publisher";
import type { ApplicationService } from "./application-service.js";
import { listAssetsForVersion } from "./ingest.js";
import { DEFAULT_BACKOFF_MS, MAX_PUBLISH_ATTEMPTS, asPublishStatus, now } from "./util.js";

export async function processQueue(
  svc: ApplicationService,
  limit = 10,
  opts?: { tiers?: SupportTier[] },
): Promise<number> {
  // Official lane only — BestEffort uses outbox type publish_job_ext (extension).
  const jobs = await svc.queue.reserve(limit, undefined, { types: ["publish_job"] });
  let n = 0;
  for (const qj of jobs) {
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

    try {
      if (!PLATFORM_IDS.includes(job.platform as PlatformId)) {
        throw new Error(`unsupported platform: ${job.platform}`);
      }
      const publisher = getPublisher(job.platform as PlatformId);
      if (publisher.tier === "best_effort") {
        // Legacy rows may still be type=publish_job — park for extension lane.
        svc.db.run(
          `UPDATE outbox
           SET type = 'publish_job_ext', lease_owner = NULL, lease_expires_at = NULL, available_at = ?
           WHERE id = ? AND processed_at IS NULL`,
          [now(), qj.id],
        );
        continue;
      }
      if (opts?.tiers && !opts.tiers.includes(publisher.tier)) {
        await svc.queue.release(qj.id, { deferMs: 3_000 });
        continue;
      }

      await processPublishJob(svc, jobId);
      await svc.queue.ack(qj.id);
      n++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const fresh = svc.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [
        jobId,
      ]);
      const st = asPublishStatus(fresh?.status ?? "pending");
      if (st === "drafted" || st === "published" || st === "simulated") {
        await svc.queue.ack(qj.id);
        n++;
        continue;
      }

      const attempts = fresh?.attempts ?? 0;
      const permanent = attempts >= MAX_PUBLISH_ATTEMPTS;

      try {
        if (st !== "failed") {
          svc.transitionPublishSync(jobId, "failed");
        }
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

      await svc.queue.fail(qj.id, message, {
        permanent,
        backoffMs: DEFAULT_BACKOFF_MS * Math.max(1, attempts),
      });
      await svc.domainEvents.emit({
        type: "PublishFailed",
        at: now(),
        payload: { jobId, error: message },
      });
    }
  }
  return n;
}

export async function processPublishJob(svc: ApplicationService, jobId: string): Promise<void> {
  const job = svc.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [jobId]);
  if (!job) throw new Error(`job not found: ${jobId}`);

  const fromStatus = asPublishStatus(job.status);
  if (fromStatus === "drafted" || fromStatus === "published") {
    return;
  }

  const existingPost = svc.db.get<PlatformPostRow>(
    "SELECT * FROM platform_posts WHERE publish_job_id = ? LIMIT 1",
    [jobId],
  );
  if (existingPost && existingPost.status !== "simulated") {
    const next: PublishJobStatus =
      existingPost.status === "published" ? "published" : "drafted";
    svc.db.run("UPDATE publish_jobs SET status = ?, error = NULL, updated_at = ? WHERE id = ?", [
      next,
      now(),
      jobId,
    ]);
    return;
  }
  if (existingPost?.status === "simulated") {
    svc.db.run("DELETE FROM platform_posts WHERE publish_job_id = ?", [jobId]);
  }

  const version = svc.db.get<NoteVersionRow>("SELECT * FROM note_versions WHERE id = ? LIMIT 1", [
    job.note_version_id,
  ]);
  if (!version) throw new Error(`note version not found: ${job.note_version_id}`);

  const platform = job.platform as PlatformId;
  const publisher = getPublisher(platform);

  if (fromStatus === "pending") {
    svc.transitionPublishSync(jobId, "rendering");
    svc.db.run("UPDATE publish_jobs SET attempts = attempts + 1, updated_at = ? WHERE id = ?", [
      now(),
      jobId,
    ]);
  } else if (fromStatus === "failed" || fromStatus === "simulated") {
    svc.transitionPublishSync(jobId, "pending");
    svc.transitionPublishSync(jobId, "rendering");
    svc.db.run(
      "UPDATE publish_jobs SET attempts = attempts + 1, error = NULL, updated_at = ? WHERE id = ?",
      [now(), jobId],
    );
  } else if (fromStatus === "rendering" || fromStatus === "submitting") {
    // Resume mid-flight after crash
  } else {
    throw new Error(`cannot process job in status ${fromStatus}`);
  }

  const assetRows = listAssetsForVersion(svc.db, version.id);
  const mapping: Record<string, string> = {};
  for (const a of assetRows) {
    if (a.source_ref) mapping[a.source_ref] = a.local_path;
  }
  const bodyMarkdown = Object.keys(mapping).length
    ? rewriteMarkdownImages(version.body_markdown, mapping)
    : version.body_markdown;

  const payload =
    platform === "zhihu"
      ? await formatZhihuAsync({ title: version.title, bodyMarkdown })
      : getFormatter(platform).format({ title: version.title, bodyMarkdown });

  payload.assets = assetRows.map((a) => ({
    id: a.id,
    localPath: a.local_path,
    contentType: a.content_type ?? undefined,
    role: (a.role as "inline" | "cover") || "inline",
    sourceRef: a.source_ref ?? undefined,
  }));
  const cover = assetRows.find((a) => a.role === "cover") ?? assetRows[0];
  if (cover) payload.coverPath = cover.local_path;

  const current = svc.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ?", [jobId]);
  if (asPublishStatus(current?.status ?? "") === "rendering") {
    svc.transitionPublishSync(jobId, "submitting");
  }

  const result = await publisher.submit({
    tenantId: job.tenant_id,
    payload,
    credentials: svc.credentials,
    dryRun: process.env.LINGGO_DRY_RUN === "1",
  });

  const again = svc.db.get<PlatformPostRow>(
    "SELECT * FROM platform_posts WHERE publish_job_id = ? LIMIT 1",
    [jobId],
  );
  if (!again) {
    try {
      svc.db.run(
        `INSERT INTO platform_posts
        (id, tenant_id, publish_job_id, platform, external_id, draft_url, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          randomUUID(),
          job.tenant_id,
          jobId,
          platform,
          result.externalId,
          result.draftUrl ?? null,
          result.status,
          now(),
        ],
      );
    } catch {
      /* unique race */
    }
  }

  const next: PublishJobStatus =
    result.status === "published"
      ? "published"
      : result.status === "simulated"
        ? "simulated"
        : "drafted";
  const after = asPublishStatus(
    svc.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ?", [jobId])?.status ??
      "submitting",
  );
  if (after === "submitting" || after === "rendering") {
    if (after === "rendering") svc.transitionPublishSync(jobId, "submitting");
    svc.transitionPublishSync(jobId, next);
  } else if (after !== next && after !== "drafted" && after !== "published" && after !== "simulated") {
    svc.transitionPublishSync(jobId, next);
  }
  svc.db.run("UPDATE publish_jobs SET error = NULL, updated_at = ? WHERE id = ?", [now(), jobId]);

  await svc.domainEvents.emit({
    type: next === "published" ? "Published" : "DraftCreated",
    at: now(),
    payload: {
      jobId,
      platform,
      externalId: result.externalId,
      draftUrl: result.draftUrl,
      simulated: next === "simulated",
    },
  });
}

export async function retryPublishJob(svc: ApplicationService, jobId: string): Promise<void> {
  const job = svc.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [jobId]);
  if (!job) throw new Error(`job not found: ${jobId}`);
  const st = asPublishStatus(job.status);
  // drafted/published: allow explicit re-push (same as review re-send).
  if (
    st === "failed" ||
    st === "simulated" ||
    st === "drafted" ||
    st === "published"
  ) {
    svc.transitionPublishSync(jobId, "pending");
  } else if (st !== "pending") {
    throw new Error(`cannot retry job in status ${st}; wait or mark failed first`);
  }
  // Keep attempts (do not reset to 0): SW delivery-guard key is jobId:attempts:outboxId;
  // zeroing would collide with the previous successful deliver key on 重新推送.
  svc.db.run("UPDATE publish_jobs SET error = NULL, updated_at = ? WHERE id = ?", [
    now(),
    jobId,
  ]);
  svc.enqueuePublishJobSync(job.tenant_id, jobId);
  await svc.domainEvents.emit({
    type: "PublishRequested",
    at: now(),
    payload: {
      jobId,
      platform: job.platform,
      noteVersionId: job.note_version_id,
    },
  });
}
