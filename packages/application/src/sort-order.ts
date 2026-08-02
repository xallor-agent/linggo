/** Global library list ordering (fractional / gap indexing). */

export const SORT_STEP = 1 << 20; // 1048576

export function midpointSortOrder(before: number | null, after: number | null): number {
  if (before == null && after == null) return SORT_STEP;
  if (before == null) return after! - SORT_STEP;
  if (after == null) return before + SORT_STEP;
  const mid = Math.floor((before + after) / 2);
  if (mid <= before || mid >= after) {
    throw new Error("sort_order gap exhausted");
  }
  return mid;
}

/** Next append position at the end of a tenant's library. */
export function nextAppendSortOrder(maxExisting: number | null | undefined): number {
  const max = maxExisting ?? 0;
  return max > 0 ? max + SORT_STEP : SORT_STEP;
}
