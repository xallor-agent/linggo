import type { ProjectScope, PublishTask } from "./types";

/** UI prefs only — library SSOT is the API / SQLite. */
const UI_KEY = "linggo.web.ui.v1";
const LEGACY_KEY = "linggo.web.v1";
const NAME_HINTS_KEY = "linggo.web.name-hints";

export type PersistedUi = {
  version: 1;
  projectScope: ProjectScope;
  publishTasks: PublishTask[];
  savedAt: string;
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
    };
  } catch {
    return null;
  }
}

export function saveUiPrefs(input: {
  projectScope: ProjectScope;
  publishTasks: PublishTask[];
}): void {
  try {
    const payload: PersistedUi = {
      version: 1,
      projectScope: input.projectScope,
      publishTasks: input.publishTasks,
      savedAt: new Date().toISOString(),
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
