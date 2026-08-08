/**
 * Declarative transport (DNR Origin/Referer) for extension-initiated fetches.
 * Platforms declare `transportSpecId`; runtime installs rules — adapters stay thin.
 */

/**
 * @typedef {Object} TransportRule
 * @property {number} dnrId
 * @property {string} urlFilter
 * @property {string} origin
 * @property {string} referer
 *
 * @typedef {Object} TransportSpec
 * @property {string} id
 * @property {TransportRule[]} rules
 * @property {number[]} [retireRuleIds]  remove stale ids from older builds
 */

/** @type {Record<string, TransportSpec>} */
export const TRANSPORT_SPECS = Object.freeze({
  cnblogs: Object.freeze({
    id: "cnblogs",
    rules: Object.freeze([
      Object.freeze({
        dnrId: 7101,
        urlFilter: "*://i.cnblogs.com/*",
        origin: "https://i.cnblogs.com",
        referer: "https://i.cnblogs.com/",
      }),
    ]),
    /** Retired upload rule — removed on ensure so old SW installs clean up. */
    retireRuleIds: Object.freeze([7102]),
  }),
  juejin: Object.freeze({
    id: "juejin",
    rules: Object.freeze([
      Object.freeze({
        dnrId: 7201,
        urlFilter: "*://api.juejin.cn/*",
        origin: "https://juejin.cn",
        referer: "https://juejin.cn/",
      }),
      /** Reserved for ImageX (J3); safe to install before media provider lands. */
      Object.freeze({
        dnrId: 7202,
        urlFilter: "*://imagex.bytedanceapi.com/*",
        origin: "https://juejin.cn",
        referer: "https://juejin.cn/",
      }),
    ]),
  }),
  /** Wechatsync tutorial warm page + article/publish on mp.toutiao.com */
  toutiao: Object.freeze({
    id: "toutiao",
    rules: Object.freeze([
      Object.freeze({
        dnrId: 7301,
        urlFilter: "*://mp.toutiao.com/*",
        origin: "https://mp.toutiao.com",
        referer: "https://mp.toutiao.com/profile_v4/graphic/publish",
      }),
    ]),
  }),
});

/** Stable ids for tests / docs (cnblogs). */
export const CNBLOGS_DNR_IDS = Object.freeze({
  i: 7101,
  uploadRetired: 7102,
});

/** Stable ids for tests / docs (juejin). */
export const JUEJIN_DNR_IDS = Object.freeze({
  api: 7201,
  imagex: 7202,
});

/** Stable ids for tests / docs (toutiao). */
export const TOUTIAO_DNR_IDS = Object.freeze({
  mp: 7301,
});

/** @type {Map<string, Promise<boolean>>} */
const inflightEnsure = new Map();

/**
 * @param {string} specId
 * @returns {TransportSpec | null}
 */
export function getTransportSpec(specId) {
  return TRANSPORT_SPECS[specId] || null;
}

/**
 * Ensure DNR rules for a named TransportSpec (in-flight coalesced per specId).
 * @param {string} specId
 * @returns {Promise<boolean>} true if rules are active (or chrome DNR unavailable → false)
 */
export async function ensureTransportSpec(specId) {
  const pending = inflightEnsure.get(specId);
  if (pending) return pending;

  const run = ensureTransportSpecUnsynced(specId).finally(() => {
    inflightEnsure.delete(specId);
  });
  inflightEnsure.set(specId, run);
  return run;
}

/**
 * @param {string} specId
 * @returns {Promise<boolean>}
 */
async function ensureTransportSpecUnsynced(specId) {
  const spec = getTransportSpec(specId);
  if (!spec) {
    console.warn(`[linggo-ext] unknown transportSpecId: ${specId}`);
    return false;
  }

  const dnr = globalThis.chrome?.declarativeNetRequest;
  const extId = globalThis.chrome?.runtime?.id;
  if (!dnr?.updateDynamicRules || !extId) return false;

  const existing = await dnr.getDynamicRules();
  const have = new Set(existing.map((r) => r.id));
  /** @type {chrome.declarativeNetRequest.Rule[]} */
  const addRules = [];
  /** @type {number[]} */
  const removeRuleIds = [];

  for (const id of spec.retireRuleIds || []) {
    if (have.has(id)) removeRuleIds.push(id);
  }

  const modify = dnr.RuleActionType?.MODIFY_HEADERS || "modifyHeaders";
  const setOp = dnr.HeaderOperation?.SET || "set";
  const xhr = dnr.ResourceType?.XMLHTTPREQUEST || "xmlhttprequest";

  for (const rule of spec.rules) {
    if (have.has(rule.dnrId)) continue;
    addRules.push({
      id: rule.dnrId,
      priority: 1,
      action: {
        type: modify,
        requestHeaders: [
          { header: "Origin", operation: setOp, value: rule.origin },
          { header: "Referer", operation: setOp, value: rule.referer },
        ],
      },
      condition: {
        urlFilter: rule.urlFilter,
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

/** Test helper — drop in-flight coalescing state. */
export function clearTransportEnsureInflight() {
  inflightEnsure.clear();
}
