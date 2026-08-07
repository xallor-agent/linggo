import {
  DEFAULT_TENANT_ID,
  EnvCredentialStore,
  EventBus,
  assertContentTransition,
  assertPublishTransition,
  type ContentStatus,
  type CredentialStore,
  type DomainEvent,
  type IntegrationEvent,
  type PlatformId,
  type PublishJobStatus,
  type SourceChange,
  type SupportTier,
} from "@linggo/core";
import type { AppDb, AssetRow, PlatformPostRow, PublishJobRow, SourceDocRow } from "@linggo/db";
import { OutboxQueue, type JobQueue } from "@linggo/queue";
import { getPublisher } from "@linggo/publisher";
import {
  ingestChange,
  listAssetsForVersion,
  materializeAssetsForVersion,
} from "./ingest.js";
import { processPublishJob, processQueue, retryPublishJob } from "./publish-pipeline.js";
import {
  claimExtensionJobs,
  completeExtensionJob,
  getExtensionStatus,
  recordExtensionHeartbeat,
  type ExtensionClaimedJob,
} from "./extension.js";
import {
  getJobDetail,
  getSourceDoc,
  listInReview,
  listJobs,
  listJobsDetailed,
  listOutbox,
  listPosts,
  listSourceDocs,
  previewFormat,
} from "./queries.js";
import { review } from "./review.js";
import { publishFromLibrary } from "./publish-from-library.js";
import { getAppSettings, updateAppSettings, type AppSettings } from "./settings.js";
import { saveNoteVersion } from "./save.js";
import { asPublishStatus, now } from "./util.js";
import {
  createLibraryContent,
  createProject,
  deleteLibraryContent,
  deleteProject,
  batchDeleteLibraryContents,
  batchMoveLibraryContents,
  getLibraryContent,
  getLibrarySnapshot,
  importLibraryContents,
  importLibraryFromDirectory,
  listLibraryContents,
  listProjects,
  moveLibraryContent,
  renameProject,
  reorderLibraryContent,
  setLibraryContentStage,
  updateLibraryContent,
  type ImportFileInput,
  type LibraryStage,
  type LibraryStageAction,
  type ReorderScope,
} from "./library.js";
import {
  deleteProjectPlatformTarget,
  listProjectPlatformTargets,
  upsertProjectPlatformTarget,
  type ProjectPlatformTarget,
} from "./project-platform-targets.js";

export class ApplicationService {
  readonly domainEvents = new EventBus<DomainEvent>();
  readonly integrationEvents = new EventBus<IntegrationEvent>();
  readonly db: AppDb;
  readonly credentials: CredentialStore;
  readonly queue: JobQueue;
  readonly outbox: OutboxQueue | null;

  constructor(db: AppDb, credentials: CredentialStore = new EnvCredentialStore(), queue?: JobQueue) {
    this.db = db;
    this.credentials = credentials;
    if (queue) {
      this.queue = queue;
      this.outbox = queue instanceof OutboxQueue ? queue : null;
    } else {
      this.outbox = new OutboxQueue(db);
      this.queue = this.outbox;
    }
  }

