/**
 * @linggo/formatter — platform body adapters (MD → platform HTML/Markdown).
 *
 * Layout:
 *   shared/           common MD prep
 *   platforms/zhihu/  Zhihu Draft HTML
 *   platforms/wechat/ WeChat OA HTML (inline CSS, link policy)
 *   platforms/csdn/   CSDN Markdown (+ HTML preview)
 */
import type { PlatformFormatter, PlatformId, RenderedPayload } from "@linggo/core";
import { mdToHtml, prepareMarkdown } from "./shared/md.js";
import { ZhihuFormatter, formatZhihuAsync } from "./platforms/zhihu/index.js";
import { WechatOaFormatter, formatWechatAsync } from "./platforms/wechat/index.js";
import { CsdnFormatter, formatCsdnAsync } from "./platforms/csdn/index.js";
import { JuejinFormatter, formatJuejinPublishAsync } from "./platforms/juejin/index.js";
import { JianshuFormatter, formatJianshuPublishAsync } from "./platforms/jianshu/index.js";
import { CnblogsFormatter, formatCnblogsPublishAsync } from "./platforms/cnblogs/index.js";
import { ToutiaoFormatter, formatToutiaoPublishAsync } from "./platforms/toutiao/index.js";

export { mdToHtml, prepareMarkdown, stripFrontmatter, stripWikilinks } from "./shared/md.js";
export {
  ZhihuFormatter,
  formatZhihuAsync,
  toZhihuHtml,
  sanitizeZhihuPublishHtml,
  replaceMathWithZhihuHtml,
  replaceFootnotesWithZhihuHtml,
} from "./platforms/zhihu/index.js";
export {
  WechatOaFormatter,
  formatWechatAsync,
  toWechatHtml,
  replaceMathWithWechatHtml,
  stripWechatExternalLinks,
  applyWechatInlineStyles,
} from "./platforms/wechat/index.js";
export {
  CsdnFormatter,
  formatCsdnAsync,
  formatCsdnPublishAsync,
  prepareCsdnMarkdown,
} from "./platforms/csdn/index.js";
export {
  JuejinFormatter,
  formatJuejinPublishAsync,
  prepareJuejinMarkdown,
} from "./platforms/juejin/index.js";
export {
  JianshuFormatter,
  formatJianshuPublishAsync,
} from "./platforms/jianshu/index.js";
export {
  CnblogsFormatter,
  formatCnblogsPublishAsync,
  prepareCnblogsMarkdown,
} from "./platforms/cnblogs/index.js";
export {
  ToutiaoFormatter,
  formatToutiaoPublishAsync,
} from "./platforms/toutiao/index.js";

export class StubFormatter implements PlatformFormatter {
  readonly platform: PlatformId = "stub";
  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    return {
      title: input.title,
      body: input.bodyMarkdown,
      contentType: "markdown",
    };
  }
}

export function getFormatter(platform: PlatformId): PlatformFormatter {
  switch (platform) {
    case "stub":
      return new StubFormatter();
    case "wechat_oa":
      return new WechatOaFormatter();
    case "zhihu":
      return new ZhihuFormatter();
    case "csdn":
      return new CsdnFormatter();
    case "juejin":
      return new JuejinFormatter();
    case "jianshu":
      return new JianshuFormatter();
    case "cnblogs":
      return new CnblogsFormatter();
    case "xiaohongshu":
      // Preview-only until long-note deliver is wired (private ProseMirror + signing).
      return {
        platform: "xiaohongshu",
        format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
          return {
            title: input.title,
            body: prepareMarkdown(input.bodyMarkdown, { dropLeadingH1: true }),
            contentType: "markdown",
          };
        },
      };
    case "toutiao":
      return new ToutiaoFormatter();
    default:
      throw new Error(`No formatter for ${platform}`);
  }
}

export type PreviewPlatformId = PlatformId;

/**
 * Workspace preview: platform-specific body HTML.
 * Zhihu / WeChat / CSDN: platform adapters (+ diagrams).
 * stub / fallback: native GFM (+ diagrams), drop leading H1 (chrome already shows title).
 */
export async function renderPlatformBody(
  platform: string,
  input: { title: string; bodyMarkdown: string },
): Promise<{ html: string; contentType: "html" | "markdown"; adapter: string }> {
  if (platform === "zhihu") {
    const payload = await formatZhihuAsync(input);
    return { html: payload.body, contentType: "html", adapter: "zhihu" };
  }

  if (platform === "wechat_oa") {
    const payload = await formatWechatAsync(input);
    return { html: payload.body, contentType: "html", adapter: "wechat_oa" };
  }

  if (platform === "csdn") {
    const payload = await formatCsdnAsync(input);
    return { html: payload.body, contentType: "html", adapter: "csdn" };
  }

  if (platform === "juejin") {
    const payload = await formatJuejinPublishAsync(input);
    const html = await formatNativePreviewHtml(payload.markdown);
    return { html, contentType: "html", adapter: "juejin" };
  }

  if (platform === "jianshu") {
    const payload = await formatJianshuPublishAsync(input);
    return { html: payload.html, contentType: "html", adapter: "jianshu" };
  }

  if (platform === "toutiao") {
    const payload = await formatToutiaoPublishAsync(input);
    return { html: payload.html, contentType: "html", adapter: "toutiao" };
  }

  if (platform === "cnblogs") {
    const payload = await formatCnblogsPublishAsync(input);
    const html = await formatNativePreviewHtml(payload.markdown);
    return { html, contentType: "html", adapter: "cnblogs" };
  }

  // Native MD preview (stub / unknown): GFM + diagrams, no platform reshape.
  const html = await formatNativePreviewHtml(input.bodyMarkdown);
  return {
    html,
    contentType: "html",
    adapter: platform === "stub" ? "stub" : "gfm-preview",
  };
}

/** GFM HTML for workbench chrome: strip frontmatter/wikilinks/leading H1, render diagrams. */
export async function formatNativePreviewHtml(bodyMarkdown: string): Promise<string> {
  const { extractAndRenderDiagrams, injectDiagramFragments } = await import("./mermaid-to-img.js");
  const md = prepareMarkdown(bodyMarkdown, { dropLeadingH1: true });
  const { markdown: withPlaceholders, fragments } = await extractAndRenderDiagrams(md);
  return injectDiagramFragments(mdToHtml(withPlaceholders), fragments);
}
export { contentImageSources, freezeMarkdownImages, safePreviewHtml, assertStaticContentHtml } from "./frozen-content.js";
