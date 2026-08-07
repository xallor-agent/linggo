/** Shared cnblogs constants / product copy. */

export const CNBLOGS_SETUP_URL = "https://i.cnblogs.com";
export const CNBLOGS_EXTENSIONS_URL = "chrome://extensions/";
export const CNBLOGS_MSG_BLOG_NOT_OPENED =
  "当前账号还没有开通博客园博客。请前往 https://i.cnblogs.com 申请开通，开通完成后再重试。";
export const CNBLOGS_MSG_DNR_MISSING =
  "扩展请求头规则未生效，请到 chrome://extensions 重新加载「Linggo 发布助手」后重试";
export const CNBLOGS_MSG_NEED_LOGIN = "未登录或登录已过期，请重新登录博客园";

/**
 * Identifiable non-empty probe title (empty title may only say「标题不能为空」).
 * Prefix lets users spot leftover probe drafts if DELETE fails.
 */
export const CNBLOGS_BLOG_PROBE_TITLE = "[Linggo] 写探测 ·";

/** Community markdown editor id used by the posts API. */
export const CNBLOGS_USING_EDITOR_ID = 5;

/** Sidebar write-gate budget — hang → inconclusive instead of endless「检测中」. */
export const CNBLOGS_WRITE_GATE_TIMEOUT_MS = 10_000;

/** Domains community tries for XSRF-TOKEN via cookies.getAll({ domain, name }). */
export const CNBLOGS_XSRF_DOMAINS = Object.freeze([
  "i.cnblogs.com",
  ".cnblogs.com",
  "cnblogs.com",
]);
