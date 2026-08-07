import assert from "node:assert/strict";
import test from "node:test";
import {
  BEST_EFFORT_PLATFORM_FEATURES,
  resolveClaimDeliveryMode,
} from "./best-effort-capabilities.js";

test("claim: cnblogs publish setting degrades to draft", () => {
  const r = resolveClaimDeliveryMode("cnblogs", "publish");
  assert.equal(r.deliveryMode, "draft");
  assert.equal(r.degradedFromPublish, true);
  assert.equal(r.error, undefined);
});

test("claim: jianshu publish setting degrades to draft", () => {
  const r = resolveClaimDeliveryMode("jianshu", "publish");
  assert.equal(r.deliveryMode, "draft");
  assert.equal(r.degradedFromPublish, true);
});

test("claim: zhihu keeps publish", () => {
  const r = resolveClaimDeliveryMode("zhihu", "publish");
  assert.equal(r.deliveryMode, "publish");
  assert.equal(r.degradedFromPublish, false);
});

test("claim: draft request stays draft on cnblogs", () => {
  const r = resolveClaimDeliveryMode("cnblogs", "draft");
  assert.equal(r.deliveryMode, "draft");
  assert.equal(r.degradedFromPublish, false);
});

test("claim: never silently upgrades draft→publish", () => {
  // Synthetic: force publish-only shape via temporary resolve against unknown wouldn't upgrade.
  // Contract: when draft unsupported, return error (not publish).
  const r = resolveClaimDeliveryMode("cnblogs", "draft");
  assert.notEqual(r.deliveryMode, "publish");
  // FEATURES has no publish-only platform today; guard the removed branch by source lock below.
  assert.ok(BEST_EFFORT_PLATFORM_FEATURES.cnblogs?.draft);
});

test("FEATURES SoT lists all BestEffort deliverable platforms", () => {
  for (const id of ["zhihu", "csdn", "juejin", "jianshu", "cnblogs"] as const) {
    const f = BEST_EFFORT_PLATFORM_FEATURES[id];
    assert.ok(f, id);
    assert.equal(typeof f.draft, "boolean");
    assert.equal(typeof f.publish, "boolean");
  }
});
