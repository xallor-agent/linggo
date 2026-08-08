/**
 * Cnblogs OpenAPI PAT — local to the extension only (never leave chrome.storage).
 *
 * States: none | present | invalid
 * - present = saved, not proven bad (includes never-validated)
 * - invalid = real OpenAPI publish returned 401/403
 * No probe posts on save.
 */

export const CNBLOGS_PAT_STORAGE_KEY = "cnblogs.openApiPat";
export const CNBLOGS_PAT_STATUS_KEY = "cnblogs.openApiPatStatus";

/** @typedef {'none' | 'present' | 'invalid'} CnblogsPatStatus */

/**
 * Normalize raw storage values → status (never invent present without a token).
 * @param {{ token?: unknown, status?: unknown }} raw
 * @returns {CnblogsPatStatus}
 */
export function interpretCnblogsPatStorage(raw) {
  const token = String(raw?.token ?? "").trim();
  if (!token) return "none";
  const status = String(raw?.status ?? "").trim();
  if (status === "invalid") return "invalid";
  return "present";
}

/**
 * @returns {Promise<CnblogsPatStatus>}
 */
export async function getCnblogsPatStatus() {
  const bag = await chrome.storage.local.get([
    CNBLOGS_PAT_STORAGE_KEY,
    CNBLOGS_PAT_STATUS_KEY,
  ]);
  return interpretCnblogsPatStorage({
    token: bag[CNBLOGS_PAT_STORAGE_KEY],
    status: bag[CNBLOGS_PAT_STATUS_KEY],
  });
}

/**
 * @returns {Promise<string>}
 */
export async function getCnblogsPatToken() {
  const bag = await chrome.storage.local.get([CNBLOGS_PAT_STORAGE_KEY]);
  return String(bag[CNBLOGS_PAT_STORAGE_KEY] || "").trim();
}

/**
 * Save non-empty PAT → present. Empty clears → none.
 * Does not probe / create posts.
 * @param {string} token
 * @returns {Promise<CnblogsPatStatus>}
 */
export async function saveCnblogsPat(token) {
  const trimmed = String(token || "").trim();
  if (!trimmed) {
    await chrome.storage.local.remove([CNBLOGS_PAT_STORAGE_KEY, CNBLOGS_PAT_STATUS_KEY]);
    return "none";
  }
  await chrome.storage.local.set({
    [CNBLOGS_PAT_STORAGE_KEY]: trimmed,
    [CNBLOGS_PAT_STATUS_KEY]: "present",
  });
  return "present";
}

/**
 * @param {CnblogsPatStatus} status
 */
export async function setCnblogsPatStatus(status) {
  if (status === "none") {
    await chrome.storage.local.remove([CNBLOGS_PAT_STORAGE_KEY, CNBLOGS_PAT_STATUS_KEY]);
    return;
  }
  await chrome.storage.local.set({ [CNBLOGS_PAT_STATUS_KEY]: status });
}

/** Mark credential invalid after OpenAPI 401/403 (keep token for reconfigure UX). */
export async function markCnblogsPatInvalid() {
  const token = await getCnblogsPatToken();
  if (!token) {
    await setCnblogsPatStatus("none");
    return;
  }
  await chrome.storage.local.set({ [CNBLOGS_PAT_STATUS_KEY]: "invalid" });
}
