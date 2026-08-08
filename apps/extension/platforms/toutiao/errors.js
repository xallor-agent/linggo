/**
 * Prefer platform message over HTTP stack for user-facing complete.error.
 * @param {unknown} err
 * @param {{ draftUrl?: string }} [ctx]
 */
export function formatToutiaoWriteError(err, ctx = {}) {
  const raw = err instanceof Error ? err.message : String(err || "头条号投递失败");
  const draft = ctx.draftUrl ? ` 草稿：${ctx.draftUrl}` : "";
  // Keep short; strip accidental stacks
  const short = raw.split("\n")[0].slice(0, 240);
  if (/未登录|need.?login|401/i.test(short)) {
    return `头条号未登录或会话失效，请打开头条号后台登录后重试${draft}`;
  }
  if (/拦截|403|challenge|a_bogus|msToken/i.test(short)) {
    return `头条号写接口被拦截（可能需打开后台页或换网络），请重试${draft}`;
  }
  return `${short}${draft}`;
}
