import assert from "node:assert/strict";
import test from "node:test";
import { normalizeRelativePath } from "./path.js";

test("normalizeRelativePath: win and unix", () => {
  assert.equal(normalizeRelativePath(".\\notes\\AI.md"), "notes/AI.md");
  assert.equal(normalizeRelativePath("./notes/AI.md"), "notes/AI.md");
  assert.equal(normalizeRelativePath("notes/AI.md"), "notes/AI.md");
});

test("normalizeRelativePath: rejects escape and absolute", () => {
  assert.throws(() => normalizeRelativePath("../secret.md"));
  assert.throws(() => normalizeRelativePath("/etc/passwd"));
  assert.throws(() => normalizeRelativePath("C:/notes/a.md"));
  assert.throws(() => normalizeRelativePath(""));
});
