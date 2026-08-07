import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { CNBLOGS_DNR_IDS, ensureCnblogsHeaderRules } from "./header-rules.js";

describe("ensureCnblogsHeaderRules", () => {
  /** @type {any} */
  let previousChrome;

  beforeEach(() => {
    previousChrome = globalThis.chrome;
  });

  afterEach(() => {
    if (previousChrome !== undefined) globalThis.chrome = previousChrome;
    else delete globalThis.chrome;
  });

  it("no-ops without chrome.declarativeNetRequest", async () => {
    globalThis.chrome = {};
    assert.equal(await ensureCnblogsHeaderRules(), false);
  });

  it("installs Origin/Referer for i.cnblogs only (no upload)", async () => {
    /** @type {any[]} */
    const added = [];
    /** @type {number[]} */
    const removed = [];
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        RuleActionType: { MODIFY_HEADERS: "modifyHeaders" },
        HeaderOperation: { SET: "set" },
        ResourceType: { XMLHTTPREQUEST: "xmlhttprequest" },
        getDynamicRules: async () => [],
        updateDynamicRules: async ({ addRules, removeRuleIds }) => {
          added.push(...(addRules || []));
          removed.push(...(removeRuleIds || []));
        },
      },
    };

    assert.equal(await ensureCnblogsHeaderRules(), true);
    assert.equal(added.length, 1);
    assert.equal(added[0].id, CNBLOGS_DNR_IDS.i);
    assert.deepEqual(added[0].condition.initiatorDomains, ["linggo-test-ext"]);
    const headers = Object.fromEntries(
      added[0].action.requestHeaders.map((h) => [h.header, h.value]),
    );
    assert.equal(headers.Origin, "https://i.cnblogs.com");
    assert.equal(headers.Referer, "https://i.cnblogs.com/");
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
    assert.equal(await ensureCnblogsHeaderRules(), true);
    assert.deepEqual(removed, [CNBLOGS_DNR_IDS.uploadRetired]);
  });

  it("skips add when i rule already present and upload gone", async () => {
    let updateCalls = 0;
    globalThis.chrome = {
      runtime: { id: "linggo-test-ext" },
      declarativeNetRequest: {
        getDynamicRules: async () => [{ id: CNBLOGS_DNR_IDS.i }],
        updateDynamicRules: async () => {
          updateCalls += 1;
        },
      },
    };
    assert.equal(await ensureCnblogsHeaderRules(), true);
    assert.equal(updateCalls, 0);
  });
});
