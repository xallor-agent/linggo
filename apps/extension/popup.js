const PLATFORMS = [
  {
    id: "zhihu",
    name: "知乎",
    color: "#0066ff",
    loginUrl: "https://www.zhihu.com/signin",
    supported: true,
  },
  {
    id: "wechat_oa",
    name: "公众号",
    color: "#07c160",
    loginUrl: "https://mp.weixin.qq.com/",
    supported: false,
    note: "服务端凭证",
  },
  {
    id: "csdn",
    name: "CSDN",
    color: "#fc5531",
    loginUrl: "https://passport.csdn.net/login",
    supported: false,
  },
  {
    id: "toutiao",
    name: "头条号",
    color: "#ed4040",
    loginUrl: "https://mp.toutiao.com/",
    supported: false,
  },
  {
    id: "juejin",
    name: "掘金",
    color: "#1e80ff",
    loginUrl: "https://juejin.cn/login",
    supported: false,
  },
  {
    id: "jianshu",
    name: "简书",
    color: "#ea6f5a",
    loginUrl: "https://www.jianshu.com/sign_in",
    supported: false,
  },
  {
    id: "bilibili",
    name: "哔哩哔哩",
    color: "#fb7299",
    loginUrl: "https://passport.bilibili.com/login",
    supported: false,
  },
  {
    id: "xiaohongshu",
    name: "小红书",
    color: "#ff2442",
    loginUrl: "https://creator.xiaohongshu.com/",
    supported: false,
  },
];

/** @type {boolean} */
let bridgeConnected = false;

function shortLabel(name) {
  return name.slice(0, 1);
}

function formatTime(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
}

function setFeedback(text, kind = "info") {
  const el = document.getElementById("feedback");
  el.textContent = text || "";
  el.className = text ? `feedback ${kind}` : "feedback";
}

function setActionButton(connected, { busyLabel } = {}) {
  const btn = document.getElementById("claimBtn");
  if (busyLabel) {
    btn.disabled = true;
    btn.textContent = busyLabel;
    return;
  }
  btn.disabled = false;
  btn.textContent = connected ? "立即认领" : "重试连接";
  btn.classList.toggle("primary", true);
}

function isRecent(iso, maxMs = 25_000) {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  const age = Date.now() - t;
  return age >= 0 && age < maxMs;
}

