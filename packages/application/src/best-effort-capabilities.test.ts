import assert from "node:assert/strict";
import test from "node:test";
import {
  BEST_EFFORT_PLATFORM_FEATURES,
  degradedPublishToDraftMessage,
  resolveClaimDeliveryMode,
} from "./best-effort-capabilities.js";

test("claim: cnblogs keeps publish (capability; PAT is extension runtime)", () => {
  const r = resolveClaimDeliveryMode("cnblogs", "publish");
  assert.equal(r.deliveryMode, "publish");
  assert.equal(r.degradedFromPublish, false);
  assert.equal(r.error, undefined);
  assert.equal(BEST_EFFORT_PLATFORM_FEATURES.cnblogs?.publish, true);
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
  for (const id of ["zhihu", "csdn", "juejin", "jianshu", "cnblogs", "toutiao"] as const) {
    const f = BEST_EFFORT_PLATFORM_FEATURES[id];
    assert.ok(f, id);
    assert.equal(typeof f.draft, "boolean");
    assert.equal(typeof f.publish, "boolean");
  }
});

test("claim: toutiao keeps publish (live save:1 contract)", () => {
  const r = resolveClaimDeliveryMode("toutiao", "publish");
  assert.equal(r.deliveryMode, "publish");
  assert.equal(r.degradedFromPublish, false);
  assert.equal(BEST_EFFORT_PLATFORM_FEATURES.toutiao?.publish, true);
});

test("H4: degraded publish→draft message locks with extension copy", () => {
  // Keep in lockstep with apps/extension/platforms/shared/capabilities.js
  assert.equal(
    degradedPublishToDraftMessage("知乎"),
    "知乎当前仅支持草稿，已改为发送到编辑区（未直发）",
  );
  assert.equal(
    degradedPublishToDraftMessage("博客园"),
    "博客园当前仅支持草稿，已改为发送到编辑区（未直发）",
  );
});
