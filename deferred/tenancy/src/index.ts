import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { CredentialStore } from "@linggo/core";

/**
 * M3a: per-tenant encrypted credential store (AES-256-GCM).
 * Master key from LINGGO_KMS_KEY (32-byte hex or utf8 passphrase hashed).
 * Cloud must only store Official API secrets — never BestEffort cookies.
 */
export class EncryptedCredentialStore implements CredentialStore {
  private readonly mem = new Map<string, string>();
  private readonly key: Buffer;

  constructor(masterKey = process.env.LINGGO_KMS_KEY ?? "dev-only-change-me") {
    this.key = createHash("sha256").update(masterKey, "utf8").digest();
  }

  private id(tenantId: string, key: string): string {
    return `${tenantId}::${key}`;
  }

  private encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, enc]).toString("base64");
  }

  private decrypt(blob: string): string {
    const buf = Buffer.from(blob, "base64");
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const data = buf.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  }

  async get(tenantId: string, key: string): Promise<string | undefined> {
    const raw = this.mem.get(this.id(tenantId, key));
    if (!raw) return undefined;
    return this.decrypt(raw);
  }

  async put(tenantId: string, key: string, value: string): Promise<void> {
    assertOfficialOnlyCredential(key);
    this.mem.set(this.id(tenantId, key), this.encrypt(value));
  }

  async delete(tenantId: string, key: string): Promise<void> {
    this.mem.delete(this.id(tenantId, key));
  }
}

const BLOCKED_BEST_EFFORT = new Set([
  "ZHIHU_COOKIE",
  "XHS_COOKIE",
  "CSDN_COOKIE",
  "CNBLOGS_COOKIE",
  "JIANSHU_COOKIE",
]);

export function assertOfficialOnlyCredential(key: string): void {
  if (BLOCKED_BEST_EFFORT.has(key.toUpperCase())) {
    throw new Error(
      `Refusing to store BestEffort cookie '${key}' in cloud credential vault. Use local Runner.`,
    );
  }
}

export interface UsageEvent {
  tenantId: string;
  kind: "llm_tokens" | "official_publish" | "ingest";
  quantity: number;
  at: string;
}

/** M3b: in-memory metering stub — replace with Postgres ledger. */
export class UsageMeter {
  private readonly events: UsageEvent[] = [];
  private readonly quotas = new Map<string, { llmTokens: number; officialPublish: number }>();

  setQuota(tenantId: string, quota: { llmTokens: number; officialPublish: number }): void {
    this.quotas.set(tenantId, quota);
  }

  record(event: Omit<UsageEvent, "at">): void {
    this.events.push({ ...event, at: new Date().toISOString() });
  }

  remaining(tenantId: string): { llmTokens: number; officialPublish: number } {
    const q = this.quotas.get(tenantId) ?? { llmTokens: 100_000, officialPublish: 100 };
    const usedLlm = this.events
      .filter((e) => e.tenantId === tenantId && e.kind === "llm_tokens")
      .reduce((s, e) => s + e.quantity, 0);
    const usedPub = this.events
      .filter((e) => e.tenantId === tenantId && e.kind === "official_publish")
      .reduce((s, e) => s + e.quantity, 0);
    return {
      llmTokens: Math.max(0, q.llmTokens - usedLlm),
      officialPublish: Math.max(0, q.officialPublish - usedPub),
    };
  }

  assertCanPublish(tenantId: string): void {
    if (this.remaining(tenantId).officialPublish <= 0) {
      throw new Error(`Tenant ${tenantId} exceeded official publish quota`);
    }
  }
}

export function requireTenantId(tenantId: string | undefined | null): string {
  if (!tenantId || !tenantId.trim()) {
    throw new Error("tenant_id is required");
  }
  return tenantId;
}
