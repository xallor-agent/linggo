/**
 * CSDN BestEffort adapter — login probe + saveArticle draft/publish.
 *
 * Community control flow (Wechatsync csdn + common CSDN blog tooling):
 * - Auth: signed GET /blog-console-api/v3/editor/getBaseInfo
 * - Write: signed POST /blog-console-api/v3/mdeditor/saveArticle
 *   - draft:   status=2, pubStatus="draft"
 *   - publish: status=0, pubStatus="publish"
 * - Images: signed upload signature → Huawei OBS (optional rewrite)
 *
 * Upstream Wechatsync adapter currently hardcodes draft; publish mode uses the
 * same saveArticle fields documented by community tooling (acedata / blog research).
 */

import { signCsdnRequest } from "./sign.js";
import { cookieValue, fetchJsonWithCreds, pickHumanLabel } from "../shared/probe.js";

/** CSDN auto-generated login ids (passport qq_/weixin_…); not the UI nickname. */
const MACHINE_USERNAME = /^(qq|weixin|wx|blog)_?\d+$/i;

/**
 * @param {unknown} raw
 */
export function isCsdnMachineUsername(raw) {
  return MACHINE_USERNAME.test(String(raw ?? "").trim());
}

/**
 * Parse getBaseInfo JSON — login id vs display nick.
 * @param {any} json
 * @returns {{ loginId: string, nickname: string } | null}
 */
export function parseCsdnBaseInfo(json) {
  if (Number(json?.code) !== 200 || !json?.data?.name) return null;
  const loginId = String(json.data.name).trim();
  if (!loginId || loginId === "null" || loginId === "undefined") return null;
  const nickname = pickHumanLabel([
    json.data.nickname,
    json.data.nickName,
    json.data.alias,
    json.data.displayName,
  ]);
  return { loginId, nickname };
}

/**
 * Prefer human nick (API / UserNick cookie) over machine UserName (qq_…).
 * `id` stays the blog login username for article URLs.
 *
 * @param {{
 *   api?: { loginId: string, nickname: string } | null,
 *   userNick?: string | null,
 *   userName?: string | null,
 * }} input
 * @returns {import('../types.js').AuthResult | null}
 */
export function resolveCsdnAuthLabel(input) {
  const loginId = pickHumanLabel(
    [input.api?.loginId, input.userName],
    { allowNumeric: true },
  );
  const nick = pickHumanLabel([
    input.api?.nickname,
    input.userNick,
    loginId && !isCsdnMachineUsername(loginId) ? loginId : "",
  ]);

  if (!loginId && !nick) return null;

  return {
    ok: true,
    id: loginId || "csdn",
    name: nick || "已登录",
  };
}

