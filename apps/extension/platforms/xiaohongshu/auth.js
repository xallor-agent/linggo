/** Main-site login detection follows xiaohongshu-mcp login.go: login entry then own page state. */
export const XHS_HOME='https://www.xiaohongshu.com/explore';
const SETUP={setupUrl:XHS_HOME,actionLabel:'打开小红书首页'};
// Serialized by chrome.scripting. Self-contained; return only minimal identity, never cookies/state blobs.
export function readXhsPageIdentity(){
 if(location.origin!=='https://www.xiaohongshu.com')return {state:'unsupported'};
 if(/captcha|verify|challenge/i.test(location.pathname))return {state:'challenge'};
 const user=window.__INITIAL_STATE__?.user;
 // userInfo is the signed-in user. userPageData belongs to the viewed profile and is never used.
 const unwrap=value=>{for(let depth=0;depth<6&&value&&typeof value==='object';depth++){if('_value' in value&&'dep' in value)value=value._value;else if('value' in value)value=value.value;else break;}return value;};
 const info=unwrap(user?.userInfo);
 if(!info)return {state:'loading'};
 if(info.guest===true)return {state:'guest'};
 if(!document.querySelector('.main-container .user .link-wrapper .channel'))return {state:'loading'};
 const id=unwrap(info.userId)||unwrap(info.user_id);
 if(typeof id!=='string'||!id.trim()||id.length>256)return {state:'missing_identity'};
 return {state:'authenticated',id,name:typeof info.nickname==='string'?info.nickname.slice(0,256):id};
}
export function interpretXhsPageIdentity(result){
 if(result?.state==='authenticated'&&typeof result.id==='string'&&result.id.trim())return {ok:true,id:result.id,name:result.name||result.id};
 if(result?.state==='guest')return {ok:false,error:'小红书当前为游客，请登录；创作者后台是独立会话'};
 const messages={challenge:'小红书页面需要安全验证，请在浏览器中完成',loading:'小红书页面的登录账号信息尚未加载，请刷新页面后重试',missing_identity:'小红书页面缺少当前登录账号标识',unsupported:'请打开小红书主站读取登录状态'};
 return {ok:false,code:'probe_blocked',error:messages[result?.state]||'尚未读取到小红书登录状态',...SETUP};
}
export async function checkXiaohongshuAuth(){
 try{
  const tabs=(await chrome.tabs.query({url:'https://www.xiaohongshu.com/*'})).filter(tab=>{
   try{const url=new URL(tab.url);return url.origin==='https://www.xiaohongshu.com'&&Number.isInteger(tab.id);}catch{return false;}
  }).sort((a,b)=>Number(b.active)-Number(a.active)||(b.lastAccessed||0)-(a.lastAccessed||0));
  if(!tabs.length)return interpretXhsPageIdentity({state:'unsupported'});
  // Observe one selected existing main-site tab, never switch account via stale background tabs.
  let result;
  for(let attempt=0;attempt<8;attempt++){
   const frames=await chrome.scripting.executeScript({target:{tabId:tabs[0].id},world:'MAIN',func:readXhsPageIdentity});
   result=frames[0]?.result;
   if(result?.state!=='loading')break;
   if(attempt<7)await new Promise(resolve=>setTimeout(resolve,250));
  }
  return interpretXhsPageIdentity(result);
 }catch{
  return {ok:false,code:'need_reload',error:'无法读取小红书页面，请重载扩展并刷新小红书首页',setupUrl:'edge://extensions/'};
 }
}
