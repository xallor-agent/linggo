import { ChevronDown, ChevronRight, ListTree } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import {
  OUTLINE_INDENT_REM,
  canCollapseOutline,
  extractOutline,
  isOutlineItemHidden,
  outlineDisplayDepth,
  outlineLabelHtml,
  outlinePlainText,
  scrollToOutlineItem,
  type OutlineItem,
} from "@/lib/outline";
import { workbenchEditor } from "@/editor/EditorAdapter";

export function OutlinePanel({ bodyMarkdown }: { bodyMarkdown: string }) {
  const items = useMemo(() => extractOutline(bodyMarkdown), [bodyMarkdown]);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const totalLines = useMemo(
    () => bodyMarkdown.split(/\r?\n/).length,
    [bodyMarkdown],
  );

  function jump(item: OutlineItem) {
    setActiveLine(item.line);
    const root = workbenchEditor.getScrollRoot();
    if (!root) return;
    scrollToOutlineItem(root, item, totalLines);
  }

  function toggleCollapse(line: number) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 px-3 py-2">
        <div className="flex items-center gap-1.5 text-sm font-medium text-ink">
          <ListTree className="h-3.5 w-3.5 text-muted" />
          大纲
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
        {!items.length ? (
          <p className="px-2 py-6 text-center text-xs text-muted">
            正文暂无章节标题
          </p>
        ) : (
          <nav aria-label="文档大纲" className="flex flex-col gap-0.5">
            {items.map((item, index) => {
              if (isOutlineItemHidden(items, index, collapsed)) return null;
              const foldable = canCollapseOutline(items, index);
              const isCollapsed = collapsed.has(item.line);
              const depth = outlineDisplayDepth(items, index);
              return (
                <div
                  key={`${item.line}:${item.text}`}
                  className={cn(
                    "group flex w-full items-center rounded-md transition-colors",
                    "hover:bg-primary-soft",
                    activeLine === item.line && "bg-primary-soft",
                  )}
                  style={{
                    paddingLeft: `${0.15 + depth * OUTLINE_INDENT_REM}rem`,
                  }}
                >
                  {foldable ? (
                    <button
                      type="button"
                      className="flex h-7 w-5 shrink-0 items-center justify-center text-muted hover:text-ink"
                      aria-expanded={!isCollapsed}
                      aria-label={isCollapsed ? "展开子章节" : "折叠子章节"}
                      onClick={() => toggleCollapse(item.line)}
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ) : (
                    <span className="w-5 shrink-0" aria-hidden />
                  )}
                  <button
                    type="button"
                    title={outlinePlainText(item.text)}
                    onClick={() => jump(item)}
                    className={cn(
                      "outline-label min-w-0 flex-1 truncate py-1.5 pr-2 text-left text-[13px] leading-snug",
                      activeLine === item.line
                        ? "font-medium text-ink"
                        : "text-ink/80 group-hover:text-ink",
                    )}
                    dangerouslySetInnerHTML={{ __html: outlineLabelHtml(item.text) }}
                  />
                </div>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}
