/**
 * 掘金 BestEffort — clean-room from Wechatsync juejin + community publish flow.
 *
 * - Auth: GET api.juejin.cn/user_api/v1/user/get
 * - CSRF: HEAD user_api/v1/sys/token → x-ware-csrf-token
 * - Draft: POST content_api/v1/article_draft/create (mark_content markdown)
 * - Publish: POST content_api/v1/article/publish { draft_id } (community; Wechatsync upstream draft-only)
 */

import { fetchJsonWithCreds } from "../shared/probe.js";

/** @type {import('../types.js').PlatformAdapter} */
export const juejin = {
  id: "juejin",
  name: "掘金",
  color: "#1e80ff",
  loginUrl: "https://juejin.cn/login",
  authMode: "browser",
  capabilities: ["detect", "draft", "publish"],
  hostPermissions: [
    "https://juejin.cn/*",
    "https://api.juejin.cn/*",
    "https://*.juejin.cn/*",
  ],

  async checkAuth() {
    const { ok, status, json } = await fetchJsonWithCreds(
      "https://api.juejin.cn/user_api/v1/user/get",
      { headers: juejinHeaders() },
    );
    if (!ok) return { ok: false, error: `auth HTTP ${status}` };
    const userId = json?.data?.user_id;
    if (!userId) return { ok: false, error: "not logged in — open juejin.cn and sign in" };
    return {
      ok: true,
      id: String(userId),
      name: String(json.data.user_name || userId),
    };
  },

  async deliver(job) {
    const auth = await this.checkAuth();
    if (!auth.ok) throw new Error(auth.error || "juejin not logged in");

    let markdown = String(job.contentMarkdown || "").trim();
    if (!markdown) {
      throw new Error("juejin deliver requires contentMarkdown from Linggo claim");
    }

    const csrf = await getCsrfToken();
    const draftOnly = job.deliveryMode === "draft";
    const brief = makeBrief(markdown, job.title);

    const createRes = await fetch("https://api.juejin.cn/content_api/v1/article_draft/create", {
      method: "POST",
      credentials: "include",
      headers: {
        ...juejinHeaders(),
        "Content-Type": "application/json",
        "x-secsdk-csrf-token": csrf,
      },
      body: JSON.stringify({
        brief_content: brief,
        category_id: "0",
        cover_image: "",
        edit_type: 10,
        html_content: "deprecated",
        link_url: "",
        mark_content: markdown,
        tag_ids: [],
        title: job.title,
      }),
    });
    const createText = await createRes.text();
    let createJson;
    try {
      createJson = JSON.parse(createText);
    } catch {
      throw new Error(`juejin create draft non-JSON (${createRes.status}): ${createText.slice(0, 160)}`);
    }
    if (!createRes.ok || (createJson.err_no && createJson.err_no !== 0) || !createJson?.data?.id) {
      throw new Error(
        createJson?.err_msg || `juejin create draft failed (${createRes.status}) err_no=${createJson?.err_no}`,
      );
    }

    const draftId = String(createJson.data.id);
    const draftUrl = `https://juejin.cn/editor/drafts/${draftId}`;

    if (draftOnly) {
      return {
        externalId: draftId,
        draftUrl,
        articleUrl: draftUrl,
        published: false,
      };
    }

    const pubRes = await fetch("https://api.juejin.cn/content_api/v1/article/publish", {
      method: "POST",
      credentials: "include",
      headers: {
        ...juejinHeaders(),
        "Content-Type": "application/json",
        "x-secsdk-csrf-token": csrf,
      },
      body: JSON.stringify({
        draft_id: draftId,
        sync_to_org: false,
        column_ids: [],
        theme_ids: [],
      }),
    });
    const pubText = await pubRes.text();
    let pubJson;
    try {
      pubJson = JSON.parse(pubText);
    } catch {
      throw new Error(
        `juejin publish non-JSON（草稿已创建 ${draftId}）：${pubText.slice(0, 160)}`,
      );
    }
    if (!pubRes.ok || (pubJson.err_no && pubJson.err_no !== 0)) {
      throw new Error(
        `${pubJson?.err_msg || "juejin publish failed"}（草稿已创建，可打开 ${draftUrl} 补全分类/标签后发布）`,
      );
    }

    const articleId = String(pubJson?.data?.article_id || draftId);
    const articleUrl = `https://juejin.cn/post/${articleId}`;
    return {
      externalId: articleId,
      draftUrl: articleUrl,
      articleUrl,
      published: true,
    };
  },
};

function juejinHeaders() {
  return {
    Accept: "application/json, text/plain, */*",
    Origin: "https://juejin.cn",
    Referer: "https://juejin.cn/",
  };
}

async function getCsrfToken() {
  const res = await fetch("https://api.juejin.cn/user_api/v1/sys/token", {
    method: "HEAD",
    credentials: "include",
    headers: {
      ...juejinHeaders(),
      "x-secsdk-csrf-request": "1",
      "x-secsdk-csrf-version": "1.2.10",
    },
  });
  const wareToken = res.headers.get("x-ware-csrf-token");
  if (!wareToken) throw new Error("juejin CSRF token missing (x-ware-csrf-token)");
  const parts = wareToken.split(",");
  if (parts.length < 2 || !parts[1]) throw new Error("juejin CSRF token invalid");
  return parts[1];
}

/** Community publish requires brief ≈ 50–100 chars. */
function makeBrief(markdown, title) {
  const text = String(markdown)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/[#>*_`~\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let brief = (text || title || "分享").slice(0, 100);
  if (brief.length < 50) {
    const pad = ` ${title || "技术分享"}`.repeat(8);
    brief = (brief + pad).slice(0, 50);
  }
  return brief.slice(0, 100);
}
