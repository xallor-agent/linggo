/**
 * J4 — juejin category briefs parse + list URL.
 */
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  JUEJIN_CATEGORY_BRIEFS_URL,
  listJuejinCategories,
  parseJuejinCategoryBriefs,
} from "./categories.js";

const LIVE_FIXTURE = {
  err_no: 0,
  err_msg: "success",
  data: [
    { category_id: "6809637767543259144", category_name: "前端" },
    { category_id: "6809637769959178254", category_name: "后端" },
    { category_id: "6809637771511070734", category_name: " Android " },
  ],
};

describe("parseJuejinCategoryBriefs", () => {
  it("maps category_id / category_name from live-shaped fixture", () => {
    assert.deepEqual(parseJuejinCategoryBriefs(LIVE_FIXTURE), [
      { id: "6809637767543259144", name: "前端" },
      { id: "6809637769959178254", name: "后端" },
      { id: "6809637771511070734", name: "Android" },
    ]);
  });

  it("returns [] on err_no / missing data", () => {
    assert.deepEqual(parseJuejinCategoryBriefs({ err_no: 1, err_msg: "fail" }), []);
    assert.deepEqual(parseJuejinCategoryBriefs({ err_no: 0 }), []);
    assert.deepEqual(parseJuejinCategoryBriefs(null), []);
  });

  it("skips rows without category_id", () => {
    assert.deepEqual(
      parseJuejinCategoryBriefs({
        err_no: 0,
        data: [{ category_name: "无 id" }, { category_id: "1", category_name: "ok" }],
      }),
      [{ id: "1", name: "ok" }],
    );
  });
});

describe("listJuejinCategories", () => {
  /** @type {typeof fetch | undefined} */
  let previousFetch;
  /** @type {string[]} */
  let urls = [];

  before(() => {
    previousFetch = globalThis.fetch;
  });

  after(() => {
    if (previousFetch) globalThis.fetch = previousFetch;
    else delete globalThis.fetch;
  });

  beforeEach(() => {
    urls = [];
    globalThis.fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      return new Response(JSON.stringify(LIVE_FIXTURE), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
  });

  it("GETs query_category_briefs and returns parsed briefs", async () => {
    const list = await listJuejinCategories();
    assert.equal(urls.length, 1);
    assert.equal(urls[0], JUEJIN_CATEGORY_BRIEFS_URL);
    assert.match(JUEJIN_CATEGORY_BRIEFS_URL, /tag_api\/v1\/query_category_briefs/);
    assert.equal(list[0]?.name, "前端");
    assert.equal(list.length, 3);
  });

  it("throws product-facing error on HTTP failure", async () => {
    globalThis.fetch = async () => new Response("nope", { status: 401 });
    await assert.rejects(() => listJuejinCategories(), /分类列表失败/);
  });
});
