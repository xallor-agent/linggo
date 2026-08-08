/** Content lifecycle — never includes distribution states. */
export type ContentStatus =
  | "ingested"
  | "organizing"
  | "organized"
  | "in_review"
  | "approved"
  | "rejected";

/** Per-platform distribution lifecycle. */
export type PublishJobStatus =
  | "pending"
  | "rendering"
  | "submitting"
  | "drafted"
  | "published"
  | "failed"
  /** Local dry-run / file scaffold — NOT a real platform draft. */
  | "simulated";

export type PlatformId =
  | "stub"
  | "wechat_oa"
  | "zhihu"
  | "csdn"
  | "juejin"
  | "jianshu"
  | "cnblogs"
  | "xiaohongshu"
  | "toutiao";
export type SupportTier = "official" | "best_effort" | "unsupported";

export const DEFAULT_TENANT_ID = "tenant_default";

const CONTENT_ALLOWED: Record<ContentStatus, readonly ContentStatus[]> = {
  ingested: ["organizing"],
  organizing: ["organized"],
  organized: ["in_review", "organizing"],
  in_review: ["approved", "rejected"],
  rejected: ["organized", "in_review"],
  /** Reopen for new content version */
  approved: ["in_review"],
};

const PUBLISH_ALLOWED: Record<PublishJobStatus, readonly PublishJobStatus[]> = {
  pending: ["rendering", "failed"],
  rendering: ["submitting", "failed"],
  submitting: ["drafted", "published", "failed", "simulated"],
  /** pending = user clicked send again → re-claim / re-deliver */
  drafted: ["published", "failed", "submitting", "pending"],
  published: ["pending"],
  failed: ["pending"],
  simulated: ["pending"],
};

export function canTransitionContent(from: ContentStatus, to: ContentStatus): boolean {
  return CONTENT_ALLOWED[from].includes(to);
}

export function assertContentTransition(from: ContentStatus, to: ContentStatus): void {
  if (!canTransitionContent(from, to)) {
    throw new Error(`Illegal content transition: ${from} -> ${to}`);
  }
}

export function canTransitionPublish(from: PublishJobStatus, to: PublishJobStatus): boolean {
  return PUBLISH_ALLOWED[from].includes(to);
}

export function assertPublishTransition(from: PublishJobStatus, to: PublishJobStatus): void {
  if (!canTransitionPublish(from, to)) {
    throw new Error(`Illegal publish transition: ${from} -> ${to}`);
  }
}

export function makeIdempotencyKey(parts: {
  tenantId: string;
  noteVersionId: string;
  platform: PlatformId;
}): string {
  return `${parts.tenantId}:${parts.noteVersionId}:${parts.platform}`;
}

export type DomainEventType =
  | "NoteIngested"
  | "NoteApproved"
  | "NoteRejected"
  | "PublishRequested"
  | "DraftCreated"
  | "Published"
  | "PublishFailed";

export type IntegrationEventType =
  | "WebhookDispatched"
  | "ReviewNotifySent"
  | "MetricsEmitted";

export interface DomainEvent {
  type: DomainEventType;
  at: string;
  payload: Record<string, unknown>;
}

export interface IntegrationEvent {
  type: IntegrationEventType;
  at: string;
  payload: Record<string, unknown>;
}

export type EventHandler<T> = (event: T) => void | Promise<void>;

/** In-process buses — Domain must not import IO; handlers live in application/integration. */
export class EventBus<T extends { type: string }> {
  private readonly handlers = new Map<string, EventHandler<T>[]>();

  on(type: string, handler: EventHandler<T>): void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
  }

  onAny(handler: EventHandler<T>): void {
    this.on("*", handler);
  }

  async emit(event: T): Promise<void> {
    const specific = this.handlers.get(event.type) ?? [];
    const any = this.handlers.get("*") ?? [];
    for (const h of [...specific, ...any]) {
      await h(event);
    }
  }
}
