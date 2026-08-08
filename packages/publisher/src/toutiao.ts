/**
 * Toutiao — BestEffort catalog entry.
 * Real draft deliver is in the Chrome extension (Wechatsync tutorial article/publish).
 * Node submit is not used for BestEffort (extension claim/complete).
 */
import type {
  CredentialStore,
  PlatformId,
  PublishResult,
  Publisher,
  PublisherCapabilities,
  RenderedPayload,
  SupportTier,
} from "@linggo/core";

export class ToutiaoExtensionOnlyPublisher implements Publisher, PublisherCapabilities {
  readonly platform: PlatformId = "toutiao";
  readonly tier: SupportTier = "best_effort";

  supportsDraft(): boolean {
    return true;
  }
  supportsAsset(): boolean {
    return false;
  }
  supportsPreview(): boolean {
    return true;
  }
  supportsPublish(): boolean {
    // Extension: save:0 draft then save:1 submit (live mp capture 2026-08-08).
    return true;
  }

  async submit(_input: {
    tenantId: string;
    payload: RenderedPayload;
    credentials: CredentialStore;
    dryRun?: boolean;
  }): Promise<PublishResult> {
    throw new Error(
      "toutiao BestEffort runs in the browser extension (claim/complete), not Node submit",
    );
  }
}
