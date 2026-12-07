import {parseMarkdown,rewriteMarkdown,richHtml} from './markdown.js';
import {localReference,resolveImage,imageData,loadDirectories,saveDirectories} from './files.js';
export function initImportPanel(send){
 const $=id=>document.getElementById(id);let target=null,fileHandle=null,prepared=null,roots=[],busy=false,cancelled=false,sessionId=null;
 const message=(text,bad=false)=>{$('importStatus').textContent=text;$('importStatus').style.color=bad?'var(--bad)':'var(--muted)';};
 const controls=value=>{busy=value;for(const id of ['importPick','importDirectory','importForget','importPrefix','importReplace','importRun','importReauthorize'])$(id).disabled=value;};
 const directories=async()=>{$('importDirectories').textContent=roots.map(r=>(r.handle.name||'已授权目录')+(r.prefix?' → '+r.prefix:'')).join('、')||'尚未授权图片目录';const permissions=await Promise.all(roots.map(r=>r.handle.queryPermission({mode:'read'}).catch(()=> 'denied')));$('importReauthorize').hidden=!permissions.some(p=>p!=='granted');};
 const save=async()=>{await saveDirectories(roots);directories();};
 async function analyze(){
  prepared=null;$('importRun').disabled=true;if(!fileHandle)return;
  const file=await fileHandle.getFile();if(!/\.(md|markdown)$/i.test(file.name))throw Error('请选择 Markdown 文件');
  const parsed=parseMarkdown(await file.text()),images=new Map(),missing=[];let bytes=file.size;
  for(const source of parsed.sources){
   if(/^https?:/i.test(source))continue;
   try{const data=/^data:/i.test(source)?source:await imageData(await resolveImage(fileHandle,source,roots));bytes+=data.length;if(bytes>100*1024*1024)throw Error('文档与图片超过 100 MiB');images.set(source,data);}
   catch(e){missing.push(e.message);}
  }
  $('importFile').textContent=file.name;
  if(missing.length){message(missing.slice(0,8).join('\n')+(missing.length>8?`\n另有 ${missing.length-8} 项`:'')+'\n请选择包含文档和图片的共同上级目录，或添加图片目录映射。',true);return;}
  prepared={parsed,images};message(`已就绪：${images.size} 张本地图片。点击导入后上传图片并填入当前${target.kind==='markdown'?' Markdown':'富文本'}编辑器。`);$('importRun').disabled=false;
 }
 async function safely(fn){try{await fn();}catch(e){if(e.name!=='AbortError')message(e.message,true);}}
 $('importPick').onclick=()=>safely(async()=>{
  [fileHandle]=await window.showOpenFilePicker({multiple:false,types:[{description:'Markdown',accept:{'text/markdown':['.md','.markdown']}}]});
  await analyze();
 });
 $('importDirectory').onclick=()=>safely(async()=>{
  const handle=await window.showDirectoryPicker({mode:'read'}),prefix=$('importPrefix').value.trim().replace(/\\/g,'/');
  if(prefix&&(!localReference(prefix)||!prefix.endsWith('/')))throw Error('映射前缀须为本地相对目录并以 / 结尾，例如 ../images/');
  const old=await Promise.all(roots.map(r=>r.handle.isSameEntry(handle)));roots=roots.filter((_,i)=>!old[i]);roots.push({handle,prefix});await save();await analyze();
 });
 $('importForget').onclick=()=>safely(async()=>{roots=[];await save();await analyze();});
 $('importBackup').onclick=()=>safely(async()=>{const {manualImportBackup:backup}=await chrome.storage.local.get('manualImportBackup');if(!backup)throw Error('尚无导入备份');const url=URL.createObjectURL(new Blob([backup.content],{type:backup.kind==='markdown'?'text/markdown':'text/html'}));const a=document.createElement('a');a.href=url;a.download='CSDN-导入前备份.'+(backup.kind==='markdown'?'md':'html');a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);});
 $('importReauthorize').onclick=()=>safely(async()=>{for(const root of roots)if(await root.handle.requestPermission({mode:'read'})!=='granted')throw Error('目录未获授权：'+root.handle.name);await analyze();});
 $('importClose').onclick=()=>{if(busy){cancelled=true;message('正在停止；已上传图片会保留，不会继续写入正文。');return;}$('manualImport').classList.remove('open');$('manualImport').setAttribute('aria-hidden','true');prepared=null;fileHandle=null;};
 $('importRun').onclick=()=>safely(async()=>{
  if(!prepared||busy)return;if(!target.empty&&!$('importReplace').checked){message('请确认替换当前编辑器正文',true);return;}
  cancelled=false;controls(true);$('importClose').textContent='停止';
  try{
   sessionId=(await send('import.begin',{target,replace:$('importReplace').checked})).sessionId;
   const mapping={};let n=0;const cache=new Map();
   for(const [source,data] of prepared.images){if(cancelled)throw Error('已停止，当前正文未导入');message(`正在上传图片 ${++n}/${prepared.images.size}`);if(!cache.has(data))cache.set(data,(await send('import.upload',{sessionId,data})).url);mapping[source]=cache.get(data);}
   if(cancelled)throw Error('已停止，当前正文未导入');
   const markdown=rewriteMarkdown(prepared.parsed,mapping),html=richHtml(markdown);
   message('正在写入当前编辑器…');await send('import.write',{sessionId,markdown,html});prepared=null;message('导入完成。请在 CSDN 编辑器中核对内容；扩展未点击保存或发布。');
  }finally{if(sessionId)await send('import.end',{sessionId}).catch(()=>{});sessionId=null;controls(false);$('importRun').disabled=!prepared;$('importClose').textContent='关闭';}
 });
 return {async open(){
  const selected=await send('import.inspect');if(!selected.supported)throw Error('请在当前 CSDN Markdown 或已支持的富文本编辑器中导入');target=selected;roots=await loadDirectories();
  $('manualImport').classList.add('open');$('manualImport').setAttribute('aria-hidden','false');$('importTitle').textContent=target.kind==='markdown'?'导入到 Markdown 编辑器':'导入到富文本编辑器';
  $('importReplaceRow').hidden=target.empty;$('importReplace').checked=false;fileHandle=null;prepared=null;$('importFile').textContent='未选择文档';$('importRun').disabled=true;
  message('选择 MD 文档，引用图片将从已授权目录自动读取。');directories();
 },async refresh(){const buttons=document.querySelectorAll('[data-manual-import]');if(!buttons.length)return;let state;try{state=await send('import.inspect');}catch{}for(const button of buttons){button.disabled=busy||!state?.supported;button.title=state?.supported?'导入本地 Markdown 和图片':'当前页面没有可导入的 CSDN 编辑器';}}};
}
