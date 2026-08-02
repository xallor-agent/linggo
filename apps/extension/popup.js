async function refresh() {
  const zhihuEl = document.getElementById("zhihu");
  const apiEl = document.getElementById("api");
  const lastEl = document.getElementById("last");
  const errEl = document.getElementById("err");
  const input = document.getElementById("apiBase");

  const status = await chrome.runtime.sendMessage({ type: "get-status" });
  input.value = status.apiBase || "http://127.0.0.1:3000";
  apiEl.textContent = status.apiBase || "http://127.0.0.1:3000";
  lastEl.textContent = status.lastResult
    ? `${status.lastResult} @ ${status.lastTickAt || "—"}`
    : status.lastTickAt || "尚未 tick";
  errEl.textContent = status.lastError || "";

  const auth = await chrome.runtime.sendMessage({ type: "check-zhihu" });
  if (auth?.ok) {
    zhihuEl.textContent = `已登录（${auth.name || auth.id}）`;
    zhihuEl.className = "ok";
  } else {
    zhihuEl.textContent = auth?.error || "未登录";
    zhihuEl.className = "bad";
  }
}

document.getElementById("save").addEventListener("click", async () => {
  const apiBase = document.getElementById("apiBase").value.trim();
  await chrome.runtime.sendMessage({ type: "set-api", apiBase });
  await refresh();
});

document.getElementById("tick").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "tick-now" });
  await refresh();
});

void refresh();
