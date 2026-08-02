import assert from "node:assert/strict";
import test from "node:test";
import {
  formatImportProgress,
  importDoneDetail,
  importReadingDetail,
  importResultPresentation,
  importUploadingDetail,
} from "./import-progress.ts";

test("formatImportProgress tones", () => {
  assert.equal(
    formatImportProgress({
      phase: "reading",
      title: "正在导入",
      detail: "…",
      ratio: null,
    }).tone,
    "busy",
  );
  assert.equal(
    formatImportProgress({
      phase: "done",
      title: "导入完成",
      detail: "新建 1，跳过 0",
      ratio: 1,
    }).tone,
    "ok",
  );
  assert.equal(
    formatImportProgress({
      phase: "partial",
      title: "部分完成",
      detail: "新建 1，跳过 0，错误 1",
      ratio: 1,
    }).tone,
    "warn",
  );
  assert.equal(
    formatImportProgress({
      phase: "error",
      title: "导入失败",
      detail: "未选择文件",
      ratio: null,
    }).tone,
    "err",
  );
});

test("import detail copy covers reading / uploading / done", () => {
  assert.equal(importReadingDetail(3), "正在读取 3 个文件…");
  assert.equal(importUploadingDetail(1, 2, 120), "正在上传 1/2 批（共 120 个文件）…");
  assert.equal(importDoneDetail(2, 1, 0), "新建 2，跳过 1");
  assert.equal(importDoneDetail(0, 1, 2), "新建 0，跳过 1，错误 2");
});

test("importResultPresentation: all errors is failure, not success", () => {
  const fail = importResultPresentation(0, 0, 4, "UNIQUE constraint failed");
  assert.equal(fail.phase, "error");
  assert.equal(fail.title, "导入失败");
  assert.match(fail.detail, /新建 0，跳过 0，错误 4/);
  assert.match(fail.detail, /UNIQUE/);

  const ok = importResultPresentation(2, 1, 0);
  assert.equal(ok.phase, "done");
  assert.equal(ok.title, "导入完成");

  const partial = importResultPresentation(1, 0, 2, "bad path");
  assert.equal(partial.phase, "partial");
  assert.equal(partial.title, "部分完成");
  assert.match(partial.detail, /bad path/);
});
