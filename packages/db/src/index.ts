import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export type SqlValue = string | number | null | bigint;

export interface TenantRow {
  id: string;
  name: string;
  created_at: string;
}

export interface ProjectRow {
  id: string;
  tenant_id: string;
  name: string;
  created_at: string;
  archived_at: string | null;
}

/** Linggo project → platform container (notebook / column / …). */
export interface ProjectPlatformTargetRow {
  id: string;
  tenant_id: string;
  project_id: string;
  platform: string;
  container_kind: string;
  remote_id: string;
  remote_name: string | null;
  updated_at: string;
}

export interface SourceDocRow {
  id: string;
  tenant_id: string;
  provider: string;
  remote_id: string;
  title: string;
  status: string;
  cursor: string | null;
  created_at: string;
  updated_at: string;
  /** Library project container; null for legacy ingest-only docs. */
  project_id: string | null;
  /**
   * UI library stage (drafting lifecycle). Independent of PublishJob.
   * material | organizing | editing | ready | published | failed
   */
  library_stage: string | null;
  trashed_at: string | null;
  /** Normalized relative path for local import dedup (e.g. notes/AI.md). */
  local_source_path: string | null;
  /** Content hash snapshot at first import (not used to overwrite body). */
  local_source_hash: string | null;
  local_imported_at: string | null;
  /** Global library order (gap indexing). */
  sort_order: number;
}

export interface NoteVersionRow {
  id: string;
  tenant_id: string;
  source_doc_id: string;
  content_hash: string;
  title: string;
  body_markdown: string;
  created_at: string;
}

export interface PublishJobRow {
  id: string;
  tenant_id: string;
  note_version_id: string;
  platform: string;
  status: string;
  idempotency_key: string;
  error: string | null;
  attempts: number;
  created_at: string;
  updated_at: string;
}

export interface PlatformPostRow {
  id: string;
  tenant_id: string;
  publish_job_id: string;
  platform: string;
  external_id: string;
  draft_url: string | null;
  status: string;
  created_at: string;
}

export interface AssetRow {
  id: string;
  tenant_id: string;
  note_version_id: string;
  local_path: string;
  content_type: string | null;
  sha256: string | null;
  source_ref: string | null;
  role: string;
  created_at: string;
}

export interface OutboxRow {
  id: string;
  tenant_id: string;
  type: string;
  payload_json: string;
  available_at: string;
  processed_at: string | null;
  lease_owner: string | null;
  lease_expires_at: string | null;
  created_at: string;
}

