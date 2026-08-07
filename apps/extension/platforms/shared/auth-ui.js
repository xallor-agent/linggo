/**
 * Map AuthResult → sidebar UiPlatformState (extension is SoT for status copy).
 * Adapters must supply setupUrl for need_blog / inconclusive / need_reload —
 * no shared platform default URL.
 */

/**
 * @param {import('../types.js').AuthResult | null | undefined} result
 * @returns {import('../types.js').UiPlatformState}
 */
export function authResultToUiState(result) {
  if (result?.ok) {
    const who = result.name || result.id;
    return { kind: "ok", detail: who ? `可用 · ${who}` : "可用" };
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

  if (result?.code === "inconclusive" || isInconclusiveMessage(result?.error)) {
    const who = result?.name;
    return {
      kind: "need_setup",
      setupKind: "confirm",
      detail: who ? `待确认 · ${who}` : "待确认开通",
      error: result?.error || "未确认是否开通博客",
      actionUrl: result?.setupUrl,
      actionLabel: "打开后台",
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
export function isInconclusiveMessage(msg) {
  return /未确认是否开通/i.test(String(msg || ""));
}

/** @param {string} [msg] */
export function isNeedReloadMessage(msg) {
  return /请求头规则未生效|重新加载.*扩展|chrome:\/\/extensions/i.test(String(msg || ""));
}
