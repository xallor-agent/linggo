import test from 'node:test';
import assert from 'node:assert/strict';
import { importMessage, manualImportBusy } from './runtime.js';
import { getPlatform } from '../platforms/registry.js';
import { getMediaProvider } from '../platforms/media/registry.js';

test('Zhihu import stays bound to the selected editor and consumes a session only once', async t => {
  const platform = getPlatform('zhihu');
  const enabled = new Set(['zhihu']);
  const tab = { id: 3, url: 'https://zhuanlan.zhihu.com/write' };
  const snapshot = { supported:true, kind:'richtext', url:tab.url, empty:false, content:'first' };
  let writes=0, backups=0, account='a';
  const previous = globalThis.chrome;
  t.after(()=>{globalThis.chrome=previous;});
  globalThis.chrome = {
    tabs:{query:async()=>[tab]}, storage:{local:{set:async()=>backups++}},
    scripting:{async executeScript({func,args:[op]}){
      assert.equal(func,platform.manualImport);
      if(op==='inspect')return [{result:{...snapshot}}];
      writes++;
      return [{result:{supported:false}}];
    }}
  };
  const send=(type,data={})=>importMessage({type:'import.'+type,...data},enabled);
  t.mock.method(platform,'checkSession',async()=>({ok:true,id:account}));
  const upload=t.mock.method(getMediaProvider(platform.mediaProviderId),'upload',async()=>'https://pic.zhimg.com/image.png');
  const target=await send('inspect',{platformId:'zhihu'});
  const begin=()=>send('begin',{target,replace:true});
  const data='data:image/png;base64,iVBORw==';
  await assert.rejects(send('begin',{target}),/确认替换/);
  assert.equal(backups,0);
  for(const [field,value] of [['tabId',4],['platformId','csdn'],['fingerprint','changed']]){
    await assert.rejects(send('begin',{target:{...target,[field]:value},replace:true}));
  }
  const first=await begin();
  account='b';
  await assert.rejects(send('upload',{...first,data}),/账号已改变/);
  assert.equal(upload.mock.callCount(),0);
  const second=await begin();
  upload.mock.mockImplementationOnce(async()=>{throw Error('上传失败')});
  await assert.rejects(send('upload',{...second,data}),/上传失败/);
  await assert.rejects(send('write',{...second,body:'test'}),/已结束/);
  assert.equal(writes,0);
  let clock=0;
  t.mock.method(Date,'now',()=>clock);
  const last=await begin();
  await assert.rejects(begin(),/正在进行/);
  for(const time of [240000,480000]){
    clock=time;
    await send('upload',{...last,data});
  }
  assert.equal(upload.mock.callCount(),3); // one failed session, two successful uploads across the original deadline
  await assert.rejects(send('write',{...last,body:'test'}),/未确认写入/);
  assert.equal(writes,1);
  assert.equal(manualImportBusy(),false);
});
