/**
 * Extracted publish orchestration for SW + unit tests (mode resolve + delivery guard).
 */

import { getPlatformFeatures, resolveDeliveryMode, degradedPublishToDraftMessage } from "./capabilities.js";
import { deliveryLog } from "./delivery-log.js";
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

  // Claim SoT: jobId:attempts:outboxId. No jobId/outboxId fallback (re-push collision).
  const clientDeliveryKey = String(job.clientDeliveryKey || "").trim();
  if (!clientDeliveryKey) {
    throw new Error(`missing clientDeliveryKey for ${job.platform || platform.id}`);
  }
  /** @type {string | undefined} */
  let deliveryNote;
  if (resolved.degraded) {
    deliveryNote = degradedPublishToDraftMessage(platform.name || platform.id);
    console.info(
      `[linggo] ${platform.id}: publish unavailable → draft (clientDeliveryKey=${clientDeliveryKey})`,
    );
  }

  await deliveryLog("job.resolve", {
    jobId: job.jobId,
    platform: job.platform,
    requestedMode: job.deliveryMode,
    mode: resolved.mode,
    degraded: resolved.degraded,
    featuresPublish: features.publish,
    featuresDraft: features.draft,
  });

  const t0 = Date.now();
  await deliveryLog("job.deliver.start", {
    jobId: job.jobId,
    platform: job.platform,
    mode: resolved.mode,
    clientDeliveryKey,
  });

  const result = await withDeliveryGuard(clientDeliveryKey, () =>
    platform.deliver({
      ...job,
      deliveryMode: resolved.mode,
      clientDeliveryKey,
    }),
  );

  // Adapter may further degrade (e.g. cnblogs missing PAT) and attach deliveryNote.
  const adapterNote = result?.deliveryNote;
  const note = [deliveryNote, adapterNote].filter(Boolean).join("；") || undefined;
  const effectiveMode =
    result?.published === true
      ? "publish"
      : resolved.degraded || Boolean(adapterNote)
        ? "draft"
        : resolved.mode;

  await deliveryLog("job.deliver.adapter_done", {
    jobId: job.jobId,
    platform: job.platform,
    ms: Date.now() - t0,
    effectiveMode,
    published: Boolean(result?.published),
    externalId: result?.externalId,
    adapterDegraded: Boolean(adapterNote),
  });

  return {
    result,
    effectiveMode,
    degraded: resolved.degraded || Boolean(adapterNote),
    deliveryNote: note,
  };
}
