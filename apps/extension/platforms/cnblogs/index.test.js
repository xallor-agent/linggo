/**
 * Cnblogs auth parsing — pure functions, no network / chrome.cookies.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCnblogsDeliverBody,
  buildCnblogsProbeBody,
  detectCnblogsBlogOpened,
  interpretCnblogsBlogProbeResponse,
  parseAccountUserInfoHtml,
  parseAccountUserInfoJson,
  parseCnblogsApiErrors,
  resolveCnblogsAuthLabel,
} from "./index.js";
import { authResultToUiState } from "../shared/auth-ui.js";

const srcPath = join(dirname(fileURLToPath(import.meta.url)), "index.js");

describe("cnblogs source locks (anti fake-green)", () => {
  it("deliver must not invent api/user write-session gate string", () => {
    const src = readFileSync(srcPath, "utf8");
    assert.doesNotMatch(src, /写会话未就绪/);
    const deliver = src.match(/async deliver\([\s\S]*?\n  \},/);
    assert.ok(deliver, "deliver() block should be found");
    assert.doesNotMatch(deliver[0], /probeApiUser\s*\(/);
    assert.doesNotMatch(deliver[0], /probeCnblogsLogin\s*\(/);
    assert.match(deliver[0], /assertDeliverSession/);
    assert.match(src, /async checkSession\s*\(/);
  });
});

describe("probe/deliver body alignment", () => {
  it("probe body matches deliver shape (same write gate fields)", () => {
    const probe = buildCnblogsProbeBody("t", "b");
    const deliver = buildCnblogsDeliverBody("t", "b");
    assert.equal(probe.usingEditorId, deliver.usingEditorId);
    assert.equal(probe.isMarkdown, true);
    assert.equal(probe.isDraft, true);
    assert.deepEqual(Object.keys(probe).sort(), Object.keys(deliver).sort());
  });
});

describe("parseCnblogsApiErrors", () => {
  it("reads errors[] from live 403 fixture", () => {
    assert.equal(
      parseCnblogsApiErrors('{"errors":["您没有开启博客！"],"type":2}'),
      "您没有开启博客！",
    );
  });
});

describe("detectCnblogsBlogOpened", () => {
  it("flags 未开通 from API JSON body", () => {
    assert.equal(
      detectCnblogsBlogOpened('{"errors":["您没有开启博客！"],"type":2}'),
      false,
    );
  });

  it("flags 申请开通 HTML", () => {
    assert.equal(detectCnblogsBlogOpened("您好，您的帐户未开通博客，立即申请开通"), false);
  });

  it("accepts tight editor markers as weak opened hint", () => {
    assert.equal(detectCnblogsBlogOpened('<div data-isMarkdown="true">edit</div>'), true);
  });

  it("does not treat free-text 博客园后台 as opened", () => {
    assert.equal(detectCnblogsBlogOpened("欢迎来到博客园后台帮助中心"), null);
  });
});

describe("interpretCnblogsBlogProbeResponse (protects sidebar vs deliver)", () => {
  it("live deliver fixture → not_opened (must not be 可用)", () => {
    assert.equal(
      interpretCnblogsBlogProbeResponse({
        status: 403,
        text: '{"errors":["您没有开启博客！"],"type":2}',
      }),
      "not_opened",
    );
  });

  it("empty-title 标题不能为空 must NOT mean blog open (0.7.12 regression)", () => {
    assert.equal(
      interpretCnblogsBlogProbeResponse({
        status: 400,
        text: '{"errors":["标题不能为空"]}',
      }),
      "unknown",
    );
  });

  it("whitelisted validation 4xx after non-empty probe → opened", () => {
    assert.equal(
      interpretCnblogsBlogProbeResponse({
        status: 400,
        text: '{"errors":["内容包含敏感词"]}',
      }),
      "opened",
    );
  });

  it("unknown 4xx is unknown (not opened; sidebar maps unknown→optimistic ready)", () => {
    assert.equal(
      interpretCnblogsBlogProbeResponse({
        status: 429,
        text: '{"errors":["too many requests"]}',
      }),
      "unknown",
    );
    assert.equal(
      interpretCnblogsBlogProbeResponse({
        status: 400,
        text: '{"errors":["未知校验失败"]}',
      }),
      "unknown",
    );
  });

  it("raw body with 敏感词 but no parsed business → unknown (not opened)", () => {
    assert.equal(
      interpretCnblogsBlogProbeResponse({
        status: 400,
        text: "页面含有敏感词提示但不是 JSON",
      }),
      "unknown",
    );
  });

  it("401 → need_login (not unknown/开通)", () => {
    assert.equal(
      interpretCnblogsBlogProbeResponse({
        status: 401,
        text: "unauthorized",
      }),
      "need_login",
    );
  });

  it("created id → opened", () => {
    assert.equal(
      interpretCnblogsBlogProbeResponse({
        ok: true,
        status: 200,
        json: { id: 42 },
        text: '{"id":42}',
      }),
      "opened",
    );
  });

  it("checkAuth mapping: 未开通 fixture → sidebar need_setup not ok", () => {
    const ui = authResultToUiState({
      ok: false,
      code: "need_blog",
      name: "王大祥",
      error: "未开通博客",
      setupUrl: "https://i.cnblogs.com",
    });
    assert.equal(ui.kind, "need_setup");
    assert.equal(ui.setupKind, "blog");
    assert.match(ui.detail || "", /未开通/);
    assert.equal(ui.actionLabel, "去开通");
  });

  it("retired inconclusive code falls through to need_login (no 待确认 UI)", () => {
    const ui = authResultToUiState({
      ok: false,
      code: "inconclusive",
      name: "王大祥",
      error: "未确认是否开通博客",
      setupUrl: "https://i.cnblogs.com",
    });
    assert.equal(ui.kind, "need_login");
    assert.equal(ui.setupKind, undefined);
    assert.notEqual(ui.actionLabel, "打开后台");
  });
});

describe("cnblogs account userinfo HTML", () => {
  it("extracts Chinese nick + blogApp from logged-in navbar HTML", () => {
    const html =
      '[<a href="https://home.cnblogs.com/u/wangandy/">王某某</a>·<a href="#">消息</a>]';
    assert.deepEqual(parseAccountUserInfoHtml(html), {
      displayName: "王某某",
      blogApp: "wangandy",
    });
  });

  it("returns null for anonymous login/register HTML", () => {
    const html =
      '[<a href="#" onclick="login();return false;">登录</a>·<a href="#" onclick="register();return false;">注册</a>]';
    assert.equal(parseAccountUserInfoHtml(html), null);
  });

  it("rejects plain 登录 link without onclick", () => {
    assert.equal(parseAccountUserInfoHtml('<a href="/signin">登录</a>'), null);
  });

  it("accepts relative /u/{blogApp}/ links", () => {
    const html = '<a href="/u/cnblogs-user/">园子里的王</a>';
    assert.deepEqual(parseAccountUserInfoHtml(html), {
      displayName: "园子里的王",
      blogApp: "cnblogs-user",
    });
  });
});

describe("cnblogs account userinfo JSON", () => {
  it("returns null on 204 anonymous", () => {
    assert.equal(parseAccountUserInfoJson(204, null), null);
  });

  it("reads blogApp when displayName absent", () => {
    assert.deepEqual(parseAccountUserInfoJson(200, { blogApp: "wangandy", unreadMsg: 0 }), {
      displayName: undefined,
      blogApp: "wangandy",
    });
  });
});

describe("resolveCnblogsAuthLabel", () => {
  it("prefers Chinese nick over numeric spaceUserId", () => {
    const out = resolveCnblogsAuthLabel({
      account: { displayName: "王某某", blogApp: "wangandy" },
      api: { id: "3837461" },
      home: null,
    });
    assert.deepEqual(out, { ok: true, name: "王某某", id: "wangandy" });
  });

  it("marks available from navbar HTML alone (home.cnblogs logged-in, api/user flaky)", () => {
    const out = resolveCnblogsAuthLabel({
      account: { displayName: "王大祥", blogApp: "3837461" },
      api: null,
      home: null,
    });
    assert.deepEqual(out, { ok: true, name: "王大祥", id: "3837461" });
  });

  it("falls back to 已登录 when only numeric api id exists", () => {
    const out = resolveCnblogsAuthLabel({
      account: null,
      api: { id: "3837461" },
      home: null,
    });
    assert.deepEqual(out, { ok: true, name: "已登录", id: "3837461" });
  });

  it("returns null when nothing probed", () => {
    assert.equal(resolveCnblogsAuthLabel({ account: null, api: null, home: null }), null);
  });
});
