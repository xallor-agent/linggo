import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  CNBLOGS_DNR_IDS,
  JUEJIN_DNR_IDS,
  clearTransportEnsureInflight,
  ensureTransportSpec,
} from "./transport.js";

describe("ensureTransportSpec", () => {
  /** @type {any} */
  let previousChrome;

  beforeEach(() => {
    previousChrome = globalThis.chrome;
    clearTransportEnsureInflight();
  });

  afterEach(() => {
    if (previousChrome !== undefined) globalThis.chrome = previousChrome;
    else delete globalThis.chrome;
    clearTransportEnsureInflight();
  });

  it("no-ops without chrome.declarativeNetRequest", async () => {
    globalThis.chrome = {};
    assert.equal(await ensureTransportSpec("cnblogs"), false);
  });

  it("installs Origin/Referer for i.cnblogs only", async () => {
    /** @type {any[]} */
    const added = [];
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
        ResourceType: { XMLHTTPREQUEST: "xmlhttprequest" },
        getDynamicRules: async () => [],
        updateDynamicRules: async ({ addRules }) => {
          added.push(...(addRules || []));
        },
      },
    };
    assert.equal(await ensureTransportSpec("cnblogs"), true);
    assert.equal(added.length, 1);
    assert.equal(added[0].id, CNBLOGS_DNR_IDS.i);
  });

  it("coalesces concurrent ensure for same specId", async () => {
    let getCalls = 0;
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
        ResourceType: { XMLHTTPREQUEST: "xmlhttprequest" },
        getDynamicRules: async () => {
          getCalls += 1;
          await gate;
          return [];
        },
        updateDynamicRules: async () => {},
      },
    };
    const p1 = ensureTransportSpec("cnblogs");
    const p2 = ensureTransportSpec("cnblogs");
    release();
    await Promise.all([p1, p2]);
    assert.equal(getCalls, 1, "concurrent ensure must share one getDynamicRules");
  });

  it("installs toutiao mp Origin/Referer rules", async () => {
    /** @type {any[]} */
    const added = [];
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
        ResourceType: { XMLHTTPREQUEST: "xmlhttprequest" },
        getDynamicRules: async () => [],
        updateDynamicRules: async ({ addRules }) => {
          added.push(...(addRules || []));
        },
      },
    };
    const { TOUTIAO_DNR_IDS } = await import("./transport.js");
    assert.equal(await ensureTransportSpec("toutiao"), true);
    assert.equal(added.length, 1);
    assert.equal(added[0].id, TOUTIAO_DNR_IDS.mp);
  });

  it("installs juejin api + imagex Origin/Referer rules", async () => {
    /** @type {any[]} */
    const added = [];
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
        ResourceType: { XMLHTTPREQUEST: "xmlhttprequest" },
        getDynamicRules: async () => [],
        updateDynamicRules: async ({ addRules }) => {
          added.push(...(addRules || []));
        },
      },
    };
    assert.equal(await ensureTransportSpec("juejin"), true);
    const ids = added.map((r) => r.id).sort();
    assert.deepEqual(ids, [JUEJIN_DNR_IDS.api, JUEJIN_DNR_IDS.imagex].sort());
    assert.equal(added[0].action.requestHeaders[0].value, "https://juejin.cn");
  });

  it("removes retired upload rule when present", async () => {
    /** @type {number[]} */
    const removed = [];
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        getDynamicRules: async () => [
          { id: CNBLOGS_DNR_IDS.i },
          { id: CNBLOGS_DNR_IDS.uploadRetired },
        ],
        updateDynamicRules: async ({ removeRuleIds }) => {
          removed.push(...(removeRuleIds || []));
        },
      },
    };
    assert.equal(await ensureTransportSpec("cnblogs"), true);
    assert.deepEqual(removed, [CNBLOGS_DNR_IDS.uploadRetired]);
  });
});
