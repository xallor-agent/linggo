/**
 * CSDN formatter.
 * Community (Wechatsync): outputFormat=markdown for editor/API; HTML for preview.
 * Not yet a domain PlatformId for publish — preview + future publish share this module.
 */
import type { RenderedPayload } from "@linggo/core";
import { mdToHtml } from "../../shared/md.js";
import { prepareCsdnMarkdown } from "./markdown.js";

export { prepareCsdnMarkdown } from "./markdown.js";

export class CsdnFormatter {
  readonly platform = "csdn" as const;

  /** Body for CSDN markdown editor / saveArticle.markdowncontent */
  formatMarkdown(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    const title = input.title.slice(0, 100);
    const markdown = prepareCsdnMarkdown(input.bodyMarkdown, title);
    return {
      title,
      body: markdown,
      contentType: "markdown",
    };
  }

  /** HTML preview for workbench (derived from prepared markdown). */
  formatPreviewHtml(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    const mdPayload = this.formatMarkdown(input);
    return {
      title: mdPayload.title,
      body: mdToHtml(mdPayload.body),
      contentType: "html",
      meta: { source: "csdn-markdown" },
    };
  }

  /** Alias used by preview pipeline. */
  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    return this.formatPreviewHtml(input);
  }
}

export async function formatCsdnAsync(input: {
  title: string;
  bodyMarkdown: string;
}): Promise<RenderedPayload> {
  const { extractAndRenderDiagrams, injectDiagramFragments } = await import(
    "../../mermaid-to-img.js"
  );
  const prepared = prepareCsdnMarkdown(input.bodyMarkdown, input.title);
  const { markdown: withPlaceholders, fragments } = await extractAndRenderDiagrams(prepared);
  const html = injectDiagramFragments(mdToHtml(withPlaceholders), fragments);
  return {
    title: input.title.slice(0, 100),
    body: html,
    contentType: "html",
    meta: { source: "csdn-markdown" },
  };
}
