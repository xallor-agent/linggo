import type { EditorSurface } from "../src/editor";
import type { ProjectScope, PublishTask, RightMode, View } from "./types";

/** UI prefs only — library SSOT is the API / SQLite. */
const UI_KEY = "linggo.web.ui.v1";
const LEGACY_KEY = "linggo.web.v1";
const NAME_HINTS_KEY = "linggo.web.name-hints";

const VIEWS: View[] = ["content", "workspace", "publish", "settings"];
const RIGHTS: RightMode[] = ["off", "platform", "agent", "outline"];
const SURFACES: EditorSurface[] = ["source", "preview"];

export type PersistedUi = {
  version: 1;
  projectScope: ProjectScope;
  publishTasks: PublishTask[];
  savedAt: string;
  /** Workbench navigation — restored on refresh. */
  view?: View;
  activeContentId?: string | null;
  right?: RightMode;
  editorSurface?: EditorSurface;
  previewPlatform?: string;
  /** Dual-pane scroll sync between editor and platform preview. Default true. */
  scrollSync?: boolean;
};

/** Legacy local library (pre-API). Used once for migration. */
export type LegacyLibrary = {
  version: 1;
  projects: Array<{ id: string; name: string; createdAt: string }>;
  contents: Array<{
    id: string;
    title: string;
    status: string;
    stage: string;
    source: string;
    projectId: string | null;
    targets: string[];
    updatedAt: string;
    bodyMarkdown: string;
    trash?: boolean;
  }>;
  publishTasks: PublishTask[];
  projectScope: ProjectScope;
};

function asView(v: unknown): View | undefined {
  return typeof v === "string" && (VIEWS as string[]).includes(v) ? (v as View) : undefined;
}

function asRight(v: unknown): RightMode | undefined {
  return typeof v === "string" && (RIGHTS as string[]).includes(v) ? (v as RightMode) : undefined;
}

function asSurface(v: unknown): EditorSurface | undefined {
  return typeof v === "string" && (SURFACES as string[]).includes(v)
    ? (v as EditorSurface)
    : undefined;
}

export function loadUiPrefs(): PersistedUi | null {
  try {
    const raw = localStorage.getItem(UI_KEY);
    if (!raw) {
      const legacy = loadLegacyLibrary();
      if (!legacy) return null;
      return {
        version: 1,
        projectScope: legacy.projectScope,
        publishTasks: legacy.publishTasks,
        savedAt: "",
      };
    }
    const data = JSON.parse(raw) as Partial<PersistedUi>;
    if (data.version !== 1) return null;
    return {
      version: 1,
      projectScope: typeof data.projectScope === "string" ? data.projectScope : "all",
      publishTasks: Array.isArray(data.publishTasks) ? data.publishTasks : [],
      savedAt: typeof data.savedAt === "string" ? data.savedAt : "",
      view: asView(data.view),
      activeContentId:
        data.activeContentId === null
          ? null
          : typeof data.activeContentId === "string"
            ? data.activeContentId
            : undefined,
      right: asRight(data.right),
      editorSurface: asSurface(data.editorSurface),
      previewPlatform:
        typeof data.previewPlatform === "string" ? data.previewPlatform : undefined,
      scrollSync: typeof data.scrollSync === "boolean" ? data.scrollSync : undefined,
    };
  } catch {
    return null;
  }
}

export function saveUiPrefs(input: {
  projectScope: ProjectScope;
  publishTasks: PublishTask[];
  view?: View;
  activeContentId?: string | null;
  right?: RightMode;
  editorSurface?: EditorSurface;
  previewPlatform?: string;
  scrollSync?: boolean;
}): void {
  try {
    const payload: PersistedUi = {
      version: 1,
      projectScope: input.projectScope,
      publishTasks: input.publishTasks,
      savedAt: new Date().toISOString(),
      view: input.view,
      activeContentId: input.activeContentId ?? null,
      right: input.right,
      editorSurface: input.editorSurface,
      previewPlatform: input.previewPlatform,
      scrollSync: input.scrollSync,
    };
    localStorage.setItem(UI_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

export function loadLegacyLibrary(): LegacyLibrary | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<LegacyLibrary>;
    if (data.version !== 1 || !Array.isArray(data.projects) || !Array.isArray(data.contents)) {
      return null;
    }
    return {
      version: 1,
      projects: data.projects as LegacyLibrary["projects"],
      contents: data.contents as LegacyLibrary["contents"],
      publishTasks: Array.isArray(data.publishTasks) ? data.publishTasks : [],
      projectScope: typeof data.projectScope === "string" ? data.projectScope : "all",
    };
  } catch {
    return null;
  }
}

export function clearLegacyLibrary(): void {
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignore */
  }
}

export function loadNameHints(): string[] {
  try {
    const raw = localStorage.getItem(NAME_HINTS_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    return data.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
  } catch {
    return [];
  }
}

export function rememberNameHint(name: string): void {
  const n = name.trim();
  if (!n) return;
  try {
    const next = [n, ...loadNameHints().filter((x) => x !== n)].slice(0, 40);
    localStorage.setItem(NAME_HINTS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}
