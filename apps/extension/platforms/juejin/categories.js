/**
 * Juejin category list hook (J4) — clean-room from community query_category_briefs.
 * Mapping UI / claim fill is taxonomy T2 (paste IDs); this is the list API only.
 */

import { fetchJsonWithCreds } from "../shared/probe.js";
import { juejinApiUrl } from "./constants.js";
import { juejinHeaders } from "./write.js";

/**
 * @typedef {{ id: string, name: string }} JuejinCategoryBrief
 */

/**
 * Parse tag_api/v1/query_category_briefs JSON → { id, name }[].
 * @param {unknown} json
 * @returns {JuejinCategoryBrief[]}
 */
export function parseJuejinCategoryBriefs(json) {
  if (!json || typeof json !== "object") return [];
  const body = /** @type {{ err_no?: unknown, data?: unknown }} */ (json);
  if (body.err_no != null && Number(body.err_no) !== 0) return [];
  const data = body.data;
  if (!Array.isArray(data)) return [];
  /** @type {JuejinCategoryBrief[]} */
  const out = [];
  for (const row of data) {
    if (!row || typeof row !== "object") continue;
    const r = /** @type {{ category_id?: unknown, category_name?: unknown }} */ (row);
    const id = r.category_id != null ? String(r.category_id).trim() : "";
    const name = r.category_name != null ? String(r.category_name).trim() : "";
    if (!id) continue;
    out.push({ id, name: name || id });
  }
  return out;
}

/** Includes aid=2608 (via juejinApiUrl). */
export const JUEJIN_CATEGORY_BRIEFS_URL = juejinApiUrl("/tag_api/v1/query_category_briefs");

/**
 * List juejin article categories (logged-in browser session).
 * @returns {Promise<JuejinCategoryBrief[]>}
 */
export async function listJuejinCategories() {
  const { ok, json, status } = await fetchJsonWithCreds(
    juejinApiUrl("/tag_api/v1/query_category_briefs"),
    {
      headers: juejinHeaders(),
    },
  );
  if (!ok) {
    throw new Error(`掘金分类列表失败（HTTP ${status}）`);
  }
  return parseJuejinCategoryBriefs(json);
}
