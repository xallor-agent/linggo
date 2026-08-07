/**
 * Browser-side MediaProvider registry. Adapters declare mediaProviderId; deliver calls runtime.
 */

import { csdnObsProvider } from "./csdn-obs.js";
import { juejinImagexProvider } from "./juejin-imagex/index.js";
import { zhihuImagesProvider } from "./zhihu-images.js";

/** @type {Map<string, import('../types.js').MediaProvider>} */
const byId = new Map([
  [zhihuImagesProvider.id, zhihuImagesProvider],
  [csdnObsProvider.id, csdnObsProvider],
  [juejinImagexProvider.id, juejinImagexProvider],
]);

/**
 * @param {string} id
 * @returns {import('../types.js').MediaProvider | null}
 */
export function getMediaProvider(id) {
  return byId.get(id) || null;
}

/** @returns {string[]} */
export function listMediaProviderIds() {
  return [...byId.keys()].sort();
}
