/**
 * 小红书 — login detect only (honest scope).
 *
 * Wechatsync v2 适配器在私有 submodule（ProseMirror 长文 + 反爬签名），本仓 references 不可读。
 * 公开社区多为 Playwright/CDP 点创作者中心，不符合 Linggo「扩展 thin transport + 平台 API」约定。
 *
 * Detect: GET edith.xiaohongshu.com/api/sns/web/v2/user/me → data.guest === false
 * Deliver: 未接线（不编造 X-S / 长文协议）。
 */

/** @type {import('../types.js').PlatformAdapter} */
export const xiaohongshu = {
  id: "xiaohongshu",
  name: "小红书",
  color: "#ff2442",
  loginUrl: "https://creator.xiaohongshu.com/",
  authMode: "browser",
  capabilities: ["detect"],
  hostPermissions: [
    "https://www.xiaohongshu.com/*",
    "https://creator.xiaohongshu.com/*",
    "https://edith.xiaohongshu.com/*",
  ],
  note: "可检登录；投递待社区公开 API",

  async checkAuth() {
    const res = await fetch("https://edith.xiaohongshu.com/api/sns/web/v2/user/me", {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
        Origin: "https://www.xiaohongshu.com",
        Referer: "https://www.xiaohongshu.com/",
      },
    });
    if (!res.ok) return { ok: false, error: `auth HTTP ${res.status}` };
    const data = await res.json().catch(() => null);
    const user = data?.data;
    if (!user || user.guest === true) {
      return { ok: false, error: "not logged in — open xiaohongshu.com / creator and sign in" };
    }
    const name =
      user.nickname || user.name || user.red_id || user.user_id || user.userId;
    const id = user.user_id || user.userId || user.red_id || name;
    if (!name && !id) return { ok: false, error: "not logged in" };
    return { ok: true, name: String(name || id), id: String(id || name) };
  },
};
