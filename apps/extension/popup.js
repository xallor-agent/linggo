import {initImportPanel} from './import/panel.js';
import { platformIconUrl } from './platforms/shared/platform-icons.js';
import { initWechatSettings } from './local/wechat-settings.js';
import { WINDOWS_INSTALL_COMMAND, RELEASE_URL } from './local/release.js';
import { pendingJobActions } from './local/pending-actions.js';
let platformMeta=[],platformStates={},rowToast=null,bridgeConnected=false;
const $=id=>document.getElementById(id);
async function send(type,params={}){const r=await chrome.runtime.sendMessage({type,...params});if(!r?.ok)throw Error(r?.error||'后台未响应');return r.data;}
const rpc=(method,params={})=>send('rpc',{method,params});
const wechatSettings=initWechatSettings({rpc,changed:()=>void safe(refreshPlatforms)()});
const importer=initImportPanel(send);
const safe=fn=>async()=>{try{await fn();}catch(e){setFeedback(e.message,'bad');}};
function setFeedback(text,kind='info'){$('feedback').textContent=text;$('feedback').className=text?'feedback '+kind:'feedback';}
function openCnblogsPatDialog(){$('cnblogsPatDialog').classList.add('open');$('cnblogsPatDialog').setAttribute('aria-hidden','false');}
function closePat(){$('cnblogsPatDialog').classList.remove('open');$('cnblogsPatDialog').setAttribute('aria-hidden','true');$('cnblogsPatInput').value='';}
function renderPlatforms(states) {
  if (states) platformStates = { ...states };
  const list = document.getElementById("platformList");
  list.innerHTML = "";

  for (const p of platformMeta) {
    const state = platformStates[p.id] || { kind: "checking" };

    const row = document.createElement("div");
    row.className = "platform-row";
    row.dataset.platformId = p.id;

    const icon = document.createElement("img");
    icon.className = "platform-icon";
    icon.alt = "";
    icon.width = 28;
    icon.height = 28;
    icon.decoding = "async";
    icon.src = platformIconUrl(p.id);

    const main = document.createElement("div");
    main.className = "platform-main";

    const name = document.createElement("div");
    name.className = "platform-name";
    name.textContent = p.name;

    const status = document.createElement("div");
    status.className = "platform-status";
    if(state.error)status.title=state.error;
    if (state.kind === "ok") {
      const features = p.features || {};
      const cred = state.publishCredentialStatus;
      const detectOnly = features.detect === true && !features.draft && !features.publish;
      // Capability draft-only OR runtime credential none (cnblogs PAT).
      const draftOnly =
        cred === "none" ||
        (features.draft === true && features.publish !== true && !cred);
      const base = state.detail || "已登录";
      if (cred === "invalid") {
        status.classList.add("warn");
        status.textContent = base.includes("令牌失效") ? base : `${base} · 令牌失效`;
      } else {
        status.classList.add("ok");
        if (detectOnly) {
          status.textContent = `${base} · 仅登录检测`;
        } else if (draftOnly) {
          status.textContent = base.includes("仅草稿") ? base : `${base} · 仅草稿`;
          const help = document.createElement("button");
          help.type = "button";
          help.className = "help-btn";
          help.title =
            p.id === "cnblogs"
              ? "博客园登录态目前只写入草稿箱。要直发请配置个人访问令牌（Open API）。"
              : "当前仅支持发送到编辑区（草稿），不直发。";
          help.textContent = "?";
          help.addEventListener("click", (ev) => {
            ev.stopPropagation();
            setFeedback(help.title, "info");
          });
          status.append(" ", help);
        } else {
          status.textContent = base;
        }
      }
    } else if (state.kind === "need_login") {
      status.classList.add("warn");
      status.textContent = "需登录";
    } else if (state.kind === "need_setup") {
      status.classList.add("warn");
      status.textContent = state.detail || "未开通";
    } else if (state.kind === "server") {
      status.textContent = state.detail || p.note || '服务端配置';
    } else if (state.kind === "checking") {
      status.classList.add("muted");
      status.textContent = "检测中…";
    } else {
      status.textContent = "未检测";
    }

    main.append(name, status);
    row.append(icon, main);

    const credentialCta =
      state.kind === "ok" &&
      (state.publishCredentialStatus === "none" ||
        state.publishCredentialStatus === "invalid");

    if(p.credentialConfig==='wechat'){
      const btn=document.createElement('button');btn.type='button';btn.className='login-btn';btn.textContent=wechatSettings.configured?'修改配置':'去配置';btn.onclick=()=>void wechatSettings.open();row.append(btn);
    } else if (state.kind === "need_login" || state.kind === "unchecked" || state.kind === "need_setup") {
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
    } else if (credentialCta) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "login-btn";
      btn.textContent =
        state.actionLabel ||
        (state.publishCredentialStatus === "invalid" ? "重新配置" : "配置令牌");
      btn.addEventListener("click", () => {
        const tokensUrl =
          state.actionUrl || "https://account.cnblogs.com/settings/tokens";
        chrome.tabs.create({ url: tokensUrl });
        openCnblogsPatDialog();
      });
      row.append(btn);
    }

    if (rowToast?.platformId === p.id) {
      const toast = document.createElement("div");
      toast.className = "row-toast";
      toast.textContent = rowToast.text;
      row.append(toast);
    }

    if(p.manualImport){const button=document.createElement('button');button.type='button';button.className='login-btn';button.textContent='导入';button.dataset.manualImport=p.id;button.disabled=true;button.onclick=safe(()=>importer.open());row.append(button);}
    list.append(row);
  }
 void importer.refresh();
}


