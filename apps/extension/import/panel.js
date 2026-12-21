import {parseMarkdown,rewriteMarkdown,richHtml} from './markdown.js';
import {planDirectoryAccess,findCoveringDirectory,directoryBinding,resolveImage,imageData,loadDirectories,saveDirectories} from './files.js';
export function initImportPanel(send){
 const $=id=>document.getElementById(id);let target=null,fileHandle=null,prepared=null,roots=[],busy=false,cancelled=false,sessionId=null,pendingAccess=null,platformId=null;
 const message=(text,bad=false)=>{$('importStatus').textContent=text;$('importStatus').style.color=bad?'var(--bad)':'var(--muted)';};
 const controls=value=>{busy=value;for(const id of ['importPick','importAuthorize','importReplace','importRun'])$(id).disabled=value;};
 async function analyze(){
  prepared=null;pendingAccess=null;$('importAuthorize').hidden=true;$('importRun').disabled=true;if(!fileHandle)return;
  const file=await fileHandle.getFile();if(!/\.(md|markdown)$/i.test(file.name))throw Error('请选择 Markdown 文件');
  const parsed=parseMarkdown(await file.text()),plan=planDirectoryAccess(parsed.sources),images=new Map(),missing=[];let bytes=file.size;
  $('importFile').textContent=file.name;
  for(const source of parsed.sources){
   if(/^https?:/i.test(source))continue;
   try{const data=/^data:/i.test(source)?source:await imageData(await resolveImage(fileHandle,source,roots));bytes+=data.length;if(bytes>100*1024*1024)throw Error('文档与图片超过 100 MiB');images.set(source,data);}
   catch(e){missing.push(e.message);if(e.code==='ASSET_ACCESS')pendingAccess={plan};}
  }
  $('importFile').textContent=file.name;
  if(missing.length){
   if(pendingAccess){
    const covering=await findCoveringDirectory(fileHandle,plan,roots);
    if(covering&&covering.permission!=='granted')pendingAccess.root=covering.root;
    $('importAuthorize').hidden=false;
    message(pendingAccess.root?'需要恢复文章及全部图片所在目录的读取权限，授权后自动继续。':plan.ancestorLevels?`图片引用涉及上级目录。授权窗口将从文档所在目录打开，请上移 ${plan.ancestorLevels} 级并确认共同目录。`:'需要读取文档旁的图片。授权窗口将打开在文档所在目录，确认当前文件夹即可。');
   }else message(missing.slice(0,4).join('\n'),true);
   return;
  }
  prepared={parsed,images};message(`已就绪：${images.size} 张本地图片。点击导入后上传图片并填入当前${target.kind==='markdown'?' Markdown':'富文本'}编辑器。`);$('importRun').disabled=false;
 }
 async function safely(fn){try{await fn();}catch(e){if(e.name!=='AbortError')message(e.message,true);}}
 async function authorize(){
  if(!pendingAccess)return;
  const pending=pendingAccess;
  try{
   if(pending.root){if(await pending.root.handle.requestPermission({mode:'read'})!=='granted'){message('未获授权，点击继续授权后可重试。');return;}}
   else{
    const handle=await window.showDirectoryPicker({mode:'read',startIn:fileHandle});
    const binding=await directoryBinding(handle,fileHandle,pending.plan);
    const old=await Promise.all(roots.map(r=>r.handle.isSameEntry(handle)));
    roots=roots.filter((_,i)=>!old[i]);roots.push(binding);await saveDirectories(roots);
   }
   await analyze();
  }catch(e){
   if(e.name==='AbortError'){message('已取消授权，尚未上传图片。');return;}
   if(e.name==='SecurityError'||e.name==='NotAllowedError'){message('请点击继续授权，打开系统文件夹授权窗口。');return;}
   throw e;
  }
 }
 $('importPick').onclick=()=>safely(async()=>{
  [fileHandle]=await window.showOpenFilePicker({multiple:false,types:[{description:'Markdown',accept:{'text/markdown':['.md','.markdown']}}]});
  await analyze();
  // A second picker requires transient activation; never loop or manufacture a gesture.
  if(pendingAccess&&navigator.userActivation?.isActive)await authorize();
 });
 $('importAuthorize').onclick=()=>safely(authorize);
 $('importBackup').onclick=()=>safely(async()=>{const {manualImportBackup:backup}=await chrome.storage.local.get('manualImportBackup');if(!backup)throw Error('尚无导入备份');const url=URL.createObjectURL(new Blob([backup.content],{type:backup.kind==='markdown'?'text/markdown':'text/html'}));const a=document.createElement('a');a.href=url;a.download='CSDN-导入前备份.'+(backup.kind==='markdown'?'md':'html');a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);});
 $('importClose').onclick=()=>{if(busy){cancelled=true;message('正在停止；已上传图片会保留，不会继续写入正文。');return;}$('manualImport').classList.remove('open');$('manualImport').setAttribute('aria-hidden','true');prepared=null;fileHandle=null;};
 $('importRun').onclick=()=>safely(async()=>{
  if(!prepared||busy)return;if(!target.empty&&!$('importReplace').checked){message('请确认替换当前编辑器正文',true);return;}
  cancelled=false;controls(true);$('importClose').textContent='停止';
  try{
   sessionId=(await send('import.begin',{platformId,target,replace:$('importReplace').checked})).sessionId;
   const mapping={};let n=0;const cache=new Map();
   for(const [source,data] of prepared.images){if(cancelled)throw Error('已停止，当前正文未导入');message(`正在上传图片 ${++n}/${prepared.images.size}`);if(!cache.has(data))cache.set(data,(await send('import.upload',{platformId,sessionId,data})).url);mapping[source]=cache.get(data);}
   if(cancelled)throw Error('已停止，当前正文未导入');
   const markdown=rewriteMarkdown(prepared.parsed,mapping),html=richHtml(markdown);
   message('正在写入当前编辑器…');try{await send('import.write',{platformId,sessionId,markdown,html});}catch(e){$('importBackup').hidden=target.empty;throw e;}prepared=null;$('importBackup').hidden=true;message(`导入完成。请在 ${target.platformName||'目标平台'} 编辑器中核对内容；扩展未点击保存或发布。`);
  }finally{if(sessionId)await send('import.end',{sessionId}).catch(()=>{});sessionId=null;controls(false);$('importRun').disabled=!prepared;$('importClose').textContent='关闭';}
 });
 return {async open(id){
  platformId=id;const selected=await send('import.inspect',{platformId});if(!selected.supported)throw Error('请在当前平台已支持的编辑器中导入');target=selected;roots=await loadDirectories();
  $('manualImport').classList.add('open');$('manualImport').setAttribute('aria-hidden','false');$('importTitle').textContent=target.kind==='markdown'?'导入到 Markdown 编辑器':'导入到富文本编辑器';
  $('importReplaceRow').hidden=target.empty;$('importReplace').checked=false;fileHandle=null;prepared=null;$('importFile').textContent='未选择文档';$('importRun').disabled=true;
  pendingAccess=null;$('importAuthorize').hidden=true;$('importBackup').hidden=true;message('');
 },async refresh(){const buttons=document.querySelectorAll('[data-manual-import]');if(!buttons.length)return;for(const button of buttons){let state;try{state=await send('import.inspect',{platformId:button.dataset.manualImport});}catch{}button.disabled=busy||!state?.supported;button.title=state?.supported?'导入本地 Markdown 和图片':'当前页面没有可导入的编辑器';}}};
}
