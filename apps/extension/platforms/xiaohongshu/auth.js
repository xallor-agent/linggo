/**
 * 小红书登录探测 — edith user/me (private endpoint; detect-only).
 */

export const XHS_HOME = "https://www.xiaohongshu.com/";
export const XHS_ME_URL = "https://edith.xiaohongshu.com/api/sns/web/v2/user/me";

const SETUP = {
  setupUrl: "https://creator.xiaohongshu.com/",
  actionLabel: "打开小红书",
};

/**
 * @param {{ status: number, json: any, networkError?: boolean, contentType?: string }} input
 * @returns {import('../types.js').AuthResult}
 */
export function interpretXiaohongshuMeResponse(input) {
  if (input.networkError) {
    return {
      ok: false,
      code: "probe_network",
      error: "小红书探测超时或网络失败，请检查网络后重试",
      ...SETUP,
    };
  }
  const { status, json } = input;
  if (status === 401) {
    return { ok: false, error: "not logged in — open xiaohongshu.com / creator and sign in" };
  }
  if (status === 403) {
    return {
      ok: false,
      code: "probe_blocked",
      error: "小红书探测被拦截，请打开小红书/创作者中心后刷新侧栏",
      ...SETUP,
    };
  }
  if (status < 200 || status >= 300) {
    // HTML challenge / odd status — prefer blocked over fake need_login
    if (status === 302 || status === 0) {
      return {
        ok: false,
        code: "probe_blocked",
        error: "小红书探测异常，请打开平台页后刷新",
        ...SETUP,
      };
    }
    return { ok: false, error: `auth HTTP ${status}` };
  }
  const user = json?.data;
  if (!user || user.guest === true) {
    return { ok: false, error: "not logged in — open xiaohongshu.com / creator and sign in" };
  }
  const name = user.nickname || user.name || user.red_id || user.user_id || user.userId;
  const id = user.user_id || user.userId || user.red_id || name;
  if (!name && !id) return { ok: false, error: "not logged in" };
  return { ok: true, name: String(name || id), id: String(id || name) };
}

/** @returns {Promise<import('../types.js').AuthResult>} */
export async function checkXiaohongshuAuth() {
  try {
    const res = await fetch(XHS_ME_URL, {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
        Origin: "https://www.xiaohongshu.com",
        Referer: "https://www.xiaohongshu.com/",
      },
    });
    const json = await res.json().catch(() => null);
    return interpretXiaohongshuMeResponse({ status: res.status, json });
  } catch {
    return interpretXiaohongshuMeResponse({ status: 0, json: null, networkError: true });
  }
}
