/**
 * Toutiao constants — draft from Wechatsync tutorial; publish from live mp capture 2026-08-08.
 */

export const TOUTIAO_HOME = "https://mp.toutiao.com/";
/** Live editor uses profile_v4; pgc_id query still opens the article. */
export const TOUTIAO_PUBLISH_PAGE = "https://mp.toutiao.com/profile_v4/graphic/publish";
/** Live capture also sends aid + mp_publish_ab_val; keep on write URL. */
export const TOUTIAO_PUBLISH_API =
  "https://mp.toutiao.com/mp/agw/article/publish?source=mp&type=article&aid=1231&mp_publish_ab_val=0";
export const TOUTIAO_UPLOAD_URL =
  "https://mp.toutiao.com/mp/agw/article_material/photo/upload_picture?type=ueditor&pgc_watermark=1&action=uploadimage&encode=utf-8";
export const TOUTIAO_MANAGE_URL = "https://mp.toutiao.com/profile_v4/manage/content/all";

export const TOUTIAO_MSG_DNR_MISSING =
  "头条号请求头规则未生效，请到 chrome://extensions 重新加载「Linggo 发布助手」后重试";
export const TOUTIAO_MSG_NEED_HTML = "头条号投递需要 HTML 正文（Linggo claim）";
export const TOUTIAO_MSG_NEED_LOGIN = "头条号未登录 — 请打开 mp.toutiao.com 登录后重试";
export const TOUTIAO_MSG_PARTIAL_PUBLISH =
  "头条号草稿已写入，但提交发布失败；请打开草稿页确认后手动发布";
