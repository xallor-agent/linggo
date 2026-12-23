import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {webcrypto} from 'node:crypto';
import {zhihuEditorCommand} from '../platforms/zhihu/editor.js';
function fixture(url='https://zhuanlan.zhihu.com/write'){
 const model={props:{readOnly:false},resetWithValue(){},toHTML:()=>'<p>原正文</p>',isContentEmpty:()=>false};
 const el={getBoundingClientRect:()=>({width:600,height:300}),__reactFiber$fixture:{return:{stateNode:model}}};
 return {model,el,context:{location:new URL(url),document:{querySelectorAll:()=>[el]},crypto:webcrypto,TextEncoder}};
}
const inspect=x=>vm.runInNewContext('('+zhihuEditorCommand.toString()+')("inspect")',x.context);
test('observed Zhihu Draft model is recognized on article editor routes',async()=>{
 for(const url of ['https://zhuanlan.zhihu.com/write','https://zhuanlan.zhihu.com/p/123456/edit']){const x=fixture(url),r=await inspect(x);assert.equal(r.supported,true);assert.equal(r.kind,'richtext');assert.equal(r.empty,false);assert.ok(r.editorId);}
});
test('profile, article reader and spoofed hosts do not expose an import target',async()=>{
 for(const url of ['https://www.zhihu.com/people/test','https://zhuanlan.zhihu.com/p/123','https://zhuanlan.zhihu.com.evil.test/write','http://zhuanlan.zhihu.com/write'])assert.equal((await inspect(fixture(url))).supported,false);
});
test('readonly, missing model, duplicate or hidden body roots fail closed',async()=>{
 let x=fixture();x.model.props.readOnly=true;assert.equal((await inspect(x)).supported,false);
 x=fixture();delete x.model.resetWithValue;assert.equal((await inspect(x)).supported,false);
 x=fixture();x.context.document.querySelectorAll=()=>[x.el,x.el];assert.equal((await inspect(x)).supported,false);
 x=fixture();x.el.getBoundingClientRect=()=>({width:0,height:0});assert.equal((await inspect(x)).supported,false);
});
test('autosave can assign one draft URL without accepting a different draft or editor',async()=>{
 const x=fixture(), initial=await inspect(x);
 x.context.location.pathname='/p/123/edit';
 const saved=await inspect(x);
 assert.equal(saved.editorId,initial.editorId);
 assert.equal(saved.url,initial.url);
 x.context.location.pathname='/p/456/edit';
 assert.notEqual((await inspect(x)).editorId,initial.editorId);
 assert.notEqual((await inspect(fixture())).editorId,initial.editorId);
});