/** @type {import('../types.js').PlatformAdapter} */
export const csdn = {
  id: "csdn",
  name: "CSDN",
  color: "#fc5531",
  loginUrl: "https://passport.csdn.net/login",
  authMode: "browser",
  capabilities: ["detect", "draft", "publish"],
  hostPermissions: [
    "https://*.csdn.net/*",
    "https://bizapi.csdn.net/*",
    "https://blog.csdn.net/*",
    "https://passport.csdn.net/*",
    "https://editor.csdn.net/*",
    "https://www.csdn.net/*",
    "https://imgservice.csdn.net/*",
    "https://*.myhuaweicloud.com/*",
  ],

  async checkAuth() {
    const api = await probeBaseInfo();
    const userNick = await cookieValue({
      urls: ["https://www.csdn.net/", "https://blog.csdn.net/", "https://editor.csdn.net/"],
      names: ["UserNick"],
    });
    const userName = await cookieValue({
      urls: ["https://www.csdn.net/", "https://blog.csdn.net/", "https://editor.csdn.net/"],
      names: ["UserName"],
    });

    const labeled = resolveCsdnAuthLabel({ api, userNick, userName });
    if (labeled) return labeled;

    return { ok: false, error: "not logged in — open csdn.net and sign in" };
  },

  async deliver(job) {
    const auth = await this.checkAuth();
    if (!auth.ok) throw new Error(auth.error || "csdn not logged in");

    const draftOnly = job.deliveryMode === "draft";
    let markdown = String(job.contentMarkdown || "").trim();
    if (!markdown) {
      throw new Error("csdn deliver requires contentMarkdown from Linggo claim");
    }
    let html = String(job.contentHtml || "").trim();
    if (!html) {
      // Community: content must be HTML; never send raw markdown as content.
      throw new Error("csdn deliver requires contentHtml (rendered) from Linggo claim");
    }

    markdown = await materializeMarkdownImages(markdown);
    html = await materializeHtmlImages(html);

    const apiPath = "/blog-console-api/v3/mdeditor/saveArticle";
    const headers = await signCsdnRequest(apiPath, "POST");
    const body = {
      title: job.title,
      markdowncontent: markdown,
      content: html,
      readType: "public",
      level: 0,
      tags: "",
      status: draftOnly ? 2 : 0,
      categories: "",
      type: "original",
      original_link: "",
      authorized_status: false,
      not_auto_saved: "1",
      source: "pc_mdeditor",
      cover_images: [],
      cover_type: 1,
      is_new: 1,
      vote_id: 0,
      resource_id: "",
      pubStatus: draftOnly ? "draft" : "publish",
      creator_activity_id: "",
    };

    const res = await fetch(`https://bizapi.csdn.net${apiPath}`, {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`csdn saveArticle non-JSON (${res.status}): ${text.slice(0, 200)}`);
    }
    if (!res.ok || Number(json?.code) !== 200 || !json?.data?.id) {
      throw new Error(
        json?.msg || json?.message || `csdn saveArticle failed (${res.status}) code=${json?.code}`,
      );
    }

    const postId = String(json.data.id);
    const username = auth.id || auth.name || "";
    if (draftOnly) {
      const draftUrl = `https://editor.csdn.net/md?articleId=${postId}`;
      return {
        externalId: postId,
        draftUrl,
        articleUrl: draftUrl,
        published: false,
      };
    }

    const articleUrl =
      (typeof json.data.url === "string" && json.data.url) ||
      (username
        ? `https://blog.csdn.net/${username}/article/details/${postId}`
        : `https://blog.csdn.net/article/details/${postId}`);
    return {
      externalId: postId,
      draftUrl: articleUrl,
      articleUrl,
      published: true,
    };
  },
};

/**
 * @returns {Promise<{ loginId: string, nickname: string } | null>}
 */
async function probeBaseInfo() {
  const apiPath = "/blog-console-api/v3/editor/getBaseInfo";
  try {
    const headers = await signCsdnRequest(apiPath, "GET");
    const { ok, json } = await fetchJsonWithCreds(`https://bizapi.csdn.net${apiPath}`, {
      headers,
    });
    if (!ok) return null;
    return parseCsdnBaseInfo(json);
  } catch (err) {
    console.warn("[linggo-ext] csdn getBaseInfo", err);
    return null;
  }
}

