export function initWechatSettings({rpc, changed}) {
 const $=id=>document.getElementById(id); let state={configured:false}, busy=false;
 async function refresh(){const next=await rpc('wechat.config.get');if(JSON.stringify(next)!==JSON.stringify(state)){state=next;changed();}}
 async function open(){
  $('wechatSettings').classList.add('open');$('wechatSettings').setAttribute('aria-hidden','false');$('wechatError').textContent='';
  try{await refresh();$('wechatAppId').value=state.appId||'';$('wechatSecret').value='';$('wechatSecret').placeholder=state.configured?'留空沿用已保存的密钥':'填写 AppSecret';$('wechatAppId').focus();}
  catch{$('wechatError').textContent='请先连接最新的 Linggo 本地服务';}
 }
 $('wechatCancel').onclick=()=>{if(!busy){$('wechatSettings').classList.remove('open');$('wechatSettings').setAttribute('aria-hidden','true');$('wechatSecret').value='';}};
 $('wechatForm').onsubmit=async event=>{
  event.preventDefault();if(busy)return;busy=true;$('wechatSave').disabled=true;$('wechatCancel').disabled=true;$('wechatSave').textContent='验证中…';$('wechatError').textContent='';
  const appId=$('wechatAppId').value,appSecret=$('wechatSecret').value;
  $('wechatAppId').disabled=true;$('wechatSecret').disabled=true;
  try{state=await rpc('wechat.config.save',{appId,appSecret});$('wechatSecret').value='';$('wechatSettings').classList.remove('open');$('wechatSettings').setAttribute('aria-hidden','true');changed();}
  catch(e){$('wechatError').textContent=e.message;}
  finally{busy=false;$('wechatSave').disabled=false;$('wechatCancel').disabled=false;$('wechatAppId').disabled=false;$('wechatSecret').disabled=false;$('wechatSave').textContent='验证并保存';}
 };
 return {open,refresh,get configured(){return state.configured;}};
}
