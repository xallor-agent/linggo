/**
 * Juejin BestEffort lane — claim markdown + complete SoT (mirror cnblogs e2e).
 * Does not claim live browser login; deliver CSRF/DNR/ImageX covered in extension tests.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { openDb } from "@linggo/db";
import { ApplicationService } from "./application-service.js";

/** Must match apps/extension/platforms/juejin/constants.js */
const JUEJIN_MSG_NEED_LOGIN = "未登录掘金，请打开 juejin.cn 登录后再投递";

function tempSvc(): ApplicationService {
  const dir = mkdtempSync(path.join(tmpdir(), "linggo-juejin-e2e-"));
  return new ApplicationService(openDb(path.join(dir, "t.db")));
}

async function enqueueAndClaim(
  svc: ApplicationService,
  delivery: "draft" | "publish" = "draft",
) {
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: delivery });
  const project = await svc.createProject({ name: "掘金联调" });
  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "从 CUDA 到 MUSA",
    bodyMarkdown: "# 从 CUDA 到 MUSA\n\n这是联调正文，含 **加粗**。\n",
  });
  const published = await svc.publishFromLibrary({
    contentId: content.id,
    platforms: ["juejin"],
    actor: "e2e",
  });
  assert.ok(published.jobIds.length >= 1);

  const claimed = await svc.claimExtensionJobs(5);
  const job = claimed.find((j) => j.platform === "juejin");
  assert.ok(job, "extension claim must receive the juejin job");
  return job;
}

test("juejin e2e: claim payload is markdown (assistant receive contract)", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc, "draft");

  assert.equal(job.deliveryMode, "draft");
  assert.match(
    String(job.clientDeliveryKey),
    new RegExp(`^${job.jobId}:\\d+:.+`),
    "clientDeliveryKey must be jobId:attempts:outboxId",
  );
  assert.equal(job.title, "从 CUDA 到 MUSA");
  assert.equal(job.contentHtml, "", "juejin claim uses markdown, not HTML");
  assert.ok(
    String(job.contentMarkdown || "").includes("联调正文"),
    "claim payload must carry contentMarkdown for mark_content",
  );
  assert.ok(
    !String(job.contentMarkdown || "").startsWith("# 从 CUDA"),
    "leading H1 should be stripped for juejin body",
  );
});

test("juejin e2e: global publish setting keeps publish mode", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc, "publish");
  assert.equal(job.deliveryMode, "publish");
  assert.equal(job.deliveryNote, undefined);
});

test("juejin e2e: platform failure text is exactly extension complete error (SoT)", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc);

  await svc.completeExtensionJob({
    jobId: job.jobId,
    outboxId: job.outboxId,
    ok: false,
    error: JUEJIN_MSG_NEED_LOGIN,
  });

  const row = svc.db.get<{ status: string; error: string | null }>(
    "SELECT status, error FROM publish_jobs WHERE id = ? LIMIT 1",
    [job.jobId],
  );
  assert.equal(row?.status, "failed");
  assert.equal(
    row?.error,
    JUEJIN_MSG_NEED_LOGIN,
    "UI/API must not invent a different login message — extension feedback is SoT",
  );
});

test("juejin e2e: complete fail parks outbox permanently (no auto-retry)", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc);

  await svc.completeExtensionJob({
    jobId: job.jobId,
    outboxId: job.outboxId,
    ok: false,
    error: "抱歉，您的账户目前受到限制，暂时无法发布文章。",
  });

  const out = svc.db.get<{ processed_at: string | null }>(
    "SELECT processed_at FROM outbox WHERE id = ? LIMIT 1",
    [job.outboxId],
  );
  assert.ok(out?.processed_at, "outbox must be parked; BestEffort never auto re-queues");
});

test("juejin e2e: extension complete success draft → drafted", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc);

  await svc.completeExtensionJob({
    jobId: job.jobId,
    outboxId: job.outboxId,
    ok: true,
    externalId: "draft-88",
    draftUrl: "https://juejin.cn/editor/drafts/draft-88",
    published: false,
  });

  const row = svc.db.get<{ status: string }>(
    "SELECT status FROM publish_jobs WHERE id = ? LIMIT 1",
    [job.jobId],
  );
  assert.equal(row?.status, "drafted");

  const post = svc.db.get<{ external_id: string; draft_url: string | null; status: string }>(
    "SELECT external_id, draft_url, status FROM platform_posts WHERE publish_job_id = ? LIMIT 1",
    [job.jobId],
  );
  assert.equal(post?.external_id, "draft-88");
  assert.match(String(post?.draft_url || ""), /editor\/drafts\/draft-88/);
  assert.equal(post?.status, "drafted");
});

test("juejin e2e: extension complete published → published", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc, "publish");

  await svc.completeExtensionJob({
    jobId: job.jobId,
    outboxId: job.outboxId,
    ok: true,
    externalId: "art-99",
    draftUrl: "https://juejin.cn/post/art-99",
    published: true,
  });

  const row = svc.db.get<{ status: string }>(
    "SELECT status FROM publish_jobs WHERE id = ? LIMIT 1",
    [job.jobId],
  );
  assert.equal(row?.status, "published");
});
