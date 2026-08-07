/**
 * In-process deliver dedupe for the service worker lifetime.
 *
 * Platforms rarely expose idempotency keys. Without a guard, SW retry after a
 * successful deliver (e.g. complete API flaky) can create a second draft.
 *
 * Scope: same extension process only. Cleared on SW restart — BestEffort, not DB.
 * Failures are NOT cached (allow retry).
 */

/** @type {Map<string, import('../types.js').DeliverResult>} */
const completed = new Map();
/** @type {Map<string, Promise<import('../types.js').DeliverResult>>} */
const inflight = new Map();

/**
 * @param {string | undefined | null} clientDeliveryKey
 * @param {() => Promise<import('../types.js').DeliverResult>} fn
 * @returns {Promise<import('../types.js').DeliverResult>}
 */
export async function withDeliveryGuard(clientDeliveryKey, fn) {
  const key = String(clientDeliveryKey || "").trim();
  if (!key) return fn();

  const cached = completed.get(key);
  if (cached) return cached;

  const pending = inflight.get(key);
  if (pending) return pending;

  const run = (async () => {
    const result = await fn();
    completed.set(key, result);
    return result;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, run);
  return run;
}

/** Test / SW reset helper. */
export function clearDeliveryGuard() {
  completed.clear();
  inflight.clear();
}

/** @param {string} clientDeliveryKey */
export function peekDeliveryGuard(clientDeliveryKey) {
  return completed.get(String(clientDeliveryKey || "").trim()) || null;
}
