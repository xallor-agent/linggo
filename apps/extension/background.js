import {PlatformSelection} from './local/platform-selection.js';
import {createImportRuntime} from './import/runtime.js';
import { assertUiOperation } from './local/ui-policy.js';
import { probePlatformAccount } from './local/accounts.js';
import { Bridge, VERSION } from './local/bridge.js';
import { executeJob, recoverJournal } from './local/executor.js';
import { PLATFORMS, getPlatform, ensureAllTransports, listUiMeta } from './platforms/registry.js';
import { getCnblogsPatStatus, saveCnblogsPat } from './platforms/cnblogs/pat.js';
const storage=chrome.storage.local;
const selection=new PlatformSelection(storage,PLATFORMS.map(p=>p.id));
const importRuntime=createImportRuntime({isEnabled:id=>selection.has(id)});
const importMessage=importRuntime.importMessage;
const manualImportBusy=importRuntime.manualImportBusy;
let busy=false,changingSelection=false;let refreshing=null;const platformCache=new Map();
const bridge=new Bridge(storage, async event=>{try{
 if(event.method==='connected'){const errors=await recoverJournal(storage,rpc);if(errors.length)bridge.error='部分执行回执尚未同步：'+errors.map(e=>e.message).join('；');await refreshAccounts();}
 if(event.method==='preview.present'&&event.data?.previewId){const preview=await rpc('preview.get',{previewId:event.data.previewId});if(await selection.has(preview.platform))await showPreview(event.data.previewId);}
 if(event.method==='changed'||event.method==='connected')await drain();
}catch(e){bridge.error=e.message;}});
const rpc=(method,params)=>bridge.request(method,params);
async function refreshAccounts(){
 if(busy)return {platforms:[...platformCache.values()]};
 if(refreshing)return refreshing;
 refreshing=collectAccounts();try{return await refreshing;}finally{refreshing=null;}
}
async function probeOne(platformId){
 if(!await selection.has(platformId))throw Error('平台未启用');
 const platform=getPlatform(platformId);if(!platform)throw Error('未知平台');
 if(busy&&platformCache.has(platformId))return platformCache.get(platformId);
 const row=await probePlatformAccount(platform,getCnblogsPatStatus,async()=>rpc('wechat.config.get'));if(await selection.has(platformId))platformCache.set(platformId,row);return row;
}
async function collectAccounts(){
 let platforms=await Promise.all((await selection.get()).map(id=>probeOne(id)));
 const enabled=await selection.get();platforms=platforms.filter(p=>enabled.includes(p.platform));
 if(bridge.ready){await rpc('account.snapshot',{platforms});return rpc('platforms.list');}
 return {platforms};
}
async function drain(){if(busy||changingSelection||manualImportBusy()||!bridge.ready)return;if(refreshing)await refreshing;if(busy||changingSelection||manualImportBusy())return;busy=true;try{const {jobs}=await rpc('jobs.list');for(const job of jobs||[])if(job.status==='ready'&&job.instanceId===bridge.instanceId&&await selection.has(job.platform)){if(getPlatform(job.platform)?.authMode==='server')await rpc('wechat.execute',{jobId:job.jobId,executionKey:job.executionKey});else await executeJob(job,{rpc,storage,adapter:getPlatform(job.platform)});};}finally{busy=false;}}
async function showPreview(previewId){await storage.set({selectedPreview:previewId});await chrome.tabs.create({url:chrome.runtime.getURL('preview.html')+'?previewId='+encodeURIComponent(previewId)});}
async function message(msg,sender){
 const base=chrome.runtime.getURL('');assertUiOperation(msg,sender,chrome.runtime.id,base);
 if(msg.type.startsWith('import.')){if(msg.type!=='import.end'&&!msg.platformId&&!msg.target?.platformId)throw Error('缺少导入平台');const platformId=msg.platformId||msg.target.platformId;if(msg.type!=='import.end'&&!await selection.has(platformId))throw Error('请先在设置中启用目标平台');if(busy)throw Error('正在执行发布任务，请稍后导入');return importMessage(msg);}
 if(msg.type==='status')return {connected:bridge.ready,error:bridge.error,version:VERSION,instanceId:bridge.instanceId,...await storage.get(['selectedPreview'])};
 if(msg.type==='connect'){await bridge.connect(true);return {connecting:true};}
 if(msg.type==='refresh'){const result=await refreshAccounts();void drain().catch(()=>{});return result;}
 if(msg.type==='platform-catalog')return {platforms:listUiMeta(),enabled:await selection.get()};
 if(msg.type==='platform-selection'){
  if(busy||changingSelection||manualImportBusy())throw Error('正在执行任务，请完成后再修改平台');
  changingSelection=true;try{
  if(refreshing)await refreshing;
  const enabled=await selection.set(msg.enabled);for(const id of platformCache.keys())if(!enabled.includes(id))platformCache.delete(id);
  if(bridge.ready)await rpc('account.snapshot',{platforms:[...platformCache.values()]});
  return {enabled};
  }finally{changingSelection=false;}
 }
 if(msg.type==='platform-meta'){const enabled=await selection.get();return listUiMeta().filter(p=>enabled.includes(p.id));}
 if(msg.type==='accounts')return {platforms:[...platformCache.values()]};
 if(msg.type==='sync-accounts'){if(bridge.ready)await rpc('account.snapshot',{platforms:[...platformCache.values()]});return {};}
 if(msg.type==='platform-state')return (await probeOne(msg.platformId)).state;
 if(msg.type==='open-preview'){await showPreview(msg.previewId);return {};}
 if(msg.type==='pat-status'&&!await selection.has('cnblogs'))throw Error('平台未启用');
 if(msg.type==='pat-save'&&!await selection.has('cnblogs'))throw Error('平台未启用');
 if(msg.type==='pat-status')return getCnblogsPatStatus();
 if(msg.type==='pat-save'){if(!sender.url.startsWith(base+'popup.html'))throw Error('仅设置页可保存凭证');await saveCnblogsPat(msg.value);return getCnblogsPatStatus();}
 if(msg.type==='rpc'){
  if(msg.method.startsWith('wechat.config.')&&!await selection.has('wechat_oa'))throw Error('平台未启用');
  if(msg.method==='intent.confirm'){const job=await rpc('job.get',{jobId:msg.params?.jobId});if(!await selection.has(job.platform))throw Error('平台未启用');const result=await rpc(msg.method,msg.params);void drain().catch(e=>{bridge.error=e.message;});return result;}
  const result=await rpc(msg.method,msg.params);if(msg.method==='wechat.config.save')await refreshAccounts();return result;
 }
 throw Error('未知操作');
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{message(msg,sender).then(data=>respond({ok:true,data})).catch(e=>respond({ok:false,error:e.message}));return true;});
chrome.alarms.create('linggo-reconnect',{periodInMinutes:0.5});
chrome.alarms.onAlarm.addListener(()=>{if(bridge.ready){bridge.ping();void drain().catch(()=>{});}else void bridge.connect();});
setInterval(()=>bridge.ping(),20000);
void ensureAllTransports();void bridge.connect();

if(chrome.sidePanel?.setPanelBehavior)void chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true});
