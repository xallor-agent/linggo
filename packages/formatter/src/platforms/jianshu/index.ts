/**
 * Jianshu formatter — HTML for writer notes API (Wechatsync old supportTypes=html).
 */
import type { PlatformFormatter, PlatformId, RenderedPayload } from "@linggo/core";
import { mdToHtml, prepareMarkdown } from "../../shared/md.js";

export class JianshuFormatter implements PlatformFormatter {
  readonly platform: PlatformId = "jianshu";

  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    const md = prepareMarkdown(input.bodyMarkdown, { dropLeadingH1: true });
    return {
      title: input.title.slice(0, 100),
      body: mdToHtml(md),
      contentType: "html",
      meta: { source: "jianshu-html" },
    };
  }
}

export async function formatJianshuPublishAsync(input: {
  title: string;
  bodyMarkdown: string;
}): Promise<{ title: string; html: string }> {
  const { extractAndRenderDiagrams, injectDiagramFragments } = await import(
    "../../mermaid-to-img.js"
  );
  const title = input.title.slice(0, 100);
  const prepared = prepareMarkdown(input.bodyMarkdown, { dropLeadingH1: true });
  const { markdown: withPh, fragments } = await extractAndRenderDiagrams(prepared);
  const html = injectDiagramFragments(mdToHtml(withPh), fragments);
  return { title, html };
}
