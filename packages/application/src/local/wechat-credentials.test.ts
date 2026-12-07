import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {WechatCredentials} from './wechat-credentials.js';
import {LocalService} from './index.js';
const dir=()=>fs.mkdtempSync(path.join(os.tmpdir(),'linggo-wechat-test-'));
test('official token validation, no forced refresh, secrets never returned; instance isolation and restart',async()=>{
 const home=dir();const requests:any[]=[];
 const store=new WechatCredentials(home,async(url,options)=>{requests.push([url,JSON.parse(options!.body as string)]);return Response.json({access_token:'test-token',expires_in:7200});});
 const state=await store.save('browser',{appId:'wx-test',appSecret:'test-secret'});
 assert.equal(state.configured,true);assert.equal(JSON.stringify(state).includes('test-secret'),false);
 assert.equal(requests[0][0],'https://api.weixin.qq.com/cgi-bin/stable_token');assert.equal(requests[0][1].force_refresh,false);
 assert.equal(new WechatCredentials(home).status('browser').configured,true);assert.equal(store.status('other').configured,false);
 await store.save('browser',{appId:'wx-test',appSecret:''});assert.equal(requests[1][1].secret,'test-secret');
 await assert.rejects(store.save('browser',{appId:'wx-other'}),/填写/);
 assert.equal(fs.readFileSync(path.join(home,fs.readdirSync(home)[0]),'utf8').includes('test-token'),false);
});
test('official error fixtures keep configuration absent and never echo raw errmsg or token',async()=>{
 for(const [code,message] of [[40164,'白名单'],[40013,'AppID'],[40125,'AppSecret'],[89503,'管理员'],[45011,'频繁'],[48001,'48001']] as const){
  const store=new WechatCredentials(dir(),async()=>Response.json({errcode:code,errmsg:'sensitive-secret'}));
  await assert.rejects(store.save('browser',{appId:'wx-test',appSecret:'test-secret'}),e=>{assert.match((e as Error).message,new RegExp(message));assert.doesNotMatch((e as Error).message,/sensitive-secret/);return true;});
  assert.equal(store.status('browser').configured,false);
 }
});
test('failed replacement preserves previous saved credentials; network errors are sanitized',async()=>{
 let ok=true;const home=dir();const store=new WechatCredentials(home,async()=>{if(!ok)throw Error('secret-in-url');return Response.json({access_token:'token',expires_in:7200});});
 await store.save('browser',{appId:'wx-old',appSecret:'old'});ok=false;
 await assert.rejects(store.save('browser',{appId:'wx-new',appSecret:'new'}),/无法连接微信接口/);assert.equal(store.status('browser').appId,'wx-old');
});
test('CLI cannot read or mutate extension credential configuration',async()=>{
 const service=new LocalService({dataDir:dir()});const cli={role:'cli' as const,clientId:'cli',sessionId:'cli'};
 for(const method of ['wechat.config.get','wechat.config.save'])await assert.rejects(service.dispatch(method,{},cli),/Extension identity/);
});
