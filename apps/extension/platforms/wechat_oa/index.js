/**
 * WeChat OA — Official server credentials on Linggo (ADR-0002).
 * Extension does not read browser mp.weixin cookies or call internal MP endpoints.
 */

/** @type {import('../types.js').PlatformAdapter} */
export const wechatOa = {
  id: "wechat_oa",
  name: "公众号",
  color: "#07c160",
  loginUrl: "https://mp.weixin.qq.com/",
  authMode: "server",
  capabilities: [],
  hostPermissions: [],
  credentialConfig: "wechat",
  note: "官方 API 凭证；当前版本尚未接通公众号投递",
};
