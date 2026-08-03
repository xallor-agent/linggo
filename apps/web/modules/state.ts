import { seedConnectors, seedPlatforms, seedPublishTasks } from "./demo";
import { loadUiPrefs } from "./persist";
import { resolveScrollSyncPref } from "../src/lib/scroll-sync-pref";
import type {
  AgentMessage,
  ContentItem,
  ContentStageFilter,
  NoteConnector,
  Project,
  ProjectScope,
  PublishPlatform,
  PublishPlatformId,
  PublishTab,
  PublishTask,
  RightMode,
  View,
} from "./types";
import type { EditorSurface } from "../src/editor";

export type AppState = {
  view: View;
  right: RightMode;
  editorSurface: EditorSurface;
  editorReady: boolean;
  dirty: boolean;
  activeContentId: string | null;
  /** Platform preview target (zhihu / wechat_oa / …). */
  previewPlatform: string;
  /** Sync scroll between editor and platform preview. */
  scrollSync: boolean;
  search: string;
  projectScope: ProjectScope;
  stageFilter: ContentStageFilter;
  publishTab: PublishTab;
  sendSelected: Set<PublishPlatformId>;
  projects: Project[];
  contents: ContentItem[];
  connectors: NoteConnector[];
  platforms: PublishPlatform[];
  publishTasks: PublishTask[];
  agentMessages: AgentMessage[];
  /** True when last library sync from API succeeded. */
  apiOnline: boolean;
  /** Ephemeral multi-select (not persisted). */
  selectedIds: Set<string>;
  selectionAnchorId: string | null;
};

export function createInitialState(): AppState {
  const prefs = loadUiPrefs();
  const restoredId = prefs?.activeContentId ?? null;
  const restoredView = prefs?.view;
  // Prefer workspace only when we still have a document id to reopen
  const view: View =
    restoredView === "workspace" && restoredId
      ? "workspace"
      : restoredView && restoredView !== "workspace"
        ? restoredView
        : "content";

  return {
    view,
    right: prefs?.right ?? "off",
    editorSurface: prefs?.editorSurface ?? "preview",
    editorReady: false,
    dirty: false,
    activeContentId: restoredId,
    previewPlatform: prefs?.previewPlatform ?? "zhihu",
    scrollSync: resolveScrollSyncPref(prefs?.scrollSync),
    search: "",
    projectScope: prefs?.projectScope ?? "all",
    stageFilter: "all",
    publishTab: "tasks",
    sendSelected: new Set(["zhihu"]),
    projects: [],
    contents: [],
    connectors: seedConnectors(),
    platforms: seedPlatforms(),
    publishTasks: prefs?.publishTasks ?? seedPublishTasks(),
    agentMessages: [
      {
        role: "agent",
        text: "我是 OpenClaw Agent。内容库已对接 Linggo API；本机/云端 OpenClaw 应调用同一 HTTP/CLI，而不是改 UI 本地状态。",
      },
    ],
    apiOnline: false,
    selectedIds: new Set(),
    selectionAnchorId: null,
  };
}

export function activeContent(state: AppState): ContentItem | undefined {
  return state.contents.find((c) => c.id === state.activeContentId);
}
