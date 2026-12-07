import {csdnEditorCommand} from '../platforms/csdn/editor.js';
import {uploadCsdnImage} from '../platforms/media/csdn-obs.js';
import {getPlatform} from '../platforms/registry.js';
let session=null,starting=false;
export function manualImportBusy(){return starting||!!session&&Date.now()<session.expires;}
async function active(){const tabs=await chrome.tabs.query({active:true,lastFocusedWindow:true});return tabs[0];}
async function call(tabId,command,payload){const results=await chrome.scripting.executeScript({target:{tabId},world:'MAIN',func:csdnEditorCommand,args:[command,payload]});return results[0]?.result;}
export async function importMessage(msg){
 if(msg.type==='import.inspect'){
  const tab=await active();let origin;try{origin=new URL(tab?.url).origin;}catch{return {supported:false};}if(!['https://editor.csdn.net','https://mp.csdn.net'].includes(origin))return {supported:false};
  try{return {...await call(tab.id,'inspect',{}),tabId:tab.id};}catch{return {supported:false};}
 }
 if(msg.type==='import.begin'){
  if(manualImportBusy())throw Error('已有导入正在进行');
  starting=true;try{
  const tab=await active();if(tab?.id!==msg.target?.tabId)throw Error('当前标签页已改变，请重新打开导入');
  const now=await call(tab.id,'inspect',{});
  if(!now?.supported||now.url!==msg.target.url||now.kind!==msg.target.kind||now.fingerprint!==msg.target.fingerprint)throw Error('编辑器或正文已变化，请重新打开导入');
  if(!now.empty&&!msg.replace)throw Error('请确认替换当前正文');
  const auth=await getPlatform('csdn').checkIdentity();if(!auth.ok)throw Error('请先登录 CSDN');
  const backup=await call(tab.id,'backup',{});await chrome.storage.local.set({manualImportBackup:backup});
  session={id:crypto.randomUUID(),target:{...now,tabId:tab.id},replace:!!msg.replace,identity:auth.id,uploads:new Map(),expires:Date.now()+300000};return {sessionId:session.id};
  }finally{starting=false;}
 }
 if(!session||msg.sessionId!==session.id||Date.now()>session.expires)throw Error('导入会话已结束，请重新打开导入');
 if(msg.type==='import.end'){session=null;return {};}
 const current=session;current.expires=Date.now()+300000;
 const tab=await active();if(tab?.id!==current.target.tabId)throw Error('标签页已切换，导入已停止');
 const now=await call(tab.id,'inspect',{});
 if(!now?.supported||now.url!==current.target.url||now.kind!==current.target.kind||now.fingerprint!==current.target.fingerprint)throw Error('编辑页面或正文发生变化，导入已停止');
 if(msg.type==='import.upload'){
  if(typeof msg.data!=='string'||msg.data.length>28*1024*1024||!/^data:image\/(png|jpeg|gif|webp);base64,/.test(msg.data))throw Error('无效图片或图片过大');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(msg.data))),b=>b.toString(16).padStart(2,'0')).join('');
  if(!current.uploads.has(hash))current.uploads.set(hash,uploadCsdnImage(msg.data));
  return {url:await current.uploads.get(hash)};
 }
 if(msg.type==='import.write'){
  if(typeof msg.markdown!=='string'||typeof msg.html!=='string'||msg.markdown.length+msg.html.length>20*1024*1024)throw Error('导入正文过大');
  const auth=await getPlatform('csdn').checkIdentity();if(!auth.ok||auth.id!==current.identity)throw Error('CSDN 账号已改变，导入停止');
  // Consume before the external editor write; lost replies cannot replay this write.
  session=null;
  return call(tab.id,'write',{expected:current.target,replace:current.replace,markdown:msg.markdown,html:msg.html});
 }
 throw Error('不支持的导入操作');
}
