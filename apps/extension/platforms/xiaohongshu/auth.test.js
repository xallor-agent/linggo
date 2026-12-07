import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readXhsPageIdentity,interpretXhsPageIdentity,checkXiaohongshuAuth} from './auth.js';
const fixture=(userInfo,extra={})=>vm.runInNewContext('('+readXhsPageIdentity.toString()+')()',{
 location:{origin:'https://www.xiaohongshu.com',pathname:'/explore'},
 window:{__INITIAL_STATE__:{user:{userInfo}}},
 document:{querySelector:s=>s.includes('.channel')?{}:null},...extra,
});
test('community page state plain and Vue value shapes resolve own account',()=>{
 for(const info of [{guest:false,userId:'u1',nickname:'作者'},{value:{guest:false,user_id:'u1',nickname:'作者'}}]){
  const r=interpretXhsPageIdentity(fixture(info));assert.equal(r.ok,true);assert.equal(r.id,'u1');assert.equal(r.name,'作者');
 }
});
test('guest, missing identity, login element absent, challenge and creator never fake green',()=>{
 assert.equal(interpretXhsPageIdentity(fixture({guest:true})).ok,false);
 assert.equal(interpretXhsPageIdentity(fixture({nickname:'昵称'})).code,'probe_blocked');
 assert.equal(interpretXhsPageIdentity(fixture({userId:'u1'},{document:{querySelector:()=>null}})).code,'probe_blocked');
 assert.equal(interpretXhsPageIdentity(fixture({userId:'u1'},{location:{origin:'https://www.xiaohongshu.com',pathname:'/website-login/captcha'}})).code,'probe_blocked');
 assert.equal(interpretXhsPageIdentity(fixture({userId:'u1'},{location:{origin:'https://creator.xiaohongshu.com',pathname:'/new/home'}})).code,'probe_blocked');
});
test('extension uses existing tabs and MAIN world, never independent network auth',async()=>{
 let called=0;globalThis.chrome={tabs:{query:async()=>[{id:3,url:'https://www.xiaohongshu.com/explore',active:true}]},scripting:{executeScript:async args=>{called++;assert.equal(args.world,'MAIN');assert.equal(args.target.tabId,3);return [{result:{state:'authenticated',id:'u1',name:'作者'}}];}}};
 const r=await checkXiaohongshuAuth();assert.equal(r.id,'u1');assert.equal(called,1);delete globalThis.chrome;
});
test('no main site tab does not declare creator session logged out; script failures need reload',async()=>{
 globalThis.chrome={tabs:{query:async()=>[]}};assert.equal((await checkXiaohongshuAuth()).code,'probe_blocked');
 globalThis.chrome={tabs:{query:async()=>[{id:3,url:'https://www.xiaohongshu.com/explore'}]},scripting:{executeScript:async()=>{throw Error('Cannot access')}}};assert.equal((await checkXiaohongshuAuth()).code,'need_reload');delete globalThis.chrome;
});
