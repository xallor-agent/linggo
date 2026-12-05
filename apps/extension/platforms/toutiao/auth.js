/**
 * 头条号登录探测 — mp get_media_info（社区公开探测形状；detect-only）。
 */

export const TOUTIAO_HOME = "https://mp.toutiao.com/";
export const TOUTIAO_MEDIA_INFO_URL = "https://mp.toutiao.com/mp/agw/media/get_media_info";

const SETUP = {
  setupUrl: TOUTIAO_HOME,
  actionLabel: "打开头条号",
};

/**
 * Priority:
 *   200 + user → ok
 *   401 / login redirect / no user → need_login (no code)
 *   403 / HTML challenge → probe_blocked
 *   timeout / network → probe_network
 * Never: blanket catch → need_login; cookie alone → ok
 *
 * @param {{ status: number, json: any, bodyText?: string, networkError?: boolean }} input
 * @returns {import('../types.js').AuthResult}
 */
export function interpretToutiaoMediaInfoResponse(input) {
  if (input.networkError) {
    return {
      ok: false,
      code: "probe_network",
      error: "头条号探测超时或网络失败，请检查网络后重试",
      ...SETUP,
    };
  }
  const { status, json, bodyText } = input;
  if (status === 401) {
    return { ok: false, error: "not logged in — open mp.toutiao.com and sign in" };
  }
  if (status === 403) {
    return {
      ok: false,
      code: "probe_blocked",
      error: "头条号探测被拦截，请打开头条号后台后刷新侧栏",
      ...SETUP,
    };
  }
  if (status === 302 || status === 301) {
    return { ok: false, error: "not logged in — open mp.toutiao.com and sign in" };
  }
  if (status < 200 || status >= 300) {
    const text = String(bodyText || "");
    if (/<!doctype html|<html/i.test(text) || /captcha|challenge/i.test(text)) {
      return {
        ok: false,
        code: "probe_blocked",
        error: "头条号探测返回挑战页，请打开后台后刷新",
        ...SETUP,
      };
    }
    return {
      ok: false,
      code: "probe_blocked",
      error: `头条号探测异常 HTTP ${status}`,
      ...SETUP,
    };
  }

  // 200 — HTML challenge disguised as OK
  const text = String(bodyText || "");
  if (!json && /<!doctype html|<html/i.test(text)) {
    return {
      ok: false,
      code: "probe_blocked",
      error: "头条号探测返回挑战页，请打开后台后刷新",
      ...SETUP,
    };
  }

  // 200 — require user identity
  const user = json?.data?.user || json?.user;
  const name = user?.screen_name || user?.name || user?.media_name;
  const id = user?.id || user?.user_id || user?.media_id;
  if (!user || (!name && !id)) {
    return { ok: false, error: "not logged in — open mp.toutiao.com and sign in" };
  }
  return { ok: true, name: String(name || id), id: String(id || name) };
}

/** @returns {Promise<import('../types.js').AuthResult>} */
export async function checkToutiaoAuth() {
  try {
    const res = await fetch(TOUTIAO_MEDIA_INFO_URL, {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      return interpretToutiaoMediaInfoResponse({
        status: res.status,
        json: null,
        bodyText: text,
      });
    }
    return interpretToutiaoMediaInfoResponse({
      status: res.status,
      json,
      bodyText: text,
    });
  } catch {
    return interpretToutiaoMediaInfoResponse({ status: 0, json: null, networkError: true });
  }
}

export async function checkToutiaoIdentity() {
 const res=await fetch(TOUTIAO_MEDIA_INFO_URL,{credentials:'include',headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
 const json=await res.json();const user=json?.data?.user||json?.user;
 const id=user?.id||user?.user_id||user?.media_id;
 if(!res.ok||!id)return {ok:false,error:'无法核实头条号账号 ID'};
 return {ok:true,id:String(id),name:String(user.screen_name||user.name||user.media_name||id)};
}
