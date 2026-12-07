const $=id=>document.getElementById(id);
const previewId=new URL(location.href).searchParams.get('previewId');
async function read(method,params={}){const response=await chrome.runtime.sendMessage({type:'rpc',method,params});if(!response?.ok)throw Error(response?.error||'本地服务未连接');return response.data;}
function safeDocument(html){
 const doc=new DOMParser().parseFromString(html,'text/html');
 for(const el of doc.querySelectorAll('script,iframe,object,embed,form,base,link,meta,svg,math'))el.remove();
 for(const el of doc.querySelectorAll('*'))for(const a of [...el.attributes]){
  if(a.name.startsWith('on')||['srcdoc','action','formaction','href','srcset'].includes(a.name)||(a.name==='src'&&!/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(a.value)))el.removeAttribute(a.name);
 }
 return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'"><style>html,body{margin:0;padding:0;overflow:hidden}body{font:16px/1.85 system-ui;color:#242a25;display:flow-root}img{max-width:100%;height:auto}pre{overflow:auto;background:#f6f7f6;padding:16px;border-radius:6px}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:8px}h2,h3{line-height:1.5}p:first-child{margin-top:0}</style>`+doc.body.innerHTML;
}
// Parent-only layout observation; the sandbox permits same-origin reads, never scripts.
$('article').addEventListener('load',()=>{
 const frame=$('article'),doc=frame.contentDocument;if(!doc)return;
 const resize=()=>{frame.style.height=Math.ceil(doc.body.getBoundingClientRect().height+2)+'px';};
 new ResizeObserver(resize).observe(doc.body);for(const img of doc.images)img.addEventListener('load',resize);resize();
});
(async()=>{try{
 const preview=await read('preview.get',{previewId});const names={csdn:'CSDN',zhihu:'知乎',juejin:'掘金',jianshu:'简书',cnblogs:'博客园',toutiao:'头条号',wechat_oa:'微信公众号'};
 $('title').textContent=preview.title;document.title=preview.title+' · Linggo';$('platform').textContent=names[preview.platform]||preview.platform;
 if(preview.platform==='wechat_oa'){
  const options=preview.wechat||{},info=$('articleInfo');info.hidden=false;
  const meta=document.createElement('p');meta.textContent=[options.articleType==='newspic'?'图片消息':'图文文章',options.author?'作者：'+options.author:'',options.digest?'摘要：'+options.digest:'',options.sourceUrl?'原文：'+options.sourceUrl:'',options.comments?(options.fansOnly?'仅粉丝评论':'开放评论'):'评论关闭'].filter(Boolean).join(' · ');info.append(meta);
  if(options.cover){const label=document.createElement('p');label.textContent='封面';const cover=document.createElement('img');cover.alt='';if(/^data:image\/(png|jpeg|gif|webp);base64,/i.test(options.cover))cover.src=options.cover;cover.style.maxWidth='240px';cover.style.maxHeight='160px';info.append(label,cover);}
  else $('platform').textContent+=' · 首张图片用作封面';
 }
 $('article').srcdoc=safeDocument(preview.previewHtml||preview.contentHtml);
 }catch(e){$('notice').hidden=false;$('notice').textContent=e.message;}})();
