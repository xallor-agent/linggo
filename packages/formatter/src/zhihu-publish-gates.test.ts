/**
 * Publish gates — assert product contracts, do not invent captions or leave fence gaps.
 * These lock Zhihu claim HTML shape; string adjacency here mirrors Draft-import-sensitive gaps.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatZhihuAsync, toZhihuHtml } from "./platforms/zhihu/index.js";
import { mdToHtml } from "./shared/md.js";

describe("zhihu publish gates", () => {
  it("does not use fence language as figure caption/alt", async () => {
    const out = await formatZhihuAsync({
      title: "T",
      bodyMarkdown: [
        "intro",
        "",
        "```mermaid",
        "flowchart LR",
        "  A-->B",
        "```",
        "",
        "tail",
      ].join("\n"),
    });
    assert.match(out.body, /<figure\b/);
    assert.match(out.body, /data:image\/png;base64,/);
    // Fence lang is not a human caption — must never leak.
    assert.doesNotMatch(out.body, /data-caption\s*=\s*["']mermaid["']/i);
    assert.doesNotMatch(out.body, /\balt\s*=\s*["']mermaid["']/i);
    assert.doesNotMatch(out.body, /data-caption\s*=\s*["']graphviz["']/i);
    assert.doesNotMatch(out.body, /\balt\s*=\s*["']graphviz["']/i);
  });

  it("collapses p/pre/h3 junctions after marked (Draft-sensitive)", () => {
    const md = [
      "如果你是第一次做迁移验证，建议先建分支：",
      "",
      "```bash",
      "git clone https://example.com/mmcv.git",
      "cd mmcv",
      "```",
      "",
      "### 4.2 第一步",
      "",
      "先不要急着执行替换。",
      "",
      "```bash",
      "DIR=/path/to/ops",
      "```",
    ].join("\n");
    const out = toZhihuHtml(mdToHtml(md));
    assert.match(out, /：<\/p><pre\b/);
    assert.match(out, /<\/pre><h3>4\.2/);
    assert.match(out, /<\/h3><p>先不要急着执行替换。<\/p><pre\b/);
    assert.doesNotMatch(out, /<\/p>\s+<pre/);
    assert.doesNotMatch(out, /<\/pre>\s+<h3/);
  });
});
