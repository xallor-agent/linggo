/**
 * CSDN BestEffort adapter — login probe + saveArticle draft/publish.
 *
 * Community control flow (Wechatsync csdn + common CSDN blog tooling):
 * - Auth: signed GET /blog-console-api/v3/editor/getBaseInfo
 * - Write: signed POST /blog-console-api/v3/mdeditor/saveArticle
 *   - draft:   status=2, pubStatus="draft"
 *   - publish: status=0, pubStatus="publish"
 * - Images: MediaProvider `csdn-obs` (signature → Huawei OBS)
 *
 * Upstream Wechatsync adapter currently hardcodes draft; publish mode uses the
 * same saveArticle fields documented by community tooling (acedata / blog research).
 */

import { assertDeliverSession } from "../shared/deliver-session.js";
import { packDeliverWarnings, prepareDeliverMedia } from "../shared/deliver-prepare.js";
import { cookieValue, fetchJsonWithCreds, pickHumanLabel } from "../shared/probe.js";
import { signCsdnRequest } from "./sign.js";
import { csdnEditorCommand } from "./editor.js";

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
  mediaProviderId: "csdn-obs",
  manualImport: {
    command: csdnEditorCommand,
    formats: { markdown: "markdown", richtext: "draft-html" },
  },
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

  /** Deliver-time: cookies only (skip signed getBaseInfo). */
  async checkIdentity() {
    const api=await probeBaseInfo();
    if(!api?.loginId)return {ok:false,error:'无法核实 CSDN 账号，请登录后重试'};
    return {ok:true,id:api.loginId,name:api.nickname||api.loginId};
  },
  async checkSession() {
    const userNick = await cookieValue({
      urls: ["https://www.csdn.net/", "https://blog.csdn.net/", "https://editor.csdn.net/"],
      names: ["UserNick"],
    });
    const userName = await cookieValue({
      urls: ["https://www.csdn.net/", "https://blog.csdn.net/", "https://editor.csdn.net/"],
      names: ["UserName"],
    });
    const labeled = resolveCsdnAuthLabel({ api: null, userNick, userName });
    if (labeled) return labeled;
    return { ok: false, error: "not logged in — open csdn.net and sign in" };
  },

  async deliver(job) {
    const auth = await assertDeliverSession(this);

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

    const media = await prepareDeliverMedia(this, { markdown, html });
    markdown = media.markdown !== undefined ? String(media.markdown) : markdown;
    html = media.html !== undefined ? String(media.html) : html;
    const mediaWarnings = packDeliverWarnings(media.warnings);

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
        warnings: mediaWarnings,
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
      warnings: mediaWarnings,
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
