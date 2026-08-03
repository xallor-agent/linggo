import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assertContentTransition,
  assertPublishTransition,
  canTransitionContent,
  canTransitionPublish,
} from "./index.js";

describe("dual state machines", () => {
  it("content approved can reopen to in_review; never jumps to distribution", () => {
    assert.equal(canTransitionContent("approved", "in_review"), true);
    assert.equal(canTransitionContent("approved", "approved"), false);
    assert.throws(() => assertContentTransition("in_review", "organizing"));
  });

  it("content allows review path", () => {
    assert.doesNotThrow(() => {
      assertContentTransition("ingested", "organizing");
      assertContentTransition("organizing", "organized");
      assertContentTransition("organized", "in_review");
      assertContentTransition("in_review", "approved");
    });
  });

  it("publish jobs are independent per platform", () => {
    assert.doesNotThrow(() => {
      assertPublishTransition("pending", "rendering");
      assertPublishTransition("rendering", "submitting");
      assertPublishTransition("submitting", "drafted");
      assertPublishTransition("submitting", "simulated");
    });
    assert.equal(canTransitionPublish("drafted", "published"), true);
    assert.doesNotThrow(() => assertPublishTransition("failed", "pending"));
    assert.doesNotThrow(() => assertPublishTransition("simulated", "pending"));
    assert.doesNotThrow(() => assertPublishTransition("drafted", "pending"));
    assert.doesNotThrow(() => assertPublishTransition("published", "pending"));
  });
});