async function materializeMarkdownImages(markdown) {
  const re = /!\[([^\]]*)\]\(([^)]+)\)/g;
  const found = [...markdown.matchAll(re)];
  if (!found.length) return markdown;

  const cache = new Map();
  let out = markdown;
  for (const m of found) {
    const full = m[0];
    const alt = m[1] ?? "";
    const src = (m[2] ?? "").trim();
    if (!src || isCsdnHosted(src)) continue;
    if (!(src.startsWith("data:image/") || /^https?:\/\//i.test(src))) continue;

    let cdn = cache.get(src);
    if (!cdn) {
      try {
        cdn = await uploadImageSrc(src);
        cache.set(src, cdn);
      } catch (err) {
        console.warn("[linggo-ext] csdn md image", src.slice(0, 48), err);
        continue;
      }
    }
    out = out.replace(full, `![${alt}](${cdn})`);
  }
  return out;
}

async function materializeHtmlImages(html) {
  const re = /(<img\b[^>]*?\bsrc=")([^"]+)(")/gi;
  const found = [...html.matchAll(re)];
  if (!found.length) return html;

  const cache = new Map();
  let out = html;
  for (const m of found) {
    const full = m[0];
    const prefix = m[1];
    const src = m[2];
    const suffix = m[3];
    if (!src || isCsdnHosted(src)) continue;
    if (!(src.startsWith("data:image/") || /^https?:\/\//i.test(src))) continue;

    let cdn = cache.get(src);
    if (!cdn) {
      try {
        cdn = await uploadImageSrc(src);
        cache.set(src, cdn);
      } catch (err) {
        console.warn("[linggo-ext] csdn html image", src.slice(0, 48), err);
        continue;
      }
    }
    out = out.replace(full, `${prefix}${cdn}${suffix}`);
  }
  return out;
}

function isCsdnHosted(src) {
  return /csdnimg\.cn|csdn\.net|myhuaweicloud\.com/i.test(src);
}

async function uploadImageSrc(src) {
  let blob;
  let ext = "png";
  if (src.startsWith("data:image/")) {
    blob = await fetch(src).then((r) => r.blob());
    const m = src.match(/^data:image\/([a-z0-9+.-]+);/i);
    if (m) ext = normalizeExt(m[1]);
  } else {
    const r = await fetch(src, { credentials: "omit" });
    if (!r.ok) throw new Error(`fetch image ${r.status}`);
    blob = await r.blob();
    const pathExt = src.split("?")[0]?.split(".").pop()?.toLowerCase();
    if (pathExt) ext = normalizeExt(pathExt);
  }

  const apiPath = "/resource-api/v1/image/direct/upload/signature";
  const headers = await signCsdnRequest(apiPath, "POST");
  const sigRes = await fetch(`https://bizapi.csdn.net${apiPath}`, {
    method: "POST",
    credentials: "include",
    headers,
    body: JSON.stringify({
      imageTemplate: "",
      appName: "direct_blog_markdown",
      imageSuffix: ext,
    }),
  });
  const sigJson = await sigRes.json();
  if (Number(sigJson?.code) !== 200 || !sigJson?.data) {
    throw new Error(sigJson?.msg || sigJson?.message || "csdn upload signature failed");
  }

  const uploadData = sigJson.data;
  const customParam = uploadData.customParam || {};
  const form = new FormData();
  form.append("key", uploadData.filePath);
  form.append("policy", uploadData.policy);
  form.append("signature", uploadData.signature);
  form.append("callbackBody", uploadData.callbackBody);
  form.append("callbackBodyType", uploadData.callbackBodyType);
  form.append("callbackUrl", uploadData.callbackUrl);
  form.append("AccessKeyId", uploadData.accessId);
  form.append("x:rtype", customParam.rtype ?? "");
  form.append("x:filePath", customParam.filePath ?? "");
  form.append("x:isAudit", String(customParam.isAudit ?? ""));
  form.append("x:x-image-app", customParam["x-image-app"] ?? "");
  form.append("x:type", customParam.type ?? "");
  form.append("x:x-image-suffix", customParam["x-image-suffix"] ?? ext);
  form.append("x:username", customParam.username ?? "");
  form.append("file", blob, `image.${ext}`);

  const obsRes = await fetch(uploadData.host, { method: "POST", body: form });
  const obsJson = await obsRes.json();
  const imageUrl = obsJson?.data?.imageUrl;
  if (Number(obsJson?.code) !== 200 || !imageUrl) {
    throw new Error(obsJson?.msg || obsJson?.message || "csdn OBS upload failed");
  }
  return String(imageUrl);
}

function normalizeExt(raw) {
  const e = String(raw || "png")
    .toLowerCase()
    .replace("jpeg", "jpg")
    .replace("svg+xml", "svg");
  return ["jpg", "jpeg", "png", "gif", "webp"].includes(e) ? (e === "jpeg" ? "jpg" : e) : "png";
}
