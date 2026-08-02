import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { WechatOaFormatter, ZhihuFormatter } from "./index.js";

describe("formatters", () => {
  it("renders wechat html", () => {
    const f = new WechatOaFormatter();
    const out = f.format({ title: "Hello", bodyMarkdown: "para1\n\n**bold**" });
    assert.equal(out.contentType, "html");
    assert.match(out.body, /<strong>bold<\/strong>/);
  });

  it("strips wikilinks for zhihu html", () => {
    const f = new ZhihuFormatter();
    const out = f.format({ title: "T", bodyMarkdown: "See [[Note|alias]]" });
    assert.equal(out.contentType, "html");
    assert.match(out.body, /See Note/);
  });
});
