import { renderPlatformBody } from "@linggo/formatter";
import { useEffect, useState } from "react";

/**
 * Browser preview pipeline (async). Independent from publish/claim PNG path.
 */
export function usePlatformPreview(input: {
  platform: string;
  title: string;
  bodyMarkdown: string;
  enabled?: boolean;
}) {
  const { platform, title, bodyMarkdown, enabled = true } = input;
  const [html, setHtml] = useState("");
  const [adapter, setAdapter] = useState(platform);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const md = bodyMarkdown || "_开始在编辑区输入 Markdown…_";
    setBusy(true);
    const delay = platform === "zhihu" ? 280 : 0;
    const timer = window.setTimeout(() => {
      void renderPlatformBody(platform, {
        title: title.trim() || "无标题文档",
        bodyMarkdown: md,
      })
        .then((r) => {
          if (cancelled) return;
          setHtml(r.html);
          setAdapter(r.adapter);
        })
        .catch((err) => {
          if (cancelled) return;
          setHtml(
            `<p class="text-muted">预览失败：${err instanceof Error ? err.message : String(err)}</p>`,
          );
          setAdapter(platform);
        })
        .finally(() => {
          if (!cancelled) setBusy(false);
        });
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bodyMarkdown, enabled, platform, title]);

  return { html, adapter, busy };
}
