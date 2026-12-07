/**
 * 小红书登录探测 — edith user/me (private endpoint; detect-only).
 */

export const XHS_HOME = "https://www.xiaohongshu.com/";
export const XHS_ME_URL = "https://edith.xiaohongshu.com/api/sns/web/v2/user/me";

const SETUP = {
  setupUrl: XHS_HOME,
  actionLabel: "打开小红书主站",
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
  const blocked = error => ({ok:false,code:'probe_blocked',error,...SETUP});
  const loggedOut = () => ({ok:false,error:'小红书主站会话未登录；创作后台登录不能代替主站会话'});
  if(status===401)return loggedOut();
  if(status<200||status>=300)return blocked('小红书主站检测未成功，请打开主站后重试');
  if(!json||typeof json!=='object'||json.success===false||(typeof json.code==='number'&&json.code!==0))return blocked('小红书主站未返回有效账号信息，不能据此判断创作后台是否登录');
  const user=json.data;
  if(!user||typeof user!=='object'||Array.isArray(user))return blocked('小红书主站响应缺少账号信息');
  if(user.guest===true)return loggedOut();
  const id=user.user_id||user.userId||user.red_id;
  if((typeof id!=='string'&&typeof id!=='number')||!String(id).trim())return blocked('小红书主站响应缺少稳定账号标识');
  return {ok:true,id:String(id),name:String(user.nickname||user.name||id)};

}

/** @returns {Promise<import('../types.js').AuthResult>} */
export async function checkXiaohongshuAuth() {
  try {
    const res = await fetch(XHS_ME_URL, {
      method: "GET",
      credentials: "include",
      signal: AbortSignal.timeout(10000),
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
