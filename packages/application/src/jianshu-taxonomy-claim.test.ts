/**
 * S5b / T1 — claim fills jianshu taxonomy from project_platform_targets.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { openDb } from "@linggo/db";
import { ApplicationService } from "./application-service.js";

function tempSvc(): ApplicationService {
  const dir = mkdtempSync(path.join(tmpdir(), "linggo-jianshu-tax-"));
  return new ApplicationService(openDb(path.join(dir, "t.db")));
}

test("jianshu claim: mapped project → taxonomy.notebookId", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "draft" });

  const project = await svc.createProject({ name: "Python" });
  await svc.upsertProjectPlatformTarget({
    projectId: project.id,
    platform: "jianshu",
    containerKind: "notebook",
    remoteId: "notebook-42",
    remoteName: "Python文集",
  });
  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "映射稿",
    bodyMarkdown: "简书正文",
  });
  await svc.publishFromLibrary({
    contentId: content.id,
    platforms: ["jianshu"],
    actor: "e2e",
  });

  const claimed = await svc.claimExtensionJobs(5);
  const job = claimed.find((j) => j.platform === "jianshu");
  assert.ok(job);
  assert.equal(job.taxonomy?.extra?.notebookId, "notebook-42");
  assert.deepEqual(job.taxonomy?.columnIds, ["notebook-42"]);
});

test("jianshu claim: unmapped project → no taxonomy (adapter defaults)", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "draft" });

  const project = await svc.createProject({ name: "未映射" });
  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "无映射稿",
    bodyMarkdown: "正文",
  });
  await svc.publishFromLibrary({
    contentId: content.id,
    platforms: ["jianshu"],
    actor: "e2e",
  });

  const claimed = await svc.claimExtensionJobs(5);
  const job = claimed.find((j) => j.platform === "jianshu");
  assert.ok(job);
  assert.equal(job.taxonomy, undefined);
});

test("juejin claim: unmapped project omits taxonomy (adapter defaults)", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "draft" });

  const project = await svc.createProject({ name: "掘金无映射" });
  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "掘金无映射",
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
  assert.equal(job.taxonomy, undefined);
  assert.equal(job.deliveryMode, "draft");
});
