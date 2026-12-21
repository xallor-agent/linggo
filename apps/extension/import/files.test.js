import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeRelative,resolveImage,imageData,directoryBinding,planDirectoryAccess,findCoveringDirectory} from './files.js';
import {svgSize} from '../dist/svg.js';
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
test('SVG viewport uses CSS lengths, aspect ratio and bounded output dimensions',()=>{
 const box={viewBox:'0 0 800 400'};
 for(const [attrs,width,height] of [
  [box,800,400],[{...box,width:'600'},600,300],[{...box,height:'150'},300,150],
  [{...box,width:'100%',height:'100%'},800,400],[{width:'1in',height:'12pt'},96,16],
  [{width:'600'},600,150],[{},300,150],[{width:'10000',height:'5000'},4096,2048],
  [{width:'5000',height:'5000'},4000,4000],
 ]){
  assert.deepEqual(svgSize({getAttribute:key=>attrs[key]}),{width,height},JSON.stringify(attrs));
 }
 assert.deepEqual(svgSize({getAttribute:()=>null,style:{getPropertyValue:key=>key==='width'?'96px':'48px'}}),{width:96,height:48});
});
