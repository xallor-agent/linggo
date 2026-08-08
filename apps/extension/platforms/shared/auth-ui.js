/**
 * Map AuthResult → sidebar UiPlatformState (extension is SoT for status copy).
 * Adapters must supply setupUrl for need_blog / need_reload —
 * no shared platform default URL.
 *
 * Product states (cnblogs): 需登录 | 未开通 | 需重载 | 可用(/仅草稿|/令牌失效).
 * No「待确认」/ inconclusive — gray write probes are optimistic ready + PAT CTA.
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
      detail: who ? `可用 · ${who}` : "可用",
    };
    if (cred) {
      ui.publishCredentialStatus = cred;
      if (cred === "invalid") {
        ui.detail = "可用 · 令牌失效";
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
