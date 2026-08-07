import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CsdnFormatter, prepareCsdnMarkdown } from "./index.js";

describe("csdn markdown prep", () => {
  it("strips frontmatter wikilinks and leading h1", () => {
    const md = prepareCsdnMarkdown(
      "---\ntitle: x\n---\n\n# Dup Title\n\nSee [[Note|alias]]\n",
      "Dup Title",
    );
    assert.doesNotMatch(md, /^# Dup Title/m);
    assert.match(md, /See Note/);
    assert.doesNotMatch(md, /\[\[/);
  });
});

describe("CsdnFormatter", () => {
  it("formatMarkdown returns markdown contentType", () => {
    const f = new CsdnFormatter();
    const out = f.formatMarkdown({
      title: "CSDN post",
      bodyMarkdown: "## Section\n\n```js\nconst a = 1;\n```\n",
    });
    assert.equal(out.contentType, "markdown");
    assert.match(out.body, /## Section/);
    assert.match(out.body, /```js/);
  });

  it("format returns markdown (saveArticle source of truth)", () => {
    const f = new CsdnFormatter();
    const out = f.format({
      title: "T",
      bodyMarkdown: "hello **world**\n",
    });
    assert.equal(out.contentType, "markdown");
    assert.match(out.body, /\*\*world\*\*/);
  });

  it("formatPreviewHtml is derived from markdown", () => {
    const f = new CsdnFormatter();
    const out = f.formatPreviewHtml({
      title: "T",
      bodyMarkdown: "hello **world**\n",
    });
    assert.equal(out.contentType, "html");
    assert.match(out.body, /<strong>world<\/strong>/);
    assert.equal(out.meta?.source, "csdn-markdown");
  });
});
