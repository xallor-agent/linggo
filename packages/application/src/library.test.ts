import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { openDb } from "@linggo/db";
import { ApplicationService } from "./application-service.js";

function tempSvc(): ApplicationService {
  const dir = mkdtempSync(path.join(tmpdir(), "linggo-lib-"));
  const db = openDb(path.join(dir, "t.db"));
  return new ApplicationService(db);
}

test("library: import batch dedup and path reject", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  const project = await svc.createProject({ name: "Vault" });
  const first = await svc.importLibraryContents({
    projectId: project.id,
    files: [
      { title: "A", bodyMarkdown: "# A\n", path: "notes\\A.md", hash: "h1" },
      { title: "A2", bodyMarkdown: "# changed\n", path: "notes/A.md", hash: "h2" },
      { title: "B", bodyMarkdown: "# B\n", path: "notes/B.md" },
    ],
  });
  assert.equal(first.created, 2);
  assert.equal(first.skipped, 1);
  assert.equal(first.errors.length, 0);

  const bad = await svc.importLibraryContents({
    projectId: project.id,
    files: [{ title: "x", bodyMarkdown: "x", path: "../escape.md" }],
  });
  assert.equal(bad.created, 0);
  assert.equal(bad.errors.length, 1);

  await assert.rejects(
    () =>
      svc.importLibraryContents({
        projectId: project.id,
        files: Array.from({ length: 101 }, (_, i) => ({
          title: `n${i}`,
          bodyMarkdown: "x",
          path: `p/${i}.md`,
        })),
      }),
    /too many files/,
  );
});

test("library: re-import soft-deleted path restores instead of UNIQUE error", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  const project = await svc.createProject({ name: "RestoreVault" });
  const first = await svc.importLibraryContents({
    projectId: project.id,
    files: [{ title: "A", bodyMarkdown: "# A\n", path: "notes/A.md", hash: "h1" }],
  });
  assert.equal(first.created, 1);
  const id = first.items[0]!.id;
  await svc.deleteLibraryContent({ contentId: id });

  const again = await svc.importLibraryContents({
    projectId: project.id,
    files: [{ title: "A", bodyMarkdown: "# A restored\n", path: "notes/A.md", hash: "h2" }],
  });
  assert.equal(again.errors.length, 0);
  assert.equal(again.created, 1);
  assert.equal(again.skipped, 0);
  assert.equal(again.items[0]!.id, id);
  assert.equal(again.items[0]!.trash, false);
  assert.match(again.items[0]!.bodyMarkdown, /restored/);

  const listed = await svc.getLibrarySnapshot();
  assert.equal(listed.contents.filter((c) => !c.trash).length, 1);
});

test("library: move updates local remote_id; reorder uses midpoint", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  const p1 = await svc.createProject({ name: "P1" });
  const p2 = await svc.createProject({ name: "P2" });
  const imported = await svc.importLibraryContents({
    projectId: p1.id,
    files: [
      { title: "A", bodyMarkdown: "# A\n", path: "a.md", hash: "ha" },
      { title: "B", bodyMarkdown: "# B\n", path: "b.md", hash: "hb" },
      { title: "C", bodyMarkdown: "# C\n", path: "c.md", hash: "hc" },
    ],
  });
  assert.equal(imported.created, 3);
  const [a, b, c] = imported.items;
  assert.ok(a && b && c);
  assert.ok(a.sortOrder < b.sortOrder && b.sortOrder < c.sortOrder);

  await svc.moveLibraryContent({ contentId: a.id, projectId: p2.id });
  const moved = await svc.getLibraryContent(a.id);
  assert.equal(moved?.projectId, p2.id);
  const row = svc.db.get<{ remote_id: string }>(
    `SELECT remote_id FROM source_docs WHERE id = ?`,
    [a.id],
  );
  assert.equal(row?.remote_id, `local:${p2.id}:a.md`);

  const reordered = await svc.reorderLibraryContent({
    scope: { type: "all" },
    movingId: c.id,
    beforeId: null,
    afterId: b.id,
  });
  assert.ok(reordered.sortOrder < b.sortOrder);

  const batch = await svc.batchMoveLibraryContents({
    ids: [b.id],
    targetProjectId: p2.id,
  });
  assert.deepEqual(batch.ok, [b.id]);
  assert.equal(batch.failed.length, 0);
});

