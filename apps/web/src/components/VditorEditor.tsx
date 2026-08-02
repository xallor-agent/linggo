import { useEffect, useRef } from "react";
import {
  destroyEditor,
  getEditorSurface,
  getMarkdown,
  initEditor,
  setEditorSurface,
  setMarkdown,
  type EditorSurface,
} from "../../editor";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  surface: EditorSurface;
  className?: string;
  onChange?: (markdown: string) => void;
  onSurfaceChange?: (surface: EditorSurface) => void;
  onReady?: () => void;
};

export function VditorEditor({
  value,
  surface,
  className,
  onChange,
  onSurfaceChange,
  onReady,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;

    void initEditor({
      host,
      value: valueRef.current,
      surface,
      onChange: (md) => onChange?.(md),
      onSurfaceRequest: (next) => onSurfaceChange?.(next),
    }).then(() => {
      if (cancelled) return;
      mountedRef.current = true;
      onReady?.();
    });

    return () => {
      cancelled = true;
      destroyEditor();
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- init once per mount
  }, []);

  useEffect(() => {
    if (!mountedRef.current) return;
    const current = getMarkdown();
    if (current !== value) {
      void setMarkdown(value);
    }
  }, [value]);

  useEffect(() => {
    if (!mountedRef.current) return;
    const current = getEditorSurface();
    if (current !== surface) {
      void setEditorSurface(surface);
    }
  }, [surface]);

  return (
    <div
      ref={hostRef}
      className={cn("vditor-host h-full min-h-0 w-full overflow-hidden bg-surface", className)}
    >
      <div id="vditor" className="h-full" />
    </div>
  );
}

export { getMarkdown, getEditorSurface };
