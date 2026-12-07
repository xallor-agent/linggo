import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeRelative,resolveImage,imageData,directoryBinding} from './files.js';
test('directory selection infers image prefix without a user mapping field',async()=>{
 const ancestor={resolve:async()=>['docs','a.md']};assert.equal((await directoryBinding(ancestor,{},'../images/a.png')).prefix,'');
 const images={name:'images',resolve:async()=>null};assert.equal((await directoryBinding(images,{},'../images/a.png')).prefix,'../images/');
 await assert.rejects(directoryBinding({name:'other',resolve:async()=>null},{},'../images/a.png'),/共同上级目录/);
 await assert.rejects(directoryBinding(images,{},'../../a.png'),/共同上级目录/);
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
 await assert.rejects(resolveImage(file,'../images/a.png',[{handle:separate}]),/未授权/);
 assert.equal((await resolveImage(file,'../images/a.png',[{handle:separate,prefix:'../images/'}])).name,'a.png');
 await assert.rejects(resolveImage(file,'../images/a.png',[{handle:{...root,queryPermission:async()=> 'denied'}}]),/未授权/);
});
test('invalid image bytes never become an image upload',async()=>{
 await assert.rejects(imageData(new File(['<script>bad</script>'],'fake.png',{type:'image/png'})),/不支持/);
});
