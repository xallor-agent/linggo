import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { appendExtensionDeliveryLog } from "./extension-delivery-log.js";

test("appendExtensionDeliveryLog writes JSONL next to db path", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "linggo-dlog-"));
  const dbPath = path.join(dir, "linggo.db");
  const r = appendExtensionDeliveryLog(
    [{ stage: "api.claim", count: 1, jobId: "j1" }],
    { dbPath, source: "api" },
  );
  assert.equal(r.ok, true);
  assert.equal(r.wrote, 1);
  const text = readFileSync(r.path, "utf8");
  const line = JSON.parse(text.trim());
  assert.equal(line.stage, "api.claim");
  assert.equal(line.source, "api");
  assert.equal(line.count, 1);
  rmSync(dir, { recursive: true, force: true });
});
