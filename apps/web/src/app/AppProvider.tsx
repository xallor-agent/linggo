import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { EditorSurface } from "@/editor/EditorAdapter";
import {
  apiBatchDeleteContents,
  apiBatchMoveContents,
  apiCreateContent,
  apiCreateProject,
  apiDeleteContent,
  apiDeleteProject,
  apiImportContents,
  apiPublishContent,
  apiRenameProject,
  apiUpdateContent,
  fetchLibrary,
  migrateLocalLibraryIfEmpty,
  saveContentRemote,
} from "../../modules/api";
import {
  importReadingDetail,
  importResultPresentation,
  importUploadingDetail,
  openImportProgress,
} from "../../modules/import-progress";
import {
  chunkImportFiles,
  MAX_IMPORT_FILES_PER_REQUEST,
  type ImportPayloadFile,
} from "../../modules/local-md";
import { createInitialState, type AppState } from "../../modules/state";
import {
  clearLegacyLibrary,
  loadLegacyLibrary,
  rememberNameHint,
  saveUiPrefs,
} from "../../modules/persist";
import type {
  AgentMessage,
  ContentItem,
  ContentStageFilter,
  LibraryStageAction,
  Project,
  ProjectScope,
  PublishPlatformId,
  PublishTab,
  RightMode,
  View,
} from "../../modules/types";
import { nowLocal } from "../../modules/util";
import { toast } from "./toast";

const SEND_PLATFORMS: Array<{ id: PublishPlatformId; name: string; hint: string }> = [
  { id: "wechat_oa", name: "微信公众号", hint: "官方" },
  { id: "zhihu", name: "知乎", hint: "BestEffort" },
  { id: "csdn", name: "CSDN", hint: "BestEffort" },
  { id: "juejin", name: "掘金", hint: "BestEffort" },
  { id: "jianshu", name: "简书", hint: "BestEffort·草稿" },
  { id: "cnblogs", name: "博客园", hint: "BestEffort·草稿" },
  { id: "xiaohongshu", name: "小红书", hint: "仅登录检测" },
  { id: "toutiao", name: "头条号", hint: "BestEffort·草稿/直发" },
];

export { SEND_PLATFORMS };

type UpdatePatch = Partial<
  Pick<
    AppState,
    | "view"
    | "right"
    | "editorSurface"
    | "previewPlatform"
    | "scrollSync"
    | "editorReady"
    | "dirty"
    | "activeContentId"
    | "search"
    | "projectScope"
    | "stageFilter"
    | "publishTab"
    | "apiOnline"
    | "selectionAnchorId"
  >
> & {
  projects?: Project[];
  contents?: ContentItem[];
  selectedIds?: Set<string>;
  sendSelected?: Set<PublishPlatformId>;
  agentMessages?: AgentMessage[];
  publishTasks?: AppState["publishTasks"];
};

export type AppContextValue = {
  state: AppState;
  savedClock: string;
  setView: (view: View) => void;
  setRight: (right: RightMode) => void;
  setEditorSurface: (surface: EditorSurface) => void;
  setPreviewPlatform: (platform: string) => void;
  setScrollSync: (on: boolean) => void;
  setEditorReady: (ready: boolean) => void;
  setSearch: (search: string) => void;
  setProjectScope: (scope: ProjectScope) => void;
  setStageFilter: (filter: ContentStageFilter) => void;
  setPublishTab: (tab: PublishTab) => void;
  toggleSendPlatform: (id: PublishPlatformId) => void;
  toggleSelect: (id: string, opts?: { shiftKey?: boolean; visibleIds?: string[] }) => void;
  toggleSelectAll: (visibleIds: string[]) => void;
  clearSelection: () => void;
  reloadLibrary: (opts?: { keepScope?: boolean }) => Promise<void>;
  openContent: (id: string) => void;
  createProject: (name: string) => Promise<boolean>;
  renameProject: (projectId: string, name: string) => Promise<boolean>;
  deleteProject: (projectId: string) => Promise<boolean>;
  importMarkdownFiles: (projectId: string, files: ImportPayloadFile[]) => Promise<boolean>;
  createContent: (
    projectId: string,
    opts?: { openWorkbench?: boolean; title?: string },
  ) => Promise<ContentItem | undefined>;
  updateContentLocal: (id: string, patch: Partial<ContentItem>) => void;
  saveContent: (item: ContentItem) => Promise<void>;
  deleteContent: (id: string) => Promise<boolean>;
  batchDelete: (ids: string[]) => Promise<boolean>;
  batchMove: (ids: string[], projectId: string) => Promise<boolean>;
  setContentStage: (id: string, stage: LibraryStageAction) => Promise<boolean>;
  renameContent: (id: string, title: string) => Promise<boolean>;
  markDirty: () => void;
  markSaved: () => void;
  flushActiveFromEditor: (title: string, bodyMarkdown: string) => void;
  sendToPlatforms: (contentIds: string[], platformIds: PublishPlatformId[]) => void;
  pushAgentMessage: (msg: AgentMessage) => void;
  withApi: <T>(fn: () => Promise<T>, okMsg?: string) => Promise<T | undefined>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}

