import test from 'node:test';
import assert from 'node:assert/strict';
import {createImportRuntime} from './runtime.js';

function setup(){
 const calls=[],writes=[],uploads=[],backups=[];
 const state={platform:'zhihu',enabled:['zhihu'],tabId:7,url:'https://zhuanlan.zhihu.com/write',fingerprint:'original',identity:'user-1',empty:true,uploadError:false};
 const platforms=Object.fromEntries(['csdn','zhihu'].map(id=>[id,{id,name:id,manualImport:{command:id,formats:{richtext:'html'}},mediaProviderId:id,checkSession:async()=>({ok:true,id:state.identity})}]));
 const runtime=createImportRuntime({
  getPlatform:id=>platforms[id],isEnabled:async id=>state.enabled.includes(id),
  getMediaProvider:id=>({upload:async data=>{uploads.push({id,data});if(state.uploadError)throw Error('图片上传失败');return `https://images.test/${id}.png`;}}),
  active:async()=>({id:state.tabId}),storage:{set:async x=>backups.push(x)},
  call:async(tabId,command,op,payload)=>{calls.push({tabId,command,op});if(command!==state.platform)return {supported:false};const snapshot={supported:true,kind:'richtext',url:state.url,fingerprint:state.fingerprint,empty:state.empty};if(op==='inspect')return snapshot;if(op==='backup')return state.failedBackup?{supported:false}:{kind:'richtext',content:'原正文',url:state.url};if(op==='write'){writes.push(payload);return {...snapshot,written:true};}}
 });
 const inspect=()=>runtime.importMessage({type:'import.inspect',platformId:state.platform});
 const begin=async(replace=false)=>runtime.importMessage({type:'import.begin',platformId:state.platform,target:await inspect(),replace});
 return {runtime,state,calls,writes,uploads,backups,inspect,begin};
}
test('Zhihu imports with CSDN disabled and routes uploads and editor writes to Zhihu',async()=>{
 const x=setup(),{sessionId}=await x.begin();
 const data='data:image/png;base64,iVBORw==';
 assert.equal((await x.runtime.importMessage({type:'import.upload',sessionId,data})).url,'https://images.test/zhihu.png');
 await x.runtime.importMessage({type:'import.upload',sessionId,data});
 await x.runtime.importMessage({type:'import.write',sessionId,markdown:'# 标题',html:'<h1>标题</h1>'});
 assert.deepEqual(x.uploads,[{id:'zhihu',data}]);assert.equal(x.writes.length,1);assert.equal(x.backups.length,1);
 assert(x.calls.every(c=>c.command==='zhihu'));
 await assert.rejects(x.runtime.importMessage({type:'import.write',sessionId,markdown:'again',html:'again'}),/已结束/);
});
test('CSDN uses the same runtime with its own registered editor and media provider',async()=>{
 const x=setup();x.state.platform='csdn';x.state.enabled=['csdn'];x.state.url='https://editor.csdn.net/md';
 const {sessionId}=await x.begin();await x.runtime.importMessage({type:'import.upload',sessionId,data:'data:image/png;base64,iVBORw=='});
 assert.equal(x.uploads[0].id,'csdn');assert(x.calls.every(c=>c.command==='csdn'));
});
test('unknown, disabled and wrong-page platforms never start an import',async()=>{
 const x=setup();
 await assert.rejects(x.runtime.importMessage({type:'import.inspect'}),/平台/);
 await assert.rejects(x.runtime.importMessage({type:'import.inspect',platformId:'csdn'}),/未启用/);
 x.state.enabled.push('csdn');assert.equal((await x.runtime.importMessage({type:'import.inspect',platformId:'csdn'})).supported,false);
 const target=await x.inspect();await assert.rejects(x.runtime.importMessage({type:'import.begin',platformId:'csdn',target}),/平台|编辑器/);
 assert.equal(x.writes.length,0);assert.equal(x.backups.length,0);
});
test('replacement requires explicit consent before backing up or uploading',async()=>{
 const x=setup();x.state.empty=false;await assert.rejects(x.begin(),/确认替换/);assert.equal(x.backups.length,0);
 await x.begin(true);assert.equal(x.backups.length,1);
});
for(const [name,change] of [['tab',s=>s.tabId++],['body',s=>s.fingerprint='changed'],['account',s=>s.identity='user-2'],['disabled platform',s=>s.enabled=[]]]){
 test(`${name} change stops upload before external effects`,async()=>{const x=setup(),{sessionId}=await x.begin();change(x.state);await assert.rejects(x.runtime.importMessage({type:'import.upload',sessionId,data:'data:image/png;base64,iVBORw=='}));assert.equal(x.uploads.length,0);assert.equal(x.writes.length,0);});
}
test('failed upload poisons the session: no retry or incomplete article write',async()=>{
 const x=setup(),{sessionId}=await x.begin();x.state.uploadError=true;
 await assert.rejects(x.runtime.importMessage({type:'import.upload',sessionId,data:'data:image/png;base64,iVBORw=='}),/图片上传失败/);
 await assert.rejects(x.runtime.importMessage({type:'import.write',sessionId,markdown:'x',html:'x'}),/已结束/);
 assert.equal(x.uploads.length,1);assert.equal(x.writes.length,0);
});
test('identity must be stable and nonempty; overlapping imports are rejected',async()=>{
 const x=setup();x.state.identity='';await assert.rejects(x.begin(),/账号/);x.state.identity='user-1';await x.begin();assert.equal(x.runtime.manualImportBusy(),true);await assert.rejects(x.begin(),/进行/);
});

test('refuses replacement if backup cannot be obtained',async()=>{
 const x=setup();x.state.empty=false;x.state.failedBackup=true;
 await assert.rejects(x.begin(true),/无法备份/);
 assert.equal(x.backups.length,0);
 assert.equal(x.writes.length,0);
 assert.equal(x.uploads.length,0);
});
