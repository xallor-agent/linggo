import { getPlatform as registeredPlatform } from "../platforms/registry.js";
import { getMediaProvider as registeredMedia } from "../platforms/media/registry.js";

async function activeTab() { return (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]; }
async function executeEditor(tabId, command, operation, payload) {
  const results = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: command, args: [operation, payload] });
  return results[0]?.result;
}
function sameTarget(now, target) { return now?.supported && now.platformId === target?.platformId && now.tabId === target.tabId && now.url === target?.url && now.kind === target?.kind && now.format === target?.format && now.fingerprint === target?.fingerprint; }
async function platformFor(id, isEnabled, getPlatform, getMediaProvider) {
  const platform = getPlatform(id);
  if (!platform?.manualImport?.command || !getMediaProvider(platform.mediaProviderId)?.upload) throw Error("平台不支持当前页导入");
  if (!await isEnabled(id)) throw Error("平台未启用，请先在设置中启用");
  return platform;
}
async function identity(platform) {
  const probe = platform.checkIdentity || platform.checkSession;
  const auth = typeof probe === "function" ? await probe.call(platform) : null;
  if (!auth?.ok || !auth.id) throw Error(`无法核实 ${platform.name} 账号，请先登录`);
  return String(auth.id);
}

export function createImportRuntime({ isEnabled = async () => true, getPlatform = registeredPlatform, getMediaProvider = registeredMedia, storage = globalThis.chrome?.storage.local, active = activeTab, call = executeEditor } = {}) {
  let session = null, starting = false, operating = false;
  const busy = () => starting || operating || (!!session && Date.now() < session.expires);
  const inspect = async (platform, tab) => {
    const result = await call(tab.id, platform.manualImport.command, "inspect", {});
    const format = platform.manualImport.formats?.[result?.kind];
    return result?.supported && format ? { ...result, format, platformId: platform.id, platformName: platform.name, tabId: tab.id } : { supported: false };
  };
  async function message(msg) {
    if (msg.type === "import.inspect") {
      const platform = await platformFor(msg.platformId, isEnabled, getPlatform, getMediaProvider), tab = await active();
      if (!tab) return { supported: false };
      try { return await inspect(platform, tab); } catch { return { supported: false }; }
    }
    if (msg.type === "import.begin") {
      if (busy()) throw Error("已有导入正在进行");
      starting = true;
      try {
        if (msg.platformId && msg.platformId !== msg.target?.platformId) throw Error("导入平台与编辑器目标不一致");
        const platform = await platformFor(msg.target?.platformId, isEnabled, getPlatform, getMediaProvider), tab = await active();
        if (!tab || tab.id !== msg.target?.tabId) throw Error("当前标签页已改变，请重新打开导入");
        const now = await inspect(platform, tab);
        if (!sameTarget(now, msg.target)) throw Error("平台、编辑器或正文已变化，请重新打开导入");
        if (!now.empty && msg.replace !== true) throw Error("请确认替换当前正文");
        const account = await identity(platform), backup = await call(tab.id, platform.manualImport.command, "backup", {});
        if (backup?.kind !== now.kind || backup.url !== now.url || typeof backup.content !== "string" || (!now.empty && !backup.content.trim())) throw Error("无法备份当前正文，导入已停止");
        await storage.set({ manualImportBackup: { ...backup, platformId: platform.id, platformName: platform.name } });
        session = { id: crypto.randomUUID(), target: now, replace: msg.replace === true, identity: account, uploads: new Map(), expires: Date.now() + 300000 };
        return { sessionId: session.id };
      } finally { starting = false; }
    }
    if (!session || msg.sessionId !== session.id || Date.now() > session.expires) throw Error("导入会话已结束，请重新打开导入");
    if (msg.type === "import.end") { session = null; return {}; }
    if (operating) throw Error("导入操作正在进行");
    operating = true;
    const current = session;
    try {
      const platform = await platformFor(current.target.platformId, isEnabled, getPlatform, getMediaProvider), tab = await active();
      if (!tab || tab.id !== current.target.tabId) throw Error("标签页已切换，导入已停止");
      if (!sameTarget(await inspect(platform, tab), current.target)) throw Error("编辑页面或正文发生变化，导入已停止");
      if (await identity(platform) !== current.identity) throw Error(`${platform.name} 账号已改变，导入停止`);
      if (msg.type === "import.upload") {
        if (typeof msg.data !== "string" || msg.data.length > 28 * 1024 * 1024 || !/^data:image\/(png|jpeg|gif|webp);base64,/.test(msg.data)) throw Error("无效图片或图片过大");
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(msg.data))), (byte) => byte.toString(16).padStart(2, "0")).join("");
        try {
          if (!current.uploads.has(hash)) current.uploads.set(hash, getMediaProvider(platform.mediaProviderId).upload(msg.data));
          return { url: await current.uploads.get(hash) };
        } catch (error) {
          session = null;
          throw error;
        }
      }
      if (msg.type === "import.write") {
        if (typeof msg.markdown !== "string" || typeof msg.html !== "string" || msg.markdown.length + msg.html.length > 20 * 1024 * 1024) throw Error("导入正文过大");
        session = null;
        return await call(tab.id, platform.manualImport.command, "write", { expected: current.target, replace: current.replace, markdown: msg.markdown, html: msg.html });
      }
      throw Error("不支持的导入操作");
    } finally { operating = false; }
  }
  return { importMessage: message, manualImportBusy: busy };
}