const DDL = `
CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  archived_at TEXT
);
CREATE TABLE IF NOT EXISTS project_platform_targets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  container_kind TEXT NOT NULL,
  remote_id TEXT NOT NULL,
  remote_name TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(project_id, platform, container_kind)
);
CREATE TABLE IF NOT EXISTS source_docs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  remote_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  cursor TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  project_id TEXT,
  library_stage TEXT,
  trashed_at TEXT,
  local_source_path TEXT,
  local_source_hash TEXT,
  local_imported_at TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS note_versions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  source_doc_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  body_markdown TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  note_version_id TEXT NOT NULL,
  local_path TEXT NOT NULL,
  content_type TEXT,
  sha256 TEXT,
  source_ref TEXT,
  role TEXT NOT NULL DEFAULT 'inline',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS review_decisions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  source_doc_id TEXT NOT NULL,
  note_version_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  comment TEXT,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS publish_jobs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  note_version_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS platform_posts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  publish_job_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  external_id TEXT NOT NULL,
  draft_url TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  available_at TEXT NOT NULL,
  processed_at TEXT,
  lease_owner TEXT,
  lease_expires_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export function resolveDbPath(dbPath?: string): string {
  return dbPath ?? process.env.LINGGO_DB_PATH ?? path.resolve("data", "linggo.db");
}

export class AppDb {
  readonly sqlite: DatabaseSync;

  constructor(dbPath?: string) {
    const file = resolveDbPath(dbPath);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.sqlite = new DatabaseSync(file);
    this.sqlite.exec("PRAGMA journal_mode = WAL;");
    this.sqlite.exec("PRAGMA busy_timeout = 5000;");
    this.sqlite.exec(DDL);
    this.migrate();
  }

  private migrate(): void {
    try {
      this.run("ALTER TABLE outbox ADD COLUMN lease_owner TEXT");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE outbox ADD COLUMN lease_expires_at TEXT");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE assets ADD COLUMN source_ref TEXT");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE assets ADD COLUMN role TEXT DEFAULT 'inline'");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE source_docs ADD COLUMN project_id TEXT");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE source_docs ADD COLUMN library_stage TEXT");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE source_docs ADD COLUMN trashed_at TEXT");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE source_docs ADD COLUMN local_source_path TEXT");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE source_docs ADD COLUMN local_source_hash TEXT");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE source_docs ADD COLUMN local_imported_at TEXT");
    } catch {
      /* already exists */
    }
    try {
      this.run("ALTER TABLE source_docs ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0");
    } catch {
      /* already exists */
    }
    try {
      this.run(
        "CREATE UNIQUE INDEX IF NOT EXISTS source_docs_tenant_provider_remote ON source_docs(tenant_id, provider, remote_id)",
      );
    } catch {
      /* duplicates may block — ignore for existing dirty DBs */
    }
    try {
      this.run(
        "CREATE UNIQUE INDEX IF NOT EXISTS platform_posts_job_uniq ON platform_posts(publish_job_id)",
      );
    } catch {
      /* ignore */
    }
    try {
      this.run(
        "CREATE INDEX IF NOT EXISTS source_docs_project_idx ON source_docs(tenant_id, project_id)",
      );
    } catch {
      /* ignore */
    }
    try {
      this.run(
        "CREATE INDEX IF NOT EXISTS source_docs_sort_idx ON source_docs(tenant_id, sort_order)",
      );
    } catch {
      /* ignore */
    }
    try {
      this.run(
        "CREATE INDEX IF NOT EXISTS source_docs_project_sort_idx ON source_docs(tenant_id, project_id, sort_order)",
      );
    } catch {
      /* ignore */
    }
    this.backfillSortOrderIfNeeded();
    this.run("UPDATE publish_jobs SET status = 'pending' WHERE status = 'queued'");
  }

  /** One-shot: when every row is still 0, assign SORT_STEP gaps by updated_at DESC. */
  private backfillSortOrderIfNeeded(): void {
    const maxRow = this.get<{ m: number | null }>(
      `SELECT MAX(sort_order) AS m FROM source_docs WHERE project_id IS NOT NULL`,
    );
    if ((maxRow?.m ?? 0) !== 0) return;
    const rows = this.all<{ id: string }>(
      `SELECT id FROM source_docs WHERE project_id IS NOT NULL ORDER BY updated_at DESC, id ASC`,
    );
    if (!rows.length) return;
    const step = 1 << 20;
    let i = 1;
    for (const row of rows) {
      this.run(`UPDATE source_docs SET sort_order = ? WHERE id = ?`, [i * step, row.id]);
      i += 1;
    }
  }

  run(sql: string, params: SqlValue[] = []): void {
    this.sqlite.prepare(sql).run(...params);
  }

  get<T>(sql: string, params: SqlValue[] = []): T | undefined {
    return this.sqlite.prepare(sql).get(...params) as T | undefined;
  }

  all<T>(sql: string, params: SqlValue[] = []): T[] {
    return this.sqlite.prepare(sql).all(...params) as T[];
  }

  /** Synchronous transaction (node:sqlite). */
  transaction<T>(fn: () => T): T {
    this.sqlite.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.sqlite.exec("COMMIT");
      return result;
    } catch (err) {
      this.sqlite.exec("ROLLBACK");
      throw err;
    }
  }
}

export function openDb(dbPath?: string): AppDb {
  return new AppDb(dbPath);
}
