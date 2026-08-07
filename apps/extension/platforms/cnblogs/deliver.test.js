/**
 * Cnblogs deliver contract — mocked fetch / cookies / DNR (no live login).
 *
 * Anti false-green rules:
 * - Sidebar「可用」+ deliver fail with invented `api/user` gate = product bug.
 * - deliver path must not hit i.cnblogs.com/api/user (assert apiUserHits === 0).
 * - Unknown 4xx must not green sidebar write-ready.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  cnblogs,
  CNBLOGS_BLOG_PROBE_TITLE,
  CNBLOGS_MSG_BLOG_NOT_OPENED,
  CNBLOGS_MSG_DNR_MISSING,
  CNBLOGS_MSG_NEED_LOGIN,
  CNBLOGS_USING_EDITOR_ID,
  formatCnblogsWriteError,
  pickRawCnblogsXsrf,
} from "./index.js";
import { CNBLOGS_DNR_IDS } from "../shared/header-rules.js";
import { authResultToUiState } from "../shared/auth-ui.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const CNBLOGS_SRC = readFileSync(join(HERE, "index.js"), "utf8");

describe("formatCnblogsWriteError", () => {
  it("maps 401 to session message", () => {
    assert.match(formatCnblogsWriteError(401, ""), /未登录或登录已过期/);
  });

  it("包装未开通博客为产品文案（无 HTTP/DNR/JSON）", () => {
    const body = JSON.stringify({ errors: ["您没有开启博客！"], type: 2 });
    const msg = formatCnblogsWriteError(403, body);
    assert.equal(msg, CNBLOGS_MSG_BLOG_NOT_OPENED);
    assert.doesNotMatch(msg, /HTTP|DNR|XSRF|errors|type/);
  });

  it("opaque 403 stays non-technical and does not assume 未开通", () => {
    const msg = formatCnblogsWriteError(403, "antiforgery");
    assert.match(msg, /拒绝了本次投递/);
    assert.doesNotMatch(msg, /HTTP|DNR|XSRF|antiforgery|还没有开通/);
  });
});

describe("cnblogs deliver (mocked)", () => {
  /** @type {typeof fetch | undefined} */
  let previousFetch;
  /** @type {any} */
  let previousChrome;
  /** @type {Array<{ url: string, init?: RequestInit }>} */
  let posts = [];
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
    posts = [];
    dnrAdded = [];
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
      cookies: {
        get: async ({ name }) => {
          if (name === "XSRF-TOKEN") return { value: "test-xsrf%2Braw" };
          if (name === ".Cnblogs.AspNetCore.Cookies") return { value: "session" };
          return null;
        },
        getAll: async ({ domain, name } = {}) => {
          if (name === "XSRF-TOKEN") {
            return [
              {
                name: "XSRF-TOKEN",
                value: "test-xsrf%2Braw",
                domain: domain || ".cnblogs.com",
              },
            ];
          }
          return [];
        },
      },
    };

    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();

      if (url.includes("account.cnblogs.com/user/userinfo")) {
        return new Response(
          '[<a href="https://home.cnblogs.com/u/wangandy/">王大祥</a>]',
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      if (url.includes("i.cnblogs.com/api/user")) {
        return Response.json({ spaceUserId: 1, blogApp: "wangandy" });
      }
      if (url.includes("home.cnblogs.com/user/CurrentUserInfo")) {
        return new Response('<a href="/u/wangandy/">王大祥</a>', { status: 200 });
      }
      if (url.includes("i.cnblogs.com/posts/edit")) {
        return new Response("ok", { status: 200 });
      }
      if (url.includes("i.cnblogs.com/api/posts") && method === "POST") {
        posts.push({ url, init });
        return Response.json({ id: 777001 });
      }
      return new Response("not mocked", { status: 404 });
    };
  });

  afterEach(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
  });

  it("installs DNR Origin/Referer before POST", async () => {
    await cnblogs.deliver({
      title: "联调标题",
      contentMarkdown: "联调正文",
      contentHtml: "",
      deliveryMode: "draft",
    });
    assert.ok(dnrAdded.some((r) => r.id === CNBLOGS_DNR_IDS.i));
    assert.equal(posts.length, 1);
  });

  it("fails fast when DNR unavailable", async () => {
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      cookies: globalThis.chrome.cookies,
    };
    await assert.rejects(
      () =>
        cnblogs.deliver({
          title: "x",
          contentMarkdown: "y",
          deliveryMode: "draft",
        }),
      (err) => {
        assert.equal(err instanceof Error ? err.message : String(err), CNBLOGS_MSG_DNR_MISSING);
        return true;
      },
    );
  });

  it("checkAuth → need_reload when DNR unavailable (not 待确认开通)", async () => {
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      cookies: globalThis.chrome.cookies,
    };
    const auth = await cnblogs.checkAuth();
    assert.equal(auth.ok, false);
    assert.equal(auth.code, "need_reload");
    assert.equal(auth.error, CNBLOGS_MSG_DNR_MISSING);
    const ui = authResultToUiState(auth);
    assert.equal(ui.setupKind, "reload");
    assert.equal(ui.actionLabel, "打开扩展页");
  });

  it("POSTs markdown draft with isDraft/isMarkdown when claim payload is ready", async () => {
    const result = await cnblogs.deliver({
      title: "联调标题",
      contentMarkdown: "联调正文",
      contentHtml: "",
      deliveryMode: "draft",
    });

    assert.equal(posts.length, 1);
    const body = JSON.parse(String(posts[0].init?.body || "{}"));
    assert.equal(body.title, "联调标题");
    assert.equal(body.postBody, "联调正文");
    assert.equal(body.isDraft, true);
    assert.equal(body.isMarkdown, true);
    assert.equal(String(posts[0].init?.headers?.["x-xsrf-token"] || ""), "test-xsrf%2Braw");
    assert.equal(posts[0].init?.headers?.Origin, undefined);
    assert.equal(posts[0].init?.headers?.Referer, undefined);
    assert.deepEqual(result, {
      externalId: "777001",
      draftUrl: "https://i.cnblogs.com/articles/edit;postId=777001",
      articleUrl: "https://i.cnblogs.com/articles/edit;postId=777001",
      published: false,
    });
  });

  it("surfaces live 403 未开启博客 body (available login ≠ can write)", async () => {
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      if (url.includes("i.cnblogs.com/api/user")) {
        return Response.json({ spaceUserId: 1, blogApp: "wangandy" });
      }
      if (url.includes("account.cnblogs.com/user/userinfo")) {
        return new Response('[<a href="/u/wangandy/">王大祥</a>]', { status: 200 });
      }
      if (url.includes("home.cnblogs.com/user/CurrentUserInfo")) {
        return new Response('<a href="/u/wangandy/">王大祥</a>', { status: 200 });
      }
      if (url.includes("i.cnblogs.com/posts/edit")) {
        return new Response("ok", { status: 200 });
      }
      if (url.includes("i.cnblogs.com/api/posts") && method === "POST") {
        return new Response(JSON.stringify({ errors: ["您没有开启博客！"], type: 2 }), {
          status: 403,
        });
      }
      return new Response("not mocked", { status: 404 });
    };

    await assert.rejects(
      () =>
        cnblogs.deliver({
          title: "x",
          contentMarkdown: "y",
          deliveryMode: "draft",
        }),
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        assert.equal(msg, CNBLOGS_MSG_BLOG_NOT_OPENED);
        assert.doesNotMatch(msg, /HTTP|DNR|XSRF|未登录或登录已过期/);
        return true;
      },
    );
  });

  it("checkAuth available when non-empty probe gets whitelisted validation 4xx", async () => {
    /** @type {string[]} */
    const postBodies = [];
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      if (url.includes("account.cnblogs.com/user/userinfo")) {
        return new Response(
          '[<a href="https://home.cnblogs.com/u/wangandy/">王大祥</a>]',
          { status: 200 },
        );
      }
      if (url.includes("i.cnblogs.com/api/user")) {
        return new Response("unauthorized", { status: 401 });
      }
      if (url.includes("home.cnblogs.com/user/CurrentUserInfo")) {
        return new Response("login", { status: 200 });
      }
      if (url.includes("i.cnblogs.com/posts/edit")) {
        return new Response("<!doctype html><div id=app></div>", { status: 200 });
      }
      if (url.includes("i.cnblogs.com/api/posts") && method === "POST") {
        postBodies.push(String(init.body || ""));
        return new Response(JSON.stringify({ errors: ["内容包含敏感词"] }), { status: 400 });
      }
      if (url.includes("i.cnblogs.com/api/posts") && method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return new Response("not mocked", { status: 404 });
    };

    const auth = await cnblogs.checkAuth();
    assert.equal(auth.ok, true);
    assert.equal(auth.name, "王大祥");
    const probe = JSON.parse(postBodies[0] || "{}");
    assert.equal(probe.title, CNBLOGS_BLOG_PROBE_TITLE);
    assert.equal(probe.usingEditorId, CNBLOGS_USING_EDITOR_ID);
    assert.match(probe.title, /Linggo/);
  });

  it("checkAuth → inconclusive on unknown 4xx (not false 可用)", async () => {
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      if (url.includes("account.cnblogs.com/user/userinfo")) {
        return new Response(
          '[<a href="https://home.cnblogs.com/u/wangandy/">王大祥</a>]',
          { status: 200 },
        );
      }
      if (url.includes("i.cnblogs.com/api/user")) {
        return Response.json({ spaceUserId: 1, blogApp: "wangandy" });
      }
      if (url.includes("home.cnblogs.com/user/CurrentUserInfo")) {
        return new Response('<a href="/u/wangandy/">王大祥</a>', { status: 200 });
      }
      if (url.includes("i.cnblogs.com/posts/edit")) {
        return new Response("<!doctype html><div id=app></div>", { status: 200 });
      }
      if (url.includes("i.cnblogs.com/api/posts") && method === "POST") {
        return new Response(JSON.stringify({ errors: ["未知校验失败"] }), { status: 400 });
      }
      return new Response("not mocked", { status: 404 });
    };

    const auth = await cnblogs.checkAuth();
    assert.equal(auth.ok, false);
    assert.equal(auth.code, "inconclusive");
  });

  it("checkAuth: HTML editor marker + unknown write 4xx must NOT be 可用", async () => {
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      if (url.includes("account.cnblogs.com/user/userinfo")) {
        return new Response(
          '[<a href="https://home.cnblogs.com/u/wangandy/">王大祥</a>]',
          { status: 200 },
        );
      }
      if (url.includes("i.cnblogs.com/api/user")) {
        return Response.json({ spaceUserId: 1, blogApp: "wangandy" });
      }
      if (url.includes("home.cnblogs.com/user/CurrentUserInfo")) {
        return new Response('<a href="/u/wangandy/">王大祥</a>', { status: 200 });
      }
      if (url.includes("i.cnblogs.com/posts/edit")) {
        return new Response('<div data-isMarkdown="true">写随笔</div>', { status: 200 });
      }
      if (url.includes("i.cnblogs.com/api/posts") && method === "POST") {
        return new Response(JSON.stringify({ errors: ["未知校验失败"] }), { status: 400 });
      }
      return new Response("not mocked", { status: 404 });
    };

    const auth = await cnblogs.checkAuth();
    assert.equal(auth.ok, false);
    assert.equal(auth.code, "inconclusive");
  });

  it("checkAuth → need_login when write probe returns 401 (stale cookie)", async () => {
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      if (url.includes("account.cnblogs.com/user/userinfo")) {
        return new Response(
          '[<a href="https://home.cnblogs.com/u/wangandy/">王大祥</a>]',
          { status: 200 },
        );
      }
      if (url.includes("i.cnblogs.com/api/user")) {
        return Response.json({ spaceUserId: 1, blogApp: "wangandy" });
      }
      if (url.includes("home.cnblogs.com/user/CurrentUserInfo")) {
        return new Response('<a href="/u/wangandy/">王大祥</a>', { status: 200 });
      }
      if (url.includes("i.cnblogs.com/posts/edit")) {
        return new Response("<!doctype html><div id=app></div>", { status: 200 });
      }
      if (url.includes("i.cnblogs.com/api/posts") && method === "POST") {
        return new Response("unauthorized", { status: 401 });
      }
      return new Response("not mocked", { status: 404 });
    };

    const auth = await cnblogs.checkAuth();
    assert.equal(auth.ok, false);
    assert.equal(auth.code, undefined);
    assert.equal(auth.error, CNBLOGS_MSG_NEED_LOGIN);
    assert.equal(authResultToUiState(auth).kind, "need_login");
  });

  it("checkAuth → need_blog when write API returns 未开启博客 (SPA shell alone is not enough)", async () => {
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      if (url.includes("account.cnblogs.com/user/userinfo")) {
        return new Response(
          '[<a href="https://home.cnblogs.com/u/wangandy/">王大祥</a>]',
          { status: 200 },
        );
      }
      if (url.includes("i.cnblogs.com/api/user")) {
        return Response.json({ spaceUserId: 1, blogApp: "wangandy" });
      }
      if (url.includes("home.cnblogs.com/user/CurrentUserInfo")) {
        return new Response('<a href="/u/wangandy/">王大祥</a>', { status: 200 });
      }
      if (url.includes("i.cnblogs.com/posts/edit")) {
        return new Response("<!doctype html><div id=app></div>", { status: 200 });
      }
      if (url.includes("i.cnblogs.com/api/posts") && method === "POST") {
        return new Response(JSON.stringify({ errors: ["您没有开启博客！"], type: 2 }), {
          status: 403,
        });
      }
      return new Response("not mocked", { status: 404 });
    };

    const auth = await cnblogs.checkAuth();
    assert.equal(auth.ok, false);
    assert.equal(auth.code, "need_blog");
    assert.equal(auth.name, "王大祥");
  });

  it("deliver does not hit api/user at all (community control flow)", async () => {
    let apiUserHits = 0;
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = String(init.method || "GET").toUpperCase();
      if (url.includes("account.cnblogs.com/user/userinfo")) {
        return new Response(
          '[<a href="https://home.cnblogs.com/u/wangandy/">王大祥</a>]',
          { status: 200 },
        );
      }
      if (url.includes("i.cnblogs.com/api/user")) {
        apiUserHits += 1;
        return new Response("unauthorized", { status: 401 });
      }
      if (url.includes("home.cnblogs.com/user/CurrentUserInfo")) {
        return new Response('<a href="/u/wangandy/">王大祥</a>', { status: 200 });
      }
      if (url.includes("i.cnblogs.com/posts/edit")) {
        return new Response("ok", { status: 200 });
      }
      if (url.includes("i.cnblogs.com/api/posts") && method === "POST") {
        posts.push({ url, init });
        return Response.json({ id: 888 });
      }
      return new Response("not mocked", { status: 404 });
    };

    const result = await cnblogs.deliver({
      title: "x",
      contentMarkdown: "y",
      deliveryMode: "draft",
    });
    assert.equal(result.externalId, "888");
    assert.equal(posts.length, 1);
    assert.equal(apiUserHits, 0);
  });

  it("source must not reintroduce 写会话未就绪", () => {
    assert.doesNotMatch(CNBLOGS_SRC, /写会话未就绪/);
  });

  it("pickRawCnblogsXsrf keeps %2B (no decodeURIComponent)", () => {
    assert.equal(
      pickRawCnblogsXsrf([
        { name: "XSRF-TOKEN", value: "CfDJ8%2Babc", domain: ".cnblogs.com" },
      ]),
      "CfDJ8%2Babc",
    );
  });

  it("rejects publish mode (draft-only platform)", async () => {
    await assert.rejects(
      () =>
        cnblogs.deliver({
          title: "x",
          contentMarkdown: "y",
          deliveryMode: "publish",
        }),
      /仅支持草稿/,
    );
    assert.equal(posts.length, 0);
  });

  it("rejects missing contentMarkdown from Linggo claim", async () => {
    await assert.rejects(
      () =>
        cnblogs.deliver({
          title: "x",
          contentMarkdown: "",
          deliveryMode: "draft",
        }),
      /contentMarkdown/,
    );
  });
});
