import { useEffect, useRef } from "react";
import { workbenchEditor, type EditorSurface } from "@/editor/EditorAdapter";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  surface: EditorSurface;
  className?: string;
  /** When true, skip mounting until document session is ready. */
  deferInit?: boolean;
  onChange?: (markdown: string) => void;
  onReady?: () => void;
};

/** React view over `workbenchEditor`. Surface is owned by AppState. */
export function VditorEditor({
  value,
  surface,
  className,
  deferInit = false,
  onChange,
  onReady,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const valueRef = useRef(value);
  const surfaceRef = useRef(surface);
  const onChangeRef = useRef(onChange);
  const onReadyRef = useRef(onReady);
  valueRef.current = value;
  surfaceRef.current = surface;
  onChangeRef.current = onChange;
  onReadyRef.current = onReady;

  useEffect(() => {
    if (deferInit) return;
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;

    void workbenchEditor
      .mount({
        host,
        value: valueRef.current,
        surface: surfaceRef.current,
        onChange: (md) => onChangeRef.current?.(md),
      })
      .then(async () => {
        if (cancelled) return;
        const latest = valueRef.current;
        if (latest !== workbenchEditor.getMarkdown()) {
          await workbenchEditor.setMarkdown(latest);
        }
        if (cancelled) return;
        onReadyRef.current?.();
      });

    return () => {
      cancelled = true;
      workbenchEditor.destroy();
    };
  }, [deferInit]);

  useEffect(() => {
    if (deferInit) return;
    void workbenchEditor.setMarkdown(value);
  }, [value, deferInit]);

  useEffect(() => {
    if (deferInit) return;
    void (async () => {
      if (workbenchEditor.getSurface() !== surface) {
        await workbenchEditor.setSurface(surface);
      }
    })();
  }, [surface, deferInit]);

  return (
    <div
      ref={hostRef}
      className={cn("vditor-host h-full min-h-0 w-full overflow-hidden bg-surface", className)}
    >
      {deferInit ? (
        <div className="flex h-full items-center justify-center text-sm text-muted">
          正在加载文档…
        </div>
      ) : (
        <div id="vditor" className="h-full" />
      )}
    </div>
  );
}
