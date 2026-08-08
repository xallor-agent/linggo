/**
 * Toutiao article write.
 *
 * Draft (Wechatsync docs/toturial.md):
 *   GET publish page → POST article/publish save:0 → pgc_id + editor link
 *
 * Publish (live mp.toutiao.com capture 2026-08-08):
 *   same POST with existing pgc_id + save:1 + entrance=main → message 提交成功
 *   (autosave uses save:0 / 保存成功; do not invent a second endpoint)
 */

import {
  TOUTIAO_PUBLISH_API,
  TOUTIAO_PUBLISH_PAGE,
} from "./constants.js";

/**
 * @param {string} html
 */
function plainWordCount(html) {
  const text = String(html || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .trim();
  return [...text].length;
}

/**
 * @param {Response} res
 * @param {string} text
 */
function parsePublishJson(res, text) {
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    if (/<!doctype html|<html/i.test(text)) {
      throw new Error("头条号写接口返回挑战页（可能需签名/_signature 或打开后台后重试）");
    }
    throw new Error(`头条号非 JSON 响应 HTTP ${res.status}`);
  }

  if (!res.ok) {
    const msg = json?.message || json?.msg || json?.reason || `HTTP ${res.status}`;
    throw new Error(String(msg));
  }

  if (!json?.data) {
    throw new Error(String(json?.message || json?.msg || json?.reason || "头条号发布接口无 data"));
  }

  // Large pgc_id may lose precision if taken from JSON number — prefer raw digits.
  const rawId = text.match(/"pgc_id"\s*:\s*"?(\d+)"?/)?.[1];
  const pgcId = rawId || json.data.pgc_id || json.data.pgcId;
  if (pgcId == null || String(pgcId).trim() === "") {
    throw new Error("头条号响应缺少 pgc_id");
  }

  return { json, pgcId: String(pgcId) };
}

async function warmPublishPage() {
  await fetch(TOUTIAO_PUBLISH_PAGE, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "text/html,application/xhtml+xml" },
  }).catch(() => {
    /* warm best-effort */
  });
}

/**
 * @param {URLSearchParams} body
 */
async function postArticleForm(body) {
  const res = await fetch(TOUTIAO_PUBLISH_API, {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json, text/plain, */*",
      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      Origin: "https://mp.toutiao.com",
      Referer: TOUTIAO_PUBLISH_PAGE,
    },
    body: body.toString(),
  });
  const text = await res.text();
  return { res, text, ...parsePublishJson(res, text) };
}

/**
 * @param {object} input
 * @param {string} input.title
 * @param {string} input.contentHtml
 * @param {Array<{ id?: number, url: string, uri: string, origin_uri: string, ic_uri?: string, thumb_width?: number, thumb_height?: number }>} [input.covers]
 * @returns {Promise<{ pgcId: string, draftUrl: string, raw: any }>}
 */
export async function postToutiaoArticleDraft(input) {
  const title = String(input.title || "").trim();
  const content = String(input.contentHtml || "").trim();
  if (!title) throw new Error("头条号标题不能为空");
  if (!content) throw new Error("头条号正文不能为空");

  await warmPublishPage();

  const covers = Array.isArray(input.covers) ? input.covers : [];
  const body = new URLSearchParams();
  body.set("title", title);
  body.set("article_ad_type", "2");
  body.set("article_type", "0");
  body.set("from_diagnosis", "0");
  body.set("origin_debut_check_pgc_normal", "0");
  body.set("tree_plan_article", "0");
  // Community tutorial + live autosave: save:0 → 保存成功 / pgc_id
  body.set("save", "0");
  body.set("pgc_id", "0");
  body.set("content", content);
  body.set("pgc_feed_covers", JSON.stringify(covers));

  const { json, pgcId } = await postArticleForm(body);
  const draftUrl = `${TOUTIAO_PUBLISH_PAGE}?pgc_id=${pgcId}`;
  return { pgcId, draftUrl, raw: json };
}

/**
 * Live capture: same endpoint, save:1 + entrance=main → 提交成功.
 *
 * @param {object} input
 * @param {string} input.pgcId
 * @param {string} input.title
 * @param {string} input.contentHtml
 * @param {Array<object>} [input.covers]
 * @returns {Promise<{ pgcId: string, draftUrl: string, raw: any }>}
 */
export async function postToutiaoArticlePublish(input) {
  const pgcIdIn = String(input.pgcId || "").trim();
  const title = String(input.title || "").trim();
  const content = String(input.contentHtml || "").trim();
  if (!pgcIdIn) throw new Error("头条号直发缺少 pgc_id");
  if (!title) throw new Error("头条号标题不能为空");
  if (!content) throw new Error("头条号正文不能为空");

  const covers = Array.isArray(input.covers) ? input.covers : [];
  const wordCnt = plainWordCount(content);
  const titleId = `${Date.now()}_${Math.floor(Math.random() * 1e16)}`;

  const body = new URLSearchParams();
  body.set("pgc_id", pgcIdIn);
  body.set("source", "29");
  body.set(
    "extra",
    JSON.stringify({
      content_source: 100000000402,
      content_word_cnt: wordCnt,
      is_multi_title: 0,
      sub_titles: [],
      gd_ext: {
        entrance: "",
        from_page: "publisher_mp",
        enter_from: "PC",
        device_platform: "mp",
        is_message: 0,
      },
      tuwen_wtt_trans_flag: "1",
      info_source: { source_type: -1 },
    }),
  );
  body.set("content", content);
  body.set("title", title);
  body.set(
    "search_creation_info",
    JSON.stringify({ searchTopOne: 0, abstract: "", clue_id: "" }),
  );
  body.set("title_id", titleId);
  body.set("ic_uri_list", "");
  body.set("appid_list", "");
  body.set("stock_ids", "");
  body.set("concern_list", "");
  body.set("mp_editor_stat", "{}");
  body.set("is_refute_rumor", "0");
  body.set("save", "1");
  body.set("entrance", "main");
  body.set("timer_status", "0");
  body.set("timer_time", "");
  body.set("educluecard", "");
  // Live publish used coverType:1 with empty covers (no cover / platform default).
  body.set("draft_form_data", JSON.stringify({ coverType: 1 }));
  body.set("pgc_feed_covers", JSON.stringify(covers));
  body.set("article_ad_type", "2");
  body.set("is_fans_article", "0");
  body.set("govern_forward", "0");
  body.set("praise", "0");
  body.set("disable_praise", "0");
  body.set("tree_plan_article", "0");
  body.set("star_order_id", "");
  body.set("star_order_name", "");
  body.set("activity_tag", "0");
  body.set("trends_writing_tag", "0");
  body.set("claim_exclusive", "0");

  const { json, pgcId } = await postArticleForm(body);
  const msg = String(json?.message || json?.reason || "");
  // Live success: code:0 + message 提交成功. Reject autosave-shaped 保存成功.
  if (/保存成功/.test(msg) && !/提交成功/.test(msg)) {
    throw new Error("头条号仍返回保存成功（未进入提交），请到后台手动发布");
  }
  if (json?.code != null && Number(json.code) !== 0) {
    throw new Error(msg || `头条号直发失败 code=${json.code}`);
  }
  if (msg && !/提交成功|success/i.test(msg)) {
    throw new Error(msg);
  }

  const draftUrl = `${TOUTIAO_PUBLISH_PAGE}?pgc_id=${pgcId}`;
  return { pgcId, draftUrl, raw: json };
}
