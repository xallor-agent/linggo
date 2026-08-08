import fs from "node:fs/promises";
import path from "node:path";
import {
  escapeHtml,
  type CredentialStore,
  type PlatformId,
  type PublishResult,
  type Publisher,
  type PublisherCapabilities,
  type RenderedPayload,
  type SupportTier,
} from "@linggo/core";
import { ZhihuExtensionOnlyPublisher } from "./zhihu.js";
import { CsdnExtensionOnlyPublisher } from "./csdn.js";
import { JuejinExtensionOnlyPublisher } from "./juejin.js";
import { JianshuExtensionOnlyPublisher } from "./jianshu.js";
import { CnblogsExtensionOnlyPublisher } from "./cnblogs.js";
import { XiaohongshuExtensionOnlyPublisher } from "./xiaohongshu.js";
import { ToutiaoExtensionOnlyPublisher } from "./toutiao.js";

abstract class BasePublisher implements Publisher, PublisherCapabilities {
  abstract readonly platform: PlatformId;
  abstract readonly tier: SupportTier;
  abstract supportsDraft(): boolean;
  abstract supportsAsset(): boolean;
  abstract supportsPreview(): boolean;
  abstract supportsPublish(): boolean;

  async submit(input: {
    tenantId: string;
    payload: RenderedPayload;
    credentials: CredentialStore;
    dryRun?: boolean;
  }): Promise<PublishResult> {
    if (!this.supportsDraft()) {
      throw new Error(`${this.platform} does not support draft`);
    }
    return this.createDraft(input);
  }

  abstract createDraft(input: {
    tenantId: string;
    payload: RenderedPayload;
    credentials: CredentialStore;
    dryRun?: boolean;
  }): Promise<PublishResult>;
}

/** Shared local-file scaffold under LINGGO_OUTBOX (not a platform draft). */
async function writeLocalScaffold(input: {
  outDir: string;
  tenantId: string;
  subdir?: string;
  fileName: string;
  contents: string | Buffer;
}): Promise<{ absolutePath: string }> {
  const dir = path.resolve(input.outDir, input.tenantId, ...(input.subdir ? [input.subdir] : []));
  await fs.mkdir(dir, { recursive: true });
  const absolutePath = path.join(dir, input.fileName);
  await fs.writeFile(absolutePath, input.contents, "utf8");
  return { absolutePath };
}

/**
 * Local test publisher. Tier is `official` so Official Worker claims it in e2e —
 * outcome is always `simulated`, never a real platform draft.
 */
export class StubPublisher extends BasePublisher {
  readonly platform: PlatformId = "stub";
  readonly tier: SupportTier = "official";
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

  constructor(private readonly outDir = process.env.LINGGO_OUTBOX ?? "outbox") {
    super();
  }

  async createDraft(input: {
    tenantId: string;
    payload: RenderedPayload;
    credentials: CredentialStore;
    dryRun?: boolean;
  }): Promise<PublishResult> {
    const id = `stub_${Date.now()}`;
    const assetDir = path.resolve(this.outDir, input.tenantId, id, "assets");

    const copiedAssets: Array<{ sourceRef?: string; outPath: string; role?: string }> = [];
    for (const asset of input.payload.assets ?? []) {
      await fs.mkdir(assetDir, { recursive: true });
      const name = path.basename(asset.localPath);
      const outPath = path.join(assetDir, name);
      try {
        await fs.copyFile(asset.localPath, outPath);
        copiedAssets.push({
          sourceRef: asset.sourceRef,
          outPath,
          role: asset.role,
        });
      } catch (err) {
        copiedAssets.push({
          sourceRef: asset.sourceRef,
          outPath: `MISSING:${asset.localPath}`,
          role: asset.role,
        });
        console.warn("[stub] asset copy failed", err);
      }
    }

    const body = {
      id,
      title: input.payload.title,
      body: input.payload.body,
      contentType: input.payload.contentType,
      coverPath: input.payload.coverPath ?? null,
      assets: copiedAssets,
      dryRun: Boolean(input.dryRun),
      createdAt: new Date().toISOString(),
    };
    const { absolutePath: file } = await writeLocalScaffold({
      outDir: this.outDir,
      tenantId: input.tenantId,
      fileName: `${id}.json`,
      contents: JSON.stringify(body, null, 2),
    });
    return {
      externalId: id,
      draftUrl: `file://${file}`,
      status: "simulated",
      raw: body,
    };
  }
}

export class WechatOaPublisher extends BasePublisher {
  readonly platform: PlatformId = "wechat_oa";
  readonly tier: SupportTier = "official";
  supportsDraft(): boolean {
    return true;
  }
  supportsAsset(): boolean {
    // R1: must implement media/upload + thumb_media_id before claiming asset support.
    return false;
  }
  supportsPreview(): boolean {
    return false;
  }
  supportsPublish(): boolean {
    // Official path is draft-only until product explicitly enables publish API.
    return false;
  }

