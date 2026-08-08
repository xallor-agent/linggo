/** Juejin API / write error product copy. */

/**
 * Prefer platform err_msg; never use stack traces as primary copy.
 * @param {unknown} json
 * @param {string} [text]
 * @param {number} [status]
 * @returns {string | null}
 */
export function parseJuejinApiError(json, text, status) {
  if (json && typeof json === "object") {
    const msg = /** @type {{ err_msg?: unknown, err_no?: unknown }} */ (json).err_msg;
    if (typeof msg === "string" && msg.trim()) return msg.trim();
  }
  const snippet = String(text || "").trim().slice(0, 160);
  if (snippet && !snippet.startsWith("{") && !snippet.startsWith("<")) return snippet;
  if (status) return `掘金接口失败（HTTP ${status}）`;
  return null;
}

/**
 * Product-facing write/publish error. Includes draft editor URL when available.
 * Account-restriction / rate-limit must not be wrapped as「补全分类/标签」.
 * @param {{ status?: number, json?: unknown, text?: string, draftUrl?: string, phase?: 'create' | 'publish' }} opts
 */
export function formatJuejinWriteError(opts) {
  const phase = opts.phase || "create";
  const apiMsg = parseJuejinApiError(opts.json, opts.text, opts.status);
  let base = apiMsg;
  if (!base) {
    base =
      phase === "publish"
        ? "掘金发布失败"
        : "掘金创建草稿失败";
  }
  if (!opts.draftUrl) return base;

  // Platform soft-ban / rate limit — keep draft link, do not suggest taxonomy.
  if (/受到限制|暂时无法发布|操作过于频繁|请求过于频繁|频率/i.test(base)) {
    return `${base}（草稿已创建：${opts.draftUrl}）`;
  }
  return `${base}（草稿已创建，可打开 ${opts.draftUrl} 补全分类/标签后发布）`;
}
