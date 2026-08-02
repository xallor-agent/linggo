import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assertContentTransition,
  assertPublishTransition,
  canTransitionContent,
  makeIdempotencyKey,
} from "./index.js";

describe("core re-exports domain", () => {
  it("content path works", () => {
    assert.equal(canTransitionContent("ingested", "organizing"), true);
    assert.doesNotThrow(() => assertContentTransition("in_review", "approved"));
  });

  it("publish path is separate", () => {
    assert.doesNotThrow(() => assertPublishTransition("pending", "rendering"));
  });

  it("idempotency key", () => {
    assert.equal(
      makeIdempotencyKey({ tenantId: "t", noteVersionId: "n", platform: "stub" }),
      "t:n:stub",
    );
  });
});
