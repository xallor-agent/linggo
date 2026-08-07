import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getPlatformFeatures,
  isDeliverableAdapter,
  resolveDeliveryMode,
} from "./capabilities.js";

describe("getPlatformFeatures", () => {
  it("derives draft/publish from capabilities and media from mediaProviderId", () => {
    const f = getPlatformFeatures({
      capabilities: ["detect", "draft"],
      mediaProviderId: "zhihu-images",
    });
    assert.equal(f.detect, true);
    assert.equal(f.draft, true);
    assert.equal(f.publish, false);
    assert.equal(f.mediaUpload, true);
    assert.equal(f.taxonomy, false);
  });

  it("merges features overrides onto capability-derived base", () => {
    const f = getPlatformFeatures({
      capabilities: ["detect", "draft", "publish"],
      features: { mediaUpload: true, taxonomy: true },
    });
    assert.equal(f.mediaUpload, true);
    assert.equal(f.taxonomy, true);
    assert.equal(f.publish, true);
  });
});

describe("resolveDeliveryMode", () => {
  it("degrades publish→draft when publish unavailable", () => {
    const r = resolveDeliveryMode("publish", {
      detect: true,
      draft: true,
      publish: false,
      mediaUpload: false,
      taxonomy: false,
    });
    assert.equal(r.mode, "draft");
    assert.equal(r.degraded, true);
    assert.equal(r.error, undefined);
  });

  it("keeps publish when supported", () => {
    const r = resolveDeliveryMode("publish", {
      detect: true,
      draft: true,
      publish: true,
      mediaUpload: false,
      taxonomy: false,
    });
    assert.equal(r.mode, "publish");
    assert.equal(r.degraded, false);
  });
});

describe("isDeliverableAdapter", () => {
  it("requires deliver fn and draft|publish feature", () => {
    assert.equal(
      isDeliverableAdapter({
        capabilities: ["detect", "draft"],
        deliver: async () => ({ externalId: "1" }),
      }),
      true,
    );
    assert.equal(
      isDeliverableAdapter({
        capabilities: ["detect"],
        deliver: async () => ({ externalId: "1" }),
      }),
      false,
    );
    assert.equal(
      isDeliverableAdapter({
        capabilities: ["detect", "draft"],
      }),
      false,
    );
  });
});
