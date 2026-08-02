import { DEMO_BODY, seedConnectors, seedPlatforms, seedPublishTasks } from "./demo";
import { loadUiPrefs } from "./persist";
import type {
  AgentMessage,
  ContentItem,
  ContentLayout,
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
import type { EditorSurface } from "../editor";

export type AppState = {
  view: View;
  right: RightMode;
  editorSurface: EditorSurface;
  editorReady: boolean;
  dirty: boolean;
  activeContentId: string | null;
  search: string;
  projectScope: ProjectScope;
  stageFilter: ContentStageFilter;
  contentLayout: ContentLayout;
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

  return {
    view: "content",
    right: "off",
    editorSurface: "preview",
    editorReady: false,
    dirty: false,
    activeContentId: null,
    search: "",
    projectScope: prefs?.projectScope ?? "all",
    stageFilter: "all",
    contentLayout: "list",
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

export { DEMO_BODY };
