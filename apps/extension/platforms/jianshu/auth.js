/**
 * 简书登录探测 — settings 主探针 + notebooks 次探针；cookie 仅软信号。
 * checkAuth 可返回 probe_*；deliver 用 assertJianshuSession fail-closed（见 index.js）。
 */

import { cookiePresent } from "../shared/probe.js";

export const JIANSHU_HOME = "https://www.jianshu.com/";
export const JIANSHU_SETTINGS_URL = "https://www.jianshu.com/settings/basic.json";
export const JIANSHU_NOTEBOOKS_URL = "https://www.jianshu.com/author/notebooks";

const SETUP = {
  setupUrl: JIANSHU_HOME,
  actionLabel: "打开简书",
};

/**
 * @param {{ status: number, json: any, networkError?: boolean }} input
 * @returns {import('../types.js').AuthResult | null}  null = undecided (try next probe)
 */
export function interpretJianshuSettingsResponse(input) {
  if (input.networkError) {
    return {
      ok: false,
      code: "probe_network",
      error: "简书探测超时或网络失败，请检查网络后重试",
      ...SETUP,
    };
  }
  const { status, json } = input;
  if (status === 401) {
    return { ok: false, error: "not logged in — open jianshu.com and sign in" };
  }
  if (status === 403) {
    return {
      ok: false,
      code: "probe_blocked",
      error: "简书探测被拦截，请打开简书页面后刷新侧栏（公司网/WAF 常见）",
      ...SETUP,
    };
  }
  if (status < 200 || status >= 300) return null;
  const nickname = json?.data?.nickname;
  if (!nickname) {
    // Empty nick on 200 — do not ok; caller may try notebooks.
    return null;
  }
  const avatar = String(json?.data?.avatar || "");
  const uid = avatar.split("/")[5] || nickname;
  return { ok: true, name: String(nickname), id: String(uid) };
}

/**
 * Elevate only when ≥1 notebook has id. Empty [] never ok.
 * @param {{ status: number, json: any, networkError?: boolean }} input
 * @returns {import('../types.js').AuthResult | null}
 */
export function interpretJianshuNotebooksResponse(input) {
  if (input.networkError) {
    return {
      ok: false,
      code: "probe_network",
      error: "简书文集列表探测超时或网络失败",
      ...SETUP,
    };
  }
  const { status, json } = input;
  if (status === 401) {
    return { ok: false, error: "not logged in — open jianshu.com and sign in" };
  }
  if (status === 403) {
    return {
      ok: false,
      code: "probe_blocked",
      error: "简书文集探测被拦截，请打开简书后刷新",
      ...SETUP,
    };
  }
  if (status < 200 || status >= 300) return null;
  if (!Array.isArray(json)) return null;
  const first = json.find((n) => n && n.id != null && String(n.id).trim());
  if (!first) return null;
  const name = String(first.name || first.title || first.id);
  return { ok: true, name, id: String(first.id) };
}

/** Soft cookie — never alone implies ok. */
export async function jianshuSessionCookiePresent() {
  const c = await cookiePresent({
    urls: [JIANSHU_HOME, "https://www.jianshu.com"],
    names: ["remember_user_token", "session", "_session_id", "user_session"],
  });
  return Boolean(c?.value);
}

/**
 * @param {{ status: number, json: any } | { networkError: true }} outcome
 * @param {{ blocked: boolean, network: boolean, needLogin: boolean }} acc
 * @param {(input: any) => import('../types.js').AuthResult | null} interpret
 */
function foldProbe(outcome, acc, interpret) {
  if ("networkError" in outcome && outcome.networkError) {
    acc.network = true;
    return null;
  }
  const decided = interpret(outcome);
  if (decided?.ok) return decided;
  if (decided?.code === "probe_blocked") acc.blocked = true;
  else if (decided?.code === "probe_network") acc.network = true;
  else if (decided && !decided.ok && !decided.code) acc.needLogin = true;
  return null;
}

/**
 * Sidebar: settings → notebooks → soft cookie for 403 confidence.
 * @returns {Promise<import('../types.js').AuthResult>}
 */
export async function checkJianshuAuth() {
  /** @type {{ blocked: boolean, network: boolean, needLogin: boolean }} */
  const acc = { blocked: false, network: false, needLogin: false };

  try {
    const res = await fetch(JIANSHU_SETTINGS_URL, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const json = await res.json().catch(() => null);
    const ok = foldProbe({ status: res.status, json }, acc, interpretJianshuSettingsResponse);
    if (ok) return ok;
  } catch {
    acc.network = true;
  }

  try {
    const res = await fetch(JIANSHU_NOTEBOOKS_URL, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const json = await res.json().catch(() => null);
    const ok = foldProbe({ status: res.status, json }, acc, interpretJianshuNotebooksResponse);
    if (ok) return ok;
  } catch {
    acc.network = true;
  }

  if (acc.blocked) {
    const cookie = await jianshuSessionCookiePresent();
    return {
      ok: false,
      code: "probe_blocked",
      error: cookie
        ? "简书探测被拦截（浏览器可能仍登录），请打开简书页面或换网络后刷新侧栏"
        : "简书探测被拦截，请打开简书页面后刷新侧栏",
      ...SETUP,
    };
  }

  if (acc.network) {
    return {
      ok: false,
      code: "probe_network",
      error: "简书探测超时或网络失败，请检查网络后重试",
      ...SETUP,
    };
  }

  return { ok: false, error: "not logged in — open jianshu.com and sign in" };
}

/**
 * Deliver session fail-closed: probe_* / missing identity → throw.
 * @returns {Promise<import('../types.js').AuthResult>}
 */
export async function assertJianshuSession() {
  const auth = await checkJianshuAuth();
  if (auth.ok) return auth;
  if (auth.code === "probe_blocked") {
    throw new Error(auth.error || "简书探测被拦截，无法投递");
  }
  if (auth.code === "probe_network") {
    throw new Error(auth.error || "简书网络异常，无法投递");
  }
  throw new Error(auth.error || "简书未登录");
}

/** Stable identity from the existing settings endpoint; never a notebook id or nickname. */
export async function checkJianshuIdentity() {
 const res=await fetch(JIANSHU_SETTINGS_URL,{credentials:'include',headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
 const json=await res.json();if(!res.ok)return {ok:false,error:'简书身份读取失败'};
 const data=json?.data;const avatar=String(data?.avatar||'');
 const id=data?.id||data?.user_id||avatar.match(/\/users\/upload_avatars\/(\d+)\//)?.[1];
 if(!id)return {ok:false,error:'无法核实简书账号 ID'};
 return {ok:true,id:String(id),name:String(data?.nickname||id)};
}
