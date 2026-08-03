import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ZhihuFormatter, formatZhihuAsync, toZhihuHtml } from "./platforms/zhihu/index.js";
import { replaceMathWithZhihuHtml } from "./zhihu-math.js";
import { replaceFootnotesWithZhihuHtml } from "./zhihu-footnotes.js";

describe("zhihu math", () => {
  it("converts inline and block latex to equation imgs", () => {
    const out = replaceMathWithZhihuHtml("inline $a^2+b^2$ and\n\n$$\\frac{1}{2}$$\n");
    assert.match(out, /eeimg="1"/);
    assert.match(out, /eeimg="2"/);
    assert.match(out, /zhihu\.com\/equation\?tex=/);
    assert.match(out, /a%5E2|a\^2/);
    assert.match(out, /%5Cdisplaystyle/);
  });

  it("does not touch math inside fences", () => {
    const out = replaceMathWithZhihuHtml("```js\nconst x = '$a$';\n```\n");
    assert.match(out, /const x = '\$a\$'/);
    assert.doesNotMatch(out, /equation\?tex=/);
  });
});

describe("zhihu footnotes", () => {
  it("maps refs to numbered reference supers", () => {
    const md = ["See[^note].", "", "[^note]: https://example.com detail text"].join("\n");
    const out = replaceFootnotesWithZhihuHtml(md);
    assert.match(out, /data-draft-type="reference"/);
    assert.match(out, /data-numero="1"/);
    assert.match(out, /data-url="https:\/\/example\.com"/);
    assert.match(out, /data-text="detail text"/);
    assert.doesNotMatch(out, /\[\^note\]:/);
  });
});

describe("zhihu html reshape", () => {
  it("rebuilds tables with draft attrs and tbody", () => {
    const html =
      "<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>";
    const out = toZhihuHtml(html);
    assert.match(out, /data-draft-type="table"/);
    assert.match(out, /data-size="normal"/);
    assert.match(out, /data-row-style="normal"/);
    assert.match(out, /<tbody>/);
    assert.match(out, /<th>a<\/th>/);
  });

  it("promotes title=card links to link-card", () => {
    const html = '<p><a href="https://github.com/" title="card">Github</a></p>';
    const out = toZhihuHtml(html);
    assert.match(out, /data-draft-type="link-card"/);
    assert.match(out, /data-draft-title="Github"/);
    assert.doesNotMatch(out, /<p>\s*<a[^>]*link-card/);
  });

  it("adds caption meta for figures and skips equation imgs", () => {
    const html =
      '<p><img src="https://example.com/a.png" alt="封面"></p>' +
      '<p><img eeimg="1" src="https://www.zhihu.com/equation?tex=a" alt="a"></p>';
    const out = toZhihuHtml(html);
    assert.match(out, /<figure data-size="normal">/);
    assert.match(out, /data-caption="封面"/);
    assert.match(out, /eeimg="1"/);
    assert.doesNotMatch(out, /<figure[^>]*>\s*<img eeimg/);
  });

  it("strips style attrs, empty paragraphs, and compacts gaps", () => {
    const html =
      '<p style="margin:2em">hi</p>\n\n<p>  </p>\n<p><br/></p><p data-foo="x">ok</p>';
    const out = toZhihuHtml(html);
    assert.doesNotMatch(out, /\sstyle=/);
    assert.doesNotMatch(out, /data-foo=/);
    assert.doesNotMatch(out, /<p>\s*<\/p>|<p><br\s*\/?><\/p>/i);
    assert.match(out, /<p>hi<\/p><p[^>]*>ok<\/p>/);
  });

  it("compacts whitespace across pre boundaries (DOM TreeWalker)", () => {
    const html = [
      "<p>before</p>",
      "<pre><code>line1\n  indented\n</code></pre>",
      "<h3>H</h3>",
      "<p>after</p>",
      "<pre lang=\"bash\"><code class=\"language-bash\">y\n</code></pre>",
    ].join("\n");
    const out = toZhihuHtml(html);
    assert.match(out, /<\/p><pre\b/);
    assert.match(out, /<\/pre><h3>/);
    assert.match(out, /<\/h3><p>after<\/p><pre\b/);
    assert.match(out, /line1\n  indented\n/);
  });
});

describe("zhihu formatter integration", () => {
  it("sync path includes math footnotes tables and link cards", () => {
    const f = new ZhihuFormatter();
    const out = f.format({
      title: "T",
      bodyMarkdown: [
        "见[^1] 与 $E=mc^2$",
        "",
        "[Github](https://github.com/ \"card\")",
        "",
        "| a | b |",
        "| - | - |",
        "| 1 | 2 |",
        "",
        "[^1]: https://ex.com note",
      ].join("\n"),
    });
    assert.match(out.body, /equation\?tex=/);
    assert.match(out.body, /data-draft-type="reference"/);
    assert.match(out.body, /data-draft-type="link-card"/);
    assert.match(out.body, /data-draft-type="table"/);
  });

  it("async path renders mermaid as png figure (node publish)", async () => {
    const out = await formatZhihuAsync({
      title: "T",
      bodyMarkdown: ["```mermaid", "flowchart LR", "  A-->B", "```"].join("\n"),
    });
    assert.match(out.body, /data:image\/png;base64,/);
    assert.match(out.body, /data-rawwidth=/);
    assert.match(out.body, /<figure/);
    assert.doesNotMatch(out.body, /```mermaid/);
    assert.doesNotMatch(out.body, /%%LINGGO_DIAGRAM_/);
    assert.doesNotMatch(out.body, /data-caption=["']mermaid["']/);
    assert.doesNotMatch(out.body, /alt=["']mermaid["']/);
  });
});
