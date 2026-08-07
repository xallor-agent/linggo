/**
 * Extracted publish orchestration for SW + unit tests (mode resolve + delivery guard).
 */

import { getPlatformFeatures, resolveDeliveryMode, degradedPublishToDraftMessage } from "./capabilities.js";
import { withDeliveryGuard } from "./delivery-guard.js";

/**
 * @param {object} job
 * @param {{
 *   getPlatform: (id: string) => import('../types.js').PlatformAdapter | null,
 * }} deps
 * @returns {Promise<{
 *   result: import('../types.js').DeliverResult,
 *   effectiveMode: 'draft' | 'publish',
 *   degraded: boolean,
 *   deliveryNote?: string,
 * }>}
 */
export async function runPublishJob(job, deps) {
  const platform = deps.getPlatform(job.platform);
  if (!platform?.deliver) {
    throw new Error(`unsupported platform in extension: ${job.platform}`);
  }
  const features = getPlatformFeatures(platform);
  const resolved = resolveDeliveryMode(job.deliveryMode, features);
  if (resolved.error) throw new Error(resolved.error);

  // Prefer claim key (jobId:attempts); fall back to jobId so outbox recycle still dedupes.
  const clientDeliveryKey = job.clientDeliveryKey || job.jobId || job.outboxId;
  /** @type {string | undefined} */
  let deliveryNote;
  if (resolved.degraded) {
    deliveryNote = degradedPublishToDraftMessage(platform.name || platform.id);
    console.info(
      `[linggo] ${platform.id}: publish unavailable → draft (clientDeliveryKey=${clientDeliveryKey || ""})`,
    );
  }

  const result = await withDeliveryGuard(clientDeliveryKey, () =>
    platform.deliver({
      ...job,
      deliveryMode: resolved.mode,
      clientDeliveryKey,
    }),
  );

  return {
    result,
    effectiveMode: resolved.mode,
    degraded: resolved.degraded,
    deliveryNote,
  };
}
