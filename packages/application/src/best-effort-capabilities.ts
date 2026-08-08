import { createRequire } from "node:module";
import type { PlatformId } from "@linggo/core";
import type { BestEffortDelivery } from "./settings.js";

const require = createRequire(import.meta.url);
const featuresJson = require("./best-effort-platform-features.json") as Record<
  string,
  BestEffortPlatformFeatures
>;

/**
 * Mirrors extension PlatformFeatures for claim-time deliveryMode resolution.
 * SoT table: `best-effort-platform-features.json` — keep in sync with
 * `apps/extension` adapters (asserted by extension registry.test + this package tests).
 *
 * `publish: true` = **platform capability** only (claim may send publish mode).
 * Runtime credentials (e.g. cnblogs OpenAPI PAT) live in the extension — missing/invalid
 * PAT must not flip this flag back to false.
 */
export type BestEffortPlatformFeatures = {
  draft: boolean;
  publish: boolean;
};

/** Exported for cross-package reconciliation tests. */
export const BEST_EFFORT_PLATFORM_FEATURES: Partial<
  Record<PlatformId, BestEffortPlatformFeatures>
> = featuresJson;

export function getBestEffortPlatformFeatures(
  platform: PlatformId,
): BestEffortPlatformFeatures | null {
  return BEST_EFFORT_PLATFORM_FEATURES[platform] ?? null;
}

/**
 * Prefer publish→draft degrade over hard-fail when the platform is draft-only.
 * Never silently upgrade draft→publish (align with extension resolveDeliveryMode).
 */
export function resolveClaimDeliveryMode(
  platform: PlatformId,
  requested: BestEffortDelivery,
): { deliveryMode: BestEffortDelivery; degradedFromPublish: boolean; error?: string } {
  const features = getBestEffortPlatformFeatures(platform);
  if (!features) {
    return { deliveryMode: requested, degradedFromPublish: false };
  }
  if (requested === "publish" && !features.publish && features.draft) {
    return { deliveryMode: "draft", degradedFromPublish: true };
  }
  if (requested === "draft" && !features.draft) {
    return {
      deliveryMode: "draft",
      degradedFromPublish: false,
      error: "该平台当前不支持草稿投递",
    };
  }
  if (requested === "publish" && !features.publish && !features.draft) {
    return {
      deliveryMode: "publish",
      degradedFromPublish: false,
      error: "该平台当前不支持投递",
    };
  }
  return { deliveryMode: requested, degradedFromPublish: false };
}

/** Product copy when claim/SW degraded publish → draft. */
export function degradedPublishToDraftMessage(platformLabel: string): string {
  return `${platformLabel}当前仅支持草稿，已改为发送到编辑区（未直发）`;
}
