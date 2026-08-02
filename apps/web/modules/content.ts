import { SOURCE_LABEL, displayStageLabel } from "./labels";
import type { AppState } from "./state";
import type { ContentItem, ContentStage, Project, ProjectScope } from "./types";
import { formatDateTime } from "./util";

export type ProjectNavItem = {
  key: ProjectScope;
  label: string;
  count: number;
  projectId: string | null;
  renamable: boolean;
};

export function findProject(state: AppState, projectId: string | null): Project | undefined {
  if (!projectId) return undefined;
  return state.projects.find((p) => p.id === projectId);
}

export function projectName(state: AppState, projectId: string | null): string {
  return findProject(state, projectId)?.name ?? "未知项目";
}

export function listProjectNav(state: AppState): ProjectNavItem[] {
  const alive = state.contents.filter((c) => !c.trash && c.projectId);
  const countById = new Map<string, number>();
  for (const c of alive) {
    if (!c.projectId) continue;
    countById.set(c.projectId, (countById.get(c.projectId) ?? 0) + 1);
  }

  const projects = [...state.projects]
    .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"))
    .map((p) => ({
      key: p.id as ProjectScope,
      label: p.name,
      count: countById.get(p.id) ?? 0,
      projectId: p.id,
      renamable: true,
    }));

  return [
    {
      key: "all",
      label: "全部内容",
      count: alive.length,
      projectId: null,
      renamable: false,
    },
    ...projects,
  ];
}

function matchesStageFilter(stage: ContentStage, filter: AppState["stageFilter"]): boolean {
  if (filter === "all") return true;
  if (filter === "drafting") {
    return stage === "material" || stage === "organizing" || stage === "editing";
  }
  return stage === filter;
}

export function filterContents(state: AppState): ContentItem[] {
  const items = state.contents.filter((c) => {
    if (c.trash || !c.projectId) return false;
    if (state.projectScope !== "all" && c.projectId !== state.projectScope) return false;
    if (!matchesStageFilter(c.stage, state.stageFilter)) return false;
    if (state.search && !c.title.toLowerCase().includes(state.search.toLowerCase())) {
      return false;
    }
    return true;
  });

  return items.sort((a, b) => {
    const sa = a.sortOrder ?? 0;
    const sb = b.sortOrder ?? 0;
    if (sa !== sb) return sa - sb;
    return b.updatedAt.localeCompare(a.updatedAt, "zh-CN");
  });
}

/** Resolve which projectId a "new content" action should bind to. Always requires a project. */
export function resolveNewContentProjectId(state: AppState): string | "pick" {
  if (state.projectScope === "all") return "pick";
  return state.projectScope;
}

export function metaLine(state: AppState, item: ContentItem, suffix?: string): string {
  const proj = projectName(state, item.projectId);
  const stage = displayStageLabel(item.stage);
  if (suffix) {
    return `${proj} · ${stage} · ${SOURCE_LABEL[item.source]} · ${suffix}`;
  }
  return `${proj} · ${stage} · ${SOURCE_LABEL[item.source]} · ${formatDateTime(item.updatedAt)}`;
}

export function targetsLabel(targets: string[]): string {
  if (!targets.length) return "—";
  return targets
    .map((t) => {
      if (t === "wechat_oa") return "公众号";
      if (t === "zhihu") return "知乎";
      if (t === "csdn") return "CSDN";
      return t;
    })
    .join("、");
}

export function projectScopeLabel(state: AppState, scope: ProjectScope): string {
  if (scope === "all") return "全部内容";
  return findProject(state, scope)?.name ?? "项目";
}
