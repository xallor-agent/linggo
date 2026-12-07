// Self-contained function serialized into the target page; no arbitrary selectors or code from messages.
export async function csdnEditorCommand(command,payload={}){
 if(location.hostname!=='editor.csdn.net'||!/^\/(?:md|editor)(?:\/|$)/.test(location.pathname))return {supported:false};
 const visible=el=>!!el&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0;
 const md=[...document.querySelectorAll('pre.editor__inner[contenteditable="true"]')].filter(visible);
 // Only known article editor roots, never arbitrary contenteditable (CSDN also has an AI composer).
 const rich=[...document.querySelectorAll('#editor .ProseMirror[contenteditable="true"],.editor-content .tiptap[contenteditable="true"],#editor .ql-editor[contenteditable="true"]')].filter(visible);
 let tiny;
 if(window.tinymce?.editors)tiny=Array.from(window.tinymce.editors).find(ed=>ed.getBody&&visible(ed.getContainer?.())&&ed.getBody()?.id==='tinymce');
 const kind=md.length===1?'markdown':rich.length===1||tiny?'richtext':null;
 if(!kind||md.length>1||rich.length>1)return {supported:false};
 const el=kind==='markdown'?md[0]:tiny?tiny.getBody():rich[0];
 const read=()=>kind==='markdown'?el.textContent:(tiny?tiny.getContent():el.innerHTML);
 const empty=()=>!el.textContent.trim()&&!el.querySelector('img,table,video,iframe');
 const fingerprint=async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(read()))),b=>b.toString(16).padStart(2,'0')).join('');
 const snapshot=async()=>({supported:true,kind,url:location.href,fingerprint:await fingerprint(),empty:empty()});
 if(command==='inspect')return snapshot();
 if(command==='backup')return {kind,content:read(),url:location.href};
 if(command!=='write'||payload.expected?.url!==location.href||payload.expected?.kind!==kind||payload.expected?.fingerprint!==await fingerprint())throw Error('编辑页面或正文已变化，请重新打开导入');
 if(!empty()&&!payload.replace)throw Error('请先确认替换当前正文');
 const doc=el.ownerDocument;
 if(kind==='richtext'&&tiny){tiny.undoManager.transact(()=>tiny.setContent(payload.html));tiny.fire('input');tiny.fire('change');tiny.save();}
 else{
  el.focus();const selection=doc.getSelection(),range=doc.createRange();range.selectNodeContents(el);selection.removeAllRanges();selection.addRange(range);
  // Community editor pipeline: delete selection then paste, not innerHTML assignment.
  doc.execCommand('delete');
  const dt=new DataTransfer();dt.setData('text/plain',payload.markdown);
  if(kind==='richtext')dt.setData('text/html',payload.html);
  el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
 }
 await new Promise(resolve=>setTimeout(resolve,400));
 const normalized=s=>s.replace(/\r\n/g,'\n').trim();
 let matches;
 if(kind==='markdown')matches=normalized(read())===normalized(payload.markdown);
 else{
  const expected=new DOMParser().parseFromString(payload.html,'text/html');
  const text=node=>node.textContent.replace(/\s+/g,' ').trim();
  const srcs=node=>[...node.querySelectorAll('img')].map(img=>img.getAttribute('src'));
  const actual=new DOMParser().parseFromString(read(),'text/html');
  const structure=node=>['h1','h2','h3','h4','h5','h6','table','tr','pre','blockquote','ul','ol','li'].map(tag=>node.querySelectorAll(tag).length);
  matches=text(expected.body)===text(actual.body)&&JSON.stringify(srcs(expected))===JSON.stringify(srcs(actual))&&JSON.stringify(structure(expected))===JSON.stringify(structure(actual));
 }
 if(!matches)throw Error('编辑器未完整接收内容，请检查当前正文；不会自动重复导入');
 return {...await snapshot(),written:true};
}
