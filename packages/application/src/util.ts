import { createHash } from "node:crypto";
import type { PublishJobStatus } from "@linggo/core";

export const MAX_PUBLISH_ATTEMPTS = 5;
export const DEFAULT_BACKOFF_MS = 5_000;

export function now(): string {
  return new Date().toISOString();
}

export function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** Legacy DB rows used `queued`; migration rewrites to `pending`. */
export function asPublishStatus(status: string): PublishJobStatus {
  return status as PublishJobStatus;
}
