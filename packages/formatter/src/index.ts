import type { PlatformFormatter, PlatformId, RenderedPayload } from "@linggo/core";

function mdToSimpleHtml(md: string): string {
  const escaped = md
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const withCode = escaped.replace(/`([^`]+)`/g, "<code>$1</code>");
  const withBold = withCode.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  const paragraphs = withBold
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br/>")}</p>`)
    .join("\n");
  return paragraphs;
}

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

export class WechatOaFormatter implements PlatformFormatter {
  readonly platform: PlatformId = "wechat_oa";
  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    const title = input.title.slice(0, 64);
    return {
      title,
      body: mdToSimpleHtml(input.bodyMarkdown),
      contentType: "html",
      meta: { digest: title.slice(0, 54) },
    };
  }
}

function stripFrontmatter(md: string): string {
  return md.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
}

export class ZhihuFormatter implements PlatformFormatter {
  readonly platform: PlatformId = "zhihu";
  format(input: { title: string; bodyMarkdown: string }): RenderedPayload {
    // Zhuanlan draft API expects HTML; strip wikilinks + frontmatter first.
    let md = stripFrontmatter(input.bodyMarkdown);
    md = md.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, "$1");
    // Drop leading H1 when it duplicates the title field.
    md = md.replace(/^#\s+.+\r?\n+/, "");
    return {
      title: input.title.slice(0, 100),
      body: mdToSimpleHtml(md.trim()),
      contentType: "html",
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

export * from "./assets.js";
