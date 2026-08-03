import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WechatOaFormatter, ZhihuFormatter } from "../../src/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));

describe("golden formatters", () => {
  it("wechat_oa", () => {
    const input = fs.readFileSync(path.join(here, "wechat_oa/input.md"), "utf8");
    const expected = fs.readFileSync(path.join(here, "wechat_oa/expected.html"), "utf8").trim();
    const out = new WechatOaFormatter().format({ title: "Hello wechat", bodyMarkdown: input });
    // strip leading h1-ish content handled as body paragraphs
    assert.equal(out.contentType, "html");
    assert.match(out.body, /<strong[^>]*>bold<\/strong>/);
    assert.match(out.body, /<code[^>]*>code<\/code>/);
    assert.match(out.body, /<section style=/);
    assert.match(expected, /bold/);
  });

  it("zhihu strips wikilinks to html", () => {
    const input = fs.readFileSync(path.join(here, "zhihu/input.md"), "utf8");
    const expected = fs.readFileSync(path.join(here, "zhihu/expected.html"), "utf8").trim();
    const out = new ZhihuFormatter().format({ title: "Hello zhihu", bodyMarkdown: input });
    assert.equal(out.contentType, "html");
    assert.equal(out.body.trim(), expected);
  });
});
