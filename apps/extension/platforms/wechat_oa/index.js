/**
 * WeChat OA — server-side credentials on Linggo; no browser cookie probe.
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
  note: "服务端凭证",
};
