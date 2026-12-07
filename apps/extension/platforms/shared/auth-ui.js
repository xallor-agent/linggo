/**
 * Map AuthResult → sidebar UiPlatformState (extension is SoT for status copy).
 * Adapters must supply setupUrl for need_* / probe_* —
 * no shared platform default URL.
 *
 * Product states: 需登录 | 未开通 | 需重载 | 探测受阻 | 网络异常 | 账号名（必要时补充仅草稿/令牌失效/仅登录检测）.
 * No「待确认」/ inconclusive — gray write probes are optimistic ready + PAT CTA.
 *
 * setupKind is display-only (summary / default CTA label). Business logic must use
 * AuthResult.ok + AuthResult.code (or throw), never `if (setupKind === …)`.
 */

/**
 * @param {import('../types.js').AuthResult | null | undefined} result
 * @returns {import('../types.js').UiPlatformState}
 */
export function authResultToUiState(result) {
  if (result?.ok) {
    const who = result.name || result.id;
    const cred = result.publishCredentialStatus;
    /** @type {import('../types.js').UiPlatformState} */
    const ui = {
      kind: "ok",
      detail: who ? String(who) : "已登录",
    };
    if (cred) {
      ui.publishCredentialStatus = cred;
      if (cred === "invalid") {
        ui.detail = `${ui.detail} · 令牌失效`;
      }
      // Reuse action* (same as need_setup CTAs) — no parallel credentialAction* fields.
      if (result.actionLabel) ui.actionLabel = result.actionLabel;
      if (result.actionUrl) ui.actionUrl = result.actionUrl;
    }
    return ui;
  }

  if (result?.code === "need_reload" || isNeedReloadMessage(result?.error)) {
    const who = result?.name;
    return {
      kind: "need_setup",
      setupKind: "reload",
      detail: who ? `需重载 · ${who}` : "需重载扩展",
      error: result?.error || "扩展请求头规则未生效，请重新加载扩展后重试",
      actionUrl: result?.setupUrl,
      actionLabel: "打开扩展页",
    };
  }

  if (result?.code === "need_blog" || isNeedBlogMessage(result?.error)) {
    const who = result?.name;
    return {
      kind: "need_setup",
      setupKind: "blog",
      detail: who ? `未开通 · ${who}` : "未开通博客",
      error: result?.error || "未开通博客",
      actionUrl: result?.setupUrl,
      actionLabel: "去开通",
    };
  }

  if (result?.code === "probe_blocked") {
    return {
      kind: "need_setup",
      setupKind: "blocked",
      detail: "探测受阻",
      error: result?.error || "探测请求被拦截，请打开平台页面后刷新侧栏",
      actionUrl: result?.setupUrl,
      actionLabel: result?.actionLabel || "打开平台",
    };
  }

  if (result?.code === "probe_network") {
    return {
      kind: "need_setup",
      setupKind: "network",
      detail: "网络异常",
      error: result?.error || "探测超时或网络失败，请检查网络后重试",
      actionUrl: result?.setupUrl,
      actionLabel: result?.actionLabel || "打开平台",
    };
  }

  return {
    kind: "need_login",
    error: result?.error,
  };
}

/** @param {string} [msg] */
export function isNeedBlogMessage(msg) {
  return /没有开启博客|未开通博客|申请开通/i.test(String(msg || ""));
}

/** @param {string} [msg] */
export function isNeedReloadMessage(msg) {
  return /请求头规则未生效|重新加载.*扩展|chrome:\/\/extensions/i.test(String(msg || ""));
}
