/**
 * Side panel UI — renders platform registry + auth states from the SW.
 * Does not call platform APIs directly (MV3 cookie/host context lives in SW).
 *
 * Load order:
 * 1) list platform rows immediately (status = 检测中…)
 * 2) probe each platform status into the status line
 * 3) connect Linggo API in parallel (bridge card)
 */

/** @type {boolean} */
let bridgeConnected = false;

/** @type {import('./platforms/types.js').UiPlatformMeta[]} */
let platformMeta = [];

/** @type {Record<string, import('./platforms/types.js').UiPlatformState>} */
let platformStates = {};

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

function checkingStates() {
  /** @type {Record<string, import('./platforms/types.js').UiPlatformState>} */
  const states = {};
  for (const p of platformMeta) {
    if (p.authMode === "server") {
      states[p.id] = { kind: "server", detail: p.note || "服务端配置" };
    } else if (p.authMode === "browser") {
      states[p.id] = { kind: "checking" };
    } else {
      states[p.id] = { kind: "unchecked" };
    }
  }
  return states;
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

async function loadPlatformMeta() {
  try {
    const res = await chrome.runtime.sendMessage({ type: "list-platforms" });
    platformMeta = Array.isArray(res?.platforms) ? res.platforms : [];
  } catch (err) {
    platformMeta = [];
    throw new Error(
      `扩展后台未就绪（${err instanceof Error ? err.message : String(err)}）。请到 chrome://extensions 重新加载本扩展。`,
    );
  }
}

/**
 * @param {Record<string, import('./platforms/types.js').UiPlatformState>} [states]
 */
function renderPlatforms(states) {
  if (states) platformStates = { ...states };
  const list = document.getElementById("platformList");
  list.innerHTML = "";

  let available = 0;
  let needLogin = 0;
  let needBlog = 0;
  let pendingConfirm = 0;
  let needReload = 0;
  let unchecked = 0;
  let checking = 0;

  for (const p of platformMeta) {
    const state = platformStates[p.id] || { kind: "checking" };
    if (state.kind === "ok") available += 1;
    else if (state.kind === "need_login") needLogin += 1;
    else if (state.kind === "need_setup") {
      if (state.setupKind === "reload") needReload += 1;
      else if (state.setupKind === "confirm") pendingConfirm += 1;
      else needBlog += 1;
    } else if (state.kind === "checking") checking += 1;
    else if (state.kind !== "server") unchecked += 1;

    const row = document.createElement("div");
    row.className = "platform-row";
    row.dataset.platformId = p.id;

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
      const caps = Array.isArray(p.capabilities) ? p.capabilities : [];
      const features = p.features || {};
      const detectOnly =
        caps.includes("detect") && !caps.includes("draft") && !caps.includes("publish");
      const draftOnly =
        (features.draft === true || caps.includes("draft")) &&
        features.publish !== true &&
        !caps.includes("publish");
      const base = state.detail || "可用";
      if (detectOnly) {
        status.textContent = `${base} · 仅登录检测`;
      } else if (draftOnly) {
        status.textContent = `${base} · 仅草稿`;
      } else {
        status.textContent = base;
      }
    } else if (state.kind === "need_login") {
      status.classList.add("warn");
      status.textContent = "需登录";
    } else if (state.kind === "need_setup") {
      status.classList.add("warn");
      status.textContent = state.detail || "未开通";
    } else if (state.kind === "server") {
      status.textContent = state.detail || p.note || "服务端配置";
    } else if (state.kind === "checking") {
      status.classList.add("muted");
      status.textContent = "检测中…";
    } else {
      status.textContent = "未检测";
    }

    main.append(name, status);
    row.append(icon, main);

    if (state.kind === "need_login" || state.kind === "unchecked" || state.kind === "need_setup") {
      const href =
        state.kind === "need_setup" ? state.actionUrl || p.loginUrl : p.loginUrl;
      if (!href) {
        /* adapter forgot setupUrl — still show status, no dead CTA */
      } else {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "login-btn";
        const label =
          state.kind === "need_setup" ? state.actionLabel || "去开通" : "去登录";
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "2");
        svg.innerHTML =
          '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="M10 17l5-5-5-5" /><path d="M15 12H3" />';
        const labelNode = document.createTextNode(label);
        btn.append(svg, labelNode);
        btn.addEventListener("click", () => {
          chrome.tabs.create({ url: href });
        });
        row.append(btn);
      }
    }

    list.append(row);
  }

  const summary = document.getElementById("platformSummary");
  const setupTotal = needBlog + pendingConfirm + needReload;
  const settled = available + needLogin + setupTotal + unchecked;
  /** @type {string[]} */
  const setupParts = [];
  if (needBlog > 0) setupParts.push(`${needBlog} 未开通`);
  if (pendingConfirm > 0) setupParts.push(`${pendingConfirm} 待确认`);
  if (needReload > 0) setupParts.push(`${needReload} 需重载`);
  const setupPart = setupParts.length ? ` · ${setupParts.join(" · ")}` : "";

  if (checking > 0 && settled === 0) {
    summary.textContent = "检测中…";
  } else if (checking > 0) {
    summary.textContent = `${available} 可用 · ${needLogin} 需登录${setupPart} · ${checking} 检测中`;
  } else {
    summary.textContent = `${available} 可用 · ${needLogin} 需登录${setupPart} · ${unchecked} 未检测`;
  }
}

