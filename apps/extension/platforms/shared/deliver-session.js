import { executionContext } from '../../local/context.js';
/**
 * Deliver-time session gate — keep sidebar checkAuth heavy; deliver stays cheap.
 *
 * Contract:
 * - Adapter must implement checkSession() (cookie / one cheap probe).
 * - Do NOT call full checkAuth() here (nick enrichment, write-gate, duplicate DNR).
 */

/**
 * @param {import('../types.js').PlatformAdapter} adapter
 * @returns {Promise<import('../types.js').AuthResult>}
 */
export async function assertDeliverSession(adapter) {
  if (typeof adapter?.checkSession !== "function") {
    throw new Error(
      `${adapter?.id || "platform"}: checkSession required for deliver (do not use checkAuth)`,
    );
  }
  const result = executionContext() && adapter.checkIdentity ? await adapter.checkIdentity() : await adapter.checkSession();
  if (!result?.ok) {
    throw new Error(result?.error || `${adapter.id || "platform"} not logged in`);
  }
  const expected = executionContext()?.identity;
  if (expected && String(result.id || "") !== expected) throw new Error("目标账号已变化或无法核实");
  return result;
}
