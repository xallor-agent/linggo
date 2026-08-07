/**
 * CSDN formatter.
 * Community (Wechatsync): outputFormat=markdown for editor/API; HTML for preview/display.
 * saveArticle needs both markdowncontent + rendered HTML content.
 */
import type { PlatformId, PlatformFormatter, RenderedPayload } from "@linggo/core";
import { mdToHtml } from "../../shared/md.js";
import { prepareCsdnMarkdown } from "./markdown.js";

export { prepareCsdnMarkdown } from "./markdown.js";

const DIAGRAM_PH = (i: number) => `%%LINGGO_DIAGRAM_${i}%%`;

export class CsdnFormatter implements PlatformFormatter {
  readonly platform: PlatformId = "csdn";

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

  /** Sync path used by getFormatter — markdown source of truth. */
  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    return this.formatMarkdown(input);
  }
}

export async function formatCsdnAsync(input: {
  title: string;
  bodyMarkdown: string;
}): Promise<RenderedPayload> {
  const published = await formatCsdnPublishAsync(input);
  return {
    title: published.title,
    body: published.html,
    contentType: "html",
    meta: { source: "csdn-markdown" },
  };
}

/**
 * Claim/extension payload: markdown + HTML for saveArticle
 * (community: markdowncontent = editor source, content = rendered HTML).
 */
export async function formatCsdnPublishAsync(input: {
  title: string;
  bodyMarkdown: string;
}): Promise<{ title: string; markdown: string; html: string }> {
  const { extractAndRenderDiagrams, injectDiagramFragments } = await import(
    "../../mermaid-to-img.js"
  );
  const title = input.title.slice(0, 100);
  const prepared = prepareCsdnMarkdown(input.bodyMarkdown, title);
  const { markdown: withPlaceholders, fragments } = await extractAndRenderDiagrams(prepared);

  let markdown = withPlaceholders;
  for (let i = 0; i < fragments.length; i++) {
    const frag = fragments[i]!;
    const ph = DIAGRAM_PH(i);
    if (frag.kind === "png") {
      markdown = markdown.split(ph).join(`![](${frag.dataUri})`);
    } else {
      markdown = markdown.split(ph).join("");
    }
  }

  const html = injectDiagramFragments(mdToHtml(withPlaceholders), fragments);
  return { title, markdown, html };
}
