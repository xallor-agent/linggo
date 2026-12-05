import { marked } from "marked";
import { parseHTML } from "linkedom";

type Element = {tagName:string;innerHTML:string;attributes:ArrayLike<{name:string;value:string}>;getAttribute(name:string):string|null;setAttribute(name:string,value:string):void;removeAttribute(name:string):void;remove():void;querySelectorAll(selector:string):ArrayLike<Element>};
function parse(html:string):{document:{body:Element;querySelectorAll(selector:string):ArrayLike<Element>}} { return parseHTML(html) as unknown as {document:{body:Element;querySelectorAll(selector:string):ArrayLike<Element>}}; }

/** Parse image nodes, including reference-style Markdown and raw HTML. */
export function contentImageSources(markdown: string): string[] {
  const { document } = parse(`<html><body>${marked.parse(markdown, {async:false})}</body></html>`);
  return [...new Set(Array.from(document.querySelectorAll('img')).map(n => n.getAttribute('src') || '').filter(Boolean))];
}

export function freezeMarkdownImages(markdown: string, mapping: Record<string,string>): string {
  const tokens = marked.lexer(markdown);
  function rewrite(token: {type:string;raw:string;href?:string;text?:string;tokens?:unknown[];items?:unknown[]}):string {
    if(token.type==='image' && token.href && mapping[token.href]) return `![${(token.text||'').replace(/[\\\[\]]/g, '\\$&')}](${mapping[token.href]})`;
    if(token.type==='html') {
      const {document}=parse(`<html><body>${token.raw}</body></html>`);let changed=false;
      for(const img of Array.from(document.querySelectorAll('img'))) {const src=img.getAttribute('src')||'';if(mapping[src]){img.setAttribute('src',mapping[src]);changed=true;}}
      return changed?document.body.innerHTML:token.raw;
    }
    // Marked walks tables, nested lists and quotes correctly; modify only real image tokens.
    let out='',offset=0;
    marked.walkTokens([token] as Parameters<typeof marked.walkTokens>[0], child=>{
      if(child===token||!['image','html','code','codespan'].includes(child.type))return;
      const position=token.raw.indexOf(child.raw,offset);if(position<0)return;
      out+=token.raw.slice(offset,position)+(child.type==='image'||child.type==='html'?rewrite(child):child.raw);
      offset=position+child.raw.length;
    });
    return out+token.raw.slice(offset);
  }
  let out='',offset=0;
  for(const token of tokens) {const position=markdown.indexOf(token.raw,offset);if(position<0)continue;out+=markdown.slice(offset,position)+rewrite(token);offset=position+token.raw.length;}
  return out+markdown.slice(offset);
}

/** Preview is inert even before iframe sandbox/CSP. Styles/links cannot fetch resources. */
export function safePreviewHtml(html: string): string {
  const {document}=parse(`<html><body>${html}</body></html>`);
  const allowed=new Set('p div section figure figcaption span br hr h1 h2 h3 h4 h5 h6 strong b em i u s del blockquote pre code ul ol li table thead tbody tfoot tr td th img a sup sub details summary'.split(' '));
  for(const node of Array.from(document.body.querySelectorAll('*'))) {
    const tag=node.tagName.toLowerCase();
    if(!allowed.has(tag)){node.remove();continue;}
    for(const attr of Array.from(node.attributes)) {
      const name=attr.name.toLowerCase();
      if(['alt','title','colspan','rowspan'].includes(name)) continue;
      if(name==='style') {
        const clean=attr.value.split(';').map(part=>part.trim()).filter(part=>/^(?:color|background-color|font-size|font-family|font-weight|font-style|line-height|letter-spacing|text-align|text-decoration|white-space|word-break|overflow-wrap|margin(?:-(?:top|right|bottom|left))?|padding(?:-(?:top|right|bottom|left))?|border(?:-(?:top|right|bottom|left|color|width|style|radius))?|max-width|width|height|display|vertical-align)\s*:/i.test(part)&&!/[\\<>@]|url\s*\(|expression\s*\(|var\s*\(/i.test(part)).join(';');
        if(clean){node.setAttribute('style',clean);continue;}
      }
      if(tag==='img' && name==='src' && /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(attr.value)) continue;
      node.removeAttribute(attr.name);
    }
  }
  return document.body.innerHTML;
}

export function assertStaticContentHtml(html:string):void {
 const {document}=parse(`<html><body>${html}</body></html>`);
 for(const node of Array.from(document.querySelectorAll('*'))) {
  if(['script','iframe','form','object','embed','video','audio','svg','link','meta','base','style'].includes(node.tagName.toLowerCase()))throw new Error('正文含不支持的活动内容');
  for(const attr of Array.from(node.attributes)) {
   if(/^on/i.test(attr.name)||['srcset','srcdoc'].includes(attr.name.toLowerCase())||(/^(?:href|src)$/i.test(attr.name)&&/^\s*(?:javascript|vbscript):/i.test(attr.value))||(attr.name==='style'&&/url\s*\(|expression\s*\(|@import/i.test(attr.value)))throw new Error('正文含不支持的活动属性');
  }
 }
}
