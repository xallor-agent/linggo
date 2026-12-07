/**
 * 小红书 — login detect only (honest scope).
 *
 * Wechatsync v2 适配器在私有 submodule（ProseMirror 长文 + 反爬签名），本仓 references 不可读。
 * edith user/me 为 private endpoint：仅登录检测，无投递依赖，可能无预警失效。
 *
 * Detect: GET edith.xiaohongshu.com/api/sns/web/v2/user/me → data.guest === false
 * Deliver: 未接线（不编造 X-S / 长文协议）。
 */

import { checkXiaohongshuAuth } from "./auth.js";

/** @type {import('../types.js').PlatformAdapter} */
export const xiaohongshu = {
  id: "xiaohongshu",
  name: "小红书",
  color: "#ff2442",
  loginUrl: "https://www.xiaohongshu.com/",
  authMode: "browser",
  capabilities: ["detect"],
  hostPermissions: [
    "https://www.xiaohongshu.com/*",
    "https://creator.xiaohongshu.com/*",
    "https://edith.xiaohongshu.com/*",
  ],
  note: "仅检测主站登录，不能代表创作后台；投递未接线（社区长文适配器私有：ProseMirror+签名）",

  async checkAuth() {
    return checkXiaohongshuAuth();
  },
};
