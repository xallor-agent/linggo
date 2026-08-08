/**
 * H1 — complete soft tip: note + warnings joined once, segment-deduped.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { openDb } from "@linggo/db";
import { ApplicationService } from "./application-service.js";
import { buildCompleteSoftTip, COMPLETE_TIP_PREFIX } from "./extension.js";

test("buildCompleteSoftTip: note + warnings each once", () => {
  const tip = buildCompleteSoftTip("知乎当前仅支持草稿，已改为发送到编辑区（未直发）", [
    "图床失败，已保留原图链接",
  ]);
  assert.equal(
    tip,
    `${COMPLETE_TIP_PREFIX}知乎当前仅支持草稿，已改为发送到编辑区（未直发）；图床失败，已保留原图链接`,
  );
});

test("buildCompleteSoftTip: dedupes when note already contains warning", () => {
  const w = "图床失败，已保留原图链接";
  const tip = buildCompleteSoftTip(`仅支持草稿；${w}`, [w]);
  assert.equal(tip, `${COMPLETE_TIP_PREFIX}仅支持草稿；${w}`);
  assert.equal((tip || "").split(w).length - 1, 1);
});

test("buildCompleteSoftTip: empty → null", () => {
  assert.equal(buildCompleteSoftTip(undefined, []), null);
  assert.equal(buildCompleteSoftTip("  ", ["", "  "]), null);
});

function tempSvc(): ApplicationService {
  const dir = mkdtempSync(path.join(tmpdir(), "linggo-complete-tip-"));
  return new ApplicationService(openDb(path.join(dir, "t.db")));
}

test("completeExtensionJob: warnings not double-counted vs note", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  svc.updateSettings({ bestEffortDelivery: "draft" });
  const project = await svc.createProject({ name: "软提示" });
  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "软提示",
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

  const warning = "图床失败，已保留原图链接";
  await svc.completeExtensionJob({
    jobId: job.jobId,
    outboxId: job.outboxId,
    ok: true,
    externalId: "99",
    draftUrl: "https://i.cnblogs.com/articles/edit;postId=99",
    published: false,
    note: `博客园当前仅支持草稿，已改为发送到编辑区（未直发）；${warning}`,
    warnings: [warning],
  });

  const row = svc.db.get<{ error: string | null }>(
    "SELECT error FROM publish_jobs WHERE id = ? LIMIT 1",
    [job.jobId],
  );
  const err = String(row?.error || "");
  assert.match(err, /^提示：/);
  assert.equal(err.split(warning).length - 1, 1);
  assert.match(err, /仅支持草稿/);
});
