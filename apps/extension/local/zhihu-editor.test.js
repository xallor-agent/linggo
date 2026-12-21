import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {webcrypto} from 'node:crypto';
import {zhihuEditorCommand} from '../platforms/zhihu/editor.js';
function fixture(url='https://zhuanlan.zhihu.com/write'){
 const model={props:{readOnly:false},resetWithValue(){},toHTML:()=>'<p>原正文</p>',isContentEmpty:()=>false};
 const el={getBoundingClientRect:()=>({width:600,height:300}),__reactFiber$fixture:{return:{stateNode:model}}};
 return {model,el,context:{location:new URL(url),document:{querySelectorAll:()=>[el]},crypto:webcrypto,TextEncoder}};
}
const inspect=x=>vm.runInNewContext('('+zhihuEditorCommand.toString()+')("inspect")',x.context);
test('observed Zhihu Draft model is recognized on article editor routes',async()=>{
 for(const url of ['https://zhuanlan.zhihu.com/write','https://zhuanlan.zhihu.com/p/123456/edit']){const x=fixture(url),r=await inspect(x);assert.equal(r.supported,true);assert.equal(r.kind,'richtext');assert.equal(r.empty,false);assert.equal(r.fingerprint.length,64);}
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
test('write uses Draft model and confirms the editor accepted the HTML',async()=>{
 let html='<p>旧正文</p>';
 const x=fixture();x.el.isConnected=true;
 x.model.isContentEmpty=()=>html==='';
 x.model.toHTML=()=>html;
 x.model.resetWithValue=value=>{html=value;};
 x.context.DOMParser=class{parseFromString(value){return {body:{innerHTML:String(value),textContent:String(value).replace(/<[^>]*>/g,''),querySelectorAll:()=>[]},querySelectorAll:()=>[]};}};
 const target=await inspect(x);
 const result=await vm.runInNewContext('('+zhihuEditorCommand.toString()+')("write",payload)',{...x.context,setTimeout,payload:{expected:target,replace:true,html:'<h1>新标题</h1><p>正文</p>',markdown:''}});
 assert.equal(result.written,true);
 assert.equal(html,'<h1>新标题</h1><p>正文</p>');
});
