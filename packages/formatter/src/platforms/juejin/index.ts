/**
 * Juejin formatter — Markdown for mark_content (Wechatsync outputFormat=markdown).
 */
import type { PlatformFormatter, PlatformId, RenderedPayload } from "@linggo/core";
import { prepareMarkdown } from "../../shared/md.js";

export function prepareJuejinMarkdown(bodyMarkdown: string): string {
  return prepareMarkdown(bodyMarkdown, { dropLeadingH1: true })
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .trim();
}

export class JuejinFormatter implements PlatformFormatter {
  readonly platform: PlatformId = "juejin";

  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    return {
      title: input.title.slice(0, 80),
      body: prepareJuejinMarkdown(input.bodyMarkdown),
      contentType: "markdown",
      meta: { source: "juejin-markdown" },
    };
  }
}

export async function formatJuejinPublishAsync(input: {
  title: string;
  bodyMarkdown: string;
}): Promise<{ title: string; markdown: string }> {
  const { extractAndRenderDiagrams } = await import("../../mermaid-to-img.js");
  const title = input.title.slice(0, 80);
  const prepared = prepareJuejinMarkdown(input.bodyMarkdown);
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
