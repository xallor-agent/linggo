/**
 * declarativeNetRequest header injection for extension-initiated fetches.
 * Clean-room: same *behavior* as community adapters (force Origin/Referer for CSRF),
 * no GPL code vendored.
 *
 * Rules are scoped with initiatorDomains = this extension id — does not rewrite
 * ordinary tab navigations.
 */

/** Stable ids — keep out of the way of other dynamic rules. */
export const CNBLOGS_DNR_IDS = Object.freeze({
  i: 7101,
  /** Retired upload rule — removed on ensure so old SW installs clean up. */
  uploadRetired: 7102,
});

/**
 * Ensure Origin/Referer for i.cnblogs.com write APIs.
 * @returns {Promise<boolean>} true if rules are active (or already present)
 */
export async function ensureCnblogsHeaderRules() {
  const dnr = globalThis.chrome?.declarativeNetRequest;
  const extId = globalThis.chrome?.runtime?.id;
  if (!dnr?.updateDynamicRules || !extId) return false;

  const existing = await dnr.getDynamicRules();
  const have = new Set(existing.map((r) => r.id));
  /** @type {chrome.declarativeNetRequest.Rule[]} */
  const addRules = [];
  /** @type {number[]} */
  const removeRuleIds = [];

  if (have.has(CNBLOGS_DNR_IDS.uploadRetired)) {
    removeRuleIds.push(CNBLOGS_DNR_IDS.uploadRetired);
  }

  const modify = dnr.RuleActionType?.MODIFY_HEADERS || "modifyHeaders";
  const setOp = dnr.HeaderOperation?.SET || "set";
  const xhr = dnr.ResourceType?.XMLHTTPREQUEST || "xmlhttprequest";

  if (!have.has(CNBLOGS_DNR_IDS.i)) {
    addRules.push({
      id: CNBLOGS_DNR_IDS.i,
      priority: 1,
      action: {
        type: modify,
        requestHeaders: [
          { header: "Origin", operation: setOp, value: "https://i.cnblogs.com" },
          { header: "Referer", operation: setOp, value: "https://i.cnblogs.com/" },
        ],
      },
      condition: {
        urlFilter: "*://i.cnblogs.com/*",
        initiatorDomains: [extId],
        resourceTypes: [xhr],
      },
    });
  }

  if (addRules.length || removeRuleIds.length) {
    await dnr.updateDynamicRules({ addRules, removeRuleIds });
  }
  return true;
}
