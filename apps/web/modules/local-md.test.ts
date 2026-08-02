import assert from "node:assert/strict";
import test from "node:test";
import {
  collectMarkdownFromFileList,
  fileToImportPayload,
  pathForLooseFile,
  snapshotFileList,
} from "./local-md.ts";

test("snapshotFileList copies entries so clearing the source cannot empty the result", () => {
  const live: File[] = [new File(["# a\n"], "a.md", { type: "text/markdown" })];
  const snap = snapshotFileList(live);
  live.length = 0;
  assert.equal(snap.length, 1);
  assert.equal(snap[0]?.name, "a.md");
});

test("snapshotFileList: empty / null", () => {
  assert.deepEqual(snapshotFileList(null), []);
  assert.deepEqual(snapshotFileList(undefined), []);
  assert.deepEqual(snapshotFileList([]), []);
});

/**
 * Mirrors the file-input change handler contract:
 * read FileList → snapshot → clear input → import from snapshot.
 */
test("file input clear-after-snapshot contract keeps selected .md", async () => {
  const inputFiles = [new File(["# Hello\n"], "hello.md", { type: "text/markdown" })];
  const snap = snapshotFileList(inputFiles);
  // Simulate Chromium: clearing the input empties the live list.
  inputFiles.length = 0;
  assert.equal(inputFiles.length, 0);

  const { files, rejected } = await collectMarkdownFromFileList(snap);
  assert.equal(rejected, 0);
  assert.equal(files.length, 1);
  assert.equal(files[0]?.path, "upload/hello.md");
  assert.equal(files[0]?.title, "hello");
  assert.match(files[0]?.bodyMarkdown ?? "", /# Hello/);
  assert.equal(files[0]?.hash.length, 64);
});

test("fileToImportPayload: loose file and non-md rejected", async () => {
  const md = await fileToImportPayload(new File(["x"], "note.md"));
  assert.ok(md);
  assert.equal(md.path, "upload/note.md");

  const txt = await fileToImportPayload(new File(["x"], "note.txt"));
  assert.equal(txt, null);
});

test("pathForLooseFile normalizes basename under upload/", () => {
  assert.equal(pathForLooseFile("foo.md"), "upload/foo.md");
  assert.equal(pathForLooseFile("C:\\tmp\\bar.md"), "upload/bar.md");
});

test("collectMarkdownFromFileList uses webkitRelativePath when present", async () => {
  const file = new File(["# nested\n"], "nested.md", { type: "text/markdown" });
  Object.defineProperty(file, "webkitRelativePath", {
    value: "vault/chapters/nested.md",
  });
  const { files } = await collectMarkdownFromFileList([file]);
  assert.equal(files.length, 1);
  assert.equal(files[0]?.path, "vault/chapters/nested.md");
});
