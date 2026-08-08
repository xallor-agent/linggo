/**
 * T2 — claim fills juejin taxonomy from project_platform_targets (category / column).
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { openDb } from "@linggo/db";
import { ApplicationService } from "./application-service.js";

function tempSvc(): ApplicationService {
  const dir = mkdtempSync(path.join(tmpdir(), "linggo-juejin-tax-"));
  return new ApplicationService(openDb(path.join(dir, "t.db")));
}

async function publishJuejin(svc: ApplicationService, projectId: string) {
  const content = await svc.createLibraryContent({
    projectId,
    title: "掘金映射稿",
    bodyMarkdown: "正文",
  });
  await svc.publishFromLibrary({
    contentId: content.id,
    platforms: ["juejin"],
    actor: "e2e",
  });
  const claimed = await svc.claimExtensionJobs(5);
  const job = claimed.find((j) => j.platform === "juejin");
  assert.ok(job);
  return job;
}

test("juejin claim: category mapping → taxonomy.categoryId", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "draft" });
  const project = await svc.createProject({ name: "前端" });
  await svc.upsertProjectPlatformTarget({
    projectId: project.id,
    platform: "juejin",
    containerKind: "category",
    remoteId: "cat-前端",
    remoteName: "前端",
  });
  const job = await publishJuejin(svc, project.id);
  assert.equal(job.taxonomy?.categoryId, "cat-前端");
  assert.equal(job.taxonomy?.columnIds, undefined);
});

test("juejin claim: column mapping → taxonomy.columnIds", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "draft" });
  const project = await svc.createProject({ name: "专栏项目" });
  await svc.upsertProjectPlatformTarget({
    projectId: project.id,
    platform: "juejin",
    containerKind: "column",
    remoteId: "col-9",
    remoteName: "我的专栏",
  });
  const job = await publishJuejin(svc, project.id);
  assert.deepEqual(job.taxonomy?.columnIds, ["col-9"]);
  assert.equal(job.taxonomy?.categoryId, undefined);
});

test("juejin claim: category + column both filled", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "draft" });
  const project = await svc.createProject({ name: "双绑定" });
  await svc.upsertProjectPlatformTarget({
    projectId: project.id,
    platform: "juejin",
    containerKind: "category",
    remoteId: "cat-1",
  });
  await svc.upsertProjectPlatformTarget({
    projectId: project.id,
    platform: "juejin",
    containerKind: "column",
    remoteId: "col-2",
  });
  const job = await publishJuejin(svc, project.id);
  assert.equal(job.taxonomy?.categoryId, "cat-1");
  assert.deepEqual(job.taxonomy?.columnIds, ["col-2"]);
});

test("juejin claim: unmapped → no taxonomy (adapter defaults)", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "draft" });
  const project = await svc.createProject({ name: "未映射" });
  const job = await publishJuejin(svc, project.id);
  assert.equal(job.taxonomy, undefined);
});
