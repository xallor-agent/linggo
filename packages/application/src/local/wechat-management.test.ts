import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {WechatApi,prepareWechatArticle,createWechatDraft} from './wechat-delivery.js';
import {readWechat,normalizeAction,executeAction,remoteDigest} from './wechat-management.js';
import {LocalService} from './index.js';import {preparePreview,collectContent} from './content.js';
const img='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH9sAAAAASUVORK5CYII=';
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'wechat-manage-'));
const target={news_item:[{title:'原文',content:'正文',thumb_media_id:'cover'}]};
test('WxJava contracts: list/get/count request methods and identifiers',async()=>{
 const calls:any[]=[];const api=new WechatApi('token',async(url,options)=>{calls.push([new URL(String(url)).pathname,options!.method,options!.body&&JSON.parse(String(options!.body))]);return Response.json(target);});
 for(const operation of ['draft.list','draft.get','draft.count','article.list','article.get'])await readWechat(api,{operation,targetId:'id'});
 assert.deepEqual(calls,[['/cgi-bin/draft/batchget','POST',{offset:0,count:20,no_content:0}],['/cgi-bin/draft/get','POST',{media_id:'id'}],['/cgi-bin/draft/count','GET',undefined],['/cgi-bin/freepublish/batchget','POST',{offset:0,count:20,no_content:0}],['/cgi-bin/freepublish/getarticle','POST',{article_id:'id'}]]);
});
test('deleting all published articles requires explicit all; zero-based draft and one-based published index',()=>{
 assert.throws(()=>normalizeAction({operation:'article.delete',targetId:'id'}),/index/);
 assert.throws(()=>normalizeAction({operation:'article.delete',targetId:'id',index:0}),/index/);
 assert.equal(normalizeAction({operation:'article.delete',targetId:'id',all:true}).index,0);
 assert.equal(normalizeAction({operation:'draft.update',targetId:'id',previewId:'p',index:0}).index,0);
 assert.throws(()=>normalizeAction({operation:'preview.send',targetId:'id',openid:'o',wxname:'w'}),/只能/);
});
test('management request mappings, exact success acknowledgment and stale target protection',async()=>{
 for(const operation of ['draft.delete','article.delete','preview.send']){
  const calls:any[]=[];const api=new WechatApi('token',async(url,options)=>{const p=new URL(String(url)).pathname;calls.push([p,JSON.parse(String(options!.body))]);return Response.json(p.endsWith('/get')||p.endsWith('/getarticle')?target:{errcode:0});});
  const action={...normalizeAction({operation,targetId:'id',index:1,openid:'recipient'}),targetFingerprint:remoteDigest(target)};
  const result=await executeAction(api,action,[],async()=>{});assert.equal(result.outcome,'completed');
  assert.deepEqual(calls[1],operation==='draft.delete'?['/cgi-bin/draft/delete',{media_id:'id'}]:operation==='article.delete'?['/cgi-bin/freepublish/delete',{article_id:'id',index:1}]:['/cgi-bin/message/mass/preview',{msgtype:'mpnews',mpnews:{media_id:'id'},touser:'recipient'}]);
 }
 const action={operation:'draft.delete',targetId:'id',targetFingerprint:remoteDigest(target)};
 const bad=new WechatApi('token',async(url)=>Response.json(String(url).includes('/draft/get')?target:{}));
 await assert.rejects(executeAction(bad,action,[],async()=>{}),e=>{assert.equal((e as any).uncertain,true);return true;});
 let writes=0;const changed=new WechatApi('token',async()=>Response.json({news_item:[{title:'已修改'}]}));
 await assert.rejects(executeAction(changed,action,[],async()=>{writes++;}),/内容已改变/);assert.equal(writes,0);
});
test('baoyu article branches: independent cover, metadata, text paragraphs and permanent image IDs',async()=>{
 const calls:any[]=[];const api=new WechatApi('token',async(url,options)=>{calls.push([new URL(String(url)).pathname,options!.body]);return Response.json(String(url).includes('uploadimg')?{url:'https://mmbiz.qpic.cn/body'}:{media_id:'media'});});
 const article=await prepareWechatArticle(api,{title:'标题',contentHtml:'<p>无正文图片</p>',wechat:{cover:img,author:'作者',digest:'摘要',sourceUrl:'https://example.test',comments:true,fansOnly:true}},async()=>{});
 assert.equal(calls.length,1);assert.equal(article.author,'作者');assert.equal(article.digest,'摘要');assert.equal(article.content_source_url,'https://example.test');assert.equal(article.need_open_comment,1);assert.equal(article.only_fans_can_comment,1);assert.equal(article.thumb_media_id,'media');
 const picture=await prepareWechatArticle(api,{title:'图片消息',contentHtml:`<p>A &amp; B</p><p>C<br>D</p><img src="${img}">`,wechat:{articleType:'newspic'}},async()=>{});
 assert.equal(picture.content,'A & B\nC\nD');assert.deepEqual(picture.image_info,{image_list:[{image_media_id:'media'}]});assert.equal(picture.thumb_media_id,undefined);
 calls.length=0;await createWechatDraft(api,[{title:'一',contentHtml:'<p>1</p>',wechat:{cover:img}},{title:'二',contentHtml:'<p>2</p>',wechat:{cover:img}}],async()=>{});
 const data=JSON.parse(calls.at(-1)[1]);assert.equal(data.articles.length,2);assert.equal(data.articles[1].title,'二');
});
test('cover stays within authorized asset root; metadata and cover are frozen into preview hash',async()=>{
 const dir=temp();fs.writeFileSync(path.join(dir,'article.md'),'# 标题\n正文');fs.writeFileSync(path.join(dir,'cover.png'),Buffer.from(img.split(',')[1],'base64'));
 const collected=await collectContent(path.join(dir,'article.md'),{cover:'cover.png'});
 const a=await preparePreview({...collected,platform:'wechat_oa',wechat:{cover:'cover.png',author:'甲'}},dir);
 const b=await preparePreview({...collected,platform:'wechat_oa',wechat:{cover:'cover.png',author:'乙'}},dir);
 assert.equal(a.wechat?.cover,img);assert.notEqual(a.artifactHash,b.artifactHash);
 const sibling=temp();fs.writeFileSync(path.join(sibling,'outside.png'),Buffer.from(img.split(',')[1],'base64'));
 await assert.rejects(collectContent(path.join(dir,'article.md'),{cover:path.relative(dir,path.join(sibling,'outside.png'))}),/授权目录/);
});
test('management jobs require exact confirmation, deduplicate writes, and use completed outcome',async()=>{
 let writes=0;const dir=temp();const service=new LocalService({dataDir:dir,request:async(url)=>{const p=new URL(String(url)).pathname;if(p.endsWith('stable_token'))return Response.json({access_token:'private',expires_in:7200});if(p.endsWith('/get'))return Response.json(target);writes++;return Response.json({errcode:0});}});
 const cli={role:'cli' as const,clientId:'cli',sessionId:'cli'},ext={role:'extension' as const,clientId:'ext',instanceId:'ext',sessionId:'ext'};
 await service.dispatch('wechat.config.save',{appId:'wx-test',appSecret:'secret'},ext);
 await service.dispatch('account.snapshot',{platforms:[{platform:'wechat_oa',identity:'wx-test',available:true,capabilities:['draft','publish','manage']}]},ext);
 const {platforms}=await service.dispatch('platforms.list',{},cli);
 const input={operation:'draft.delete',targetId:'media',accountRef:platforms[0].accountRef,requestId:'delete'};
 await service.dispatch('account.snapshot',{platforms:[{platform:'wechat_oa',identity:'wx-test',available:true,capabilities:['draft','publish']}]},ext);
 await assert.rejects(service.dispatch('wechat.action.create',input,cli),/新版扩展/);
 await service.dispatch('account.snapshot',{platforms:[{platform:'wechat_oa',identity:'wx-test',available:true,capabilities:['draft','publish','manage']}]},ext);
 await assert.rejects(service.dispatch('wechat.action.create',input,ext),/CLI/);
 const job=await service.dispatch('wechat.action.create',input,cli);assert.equal(job.actionLabel,'删除草稿');assert.equal(job.status,'awaiting_confirmation');assert.equal(writes,0);
 assert.equal((await service.dispatch('wechat.action.create',input,cli)).id,job.id);
 await assert.rejects(service.dispatch('intent.confirm',{jobId:job.id,intentHash:job.intentHash},cli),/Extension/);
 const ready=await service.dispatch('intent.confirm',{jobId:job.id,intentHash:job.intentHash},ext);
 await service.dispatch('wechat.execute',{jobId:job.id,executionKey:ready.executionKey},ext);
 let result;for(let i=0;i<100;i++){result=await service.dispatch('job.get',{jobId:job.id},cli);if(result.status==='completed')break;await new Promise(r=>setTimeout(r,10));}
 assert.equal(result.status,'completed');assert.equal(writes,1);await service.dispatch('wechat.execute',{jobId:job.id,executionKey:ready.executionKey},ext);assert.equal(writes,1);
});
