// Isolated fixture QA; never uses the user browser profile or real platform writes.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require(process.env.LINGGO_PLAYWRIGHT_MODULE||'playwright');
// Exercise both import paths with a transparent SVG containing an embedded red square.
async function verifySvg(panel,folder) {
 const {collectContent,preparePreview}=await import('../packages/application/dist/local/content.js');
 const inner='<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>';
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="64" viewBox="0 0 16 8"><image x="4" width="8" height="8" href="data:image/svg+xml;base64,${Buffer.from(inner).toString('base64')}"/></svg>`;
 const md=path.join(folder,'diagram.md');
 fs.writeFileSync(path.join(folder,'diagram.svg'),svg);
 fs.writeFileSync(md,'![diagram](diagram.svg)');
 const preview=await preparePreview({...await collectContent(md),platform:'zhihu'},folder);
 assert.equal(preview.assets[0].mime,'image/png');
 const png=fs.readFileSync(path.join(folder,'assets',preview.assets[0].hash)).toString('base64');
 assert.ok(preview.contentHtml.includes(png));
 const result=await panel.evaluate(async ({svg,png})=>{
  const {imageData}=await import('./import/files.js');
  async function pixels(uri){
   const img=new Image();img.src=uri;await img.decode();
   if(img.naturalWidth!==64||img.naturalHeight!==32)throw Error('Expected a 64×32 PNG');
   const canvas=document.createElement('canvas');canvas.width=64;canvas.height=32;
   const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);return ctx.getImageData(0,0,64,32).data;
  }
  const a=await pixels(await imageData(new File([svg],'diagram.svg'))), b=await pixels('data:image/png;base64,'+png);
  const center=4*(16*64+32);
  return {center:[...a.slice(center,center+4)],cornerAlpha:a[3],same:a.every((v,i)=>v===b[i])};
 },{svg,png});
 assert.deepEqual(result,{center:[255,0,0,255],cornerAlpha:0,same:true});
 console.log('PASS: extension and CLI preserve embedded SVG pixels');
}
(async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'linggo-import-qa-')),ext=path.join(folder,'extension');fs.cpSync(path.resolve('apps/extension'),ext,{recursive:true,filter:src=>path.basename(src)!=='node_modules'});
 // Exercise the shipped background, selection gate and runtime. Replace network access only.
 const bg=path.join(ext,'background.js');
 fs.writeFileSync(bg,`globalThis.WebSocket=class{readyState=0;};
 globalThis.uploads=[];
 globalThis.fetch=async(url,opts)=>{
  if(url.includes('getBaseInfo'))return Response.json({code:200,data:{name:'csdn-user'}});
  if(url.endsWith('/me'))return Response.json({id:'zhihu-user'});
  if(url.endsWith('/uploaded_images')){
   const img=opts.body.get('picture');
   uploads.push(await img.arrayBuffer());
   return Response.json({src:'https://pic.zhimg.com/'+uploads.length+'.png'});
  }
  if(String(url).includes('/upload/signature'))return Response.json({code:200,data:{host:'https://bucket.myhuaweicloud.com',filePath:'image.png',policy:'p',signature:'s',callbackBody:'b',callbackBodyType:'json',callbackUrl:'https://callback.csdn.net',accessId:'a',customParam:{}}});if(String(url)==='https://bucket.myhuaweicloud.com'){return Response.json({code:200,data:{imageUrl:'https://i-blog.csdnimg.cn/direct/img.png'}});}throw Error('Unexpected network');};
 `+fs.readFileSync(bg,'utf8'));
 const ctx=await chromium.launchPersistentContext(path.join(folder,'profile'),{headless:true,viewport:{width:420,height:900},...(process.env.LINGGO_BROWSER_PATH?{executablePath:process.env.LINGGO_BROWSER_PATH}:{}),ignoreDefaultArgs:['--disable-extensions'],args:['--disable-extensions-except='+ext,'--load-extension='+ext]});
 try{
 const ckRoot=path.resolve(process.env.LINGGO_CKEDITOR_ROOT||'data/ckeditor-runtime/package');if(!fs.existsSync(path.join(ckRoot,'ckeditor.js')))throw Error('Install ckeditor4@4.22.1 QA assets first; see docs/plans/csdn-richtext-fix.md');
 await ctx.route('https://editor.csdn.net/**',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:`<div id="ai" contenteditable="true">AI 不应修改</div><pre class="editor__inner" contenteditable="true"></pre><script>const body=document.querySelector('pre');body.addEventListener('paste',e=>{e.preventDefault();body.textContent=e.clipboardData.getData('text/plain');window.model=body.innerHTML;});</script>`}));
 await ctx.route('https://mp.csdn.net/**',route=>{
  const pathname=new URL(route.request().url()).pathname;
  if(pathname.startsWith('/ckeditor/')){const file=path.resolve(ckRoot,pathname.slice('/ckeditor/'.length));if(!file.startsWith(ckRoot+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});const ext=path.extname(file);return route.fulfill({contentType:ext==='.js'?'text/javascript':ext==='.css'?'text/css':ext==='.png'?'image/png':'application/octet-stream',body:fs.readFileSync(file)});}
  return route.fulfill({contentType:'text/html; charset=utf-8',body:`<div id="ai" contenteditable="true">AI 不应修改</div><textarea id="editor"></textarea><script src="/ckeditor/ckeditor.js"></script><script>window.editorxx=CKEDITOR.replace('editor',{customConfig:'',allowedContent:true,versionCheck:false,toolbar:[],height:300});window.editorxx.on('change',()=>window.model=window.editorxx.getData());</script>`});
 });
 const editor=await ctx.newPage();await editor.goto('https://editor.csdn.net/md');let worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');const id=new URL(worker.url()).host;
 await worker.evaluate(()=>chrome.storage.local.set({enabledPlatforms:['zhihu','csdn']}));
 const panel=await ctx.newPage();const errors=[];panel.on('pageerror',e=>errors.push(e.message));await panel.goto('chrome-extension://'+id+'/popup.html');await editor.bringToFront();await panel.evaluate(()=>chrome.tabs.onActivated);await panel.waitForTimeout(300);
 await ctx.route('https://zhuanlan.zhihu.com/**',r=>r.fulfill({contentType:'text/html',body:`
  <div class="public-DraftEditor-content" contenteditable="true">fixture</div><script>
  window.model='';window.writes=0;
  document.querySelector('div').__reactFiber$fixture={stateNode:{
   isContentEmpty:()=>!model,toHTML:()=>model,
   resetWithValue(html){
    writes++;
    const {body}=new DOMParser().parseFromString(html,'text/html');
    for(const node of [...body.childNodes])if(node.nodeType===3&&!node.textContent.trim())node.remove();
    for(const br of body.querySelectorAll('br'))br.replaceWith(String.fromCharCode(10));
    if(window.dropImages)body.querySelector('img').remove();
    model=body.innerHTML;
    history.replaceState(null,'','/p/42/edit');
   }
  }}</script>`}));
 const load=async md=>panel.evaluate(text=>{
   window.showOpenFilePicker=async()=>[{getFile:async()=>new File([text],'test.md')}];
 },md);
 const done=async()=>assert.match(await panel.locator('#importStatus').textContent(),/导入完成/);
 // Readback tolerates layout changes but preserves word boundaries and code whitespace.
 const differences=await panel.evaluate(async()=>{
  const {verifyImport}=await import('./import/markdown.js');
  const check=(expected,actual)=>{
   try{return verifyImport('richtext',expected,actual) || 'match';}catch(e){return e.message;}
  };
  return [
   check('<h1>A</h1>','<h2>A</h2>'),
   check('<p>one two</p>','<p>onetwo</p>'),
   check('<pre>a  b</pre>','<pre>a b</pre>'),
   check('<img src="a"><img src="b">','<img src="b"><img src="a">')
  ];
 });
 assert.match(differences[0],/调整了排版/);
 assert.match(differences[1],/文字与导入内容不一致/);
 assert.match(differences[2],/代码块/);
 assert.match(differences[3],/图片地址或顺序/);
 const flow='~~~mermaid\nflowchart LR\n A-->B\n~~~';
 await editor.goto('https://zhuanlan.zhihu.com/write');
 await editor.bringToFront();
 const zhihu='[data-manual-import="zhihu"]';
 const click=async sel=>{
  await panel.waitForFunction(s=>document.querySelector(s)?.disabled===false,sel);
  await panel.locator(sel).evaluate(el=>el.click());
  if(sel.startsWith('[data-manual-import'))await panel.locator('#manualImport.open').waitFor();
  if(['#importPick','#importAuthorize','#importReplace'].includes(sel))await panel.waitForFunction(()=>!document.querySelector('#importPick').disabled);
 };
 await click(zhihu);
 await load('## Test\n\nFirst line  \nSecond line\n\n'+flow);
 await click('#importPick');
 await done();
 assert.match(await editor.evaluate(()=>window.model),/<img src="https:\/\/pic.zhimg.com\/1.png" alt=""/);
 const png=await worker.evaluate(()=>Array.from(new Uint8Array(uploads[0])));
 assert.equal(Buffer.from(png).readUInt32BE(0),0x89504e47);
 assert.ok(Buffer.from(png).readUInt32BE(16)>60,'rendered diagram must not collapse to empty padding');
 assert.doesNotMatch(await editor.evaluate(()=>window.model),/mermaid|flowchart/i);
 await click('#importClose');
 await click(zhihu);
 await load('~~~mermaid\nnot valid\n~~~');
 await click('#importPick');
 await panel.waitForFunction(()=>document.querySelector('#importStatus').textContent.includes('确认替换'));
 await click('#importReplace');
 await panel.waitForFunction(()=>document.querySelector('#importStatus').textContent.includes('Mermaid 渲染失败'));
 assert.equal(await editor.evaluate(()=>window.writes),1);
 assert.equal(await worker.evaluate(()=>uploads.length),1);
 await click('#importClose');
 console.log('PASS: Zhihu Draft fixture, autosave and local Mermaid PNG');
 await editor.goto('https://editor.csdn.net/md');await editor.bringToFront();
 await verifySvg(panel,folder);
 await click('[data-manual-import="csdn"]');
 await load(flow);
 await click('#importPick');
 await done();
 assert.equal(await editor.locator('pre').textContent(),flow);
 await click('#importClose');

 await panel.evaluate(async()=>{const root=await navigator.storage.getDirectory();const docs=await root.getDirectoryHandle('docs',{create:true}),images=await root.getDirectoryHandle('images',{create:true});const img=await images.getFileHandle('a.png',{create:true});let w=await img.createWritable();await w.write(Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0)));await w.close();const md=await docs.getFileHandle('article.md',{create:true});w=await md.createWritable();await w.write('# 标题\n\n![图片](../images/a.png)\n\n![重复][ref]\n\n[ref]: ../images/a.png\n\n`![示例](none.png)`\n\n|A|B|\n|---|---|\n|1|2|');await w.close();const writes=[],bytes=await (await img.getFile()).arrayBuffer();let extra='';for(const name of ['B','C','D','E','G']){const dir=await root.getDirectoryHandle(name,{create:true});for(let i=0;i<20;i++){writes.push((async()=>{const f=await dir.getFileHandle(i+'.png',{create:true});const stream=await f.createWritable();await stream.write(bytes);await stream.close();})());extra+='\n\n![图'+name+i+'](../'+name+'/'+i+'.png)';}}await Promise.all(writes);const content=await (await md.getFile()).text();w=await md.createWritable();await w.write(content+extra);await w.close();window.directoryCalls=0;window.showOpenFilePicker=async()=>[md];window.showDirectoryPicker=async options=>{if(options.mode!=='read'||!options.startIn||!await options.startIn.isSameEntry(md))throw Error('Missing selected document startIn');window.directoryCalls++;return root;};});
 // The same file needs exactly one common grant on either platform.
 for (const platform of ['zhihu','csdn']) {
  await panel.evaluate(async()=>{
   await (await import('./import/files.js')).saveDirectories([]);
   window.directoryCalls=0;
  });
  await editor.goto(platform==='zhihu'?'https://zhuanlan.zhihu.com/write':'https://editor.csdn.net/md');
  await editor.bringToFront();
  await click('[data-manual-import="'+platform+'"]');
  assert.equal(await panel.locator('#importRun,#importPrefix,#importForget,#importDirectories,#importReauthorize').count(),0);
  await click('#importPick');

  if(await panel.locator('#importAuthorize').isVisible()){
   assert.match(await panel.locator('#importStatus').textContent(),/上移 1 级/);
   await click('#importAuthorize');
  }
  console.log('Checking local image import:',platform);
  await done();
  assert.equal(await panel.evaluate(()=>window.directoryCalls),1);
  if(platform==='zhihu'){
   assert.equal(await editor.evaluate(()=>new DOMParser().parseFromString(model,'text/html').images.length),102);
   assert.equal(await worker.evaluate(()=>uploads.length),2,'one diagram, one unique local image');
   await click('#importClose');
  }
 }
 assert((await editor.locator('pre').textContent()).includes('https://i-blog.csdnimg.cn/direct/img.png'));assert((await editor.locator('pre').textContent()).includes('`![示例](none.png)`'));assert.equal(await editor.locator('#ai').textContent(),'AI 不应修改');await panel.screenshot({path:'data/csdn-manual-import-success.png'});await click('#importClose');
 await editor.goto('https://mp.csdn.net/mp_blog/creation/editor?not_checkout=1');await editor.waitForFunction(()=>window.editorxx?.status==='ready');await editor.bringToFront();await click('[data-manual-import="csdn"]');await panel.waitForFunction(()=>document.querySelector('#importTitle').textContent.includes('富文本'));await click('#importPick');await done();
 assert.equal(await editor.evaluate(()=>window.editorxx.editable().$.querySelectorAll('img').length),102);assert.equal(await editor.evaluate(()=>window.editorxx.editable().$.querySelectorAll('table').length),1);assert.equal(await editor.evaluate(()=>window.editorxx.editable().$.querySelector('h1').textContent),'标题');assert.equal(await editor.locator('#ai').textContent(),'AI 不应修改');assert.equal(await panel.evaluate(()=>window.directoryCalls),1);await click('#importClose');
 assert((await editor.evaluate(()=>window.model)).includes('<h1>标题</h1>'));await editor.screenshot({path:'data/csdn-real-ckeditor-import.png'});
 await click('[data-manual-import="csdn"]');await click('#importPick');await panel.waitForFunction(()=>document.querySelector('#importStatus').textContent.includes('确认替换'));await editor.evaluate(()=>new Promise(resolve=>window.editorxx.setData('<p>用户后来修改</p>',{callback:resolve})));await click('#importReplace');await panel.waitForFunction(()=>document.querySelector('#importStatus').textContent.includes('变化'));assert.equal(await editor.evaluate(()=>window.editorxx.editable().$.textContent.trim()),'用户后来修改');await click('#importClose');
 await panel.evaluate(async()=>{await (await import('./import/files.js')).saveDirectories([]);const root=await navigator.storage.getDirectory(),docs=await root.getDirectoryHandle('docs');const png=await (await (await root.getDirectoryHandle('images')).getFileHandle('a.png')).getFile();const img=await docs.getFileHandle('same.png',{create:true});let w=await img.createWritable();await w.write(await png.arrayBuffer());await w.close();const md=await docs.getFileHandle('same.md',{create:true});w=await md.createWritable();await w.write('# 同级图片\n\n![图片](same.png)');await w.close();window.showOpenFilePicker=async()=>[md];window.showDirectoryPicker=async options=>{if(options.mode!=='read'||!options.startIn||!await options.startIn.isSameEntry(md))throw Error('Wrong startIn for sibling image');window.directoryCalls++;return docs;};});
 await editor.goto('https://editor.csdn.net/md');await editor.bringToFront();await click('[data-manual-import="csdn"]');await click('#importPick');if(await panel.locator('#importAuthorize').isVisible()){assert((await panel.locator('#importStatus').textContent()).includes('确认当前文件夹即可'));await click('#importAuthorize');}await done();assert.equal(await panel.evaluate(()=>window.directoryCalls),2);await click('#importClose');
 await editor.goto('https://editor.csdn.net/md');await editor.bringToFront();await click('[data-manual-import="csdn"]');await panel.locator('#manualImport.open').waitFor();await panel.evaluate(async()=>{const r=await navigator.storage.getDirectory();const f=await r.getFileHandle('plain.md',{create:true});const w=await f.createWritable();await w.write('# 纯文字');await w.close();window.showOpenFilePicker=async()=>[f];});await click('#importPick');await done();assert(!(await panel.locator('#importAuthorize').isVisible()));assert.equal(await panel.evaluate(()=>window.directoryCalls),2);await click('#importClose');
 // Reuse the same granted directory on Zhihu, without another prompt.
 await editor.goto('https://zhuanlan.zhihu.com/p/42/edit');
 await editor.bringToFront();
 await panel.evaluate(async()=>{
   const docs=await (await navigator.storage.getDirectory()).getDirectoryHandle('docs');
   window.showOpenFilePicker=async()=>[await docs.getFileHandle('same.md')];
 });
 await click(zhihu);await click('#importPick');await done();
 assert.match(await editor.evaluate(()=>window.model),/https:\/\/pic.zhimg.com\/3.png/);
 assert.equal(await panel.evaluate(()=>window.directoryCalls),2);
 await click('#importClose');
 // A dropped image must not be reported as success, or trigger a second write.
 await editor.evaluate(()=>{window.dropImages=true});
 await click(zhihu);await click('#importPick');await click('#importReplace');
 assert.match(await panel.locator('#importStatus').textContent(),/图片数量不一致：导入 1 张，编辑器中有 0 张/);
 assert.equal(await editor.evaluate(()=>writes),2);
 assert.equal(await panel.locator('#importBackup').isVisible(),true);
 await click('#importClose');
 await editor.goto('https://mp.csdn.net/mp_blog/manage/article');await panel.waitForFunction(()=>document.querySelector('[data-manual-import="csdn"]').disabled);assert.deepEqual(errors,[]);console.log('PASS: CLI offline; folder grant and parent image; MD and richtext verified; code/table preserved; AI untouched; edit conflicts and other pages blocked');
 }finally{await ctx.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
