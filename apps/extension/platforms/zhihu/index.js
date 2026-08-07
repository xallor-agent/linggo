/**
 * Zhihu BestEffort adapter — login probe + draft/publish transport.
 * Formatting (MD→HTML / Mermaid) is done by Linggo before claim.
 */

import { fetchJsonWithCreds } from "../shared/probe.js";

/** @type {import('../types.js').PlatformAdapter} */
export const zhihu = {
  id: "zhihu",
  name: "知乎",
  color: "#0066ff",
  loginUrl: "https://www.zhihu.com/signin",
  authMode: "browser",
  capabilities: ["detect", "draft", "publish"],
  hostPermissions: [
    "https://www.zhihu.com/*",
    "https://zhuanlan.zhihu.com/*",
    "https://api.zhihu.com/*",
  ],

  async checkAuth() {
    const { ok, status, json } = await fetchJsonWithCreds("https://www.zhihu.com/api/v4/me", {
      headers: zhihuHeaders(),
    });
    if (!ok) return { ok: false, error: `auth HTTP ${status}` };
    if (!json?.id) {
      return { ok: false, error: "not logged in — open zhihu.com and sign in" };
    }
    return { ok: true, name: json.name, id: String(json.id) };
  },

  async deliver(job) {
    const auth = await this.checkAuth();
    if (!auth.ok) throw new Error(auth.error || "zhihu not logged in");
    const mode = job.deliveryMode === "draft" ? "draft" : "publish";
    if (mode === "draft") {
      return createZhihuDraft(job.title, job.contentHtml);
    }
    return createAndPublishZhihu(job.title, job.contentHtml);
  },
};

function zhihuHeaders() {
  return {
    "Content-Type": "application/json",
    Accept: "application/json, text/plain, */*",
    "x-requested-with": "fetch",
    Origin: "https://zhuanlan.zhihu.com",
    Referer: "https://zhuanlan.zhihu.com/write",
  };
}

async function uploadZhihuImageBlob(blob, filename = "diagram.png") {
  const form = new FormData();
  form.append("source", "article");
  form.append("url", "");
  form.append("picture", blob, filename);

  const res = await fetch("https://zhuanlan.zhihu.com/api/uploaded_images", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json, text/plain, */*",
      "x-requested-with": "fetch",
      Origin: "https://zhuanlan.zhihu.com",
      Referer: "https://zhuanlan.zhihu.com/write",
    },
    body: form,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`image upload ${res.status}: ${text.slice(0, 160)}`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`image upload: bad JSON ${text.slice(0, 80)}`);
  }
  const src = data.src || data.url || data.data?.src;
  if (!src) throw new Error("image upload: missing src");
  return String(src);
}

async function materializeZhihuImages(html) {
  const re = /(<img\b[^>]*?\bsrc=")([^"]+)(")/gi;
  const found = [...html.matchAll(re)];
  if (!found.length) return html;

  const cache = new Map();
  let out = html;
  let i = 0;
  for (const m of found) {
    const full = m[0];
    const prefix = m[1];
    const src = m[2];
    const suffix = m[3];
    if (!src) continue;
    if (/zhimg\.com/i.test(src)) continue;
    if (/zhihu\.com\/equation/i.test(src)) continue;
    if (!(src.startsWith("data:image/") || /^https?:\/\//i.test(src))) continue;

    let cdn = cache.get(src);
    if (!cdn) {
      try {
        let blob;
        let name = `linggo-${Date.now()}-${i}.png`;
        if (src.startsWith("data:image/")) {
          blob = await fetch(src).then((r) => r.blob());
          if (src.startsWith("data:image/svg+xml")) name = name.replace(/\.png$/, ".svg");
        } else {
          const r = await fetch(src, { credentials: "omit" });
          if (!r.ok) throw new Error(`fetch image ${r.status}`);
          blob = await r.blob();
        }
        cdn = await uploadZhihuImageBlob(blob, name);
        cache.set(src, cdn);
      } catch (err) {
        console.warn("[linggo-ext] image materialize failed", src.slice(0, 48), err);
        continue;
      }
    }
    out = out.replace(full, `${prefix}${cdn}${suffix}`);
    i += 1;
  }
  return out;
}

async function createZhihuDraft(title, contentHtml) {
  const html = await materializeZhihuImages(contentHtml);

  const createRes = await fetch("https://zhuanlan.zhihu.com/api/articles/drafts", {
    method: "POST",
    credentials: "include",
    headers: zhihuHeaders(),
    body: JSON.stringify({ title, content: "", delta_time: 0 }),
  });
  const createText = await createRes.text();
  if (!createRes.ok) {
    throw new Error(`create draft ${createRes.status}: ${createText.slice(0, 200)}`);
  }
  const created = JSON.parse(createText);
  const draftId = created.id != null ? String(created.id) : "";
  if (!draftId) throw new Error("create draft: missing id");

  const patchRes = await fetch(`https://zhuanlan.zhihu.com/api/articles/${draftId}/draft`, {
    method: "PATCH",
    credentials: "include",
    headers: zhihuHeaders(),
    body: JSON.stringify({ title, content: html }),
  });
  if (!patchRes.ok) {
    const t = await patchRes.text();
    throw new Error(`update draft ${patchRes.status}: ${t.slice(0, 200)}`);
  }

  return {
    externalId: draftId,
    draftUrl: `https://zhuanlan.zhihu.com/p/${draftId}/edit`,
    articleUrl: `https://zhuanlan.zhihu.com/p/${draftId}/edit`,
    published: false,
  };
}

async function createAndPublishZhihu(title, contentHtml) {
  const draft = await createZhihuDraft(title, contentHtml);
  const draftId = draft.externalId;

  const publishRes = await fetch(`https://zhuanlan.zhihu.com/api/articles/${draftId}/publish`, {
    method: "PUT",
    credentials: "include",
    headers: zhihuHeaders(),
    body: JSON.stringify({}),
  });
  if (!publishRes.ok) {
    const t = await publishRes.text();
    throw new Error(
      `publish ${publishRes.status}: ${t.slice(0, 220)}（草稿已创建 ${draftId}，可打开编辑页补话题后发布）`,
    );
  }

  const articleUrl = `https://zhuanlan.zhihu.com/p/${draftId}`;
  return {
    externalId: draftId,
    draftUrl: articleUrl,
    articleUrl,
    published: true,
  };
}
