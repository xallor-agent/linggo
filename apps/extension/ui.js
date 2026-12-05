export const $=id=>document.getElementById(id);
export async function send(type,extra={}){const r=await chrome.runtime.sendMessage({type,...extra});if(!r?.ok)throw Error(r?.error||'扩展后台没有响应');return r.data;}
export const rpc=(method,params={})=>send('rpc',{method,params});
export function notice(text,error=false){$('notice').textContent=text||'';$('notice').className='notice'+(error?' error':'');$('notice').hidden=!text;}
export function run(fn){return async()=>{try{await fn();}catch(e){notice(e.message,true);}};}
export function node(tag,text,cls){const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;}
export const statuses={awaiting_confirmation:'等待确认',ready:'等待执行',executing:'正在投递',drafted:'已保存草稿',published:'已公开',submitted:'平台审核中',failed:'投递失败',outcome_unknown:'结果待核实',cancelled:'已取消',simulated:'本地模拟'};
