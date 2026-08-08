/**
 * Delivery observability — stage timeline for claim → deliver → complete.
 *
 * - Ring buffer in chrome.storage.local (survives brief SW sleep)
 * - Best-effort flush to Linggo `POST /api/extension/delivery-log` → data/extension-delivery.log
 * - Never log PAT / Authorization / cookie values
 */

export const DELIVERY_LOG_STORAGE_KEY = "linggo.deliveryLog";
export const DELIVERY_LOG_MAX = 200;

/** Exact keys only — do not substring-match (would redact patStatus). */
const SECRET_KEYS = new Set([
  "authorization",
  "cookie",
  "token",
  "pat",
  "password",
  "secret",
  "apikey",
  "openapiPat",
  "openApiPat",
  "cnblogs.openApiPat",
]);

/**
 * @param {unknown} value
 * @param {string} [key]
 * @returns {unknown}
 */
export function sanitizeDeliveryLogValue(value, key = "") {
  if (key && SECRET_KEYS.has(String(key).toLowerCase())) {
    return "[redacted]";
  }
  if (Array.isArray(value)) {
    return value.map((v, i) => sanitizeDeliveryLogValue(v, String(i)));
  }
  if (value && typeof value === "object") {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = sanitizeDeliveryLogValue(v, k);
    }
    return out;
  }
  if (typeof value === "string" && value.length > 240) {
    return `${value.slice(0, 240)}…`;
  }
  return value;
}

/**
 * @param {string} stage
 * @param {Record<string, unknown>} [fields]
 */
export function createDeliveryLogEntry(stage, fields = {}) {
  const clean = /** @type {Record<string, unknown>} */ (
    sanitizeDeliveryLogValue(fields) || {}
  );
  return {
    t: new Date().toISOString(),
    stage: String(stage || "unknown"),
    ...clean,
  };
}

/**
 * @param {unknown} existing
 * @param {object[]} entries
 * @param {number} [max]
 */
export function appendDeliveryLogEntries(existing, entries, max = DELIVERY_LOG_MAX) {
  const prev = Array.isArray(existing) ? existing : [];
  const add = Array.isArray(entries) ? entries.filter(Boolean) : [];
  return [...prev, ...add].slice(-Math.max(1, max));
}

/**
 * @param {string} stage
 * @param {Record<string, unknown>} [fields]
 */
export async function deliveryLog(stage, fields = {}) {
  const entry = createDeliveryLogEntry(stage, fields);
  try {
    console.info("[linggo-delivery]", entry.stage, entry);
  } catch {
    /* ignore */
  }

  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    try {
      const bag = await chrome.storage.local.get([DELIVERY_LOG_STORAGE_KEY]);
      const next = appendDeliveryLogEntries(bag[DELIVERY_LOG_STORAGE_KEY], [entry]);
      await chrome.storage.local.set({ [DELIVERY_LOG_STORAGE_KEY]: next });
    } catch (err) {
      console.warn("[linggo-delivery] storage", err);
    }
  }

  void flushDeliveryLogEntries([entry]);
  return entry;
}

/**
 * @param {object[]} entries
 * @param {{ apiBase?: string }} [opts]
 */
export async function flushDeliveryLogEntries(entries, opts = {}) {
  if (!entries?.length) return false;
  try {
    let base = opts.apiBase;
    if (!base && typeof chrome !== "undefined" && chrome.storage?.local) {
      const bag = await chrome.storage.local.get(["apiBase"]);
      base = bag.apiBase;
    }
    base = String(base || "http://127.0.0.1:5173").replace(/\/$/, "");
    const res = await fetch(`${base}/api/extension/delivery-log`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "extension",
        entries,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** @returns {Promise<object[]>} */
export async function readDeliveryLog() {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return [];
  const bag = await chrome.storage.local.get([DELIVERY_LOG_STORAGE_KEY]);
  return Array.isArray(bag[DELIVERY_LOG_STORAGE_KEY])
    ? bag[DELIVERY_LOG_STORAGE_KEY]
    : [];
}

export async function clearDeliveryLog() {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return;
  await chrome.storage.local.remove([DELIVERY_LOG_STORAGE_KEY]);
}
