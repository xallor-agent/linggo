/** 小红书：读取主站首页登录入口与自身账号状态；Creator 投递未接线。 */

import { checkXiaohongshuAuth } from "./auth.js";

/** @type {import('../types.js').PlatformAdapter} */
export const xiaohongshu = {
  id: "xiaohongshu",
  name: "小红书",
  color: "#ff2442",
  loginUrl: "https://www.xiaohongshu.com/explore",
  authMode: "browser",
  capabilities: ["detect"],
  hostPermissions: [
    "https://www.xiaohongshu.com/*",
    "https://creator.xiaohongshu.com/*",
    "https://edith.xiaohongshu.com/*",
  ],
  note: "仅检测主站登录，不能代表创作后台；投递未接线（社区长文适配器私有：ProseMirror+签名）",

  async checkIdentity() {
    return checkXiaohongshuAuth();
  },
  async checkAuth() {
    return checkXiaohongshuAuth();
  },
};
