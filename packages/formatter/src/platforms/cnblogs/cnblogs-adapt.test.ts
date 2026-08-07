/**
 * Cnblogs claim-payload shape for extension deliver (markdown + drop leading H1).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { formatCnblogsPublishAsync, prepareCnblogsMarkdown } from "./index.js";

test("cnblogs adapt: strips leading H1 and keeps body markdown", () => {
  const md = prepareCnblogsMarkdown("# 标题\n\n正文 **加粗**\n");
  assert.ok(!md.startsWith("# 标题"));
  assert.ok(md.includes("正文"));
  assert.ok(md.includes("**加粗**"));
});

test("cnblogs adapt: formatCnblogsPublishAsync title + markdown contract", async () => {
  const out = await formatCnblogsPublishAsync({
    title: "从 CUDA 到 MUSA",
    bodyMarkdown: "# 从 CUDA 到 MUSA\n\n联调正文\n",
  });
  assert.equal(out.title, "从 CUDA 到 MUSA");
  assert.ok(out.markdown.includes("联调正文"));
  assert.ok(!out.markdown.startsWith("# 从 CUDA"));
});
