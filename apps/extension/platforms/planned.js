/**
 * Planned platforms — UI placeholders until a detector/deliver adapter exists.
 * Promote one by moving it to `platforms/<id>/index.js` and registering it.
 */

/** @type {import('./types.js').PlatformAdapter[]} */
export const planned = [
  {
    id: "toutiao",
    name: "头条号",
    color: "#ed4040",
    loginUrl: "https://mp.toutiao.com/",
    authMode: "none",
    capabilities: [],
    hostPermissions: [],
  },
  {
    id: "bilibili",
    name: "哔哩哔哩",
    color: "#fb7299",
    loginUrl: "https://passport.bilibili.com/login",
    authMode: "none",
    capabilities: [],
    hostPermissions: [],
  },
];
