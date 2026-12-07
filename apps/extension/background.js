import {importMessage,manualImportBusy} from './import/runtime.js';
import { assertUiOperation } from './local/ui-policy.js';
import { probePlatformAccount } from './local/accounts.js';
import { Bridge, VERSION } from './local/bridge.js';
import { executeJob, recoverJournal } from './local/executor.js';
import { PLATFORMS, getPlatform, ensureAllTransports, listUiMeta } from './platforms/registry.js';
import { getCnblogsPatStatus, saveCnblogsPat } from './platforms/cnblogs/pat.js';
const storage=chrome.storage.local;
let busy=false;let refreshing=null;const platformCache=new Map();
const bridge=new Bridge(storage, async event=>{try{
 if(event.method==='connected'){const errors=await recoverJournal(storage,rpc);if(errors.length)bridge.error='部分执行回执尚未同步：'+errors.map(e=>e.message).join('；');await refreshAccounts();}
 if(event.method==='preview.present'&&event.data?.previewId)await showPreview(event.data.previewId);
 if(event.method==='changed'||event.method==='connected')await drain();
}catch(e){bridge.error=e.message;}});
const rpc=(method,params)=>bridge.request(method,params);
async function refreshAccounts(){
 if(busy)return {platforms:[...platformCache.values()]};
 if(refreshing)return refreshing;
 refreshing=collectAccounts();try{return await refreshing;}finally{refreshing=null;}
}
async function probeOne(platformId){
 const platform=getPlatform(platformId);if(!platform)throw Error('未知平台');
 if(busy&&platformCache.has(platformId))return platformCache.get(platformId);
 const row=await probePlatformAccount(platform,getCnblogsPatStatus,async()=>rpc('wechat.config.get'));platformCache.set(platformId,row);return row;
}
async function collectAccounts(){
 const platforms=await Promise.all(PLATFORMS.map(p=>probeOne(p.id)));
 if(bridge.ready){await rpc('account.snapshot',{platforms});return rpc('platforms.list');}
 return {platforms};
}
async function drain(){if(busy||manualImportBusy()||!bridge.ready)return;if(refreshing)await refreshing;if(busy||manualImportBusy())return;busy=true;try{const {jobs}=await rpc('jobs.list');for(const job of jobs||[])if(job.status==='ready'&&job.instanceId===bridge.instanceId){if(getPlatform(job.platform)?.authMode==='server')await rpc('wechat.execute',{jobId:job.jobId,executionKey:job.executionKey});else await executeJob(job,{rpc,storage,adapter:getPlatform(job.platform)});};}finally{busy=false;}}
async function showPreview(previewId){await storage.set({selectedPreview:previewId});await chrome.tabs.create({url:chrome.runtime.getURL('preview.html')+'?previewId='+encodeURIComponent(previewId)});}
async function message(msg,sender){
 const base=chrome.runtime.getURL('');assertUiOperation(msg,sender,chrome.runtime.id,base);
 if(msg.type.startsWith('import.')){if(busy)throw Error('正在执行发布任务，请稍后导入');return importMessage(msg);}
 if(msg.type==='status')return {connected:bridge.ready,error:bridge.error,version:VERSION,instanceId:bridge.instanceId,...await storage.get(['selectedPreview'])};
 if(msg.type==='connect'){await bridge.connect(true);return {connecting:true};}
 if(msg.type==='refresh'){const result=await refreshAccounts();void drain().catch(()=>{});return result;}
 if(msg.type==='platform-meta')return listUiMeta();
 if(msg.type==='accounts')return {platforms:[...platformCache.values()]};
 if(msg.type==='sync-accounts'){if(bridge.ready)await rpc('account.snapshot',{platforms:[...platformCache.values()]});return {};}
 if(msg.type==='platform-state')return (await probeOne(msg.platformId)).state;
 if(msg.type==='open-preview'){await showPreview(msg.previewId);return {};}
 if(msg.type==='pat-status')return getCnblogsPatStatus();
 if(msg.type==='pat-save'){if(!sender.url.startsWith(base+'popup.html'))throw Error('仅设置页可保存凭证');await saveCnblogsPat(msg.value);return getCnblogsPatStatus();}
 if(msg.type==='rpc'){
  if(msg.method==='intent.confirm'){const result=await rpc(msg.method,msg.params);void drain().catch(e=>{bridge.error=e.message;});return result;}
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
