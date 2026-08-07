/** Shared domain types for the console UI. */

export type View = "content" | "workspace" | "publish" | "settings";

/** Right-hand panel in the workbench. */
export type RightMode = "off" | "platform" | "agent" | "outline";

/**
 * Library-facing stage filter (simplified for user mental model).
 * Fine-grained ContentStage still exists on items; drafting folds material/organizing/editing.
 * Failed is handled in publish center, not as a primary library tab.
 */
export type ContentStageFilter = "all" | "drafting" | "ready" | "published";

/**
 * Primary scope of the content library.
 * - `all`: every project
 * - otherwise: a real Project.id
 */
export type ProjectScope = "all" | (string & {});

/** First-class project (container for contents). */
export type Project = {
  id: string;
  name: string;
  createdAt: string;
};

export type Source = "local" | "notion" | "yuque" | "obsidian";

/**
 * Product lifecycle for a piece of content (UI-facing).
 * Maps from backend Content status where possible.
 */
export type ContentStage =
  | "material"
  | "organizing"
  | "editing"
  | "ready"
  | "published"
  | "failed";

export type ContentItem = {
  id: string;
  title: string;
  /** Raw backend/status string when known. */
  status: string;
  stage: ContentStage;
  source: Source;
  /** Belonging project id (required in product UX; null only for legacy/API before assign). */
  projectId: string | null;
  targets: string[];
  updatedAt: string;
  bodyMarkdown: string;
  /** Global list order (gap indexing). */
  sortOrder?: number;
  favorite?: boolean;
  trash?: boolean;
  /** Normalized local MD path when imported from disk (platform SSOT; B2 skip key). */
  localPath?: string | null;
};

export type NoteConnector = {
  id: string;
  name: string;
  kind: "notion" | "yuque" | "obsidian";
  connected: boolean;
};

export type PublishPlatformId =
  | "wechat_oa"
  | "zhihu"
  | "csdn"
  | "toutiao"
  | "juejin"
  | "jianshu"
  | "cnblogs"
  | "xiaohongshu"
  | "stub";

export type PublishPlatform = {
  id: PublishPlatformId;
  name: string;
  tier: "official" | "best_effort" | "planned";
  connected: boolean;
};

export type JobStatus = "pending" | "sending" | "success" | "failed";

/** One platform attempt inside a publish task. */
export type PublishJobLine = {
  id: string;
  platformId: PublishPlatformId;
  platformName: string;
  status: JobStatus;
  updatedAt: string;
  error?: string | null;
  draftUrl?: string | null;
};

/** A content → multi-platform dispatch unit. */
export type PublishTask = {
  id: string;
  contentId: string | null;
  title: string;
  createdAt: string;
  lines: PublishJobLine[];
};

export type AgentMessage = {
  role: "agent" | "user";
  text: string;
};

export type PublishTab = "tasks" | "platforms" | "history";

export type LibraryStageAction = "drafting" | "ready" | "published";
