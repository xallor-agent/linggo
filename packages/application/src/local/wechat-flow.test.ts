import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {LocalService} from './index.js';
const cli={role:'cli' as const,clientId:'cli',sessionId:'cli'};
const ext={role:'extension' as const,clientId:'ext',instanceId:'browser',sessionId:'session'};
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH9sAAAAASUVORK5CYII=';
test('CLI preview -> confirm -> official executor -> submitted -> published; duplicate start never writes twice',async()=>{
 const calls:string[]=[];
 const service=new LocalService({dataDir:fs.mkdtempSync(path.join(os.tmpdir(),'wechat-flow-')),request:async(url)=>{
  const endpoint=new URL(String(url)).pathname;calls.push(endpoint);
  const response=endpoint.endsWith('stable_token')?{access_token:'private',expires_in:7200}:endpoint.endsWith('add_material')?{media_id:'cover'}:endpoint.endsWith('uploadimg')?{url:'https://mmbiz.qpic.cn/test'}:endpoint.endsWith('draft/add')?{media_id:'draft'}:endpoint.endsWith('freepublish/submit')?{publish_id:'publish'}:{publish_status:0,article_id:'article',article_detail:{item:[{article_url:'https://mp.weixin.qq.com/s/test'}]}};
  return Response.json(response);
 }});
 await service.dispatch('wechat.config.save',{appId:'wx-test',appSecret:'secret'},ext);
 await service.dispatch('account.snapshot',{platforms:[{platform:'wechat_oa',identity:'wx-test',available:true,capabilities:['draft','publish']}]},ext);
 const {platforms}=await service.dispatch('platforms.list',{},cli);
 const preview=await service.dispatch('preview.create',{requestId:'p',platform:'wechat_oa',title:'测试文章',bodyMarkdown:`![封面](${png})\n\n正文`},cli);
 const job=await service.dispatch('publish.create',{requestId:'j',previewId:preview.id,accountRef:platforms[0].accountRef,mode:'publish'},cli);
 await assert.rejects(service.dispatch('wechat.execute',{jobId:job.id,executionKey:'fake'},ext),/Invalid/);
 const ready=await service.dispatch('intent.confirm',{jobId:job.id,intentHash:job.intentHash},ext);
 const params={jobId:job.id,executionKey:ready.executionKey};
 await Promise.all([service.dispatch('wechat.execute',params,ext),service.dispatch('wechat.execute',params,ext)]);
 let result;for(let i=0;i<100;i++){result=await service.dispatch('job.get',{jobId:job.id},cli);if(result.status==='published')break;await new Promise(r=>setTimeout(r,10));}
 assert.equal(result.status,'published');assert.equal(result.result.articleUrl,'https://mp.weixin.qq.com/s/test');assert.equal(calls.filter(x=>x.endsWith('draft/add')).length,1);assert.equal(calls.filter(x=>x.endsWith('freepublish/submit')).length,1);
 await service.dispatch('wechat.execute',params,ext);assert.equal(calls.filter(x=>x.endsWith('draft/add')).length,1);
 assert.equal(JSON.stringify(result).includes('private'),false);assert.equal(JSON.stringify(result).includes('secret'),false);
});