/**
 * @param {string} platformId
 * @param {import('./platforms/types.js').UiPlatformState} state
 */
function patchPlatformState(platformId, state) {
  platformStates[platformId] = state;
  renderPlatforms();
}

/**
 * Probe each browser platform; SW returns UiPlatformState (popup does not map AuthResult).
 */
async function loadPlatformStatesProgressive() {
  if (!platformMeta.length) await loadPlatformMeta();
  renderPlatforms(checkingStates());

  await Promise.all(
    platformMeta.map(async (p) => {
      if (p.authMode === "server") {
        patchPlatformState(p.id, { kind: "server", detail: p.note || "服务端配置" });
        return;
      }
      if (p.authMode !== "browser") {
        patchPlatformState(p.id, { kind: "unchecked" });
        return;
      }
      try {
        const result = await chrome.runtime.sendMessage({
          type: "check-platform",
          platformId: p.id,
        });
        patchPlatformState(
          p.id,
          result?.state || {
            kind: "need_login",
            error: result?.error || "检测失败",
          },
        );
      } catch (err) {
        patchPlatformState(p.id, {
          kind: "need_login",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }),
  );
}

/**
 * @param {{
 *   connected?: boolean,
 *   preserveFeedback?: boolean,
 *   clearFeedback?: boolean,
 *   skipAuth?: boolean,
 * }} [opts]
 */
async function refresh(opts = {}) {
  const bridgeDot = document.getElementById("bridgeDot");
  const bridgeTitle = document.getElementById("bridgeTitle");
  const bridgeMeta = document.getElementById("bridgeMeta");
  const errEl = document.getElementById("err");
  const input = document.getElementById("apiBase");

  if (!platformMeta.length) await loadPlatformMeta();
  if (!document.getElementById("platformList").children.length) {
    renderPlatforms(checkingStates());
  }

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

  if (opts.connected === true) connected = true;
  if (opts.connected === false) connected = false;

  bridgeConnected = connected;

  if (!opts.skipAuth) {
    await loadPlatformStatesProgressive();
  }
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
  document.getElementById("bridgeDot").className = "status-dot";
  setActionButton(false, { busyLabel: "连接中…" });
  try {
    await loadPlatformMeta();
    // Show every platform row immediately; status fills in progressively.
    renderPlatforms(checkingStates());

    const connectPromise = chrome.runtime.sendMessage({ type: "connect-now" });
    const authPromise = loadPlatformStatesProgressive();
    const [result] = await Promise.all([connectPromise, authPromise]);

    if (result?.ok) {
      await refresh({ connected: true, clearFeedback: true, skipAuth: true });
    } else {
      await refresh({
        connected: false,
        preserveFeedback: true,
        skipAuth: true,
      });
      setFeedback(
        `连接失败：${result?.error || "未知错误"}。请确认已 pnpm dev，然后点「重试连接」或刷新。`,
        "bad",
      );
    }
  } catch (err) {
    bridgeConnected = false;
    setActionButton(false);
    document.getElementById("bridgeDot").className = "status-dot bad";
    document.getElementById("bridgeTitle").textContent = "扩展异常";
    document.getElementById("bridgeMeta").textContent = "API · —";
    if (!platformMeta.length) {
      document.getElementById("platformSummary").textContent = "无法检测平台";
    }
    setFeedback(err instanceof Error ? err.message : String(err), "bad");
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
      await refresh({ connected: stillUp, preserveFeedback: true, skipAuth: true });
      window.setTimeout(() => setActionButton(bridgeConnected), 1600);
      return;
    }

    bridgeConnected = true;
    if (result.claimed > 0) {
      setActionButton(true, { busyLabel: "认领成功" });
      setFeedback(`认领成功：已处理 ${result.claimed} 个任务。`, "ok");
      await refresh({ connected: true, preserveFeedback: true, skipAuth: true });
      window.setTimeout(() => {
        setFeedback("");
        setActionButton(true);
      }, 1600);
    } else {
      await refresh({ connected: true, clearFeedback: true, skipAuth: true });
    }
  } catch (err) {
    setActionButton(bridgeConnected, { busyLabel: "认领失败" });
    setFeedback(
      `认领失败：${err instanceof Error ? err.message : String(err)}。请点刷新重试。`,
      "bad",
    );
    await refresh({ preserveFeedback: true, skipAuth: true });
    window.setTimeout(() => setActionButton(bridgeConnected), 1600);
  }
});

void autoConnect();
