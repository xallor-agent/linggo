import { randomUUID } from "node:crypto";
import type { AppDb, OutboxRow } from "@linggo/db";

export interface QueueJob {
  id: string;
  tenantId: string;
  type: string;
  payload: Record<string, unknown>;
}

export interface JobQueue {
  enqueue(input: {
    tenantId: string;
    type: string;
    payload: Record<string, unknown>;
    availableAt?: string;
  }): Promise<string | null>;
  /** Atomically claim up to `limit` ready jobs (reclaims expired leases). */
  reserve(
    limit: number,
    owner?: string,
    opts?: { types?: string[] },
  ): Promise<QueueJob[]>;
  ack(id: string): Promise<void>;
  fail(id: string, error: string, opts?: { permanent?: boolean; backoffMs?: number }): Promise<void>;
  release(id: string, opts?: { deferMs?: number }): Promise<void>;
}

const DEFAULT_LEASE_MS = Number(process.env.LINGGO_LEASE_MS ?? 60_000);

function now(): string {
  return new Date().toISOString();
}

function plusMs(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

function payloadJobId(payload: Record<string, unknown>): string | null {
  const id = payload.jobId;
  return typeof id === "string" && id.length ? id : null;
}

/** SQLite outbox with BEGIN IMMEDIATE claim + lease TTL. */
export class OutboxQueue implements JobQueue {
  constructor(
    private readonly db: AppDb,
    private readonly leaseMs = DEFAULT_LEASE_MS,
  ) {}

  /** Sync helper for use inside an existing AppDb.transaction(). */
  enqueueSync(input: {
    tenantId: string;
    type: string;
    payload: Record<string, unknown>;
    availableAt?: string;
  }): string | null {
    const jobId = payloadJobId(input.payload);
    if (jobId) {
      const existing = this.db.get<{ id: string }>(
        `SELECT id FROM outbox
         WHERE processed_at IS NULL
           AND json_extract(payload_json, '$.jobId') = ?
         LIMIT 1`,
        [jobId],
      );
      if (existing) return null;
    }
    const id = randomUUID();
    const ts = now();
    this.db.run(
      `INSERT INTO outbox
      (id, tenant_id, type, payload_json, available_at, processed_at, lease_owner, lease_expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.tenantId,
        input.type,
        JSON.stringify(input.payload),
        input.availableAt ?? ts,
        null,
        null,
        null,
        ts,
      ],
    );
    return id;
  }

  async enqueue(input: {
    tenantId: string;
    type: string;
    payload: Record<string, unknown>;
    availableAt?: string;
  }): Promise<string | null> {
    return this.enqueueSync(input);
  }

  async reserve(
    limit: number,
    owner = randomUUID(),
    opts?: { types?: string[] },
  ): Promise<QueueJob[]> {
    return this.db.transaction(() => {
      const ts = now();
      // Reclaim expired leases
      this.db.run(
        `UPDATE outbox
         SET lease_owner = NULL, lease_expires_at = NULL
         WHERE processed_at IS NULL
           AND lease_owner IS NOT NULL
           AND lease_expires_at IS NOT NULL
           AND lease_expires_at < ?`,
        [ts],
      );

      const types = opts?.types?.filter(Boolean) ?? [];
      const typeClause =
        types.length > 0
          ? `AND type IN (${types.map(() => "?").join(",")})`
          : "";
      const candidates = this.db.all<OutboxRow>(
        `SELECT * FROM outbox
         WHERE processed_at IS NULL
           AND lease_owner IS NULL
           AND available_at <= ?
           ${typeClause}
         ORDER BY created_at ASC
         LIMIT ?`,
        types.length > 0 ? [ts, ...types, limit] : [ts, limit],
      );
      const claimed: QueueJob[] = [];
      const expires = plusMs(this.leaseMs);
      for (const row of candidates) {
        this.db.run(
          `UPDATE outbox SET lease_owner = ?, lease_expires_at = ?
           WHERE id = ? AND processed_at IS NULL AND lease_owner IS NULL`,
          [owner, expires, row.id],
        );
        const check = this.db.get<OutboxRow>("SELECT * FROM outbox WHERE id = ?", [row.id]);
        if (check?.lease_owner === owner) {
          claimed.push({
            id: row.id,
            tenantId: row.tenant_id,
            type: row.type,
            payload: JSON.parse(row.payload_json) as Record<string, unknown>,
          });
        }
      }
      return claimed;
    });
  }

  async ack(id: string): Promise<void> {
    this.db.run(
      "UPDATE outbox SET processed_at = ?, lease_owner = NULL, lease_expires_at = NULL WHERE id = ?",
      [now(), id],
    );
  }

  async fail(
    id: string,
    _error: string,
    opts?: { permanent?: boolean; backoffMs?: number },
  ): Promise<void> {
    if (opts?.permanent) {
      this.db.run(
        "UPDATE outbox SET processed_at = ?, lease_owner = NULL, lease_expires_at = NULL WHERE id = ?",
        [now(), id],
      );
      return;
    }
    const backoff = opts?.backoffMs ?? 5_000;
    this.db.run(
      `UPDATE outbox
       SET processed_at = NULL, lease_owner = NULL, lease_expires_at = NULL, available_at = ?
       WHERE id = ?`,
      [plusMs(backoff), id],
    );
  }

  async release(id: string, opts?: { deferMs?: number }): Promise<void> {
    const defer = opts?.deferMs ?? 2_000;
    this.db.run(
      `UPDATE outbox
       SET lease_owner = NULL, lease_expires_at = NULL, available_at = ?
       WHERE id = ? AND processed_at IS NULL`,
      [plusMs(defer), id],
    );
  }
}
