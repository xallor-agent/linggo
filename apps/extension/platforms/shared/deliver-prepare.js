import { executionContext } from '../../local/context.js';
/**
 * Shared deliver prelude: MediaProvider materialize + warnings pack.
 * Adapters with mediaProviderId should call prepareDeliverMedia — do not re-inline applyMediaProvider.
 */

import { applyMediaProvider } from "../media/apply.js";

/**
 * @param {{ mediaProviderId?: string }} adapter
 * @param {{ markdown?: string, html?: string }} input
 * @returns {Promise<{ markdown?: string, html?: string, warnings: string[] }>}
 */
export async function prepareDeliverMedia(adapter, input) {
  const result = await applyMediaProvider(adapter?.mediaProviderId, input);
  if (executionContext() && result.warnings?.length) throw new Error("素材上传未完成：" + result.warnings.join("；"));
  return result;
}

/**
 * Omit empty warnings from DeliverResult (contract: undefined when none).
 * @param {...(string[] | undefined | null)} arrays
 * @returns {string[] | undefined}
 */
export function packDeliverWarnings(...arrays) {
  /** @type {string[]} */
  const out = [];
  for (const arr of arrays) {
    if (!Array.isArray(arr)) continue;
    for (const w of arr) {
      const s = String(w || "").trim();
      if (s) out.push(s);
    }
  }
  return out.length ? out : undefined;
}
