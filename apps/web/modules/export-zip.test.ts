import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_ZIP_EXPORT,
  sanitizeZipEntryName,
  uniqueMdNames,
  zipFileName,
  buildMarkdownZip,
} from "./export-zip.ts";

test("sanitizeZipEntryName strips illegal chars", () => {
  assert.equal(sanitizeZipEntryName('a/b:c*.md'), "a_b_c_.md");
});

test("uniqueMdNames handles collisions", () => {
  assert.deepEqual(uniqueMdNames(["A", "A", "B"]), ["A.md", "A (2).md", "B.md"]);
});

test("zipFileName uses scope and time", () => {
  const at = new Date(2026, 6, 27, 15, 9);
  assert.equal(zipFileName("架构验证", at), "架构验证_20260727-1509.zip");
  assert.equal(zipFileName("全部内容", at), "全部内容_20260727-1509.zip");
});

test("buildMarkdownZip enforces max and packs", () => {
  const buf = buildMarkdownZip([{ title: "Hi", bodyMarkdown: "# Hi\n" }]);
  assert.ok(buf.byteLength > 10);
  assert.throws(
    () =>
      buildMarkdownZip(
        Array.from({ length: MAX_ZIP_EXPORT + 1 }, (_, i) => ({
          title: `n${i}`,
          bodyMarkdown: "x",
        })),
      ),
    /分批/,
  );
});
