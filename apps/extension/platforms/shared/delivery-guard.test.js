import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { clearDeliveryGuard, peekDeliveryGuard, withDeliveryGuard } from "./delivery-guard.js";

describe("withDeliveryGuard", () => {
  beforeEach(() => {
    clearDeliveryGuard();
  });

  it("runs once and returns cached result for same key", async () => {
    let hits = 0;
    const fn = async () => {
      hits += 1;
      return { externalId: String(hits), published: false };
    };

    const a = await withDeliveryGuard("k1", fn);
    const b = await withDeliveryGuard("k1", fn);
    assert.equal(hits, 1);
    assert.equal(a.externalId, "1");
    assert.equal(b.externalId, "1");
    assert.equal(peekDeliveryGuard("k1")?.externalId, "1");
  });

  it("coalesces concurrent inflight for same key", async () => {
    let hits = 0;
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const fn = async () => {
      hits += 1;
      await gate;
      return { externalId: "x", published: false };
    };

    const p1 = withDeliveryGuard("k2", fn);
    const p2 = withDeliveryGuard("k2", fn);
    release();
    const [a, b] = await Promise.all([p1, p2]);
    assert.equal(hits, 1);
    assert.equal(a.externalId, b.externalId);
  });

  it("does not cache failures — allows retry", async () => {
    let hits = 0;
    await assert.rejects(() =>
      withDeliveryGuard("k3", async () => {
        hits += 1;
        throw new Error("boom");
      }),
    );
    const ok = await withDeliveryGuard("k3", async () => {
      hits += 1;
      return { externalId: "ok", published: false };
    });
    assert.equal(hits, 2);
    assert.equal(ok.externalId, "ok");
  });

  it("empty key disables guard", async () => {
    let hits = 0;
    await withDeliveryGuard("", async () => {
      hits += 1;
      return { externalId: "a", published: false };
    });
    await withDeliveryGuard("", async () => {
      hits += 1;
      return { externalId: "b", published: false };
    });
    assert.equal(hits, 2);
  });
});
