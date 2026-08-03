/**
 * Zhihu platform barrel — keeps platform adapters under platforms/*.
 * Implementation files remain as zhihu-*.ts at package src root for now.
 */
export { toZhihuHtml, sanitizeZhihuPublishHtml } from "../../zhihu-html.js";
export { replaceMathWithZhihuHtml } from "../../zhihu-math.js";
export { replaceFootnotesWithZhihuHtml } from "../../zhihu-footnotes.js";

import type { PlatformFormatter, RenderedPayload } from "@linggo/core";
import { mdToHtml, prepareMarkdown } from "../../shared/md.js";
import { toZhihuHtml } from "../../zhihu-html.js";
import { replaceMathWithZhihuHtml } from "../../zhihu-math.js";
import { replaceFootnotesWithZhihuHtml } from "../../zhihu-footnotes.js";

function prepareZhihuMarkdown(bodyMarkdown: string): string {
  return prepareMarkdown(bodyMarkdown, { dropLeadingH1: true });
}

function formatZhihuSyncMarkdown(md: string): string {
  let body = replaceMathWithZhihuHtml(md);
  body = replaceFootnotesWithZhihuHtml(body);
  return toZhihuHtml(mdToHtml(body));
}

export class ZhihuFormatter implements PlatformFormatter {
  readonly platform = "zhihu" as const;

  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    const md = prepareZhihuMarkdown(input.bodyMarkdown);
    return {
      title: input.title.slice(0, 100),
      body: formatZhihuSyncMarkdown(md),
      contentType: "html",
    };
  }
}

export async function formatZhihuAsync(input: {
  title: string;
  bodyMarkdown: string;
}): Promise<RenderedPayload> {
  const { extractAndRenderDiagrams, injectDiagramFragments, isNodeRuntime } = await import(
    "../../mermaid-to-img.js"
  );
  const { sanitizeZhihuPublishHtml } = await import("../../zhihu-html.js");
  let md = prepareZhihuMarkdown(input.bodyMarkdown);
  const { markdown: withPlaceholders, fragments } = await extractAndRenderDiagrams(md);
  let html = injectDiagramFragments(formatZhihuSyncMarkdown(withPlaceholders), fragments);
  // Diagram inject happens after toZhihuHtml; Node publish must re-sanitize (strip style etc.).
  if (isNodeRuntime()) {
    html = sanitizeZhihuPublishHtml(html);
  }
  return {
    title: input.title.slice(0, 100),
    body: html,
    contentType: "html",
  };
}
