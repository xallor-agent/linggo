/**
 * Platform capability helpers — keep draft/publish/media decisions out of ad-hoc if (platform===).
 */

/**
 * @param {import('../types.js').PlatformAdapter} adapter
 * @returns {import('../types.js').PlatformFeatures}
 */
export function getPlatformFeatures(adapter) {
  const caps = adapter?.capabilities || [];
  /** @type {import('../types.js').PlatformFeatures} */
  const base = {
    detect: caps.includes("detect"),
    draft: caps.includes("draft"),
    publish: caps.includes("publish"),
    mediaUpload: Boolean(adapter?.mediaProviderId),
    taxonomy: false,
  };
  return { ...base, ...(adapter?.features || {}) };
}

/**
 * @param {import('../types.js').PlatformAdapter} adapter
 */
export function isDeliverableAdapter(adapter) {
  if (typeof adapter?.deliver !== "function") return false;
  const f = getPlatformFeatures(adapter);
  return f.draft || f.publish;
}
