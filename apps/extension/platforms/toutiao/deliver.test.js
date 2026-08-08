import { describe, it, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { postToutiaoArticleDraft, postToutiaoArticlePublish } from "./write.js";
import { toutiao } from "./index.js";
import { TOUTIAO_PUBLISH_API, TOUTIAO_PUBLISH_PAGE } from "./constants.js";

describe("postToutiaoArticleDraft (community tutorial shape)", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("warms publish page then POSTs form-urlencoded save:0", async () => {
    /** @type {string[]} */
    const urls = [];
    /** @type {string | undefined} */
    let postBody;
    mock.method(globalThis, "fetch", async (url, opts = {}) => {
      const u = String(url);
      urls.push(u);
      if (u.includes("graphic/publish") && (!opts.method || opts.method === "GET")) {
        return { ok: true, status: 200, text: async () => "<html/>" };
      }
      if (u.startsWith(TOUTIAO_PUBLISH_API.split("?")[0]) || u.includes("/article/publish")) {
        postBody = String(opts.body || "");
        // Raw digits — JSON.stringify would already lose precision on this pgc_id.
        return {
          ok: true,
          status: 200,
          text: async () =>
            '{"data":{"pgc_id":7031386221209256455},"message":"保存成功"}',
        };
      }
      throw new Error("unexpected " + u);
    });

    const r = await postToutiaoArticleDraft({
      title: "测试标题",
      contentHtml: "<p>hello</p>",
    });
    assert.ok(urls.some((u) => u.includes("graphic/publish")));
    assert.ok(urls.some((u) => u.includes("/article/publish")));
    assert.match(String(postBody), /save=0/);
    assert.match(String(postBody), /title=%E6%B5%8B%E8%AF%95%E6%A0%87%E9%A2%98|title=测试标题/);
    assert.equal(r.pgcId, "7031386221209256455");
    assert.equal(r.draftUrl, `${TOUTIAO_PUBLISH_PAGE}?pgc_id=7031386221209256455`);
  });

  it("throws when data missing", async () => {
    mock.method(globalThis, "fetch", async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ message: "fail" }),
    }));
    await assert.rejects(
      () => postToutiaoArticleDraft({ title: "t", contentHtml: "<p>x</p>" }),
      /无 data|fail/,
    );
  });
});

describe("postToutiaoArticlePublish (live capture save:1)", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("POSTs save:1 entrance=main and accepts 提交成功", async () => {
    /** @type {string | undefined} */
    let postBody;
    mock.method(globalThis, "fetch", async (url, opts = {}) => {
      const u = String(url);
      if (u.includes("/article/publish")) {
        postBody = String(opts.body || "");
        return {
          ok: true,
          status: 200,
          text: async () =>
            '{"code":0,"data":{"pgc_id":"7671600466140201518"},"err_no":0,"message":"提交成功","reason":"提交成功"}',
        };
      }
      throw new Error("unexpected " + u);
    });

    const r = await postToutiaoArticlePublish({
      pgcId: "7671600466140201518",
      title: "你好",
      contentHtml: "<p>我是王大洋呀</p>",
    });
    assert.match(String(postBody), /save=1/);
    assert.match(String(postBody), /entrance=main/);
    assert.match(String(postBody), /pgc_id=7671600466140201518/);
    assert.equal(r.pgcId, "7671600466140201518");
  });

  it("rejects 保存成功 when save:1 was intended", async () => {
    mock.method(globalThis, "fetch", async () => ({
      ok: true,
      status: 200,
      text: async () =>
        '{"code":0,"data":{"pgc_id":"1"},"message":"保存成功","reason":"保存成功"}',
    }));
    await assert.rejects(
      () =>
        postToutiaoArticlePublish({
          pgcId: "1",
          title: "t",
          contentHtml: "<p>x</p>",
        }),
      /保存成功|未进入提交/,
    );
  });
});