  /** Prefer sync outbox insert inside DB transactions (deduped by jobId). */
  enqueuePublishJobSync(tenantId: string, jobId: string): void {
    const job = this.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [
      jobId,
    ]);
    let type = "publish_job";
    if (job) {
      try {
        if (getPublisher(job.platform as PlatformId).tier === "best_effort") {
          type = "publish_job_ext";
        }
      } catch {
        /* keep official lane */
      }
    }
    if (this.outbox) {
      this.outbox.enqueueSync({
        tenantId,
        type,
        payload: { jobId },
      });
      return;
    }
    void this.queue.enqueue({
      tenantId,
      type,
      payload: { jobId },
    });
  }

  async ensureDefaultTenant(): Promise<void> {
    const existing = this.db.get<{ id: string }>("SELECT id FROM tenants WHERE id = ?", [
      DEFAULT_TENANT_ID,
    ]);
    if (!existing) {
      this.db.run("INSERT INTO tenants (id, name, created_at) VALUES (?, ?, ?)", [
        DEFAULT_TENANT_ID,
        "Default",
        now(),
      ]);
    }
  }

  transitionContentSync(sourceDocId: string, to: ContentStatus): void {
    const doc = this.db.get<SourceDocRow>("SELECT * FROM source_docs WHERE id = ? LIMIT 1", [
      sourceDocId,
    ]);
    if (!doc) throw new Error(`sourceDoc not found: ${sourceDocId}`);
    assertContentTransition(doc.status as ContentStatus, to);
    this.db.run("UPDATE source_docs SET status = ?, updated_at = ? WHERE id = ?", [
      to,
      now(),
      sourceDocId,
    ]);
  }

  transitionPublishSync(jobId: string, to: PublishJobStatus): void {
    const job = this.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [
      jobId,
    ]);
    if (!job) throw new Error(`job not found: ${jobId}`);
    const from = asPublishStatus(job.status);
    assertPublishTransition(from, to);
    this.db.run("UPDATE publish_jobs SET status = ?, updated_at = ? WHERE id = ?", [
      to,
      now(),
      jobId,
    ]);
  }

  async ingestChange(
    change: SourceChange,
    tenantId = DEFAULT_TENANT_ID,
  ): Promise<{ sourceDocId: string; noteVersionId: string }> {
    return ingestChange(this, change, tenantId);
  }

  async materializeAssetsForVersion(input: {
    tenantId: string;
    noteVersionId: string;
    bodyMarkdown: string;
    sourceFilePath?: string;
  }): Promise<{ assets: AssetRow[]; warnings: string[] }> {
    return materializeAssetsForVersion(this, input);
  }

  async listAssetsForVersion(noteVersionId: string): Promise<AssetRow[]> {
    return listAssetsForVersion(this.db, noteVersionId);
  }

  async transitionContent(sourceDocId: string, to: ContentStatus): Promise<void> {
    this.transitionContentSync(sourceDocId, to);
  }

  async transitionPublish(jobId: string, to: PublishJobStatus): Promise<void> {
    this.transitionPublishSync(jobId, to);
  }

  async review(input: {
    sourceDocId: string;
    noteVersionId: string;
    decision: "approve" | "reject";
    comment?: string;
    actor?: string;
    platforms?: PlatformId[];
    tenantId?: string;
  }): Promise<{ jobIds: string[]; enqueued: number }> {
    return review(this, input);
  }

  async processQueue(limit = 10, opts?: { tiers?: SupportTier[] }): Promise<number> {
    return processQueue(this, limit, opts);
  }

  async processPublishJob(jobId: string): Promise<void> {
    const job = this.db.get<PublishJobRow>("SELECT * FROM publish_jobs WHERE id = ? LIMIT 1", [
      jobId,
    ]);
    if (job && getPublisher(job.platform as PlatformId).tier === "best_effort") {
      throw new Error(`${job.platform} is extension-only — use Linggo browser bridge`);
    }
    return processPublishJob(this, jobId);
  }

  extensionStatus() {
    return getExtensionStatus();
  }

  extensionHeartbeat(meta?: { version?: string; platforms?: string[] }): void {
    recordExtensionHeartbeat(meta);
  }

  async claimExtensionJobs(limit = 3): Promise<ExtensionClaimedJob[]> {
    return claimExtensionJobs(this, limit);
  }

  getSettings(): AppSettings {
    return getAppSettings(this);
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    return updateAppSettings(this, patch);
  }

  async completeExtensionJob(input: {
    jobId: string;
    outboxId: string;
    ok: boolean;
    externalId?: string;
    draftUrl?: string;
    published?: boolean;
    error?: string;
    note?: string;
    warnings?: string[];
  }): Promise<void> {
    return completeExtensionJob(this, input);
  }

  async listInReview(tenantId = DEFAULT_TENANT_ID): Promise<SourceDocRow[]> {
    return listInReview(this.db, tenantId);
  }

  async listSourceDocs(tenantId = DEFAULT_TENANT_ID): Promise<SourceDocRow[]> {
    return listSourceDocs(this.db, tenantId);
  }

  async saveNoteVersion(input: {
    sourceDocId: string;
    title: string;
    bodyMarkdown: string;
    tenantId?: string;
  }): Promise<{ noteVersionId: string; reused: boolean }> {
    return saveNoteVersion(this, input);
  }

  async publishFromLibrary(input: {
    contentId: string;
    platforms: PlatformId[];
    title?: string;
    bodyMarkdown?: string;
    actor?: string;
    tenantId?: string;
  }) {
    return publishFromLibrary(this, input);
  }

  async getSourceDoc(id: string) {
    return getSourceDoc(this.db, id);
  }

  async listJobs(tenantId = DEFAULT_TENANT_ID): Promise<PublishJobRow[]> {
    return listJobs(this.db, tenantId);
  }

  async listPosts(tenantId = DEFAULT_TENANT_ID): Promise<PlatformPostRow[]> {
    return listPosts(this.db, tenantId);
  }

  previewFormat(input: {
    platform: PlatformId;
    title: string;
    bodyMarkdown: string;
  }) {
    return previewFormat(input);
  }

  async getJobDetail(jobId: string) {
    return getJobDetail(this.db, jobId);
  }

  async listJobsDetailed(tenantId = DEFAULT_TENANT_ID) {
    return listJobsDetailed(this.db, tenantId);
  }

  async listOutbox(limit = 50) {
    return listOutbox(this.db, limit);
  }

  async retryPublishJob(jobId: string): Promise<void> {
    return retryPublishJob(this, jobId);
  }

  /* ---------- content library (projects + docs) ---------- */

  async listProjects(tenantId = DEFAULT_TENANT_ID) {
    return listProjects(this.db, tenantId);
  }

  async createProject(input: { name: string; tenantId?: string }) {
    return createProject(this, input);
  }

  async renameProject(input: { projectId: string; name: string; tenantId?: string }) {
    return renameProject(this, input);
  }

  async deleteProject(input: { projectId: string; tenantId?: string }) {
    return deleteProject(this, input);
  }

  async listProjectPlatformTargets(input: { projectId: string; tenantId?: string }) {
    return listProjectPlatformTargets(this.db, input);
  }

  async upsertProjectPlatformTarget(input: {
    projectId: string;
    platform: string;
    containerKind: string;
    remoteId: string;
    remoteName?: string | null;
    tenantId?: string;
  }): Promise<ProjectPlatformTarget | null> {
    return upsertProjectPlatformTarget(this, input);
  }

  async deleteProjectPlatformTarget(input: {
    projectId: string;
    platform: string;
    containerKind: string;
    tenantId?: string;
  }): Promise<void> {
    return deleteProjectPlatformTarget(this, input);
  }

  async listLibraryContents(input?: {
    tenantId?: string;
    projectId?: string;
    includeTrash?: boolean;
  }) {
    return listLibraryContents(this.db, input);
  }

  async getLibraryContent(contentId: string, tenantId = DEFAULT_TENANT_ID) {
    return getLibraryContent(this.db, contentId, tenantId);
  }

  async getLibrarySnapshot(tenantId = DEFAULT_TENANT_ID) {
    return getLibrarySnapshot(this.db, tenantId);
  }

  async createLibraryContent(input: {
    projectId: string;
    title?: string;
    bodyMarkdown?: string;
    source?: string;
    libraryStage?: LibraryStage;
    tenantId?: string;
  }) {
    return createLibraryContent(this, input);
  }

  async updateLibraryContent(input: {
    contentId: string;
    title?: string;
    bodyMarkdown?: string;
    tenantId?: string;
  }) {
    return updateLibraryContent(this, input);
  }

  async moveLibraryContent(input: {
    contentId: string;
    projectId: string;
    tenantId?: string;
  }) {
    return moveLibraryContent(this, input);
  }

  async batchDeleteLibraryContents(input: { ids: string[]; tenantId?: string }) {
    return batchDeleteLibraryContents(this, input);
  }

  async batchMoveLibraryContents(input: {
    ids: string[];
    targetProjectId: string;
    tenantId?: string;
  }) {
    return batchMoveLibraryContents(this, input);
  }

  async reorderLibraryContent(input: {
    scope: ReorderScope;
    movingId: string;
    beforeId?: string | null;
    afterId?: string | null;
    tenantId?: string;
  }) {
    return reorderLibraryContent(this, input);
  }

  async setLibraryContentStage(input: {
    contentId: string;
    stage: LibraryStageAction;
    tenantId?: string;
  }) {
    return setLibraryContentStage(this, input);
  }

  async deleteLibraryContent(input: { contentId: string; tenantId?: string }) {
    return deleteLibraryContent(this, input);
  }

  async importLibraryContents(input: {
    projectId: string;
    files: ImportFileInput[];
    tenantId?: string;
  }) {
    return importLibraryContents(this, input);
  }

  async importLibraryFromDirectory(input: {
    projectId: string;
    dirPath: string;
    tenantId?: string;
  }) {
    return importLibraryFromDirectory(this, input);
  }
}
