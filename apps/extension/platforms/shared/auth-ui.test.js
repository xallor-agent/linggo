import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { authResultToUiState } from "./auth-ui.js";

describe("authResultToUiState", () => {
  it("maps ok login", () => {
    assert.deepEqual(authResultToUiState({ ok: true, name: "王大祥", id: "x" }), {
      kind: "ok",
      detail: "可用 · 王大祥",
    });
  });

  it("maps need_blog to sidebar 未开通 + 去开通 (red-box action)", () => {
    assert.deepEqual(
      authResultToUiState({
        ok: false,
        code: "need_blog",
        name: "王大祥",
        setupUrl: "https://i.cnblogs.com",
        error: "未开通博客",
      }),
      {
        kind: "need_setup",
        setupKind: "blog",
        detail: "未开通 · 王大祥",
        error: "未开通博客",
        actionUrl: "https://i.cnblogs.com",
        actionLabel: "去开通",
      },
    );
  });

  it("maps inconclusive to 待确认 + 打开后台 (not 去开通)", () => {
    assert.deepEqual(
      authResultToUiState({
        ok: false,
        code: "inconclusive",
        name: "王大祥",
        setupUrl: "https://i.cnblogs.com",
        error: "未确认是否开通博客",
      }),
      {
        kind: "need_setup",
        setupKind: "confirm",
        detail: "待确认 · 王大祥",
        error: "未确认是否开通博客",
        actionUrl: "https://i.cnblogs.com",
        actionLabel: "打开后台",
      },
    );
  });

  it("maps need_reload to 需重载 + 打开扩展页", () => {
    assert.deepEqual(
      authResultToUiState({
        ok: false,
        code: "need_reload",
        name: "王大祥",
        setupUrl: "chrome://extensions/",
        error: "扩展请求头规则未生效，请到 chrome://extensions 重新加载「Linggo 发布助手」后重试",
      }),
      {
        kind: "need_setup",
        setupKind: "reload",
        detail: "需重载 · 王大祥",
        error: "扩展请求头规则未生效，请到 chrome://extensions 重新加载「Linggo 发布助手」后重试",
        actionUrl: "chrome://extensions/",
        actionLabel: "打开扩展页",
      },
    );
  });

  it("does not invent cnblogs setup URL when adapter omits setupUrl", () => {
    const ui = authResultToUiState({
      ok: false,
      code: "need_blog",
      error: "未开通博客",
    });
    assert.equal(ui.actionUrl, undefined);
    assert.equal(ui.actionLabel, "去开通");
    assert.equal(ui.setupKind, "blog");
  });

  it("maps plain failure to need_login", () => {
    assert.equal(authResultToUiState({ ok: false, error: "nope" }).kind, "need_login");
  });
});
