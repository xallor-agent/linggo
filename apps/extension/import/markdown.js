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

// Compare detached copies only. textContent alone joins adjacent paragraphs and ignores <br>.
function signature(html){
 const {body}=new DOMParser().parseFromString(html,'text/html');
 const blocks='h1,h2,h3,h4,h5,h6,table,tr,pre,blockquote,ul,ol,li';
 const code=Array.from(body.querySelectorAll('pre'),el=>el.textContent.replace(/\r\n/g,'\n').trim());
 for(const el of body.querySelectorAll(blocks+',p,div,section,figure,figcaption,th,td,br')){
  el.before(' ');
  el.after(' ');
 }
 return {
  text:body.textContent.replace(/\s+/g,' ').trim(),
  images:Array.from(body.querySelectorAll('img'),img=>img.getAttribute('src')),
  blocks:Array.from(body.querySelectorAll(blocks),el=>el.tagName).join(','),
  code:JSON.stringify(code),
 };
}

export function verifyImport(kind,expected,actual){
 if(kind==='markdown'){
  const normalize=text=>text.replace(/\r\n/g,'\n').trim();
  if(normalize(expected)!==normalize(actual))throw Error('编辑器中的 Markdown 与导入内容不一致，请核对正文。');
  return;
 }
 const before=signature(expected),after=signature(actual);
 if(before.images.length!==after.images.length)
  throw Error('图片数量不一致：导入 '+before.images.length+' 张，编辑器中有 '+after.images.length+' 张。请核对图片。');
 if(before.images.some((src,i)=>!src||src!==after.images[i]))
  throw Error('图片地址或顺序发生变化，请核对图片。');
 if(before.code!==after.code)throw Error('代码块与导入内容不一致，请核对代码。');
 if(before.text!==after.text)throw Error('编辑器中的文字与导入内容不一致，请核对正文。');
 if(before.blocks!==after.blocks)return '文字和图片地址已核对，编辑器调整了排版，请检查标题、列表和表格。';
}
