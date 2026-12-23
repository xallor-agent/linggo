import {marked} from '../vendor/marked.js';
const MAX_DOCUMENT=10*1024*1024;
export function parseMarkdown(text){
 if(new TextEncoder().encode(text).length>MAX_DOCUMENT)throw Error('Markdown 超过 10 MiB');
 if(!text.trim())throw Error('Markdown 文件为空');
 text=text.replace(/\r\n?/g,'\n');
 const tokens=marked.lexer(text), sources=new Set();
 marked.walkTokens(tokens,token=>{
  if(token.type==='image')sources.add(token.href);
  if(token.type==='html')for(const img of new DOMParser().parseFromString(token.raw,'text/html').querySelectorAll('img'))if(img.getAttribute('src'))sources.add(img.getAttribute('src'));
 });
 return {text,tokens,sources:[...sources]};
}
export function rewriteMarkdown(parsed,mapping){
 function rewrite(token){
  if(mapping.has(token))return '\n\n![]('+mapping.get(token)+')\n\n';
  if(token.type==='image'&&mapping.get(token.href))return `![${(token.text||'').replace(/[\\\[\]]/g,'\\$&')}](${mapping.get(token.href)}${token.title?' "'+token.title.replace(/"/g,'&quot;')+'"':''})`;
  if(token.type==='html'){
   const doc=new DOMParser().parseFromString(token.raw,'text/html');let changed=false;
   for(const img of doc.querySelectorAll('img'))if(mapping.get(img.getAttribute('src'))){img.setAttribute('src',mapping.get(img.getAttribute('src')));changed=true;}
   return changed?doc.body.innerHTML:token.raw;
  }
  let out='',offset=0;
  marked.walkTokens([token],child=>{
   if(child===token||!['image','html','code','codespan'].includes(child.type))return;
   const at=token.raw.indexOf(child.raw,offset);if(at<0)return;
   out+=token.raw.slice(offset,at)+(['image','html'].includes(child.type)?rewrite(child):child.raw);offset=at+child.raw.length;
  });return out+token.raw.slice(offset);
 }
 let out='',offset=0;for(const token of parsed.tokens){const at=parsed.text.indexOf(token.raw,offset);if(at<0)continue;out+=parsed.text.slice(offset,at)+rewrite(token);offset=at+token.raw.length;}return out+parsed.text.slice(offset);
}
export function richHtml(markdown){
 const doc=new DOMParser().parseFromString(marked.parse(markdown,{async:false}),'text/html');
 const allowed=new Set('p div section figure figcaption span br hr h1 h2 h3 h4 h5 h6 strong b em i u s del blockquote pre code ul ol li table thead tbody tfoot tr td th img a sup sub'.split(' '));
 for(const node of [...doc.body.querySelectorAll('*')]){
  if(!allowed.has(node.tagName.toLowerCase())){node.remove();continue;}
  for(const attr of [...node.attributes]){
   if(['alt','title','colspan','rowspan'].includes(attr.name))continue;
   if(attr.name==='src'&&node.tagName==='IMG'&&/^https?:\/\//i.test(attr.value))continue;
   if(attr.name==='href'&&node.tagName==='A'&&/^(https?:|mailto:|#)/i.test(attr.value))continue;
   node.removeAttribute(attr.name);
  }
 }
 if(!doc.body.textContent.trim()&&!doc.body.querySelector('img[src]'))throw Error('转换后正文为空，请检查文档');
 return doc.body.innerHTML;
}

// Compare the editor model, not the visible contenteditable or the injected HTML string.
export function verifyImport(kind,expected,actual){
 const normalize=text=>text.replace(/\r\n/g,'\n').trim();
 function signature(html){
  const {body}=new DOMParser().parseFromString(html,'text/html');
  return JSON.stringify({
   text:body.textContent.replace(/\s+/g,' ').trim(),
   images:Array.from(body.querySelectorAll('img'),img=>img.getAttribute('src')),
   blocks:Array.from(body.querySelectorAll('h1,h2,h3,h4,h5,h6,table,tr,pre,blockquote,ul,ol,li'),el=>el.tagName),
   code:Array.from(body.querySelectorAll('pre'),el=>normalize(el.textContent)),
  });
 }
 const compare=kind==='markdown'?normalize:signature;
 if(compare(expected)!==compare(actual))throw Error('编辑器未完整接收内容，请检查当前正文；不会自动重复导入');
}
