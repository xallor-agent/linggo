import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  appendDeliveryLogEntries,
  createDeliveryLogEntry,
  sanitizeDeliveryLogValue,
} from "./delivery-log.js";

describe("sanitizeDeliveryLogValue", () => {
  it("redacts token / Authorization fields", () => {
    const clean = sanitizeDeliveryLogValue({
      jobId: "j1",
      token: "secret-pat",
      Authorization: "Bearer abc",
      patStatus: "present",
    });
    assert.equal(clean.jobId, "j1");
    assert.equal(clean.token, "[redacted]");
    assert.equal(clean.Authorization, "[redacted]");
    assert.equal(clean.patStatus, "present");
  });
});

describe("appendDeliveryLogEntries", () => {
  it("keeps a ring of max entries", () => {
    const next = appendDeliveryLogEntries(
      [{ stage: "a" }, { stage: "b" }],
      [{ stage: "c" }],
      2,
    );
    assert.deepEqual(
      next.map((e) => e.stage),
      ["b", "c"],
    );
  });
});

describe("createDeliveryLogEntry", () => {
  it("adds ISO timestamp and stage", () => {
    const e = createDeliveryLogEntry("job.start", { jobId: "x", token: "nope" });
    assert.equal(e.stage, "job.start");
    assert.equal(e.jobId, "x");
    assert.equal(e.token, "[redacted]");
    assert.match(String(e.t), /^\d{4}-\d{2}-\d{2}T/);
  });
});
