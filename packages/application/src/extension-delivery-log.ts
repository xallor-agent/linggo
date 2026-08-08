import fs from "node:fs";
import path from "node:path";

/** JSONL sink under repo data/ — readable by agents after a local re-deliver. */
export function resolveExtensionDeliveryLogPath(dbPath?: string): string {
  const root =
    process.env.LINGGO_DELIVERY_LOG_PATH ||
    (dbPath
      ? path.join(path.dirname(dbPath), "extension-delivery.log")
      : path.resolve("data", "extension-delivery.log"));
  return root;
}

export type ExtensionDeliveryLogEntry = {
  t?: string;
  stage: string;
  [key: string]: unknown;
};

/**
 * Append sanitized entries as JSONL. Never throws to callers (observability only).
 */
export function appendExtensionDeliveryLog(
  entries: ExtensionDeliveryLogEntry[],
  opts?: { dbPath?: string; source?: string },
): { ok: boolean; path: string; wrote: number } {
  const file = resolveExtensionDeliveryLogPath(opts?.dbPath);
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return { ok: true, path: file, wrote: 0 };

  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const lines = list.map((raw) => {
      const stage = String(raw?.stage || "unknown");
      const t = typeof raw?.t === "string" ? raw.t : new Date().toISOString();
      const { stage: _s, t: _t, ...rest } = raw || { stage };
      return JSON.stringify({
        t,
        stage,
        source: opts?.source || "server",
        ...rest,
      });
    });
    fs.appendFileSync(file, `${lines.join("\n")}\n`, "utf8");
    return { ok: true, path: file, wrote: lines.length };
  } catch (err) {
    console.warn("[linggo-delivery-log] append failed", err);
    return { ok: false, path: file, wrote: 0 };
  }
}
