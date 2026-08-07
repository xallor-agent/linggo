/**
 * Jianshu deliver — notebook taxonomy consumption (S5a).
 */
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { jianshu, resolveJianshuNotebookId } from "./index.js";

describe("resolveJianshuNotebookId", () => {
  /** @type {typeof fetch | undefined} */
  let previousFetch;

  before(() => {
    previousFetch = globalThis.fetch;
  });

  after(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
    else delete globalThis.fetch;
  });

  beforeEach(() => {
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("/author/notebooks") && !url.includes("/notes")) {
        return Response.json([{ id: 11, name: "默认文集" }, { id: 22, name: "其他" }]);
      }
      return new Response("not mocked", { status: 404 });
    };
  });

  afterEach(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
  });

  it("uses taxonomy.columnIds[0] when present", async () => {
    const r = await resolveJianshuNotebookId({ columnIds: ["99"] });
    assert.equal(String(r.notebookId), "99");
    assert.equal(r.warnings.length, 0);
  });

  it("uses extra.notebookId when present", async () => {
    const r = await resolveJianshuNotebookId({ extra: { notebookId: 42 } });
    assert.equal(Number(r.notebookId), 42);
    assert.equal(r.warnings.length, 0);
  });

  it("falls back to first notebook with honest warning", async () => {
    const r = await resolveJianshuNotebookId(undefined);
    assert.equal(Number(r.notebookId), 11);
    assert.match(r.warnings[0] || "", /未指定文集/);
  });
});

describe("jianshu deliver (mocked)", () => {
  /** @type {typeof fetch | undefined} */
  let previousFetch;
  /** @type {Array<{ url: string, body?: string }>} */
  let posts = [];

  before(() => {
    previousFetch = globalThis.fetch;
  });

  after(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
    else delete globalThis.fetch;
  });

  beforeEach(() => {
    posts = [];
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      const body = typeof init.body === "string" ? init.body : undefined;
      if (url.includes("/settings/basic.json")) {
        return Response.json({ data: { nickname: "简书用户", avatar: "https://x/u/uid1/a.png" } });
      }
      if (url.includes("/author/notebooks") && !url.includes("/notes") && method === "GET") {
        return Response.json([{ id: 11, name: "默认" }]);
      }
      if (url.endsWith("/author/notes") && method === "POST") {
        posts.push({ url, body });
        return Response.json({ id: 501 });
      }
      if (url.includes("/notebooks/") && url.endsWith("/notes") && method === "GET") {
        return Response.json([{ id: 501, autosave_control: 0 }]);
      }
      if (url.includes("/author/notes/501") && method === "PUT") {
        return Response.json({ id: 501 });
      }
      return new Response(`not mocked ${method} ${url}`, { status: 404 });
    };
  });

  it("posts notebook_id from taxonomy when provided", async () => {
    const result = await jianshu.deliver({
      title: "t",
      contentHtml: "<p>hi</p>",
      deliveryMode: "draft",
      taxonomy: { columnIds: ["77"] },
    });
    assert.equal(result.externalId, "501");
    assert.equal(result.warnings, undefined);
    const created = JSON.parse(posts[0].body);
    assert.equal(String(created.notebook_id), "77");
  });

  it("default notebook warns when taxonomy absent", async () => {
    const result = await jianshu.deliver({
      title: "t",
      contentHtml: "<p>hi</p>",
      deliveryMode: "draft",
    });
    assert.match(String(result.warnings?.[0] || ""), /未指定文集/);
    const created = JSON.parse(posts[0].body);
    assert.equal(Number(created.notebook_id), 11);
  });
});
