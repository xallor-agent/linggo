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

/**
 * Align requested BestEffort mode with platform features.
 * Prefer degrading publish→draft over hard-fail when draft exists.
 *
 * @param {string | undefined} requested
 * @param {import('../types.js').PlatformFeatures} features
 * @returns {{ mode: 'draft' | 'publish', degraded: boolean, error?: string }}
 */
export function resolveDeliveryMode(requested, features) {
  const want = requested === "draft" ? "draft" : "publish";

  if (want === "draft") {
    if (!features.draft) {
      return {
        mode: "draft",
        degraded: false,
        error: "该平台当前不支持草稿投递",
      };
    }
    return { mode: "draft", degraded: false };
  }

  if (features.publish) {
    return { mode: "publish", degraded: false };
  }
  if (features.draft) {
    return { mode: "draft", degraded: true };
  }
  return {
    mode: "publish",
    degraded: false,
    error: "该平台当前不支持投递",
  };
}

/**
 * Product copy when claim/SW degraded publish → draft.
 * @param {string} platformName
 */
export function degradedPublishToDraftMessage(platformName) {
  return `${platformName}当前仅支持草稿，已改为发送到编辑区（未直发）`;
}
