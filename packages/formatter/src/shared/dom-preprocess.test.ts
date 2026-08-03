import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compactHtmlOutsidePre, preprocessDraftHtml } from "./dom-preprocess.js";

describe("dom-preprocess (Wechatsync TreeWalker / empty-block rules)", () => {
  it("TreeWalker compact removes whitespace across pre boundaries", () => {
    const input =
      "<p>before</p>\n<pre><code>x\n  y\n</code></pre>\n<h3>H</h3>\n<p>after</p>\n<pre><code>z</code></pre>";
    const out = compactHtmlOutsidePre(input);
    assert.equal(
      out,
      "<p>before</p><pre><code>x\n  y\n</code></pre><h3>H</h3><p>after</p><pre><code>z</code></pre>",
    );
  });

  it("keeps significant text spaces next to inline code", () => {
    const out = compactHtmlOutsidePre("<p>use <code>x</code> here</p>");
    assert.equal(out, "<p>use <code>x</code> here</p>");
  });

  it("collapses element-adjacent gaps around standalone code", () => {
    const out = compactHtmlOutsidePre("<p>a</p>\n<code>b</code>\n<p>c</p>");
    assert.equal(out, "<p>a</p><code>b</code><p>c</p>");
  });

  it("removes empty paragraphs like community removeEmptyLines", () => {
    const out = preprocessDraftHtml("<p>hi</p>\n<p>  </p>\n<p><br></p>\n<p>ok</p>");
    assert.equal(out, "<p>hi</p><p>ok</p>");
  });
});
