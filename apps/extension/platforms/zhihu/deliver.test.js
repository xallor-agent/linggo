/**
 * Zhihu deliver contract — mocked fetch (no live login).
 * Covers auth fail, draft, publish, publish partial, media soft-fail, raw double-submit.
 */
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { zhihu } from "./index.js";

describe("zhihu deliver (mocked)", () => {
  /** @type {typeof fetch | undefined} */
  let previousFetch;
  /** @type {Array<{ url: string, method: string, body?: string }>} */
  let calls = [];
  let loggedIn = true;
  let publishOk = true;
  let uploadOk = true;
  let nextDraftId = 90001;

  before(() => {
    previousFetch = globalThis.fetch;
  });

  after(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
    else delete globalThis.fetch;
  });

  beforeEach(() => {
    calls = [];
    loggedIn = true;
    publishOk = true;
    uploadOk = true;
    nextDraftId = 90001;

    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      const body = typeof init.body === "string" ? init.body : undefined;
      calls.push({ url, method, body });

      if (url.includes("www.zhihu.com/api/v4/me")) {
        if (!loggedIn) {
          return new Response("{}", { status: 401 });
        }
        return Response.json({ id: "u1", name: "知乎测试用户" });
      }

      if (url.includes("/api/uploaded_images") && method === "POST") {
        if (!uploadOk) {
          return new Response("upload denied", { status: 500 });
        }
        return Response.json({ src: "https://picx.zhimg.com/v2-linggo-cdn.png" });
      }

      if (url.includes("/api/articles/drafts") && method === "POST") {
        const id = nextDraftId++;
        return Response.json({ id });
      }

      const draftPatch = url.match(/\/api\/articles\/(\d+)\/draft$/);
      if (draftPatch && method === "PATCH") {
        return new Response("{}", { status: 200 });
      }

      const publishMatch = url.match(/\/api\/articles\/(\d+)\/publish$/);
      if (publishMatch && method === "PUT") {
        if (!publishOk) {
          return new Response(JSON.stringify({ error: { message: "need topic" } }), {
            status: 400,
          });
        }
        return new Response("{}", { status: 200 });
      }

      // data URI / remote image fetch used by media provider
      if (url.startsWith("data:image/") || url.startsWith("https://example.com/")) {
        return new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      }

      return new Response(`not mocked ${method} ${url}`, { status: 404 });
    };
  });

  afterEach(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
  });

  it("checkAuth fails when not logged in", async () => {
    loggedIn = false;
    const auth = await zhihu.checkAuth();
    assert.equal(auth.ok, false);
    assert.match(String(auth.error || ""), /auth HTTP 401|not logged in/i);
  });

  it("draft mode creates draft and does not publish", async () => {
    const result = await zhihu.deliver({
      title: "知乎草稿",
      contentHtml: "<p>正文</p>",
      deliveryMode: "draft",
      clientDeliveryKey: "outbox-zhihu-1",
    });
    assert.equal(result.externalId, "90001");
    assert.equal(result.published, false);
    assert.match(String(result.draftUrl), /90001\/edit/);
    assert.equal(
      calls.filter((c) => c.url.includes("/publish")).length,
      0,
      "draft mode must not call publish",
    );
  });

  it("publish mode creates then publishes", async () => {
    const result = await zhihu.deliver({
      title: "知乎直发",
      contentHtml: "<p>正文</p>",
      deliveryMode: "publish",
    });
    assert.equal(result.published, true);
    assert.match(String(result.articleUrl), /\/p\/90001$/);
    assert.ok(calls.some((c) => c.url.includes("/publish") && c.method === "PUT"));
  });

  it("publish failure after draft is partial (mentions draft id)", async () => {
    publishOk = false;
    await assert.rejects(
      () =>
        zhihu.deliver({
          title: "补话题",
          contentHtml: "<p>x</p>",
          deliveryMode: "publish",
        }),
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        assert.match(msg, /草稿已创建 90001/);
        assert.match(msg, /publish 400/);
        return true;
      },
    );
  });

  it("media soft-fail keeps original img src and still drafts", async () => {
    uploadOk = false;
    const html = '<p><img src="https://example.com/a.png"></p>';
    const result = await zhihu.deliver({
      title: "带图",
      contentHtml: html,
      deliveryMode: "draft",
    });
    assert.equal(result.published, false);
    const patch = calls.find((c) => c.url.includes("/draft") && c.method === "PATCH");
    assert.ok(patch?.body);
    const parsed = JSON.parse(patch.body);
    assert.match(parsed.content, /example\.com\/a\.png/);
    assert.doesNotMatch(parsed.content, /zhimg\.com\/v2-linggo/);
  });

  it("media success rewrites img to zhimg CDN before patch", async () => {
    const html = '<p><img src="https://example.com/a.png"></p>';
    await zhihu.deliver({
      title: "带图成功",
      contentHtml: html,
      deliveryMode: "draft",
    });
    const patch = calls.find((c) => c.url.includes("/draft") && c.method === "PATCH");
    assert.ok(patch?.body);
    const parsed = JSON.parse(patch.body);
    assert.match(parsed.content, /zhimg\.com\/v2-linggo-cdn/);
  });

  it("raw adapter double deliver creates two drafts (no platform idempotency)", async () => {
    await zhihu.deliver({
      title: "一次",
      contentHtml: "<p>a</p>",
      deliveryMode: "draft",
      clientDeliveryKey: "same-key",
    });
    await zhihu.deliver({
      title: "二次",
      contentHtml: "<p>b</p>",
      deliveryMode: "draft",
      clientDeliveryKey: "same-key",
    });
    const creates = calls.filter((c) => c.url.includes("/articles/drafts") && c.method === "POST");
    assert.equal(creates.length, 2, "adapter alone does not dedupe — SW guard must");
  });
});
