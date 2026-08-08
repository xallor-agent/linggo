/**
 * Toutiao formatter — HTML for mp article/publish (Wechatsync tutorial supportTypes=html).
 */
import type { PlatformFormatter, PlatformId, RenderedPayload } from "@linggo/core";
import { mdToHtml, prepareMarkdown } from "../../shared/md.js";

export class ToutiaoFormatter implements PlatformFormatter {
  readonly platform: PlatformId = "toutiao";

  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    const md = prepareMarkdown(input.bodyMarkdown, { dropLeadingH1: true });
    return {
      title: input.title.slice(0, 30),
      body: mdToHtml(md),
      contentType: "html",
      meta: { source: "toutiao-html" },
    };
  }
}

export async function formatToutiaoPublishAsync(input: {
  title: string;
  bodyMarkdown: string;
}): Promise<{ title: string; html: string }> {
  const { extractAndRenderDiagrams, injectDiagramFragments } = await import(
    "../../mermaid-to-img.js"
  );
  // Community MP title length is tight (~30); keep honest trim.
  const title = input.title.slice(0, 30);
  const prepared = prepareMarkdown(input.bodyMarkdown, { dropLeadingH1: true });
  const { markdown: withPh, fragments } = await extractAndRenderDiagrams(prepared);
  const html = injectDiagramFragments(mdToHtml(withPh), fragments);
  return { title, html };
}
