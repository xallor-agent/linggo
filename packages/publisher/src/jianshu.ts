/**
 * Jianshu is BestEffort — browser extension only (draft via writer API).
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

export class JianshuExtensionOnlyPublisher implements Publisher, PublisherCapabilities {
  readonly platform: PlatformId = "jianshu";
  readonly tier: SupportTier = "best_effort";

  supportsDraft(): boolean {
    return true;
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
    throw new Error("jianshu is extension-only — load apps/extension in Chrome (developer mode)");
  }
}
