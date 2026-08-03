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
import { formatCsdnAsync } from "./platforms/csdn/index.js";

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
  prepareCsdnMarkdown,
} from "./platforms/csdn/index.js";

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
    default:
      throw new Error(`No formatter for ${platform}`);
  }
}

export type PreviewPlatformId = PlatformId | "csdn" | "juejin" | "jianshu" | "toutiao";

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
