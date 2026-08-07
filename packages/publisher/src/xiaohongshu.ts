/**
 * Xiaohongshu — BestEffort catalog entry.
 * Extension currently detects login only; deliver pending public API / private community adapter.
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

export class XiaohongshuExtensionOnlyPublisher implements Publisher, PublisherCapabilities {
  readonly platform: PlatformId = "xiaohongshu";
  readonly tier: SupportTier = "best_effort";

  supportsDraft(): boolean {
    return false;
  }
  supportsAsset(): boolean {
    return false;
  }
  supportsPreview(): boolean {
    return false;
  }
  supportsPublish(): boolean {
    return false;
  }

  async submit(_input: {
    tenantId: string;
    payload: RenderedPayload;
    credentials: CredentialStore;
    dryRun?: boolean;
  }): Promise<PublishResult> {
    throw new Error(
      "xiaohongshu deliver is not wired — extension can detect login only (community long-note API is private / signed)",
    );
  }
}
