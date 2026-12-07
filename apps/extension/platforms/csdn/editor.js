// Self-contained function serialized into the target page; no arbitrary selectors or code from messages.
export async function csdnEditorCommand(command,payload={}){
 const mdRoute=location.origin==='https://editor.csdn.net'&&/^\/md(?:\/|$)/.test(location.pathname);
 const richRoute=location.origin==='https://mp.csdn.net'&&/^\/mp_blog\/creation\/editor(?:\/[0-9]+)?\/?$/.test(location.pathname);
 if(!mdRoute&&!richRoute)return {supported:false};
 const visible=el=>!!el&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0;
 const md=mdRoute?[...document.querySelectorAll('pre.editor__inner[contenteditable="true"]')].filter(visible):[];
 // CSDN HtmlEditor-B9C7KakI.js creates this exact CKEditor instance; never use the AI composer.
 const ck=richRoute?window.CKEDITOR?.instances?.editor:null;
 if(richRoute&&(!ck||ck!==window.editorxx||ck.status!=='ready'||ck.readOnly||ck.mode!=='wysiwyg'||!visible(ck.container?.$)||typeof ck.getData!=='function'||typeof ck.setData!=='function'))return {supported:false};
 if(mdRoute&&md.length!==1)return {supported:false};
 const kind=mdRoute?'markdown':'richtext';
 let el=mdRoute?md[0]:ck.editable?.()?.$;
 if(!el)return {supported:false};
 const read=()=>kind==='markdown'?el.textContent:ck.getData();
 const empty=()=>!el.textContent.trim()&&!el.querySelector('img,table,video,iframe');
 const fingerprint=async()=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(read()))),b=>b.toString(16).padStart(2,'0')).join('');
 const snapshot=async()=>({supported:true,kind,url:location.href,fingerprint:await fingerprint(),empty:empty()});
 if(command==='inspect')return snapshot();
 if(command==='backup')return {kind,content:read(),url:location.href};
 if(command!=='write'||payload.expected?.url!==location.href||payload.expected?.kind!==kind||payload.expected?.fingerprint!==await fingerprint())throw Error('编辑页面或正文已变化，请重新打开导入');
 if(!empty()&&!payload.replace)throw Error('请先确认替换当前正文');
 const doc=el.ownerDocument;
 if(kind==='richtext'){
  ck.fire('saveSnapshot');
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('富文本写入未得到确认，请检查正文；不会自动重试')),10000);try{ck.setData(payload.html,{callback:()=>{clearTimeout(timeout);resolve();}});}catch(e){clearTimeout(timeout);reject(e);}});
  if(window.editorxx!==ck||ck.status!=='ready'||location.href!==payload.expected.url)throw Error('写入期间编辑器发生变化，请检查正文');
  ck.fire('change');ck.fire('saveSnapshot');ck.updateElement();el=ck.editable().$;
 }
 else{
  el.focus();const selection=doc.getSelection(),range=doc.createRange();range.selectNodeContents(el);selection.removeAllRanges();selection.addRange(range);
  // Community editor pipeline: delete selection then paste, not innerHTML assignment.
  doc.execCommand('delete');
  const dt=new DataTransfer();dt.setData('text/plain',payload.markdown);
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
