import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeRelative,resolveImage,imageData,directoryBinding,planDirectoryAccess,findCoveringDirectory,svgSize} from './files.js';
test('B C D E G images share one A grant, never one prompt per branch',async()=>{
 const sources=['B','C','D','E','G'].flatMap(name=>Array.from({length:20},(_,i)=>`../${name}/${i}.png`));
 const plan=planDirectoryAccess(sources);assert.equal(plan.ancestorLevels,1);assert.equal(plan.sources.length,100);
 const a={resolve:async()=>['docs','article.md']};assert.equal((await directoryBinding(a,{},plan)).prefix,'');
 await assert.rejects(directoryBinding({resolve:async()=>['article.md']},{},plan),/共同上级目录/);
 await assert.rejects(directoryBinding({resolve:async()=>null},{},plan),/共同上级目录/);
});
test('whole-document plan normalizes paths and chooses deepest covering existing grant',async()=>{
 const plan=planDirectoryAccess(['a/../../B/1.png','../C/2.png','https://example.test/a.png','data:image/png;base64,AA==','../C/2.png']);
 assert.equal(plan.ancestorLevels,1);assert.equal(plan.sources.length,2);
 assert.equal(planDirectoryAccess(['a/../b/1.png']).ancestorLevels,0);
 assert.equal(planDirectoryAccess(['../../B/1.png','../C/2.png']).ancestorLevels,2);
 const wide={handle:{resolve:async()=>['A','docs','article.md'],queryPermission:async()=> 'granted'}};
 const nearest={handle:{resolve:async()=>['docs','article.md'],queryPermission:async()=> 'prompt'}};
 assert.equal((await findCoveringDirectory({},plan,[wide,nearest])).root,wide);
 assert.equal((await findCoveringDirectory({},plan,[nearest])).root,nearest);
 assert.equal(await findCoveringDirectory({},plan,[{handle:{resolve:async()=>null}}]),null);
});
test('missing image inside authorized root does not request new authorization',async()=>{
 const root={queryPermission:async()=> 'granted',resolve:async()=>['a.md'],getFileHandle:async()=>{throw Object.assign(Error('missing'),{name:'NotFoundError'});}};
 await assert.rejects(resolveImage({},'missing.png',[{handle:root}]),{code:'ASSET_MISSING'});
});
test('relative paths use MD location, normalize parents, preserve directory identities',()=>{
 assert.deepEqual(normalizeRelative(['docs'],'../images/a%20b.png'),['images','a b.png']);
 assert.deepEqual(normalizeRelative(['docs'],'a/logo.png'),['docs','a','logo.png']);
 assert.equal(normalizeRelative([],'../secret.png'),null);
 assert.throws(()=>normalizeRelative([],'C:\\Users\\a.png'),/绝对/);
 assert.throws(()=>normalizeRelative([],'file:///secret.png'),/绝对/);
});
test('additional authorized ancestor resolves parent images; unrelated roots require explicit mapping',async()=>{
 const file={name:'article.md'};const image={getFile:async()=>({name:'a.png'})};
 const images={getFileHandle:async name=>{assert.equal(name,'a.png');return image;}};
 const root={queryPermission:async()=> 'granted',resolve:async()=>['docs','article.md'],getDirectoryHandle:async name=>{assert.equal(name,'images');return images;}};
 assert.equal((await resolveImage(file,'../images/a.png',[{handle:root}])).name,'a.png');
 const separate={...images,queryPermission:async()=> 'granted',resolve:async()=>null};
 await assert.rejects(resolveImage(file,'../images/a.png',[{handle:separate}]),/授权范围外/);
 assert.equal((await resolveImage(file,'../images/a.png',[{handle:separate,prefix:'../images/'}])).name,'a.png');
 await assert.rejects(resolveImage(file,'../images/a.png',[{handle:{...root,queryPermission:async()=> 'denied'}}]),/授权范围外/);
});
test('invalid image bytes never become an image upload',async()=>{
 await assert.rejects(imageData(new File(['<script>bad</script>'],'fake.png',{type:'image/png'})),/不支持/);
});
test('SVG dimensions use viewBox when width and height are omitted',()=>{
 const svg={getAttribute(name){return name==='viewBox'?'0 0 1200 600':null;}};
 assert.deepEqual(svgSize(svg),{width:1200,height:600});
});
