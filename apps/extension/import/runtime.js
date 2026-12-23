import {getPlatform} from '../platforms/registry.js';
import {getMediaProvider} from '../platforms/media/registry.js';

const idleTimeout=5*60*1000;
let session=null, operating=false;
export function manualImportBusy(){return operating||!!session&&Date.now()<session.expires;}

async function call(tabId,platform,command,payload={}){
 const [frame]=await chrome.scripting.executeScript({
  target:{tabId},world:'MAIN',func:platform.manualImport,args:[command,payload]
 });
 return frame?.result;
}

export async function importMessage(msg,selection){
 const inspect=msg.type==='import.inspect',begin=msg.type==='import.begin';
 if(begin&&manualImportBusy())throw Error('已有导入正在进行');
 if(!inspect&&!begin){
  if(!session||msg.sessionId!==session.id||Date.now()>=session.expires)throw Error('导入会话已结束，请重新打开导入');
  if(operating)throw Error('导入操作正在进行');
  if(msg.type==='import.end'){session=null;return;}
 }
 // Only inspection selects a platform. Later steps are bound to the inspected target/session.
 const target=begin?msg.target:session?.target;
 const id=inspect?msg.platformId:target?.platformId;
 if(!inspect)operating=true;
 try{
  const platform=getPlatform(id);
  if(!platform?.manualImport||!await selection.has(id))throw Error('目标平台未启用或不支持导入');
  const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true,url:platform.hostPermissions});
  if(!tab){
   if(inspect)return {supported:false};
   throw Error('标签页已切换，导入已停止');
  }
  if(inspect&&msg.probe)return await call(tab.id,platform,'probe');
  const now=await call(tab.id,platform,'inspect');
  if(!now?.supported||typeof now.content!=='string')throw Error('未找到可导入的正文编辑器');
  const {content,kind,url,editorId,empty}=now;
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content));
  const fingerprint=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  if(inspect)return {supported:true,kind,url,editorId,empty,fingerprint,platformId:id,platformName:platform.name,tabId:tab.id};
  if(tab.id!==target.tabId||url!==target.url||editorId!==target.editorId||kind!==target.kind||fingerprint!==target.fingerprint)
   throw Error('编辑页面或正文发生变化，导入已停止');
  const auth=await (platform.checkIdentity||platform.checkSession).call(platform);
  if(!auth?.ok||!auth.id)throw Error('无法核实'+platform.name+'账号，请先登录');
  if(!empty&&!(begin?msg.replace===true:session.replace))throw Error('请确认替换当前正文');
  if(begin){
   if(!empty&&!content.trim())throw Error('无法备份当前正文，导入已停止');
   await chrome.storage.local.set({manualImportBackup:{kind,content,platformName:platform.name}});
   session={
    id:crypto.randomUUID(),target,replace:msg.replace===true,identity:auth.id,
    upload:getMediaProvider(platform.mediaProviderId).upload,expires:Date.now()+idleTimeout,
   };
   return {sessionId:session.id};
  }
  if(auth.id!==session.identity)throw Error(platform.name+' 账号已改变，导入停止');
  if(msg.type==='import.upload'){
   if(typeof msg.data!=='string'||msg.data.length>28*1024*1024||!/^data:image\/(png|jpeg|gif|webp);base64,/.test(msg.data))throw Error('无效图片或图片过大');
   const url=await session.upload(msg.data);
   if(typeof url!=='string'||!/^https:\/\//i.test(url))throw Error('图片上传未返回有效地址');
   session.expires=Date.now()+idleTimeout;
   return {url};
  }
  if(msg.type!=='import.write')throw Error('不支持的导入操作');
  const body=msg.body;
  if(typeof body!=='string'||!body.trim()||body.length>20*1024*1024)throw Error('导入正文为空或过大');
  session=null; // Never replay a write with an uncertain result.
  const result=await call(tab.id,platform,'write',{expected:now,body});
  if(result?.written!==true||typeof result.content!=='string')throw Error('未确认写入，请核对编辑器正文；不会自动重试');
  return result.content;
 }catch(error){
  if(inspect)return {supported:false};
  session=null;
  throw error;
 }finally{if(!inspect)operating=false;}
}
