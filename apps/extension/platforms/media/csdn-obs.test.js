import test from 'node:test';
import assert from 'node:assert/strict';
import {csdnObsProvider} from './csdn-obs.js';
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
test('CSDN decodes local image without fetch and uploads once across Markdown and HTML',async()=>{
 const original=globalThis.fetch;let signatures=0,uploads=0,dataFetch=0;
 globalThis.fetch=async(url,options={})=>{
  if(String(url).startsWith('data:')){dataFetch++;throw TypeError('CSP connect-src refuses data:');}
  if(String(url).includes('/upload/signature')){signatures++;return Response.json({code:200,data:{host:'https://bucket.myhuaweicloud.com',filePath:'a.png',policy:'p',signature:'s',callbackBody:'b',callbackBodyType:'application/json',callbackUrl:'https://callback.csdn.net',accessId:'a',customParam:{}}});}
  assert.equal(String(url),'https://bucket.myhuaweicloud.com');assert.equal(options.method,'POST');const blob=options.body.get('file');assert.equal(blob.type,'image/png');assert.equal(blob.size,68);uploads++;
  return Response.json({code:200,data:{imageUrl:'https://img-blog.csdnimg.cn/frozen.png'}});
 };
 try{const result=await csdnObsProvider.materialize({markdown:`![x](${image})`,html:`<p><img src="${image}"></p>`});assert.equal(dataFetch,0);assert.deepEqual(result.warnings,[]);assert.equal(signatures,1);assert.equal(uploads,1);assert.match(result.markdown,/https:\/\/img-blog.csdnimg.cn\/frozen.png/);assert.match(result.html,/https:\/\/img-blog.csdnimg.cn\/frozen.png/);}finally{globalThis.fetch=original;}
});
