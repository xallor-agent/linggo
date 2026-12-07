import test from 'node:test';
import assert from 'node:assert/strict';
import {WechatApi,deliverWechat} from './wechat-delivery.js';
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH9sAAAAASUVORK5CYII=';
const preview={title:'公众号测试',contentHtml:`<p>正文</p><img src="${image}"><img src="${image}">`};
test('uploads frozen cover/body once, draft then async publish; never reports immediate published',async()=>{
 const paths:string[]=[],bodies:any[]=[],stages:any[]=[];
 const api=new WechatApi('private-token',async(url,init)=>{const p=new URL(String(url)).pathname;paths.push(p);bodies.push(init!.body);return Response.json(p.endsWith('add_material')?{media_id:'cover'}:p.endsWith('uploadimg')?{url:'https://mmbiz.qpic.cn/image'}:p.endsWith('draft/add')?{media_id:'draft'}:{errcode:0,publish_id:'publish'});});
 const receipt=await deliverWechat(api,preview,'publish',async(s,e)=>{stages.push([s,e]);});
 assert.deepEqual(paths,['/cgi-bin/media/uploadimg','/cgi-bin/material/add_material','/cgi-bin/draft/add','/cgi-bin/freepublish/submit']);
 assert.equal(receipt.outcome,'submitted');assert.equal(receipt.result.externalId,'publish');
 const article=JSON.parse(bodies[2]).articles[0];assert.equal(article.thumb_media_id,'cover');assert.equal(article.content.includes('data:image'),false);assert.equal((article.content.match(/mmbiz.qpic.cn/g)||[]).length,2);assert.equal(JSON.stringify(stages).includes('private-token'),false);
});
test('draft mode never submits; invalid inputs perform no writes',async()=>{
 let calls=0;const api=new WechatApi('token',async(url)=>{calls++;return Response.json(String(url).includes('add_material')?{media_id:'cover'}:String(url).includes('uploadimg')?{url:'https://mmbiz.qpic.cn/img'}:{media_id:'draft'});});
 await assert.rejects(deliverWechat(api,{...preview,contentHtml:'<p>no cover</p>'},'draft',async()=>{}),/封面/);assert.equal(calls,0);
 await assert.rejects(deliverWechat(api,{...preview,contentHtml:'<img src="https://example.test/image.png">'},'draft',async()=>{}),/PNG/);assert.equal(calls,0);
 const receipt=await deliverWechat(api,preview,'draft',async()=>{});assert.equal(calls,3);assert.equal(receipt.outcome,'drafted');
});
test('permission rejection is definitive; lost response is unknown and never retried',async()=>{
 let calls=0;const rejected=new WechatApi('token',async()=>{calls++;return Response.json({errcode:48001,errmsg:'sensitive'});});
 await assert.rejects(rejected.call('freepublish/submit',{},async()=>{}),e=>{assert.match((e as Error).message,/权限/);assert.equal((e as any).uncertain,undefined);return true;});assert.equal(calls,1);
 const lost=new WechatApi('token',async()=>{throw Error('secret-url');});await assert.rejects(lost.call('draft/add',{},async()=>{}),e=>{assert.equal((e as any).uncertain,true);assert.doesNotMatch((e as Error).message,/secret/);return true;});
});
test('stop callback prevents next external write',async()=>{
 let calls=0;const api=new WechatApi('token',async()=>{calls++;return Response.json({media_id:'cover'});});
 await assert.rejects(deliverWechat(api,preview,'draft',async(s)=>{if(s==='request.started')throw Error('stopped');}),/stopped/);assert.equal(calls,0);
});