  async createDraft(input: {
    tenantId: string;
    payload: RenderedPayload;
    credentials: CredentialStore;
    dryRun?: boolean;
  }): Promise<PublishResult> {
    const dry =
      input.dryRun ||
      process.env.LINGGO_WECHAT_DRY_RUN === "1" ||
      process.env.LINGGO_WECHAT_DRY_RUN === "true";

    if (dry) {
      const id = `wechat_dry_${Date.now()}`;
      return {
        externalId: id,
        draftUrl: `https://mp.weixin.qq.com/cgi-bin/appmsg?action=edit&dry=${id}`,
        status: "simulated",
        raw: { dryRun: true, title: input.payload.title },
      };
    }

    const appId = await input.credentials.get(input.tenantId, "WECHAT_APP_ID");
    const appSecret = await input.credentials.get(input.tenantId, "WECHAT_APP_SECRET");
    if (!appId || !appSecret) {
      throw new Error("Missing WECHAT_APP_ID / WECHAT_APP_SECRET credentials");
    }

    const tokenRes = await fetch(
      `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}`,
    );
    if (!tokenRes.ok) {
      throw new Error(`WeChat token HTTP ${tokenRes.status}`);
    }
    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      errcode?: number;
      errmsg?: string;
    };
    if (!tokenJson.access_token) {
      throw new Error(`WeChat token error: ${tokenJson.errcode} ${tokenJson.errmsg}`);
    }

    // WechatOaFormatter always emits html; keep escapeHtml as a safety net only.
    const html =
      input.payload.contentType === "html"
        ? input.payload.body
        : `<p>${escapeHtml(input.payload.body).replace(/\n/g, "</p><p>")}</p>`;

    const thumb = input.payload.meta?.thumbMediaId ?? "";
    if (!thumb) {
      console.warn(
        "[wechat_oa] thumb_media_id empty — live draft/add may fail; R1 must upload cover",
      );
    }

    const draftRes = await fetch(
      `https://api.weixin.qq.com/cgi-bin/draft/add?access_token=${tokenJson.access_token}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          articles: [
            {
              title: input.payload.title.slice(0, 64),
              author: input.payload.meta?.author ?? "",
              digest: input.payload.meta?.digest ?? input.payload.title.slice(0, 54),
              content: html,
              content_source_url: input.payload.meta?.sourceUrl ?? "",
              thumb_media_id: thumb,
              need_open_comment: 0,
              only_fans_can_comment: 0,
            },
          ],
        }),
      },
    );
    if (!draftRes.ok) {
      throw new Error(`WeChat draft HTTP ${draftRes.status}`);
    }
    const draftJson = (await draftRes.json()) as {
      media_id?: string;
      errcode?: number;
      errmsg?: string;
    };
    if (!draftJson.media_id) {
      throw new Error(`WeChat draft error: ${draftJson.errcode} ${draftJson.errmsg}`);
    }

    return {
      externalId: draftJson.media_id,
      draftUrl: `https://mp.weixin.qq.com/cgi-bin/appmsg?action=list_card&type=10`,
      status: "drafted",
      raw: draftJson,
    };
  }
}

export { ZhihuExtensionOnlyPublisher as ZhihuRunnerPublisher } from "./zhihu.js";
export { ZhihuExtensionOnlyPublisher } from "./zhihu.js";
export { CsdnExtensionOnlyPublisher } from "./csdn.js";
export { JuejinExtensionOnlyPublisher } from "./juejin.js";
export { JianshuExtensionOnlyPublisher } from "./jianshu.js";
export { CnblogsExtensionOnlyPublisher } from "./cnblogs.js";
export { XiaohongshuExtensionOnlyPublisher } from "./xiaohongshu.js";
export { ToutiaoExtensionOnlyPublisher } from "./toutiao.js";

export const PLATFORM_IDS: PlatformId[] = [
  "stub",
  "wechat_oa",
  "zhihu",
  "csdn",
  "juejin",
  "jianshu",
  "cnblogs",
  "xiaohongshu",
  "toutiao",
];

export function getPublisher(platform: PlatformId): Publisher {
  switch (platform) {
    case "stub":
      return new StubPublisher();
    case "wechat_oa":
      return new WechatOaPublisher();
    case "zhihu":
      return new ZhihuExtensionOnlyPublisher();
    case "csdn":
      return new CsdnExtensionOnlyPublisher();
    case "juejin":
      return new JuejinExtensionOnlyPublisher();
    case "jianshu":
      return new JianshuExtensionOnlyPublisher();
    case "cnblogs":
      return new CnblogsExtensionOnlyPublisher();
    case "xiaohongshu":
      return new XiaohongshuExtensionOnlyPublisher();
    case "toutiao":
      return new ToutiaoExtensionOnlyPublisher();
    default:
      throw new Error(`Unsupported platform: ${platform}`);
  }
}

export function getPublisherCapabilities(platform: PlatformId): PublisherCapabilities {
  return getPublisher(platform);
}

export function listPlatformCatalog(): Array<{
  platform: PlatformId;
  tier: SupportTier;
  draft: boolean;
  asset: boolean;
  preview: boolean;
  publish: boolean;
}> {
  return PLATFORM_IDS.map((platform) => {
    const p = getPublisher(platform);
    return {
      platform,
      tier: p.tier,
      draft: p.supportsDraft(),
      asset: p.supportsAsset(),
      preview: p.supportsPreview(),
      publish: p.supportsPublish(),
    };
  });
}
