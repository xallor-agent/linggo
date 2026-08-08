/**
 * Shared probe helpers for BestEffort platform adapters.
 * Pass platform-specific URLs / cookie names / headers — keep auth rules in each adapter.
 */

/** Default budget for deliver-path network calls (sidebar probes may omit timeout). */
export const DELIVER_FETCH_TIMEOUT_MS = 20_000;

/**
 * @param {RequestInit & { timeoutMs?: number, headers?: Record<string, string> }} options
 * @returns {RequestInit}
 */
function withOptionalTimeout(options = {}) {
  const { timeoutMs, signal, ...rest } = options;
  /** @type {RequestInit} */
  const init = { ...rest };
  if (signal) init.signal = signal;
  else if (timeoutMs && typeof AbortSignal !== "undefined" && AbortSignal.timeout) {
    init.signal = AbortSignal.timeout(timeoutMs);
  }
  return init;
}

/**
 * @param {string} url
 * @param {RequestInit & { headers?: Record<string, string>, timeoutMs?: number }} [options]
 * @returns {Promise<{ ok: boolean, status: number, json: any, text: string, res: Response }>}
 */
export async function fetchJsonWithCreds(url, options = {}) {
  const res = await fetch(url, {
    method: "GET",
    credentials: "include",
    ...withOptionalTimeout(options),
    headers: {
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json, text, res };
}

/**
 * @param {string} url
 * @param {RequestInit & { headers?: Record<string, string>, timeoutMs?: number }} [options]
 * @returns {Promise<{ ok: boolean, status: number, text: string, res: Response }>}
 */
export async function fetchTextWithCreds(url, options = {}) {
  const res = await fetch(url, {
    method: "GET",
    credentials: "include",
    ...withOptionalTimeout(options),
    headers: {
      Accept: "text/html,*/*",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text, res };
}

/**
 * First matching cookie across urls × names, or null.
 * @param {{ urls: string[], names: string[] }} input
 * @returns {Promise<{ name: string, value: string } | null>}
 */
export async function cookiePresent(input) {
  if (typeof chrome === "undefined" || !chrome.cookies?.get) return null;
  const { urls, names } = input;
  for (const url of urls) {
    for (const name of names) {
      try {
        const c = await chrome.cookies.get({ url, name });
        if (c?.value) return c;
      } catch {
        /* try next */
      }
    }
  }
  return null;
}

/**
 * Decoded cookie value, or null.
 * @param {{ urls: string[], names: string[] }} input
 */
export async function cookieValue(input) {
  const c = await cookiePresent(input);
  if (!c?.value) return null;
  try {
    return decodeURIComponent(c.value).trim() || null;
  } catch {
    return String(c.value).trim() || null;
  }
}

/**
 * First human-looking label (skips blanks; optionally skips pure digits).
 * @param {unknown[]} candidates
 * @param {{ allowNumeric?: boolean }} [opts]
 */
export function pickHumanLabel(candidates, opts = {}) {
  const allowNumeric = Boolean(opts.allowNumeric);
  for (const raw of candidates) {
    const s = String(raw ?? "").trim();
    if (!s || s === "null" || s === "undefined") continue;
    if (!allowNumeric && /^\d+$/.test(s)) continue;
    return s;
  }
  return "";
}
