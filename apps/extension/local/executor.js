import { getCnblogsPatStatus } from '../platforms/cnblogs/pat.js';
import { withExecutionContext } from './context.js';
export async function executeJob(job,{rpc,storage,adapter}){
 const key=job.executionKey;if(!key||!adapter?.deliver)return;
 const journalKey=`execution:${key}`;
 const old=(await storage.get(journalKey))[journalKey];
 if(old){if(old.receipt){await rpc('job.result',old.receipt);await storage.set({[journalKey]:{consumed:true,ack:true}});}return;}
 const auth=await (adapter.checkIdentity?adapter.checkIdentity():adapter.checkSession());
 if(!auth.ok||!auth.id||String(auth.id)!==String(job.identity)){await rpc('job.block',{jobId:job.jobId,code:'ACCOUNT_UNVERIFIABLE',message:auth.error||'无法核实目标账号，请刷新平台状态'});return;}
 if(!adapter.capabilities.includes(job.mode)){await rpc('job.block',{jobId:job.jobId,code:'CAPABILITY_CHANGED',message:'平台不支持确认的操作'});return;}
 if(job.platform==='cnblogs'&&job.mode==='publish'&&await getCnblogsPatStatus()!=='present'){await rpc('job.block',{jobId:job.jobId,code:'CREDENTIAL_REQUIRED',message:'请先配置有效发布令牌'});return;}
 const permit=await rpc('job.start',{jobId:job.jobId,executionKey:key,identity:String(auth.id)});if(!permit.allowed)return;
 await storage.set({[journalKey]:{consumed:true,jobId:job.jobId,executionKey:key}});
 let receipt;const nativeFetch=globalThis.fetch;let writes=0;
 const stage=(stage,evidence)=>rpc('job.stage',{jobId:job.jobId,executionKey:key,stage,evidence});
 try{
  globalThis.fetch=async (url,options={})=>{
   const method=String(options.method||'GET').toUpperCase();const write=!['GET','HEAD','OPTIONS'].includes(method);
   let step;if(write){const latest=await rpc('job.get',{jobId:job.jobId});if(latest.stopRequested||latest.status!=='executing')throw Error('任务已停止或连接恢复后需核实结果');step=++writes;await stage('request.started',{step,method,path:new URL(String(url)).pathname});}
   const response=await nativeFetch(url,options);
   if(write){let externalId;try{const t=await response.clone().text();if(t.length<65536){const j=JSON.parse(t);externalId=j?.id??j?.data?.id??j?.data?.article_id??j?.data?.draft_id;}}catch{}await stage('request.completed',{step,status:response.status,...(externalId?{externalId:String(externalId)}:{})});}
   return response;
  };
  const result=await withExecutionContext({identity:String(job.identity)},()=>adapter.deliver({...permit.job.delivery,jobId:job.jobId,deliveryMode:job.mode,clientDeliveryKey:key}));
  if(result.deliveryNote || (job.mode==='publish' && !result.published))throw Error('实际结果与确认模式不一致，请核实已有平台产物');
  receipt={jobId:job.jobId,executionKey:key,outcome:job.mode==='draft'?'drafted':job.platform==='toutiao'?'submitted':'published',result};
 }catch(e){receipt={jobId:job.jobId,executionKey:key,outcome:writes?'outcome_unknown':'failed',error:e.message};}
 finally{globalThis.fetch=nativeFetch;}
 await storage.set({[journalKey]:{consumed:true,receipt}});
 await rpc('job.result',receipt);await storage.set({[journalKey]:{consumed:true,ack:true}});
}
export async function recoverJournal(storage,rpc){
 const all=await storage.get(null);const errors=[];
 for(const [key,value] of Object.entries(all)){
  if(!key.startsWith('execution:')||value.ack)continue;
  const receipt=value.receipt||{jobId:value.jobId,executionKey:value.executionKey,outcome:'outcome_unknown',error:'扩展在执行中断开，需核实平台结果'};
  try{await rpc('job.result',receipt);await storage.set({[key]:{consumed:true,ack:true}});}
  catch(e){errors.push({jobId:value.jobId||receipt.jobId,message:e.message});}
 }
 return errors;
}
