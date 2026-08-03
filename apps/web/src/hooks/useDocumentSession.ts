import { useCallback, useEffect, useRef, useState } from "react";
import { workbenchEditor } from "@/editor/EditorAdapter";
import { DEMO_BODY } from "../../modules/demo";
import type { ContentItem } from "../../modules/types";

type Options = {
  item: ContentItem | undefined;
  activeContentId: string | null;
  dirty: boolean;
  savedClock: string;
  markDirty: () => void;
  markSaved: () => void;
  flushActiveFromEditor: (title: string, bodyMarkdown: string) => void;
  saveContent: (item: ContentItem) => Promise<void>;
};

/**
 * Single document session for the workbench.
 * React title/body is the session SSOT; Vditor is a view that syncs in/out.
 */
export function useDocumentSession(opts: Options) {
  const {
    item,
    activeContentId,
    dirty,
    savedClock,
    markDirty,
    markSaved,
    flushActiveFromEditor,
    saveContent,
  } = opts;

  const awaitingLibrary = Boolean(activeContentId && !item);
  const emptyWorkbench = !activeContentId && !item;

  const [title, setTitle] = useState("");
  const [body, setBody] = useState(() =>
    item?.bodyMarkdown ?? (emptyWorkbench ? DEMO_BODY : ""),
  );
  const [saving, setSaving] = useState(false);
  const [editorReady, setEditorReadyLocal] = useState(false);
  const [editorReadyTick, setEditorReadyTick] = useState(0);

  const suppressDirty = useRef(false);
  const contentEpoch = useRef(0);
  const persistTimer = useRef<number | undefined>(undefined);
  const persistGen = useRef(0);
  const titleComposingRef = useRef(false);
  const editorReadyRef = useRef(false);

  useEffect(() => {
    suppressDirty.current = true;
    contentEpoch.current += 1;
    const epoch = contentEpoch.current;
    if (item) {
      setTitle(item.title === "未命名内容" ? "" : item.title);
      setBody(item.bodyMarkdown);
      markSaved();
    } else if (activeContentId) {
      setTitle("");
      setBody("");
    } else {
      setTitle("");
      setBody(DEMO_BODY);
      markSaved();
    }
    const t = window.setTimeout(() => {
      if (epoch === contentEpoch.current) suppressDirty.current = false;
    }, 0);
    return () => window.clearTimeout(t);
  }, [item?.id, activeContentId, markSaved]);

  const persistNow = useCallback(async () => {
    const id = activeContentId;
    if (!id || awaitingLibrary) return false;
    const nextTitle = title.trim() || "未命名内容";
    const fromEditor = editorReadyRef.current ? workbenchEditor.getMarkdown() : "";
    const demoLike =
      fromEditor.trim() === DEMO_BODY.trim() ||
      (fromEditor.includes("开始写作") && fromEditor.length < 80);
    const nextBody =
      fromEditor && !(demoLike && body.trim() && body.trim() !== DEMO_BODY.trim())
        ? fromEditor
        : body;

    flushActiveFromEditor(nextTitle, nextBody);
    if (!item) return false;
    const updated = { ...item, title: nextTitle, bodyMarkdown: nextBody };
    setSaving(true);
    try {
      await saveContent(updated);
      markSaved();
      return true;
    } finally {
      setSaving(false);
    }
  }, [
    activeContentId,
    awaitingLibrary,
    body,
    flushActiveFromEditor,
    item,
    markSaved,
    saveContent,
    title,
  ]);

  const schedulePersist = useCallback(() => {
    window.clearTimeout(persistTimer.current);
    const gen = ++persistGen.current;
    persistTimer.current = window.setTimeout(() => {
      void persistNow().then(() => {
        if (gen !== persistGen.current) return;
      });
    }, 600);
  }, [persistNow]);

  const handleTitleChange = useCallback(
    (val: string, flags?: { fromComposition?: boolean }) => {
      setTitle(val);
      if (titleComposingRef.current && !flags?.fromComposition) return;
      if (!suppressDirty.current) {
        markDirty();
        schedulePersist();
      }
    },
    [markDirty, schedulePersist],
  );

  const handleBodyChange = useCallback(
    (md: string) => {
      setBody(md);
      if (!suppressDirty.current) {
        markDirty();
        schedulePersist();
      }
    },
    [markDirty, schedulePersist],
  );

  const onEditorReady = useCallback(() => {
    editorReadyRef.current = true;
    setEditorReadyLocal(true);
    setEditorReadyTick((n) => n + 1);
  }, []);

  const writeBody = useCallback(
    (next: string) => {
      setBody(next);
      markDirty();
      schedulePersist();
    },
    [markDirty, schedulePersist],
  );

  const saveLabel = !activeContentId
    ? ""
    : saving
      ? "保存中…"
      : dirty
        ? "编辑中…"
        : savedClock
          ? `已保存 ${savedClock}`
          : "";

  return {
    title,
    body,
    writeBody,
    awaitingLibrary,
    saving,
    saveLabel,
    editorReady,
    editorReadyTick,
    titleComposingRef,
    handleTitleChange,
    handleBodyChange,
    onEditorReady,
  };
}
