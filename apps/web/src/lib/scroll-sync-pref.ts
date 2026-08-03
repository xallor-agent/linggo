/**
 * Scroll-sync preference helpers (settings toggle + workbench gate).
 * Pure — easy to unit-test without React / Vditor.
 */

/** Missing / invalid prefs → sync ON (product default). */
export function resolveScrollSyncPref(value: unknown): boolean {
  return typeof value === "boolean" ? value : true;
}

/**
 * Whether the dual-pane binder should be attached right now.
 * Pref alone is not enough: panel must be open and document must be ready.
 */
export function isScrollSyncActive(opts: {
  scrollSync: boolean;
  platformPanelOpen: boolean;
  awaitingLibrary: boolean;
}): boolean {
  return opts.scrollSync && opts.platformPanelOpen && !opts.awaitingLibrary;
}
