/**
 * Zhihu is BestEffort and runs only in the browser extension (session cookies).
 * Node must not submit — this stub exists for catalog / tier routing.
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

export class ZhihuExtensionOnlyPublisher implements Publisher, PublisherCapabilities {
  readonly platform: PlatformId = "zhihu";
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
    throw new Error("zhihu is extension-only — load apps/extension in Chrome (developer mode)");
  }
}
