/**
 * Cnblogs BestEffort lane — extension is the source of truth for outcome text.
 *
 * Honest coverage (not “fake green”):
 * 1) library publish → claim payload shape the assistant needs
 * 2) extension complete(ok:false, error) → platform job stores THAT error verbatim
 * 3) extension complete(ok:true) → drafted + draftUrl
 *
 * Does not claim live browser login; deliver CSRF/DNR is covered in extension tests.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { openDb } from "@linggo/db";
import { ApplicationService } from "./application-service.js";

function tempSvc(): ApplicationService {
  const dir = mkdtempSync(path.join(tmpdir(), "linggo-cnblogs-e2e-"));
  return new ApplicationService(openDb(path.join(dir, "t.db")));
}

async function enqueueAndClaim(svc: ApplicationService) {
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "draft" });
  const project = await svc.createProject({ name: "博客园联调" });
  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "从 CUDA 到 MUSA",
    bodyMarkdown: "# 从 CUDA 到 MUSA\n\n这是联调正文，含 **加粗**。\n",
  });
  const published = await svc.publishFromLibrary({
    contentId: content.id,
    platforms: ["cnblogs"],
    actor: "e2e",
  });
  assert.ok(published.jobIds.length >= 1);

  const claimed = await svc.claimExtensionJobs(5);
  const job = claimed.find((j) => j.platform === "cnblogs");
  assert.ok(job, "extension claim must receive the cnblogs job");
  return job;
}

test("cnblogs e2e: claim payload is markdown draft (assistant receive contract)", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc);

  assert.equal(job.deliveryMode, "draft");
  assert.match(
    String(job.clientDeliveryKey),
    new RegExp(`^${job.jobId}:\\d+:.+`),
    "clientDeliveryKey must be jobId:attempts:outboxId",
  );
  assert.equal(job.title, "从 CUDA 到 MUSA");
  assert.equal(job.contentHtml, "", "cnblogs claim uses markdown, not HTML");
  assert.ok(
    String(job.contentMarkdown || "").includes("联调正文"),
    "claim payload must carry contentMarkdown for i.cnblogs.com",
  );
  assert.ok(
    !String(job.contentMarkdown || "").startsWith("# 从 CUDA"),
    "leading H1 should be stripped for cnblogs body",
  );
});

test("cnblogs e2e: global publish setting keeps publish on claim (PAT resolve in extension)", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "publish" });
  const project = await svc.createProject({ name: "直发联调" });
  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "直发稿",
    bodyMarkdown: "正文",
  });
  await svc.publishFromLibrary({
    contentId: content.id,
    platforms: ["cnblogs"],
    actor: "e2e",
  });
  const claimed = await svc.claimExtensionJobs(5);
  const job = claimed.find((j) => j.platform === "cnblogs");
  assert.ok(job);
  assert.equal(
    job.deliveryMode,
    "publish",
    "cnblogs has publish capability; missing PAT degrades in extension, not at claim",
  );
  assert.equal(job.deliveryNote, undefined);
});

test("cnblogs e2e: extension complete publish success → published", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "publish" });
  const project = await svc.createProject({ name: "发布完成" });
  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "已发",
    bodyMarkdown: "正文",
  });
  await svc.publishFromLibrary({
    contentId: content.id,
    platforms: ["cnblogs"],
    actor: "e2e",
  });
  const claimed = await svc.claimExtensionJobs(5);
  const job = claimed.find((j) => j.platform === "cnblogs");
  assert.ok(job);

  await svc.completeExtensionJob({
    jobId: job.jobId,
    outboxId: job.outboxId,
    ok: true,
    externalId: "19246558",
    draftUrl: "https://www.cnblogs.com/cmt/p/19246558",
    published: true,
  });

  const row = svc.db.get<{ status: string }>(
    "SELECT status FROM publish_jobs WHERE id = ? LIMIT 1",
    [job.jobId],
  );
  assert.equal(row?.status, "published");
});

test("cnblogs e2e: complete note stored as soft tip (not failure)", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc);
  await svc.completeExtensionJob({
    jobId: job.jobId,
    outboxId: job.outboxId,
    ok: true,
    externalId: "424243",
    draftUrl: "https://i.cnblogs.com/articles/edit;postId=424243",
    published: false,
    note: "博客园当前仅支持草稿，已改为发送到编辑区（未直发）",
  });
  const row = svc.db.get<{ status: string; error: string | null }>(
    "SELECT status, error FROM publish_jobs WHERE id = ? LIMIT 1",
    [job.jobId],
  );
  assert.equal(row?.status, "drafted");
  assert.match(String(row?.error || ""), /^提示：/);
  assert.match(String(row?.error || ""), /仅支持草稿/);
});

test("cnblogs e2e: platform failure text is exactly extension complete error (SoT)", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc);

  // Current product copy from formatCnblogsWriteError (not retired DNR/XSRF jargon).
  const extensionError =
    "当前账号还没有开通博客园博客。请前往 https://i.cnblogs.com 申请开通，开通完成后再重试。";

  await svc.completeExtensionJob({
    jobId: job.jobId,
    outboxId: job.outboxId,
    ok: false,
    error: extensionError,
  });

  const row = svc.db.get<{ status: string; error: string | null }>(
    "SELECT status, error FROM publish_jobs WHERE id = ? LIMIT 1",
    [job.jobId],
  );
  assert.equal(row?.status, "failed");
  assert.equal(
    row?.error,
    extensionError,
    "UI/API must not invent a different login message — extension feedback is SoT",
  );
});

test("cnblogs e2e: extension complete success → drafted", async () => {
  const svc = tempSvc();
  const job = await enqueueAndClaim(svc);

  await svc.completeExtensionJob({
    jobId: job.jobId,
    outboxId: job.outboxId,
    ok: true,
    externalId: "424242",
    draftUrl: "https://i.cnblogs.com/articles/edit;postId=424242",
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
  assert.equal(post?.status, "drafted");
  assert.equal(post?.external_id, "424242");
  assert.ok(post?.draft_url?.includes("424242"));
});
