/**
 * Discover a reachable Linggo API base for the extension SW.
 * Pure helpers — inject fetch for unit tests.
 */

export const DEFAULT_API_CANDIDATES = Object.freeze([
  "http://127.0.0.1:3000",
  "http://localhost:3000",
]);

/**
 * @param {string} base
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<object>}
 */
export async function probeLinggoStatus(base, fetchImpl = globalThis.fetch) {
  const normalized = String(base || "").replace(/\/$/, "");
  if (!normalized) throw new Error("empty api base");
  const url = `${normalized}/api/extension/status`;
  let res;
  try {
    res = await fetchImpl(url, { method: "GET" });
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new Error(`${normalized} 无响应（${why}）`);
  }
  if (!res.ok) {
    throw new Error(`${normalized} HTTP ${res.status}`);
  }
  return res.json().catch(() => ({}));
}

/**
 * @param {{
 *   saved?: string | null,
 *   candidates?: string[],
 *   forceDiscover?: boolean,
 *   fetchImpl?: typeof fetch,
 * }} [opts]
 * @returns {Promise<string>} normalized winning base
 */
export async function discoverLinggoApiBase(opts = {}) {
  const candidates = opts.candidates?.length
    ? opts.candidates
    : [...DEFAULT_API_CANDIDATES];
  const saved = (opts.saved || candidates[0] || "").replace(/\/$/, "");
  const ordered = [
    saved,
    ...candidates.map((c) => c.replace(/\/$/, "")).filter((c) => c && c !== saved),
  ];
  const list = opts.forceDiscover === false ? [saved] : ordered;
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  /** @type {string[]} */
  const errors = [];

  for (const candidate of list) {
    try {
      await probeLinggoStatus(candidate, fetchImpl);
      return candidate;
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  throw new Error(
    `无法连接 Linggo（已试 ${list.join("、")}）。${errors.join("；")}。请先确保 pnpm dev 的 API(:3000) 在运行，再点刷新。`,
  );
}