test("library: batch-move returns partial on remote_id conflict", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  const p1 = await svc.createProject({ name: "Src" });
  const p2 = await svc.createProject({ name: "Dst" });
  await svc.importLibraryContents({
    projectId: p1.id,
    files: [
      { title: "A", bodyMarkdown: "# A\n", path: "same.md", hash: "h1" },
      { title: "B", bodyMarkdown: "# B\n", path: "other.md", hash: "h2" },
    ],
  });
  await svc.importLibraryContents({
    projectId: p2.id,
    files: [{ title: "A2", bodyMarkdown: "# A2\n", path: "same.md", hash: "h3" }],
  });
  const snap = await svc.getLibrarySnapshot();
  const fromP1 = snap.contents.filter((c) => c.projectId === p1.id && !c.trash);
  const a = fromP1.find((c) => c.localPath === "same.md");
  const b = fromP1.find((c) => c.localPath === "other.md");
  assert.ok(a && b);

  const batch = await svc.batchMoveLibraryContents({
    ids: [a.id, b.id],
    targetProjectId: p2.id,
  });
  assert.deepEqual(batch.ok, [b.id]);
  assert.equal(batch.failed.length, 1);
  assert.equal(batch.failed[0]!.id, a.id);
  assert.match(batch.failed[0]!.error, /remote_id_conflict/);
});

test("library: import from directory one-shot", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  const project = await svc.createProject({ name: "DirImport" });
  const vault = mkdtempSync(path.join(tmpdir(), "linggo-vault-"));
  mkdirSync(path.join(vault, "notes"));
  writeFileSync(path.join(vault, "notes", "a.md"), "# A\n", "utf8");
  writeFileSync(path.join(vault, "notes", "b.md"), "# B\n", "utf8");
  writeFileSync(path.join(vault, "notes", "skip.txt"), "no", "utf8");

  const first = await svc.importLibraryFromDirectory({
    projectId: project.id,
    dirPath: vault,
  });
  assert.equal(first.scanned, 2);
  assert.equal(first.created, 2);
  assert.equal(first.skipped, 0);

  const second = await svc.importLibraryFromDirectory({
    projectId: project.id,
    dirPath: vault,
  });
  assert.equal(second.scanned, 2);
  assert.equal(second.created, 0);
  assert.equal(second.skipped, 2);
});

test("library: create project and content", async () => {
  const svc = tempSvc();
  await svc.ensureDefaultTenant();
  const project = await svc.createProject({ name: "Python 入门" });
  assert.equal(project.name, "Python 入门");

  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "第一章",
  });
  assert.equal(content.projectId, project.id);
  assert.equal(content.title, "第一章");
  assert.equal(content.libraryStage, "editing");
  assert.match(content.bodyMarkdown, /第一章/);

  const snap = await svc.getLibrarySnapshot();
  assert.equal(snap.projects.length, 1);
  assert.equal(snap.contents.length, 1);

  await svc.setLibraryContentStage({ contentId: content.id, stage: "ready" });
  const ready = await svc.getLibraryContent(content.id);
  assert.equal(ready?.libraryStage, "ready");

  const p2 = await svc.createProject({ name: "其他" });
  await svc.moveLibraryContent({ contentId: content.id, projectId: p2.id });
  const moved = await svc.getLibraryContent(content.id);
  assert.equal(moved?.projectId, p2.id);

  await svc.updateLibraryContent({
    contentId: content.id,
    title: "第一章·改",
    bodyMarkdown: "# 第一章·改\n\n正文\n",
  });
  const edited = await svc.getLibraryContent(content.id);
  assert.equal(edited?.title, "第一章·改");
  assert.match(edited?.bodyMarkdown ?? "", /正文/);

  await svc.renameProject({ projectId: project.id, name: "Python 改名" });
  const renamed = (await svc.listProjects()).find((p) => p.id === project.id);
  assert.equal(renamed?.name, "Python 改名");

  await svc.deleteLibraryContent({ contentId: content.id });
  const after = await svc.listLibraryContents();
  assert.equal(after.length, 0);

  const orphanProject = await svc.createProject({ name: "将删" });
  await svc.createLibraryContent({ projectId: orphanProject.id, title: "临时" });
  await svc.deleteProject({ projectId: orphanProject.id });
  assert.equal((await svc.listProjects()).some((p) => p.id === orphanProject.id), false);
  assert.equal((await svc.listLibraryContents()).some((c) => c.projectId === orphanProject.id), false);
});
