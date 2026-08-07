/**
 * 博客园 is BestEffort — browser extension only (draft via i.cnblogs.com API).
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

export class CnblogsExtensionOnlyPublisher implements Publisher, PublisherCapabilities {
  readonly platform: PlatformId = "cnblogs";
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
    throw new Error("cnblogs is extension-only — load apps/extension in Chrome (developer mode)");
  }
}
