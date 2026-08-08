/**
 * CSDN deliver contract — mocked signed APIs (no live login).
 */
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { csdn } from "./index.js";

describe("csdn deliver (mocked)", () => {
  /** @type {typeof fetch | undefined} */
  let previousFetch;
  /** @type {any} */
  let previousChrome;
  /** @type {Array<{ url: string, method: string, body?: string }>} */
  let calls = [];

  before(() => {
    previousFetch = globalThis.fetch;
    previousChrome = globalThis.chrome;
  });

  after(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
    else delete globalThis.fetch;
    if (previousChrome !== undefined) globalThis.chrome = previousChrome;
    else delete globalThis.chrome;
  });

  beforeEach(() => {
    calls = [];
    globalThis.chrome = {
      cookies: {
        get: async ({ name } = {}) => {
          if (name === "UserName") return { value: "csdn_user" };
          if (name === "UserNick") return { value: "CSDN%E6%98%B5%E7%A7%B0" };
          return null;
        },
        getAll: async () => [],
      },
    };

    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      const body = typeof init.body === "string" ? init.body : undefined;
      calls.push({ url, method, body });

      if (url.includes("/editor/getBaseInfo")) {
        return Response.json({
          code: 200,
          data: { name: "csdn_user", nickname: "CSDN昵称" },
        });
      }

      if (url.includes("/mdeditor/saveArticle") && method === "POST") {
        const parsed = body ? JSON.parse(body) : {};
        return Response.json({
          code: 200,
          data: {
            id: 55001,
            url:
              parsed.pubStatus === "publish"
                ? "https://blog.csdn.net/csdn_user/article/details/55001"
                : undefined,
          },
        });
      }

      return new Response(`not mocked ${method} ${url}`, { status: 404 });
    };
  });

  afterEach(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
  });

  it("draft mode saves with pubStatus draft", async () => {
    const result = await csdn.deliver({
      title: "CSDN草稿",
      contentMarkdown: "# hi",
      contentHtml: "<p>hi</p>",
      deliveryMode: "draft",
      clientDeliveryKey: "outbox-csdn-1",
    });
    assert.equal(result.externalId, "55001");
    assert.equal(result.published, false);
    assert.match(String(result.draftUrl), /articleId=55001/);
    assert.equal(
      calls.filter((c) => c.url.includes("getBaseInfo")).length,
      0,
      "deliver uses checkSession cookies, not sidebar getBaseInfo",
    );
    const save = calls.find((c) => c.url.includes("saveArticle"));
    assert.ok(save?.body);
    const body = JSON.parse(save.body);
    assert.equal(body.pubStatus, "draft");
    assert.equal(body.status, 2);
  });

  it("publish mode saves with pubStatus publish", async () => {
    const result = await csdn.deliver({
      title: "CSDN直发",
      contentMarkdown: "md",
      contentHtml: "<p>html</p>",
      deliveryMode: "publish",
    });
    assert.equal(result.published, true);
    const save = calls.find((c) => c.url.includes("saveArticle"));
    const body = JSON.parse(save.body);
    assert.equal(body.pubStatus, "publish");
    assert.equal(body.status, 0);
  });

  it("rejects when not logged in", async () => {
    globalThis.chrome = {
      cookies: {
        get: async () => null,
        getAll: async () => [],
      },
    };
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("getBaseInfo")) {
        return Response.json({ code: 401 });
      }
      return new Response("no", { status: 404 });
    };
    await assert.rejects(
      () =>
        csdn.deliver({
          title: "x",
          contentMarkdown: "m",
          contentHtml: "<p>h</p>",
          deliveryMode: "draft",
        }),
      /not logged in/i,
    );
  });

  it("declares csdn-obs media provider (no inline upload orchestration in index)", async () => {
    assert.equal(csdn.mediaProviderId, "csdn-obs");
    const { readFileSync } = await import("node:fs");
    const { dirname, join } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "index.js"), "utf8");
    assert.doesNotMatch(src, /direct\/upload\/signature|uploadImageSrc|AccessKeyId/);
    assert.match(src, /prepareDeliverMedia\(this/);
    assert.doesNotMatch(src, /applyMediaProvider\(this\.mediaProviderId/);
    assert.match(src, /mediaProviderId:\s*"csdn-obs"/);
  });
});