async function refreshBridge(){const s=await send('status');bridgeConnected=s.connected;$('bridgeDot').className='status-dot '+(s.connected?'ok':'bad');$('bridgeTitle').textContent=s.connected?'已连接 Linggo':'未连接 Linggo';$('bridgeMeta').textContent='本机连接 · v'+s.version;$('offlineInstall').hidden=s.connected;
if(s.connected){if(platformMeta.some(p=>p.id==='wechat_oa'))await wechatSettings.refresh();await recent();}}

const taskLabels={ready:'等待执行',executing:'正在投递',drafted:'已保存草稿',published:'已发布',submitted:'平台审核中',completed:'操作完成',failed:'操作失败',outcome_unknown:'需核实结果',cancelled:'已取消',simulated:'本地模拟'};
let recentSignature='';
function textNode(tag,text,cls){const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;}
async function recent(){
 const previewsResult=await rpc('preview.list');const enabled=new Set(platformMeta.map(p=>p.id));const previews=(previewsResult.previews||previewsResult).filter(p=>enabled.has(p.platform));const {jobs:allJobs}=await rpc('jobs.list');const jobs=allJobs.filter(j=>enabled.has(j.platform));
 const signature=JSON.stringify([previews.map(p=>p.id||p.previewId),jobs.map(j=>[j.id,j.status,j.updatedAt,j.intentHash])]);if(signature===recentSignature)return;recentSignature=signature;
 $('pendingItems').replaceChildren();
 // Keep every actionable intent, including conflicting draft and publish requests.
 for(const job of jobs.filter(j=>['awaiting_confirmation','ready','executing'].includes(j.status))){
  const card=textNode('div','','pending-item');const platform=platformMeta.find(p=>p.id===job.platform)?.name||job.platform;
  card.append(textNode('div',job.title,'pending-title'),textNode('div',`${platform} · ${job.identity} · ${job.actionLabel||(job.mode==='publish'?'公开发布':'保存草稿')}`,'pending-meta'));
  if(job.actionDetail)card.append(textNode('div',job.actionDetail,'pending-meta'));
   const actions=textNode('div','','pending-actions');const available=pendingJobActions(job);
   if(available.includes('confirm')){
    const confirm=textNode('button',job.actionLabel|| (job.mode==='publish'?`发布到${platform}`:`保存${platform}草稿`),'pill-btn primary');confirm.dataset.confirmJob=job.jobId;
    confirm.onclick=safe(async()=>{confirm.disabled=true;try{await rpc('intent.confirm',{jobId:job.jobId,intentHash:job.intentHash});setFeedback('已确认，正在处理','ok');await recent();}finally{confirm.disabled=false;}});actions.append(confirm);
   }else actions.append(textNode('span',taskLabels[job.status],'pending-meta'));
   if(available.includes('cancel')){const cancel=textNode('button','取消','pill-btn');cancel.onclick=safe(async()=>{await rpc('job.cancel',{jobId:job.jobId,requestId:crypto.randomUUID()});await recent();});actions.append(cancel);}
  for(const [i,ref] of (job.previewId?[{id:job.previewId}]:(job.previewRefs||[])).entries()){const preview=textNode('button',i?'预览 '+(i+1):'预览','pill-btn');preview.onclick=safe(()=>send('open-preview',{previewId:ref.id}));actions.append(preview);}card.append(actions);$('pendingItems').append(card);
 }
 $('pendingSection').hidden=!$('pendingItems').childElementCount;
 $('recentItems').replaceChildren();const seen=new Set();
 for(const item of previews){const key=item.contentHash?item.contentHash+':'+item.platform:(item.id||item.previewId);if(seen.has(key))continue;seen.add(key);if(seen.size>5)break;
  const row=textNode('div','','pending-item');const button=textNode('button',item.title+' · '+(platformMeta.find(p=>p.id===item.platform)?.name||item.platform),'pill-btn');button.onclick=safe(()=>send('open-preview',{previewId:item.previewId||item.id}));row.append(button);
  const latest=jobs.find(j=>j.previewId===(item.previewId||item.id)&&!['awaiting_confirmation','ready','executing'].includes(j.status));if(latest)row.append(textNode('div',taskLabels[latest.status]||'待处理','pending-meta'));$('recentItems').append(row);
 }
 for(const job of jobs.filter(j=>j.action&&!['awaiting_confirmation','ready','executing'].includes(j.status)).slice(0,5)){const row=textNode('div','','pending-item');row.append(textNode('div',job.actionLabel+' · '+job.title,'pending-title'),textNode('div',taskLabels[job.status]||'待处理','pending-meta'));$('recentItems').append(row);}
 $('recentSection').hidden=!$('recentItems').childElementCount;
}
async function refreshPlatforms(){platformMeta=await send('platform-meta');recentSignature='';renderPlatforms(Object.fromEntries(platformMeta.map(p=>[p.id,{kind:'checking'}])));await Promise.all(platformMeta.map(async p=>{try{platformStates[p.id]=await send('platform-state',{platformId:p.id});}catch(e){platformStates[p.id]={kind:'need_setup',detail:'检测失败',error:e.message,actionUrl:p.loginUrl,actionLabel:'打开平台'};}renderPlatforms();}));if(bridgeConnected)await send('sync-accounts');}
function openInstall(){const win=/Windows/i.test(navigator.userAgent);$('installHint').textContent=win?'Windows x64：复制命令到 PowerShell 执行，安装 CLI 和共享 Skill 后自动连接。':'当前自动安装支持 Windows x64；其他系统请查看源码安装说明。';$('installCommand').textContent=win?WINDOWS_INSTALL_COMMAND:'请查看源码安装说明';$('copyInstall').hidden=!win;$('releaseLink').href=RELEASE_URL;$('installDialog').classList.add('open');$('installDialog').setAttribute('aria-hidden','false');}
$('installBtn').onclick=()=>{if(savingSettings)return;closeSettings();openInstall();};$('installOfflineBtn').onclick=openInstall;$('closeInstall').onclick=()=>{$('installDialog').classList.remove('open');$('installDialog').setAttribute('aria-hidden','true');};
$('copyInstall').onclick=safe(async()=>{await navigator.clipboard.writeText(WINDOWS_INSTALL_COMMAND);$('copyInstall').textContent='已复制';});
$('refreshBtn').onclick=safe(async()=>{const button=$('refreshBtn');button.disabled=true;try{setFeedback('');if(!bridgeConnected)await send('connect');await refreshPlatforms();await refreshBridge();}finally{button.disabled=false;}});
let savingSettings=false;
function closeSettings(){if(savingSettings)return;$('settingsDialog').classList.remove('open');$('settingsDialog').setAttribute('aria-hidden','true');}
$('closeSettings').onclick=closeSettings;
$('settingsBtn').onclick=safe(async()=>{
 const {platforms,enabled}=await send('platform-catalog');$('platformChoices').replaceChildren();$('settingsMessage').textContent='';
 for(const platform of platforms){const label=document.createElement('label');label.style.cssText='display:flex;align-items:center;gap:6px';const input=document.createElement('input');input.type='checkbox';input.value=platform.id;input.checked=enabled.includes(platform.id);input.style.cssText='width:auto;height:auto;margin:0';label.append(input,document.createTextNode(platform.name));$('platformChoices').append(label);}
 $('autoPreview').disabled=!bridgeConnected;$('previewPreferenceHint').textContent=bridgeConnected?'':'连接本地服务后可修改预览偏好。';
 if(bridgeConnected){const cfg=await rpc('config.get');$('autoPreview').checked=cfg.previewAutoShow;$('autoPreview').dataset.revision=cfg.revision;}
 $('settingsDialog').classList.add('open');$('settingsDialog').setAttribute('aria-hidden','false');
});
$('savePrefs').onclick=async()=>{
 if(savingSettings)return;savingSettings=true;$('savePrefs').disabled=true;$('settingsMessage').textContent='';
 try{
  const enabled=[...$('platformChoices').querySelectorAll('input:checked')].map(input=>input.value);
  if(!$('autoPreview').disabled){const cfg=await rpc('config.set',{revision:Number($('autoPreview').dataset.revision),previewAutoShow:$('autoPreview').checked});$('autoPreview').dataset.revision=cfg.revision;}
  await send('platform-selection',{enabled});await refreshPlatforms();await refreshBridge();savingSettings=false;closeSettings();
 }catch(e){$('settingsMessage').textContent=e.message;}finally{savingSettings=false;$('savePrefs').disabled=false;}
};
$('cnblogsPatCancel').onclick=closePat;$('cnblogsPatSave').onclick=safe(async()=>{await send('pat-save',{value:$('cnblogsPatInput').value});closePat();await refreshPlatforms();});
void safe(async()=>{await refreshPlatforms();await refreshBridge();})();setInterval(()=>{void safe(refreshBridge)();void importer.refresh();},3000);

chrome.tabs.onActivated.addListener(()=>void importer.refresh());
chrome.tabs.onUpdated.addListener(()=>void importer.refresh());

// All bottom sheets share backdrop behavior; in-flight operations must not be interrupted by a stray click.
for(const [dialog,close,canClose] of [
 ['settingsDialog','closeSettings',()=>!savingSettings],
 ['installDialog','closeInstall',()=>true],
 ['wechatSettings','wechatCancel',()=>!$('wechatCancel').disabled],
 ['cnblogsPatDialog','cnblogsPatCancel',()=>true],
 ['manualImport','importClose',()=>$('importClose').textContent==='关闭'],
])$(dialog).addEventListener('click',event=>{if(event.target===$(dialog)&&canClose())$(close).click();});
