import { checkXiaohongshuAuth } from '../platforms/xiaohongshu/auth.js';
import { authResultToUiState } from '../platforms/shared/auth-ui.js';
export async function probePlatformAccount(platform,patStatus,officialStatus){
 const base={platform:platform.id,name:platform.name,identity:'',displayName:platform.name,available:false,capabilities:[],loginUrl:platform.loginUrl};
 if(platform.authMode==='server'){let config;try{config=await officialStatus();}catch{return {...base,state:{kind:'server',detail:'连接本地服务后配置'}};}return config.configured?{...base,identity:config.appId,displayName:config.appId,available:true,capabilities:[...platform.capabilities],state:{kind:'ok',detail:'已连接'}}:{...base,state:{kind:'server',detail:'官方 API 凭证'}};}
 const probe=platform.checkIdentity||platform.checkSession||(platform.id==='xiaohongshu'?checkXiaohongshuAuth:undefined);
 if(platform.authMode!=='browser'||!probe)return {...base,error:'当前版本暂不支持投递',state:{kind:'unchecked',detail:'未接入'}};
 let auth;try{auth=await probe.call(platform);}catch(e){auth={ok:false,code:'probe_network',error:e.message,setupUrl:platform.loginUrl};}
 if(auth.ok&&!auth.id)auth={ok:false,code:'probe_blocked',error:'无法核实平台账号身份',setupUrl:platform.loginUrl};
 let caps=[...platform.capabilities];
 if(platform.id==='cnblogs'){const status=await patStatus();auth={...auth,publishCredentialStatus:status};if(status!=='present')caps=caps.filter(c=>c!=='publish');}
 return {...base,identity:auth.id?String(auth.id):'',displayName:auth.name||auth.id||platform.name,available:auth.ok===true&&!!auth.id,capabilities:caps,error:auth.error,state:authResultToUiState(auth)};
}
