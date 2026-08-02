/**
 * @linggo/core — shared ports + re-exports from domain.
 * Domain logic lives in @linggo/domain (no IO).
 */
export {
  DEFAULT_TENANT_ID,
  assertContentTransition,
  assertPublishTransition,
  canTransitionContent,
  canTransitionPublish,
  makeIdempotencyKey,
  EventBus,
  type ContentStatus,
  type PublishJobStatus,
  type PlatformId,
  type SupportTier,
  type DomainEvent,
  type DomainEventType,
  type IntegrationEvent,
  type IntegrationEventType,
} from "@linggo/domain";

export type ReviewDecisionKind = "approve" | "reject";

export interface CredentialStore {
  get(tenantId: string, key: string): Promise<string | undefined>;
  put(tenantId: string, key: string, value: string): Promise<void>;
  delete(tenantId: string, key: string): Promise<void>;
}

export interface EnvCredentialStoreOptions {
  prefix?: string;
  env?: NodeJS.ProcessEnv;
}

export class EnvCredentialStore implements CredentialStore {
  private readonly prefix: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly memory = new Map<string, string>();

  constructor(opts: EnvCredentialStoreOptions = {}) {
    this.prefix = opts.prefix ?? "LINGGO_CRED_";
    this.env = opts.env ?? process.env;
  }

  private memKey(tenantId: string, key: string): string {
    return `${tenantId}::${key}`;
  }

  private envKey(key: string): string {
    return `${this.prefix}${key.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
  }

  async get(tenantId: string, key: string): Promise<string | undefined> {
    const fromMem = this.memory.get(this.memKey(tenantId, key));
    if (fromMem !== undefined) return fromMem;
    return this.env[this.envKey(key)];
  }

  async put(tenantId: string, key: string, value: string): Promise<void> {
    this.memory.set(this.memKey(tenantId, key), value);
  }

  async delete(tenantId: string, key: string): Promise<void> {
    this.memory.delete(this.memKey(tenantId, key));
  }
}

export interface SourceChange {
  provider: string;
  remoteId: string;
  title: string;
  bodyMarkdown: string;
  updatedAt: string;
  path?: string;
}

export interface SourceAdapter {
  readonly id: string;
  listChanges(sinceCursor: string | null): Promise<{
    changes: SourceChange[];
    nextCursor: string | null;
  }>;
}

export interface RenderedPayload {
  title: string;
  body: string;
  contentType: "markdown" | "html" | "plain";
  coverPath?: string;
  /** Local asset paths attached for publishers that support assets. */
  assets?: Array<{
    id?: string;
    localPath: string;
    contentType?: string;
    role?: "inline" | "cover";
    sourceRef?: string;
  }>;
  meta?: Record<string, string>;
}

export interface PublishResult {
  externalId: string;
  draftUrl?: string;
  /**
   * `drafted` / `published` = real platform outcome.
   * `simulated` = dry-run or local file scaffold — not a platform draft.
   */
  status: "drafted" | "published" | "simulated";
  raw?: unknown;
}

export interface PublisherCapabilities {
  supportsDraft(): boolean;
  supportsAsset(): boolean;
  supportsPreview(): boolean;
  supportsPublish(): boolean;
}

/** Platform adapter: capabilities + submit (draft / simulated scaffold). */
export interface Publisher extends PublisherCapabilities {
  readonly platform: import("@linggo/domain").PlatformId;
  readonly tier: import("@linggo/domain").SupportTier;
  submit(input: {
    tenantId: string;
    payload: RenderedPayload;
    credentials: CredentialStore;
    dryRun?: boolean;
  }): Promise<PublishResult>;
}

/** Escape text for HTML embedding (shared by formatters / publishers / UI). */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface PlatformFormatter {
  readonly platform: import("@linggo/domain").PlatformId;
  format(input: { title: string; bodyMarkdown: string }): RenderedPayload;
}