describe("toutiao adapter", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("declares draft and publish capabilities", () => {
    assert.ok(toutiao.capabilities.includes("draft"));
    assert.ok(toutiao.capabilities.includes("publish"));
    assert.equal(toutiao.transportSpecId, "toutiao");
    assert.equal(typeof toutiao.deliver, "function");
    assert.equal(typeof toutiao.checkSession, "function");
  });

  it("deliver draft creates draft and never claims published", async () => {
    mock.method(globalThis, "fetch", async (url, opts = {}) => {
      const u = String(url);
      if (u.includes("get_media_info")) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({ data: { user: { id: 1, screen_name: "作者" } } }),
        };
      }
      if (u.includes("graphic/publish") && (!opts.method || opts.method === "GET")) {
        return { ok: true, status: 200, text: async () => "<html/>" };
      }
      if (u.includes("/article/publish")) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ data: { pgc_id: 99 }, message: "保存成功" }),
        };
      }
      return { ok: true, status: 200, text: async () => "{}" };
    });

    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
        ResourceType: { XMLHTTPREQUEST: "xmlhttprequest" },
        getDynamicRules: async () => [],
        updateDynamicRules: async () => {},
      },
    };

    const result = await toutiao.deliver({
      jobId: "j1",
      outboxId: "o1",
      platform: "toutiao",
      title: "标题",
      contentHtml: "<p>正文</p>",
      deliveryMode: "draft",
      clientDeliveryKey: "j1:0:o1",
    });
    assert.equal(result.published, false);
    assert.equal(result.externalId, "99");
    assert.match(String(result.draftUrl), /pgc_id=99/);
  });

  it("deliver publish does save:0 then save:1 and claims published", async () => {
    /** @type {string[]} */
    const saves = [];
    mock.method(globalThis, "fetch", async (url, opts = {}) => {
      const u = String(url);
      if (u.includes("get_media_info")) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({ data: { user: { id: 1, screen_name: "作者" } } }),
        };
      }
      if (u.includes("graphic/publish") && (!opts.method || opts.method === "GET")) {
        return { ok: true, status: 200, text: async () => "<html/>" };
      }
      if (u.includes("/article/publish")) {
        const body = String(opts.body || "");
        const save = new URLSearchParams(body).get("save");
        saves.push(String(save));
        if (save === "0") {
          return {
            ok: true,
            status: 200,
            text: async () =>
              '{"data":{"pgc_id":"7671600466140201518"},"message":"保存成功"}',
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () =>
            '{"code":0,"data":{"pgc_id":"7671600466140201518"},"message":"提交成功","reason":"提交成功"}',
        };
      }
      return { ok: true, status: 200, text: async () => "{}" };
    });

    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
        ResourceType: { XMLHTTPREQUEST: "xmlhttprequest" },
        getDynamicRules: async () => [],
        updateDynamicRules: async () => {},
      },
    };

    const result = await toutiao.deliver({
      jobId: "j2",
      outboxId: "o2",
      platform: "toutiao",
      title: "你好",
      contentHtml: "<p>正文</p>",
      deliveryMode: "publish",
      clientDeliveryKey: "j2:0:o2",
    });
    assert.deepEqual(saves, ["0", "1"]);
    assert.equal(result.published, true);
    assert.equal(result.externalId, "7671600466140201518");
  });

  it("publish failure after draft surfaces draft link (partial)", async () => {
    mock.method(globalThis, "fetch", async (url, opts = {}) => {
      const u = String(url);
      if (u.includes("get_media_info")) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({ data: { user: { id: 1, screen_name: "作者" } } }),
        };
      }
      if (u.includes("graphic/publish") && (!opts.method || opts.method === "GET")) {
        return { ok: true, status: 200, text: async () => "<html/>" };
      }
      if (u.includes("/article/publish")) {
        const save = new URLSearchParams(String(opts.body || "")).get("save");
        if (save === "0") {
          return {
            ok: true,
            status: 200,
            text: async () => '{"data":{"pgc_id":"55"},"message":"保存成功"}',
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () =>
            '{"code":1,"data":{"pgc_id":"55"},"message":"账号受限"}',
        };
      }
      return { ok: true, status: 200, text: async () => "{}" };
    });

    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
        ResourceType: { XMLHTTPREQUEST: "xmlhttprequest" },
        getDynamicRules: async () => [],
        updateDynamicRules: async () => {},
      },
    };

    await assert.rejects(
      () =>
        toutiao.deliver({
          jobId: "j3",
          outboxId: "o3",
          platform: "toutiao",
          title: "标题",
          contentHtml: "<p>正文</p>",
          deliveryMode: "publish",
          clientDeliveryKey: "j3:0:o3",
        }),
      /草稿已写入|pgc_id=55|账号受限/,
    );
  });
});
