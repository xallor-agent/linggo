import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  EncryptedCredentialStore,
  UsageMeter,
  assertOfficialOnlyCredential,
} from "./index.js";

describe("tenancy", () => {
  it("encrypts round-trip", async () => {
    const store = new EncryptedCredentialStore("test-key");
    await store.put("t1", "WECHAT_APP_SECRET", "secret");
    assert.equal(await store.get("t1", "WECHAT_APP_SECRET"), "secret");
  });

  it("blocks best-effort cookies", () => {
    assert.throws(() => assertOfficialOnlyCredential("ZHIHU_COOKIE"));
  });

  it("meters quotas", () => {
    const m = new UsageMeter();
    m.setQuota("t1", { llmTokens: 10, officialPublish: 2 });
    m.record({ tenantId: "t1", kind: "official_publish", quantity: 2 });
    assert.throws(() => m.assertCanPublish("t1"));
  });
});
