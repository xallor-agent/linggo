import { useEffect, type RefObject } from "react";
import { workbenchEditor } from "@/editor/EditorAdapter";
import { bindHeadingScrollSync } from "@/lib/scroll-sync";

/**
 * Dual-pane scroll coordinator.
 * Uses EditorAdapter.getScrollRoot() only.
 */
export function useScrollSync(opts: {
  enabled: boolean;
  previewRef: RefObject<HTMLElement | null>;
  revision: string | number;
}) {
  const { enabled, previewRef, revision } = opts;

  useEffect(() => {
    if (!enabled) return;
    const preview = previewRef.current;
    if (!preview) return;

    let dispose: (() => void) | undefined;
    let cancelled = false;
    let tries = 0;
    let timer = 0;

    const tryBind = () => {
      if (cancelled) return;
      const editor = workbenchEditor.getScrollRoot();
      if (!editor || editor.scrollHeight <= editor.clientHeight + 2) {
        if (tries++ < 60) timer = window.setTimeout(tryBind, 120);
        return;
      }
      dispose?.();
      dispose = bindHeadingScrollSync(editor, preview);
    };

    tryBind();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      dispose?.();
    };
  }, [enabled, previewRef, revision]);
}
