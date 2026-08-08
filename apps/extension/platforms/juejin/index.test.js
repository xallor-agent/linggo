/**
 * Juejin pure helpers — no network / chrome.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  JUEJIN_AID,
  formatJuejinWriteError,
  juejinApiUrl,
  makeJuejinBrief,
  parseJuejinApiError,
  parseJuejinCsrfWareToken,
} from "./index.js";

const srcPath = join(dirname(fileURLToPath(import.meta.url)), "index.js");

describe("juejin source locks (anti fake-green)", () => {
  it("deliver must not invent write-session / blog-gate strings", () => {
    const src = readFileSync(srcPath, "utf8");
    const deliver = src.match(/async deliver\([\s\S]*?\n  \},/);
    assert.ok(deliver, "deliver() block should be found");
    assert.doesNotMatch(deliver[0], /写会话未就绪|还没有开通|probeApiUser/);
    assert.doesNotMatch(deliver[0], /ensureTransport\s*\(/);
    assert.match(deliver[0], /ensureTransportSpec\s*\(\s*["']juejin["']\s*\)/);
  });

  it("auth probe uses juejinApiUrl (aid required — bare path → 参数错误假需登录)", () => {
    const src = readFileSync(srcPath, "utf8");
    assert.match(src, /juejinApiUrl\(\s*["']\/user_api\/v1\/user\/get["']/);
    assert.doesNotMatch(
      src,
      /fetchJsonWithCreds\(\s*["']https:\/\/api\.juejin\.cn\/user_api\/v1\/user\/get["']/,
    );
  });
});

describe("juejinApiUrl", () => {
  it("always appends aid=2608 and spider=0", () => {
    const u = new URL(juejinApiUrl("/user_api/v1/user/get"));
    assert.equal(u.origin, "https://api.juejin.cn");
    assert.equal(u.pathname, "/user_api/v1/user/get");
    assert.equal(u.searchParams.get("aid"), JUEJIN_AID);
    assert.equal(u.searchParams.get("spider"), "0");
  });
});

describe("parseJuejinCsrfWareToken", () => {
  it("takes second comma segment", () => {
    assert.equal(parseJuejinCsrfWareToken("a,csrf-secret,c"), "csrf-secret");
  });

  it("rejects missing header", () => {
    assert.throws(() => parseJuejinCsrfWareToken(""), /CSRF 缺失/);
    assert.throws(() => parseJuejinCsrfWareToken(null), /CSRF 缺失/);
  });

  it("rejects single-segment token", () => {
    assert.throws(() => parseJuejinCsrfWareToken("only-one"), /CSRF 无效/);
  });
});

describe("makeJuejinBrief", () => {
  it("pads under 50 chars", () => {
    const brief = makeJuejinBrief("短", "标题");
    assert.ok(brief.length >= 50);
    assert.ok(brief.length <= 100);
  });

  it("truncates over 100 chars", () => {
    const long = "字".repeat(200);
    const brief = makeJuejinBrief(long, "t");
    assert.equal(brief.length, 100);
  });

  it("strips fenced code and markdown noise", () => {
    const brief = makeJuejinBrief("```js\nconst x=1\n```\n正文足够长用来凑摘要长度一二三四五六七八九十", "t");
    assert.doesNotMatch(brief, /const x/);
    assert.match(brief, /正文/);
  });
});

describe("parseJuejinApiError / formatJuejinWriteError", () => {
  it("prefers err_msg", () => {
    assert.equal(parseJuejinApiError({ err_no: 1, err_msg: "请完善分类" }), "请完善分类");
  });

  it("product copy has no stack / raw JSON dump as primary", () => {
    const msg = formatJuejinWriteError({
      status: 400,
      json: { err_no: 2, err_msg: "标签不能为空" },
      draftUrl: "https://juejin.cn/editor/drafts/9",
      phase: "publish",
    });
    assert.match(msg, /标签不能为空/);
    assert.match(msg, /editor\/drafts\/9/);
    assert.doesNotMatch(msg, /Error:|at Object|stack/i);
  });

  it("create failure without draftUrl stays short", () => {
    const msg = formatJuejinWriteError({
      status: 500,
      json: { err_no: 1, err_msg: "服务繁忙" },
      phase: "create",
    });
    assert.equal(msg, "服务繁忙");
  });

  it("account restriction keeps draft link but not 分类 tip", () => {
    const msg = formatJuejinWriteError({
      status: 200,
      json: {
        err_no: 1,
        err_msg: "抱歉，您的账户目前受到限制，暂时无法发布文章。",
      },
      draftUrl: "https://juejin.cn/editor/drafts/9",
      phase: "publish",
    });
    assert.match(msg, /受到限制/);
    assert.match(msg, /editor\/drafts\/9/);
    assert.doesNotMatch(msg, /补全分类/);
  });
});
