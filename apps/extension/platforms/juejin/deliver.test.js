/**
 * Juejin deliver contract — mocked fetch / DNR (no live login).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  JUEJIN_MSG_DNR_MISSING,
  JUEJIN_MSG_NEED_LOGIN,
  juejin,
} from "./index.js";
import { JUEJIN_DNR_IDS, clearTransportEnsureInflight } from "../shared/transport.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(HERE, "index.js"), "utf8");

describe("juejin deliver (mocked)", () => {
  /** @type {typeof fetch | undefined} */
  let previousFetch;
  /** @type {any} */
  let previousChrome;
  /** @type {Array<{ url: string, method: string, body?: string }>} */
  let calls = [];
  /** @type {any[]} */
  let dnrAdded = [];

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
    dnrAdded = [];
    clearTransportEnsureInflight();
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
        ResourceType: { XMLHTTPREQUEST: "xmlhttprequest" },
        getDynamicRules: async () => [],
        updateDynamicRules: async ({ addRules }) => {
          dnrAdded.push(...(addRules || []));
        },
      },
      cookies: { get: async () => null, getAll: async () => [] },
    };

    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      const body = typeof init.body === "string" ? init.body : undefined;
      calls.push({ url, method, body });

      if (url.includes("/user_api/v1/user/get")) {
        return Response.json({
          err_no: 0,
          data: { user_id: "u1", user_name: "掘金用户" },
        });
      }
      if (url.includes("/user_api/v1/sys/token") && method === "HEAD") {
        return new Response(null, {
          status: 200,
          headers: { "x-ware-csrf-token": "0,csrf-token-value,2" },
        });
      }
      if (url.includes("/article_draft/create") && method === "POST") {
        return Response.json({ err_no: 0, data: { id: "draft-88" } });
      }
      if (url.includes("/article/publish") && method === "POST") {
        return Response.json({ err_no: 0, data: { article_id: "post-99" } });
      }
      return new Response(`not mocked ${method} ${url}`, { status: 404 });
    };
  });

  afterEach(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
    clearTransportEnsureInflight();
  });

  it("declares transportSpec + mediaProvider; no inline ImageX/AWS", () => {
    assert.equal(juejin.transportSpecId, "juejin");
    assert.equal(juejin.mediaProviderId, "juejin-imagex");
    assert.equal(typeof juejin.ensureTransport, "undefined");
    assert.doesNotMatch(SRC, /ensureTransport\s*\(/);
    assert.doesNotMatch(SRC, /gen_token|ApplyImageUpload|Content-CRC32|signAws4/);
    assert.match(SRC, /prepareDeliverMedia\(this/);
    assert.doesNotMatch(SRC, /applyMediaProvider\(this\.mediaProviderId/);
  });

  it("declares features.taxonomy (deliver reads job.taxonomy)", () => {
    assert.equal(juejin.features?.taxonomy, true);
  });

  it("draft mode creates draft and never calls publish", async () => {
    const result = await juejin.deliver({
      title: "草稿题",
      contentMarkdown: "# hi\n\n正文足够长用来生成摘要一二三四五六七八九十",
      contentHtml: "",
      deliveryMode: "draft",
    });
    assert.equal(result.externalId, "draft-88");
    assert.equal(result.published, false);
    assert.match(String(result.draftUrl), /editor\/drafts\/draft-88/);
    assert.equal(
      calls.filter((c) => c.url.includes("/article/publish")).length,
      0,
    );
    const create = calls.find((c) => c.url.includes("article_draft/create"));
    assert.ok(create?.body);
    assert.match(create.url, /[?&]aid=2608/);
    const me = calls.find((c) => c.url.includes("/user_api/v1/user/get"));
    assert.ok(me);
    assert.match(me.url, /[?&]aid=2608/);
    const body = JSON.parse(create.body);
    assert.equal(body.category_id, "0");
    assert.deepEqual(body.tag_ids, []);
    assert.ok(String(body.brief_content).length >= 50);
    assert.ok(dnrAdded.some((r) => r.id === JUEJIN_DNR_IDS.api));
  });

  it("checkAuth: err_no=2 参数错误 is not 需登录 (aid regression)", async () => {
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("/user_api/v1/user/get") && !/[?&]aid=/.test(url)) {
        return Response.json({ err_no: 2, err_msg: "参数错误", data: null });
      }
      if (url.includes("/user_api/v1/user/get")) {
        return Response.json({
          err_no: 0,
          data: { user_id: "u1", user_name: "掘金用户" },
        });
      }
      return new Response("not mocked", { status: 404 });
    };
    const auth = await juejin.checkAuth();
    assert.equal(auth.ok, true);
    assert.equal(auth.name, "掘金用户");
  });

  it("publish mode returns post URL from article_id", async () => {
    const result = await juejin.deliver({
      title: "直发",
      contentMarkdown: "md body enough for brief padding pad pad pad pad pad",
      contentHtml: "",
      deliveryMode: "publish",
    });
    assert.equal(result.published, true);
    assert.equal(result.externalId, "post-99");
    assert.match(String(result.articleUrl), /juejin\.cn\/post\/post-99/);
  });

  it("consumes taxonomy.categoryId / tagIds / columnIds when present", async () => {
    await juejin.deliver({
      title: "带分类",
      contentMarkdown: "正文足够长用来生成摘要一二三四五六七八九十十一十二",
      contentHtml: "",
      deliveryMode: "publish",
      taxonomy: {
        categoryId: "6809637767543259144",
        tagIds: ["6809640407484334093"],
        columnIds: ["col-1"],
      },
    });
    const create = calls.find((c) => c.url.includes("article_draft/create"));
    const createBody = JSON.parse(create.body);
    assert.equal(createBody.category_id, "6809637767543259144");
    assert.deepEqual(createBody.tag_ids, ["6809640407484334093"]);
    const pub = calls.find((c) => c.url.includes("/article/publish"));
    const pubBody = JSON.parse(pub.body);
    assert.deepEqual(pubBody.column_ids, ["col-1"]);
  });

  it("business err_no on publish includes draft editor URL", async () => {
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      if (url.includes("/user_api/v1/user/get")) {
        return Response.json({ err_no: 0, data: { user_id: "u1", user_name: "u" } });
      }
      if (url.includes("/sys/token")) {
        return new Response(null, {
          status: 200,
          headers: { "x-ware-csrf-token": "0,tok,1" },
        });
      }
      if (url.includes("article_draft/create")) {
        return Response.json({ err_no: 0, data: { id: "d1" } });
      }
      if (url.includes("/article/publish")) {
        return Response.json({ err_no: 1, err_msg: "请选择分类" });
      }
      return new Response("no", { status: 404 });
    };

    await assert.rejects(
      () =>
        juejin.deliver({
          title: "x",
          contentMarkdown: "正文足够长用来生成摘要一二三四五六七八九十十一十二",
          contentHtml: "",
          deliveryMode: "publish",
        }),
      (err) => {
        assert.match(String(err.message), /请选择分类/);
        assert.match(String(err.message), /editor\/drafts\/d1/);
        assert.doesNotMatch(String(err.message), /err_no|HTTP 404|stack/i);
        return true;
      },
    );
  });

  it("rejects when not logged in", async () => {
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("user/get")) {
        return Response.json({ err_no: 0, data: {} });
      }
      return new Response("no", { status: 404 });
    };
    await assert.rejects(
      () =>
        juejin.deliver({
          title: "x",
          contentMarkdown: "m".repeat(60),
          contentHtml: "",
          deliveryMode: "draft",
        }),
      (err) => {
        assert.match(String(err.message), new RegExp(JUEJIN_MSG_NEED_LOGIN.slice(0, 4)));
        return true;
      },
    );
  });

  it("fails fast when DNR unavailable", async () => {
    globalThis.chrome = { runtime: { id: "x" } };
    await assert.rejects(
      () =>
        juejin.deliver({
          title: "x",
          contentMarkdown: "m".repeat(60),
          contentHtml: "",
          deliveryMode: "draft",
        }),
      (err) => {
        assert.equal(String(err.message), JUEJIN_MSG_DNR_MISSING);
        return true;
      },
    );
  });
});
