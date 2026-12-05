import test from 'node:test';
import assert from 'node:assert/strict';
import {dataImageToBlob,cachedImageUpload} from './image-data.js';
test('data images decode without invoking fetch and invalid sources reject',async()=>{
 const saved=globalThis.fetch;globalThis.fetch=()=>{throw Error('unexpected fetch');};
 try{const b=dataImageToBlob('data:image/png;base64,AQIDBA==');assert.equal(b.type,'image/png');assert.deepEqual([...new Uint8Array(await b.arrayBuffer())],[1,2,3,4]);assert.throws(()=>dataImageToBlob('https://example.com/a.png'));assert.throws(()=>dataImageToBlob('data:image/svg+xml;base64,AAAA'));assert.throws(()=>dataImageToBlob('data:image/png;base64,!'));}finally{globalThis.fetch=saved;}
});
test('operation cache deduplicates successes and failed attempts, fresh operation may retry',async()=>{
 let count=0;const upload=async()=>{count++;throw Error('upload rejected');};const operation=cachedImageUpload(upload);
 await Promise.allSettled([operation('a'),operation('a')]);await assert.rejects(operation('a'));assert.equal(count,1);
 await assert.rejects(cachedImageUpload(upload)('a'));assert.equal(count,2);
});
