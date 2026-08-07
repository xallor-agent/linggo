/**
 * 博客园 formatter — Markdown for i.cnblogs.com/api/posts (isMarkdown: true).
 */
import type { PlatformFormatter, PlatformId, RenderedPayload } from "@linggo/core";
import { prepareMarkdown } from "../../shared/md.js";

export function prepareCnblogsMarkdown(bodyMarkdown: string): string {
  return prepareMarkdown(bodyMarkdown, { dropLeadingH1: true })
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .trim();
}

export class CnblogsFormatter implements PlatformFormatter {
  readonly platform: PlatformId = "cnblogs";

  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    return {
      title: input.title.slice(0, 200),
      body: prepareCnblogsMarkdown(input.bodyMarkdown),
      contentType: "markdown",
      meta: { source: "cnblogs-markdown" },
    };
  }
}

export async function formatCnblogsPublishAsync(input: {
  title: string;
  bodyMarkdown: string;
}): Promise<{ title: string; markdown: string }> {
  const { extractAndRenderDiagrams } = await import("../../mermaid-to-img.js");
  const title = input.title.slice(0, 200);
  const prepared = prepareCnblogsMarkdown(input.bodyMarkdown);
  const { markdown: withPh, fragments } = await extractAndRenderDiagrams(prepared);
  let markdown = withPh;
  for (let i = 0; i < fragments.length; i++) {
    const frag = fragments[i]!;
    const ph = `%%LINGGO_DIAGRAM_${i}%%`;
    if (frag.kind === "png") {
      markdown = markdown.split(ph).join(`![](${frag.dataUri})`);
    } else {
      markdown = markdown.split(ph).join("");
    }
  }
  return { title, markdown };
}
