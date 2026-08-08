/**
 * Pure delivery path resolver — Cookie draft vs OpenAPI publish vs hard fail.
 * Do not scatter if (token) in index.js.
 */

/**
 * @typedef {'none' | 'present' | 'invalid'} CnblogsPatStatus
 *
 * @typedef {{
 *   mode: 'draft' | 'publish',
 *   transport: 'cookie' | 'openapi',
 *   degraded: boolean,
 *   reason?: 'missing_pat' | 'pat_invalid',
 *   error?: 'credential_invalid',
 * }} CnblogsDeliveryPlan
 */

/**
 * @param {{
 *   requestedMode?: string,
 *   patStatus: CnblogsPatStatus,
 * }} input
 * @returns {CnblogsDeliveryPlan}
 */
export function resolveCnblogsDelivery(input) {
  const want = input.requestedMode === "draft" ? "draft" : "publish";
  const pat = input.patStatus;

  if (want === "draft") {
    return { mode: "draft", transport: "cookie", degraded: false };
  }

  if (pat === "none") {
    return {
      mode: "draft",
      transport: "cookie",
      degraded: true,
      reason: "missing_pat",
    };
  }

  if (pat === "invalid") {
    return {
      mode: "publish",
      transport: "openapi",
      degraded: false,
      reason: "pat_invalid",
      error: "credential_invalid",
    };
  }

  return { mode: "publish", transport: "openapi", degraded: false };
}
