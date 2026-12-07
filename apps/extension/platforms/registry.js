/**
 * Single source of truth for extension platforms.
 *
 * Order = sidebar order. Bridge heartbeat / deliver only use adapters
 * that are deliverable (draft|publish features + deliver fn).
 */

import { zhihu } from "./zhihu/index.js";
import { csdn } from "./csdn/index.js";
import { juejin } from "./juejin/index.js";
import { jianshu } from "./jianshu/index.js";
import { cnblogs } from "./cnblogs/index.js";
import { xiaohongshu } from "./xiaohongshu/index.js";
import { toutiao } from "./toutiao/index.js";
import { wechatOa } from "./wechat_oa/index.js";
import { planned } from "./planned.js";
import { authResultToUiState } from "./shared/auth-ui.js";
import { getPlatformFeatures, isDeliverableAdapter } from "./shared/capabilities.js";
import { ensureTransportSpec } from "./shared/transport.js";

/** @type {import('./types.js').PlatformAdapter[]} */
export const PLATFORMS = [
  zhihu,
  csdn,
  juejin,
  jianshu,
  cnblogs,
  xiaohongshu,
  toutiao,
  wechatOa,
  ...planned,
];

const byId = new Map(PLATFORMS.map((p) => [p.id, p]));

/** @param {string} id */
export function getPlatform(id) {
  return byId.get(id) || null;
}

/** Platforms the SW may claim+deliver for. */
export function deliverablePlatformIds() {
  return PLATFORMS.filter((p) => isDeliverableAdapter(p)).map((p) => p.id);
}

/** UI-safe meta (no functions) for the side panel. */
export function listUiMeta() {
  return PLATFORMS.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    loginUrl: p.loginUrl,
    authMode: p.authMode,
    credentialConfig: p.credentialConfig,
    capabilities: [...p.capabilities],
    features: getPlatformFeatures(p),
    note: p.note,
  }));
}

/**
 * Install declarative transports for every adapter that declares transportSpecId.
 * @returns {Promise<void>}
 */
export async function ensureAllTransports() {
  await Promise.all(
    PLATFORMS.map(async (p) => {
      if (!p.transportSpecId) return;
      try {
        await ensureTransportSpec(p.transportSpecId);
      } catch (err) {
        console.warn(`[linggo-ext] ensureTransport ${p.id}`, err);
      }
    }),
  );
}

/**
 * Probe one platform into a sidebar UiPlatformState (SW maps AuthResult — popup must not).
 * @param {string} platformId
 * @returns {Promise<import('./types.js').UiPlatformState>}
 */
export async function checkPlatformAuth(platformId) {
  const p = getPlatform(platformId);
  if (!p) return { kind: "unchecked", error: `unknown platform ${platformId}` };
  if (p.authMode === "server") {
    return { kind: "server", detail: p.note || "服务端配置" };
  }
  if (p.authMode !== "browser" || typeof p.checkAuth !== "function") {
    return { kind: "unchecked" };
  }
  try {
    return authResultToUiState(await p.checkAuth());
  } catch (err) {
    return {
      kind: "need_login",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Probe every registered platform into sidebar states.
 * @returns {Promise<Record<string, import('./types.js').UiPlatformState>>}
 */
export async function checkAllAuth() {
  /** @type {Record<string, import('./types.js').UiPlatformState>} */
  const states = {};

  await Promise.all(
    PLATFORMS.map(async (p) => {
      states[p.id] = await checkPlatformAuth(p.id);
    }),
  );

  return states;
}

/** Flatten host permissions declared by adapters (for docs / audits). */
export function collectHostPermissions() {
  const set = new Set();
  for (const p of PLATFORMS) {
    for (const h of p.hostPermissions || []) set.add(h);
  }
  return [...set].sort();
}
