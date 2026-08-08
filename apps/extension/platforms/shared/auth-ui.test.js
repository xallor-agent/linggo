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

  it("maps present PAT without overriding 可用 detail", () => {
    const ui = authResultToUiState({
      ok: true,
      name: "王大祥",
      publishCredentialStatus: "present",
    });
    assert.equal(ui.kind, "ok");
    assert.equal(ui.detail, "可用 · 王大祥");
    assert.equal(ui.publishCredentialStatus, "present");
  });

  it("maps invalid PAT to 令牌失效 + 重新配置 (not 仅草稿)", () => {
    const ui = authResultToUiState({
      ok: true,
      name: "王大祥",
      publishCredentialStatus: "invalid",
      actionLabel: "重新配置",
      actionUrl: "https://account.cnblogs.com/settings/tokens",
    });
    assert.equal(ui.kind, "ok");
    assert.equal(ui.detail, "可用 · 令牌失效");
    assert.equal(ui.publishCredentialStatus, "invalid");
    assert.equal(ui.actionLabel, "重新配置");
    assert.equal(ui.actionUrl, "https://account.cnblogs.com/settings/tokens");
  });

  it("maps none PAT configure CTA", () => {
    const ui = authResultToUiState({
      ok: true,
      name: "王大祥",
      publishCredentialStatus: "none",
      actionLabel: "配置令牌",
      actionUrl: "https://account.cnblogs.com/settings/tokens",
    });
    assert.equal(ui.publishCredentialStatus, "none");
    assert.equal(ui.detail, "可用 · 王大祥");
    assert.equal(ui.actionLabel, "配置令牌");
    assert.equal(ui.actionUrl, "https://account.cnblogs.com/settings/tokens");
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

  it("does not map retired inconclusive to 待确认", () => {
    const ui = authResultToUiState({
      ok: false,
      code: "inconclusive",
      name: "王大祥",
      error: "未确认是否开通博客",
      setupUrl: "https://i.cnblogs.com",
    });
    assert.equal(ui.kind, "need_login");
    assert.equal(ui.setupKind, undefined);
    assert.doesNotMatch(String(ui.detail || ""), /待确认/);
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

  it("maps probe_blocked to need_setup (not need_login)", () => {
    const ui = authResultToUiState({
      ok: false,
      code: "probe_blocked",
      error: "探测请求被拦截，请打开简书后刷新",
      setupUrl: "https://www.jianshu.com/",
      actionLabel: "打开简书",
    });
    assert.equal(ui.kind, "need_setup");
    assert.equal(ui.setupKind, "blocked");
    assert.equal(ui.detail, "探测受阻");
    assert.equal(ui.actionUrl, "https://www.jianshu.com/");
    assert.equal(ui.actionLabel, "打开简书");
    assert.notEqual(ui.kind, "need_login");
  });

  it("maps probe_network to need_setup (not need_login)", () => {
    const ui = authResultToUiState({
      ok: false,
      code: "probe_network",
      error: "探测超时",
      setupUrl: "https://mp.toutiao.com/",
    });
    assert.equal(ui.kind, "need_setup");
    assert.equal(ui.setupKind, "network");
    assert.equal(ui.detail, "网络异常");
    assert.equal(ui.actionLabel, "打开平台");
    assert.notEqual(ui.kind, "need_login");
  });
});
