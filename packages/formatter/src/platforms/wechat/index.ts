/**
 * WeChat Official Account formatter.
 * Clean-room rules from Wechatsync `platforms/weixin.ts` (HTML + inline CSS + link policy).
 */
import type { PlatformFormatter, RenderedPayload } from "@linggo/core";
import { mdToHtml, prepareMarkdown } from "../../shared/md.js";
import { toWechatHtml } from "./html.js";
import { replaceMathWithWechatHtml } from "./math.js";

export { toWechatHtml, stripWechatExternalLinks, applyWechatInlineStyles } from "./html.js";
export { replaceMathWithWechatHtml } from "./math.js";

function prepareWechatMarkdown(bodyMarkdown: string): string {
  return prepareMarkdown(bodyMarkdown, { dropLeadingH1: true });
}

function formatWechatSync(md: string): string {
  const withMath = replaceMathWithWechatHtml(md);
  return toWechatHtml(mdToHtml(withMath));
}

export class WechatOaFormatter implements PlatformFormatter {
  readonly platform = "wechat_oa" as const;

  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    const title = input.title.slice(0, 64);
    const md = prepareWechatMarkdown(input.bodyMarkdown);
    return {
      title,
      body: formatWechatSync(md),
      contentType: "html",
      meta: { digest: title.slice(0, 54) },
    };
  }
}

/**
 * Preview / publish path with diagram rendering (Mermaid/Graphviz).
 * Browser: SVG inline; Node: PNG — same pipeline as Zhihu.
 */
export async function formatWechatAsync(input: {
  title: string;
  bodyMarkdown: string;
}): Promise<RenderedPayload> {
  const { extractAndRenderDiagrams, injectDiagramFragments } = await import(
    "../../mermaid-to-img.js"
  );
  let md = prepareWechatMarkdown(input.bodyMarkdown);
  const { markdown: withPlaceholders, fragments } = await extractAndRenderDiagrams(md);
  const html = injectDiagramFragments(formatWechatSync(withPlaceholders), fragments);
  return {
    title: input.title.slice(0, 64),
    body: html,
    contentType: "html",
    meta: { digest: input.title.slice(0, 54) },
  };
}
