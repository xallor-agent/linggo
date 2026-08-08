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
  note: "服务端凭证：在 Linggo 设置配置 AppID/Secret；扩展不读浏览器公众号登录",
};
