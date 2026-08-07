import type { ContentItem, ContentStage, LibraryStageAction, Project, Source } from "./types";

/** Empty → same-origin / Vite proxy. Override with VITE_API_URL if needed. */
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError("无法连接 API（请重启 Web 开发服务，或运行 pnpm dev:api）", 0);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const fallback =
      res.status === 502 || res.status === 503 || res.status === 504
        ? "API 未就绪（本地可用 Vite 内嵌 API，或启动 pnpm dev:api）"
        : `HTTP ${res.status}`;
    throw new ApiError(data.error ?? fallback, res.status);
  }
  return data;
}

type ApiContent = {
  id: string;
  title: string;
  status: string;
  stage: string;
  source: string;
  projectId: string;
  updatedAt: string;
  bodyMarkdown: string;
  trash?: boolean;
  localPath?: string | null;
  sortOrder?: number;
};

type ApiProject = {
  id: string;
  name: string;
  createdAt: string;
};

function asStage(stage: string): ContentStage {
  switch (stage) {
    case "material":
    case "organizing":
    case "editing":
    case "ready":
    case "published":
    case "failed":
      return stage;
    default:
      return "editing";
  }
}

function asSource(source: string): Source {
  if (source === "notion" || source === "yuque" || source === "obsidian") return source;
  return "local";
}

function toContent(item: ApiContent): ContentItem {
  return {
    id: item.id,
    title: item.title,
    status: item.status,
    stage: asStage(item.stage),
    source: asSource(item.source),
    projectId: item.projectId,
    targets: [],
    updatedAt: item.updatedAt,
    bodyMarkdown: item.bodyMarkdown,
    trash: item.trash,
    localPath: item.localPath ?? null,
    sortOrder: item.sortOrder ?? 0,
  };
}

function toProject(p: ApiProject): Project {
  return { id: p.id, name: p.name, createdAt: p.createdAt };
}

export async function fetchLibrary(): Promise<{ projects: Project[]; contents: ContentItem[] }> {
  const data = await request<{ projects: ApiProject[]; contents: ApiContent[] }>("/api/library");
  return {
    projects: (data.projects ?? []).map(toProject),
    contents: (data.contents ?? []).map(toContent),
  };
}