async function probeApi(apiBase) {
  try {
    const res = await fetch(`${apiBase.replace(/\/$/, "")}/api/extension/status`, {
      method: "GET",
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = await res.json().catch(() => ({}));
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function renderPlatforms(states) {
  const list = document.getElementById("platformList");
  list.innerHTML = "";

  let available = 0;
  let needLogin = 0;
  let unchecked = 0;

  for (const p of PLATFORMS) {
    const state = states[p.id] || { kind: "unchecked" };
    if (state.kind === "ok") available += 1;
    else if (state.kind === "need_login") needLogin += 1;
    else unchecked += 1;

    const row = document.createElement("div");
    row.className = "platform-row";

    const icon = document.createElement("div");
    icon.className = "platform-icon";
    icon.style.background = p.color;
    icon.textContent = shortLabel(p.name);

    const main = document.createElement("div");
    main.className = "platform-main";

    const name = document.createElement("div");
    name.className = "platform-name";
    name.textContent = p.name;

    const status = document.createElement("div");
    status.className = "platform-status";
    if (state.kind === "ok") {
      status.classList.add("ok");
      status.textContent = state.detail || "可用";
    } else if (state.kind === "need_login") {
      status.classList.add("warn");
      status.textContent = "需登录";
    } else if (state.kind === "server") {
      status.textContent = p.note || "服务端配置";
    } else {
      status.textContent = "未检测";
    }

    main.append(name, status);
    row.append(icon, main);

    if (state.kind === "need_login" || state.kind === "unchecked") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "login-btn";
      btn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
          <path d="M10 17l5-5-5-5" />
          <path d="M15 12H3" />
        </svg>
        去登录
      `;
      btn.addEventListener("click", () => {
        chrome.tabs.create({ url: p.loginUrl });
      });
      row.append(btn);
    }

    list.append(row);
  }

  document.getElementById("platformSummary").textContent =
    `${available} 可用 · ${needLogin} 需登录 · ${unchecked} 未检测`;
}

/**
 * @param {{
 *   connected?: boolean,
 *   preserveFeedback?: boolean,
 *   clearFeedback?: boolean,
 * }} [opts]
 */
async function refresh(opts = {}) {
  const bridgeDot = document.getElementById("bridgeDot");
  const bridgeTitle = document.getElementById("bridgeTitle");
  const bridgeMeta = document.getElementById("bridgeMeta");
  const errEl = document.getElementById("err");
  const input = document.getElementById("apiBase");

  const status = await chrome.runtime.sendMessage({ type: "get-status" });
  const apiBase = status.apiBase || "http://127.0.0.1:5173";
  input.value = apiBase;
  errEl.textContent = status.lastError || "";

  const api = await probeApi(apiBase);
  const serverConnected = Boolean(api.ok && api.data?.connected);
  const localFresh =
    api.ok &&
    !status.lastError &&
    isRecent(status.lastConnectAt || status.lastTickAt);

  let connected =
    typeof opts.connected === "boolean"
      ? opts.connected
      : serverConnected || localFresh || bridgeConnected;

  // If we know SW just connected, keep green even if GET status lags.
  if (opts.connected === true) connected = true;
  if (opts.connected === false) connected = false;

  bridgeConnected = connected;

  const auth = await chrome.runtime.sendMessage({ type: "check-zhihu" });

  const states = {
    zhihu: auth?.ok
      ? { kind: "ok", detail: `可用 · ${auth.name || auth.id}` }
      : { kind: "need_login" },
    wechat_oa: { kind: "server" },
    csdn: { kind: "unchecked" },
    toutiao: { kind: "unchecked" },
    juejin: { kind: "unchecked" },
    jianshu: { kind: "unchecked" },
    bilibili: { kind: "unchecked" },
    xiaohongshu: { kind: "unchecked" },
  };

  renderPlatforms(states);
  setActionButton(connected);

  if (connected) {
    bridgeDot.className = "status-dot ok";
    bridgeTitle.textContent = "已连接 Linggo";
    bridgeMeta.textContent = `API · ${apiBase.replace(/^https?:\/\//, "")} · 最近 ${formatTime(status.lastTickAt || status.lastConnectAt)}`;
    if (opts.clearFeedback || !opts.preserveFeedback) setFeedback("");
  } else {
    bridgeDot.className = "status-dot bad";
    bridgeTitle.textContent = "未连接 Linggo";
    bridgeMeta.textContent = `API · ${apiBase.replace(/^https?:\/\//, "")}`;
    if (!opts.preserveFeedback) {
      setFeedback(
        `连接失败：${api.error || status.lastError || "无法访问 API"}。请先 pnpm dev，再点「重试连接」或右上角刷新。`,
        "bad",
      );
    }
  }
}

async function autoConnect() {
  setFeedback("");
  document.getElementById("bridgeTitle").textContent = "正在连接…";
  setActionButton(false, { busyLabel: "连接中…" });
  const result = await chrome.runtime.sendMessage({ type: "connect-now" });
  if (result?.ok) {
    await refresh({ connected: true, clearFeedback: true });
  } else {
    await refresh({
      connected: false,
      preserveFeedback: true,
    });
    setFeedback(
      `连接失败：${result?.error || "未知错误"}。请确认已 pnpm dev，然后点「重试连接」或刷新。`,
      "bad",
    );
  }
}

document.getElementById("refreshBtn").addEventListener("click", () => {
  void autoConnect();
});

document.getElementById("settingsBtn").addEventListener("click", () => {
  document.getElementById("settingsPanel").classList.toggle("open");
});

document.getElementById("saveApiBtn").addEventListener("click", async () => {
  const apiBase = document.getElementById("apiBase").value.trim();
  await chrome.runtime.sendMessage({ type: "set-api", apiBase });
  await autoConnect();
});

document.getElementById("claimBtn").addEventListener("click", async () => {
  const btn = document.getElementById("claimBtn");

  // Disconnected → reconnect instead of claim
  if (!bridgeConnected) {
    await autoConnect();
    return;
  }

  btn.disabled = true;
  btn.textContent = "认领中…";
  setFeedback("");
  try {
    const result = await chrome.runtime.sendMessage({ type: "tick-now", claim: true });
    if (!result?.ok) {
      const stillUp = Boolean(result?.connected);
      bridgeConnected = stillUp;
      setActionButton(stillUp, { busyLabel: "认领失败" });
      setFeedback(
        `认领失败：${result?.error || "未知错误"}。请点右上角刷新后重试。`,
        "bad",
      );
      await refresh({ connected: stillUp, preserveFeedback: true });
      window.setTimeout(() => setActionButton(bridgeConnected), 1600);
      return;
    }

    bridgeConnected = true;
    if (result.claimed > 0) {
      setActionButton(true, { busyLabel: "认领成功" });
      setFeedback(`认领成功：已处理 ${result.claimed} 个任务。`, "ok");
      await refresh({ connected: true, preserveFeedback: true });
      window.setTimeout(() => {
        setFeedback("");
        setActionButton(true);
      }, 1600);
    } else {
      // Idle claim: status already says connected — no extra banner
      await refresh({ connected: true, clearFeedback: true });
    }
  } catch (err) {
    setActionButton(bridgeConnected, { busyLabel: "认领失败" });
    setFeedback(
      `认领失败：${err instanceof Error ? err.message : String(err)}。请点刷新重试。`,
      "bad",
    );
    await refresh({ preserveFeedback: true });
    window.setTimeout(() => setActionButton(bridgeConnected), 1600);
  }
});

void autoConnect();
