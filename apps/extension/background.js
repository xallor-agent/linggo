import { Bridge, VERSION, validEndpoint } from './local/bridge.js';
import { executeJob, recoverJournal } from './local/executor.js';
import { PLATFORMS, getPlatform, ensureAllTransports, listUiMeta } from './platforms/registry.js';
import { getCnblogsPatStatus, saveCnblogsPat } from './platforms/cnblogs/pat.js';
const storage=chrome.storage.local;
let busy=false;let refreshing=null;
const bridge=new Bridge(storage, async event=>{try{
 if(event.method==='connected'){const errors=await recoverJournal(storage,rpc);if(errors.length)bridge.error='部分执行回执尚未同步：'+errors.map(e=>e.message).join('；');await refreshAccounts();}
 if(event.method==='preview.present'&&event.data?.previewId)await showPreview(event.data.previewId);
 if(event.method==='changed'||event.method==='connected')await drain();
}catch(e){bridge.error=e.message;}});
const rpc=(method,params)=>bridge.request(method,params);
async function refreshAccounts(){
 if(busy)return rpc("platforms.list");
 if(refreshing)return refreshing;
 refreshing=collectAccounts();try{return await refreshing;}finally{refreshing=null;}
}
async function collectAccounts(){
 const platforms=await Promise.all(PLATFORMS.map(async p=>{
  if(p.authMode!=='browser'||!p.checkSession)return {platform:p.id,name:p.name,identity:'',displayName:p.name,available:false,capabilities:[],error:p.authMode==='server'?'此平台需要官方 API 凭证，当前扩展不执行投递':'当前版本暂不支持此平台投递',loginUrl:p.loginUrl};
  let a;try{a=await (p.checkIdentity?p.checkIdentity():p.checkSession());}catch(e){a={ok:false,error:e.message};}
  let capabilities=[...p.capabilities];if(p.id==='cnblogs'&&(await getCnblogsPatStatus())!=='present')capabilities=capabilities.filter(x=>x!=='publish');
  return {platform:p.id,name:p.name,identity:a.id?String(a.id):'',displayName:a.name||a.id||p.name,available:!!a.ok&&!!a.id,capabilities,error:a.error||(!a.id?'无法核实账号身份':''),loginUrl:p.loginUrl};
 }));
 await rpc('account.snapshot',{platforms});return rpc('platforms.list');
}
async function drain(){if(busy||!bridge.ready)return;if(refreshing)await refreshing;if(busy)return;busy=true;try{const {jobs}=await rpc('jobs.list');for(const job of jobs||[])if(job.status==='ready'&&job.instanceId===bridge.instanceId)await executeJob(job,{rpc,storage,adapter:getPlatform(job.platform)});}finally{busy=false;}}
async function showPreview(previewId){await storage.set({selectedPreview:previewId});await chrome.tabs.create({url:chrome.runtime.getURL('preview.html')+'?previewId='+encodeURIComponent(previewId)});}
const allowed=new Set(['system.status','preview.list','preview.get','platforms.list','jobs.list','job.get','publish.create','job.cancel','job.retry','config.get','config.set']);
async function message(msg,sender){
 const base=chrome.runtime.getURL('');if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(base)||!['popup.html','preview.html','options.html'].includes(new URL(sender.url).pathname.slice(1)))throw Error('禁止来自网页的操作');
 if(msg.type==='status')return {connected:bridge.ready,error:bridge.error,version:VERSION,instanceId:bridge.instanceId,...await storage.get(['endpoint','selectedPreview'])};
 if(msg.type==='connect'){if(msg.endpoint)await storage.set({endpoint:validEndpoint(msg.endpoint)});await bridge.connect(msg.code,true);return {connecting:true};}
 if(msg.type==='refresh'){const result=await refreshAccounts();void drain().catch(()=>{});return result;}
 if(msg.type==='platform-meta')return listUiMeta();
 if(msg.type==='open-preview'){await showPreview(msg.previewId);return {};}
 if(msg.type==='pat-status')return getCnblogsPatStatus();
 if(msg.type==='pat-save'){if(!sender.url.startsWith(base+'options.html'))throw Error('仅设置页可保存凭证');await saveCnblogsPat(msg.value);return getCnblogsPatStatus();}
 if(msg.type==='rpc'){
  if(msg.method==='intent.confirm'){if(!sender.url.startsWith(base+'preview.html'))throw Error('仅预览页可确认');const result=await rpc(msg.method,msg.params);void drain().catch(e=>{bridge.error=e.message;});return result;}
  if(!allowed.has(msg.method))throw Error('不允许的操作');return rpc(msg.method,msg.params);
 }
 throw Error('未知操作');
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{message(msg,sender).then(data=>respond({ok:true,data})).catch(e=>respond({ok:false,error:e.message}));return true;});
chrome.alarms.create('linggo-reconnect',{periodInMinutes:0.5});
chrome.alarms.onAlarm.addListener(()=>{if(bridge.ready){bridge.ping();void drain().catch(()=>{});}else void bridge.connect();});
setInterval(()=>bridge.ping(),20000);
void ensureAllTransports();void bridge.connect();
