import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { ApplicationService } from "@linggo/application";
import { openDb } from "@linggo/db";
import { createLibraryRoutes } from "./library-routes.js";

function tempApp() {
  const dir = mkdtempSync(path.join(tmpdir(), "linggo-api-lib-"));
  const svc = new ApplicationService(openDb(path.join(dir, "t.db")));
  return { svc, app: createLibraryRoutes(svc) };
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

test("HTTP library: project + content CRUD", async () => {
  const { svc, app } = tempApp();
  await svc.ensureDefaultTenant();

  const createdProject = await app.request("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "书A" }),
  });
  assert.equal(createdProject.status, 201);
  const project = await json<{ id: string; name: string }>(createdProject);
  assert.equal(project.name, "书A");

  const createdContent = await app.request("/api/contents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId: project.id, title: "第一章" }),
  });
  assert.equal(createdContent.status, 201);
  const content = await json<{ id: string; title: string; stage: string; projectId: string }>(
    createdContent,
  );
  assert.equal(content.title, "第一章");
  assert.equal(content.stage, "editing");
  assert.equal(content.projectId, project.id);

  const library = await app.request("/api/library");
  assert.equal(library.status, 200);
  const snap = await json<{ projects: unknown[]; contents: unknown[] }>(library);
  assert.equal(snap.projects.length, 1);
  assert.equal(snap.contents.length, 1);

  const patched = await app.request(`/api/contents/${content.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "第一章·修订", stage: "ready" }),
  });
  assert.equal(patched.status, 200);
  const updated = await json<{ title: string; stage: string }>(patched);
  assert.equal(updated.title, "第一章·修订");
  assert.equal(updated.stage, "ready");

  const renamed = await app.request(`/api/projects/${project.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "书A·改名" }),
  });
  assert.equal(renamed.status, 200);

  const deleted = await app.request(`/api/contents/${content.id}`, { method: "DELETE" });
  assert.equal(deleted.status, 200);
  const list = await json<{ items: unknown[] }>(await app.request("/api/contents"));
  assert.equal(list.items.length, 0);

  const delProject = await app.request(`/api/projects/${project.id}`, { method: "DELETE" });
  assert.equal(delProject.status, 200);
  const projects = await json<{ items: unknown[] }>(await app.request("/api/projects"));
  assert.equal(projects.items.length, 0);
});

test("HTTP library: project platform-targets upsert + clear", async () => {
  const { svc, app } = tempApp();
  await svc.ensureDefaultTenant();
  const project = await svc.createProject({ name: "落点" });

  const put = await app.request(`/api/projects/${project.id}/platform-targets`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      platform: "jianshu",
      containerKind: "notebook",
      remoteId: "nb-7",
      remoteName: "文集七",
    }),
  });
  assert.equal(put.status, 200);
  const putBody = await json<{ item: { remoteId: string; remoteName: string | null } }>(put);
  assert.equal(putBody.item.remoteId, "nb-7");
  assert.equal(putBody.item.remoteName, "文集七");

  const list = await app.request(`/api/projects/${project.id}/platform-targets`);
  assert.equal(list.status, 200);
  const listed = await json<{ items: { remoteId: string }[] }>(list);
  assert.equal(listed.items.length, 1);
  assert.equal(listed.items[0]?.remoteId, "nb-7");

  const clear = await app.request(`/api/projects/${project.id}/platform-targets`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      platform: "jianshu",
      containerKind: "notebook",
      remoteId: "",
    }),
  });
  assert.equal(clear.status, 200);
  const cleared = await json<{ item: null }>(clear);
  assert.equal(cleared.item, null);
  const empty = await json<{ items: unknown[] }>(
    await app.request(`/api/projects/${project.id}/platform-targets`),
  );
  assert.equal(empty.items.length, 0);
});

test("HTTP library: missing projectId rejected", async () => {
  const { app } = tempApp();
  const res = await app.request("/api/contents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "x" }),
  });
  assert.equal(res.status, 400);
});

test("HTTP library: publish accepts cnblogs (extension BestEffort)", async () => {
  const { svc, app } = tempApp();
  await svc.ensureDefaultTenant();
  const project = await svc.createProject({ name: "发博" });
  const content = await svc.createLibraryContent({
    projectId: project.id,
    title: "博客园草稿",
    bodyMarkdown: "# hi\n",
  });

  const res = await app.request(`/api/contents/${content.id}/publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ platforms: ["cnblogs"] }),
  });
  const data = await json<{ jobIds?: string[]; error?: string }>(res);
  assert.equal(res.status, 200, data.error ?? JSON.stringify(data));
  assert.ok((data.jobIds?.length ?? 0) >= 1, "expected at least one publish job");
});

test("HTTP library: batch import", async () => {
  const { svc, app } = tempApp();
  await svc.ensureDefaultTenant();
  const project = await svc.createProject({ name: "批导" });
  const res = await app.request("/api/contents/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId: project.id,
      files: [
        { title: "一", bodyMarkdown: "# 1\n", path: "a/1.md", hash: "aa" },
        { title: "一重复", bodyMarkdown: "# 2\n", path: "a\\1.md", hash: "bb" },
      ],
    }),
  });
  assert.equal(res.status, 200);
  const data = await json<{ created: number; skipped: number }>(res);
  assert.equal(data.created, 1);
  assert.equal(data.skipped, 1);
});

test("HTTP library: import-dir uses path not browser picker", async () => {
  const vault = mkdtempSync(path.join(tmpdir(), "linggo-api-vault-"));
  writeFileSync(path.join(vault, "n.md"), "# N\n", "utf8");
  const prev = process.env.LINGGO_INGEST_ROOTS;
  process.env.LINGGO_INGEST_ROOTS = vault;
  try {
    const { svc, app } = tempApp();
    await svc.ensureDefaultTenant();
    const project = await svc.createProject({ name: "目录导" });
    const roots = await app.request("/api/ingest/roots");
    assert.equal(roots.status, 200);
    const outside = await app.request("/api/contents/import-dir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: project.id, dirPath: tmpdir() }),
    });
    assert.equal(outside.status, 400);

    const ok = await app.request("/api/contents/import-dir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: project.id, dirPath: vault }),
    });
    assert.equal(ok.status, 200);
    const data = await json<{ scanned: number; created: number }>(ok);
    assert.equal(data.scanned, 1);
    assert.equal(data.created, 1);
  } finally {
    if (prev === undefined) delete process.env.LINGGO_INGEST_ROOTS;
    else process.env.LINGGO_INGEST_ROOTS = prev;
  }
});
