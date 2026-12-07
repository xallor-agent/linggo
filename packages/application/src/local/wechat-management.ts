import crypto from 'node:crypto';
import {WechatApi,createWechatDraft,prepareWechatArticle,submitWechatDraft,type WechatPreview} from './wechat-delivery.js';
type Params=Record<string,any>;
const string=(v:any,name:string)=>{if(typeof v!=='string'||!v.trim()||v.length>512)throw Error('请明确提供 '+name);return v;};
const integer=(v:any,min:number,max:number,name:string)=>{if(!Number.isInteger(v)||v<min||v>max)throw Error(name+' 超出允许范围');return v;};
export async function readWechat(api:WechatApi,p:Params){
 switch(p.operation){
  case 'draft.count': return api.call('draft/count',{},undefined,'GET');
  case 'draft.list': case 'article.list': return api.call(p.operation==='draft.list'?'draft/batchget':'freepublish/batchget',{offset:integer(p.offset??0,0,100000,'offset'),count:integer(p.count??20,1,20,'count'),no_content:0});
  case 'draft.get':return api.call('draft/get',{media_id:string(p.targetId,'mediaId')});
  case 'article.get':return api.call('freepublish/getarticle',{article_id:string(p.targetId,'articleId')});
  default:throw Error('不支持的公众号查询');
 }
}
export function remoteDigest(data:Params){
 const rows=data.news_item;
 if(!Array.isArray(rows)||!rows.length)throw Error('微信未返回可核实的文章内容');
 const stable=(v:any):any=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).filter(k=>!['url','thumb_url','update_time','create_time'].includes(k)).sort().map(k=>[k,stable(v[k])])):v;
 return crypto.createHash('sha256').update(JSON.stringify(stable(rows))).digest('hex');
}
export function normalizeAction(p:Params){
 const operation=string(p.operation,'operation');
 if(!['draft.create','draft.update','draft.delete','draft.publish','article.delete','preview.send'].includes(operation))throw Error('不支持的公众号文章操作');
 const result:Params={operation};
 if(operation==='draft.create'){
  if(!Array.isArray(p.previewIds)||!p.previewIds.length||p.previewIds.length>8)throw Error('请提供 1–8 个 previewIds');
  result.previewIds=p.previewIds.map((x:any)=>string(x,'previewId'));if(new Set(result.previewIds).size!==result.previewIds.length)throw Error('previewIds 不能重复');
 }else result.targetId=string(p.targetId,'目标文章 ID');
 if(operation==='draft.update'){result.index=integer(p.index,0,7,'草稿 index（从 0 开始）');result.previewIds=[string(p.previewId,'previewId')];}
 if(operation==='article.delete'){
  if(p.all===true&&p.index===undefined)result.index=0;
  else if(p.all!==true)result.index=integer(p.index,1,8,'已发布文章 index（从 1 开始），删除整组请明确 all=true');
  else throw Error('all 与 index 不能同时提供');
 }
 if(operation==='preview.send'){
  if(!!p.openid===!!p.wxname)throw Error('openid 与 wxname 必须且只能提供一个');
  if(p.openid)result.openid=string(p.openid,'openid');else result.wxname=string(p.wxname,'微信号');
 }
 return result;
}
export async function prepareAction(api:WechatApi,action:Params){
 if(action.operation==='draft.create')return {};
 const target=await readWechat(api,{operation:action.operation==='article.delete'?'article.get':'draft.get',targetId:action.targetId});
 const fingerprint=remoteDigest(target),items=target.news_item;
 const index=action.operation==='draft.update'?action.index:action.operation==='article.delete'&&action.index>0?action.index-1:undefined;
 if(index!==undefined&&!items[index])throw Error('目标文章序号不存在');
 return {targetFingerprint:fingerprint,targetTitle:(index===undefined?items.map((x:any)=>x.title).join(' / '):items[index].title)||action.targetId};
}
const labels:Record<string,string>={'draft.create':'创建图文草稿','draft.update':'修改草稿','draft.delete':'删除草稿','draft.publish':'发布已有草稿','article.delete':'删除已发布文章','preview.send':'发送手机预览'};
export function actionSummary(a:Params){return {actionLabel:labels[a.operation],actionDetail:[a.targetId?`目标 ID：${a.targetId}`:'',a.operation==='draft.update'?`第 ${a.index+1} 篇`:'',a.operation==='article.delete'?(a.index===0?'删除整组，无法恢复':`删除第 ${a.index} 篇，无法恢复`):'',a.operation==='draft.delete'?'删除整组草稿':'',a.operation==='preview.send'?`接收者：${a.openid||a.wxname}`:''].filter(Boolean).join(' · ')};}
function ack(result:Params){if(result.errcode!==0)throw Object.assign(Error('微信未明确确认操作成功，请核实平台结果'),{uncertain:true});}
export async function executeAction(api:WechatApi,a:Params,previews:WechatPreview[],stage:(name:string,evidence:Params)=>Promise<void>){
 if(a.targetId){const current=await prepareAction(api,a);if(current.targetFingerprint!==a.targetFingerprint)throw Error('目标文章内容已改变，请重新准备并确认');}
 if(a.operation==='draft.create'){const id=await createWechatDraft(api,previews,stage);return {outcome:'drafted',result:{externalId:id,draftUrl:'https://mp.weixin.qq.com/'}};}
 if(a.operation==='draft.publish')return submitWechatDraft(api,a.targetId,stage);
 if(a.operation==='draft.update'){const articles=await prepareWechatArticle(api,previews[0],stage);ack(await api.call('draft/update',{media_id:a.targetId,index:a.index,articles},stage));}
 if(a.operation==='draft.delete')ack(await api.call('draft/delete',{media_id:a.targetId},stage));
 if(a.operation==='article.delete')ack(await api.call('freepublish/delete',{article_id:a.targetId,index:a.index},stage));
 if(a.operation==='preview.send')ack(await api.call('message/mass/preview',{msgtype:'mpnews',mpnews:{media_id:a.targetId},...(a.openid?{touser:a.openid}:{towxname:a.wxname})},stage));
 return {outcome:'completed',result:{externalId:a.targetId,operation:a.operation}};
}