function cloneSets(state: AppState): AppState {
  return {
    ...state,
    selectedIds: new Set(state.selectedIds),
    sendSelected: new Set(state.sendSelected),
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setStateRaw] = useState<AppState>(() => createInitialState());
  const [savedClock, setSavedClock] = useState("");
  const stateRef = useRef(state);
  stateRef.current = state;

  const setState = useCallback((updater: (prev: AppState) => AppState) => {
    setStateRaw((prev) => {
      const next = updater(cloneSets(prev));
      stateRef.current = next;
      return next;
    });
  }, []);

  const patch = useCallback((partial: UpdatePatch) => {
    setState((prev) => ({ ...prev, ...partial }));
  }, [setState]);

  const persistUi = useCallback(() => {
    const s = stateRef.current;
    saveUiPrefs({
      projectScope: s.projectScope,
      publishTasks: s.publishTasks,
      view: s.view,
      activeContentId: s.activeContentId,
      right: s.right,
      editorSurface: s.editorSurface,
      previewPlatform: s.previewPlatform,
      scrollSync: s.scrollSync,
    });
  }, []);

  const markDirty = useCallback(() => {
    patch({ dirty: true });
  }, [patch]);

  const markSaved = useCallback(() => {
    setSavedClock(
      new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    );
    patch({ dirty: false });
  }, [patch]);

  const withApi = useCallback(async <T,>(fn: () => Promise<T>, okMsg?: string): Promise<T | undefined> => {
    try {
      const result = await fn();
      if (okMsg) toast(okMsg);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "请求失败";
      toast(msg.includes("fetch") || msg.includes("Failed") ? "API 离线，请先启动 pnpm dev:api" : msg);
      patch({ apiOnline: false });
      return undefined;
    }
  }, [patch]);

  const reloadLibrary = useCallback(
    async (opts?: { keepScope?: boolean }) => {
      const snap = await fetchLibrary();
      setState((prev) => {
        const scopeOk =
          prev.projectScope === "all" || snap.projects.some((p) => p.id === prev.projectScope);
        let projectScope = prev.projectScope;
        if (!opts?.keepScope || !scopeOk) {
          if (!scopeOk) projectScope = "all";
        }
        let activeContentId = prev.activeContentId;
        let dirty = prev.dirty;
        let view = prev.view;
        let right = prev.right;
        if (activeContentId && !snap.contents.some((c) => c.id === activeContentId)) {
          activeContentId = null;
          dirty = false;
          if (view === "workspace") {
            view = "content";
            right = "off";
          }
        }
        return {
          ...prev,
          projects: snap.projects,
          contents: snap.contents,
          apiOnline: true,
          projectScope,
          activeContentId,
          dirty,
          view,
          right,
        };
      });
      persistUi();
    },
    [persistUi, setState],
  );

  const setView = useCallback(
    (view: View) => {
      patch({ view });
      // persist after state commit
      queueMicrotask(() => persistUi());
    },
    [patch, persistUi],
  );

  const setRight = useCallback(
    (right: RightMode) => {
      patch({ right });
      queueMicrotask(() => persistUi());
    },
    [patch, persistUi],
  );

  const setEditorSurface = useCallback(
    (editorSurface: EditorSurface) => {
      patch({ editorSurface });
      queueMicrotask(() => persistUi());
    },
    [patch, persistUi],
  );

  const setPreviewPlatform = useCallback(
    (previewPlatform: string) => {
      patch({ previewPlatform });
      queueMicrotask(() => persistUi());
    },
    [patch, persistUi],
  );

  const setScrollSync = useCallback(
    (scrollSync: boolean) => {
      patch({ scrollSync });
      queueMicrotask(() => persistUi());
    },
    [patch, persistUi],
  );

  const setEditorReady = useCallback((editorReady: boolean) => {
    patch({ editorReady });
  }, [patch]);

  const setSearch = useCallback((search: string) => {
    patch({ search: search.trim() });
  }, [patch]);

  const setProjectScope = useCallback((projectScope: ProjectScope) => {
    setState((prev) => ({
      ...prev,
      projectScope,
      stageFilter: "all",
      selectedIds: new Set(),
      selectionAnchorId: null,
    }));
    persistUi();
  }, [persistUi, setState]);

  const setStageFilter = useCallback((stageFilter: ContentStageFilter) => {
    patch({ stageFilter });
  }, [patch]);

  const setPublishTab = useCallback((publishTab: PublishTab) => {
    patch({ publishTab });
    persistUi();
  }, [patch, persistUi]);

  const toggleSendPlatform = useCallback((id: PublishPlatformId) => {
    setState((prev) => {
      const sendSelected = new Set(prev.sendSelected);
      if (sendSelected.has(id)) sendSelected.delete(id);
      else sendSelected.add(id);
      return { ...prev, sendSelected };
    });
  }, [setState]);

  const toggleSelect = useCallback(
    (id: string, opts?: { shiftKey?: boolean; visibleIds?: string[] }) => {
      setState((prev) => {
        const selectedIds = new Set(prev.selectedIds);
        const visibleIds = opts?.visibleIds ?? [];
        if (opts?.shiftKey && prev.selectionAnchorId && visibleIds.length) {
          const a = visibleIds.indexOf(prev.selectionAnchorId);
          const b = visibleIds.indexOf(id);
          if (a >= 0 && b >= 0) {
            const [lo, hi] = a < b ? [a, b] : [b, a];
            for (let i = lo; i <= hi; i++) selectedIds.add(visibleIds[i]!);
          } else {
            selectedIds.add(id);
            return { ...prev, selectedIds, selectionAnchorId: id };
          }
        } else if (selectedIds.has(id)) {
          selectedIds.delete(id);
        } else {
          selectedIds.add(id);
        }
        return { ...prev, selectedIds, selectionAnchorId: id };
      });
    },
    [setState],
  );

  const toggleSelectAll = useCallback((visibleIds: string[]) => {
    setState((prev) => {
      const allOn = visibleIds.length > 0 && visibleIds.every((id) => prev.selectedIds.has(id));
      const selectedIds = new Set(prev.selectedIds);
      if (allOn) {
        for (const id of visibleIds) selectedIds.delete(id);
      } else {
        for (const id of visibleIds) selectedIds.add(id);
      }
      return {
        ...prev,
        selectedIds,
        selectionAnchorId: visibleIds[0] ?? null,
      };
    });
  }, [setState]);

  const clearSelection = useCallback(() => {
    setState((prev) => ({
      ...prev,
      selectedIds: new Set(),
      selectionAnchorId: null,
    }));
  }, [setState]);

  const openContent = useCallback(
    (id: string) => {
      const item = stateRef.current.contents.find((c) => c.id === id);
      if (!item) {
        toast("内容不存在");
        return;
      }
      setState((prev) => ({
        ...prev,
        activeContentId: id,
        view: "workspace",
        // Keep platform/agent panel if already open; only default to off when closed
        right: prev.right === "off" ? "off" : prev.right,
        dirty: false,
        editorSurface: prev.editorSurface || "preview",
      }));
      markSaved();
      queueMicrotask(() => persistUi());
    },
    [markSaved, persistUi, setState],
  );

  const createProject = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) {
        toast("请输入项目名称");
        return false;
      }
      rememberNameHint(trimmed);
      const result = await withApi(async () => {
        const project = await apiCreateProject(trimmed);
        await reloadLibrary({ keepScope: true });
        setState((prev) => ({
          ...prev,
          projectScope: project.id,
          stageFilter: "all",
        }));
        persistUi();
        return project;
      }, `已创建项目「${trimmed}」`);
      return Boolean(result);
    },
    [persistUi, reloadLibrary, setState, withApi],
  );

  const renameProject = useCallback(
    async (projectId: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return false;
      rememberNameHint(trimmed);
      const ok = await withApi(async () => {
        await apiRenameProject(projectId, trimmed);
        await reloadLibrary({ keepScope: true });
      }, "项目已重命名");
      return Boolean(ok !== undefined);
    },
    [reloadLibrary, withApi],
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      const ok = await withApi(async () => {
        await apiDeleteProject(projectId);
        setState((prev) => ({
          ...prev,
          projectScope: prev.projectScope === projectId ? "all" : prev.projectScope,
          stageFilter: prev.projectScope === projectId ? "all" : prev.stageFilter,
          selectedIds: prev.projectScope === projectId ? new Set() : prev.selectedIds,
        }));
        await reloadLibrary({ keepScope: true });
        persistUi();
      }, "项目已删除");
      return ok !== undefined;
    },
    [persistUi, reloadLibrary, setState, withApi],
  );

  const importMarkdownFiles = useCallback(
    async (projectId: string, files: ImportPayloadFile[]) => {
      if (!files.length) {
        toast("没有可导入的 Markdown 文件");
        return false;
      }
      const progress = openImportProgress("正在导入");
      progress.set({
        phase: "reading",
        title: "正在导入",
        detail: importReadingDetail(files.length),
        ratio: null,
      });
      try {
        const batches = chunkImportFiles(files, MAX_IMPORT_FILES_PER_REQUEST);
        let totalCreated = 0;
        let totalSkipped = 0;
        const allErrors: Array<{ path?: string; error: string }> = [];

        for (let i = 0; i < batches.length; i++) {
          progress.set({
            phase: "uploading",
            title: "正在导入",
            detail: importUploadingDetail(i, batches.length, files.length),
            ratio: batches.length ? i / batches.length : null,
          });
          const result = await apiImportContents({ projectId, files: batches[i]! });
          totalCreated += result.created;
          totalSkipped += result.skipped;
          allErrors.push(...result.errors);
        }

        await reloadLibrary({ keepScope: true });
        setState((prev) => ({
          ...prev,
          projectScope: projectId,
          stageFilter: "all",
          selectedIds: new Set(),
        }));
        persistUi();

        progress.finish(
          importResultPresentation(
            totalCreated,
            totalSkipped,
            allErrors.length,
            allErrors[0]?.error,
          ),
        );
        return totalCreated > 0 || (totalSkipped > 0 && allErrors.length === 0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "导入失败";
        progress.fail(
          msg.includes("fetch") || msg.includes("Failed")
            ? "API 离线，请先启动 pnpm dev:api"
            : msg,
        );
        patch({ apiOnline: false });
        return false;
      }
    },
    [patch, persistUi, reloadLibrary, setState],
  );

  const createContent = useCallback(
    async (projectId: string, opts?: { openWorkbench?: boolean; title?: string }) => {
      const item = await withApi(async () => {
        const created = await apiCreateContent({ projectId, title: opts?.title });
        setState((prev) => ({ ...prev, projectScope: projectId }));
        await reloadLibrary({ keepScope: true });
        persistUi();
        return created;
      });
      if (item) {
        toast(`已新建「${item.title}」`);
        if (opts?.openWorkbench) openContent(item.id);
      }
      return item;
    },
    [openContent, persistUi, reloadLibrary, setState, withApi],
  );

  const updateContentLocal = useCallback(
    (id: string, patchItem: Partial<ContentItem>) => {
      setState((prev) => ({
        ...prev,
        contents: prev.contents.map((c) => (c.id === id ? { ...c, ...patchItem } : c)),
      }));
    },
    [setState],
  );

  const saveContent = useCallback(
    async (item: ContentItem) => {
      await withApi(async () => {
        await saveContentRemote(item);
        await reloadLibrary({ keepScope: true });
        markSaved();
      });
    },
    [markSaved, reloadLibrary, withApi],
  );

  const deleteContent = useCallback(
    async (id: string) => {
      const ok = await withApi(async () => {
        await apiDeleteContent(id);
        setState((prev) => {
          const selectedIds = new Set(prev.selectedIds);
          selectedIds.delete(id);
          return {
            ...prev,
            selectedIds,
            activeContentId: prev.activeContentId === id ? null : prev.activeContentId,
          };
        });
        await reloadLibrary({ keepScope: true });
      }, "已删除");
      return ok !== undefined;
    },
    [reloadLibrary, setState, withApi],
  );

  const batchDelete = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return false;
      const result = await withApi(async () => apiBatchDeleteContents(ids));
      if (!result) return false;
      clearSelection();
      await reloadLibrary({ keepScope: true });
      if (result.failed.length) {
        toast(`已删除 ${result.ok.length}，失败 ${result.failed.length}`);
      } else {
        toast(`已删除 ${result.ok.length} 篇`);
      }
      return true;
    },
    [clearSelection, reloadLibrary, withApi],
  );

  const batchMove = useCallback(
    async (ids: string[], projectId: string) => {
      if (!ids.length) return false;
      const result = await withApi(async () => apiBatchMoveContents(ids, projectId));
      if (!result) return false;
      setState((prev) => {
        const selectedIds = new Set(prev.selectedIds);
        for (const id of result.ok) selectedIds.delete(id);
        return { ...prev, selectedIds };
      });
      await reloadLibrary({ keepScope: true });
      if (result.failed.length) {
        toast(`已移动 ${result.ok.length}，失败 ${result.failed.length}`);
      } else {
        const proj = stateRef.current.projects.find((p) => p.id === projectId);
        toast(`已移动到「${proj?.name ?? "项目"}」`);
      }
      return true;
    },
    [reloadLibrary, setState, withApi],
  );

  const setContentStage = useCallback(
    async (id: string, stage: LibraryStageAction) => {
      const ok = await withApi(async () => {
        await apiUpdateContent(id, { stage });
        await reloadLibrary({ keepScope: true });
      }, "阶段已更新");
      return ok !== undefined;
    },
    [reloadLibrary, withApi],
  );

  const renameContent = useCallback(
    async (id: string, title: string) => {
      const next = title.trim() || "未命名内容";
      const ok = await withApi(async () => {
        const item = stateRef.current.contents.find((c) => c.id === id);
        let bodyMarkdown = item?.bodyMarkdown;
        if (bodyMarkdown?.startsWith("# ")) {
          bodyMarkdown = bodyMarkdown.replace(/^# .+/m, `# ${next}`);
        }
        await apiUpdateContent(id, { title: next, bodyMarkdown });
        await reloadLibrary({ keepScope: true });
      });
      return ok !== undefined;
    },
    [reloadLibrary, withApi],
  );

  const flushActiveFromEditor = useCallback(
    (title: string, bodyMarkdown: string) => {
      const id = stateRef.current.activeContentId;
      if (!id) return;
      updateContentLocal(id, {
        title: title.trim() || "未命名内容",
        bodyMarkdown,
        updatedAt: nowLocal(),
      });
    },
    [updateContentLocal],
  );

  const sendToPlatforms = useCallback(
    (contentIds: string[], platformIds: PublishPlatformId[]) => {
      void (async () => {
        if (!platformIds.length) {
          toast("请至少选择一个平台");
          return;
        }
        const supported = platformIds.filter(
          (p): p is
            | "zhihu"
            | "csdn"
            | "juejin"
            | "jianshu"
            | "cnblogs"
            | "toutiao"
            | "wechat_oa"
            | "stub" =>
            p === "zhihu" ||
            p === "csdn" ||
            p === "juejin" ||
            p === "jianshu" ||
            p === "cnblogs" ||
            p === "toutiao" ||
            p === "wechat_oa" ||
            p === "stub",
        );
        const skipped = platformIds.filter(
          (p) =>
            !supported.includes(
              p as
                | "zhihu"
                | "csdn"
                | "juejin"
                | "jianshu"
                | "cnblogs"
                | "toutiao"
                | "wechat_oa"
                | "stub",
            ),
        );
        if (!supported.length) {
          toast("所选平台尚未接入投递（小红书目前仅扩展侧登录检测）");
          return;
        }
        if (skipped.length) {
          toast(`已跳过未接入平台：${skipped.join(", ")}`);
        }

        const items = contentIds
          .map((id) => stateRef.current.contents.find((c) => c.id === id))
          .filter((c): c is ContentItem => Boolean(c));
        if (!items.length) {
          toast("所选内容不存在");
          return;
        }

        let okCount = 0;
        let jobCount = 0;
        let enqueuedCount = 0;
        for (const item of items) {
          const result = await withApi(
            () =>
              apiPublishContent(item.id, {
                platforms: supported,
                title: item.title,
                bodyMarkdown: item.bodyMarkdown,
              }),
          );
          if (!result) continue;
          okCount += 1;
          jobCount += result.jobIds.length;
          enqueuedCount += result.enqueued ?? result.jobIds.length;
        }

        if (!okCount) return;

        await reloadLibrary({ keepScope: true });
        setState((prev) => ({
          ...prev,
          publishTab: "tasks",
          view: "publish",
        }));
        persistUi();

        const needsExtension = supported.some(
          (p) =>
            p === "zhihu" ||
            p === "csdn" ||
            p === "juejin" ||
            p === "jianshu" ||
            p === "cnblogs" ||
            p === "toutiao",
        );
        if (needsExtension) {
          if (enqueuedCount === 0) {
            toast(
              "请求已受理，但没有新的待认领任务（可能服务端未热更新）。请重启 pnpm dev 后，在发布中心点「重新推送」。",
            );
          } else {
            toast(
              `已入队 ${enqueuedCount} 个任务。请确认扩展在线；pending 后扩展会认领（不是点发送就立刻上线）。`,
            );
          }
        } else {
          toast(`已入队 ${okCount} 篇（${jobCount} 个任务）`);
        }
      })();
    },
    [persistUi, reloadLibrary, setState, withApi],
  );

  const pushAgentMessage = useCallback((msg: AgentMessage) => {
    setState((prev) => ({
      ...prev,
      agentMessages: [...prev.agentMessages, msg],
    }));
  }, [setState]);

  useEffect(() => {
    void (async () => {
      const legacy = loadLegacyLibrary();
      if (legacy?.projects.length) {
        const migrated = await migrateLocalLibraryIfEmpty({
          projects: legacy.projects,
          contents: legacy.contents as ContentItem[],
        });
        if (migrated) {
          clearLegacyLibrary();
          toast("已将本地演示数据迁移到 API");
        }
      }
      try {
        await reloadLibrary({ keepScope: true });
        for (const p of stateRef.current.projects) rememberNameHint(p.name);
      } catch {
        patch({ apiOnline: false });
        toast("API 离线：请运行 pnpm dev（或 pnpm dev:api）");
      }
    })();
  }, [patch, reloadLibrary]);

  useEffect(() => {
    const onBeforeUnload = () => persistUi();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [persistUi]);

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      savedClock,
      setView,
      setRight,
      setEditorSurface,
      setPreviewPlatform,
      setScrollSync,
      setEditorReady,
      setSearch,
      setProjectScope,
      setStageFilter,
      setPublishTab,
      toggleSendPlatform,
      toggleSelect,
      toggleSelectAll,
      clearSelection,
      reloadLibrary,
      openContent,
      createProject,
      renameProject,
      deleteProject,
      importMarkdownFiles,
      createContent,
      updateContentLocal,
      saveContent,
      deleteContent,
      batchDelete,
      batchMove,
      setContentStage,
      renameContent,
      markDirty,
      markSaved,
      flushActiveFromEditor,
      sendToPlatforms,
      pushAgentMessage,
      withApi,
    }),
    [
      state,
      savedClock,
      setView,
      setRight,
      setEditorSurface,
      setPreviewPlatform,
      setScrollSync,
      setEditorReady,
      setSearch,
      setProjectScope,
      setStageFilter,
      setPublishTab,
      toggleSendPlatform,
      toggleSelect,
      toggleSelectAll,
      clearSelection,
      reloadLibrary,
      openContent,
      createProject,
      renameProject,
      deleteProject,
      importMarkdownFiles,
      createContent,
      updateContentLocal,
      saveContent,
      deleteContent,
      batchDelete,
      batchMove,
      setContentStage,
      renameContent,
      markDirty,
      markSaved,
      flushActiveFromEditor,
      sendToPlatforms,
      pushAgentMessage,
      withApi,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
