import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { WechatOaFormatter, ZhihuFormatter, renderPlatformBody } from "./index.js";

describe("formatters", () => {
  it("renders wechat html with inline styles", () => {
    const f = new WechatOaFormatter();
    const out = f.format({ title: "Hello", bodyMarkdown: "para1\n\n**bold**" });
    assert.equal(out.contentType, "html");
    assert.match(out.body, /<strong[^>]*>bold<\/strong>/);
    assert.match(out.body, /<section style=/);
  });

  it("strips wikilinks for zhihu html", () => {
    const f = new ZhihuFormatter();
    const out = f.format({ title: "T", bodyMarkdown: "See [[Note|alias]]" });
    assert.equal(out.contentType, "html");
    assert.match(out.body, /See Note/);
  });

  it("converts headings lists quotes and gfm tables via marked", () => {
    const f = new ZhihuFormatter();
    const out = f.format({
      title: "手册",
      bodyMarkdown: [
        "## 入口",
        "",
        "> 配置: x",
        "",
        "- 登录",
        "- 执行",
        "",
        "| a | b |",
        "| - | - |",
        "| 1 | 2 |",
        "",
        "```js",
        "const x = 1;",
        "```",
        "",
        "![alt](https://example.com/a.png)",
      ].join("\n"),
    });
    assert.match(out.body, /<h2>入口<\/h2>/);
    assert.match(out.body, /<blockquote>/);
    assert.match(out.body, /<ul>/);
    assert.match(out.body, /data-draft-type="table"/);
    assert.match(out.body, /<pre lang="js">/);
    assert.match(out.body, /<figure data-size="normal">/);
    assert.doesNotMatch(out.body, /## 入口/);
  });
});

describe("native stub preview", () => {
  it("drops leading h1 so chrome title is not duplicated", async () => {
    const out = await renderPlatformBody("stub", {
      title: "Doc Title",
      bodyMarkdown: "# Doc Title\n\n## Section\n\nhello **x**\n",
    });
    assert.equal(out.adapter, "stub");
    assert.doesNotMatch(out.html, /<h1[^>]*>Doc Title<\/h1>/);
    assert.match(out.html, /<h2[^>]*>Section<\/h2>/);
    assert.match(out.html, /<strong>x<\/strong>/);
  });

  it("renders mermaid fence instead of leaving raw code", async () => {
    const out = await renderPlatformBody("stub", {
      title: "T",
      bodyMarkdown: ["# T", "", "```mermaid", "flowchart LR", "  A --> B", "```", ""].join("\n"),
    });
    assert.doesNotMatch(out.html, /```mermaid/);
    assert.match(out.html, /<figure|<svg/);
    assert.doesNotMatch(out.html, /data-caption=["']mermaid["']/);
    assert.doesNotMatch(out.html, /alt=["']mermaid["']/);
  });
});
