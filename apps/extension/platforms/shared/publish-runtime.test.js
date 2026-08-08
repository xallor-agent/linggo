import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { clearDeliveryGuard } from "./delivery-guard.js";
import { runPublishJob } from "./publish-runtime.js";

describe("runPublishJob", () => {
  beforeEach(() => {
    clearDeliveryGuard();
  });

  it("degrades publish→draft and reports deliveryNote", async () => {
    let seenMode;
    const platform = {
      id: "cnblogs",
      name: "博客园",
      capabilities: ["detect", "draft"],
      async deliver(job) {
        seenMode = job.deliveryMode;
        return { externalId: "1", published: false, draftUrl: "https://example/d" };
      },
    };
    const out = await runPublishJob(
      {
        platform: "cnblogs",
        deliveryMode: "publish",
        clientDeliveryKey: "k-degrade",
        title: "t",
      },
      { getPlatform: () => platform },
    );
    assert.equal(seenMode, "draft");
    assert.equal(out.effectiveMode, "draft");
    assert.equal(out.degraded, true);
    assert.match(String(out.deliveryNote), /仅支持草稿/);
  });

  it("same clientDeliveryKey only delivers once", async () => {
    let hits = 0;
    const platform = {
      id: "zhihu",
      name: "知乎",
      capabilities: ["detect", "draft", "publish"],
      async deliver() {
        hits += 1;
        return { externalId: String(hits), published: false };
      },
    };
    const job = {
      platform: "zhihu",
      deliveryMode: "draft",
      clientDeliveryKey: "same-key",
    };
    const a = await runPublishJob(job, { getPlatform: () => platform });
    const b = await runPublishJob(job, { getPlatform: () => platform });
    assert.equal(hits, 1);
    assert.equal(a.result.externalId, b.result.externalId);
  });

  it("forwards warnings from DeliverResult", async () => {
    const platform = {
      id: "zhihu",
      name: "知乎",
      capabilities: ["detect", "draft", "publish"],
      async deliver() {
        return {
          externalId: "9",
          published: false,
          warnings: ["image upload failed"],
        };
      },
    };
    const out = await runPublishJob(
      { platform: "zhihu", deliveryMode: "draft", clientDeliveryKey: "w1" },
      { getPlatform: () => platform },
    );
    assert.deepEqual(out.result.warnings, ["image upload failed"]);
  });

  it("rejects missing clientDeliveryKey (no jobId fallback)", async () => {
    const platform = {
      id: "zhihu",
      name: "知乎",
      capabilities: ["detect", "draft", "publish"],
      async deliver() {
        return { externalId: "1", published: false };
      },
    };
    await assert.rejects(
      () =>
        runPublishJob(
          { platform: "zhihu", deliveryMode: "draft", jobId: "j1", outboxId: "o1" },
          { getPlatform: () => platform },
        ),
      /missing clientDeliveryKey/,
    );
  });

  it("merges adapter deliveryNote when publish capability exists but runtime degrades", async () => {
    const platform = {
      id: "cnblogs",
      name: "博客园",
      capabilities: ["detect", "draft", "publish"],
      async deliver(job) {
        assert.equal(job.deliveryMode, "publish");
        return {
          externalId: "2",
          published: false,
          draftUrl: "https://example/d2",
          deliveryNote: "博客园未配置个人访问令牌，已改为发送到编辑区（未直发）",
        };
      },
    };
    const out = await runPublishJob(
      {
        platform: "cnblogs",
        deliveryMode: "publish",
        clientDeliveryKey: "k-pat-miss",
        title: "t",
      },
      { getPlatform: () => platform },
    );
    assert.equal(out.effectiveMode, "draft");
    assert.equal(out.degraded, true);
    assert.match(String(out.deliveryNote), /未配置个人访问令牌/);
  });
});
