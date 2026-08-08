import type { ApplicationService } from "./application-service.js";
import { now } from "./util.js";

/** How BestEffort platforms (e.g. Zhihu via extension) should finish a job. */
export type BestEffortDelivery = "draft" | "publish";

export type AppSettings = {
  /** draft = 只写入平台编辑区/草稿箱；publish = 扩展直接发布上线 */
  bestEffortDelivery: BestEffortDelivery;
};

const KEY_DELIVERY = "best_effort_delivery";

function parseDelivery(raw: string | null | undefined): BestEffortDelivery {
  return raw === "draft" ? "draft" : "publish";
}

export function getAppSettings(svc: ApplicationService): AppSettings {
  const row = svc.db.get<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = ? LIMIT 1",
    [KEY_DELIVERY],
  );
  return { bestEffortDelivery: parseDelivery(row?.value) };
}

export function updateAppSettings(
  svc: ApplicationService,
  patch: Partial<AppSettings>,
): AppSettings {
  const current = getAppSettings(svc);
  const next: AppSettings = {
    bestEffortDelivery:
      patch.bestEffortDelivery !== undefined
        ? parseDelivery(patch.bestEffortDelivery)
        : current.bestEffortDelivery,
  };
  const ts = now();
  svc.db.run(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [KEY_DELIVERY, next.bestEffortDelivery, ts],
  );
  // Drop retired auto-retry key if present (no more BestEffort outbox re-queue).
  svc.db.run("DELETE FROM app_settings WHERE key = ?", ["best_effort_auto_retry"]);
  return next;
}
