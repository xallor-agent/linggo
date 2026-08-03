import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canCollapseOutline,
  countDirectChildren,
  extractOutline,
  isOutlineItemHidden,
  outlineDisplayDepth,
  outlineLabelHtml,
  outlinePlainText,
} from "./outline.ts";

describe("extractOutline", () => {
  it("collects atx headings with levels and line indices", () => {
    const md = ["# Title", "", "## A", "para", "### A.1", "", "## B"].join("\n");
    const items = extractOutline(md);
    assert.deepEqual(
      items.map((i) => ({ level: i.level, text: i.text, line: i.line })),
      [
        { level: 1, text: "Title", line: 0 },
        { level: 2, text: "A", line: 2 },
        { level: 3, text: "A.1", line: 4 },
        { level: 2, text: "B", line: 6 },
      ],
    );
  });

  it("drops leading document title h1 for panel use", () => {
    const md = ["# Doc Title", "", "## 摘要", "", "## 1. Intro"].join("\n");
    const items = extractOutline(md, { dropLeadingH1: true });
    assert.deepEqual(
      items.map((i) => i.text),
      ["摘要", "1. Intro"],
    );
  });

  it("skips frontmatter and fenced code headings", () => {
    const md = [
      "---",
      "title: x",
      "---",
      "",
      "# Real",
      "",
      "```md",
      "# Fake",
      "```",
      "",
      "## Next",
    ].join("\n");
    const items = extractOutline(md);
    assert.deepEqual(
      items.map((i) => i.text),
      ["Real", "Next"],
    );
  });

  it("ignores empty heading markers", () => {
    assert.equal(extractOutline("#\n##   \n").length, 0);
  });
});

describe("outline inline markdown", () => {
  it("renders code spans without visible backticks", () => {
    const html = outlineLabelHtml("4. `musify`: 分支");
    assert.match(html, /<code>musify<\/code>/);
    assert.doesNotMatch(html, /`musify`/);
    assert.equal(outlinePlainText("4. `musify`: 分支"), "4. musify: 分支");
  });
});

describe("outline collapse helpers", () => {
  const md = [
    "## 7. Parent",
    "### 7.1 A",
    "### 7.2 B",
    "### 7.3 C",
    "## 8. Lone",
    "### 8.1 Only",
    "## 9. Skip",
    "#### deep1",
    "#### deep2",
  ].join("\n");
  const items = extractOutline(md);

  it("counts direct children at shallowest deeper level", () => {
    assert.equal(countDirectChildren(items, 0), 3);
    assert.equal(countDirectChildren(items, 4), 1);
    assert.equal(countDirectChildren(items, 6), 2);
  });

  it("allows collapse only when >= 2 direct children", () => {
    assert.equal(canCollapseOutline(items, 0), true);
    assert.equal(canCollapseOutline(items, 4), false);
    assert.equal(canCollapseOutline(items, 6), true);
    assert.equal(canCollapseOutline(items, 1), false);
  });

  it("hides descendants when ancestor collapsed", () => {
    const collapsed = new Set([items[0]!.line]);
    assert.equal(isOutlineItemHidden(items, 0, collapsed), false);
    assert.equal(isOutlineItemHidden(items, 1, collapsed), true);
    assert.equal(isOutlineItemHidden(items, 3, collapsed), true);
    assert.equal(isOutlineItemHidden(items, 4, collapsed), false);
  });

  it("does not hide later siblings' children when a section is collapsed", () => {
    const md = [
      "## 4. musify",
      "### 4.1 a",
      "### 4.2 b",
      "## 5. mapping",
      "### 5.1 x",
      "### 5.2 y",
      "## 6. skill",
      "### 6.1 p",
      "### 6.2 q",
    ].join("\n");
    const list = extractOutline(md);
    const collapsed = new Set([list[0]!.line]); // collapse §4 only
    assert.equal(isOutlineItemHidden(list, 1, collapsed), true); // 4.1
    assert.equal(isOutlineItemHidden(list, 2, collapsed), true); // 4.2
    assert.equal(isOutlineItemHidden(list, 3, collapsed), false); // 5
    assert.equal(isOutlineItemHidden(list, 4, collapsed), false); // 5.1 must stay visible
    assert.equal(isOutlineItemHidden(list, 5, collapsed), false); // 5.2
    assert.equal(isOutlineItemHidden(list, 7, collapsed), false); // 6.1
  });

  it("normalizes display depth after dropping h1", () => {
    const withTitle = extractOutline("# T\n\n## A\n### A.1\n", { dropLeadingH1: true });
    assert.equal(outlineDisplayDepth(withTitle, 0), 0);
    assert.equal(outlineDisplayDepth(withTitle, 1), 1);
  });
});