export async function apiCreateProject(name: string): Promise<Project> {
  const p = await request<ApiProject>("/api/projects", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  return toProject(p);
}

export async function apiRenameProject(projectId: string, name: string): Promise<Project> {
  const p = await request<ApiProject>(`/api/projects/${projectId}`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
  return toProject(p);
}

export async function apiDeleteProject(projectId: string): Promise<void> {
  await request<{ ok: boolean }>(`/api/projects/${projectId}`, { method: "DELETE" });
}

export type PlatformTarget = {
  id: string;
  projectId: string;
  platform: string;
  containerKind: string;
  remoteId: string;
  remoteName: string | null;
  updatedAt: string;
};

export async function apiListProjectPlatformTargets(
  projectId: string,
): Promise<PlatformTarget[]> {
  const data = await request<{ items: PlatformTarget[] }>(
    `/api/projects/${projectId}/platform-targets`,
  );
  return data.items ?? [];
}

/** Empty remoteId clears the binding. */
export async function apiUpsertProjectPlatformTarget(input: {
  projectId: string;
  platform: string;
  containerKind: string;
  remoteId: string;
  remoteName?: string | null;
}): Promise<PlatformTarget | null> {
  const data = await request<{ item: PlatformTarget | null }>(
    `/api/projects/${input.projectId}/platform-targets`,
    {
      method: "PUT",
      body: JSON.stringify({
        platform: input.platform,
        containerKind: input.containerKind,
        remoteId: input.remoteId,
        remoteName: input.remoteName,
      }),
    },
  );
  return data.item ?? null;
}

export async function apiCreateContent(input: {
  projectId: string;
  title?: string;
  bodyMarkdown?: string;
  source?: Source;
}): Promise<ContentItem> {
  const item = await request<ApiContent>("/api/contents", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return toContent(item);
}

export type ImportContentsResult = {
  created: number;
  skipped: number;
  errors: Array<{ path?: string; error: string }>;
  items: ContentItem[];
};

export async function apiImportContents(input: {
  projectId: string;
  files: Array<{
    title?: string;
    bodyMarkdown: string;
    path?: string;
    hash?: string;
  }>;
}): Promise<ImportContentsResult> {
  const data = await request<{
    created: number;
    skipped: number;
    errors?: Array<{ path?: string; error: string }>;
    items: ApiContent[];
  }>("/api/contents/import", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return {
    created: data.created,
    skipped: data.skipped,
    errors: data.errors ?? [],
    items: (data.items ?? []).map(toContent),
  };
}

export type ImportDirResult = ImportContentsResult & { scanned: number };

export async function apiImportDir(input: {
  projectId: string;
  dirPath: string;
}): Promise<ImportDirResult> {
  const data = await request<{
    scanned: number;
    created: number;
    skipped: number;
    errors?: Array<{ path?: string; error: string }>;
    items: ApiContent[];
  }>("/api/contents/import-dir", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return {
    scanned: data.scanned,
    created: data.created,
    skipped: data.skipped,
    errors: data.errors ?? [],
    items: (data.items ?? []).map(toContent),
  };
}

export async function apiUpdateContent(
  contentId: string,
  patch: {
    title?: string;
    bodyMarkdown?: string;
    projectId?: string;
    stage?: LibraryStageAction;
  },
): Promise<ContentItem> {
  const item = await request<ApiContent>(`/api/contents/${contentId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return toContent(item);
}

export async function apiDeleteContent(contentId: string): Promise<void> {
  await request<{ ok: boolean }>(`/api/contents/${contentId}`, { method: "DELETE" });
}

export type BatchMutationResult = {
  ok: string[];
  failed: Array<{ id: string; error: string }>;
};

export async function apiBatchDeleteContents(ids: string[]): Promise<BatchMutationResult> {
  return request<BatchMutationResult>("/api/contents/batch-delete", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
}

export async function apiBatchMoveContents(
  ids: string[],
  targetProjectId: string,
): Promise<BatchMutationResult> {
  return request<BatchMutationResult>("/api/contents/batch-move", {
    method: "POST",
    body: JSON.stringify({ ids, targetProjectId }),
  });
}

export async function saveContentRemote(item: ContentItem): Promise<void> {
  await apiUpdateContent(item.id, {
    title: item.title,
    bodyMarkdown: item.bodyMarkdown,
  });
}

export async function fetchExtensionStatus(): Promise<string> {
  try {
    const res = await fetch(`${API_BASE}/api/extension/status`);
    if (!res.ok) {
      // Vite can stay up while proxied API :3000 is dead — do not fake「桥已连接」.
      return `API 异常 HTTP ${res.status} · 请确认 pnpm dev 的 api:3000`;
    }
    const data = (await res.json()) as { connected: boolean; meta?: { version?: string } };
    return data.connected
      ? `桥已连接${data.meta?.version ? ` v${data.meta.version}` : ""}`
      : "扩展未连接（可选）";
  } catch {
    return "API 离线 · 请先启动 pnpm dev:api";
  }
}

export type BestEffortDelivery = "draft" | "publish";

export type AppSettings = {
  bestEffortDelivery: BestEffortDelivery;
};

export async function apiGetSettings(): Promise<AppSettings> {
  return request("/api/settings");
}

export async function apiUpdateSettings(
  patch: Partial<AppSettings>,
): Promise<AppSettings> {
  return request("/api/settings", {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export type PublishablePlatform =
  | "zhihu"
  | "csdn"
  | "juejin"
  | "jianshu"
  | "wechat_oa"
  | "stub";

export async function apiPublishContent(
  contentId: string,
  input: {
    platforms: PublishablePlatform[];
    title?: string;
    bodyMarkdown?: string;
  },
): Promise<{ jobIds: string[]; noteVersionId: string; sourceDocId: string; enqueued: number }> {
  return request(`/api/contents/${contentId}/publish`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type ApiPublishJob = {
  id: string;
  platform: string;
  status: string;
  error: string | null;
  attempts: number;
  created_at: string;
  updated_at: string;
  note_version_id: string;
  tier: string;
  draftUrl: string | null;
  externalId: string | null;
  sourceDocId: string | null;
  title: string;
};

export async function apiListJobs(): Promise<ApiPublishJob[]> {
  const data = await request<{ items: ApiPublishJob[] }>("/api/jobs");
  return data.items ?? [];
}

export async function apiRetryJob(jobId: string): Promise<void> {
  await request<{ ok: boolean }>(`/api/jobs/${jobId}/retry`, { method: "POST" });
}

/** One-shot: push legacy localStorage library into API when remote is empty. */
export async function migrateLocalLibraryIfEmpty(local: {
  projects: Project[];
  contents: ContentItem[];
}): Promise<boolean> {
  try {
    const remote = await fetchLibrary();
    if (remote.projects.length > 0 || remote.contents.length > 0) return false;
    if (!local.projects.length) return false;
    const idMap = new Map<string, string>();
    for (const p of local.projects) {
      const created = await apiCreateProject(p.name);
      idMap.set(p.id, created.id);
    }
    for (const c of local.contents.filter((x) => !x.trash && x.projectId)) {
      const projectId = idMap.get(c.projectId!) ?? [...idMap.values()][0];
      if (!projectId) continue;
      await apiCreateContent({
        projectId,
        title: c.title,
        bodyMarkdown: c.bodyMarkdown,
        source: c.source,
      });
    }
    return true;
  } catch {
    return false;
  }
}
