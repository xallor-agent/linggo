import test from 'node:test';
import assert from 'node:assert/strict';
import {Bridge,proof} from './bridge.js';
const pause=()=>new Promise(r=>setTimeout(r,5));
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await pause();}throw Error('Timed out waiting for handshake');}
class FakeSocket{
 static OPEN=1;static sockets=[];
 constructor(){this.readyState=0;this.sent=[];FakeSocket.sockets.push(this);}
 open(){this.readyState=1;this.onopen?.();}
 send(s){this.sent.push(JSON.parse(s));}
 message(data){this.onmessage?.({data:JSON.stringify(data)});}
 close(){this.readyState=3;this.onclose?.();}
}
function storage(initial={}){const data={...initial};return {data,async get(keys){return Object.fromEntries(keys.filter(k=>k in data).map(k=>[k,data[k]]));},async set(v){Object.assign(data,v);}};}
async function fixture(fresh=false){const original=globalThis.WebSocket;globalThis.WebSocket=FakeSocket;const saved=storage({instanceId:'test_instance',...(fresh?{}:{secret:'a'.repeat(64)})});const events=[];const bridge=new Bridge(saved,e=>events.push(e));await bridge.connect();const socket=FakeSocket.sockets.at(-1);socket.open();return {bridge,socket,saved,events,cleanup(){socket.close();globalThis.WebSocket=original;}};}
const challenge=socket=>({type:'challenge',nonce:'b'.repeat(64),sessionId:crypto.randomUUID(),clientNonce:socket.sent[0].clientNonce,protocolVersion:'1.0'});
const transcript=(c)=>`${c.nonce}:${c.sessionId}:test_instance:${c.clientNonce}:1.0`;
test('unsigned ready never activates fake server',async()=>{const f=await fixture();try{f.socket.message({type:'ready',sessionId:'fake',protocolVersion:'1.0'});await until(()=>f.socket.readyState===3);assert.equal(f.bridge.ready,false);assert.deepEqual(f.events,[]);}finally{f.cleanup();}});
test('fresh instance enrolls automatically and pins after ready',async()=>{const f=await fixture(true);try{const c=challenge(f.socket);f.socket.message(c);await until(()=>f.socket.sent.length===2);assert.equal(f.socket.sent[1].type,'enroll');const secret='c'.repeat(64);f.socket.message({type:'enrolled',instanceId:'test_instance',sessionId:c.sessionId,secret});await pause();assert.equal(f.saved.data.secret,undefined);f.socket.message({type:'ready',sessionId:c.sessionId,protocolVersion:'1.0',serverProof:await proof(secret,'server:'+transcript(c))});await until(()=>f.bridge.ready);assert.equal(f.saved.data.secret,secret);assert.equal(f.events.length,1);}finally{f.cleanup();}});

test('known instance never accepts replacement enrollment secret',async()=>{const f=await fixture();try{const c=challenge(f.socket);f.socket.message(c);await until(()=>f.socket.sent.length===2);assert.equal(f.socket.sent[1].type,'authenticate');f.socket.message({type:'enrolled',instanceId:'test_instance',sessionId:c.sessionId,secret:'c'.repeat(64)});await until(()=>f.socket.readyState===3);assert.equal(f.saved.data.secret,'a'.repeat(64));assert.equal(f.bridge.ready,false);}finally{f.cleanup();}});

test('known secret rejects forged server proof',async()=>{const f=await fixture();try{const c=challenge(f.socket);f.socket.message(c);await until(()=>f.socket.sent.length===2);f.socket.message({type:'ready',sessionId:c.sessionId,protocolVersion:'1.0',serverProof:'c'.repeat(64)});await until(()=>f.socket.readyState===3);assert.equal(f.bridge.ready,false);assert.deepEqual(f.events,[]);}finally{f.cleanup();}});

test('old challenge replay rejected under fresh client nonce',async()=>{const f=await fixture();try{const old=challenge(f.socket);await f.bridge.connect(true);const current=FakeSocket.sockets.at(-1);current.open();assert.notEqual(current.sent[0].clientNonce,old.clientNonce);current.message(old);await until(()=>current.readyState===3);assert.equal(f.bridge.ready,false);assert.deepEqual(f.events,[]);}finally{f.cleanup();}});
test('authenticated ready on superseded socket cannot change current session',async()=>{const f=await fixture();try{const c=challenge(f.socket);f.socket.message(c);await until(()=>f.socket.sent.length===2);await f.bridge.connect(true);const current=FakeSocket.sockets.at(-1);current.open();f.socket.message({type:'ready',sessionId:c.sessionId,protocolVersion:'1.0',serverProof:await proof(f.saved.data.secret,'server:'+transcript(c))});await pause();assert.equal(f.bridge.ready,false);assert.deepEqual(f.events,[]);}finally{f.cleanup();}});
