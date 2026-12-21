import fs from 'node:fs/promises';
import {wechatOptions,type WechatOptions} from './wechat-options.js';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import http from 'node:http';
import https from 'node:https';
import {
 contentImageSources, freezeMarkdownImages, safePreviewHtml, assertStaticContentHtml, mdToHtml,
 formatCsdnPublishAsync,formatZhihuAsync,formatWechatAsync,formatJuejinPublishAsync,
 formatCnblogsPublishAsync,formatToutiaoPublishAsync,withLocalSvgRenderer,
} from '@linggo/formatter';

export const SUPPORTED_PLATFORMS=['stub','csdn','zhihu','wechat_oa','juejin','cnblogs','toutiao','xiaohongshu'];
export const MAX_ASSET_BYTES=20*1024*1024;
export const MAX_CONTENT_BYTES=100*1024*1024;
export interface ContentAsset {source:string;base64:string;mime:string}
export interface ContentInput {title:string;bodyMarkdown:string;sourceRef?:string;platform?:string;assets?:ContentAsset[];wechat?:WechatOptions}
function fail(code:string,message:string):never {throw Object.assign(new Error(message),{code});}
function hash(bytes:Buffer|string):string{return createHash('sha256').update(bytes).digest('hex');}
function imageMime(bytes:Buffer):string {
 if(bytes.length>MAX_ASSET_BYTES)fail('ASSET_TOO_LARGE','图片超过 20 MiB');
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(/^GIF8[79]a/.test(bytes.subarray(0,6).toString()))return 'image/gif';
 if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'image/webp';
 fail('ASSET_TYPE_UNSUPPORTED','预览素材必须是 PNG、JPEG、GIF 或 WebP');
}
function decode(base64:string,mime:string):Buffer {
 if(typeof base64!=='string'||base64.length>Math.ceil(MAX_ASSET_BYTES/3)*4||! /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64))fail('INVALID_ASSET','图片编码或大小无效');
 const b=Buffer.from(base64,'base64');
 if(imageMime(b)!==mime.toLowerCase())fail('INVALID_ASSET','图片类型与实际内容不一致');
 return b;
}
function isRemote(source:string):boolean{return /^https?:\/\//i.test(source);}
function isData(source:string):boolean{return /^data:/i.test(source);}
function dataImage(source:string):Buffer {
 const m=source.match(/^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/i);
 if(!m)fail('INVALID_ASSET','不支持的内嵌图片');
 return decode(m[2]!,m[1]!);
}
export function publicAddress(ip:string):boolean {
 if(isIP(ip)===4){const [a,b]=ip.split('.').map(Number) as [number,number];return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0||b===2))||(a===198&&(b===18||b===19||b===51))||(a===203&&b===0));}
 return isIP(ip)===6&&/^[23][0-9a-f]{3}:/i.test(ip)&&!/^2001:(?:0:|db8:|10:|20:)/i.test(ip)&&!/^2002:/i.test(ip);
}
/** Pin resolved public address for the actual connection; validate every redirect. */
async function remoteImage(source:string,depth=0):Promise<Buffer> {
 if(depth>3)fail('ASSET_FETCH_FAILED','图片重定向过多');
 const url=new URL(source);
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password)fail('ASSET_URL_UNSAFE','不支持的图片地址');
 const host=url.hostname.replace(/^\[|\]$/g,'');
 const addresses=await lookup(host,{all:true,verbatim:true});
 if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))fail('ASSET_URL_UNSAFE','禁止读取本机或内网图片地址');
 const address=addresses[0]!;
 const reply=await new Promise<{location?:string;bytes?:Buffer}>((resolve,reject)=>{
  const req=(url.protocol==='https:'?https:http).get(url,{family:address.family,lookup:(_name,_options,cb)=>cb(null,address.address,address.family),headers:{Accept:'image/png,image/jpeg,image/gif,image/webp'}},res=>{
   if([301,302,303,307,308].includes(res.statusCode||0)&&res.headers.location){res.resume();resolve({location:new URL(res.headers.location,url).href});return;}
   if(res.statusCode!==200){res.resume();reject(Object.assign(new Error(`图片下载失败 (${res.statusCode})`),{code:'ASSET_FETCH_FAILED'}));return;}
   const parts:Buffer[]=[];let size=0;
   res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>MAX_ASSET_BYTES){req.destroy(Object.assign(new Error('图片超过 20 MiB'),{code:'ASSET_TOO_LARGE'}));return;}parts.push(chunk);});
   res.on('end',()=>resolve({bytes:Buffer.concat(parts)}));res.on('error',reject);
  });
  req.setTimeout(15000,()=>req.destroy(Object.assign(new Error('图片下载超时'),{code:'ASSET_FETCH_FAILED'})));req.on('error',reject);
 });
 return reply.location?remoteImage(reply.location,depth+1):reply.bytes!;
}

export async function collectContent(filePath:string,options:{title?:string;assetRoot?:string;cover?:string}={}):Promise<ContentInput> {
 const file=await fs.realpath(path.resolve(filePath));
 if((await fs.stat(file)).size>MAX_CONTENT_BYTES)fail('CONTENT_TOO_LARGE','文章超过内容包限制');
 const bodyMarkdown=await fs.readFile(file,'utf8');
 const root=await fs.realpath(options.assetRoot?path.resolve(options.assetRoot):path.dirname(file));
 const assets:ContentAsset[]=[];let size=Buffer.byteLength(bodyMarkdown);
 await withLocalSvgRenderer(async renderSvg => {
  for(const source of new Set([...contentImageSources(bodyMarkdown),...(options.cover?[options.cover]:[])])) {
   if(isRemote(source)||isData(source))continue;
   if(/^[a-z][a-z0-9+.-]*:/i.test(source)||path.isAbsolute(source))fail('ASSET_PATH_UNSAFE','素材须为授权根内相对路径');
   let decoded:string;try{decoded=decodeURIComponent(source.split('#')[0]!);}catch{fail('ASSET_PATH_UNSAFE','素材路径编码无效');}
   const target=await fs.realpath(path.resolve(path.dirname(file),decoded!));
   const rel=path.relative(root,target);
   if(rel==='..'||rel.startsWith(`..${path.sep}`)||path.isAbsolute(rel))fail('ASSET_PATH_UNSAFE','素材越过授权目录');
   if((await fs.stat(target)).size>MAX_ASSET_BYTES)fail('ASSET_TOO_LARGE','图片超过 20 MiB');
   let bytes:Buffer=await fs.readFile(target);
   if(path.extname(decoded!).toLowerCase()==='.svg') {
    if(bytes.length>MAX_ASSET_BYTES)fail('ASSET_TOO_LARGE','图片超过 20 MiB');
    bytes=await renderSvg(bytes,path.basename(target));
   }
   size+=bytes.length;if(size>MAX_CONTENT_BYTES)fail('CONTENT_TOO_LARGE','内容包超过 100 MiB');
   assets.push({source,base64:bytes.toString('base64'),mime:imageMime(bytes)});
  }
 });
 const title=(options.title||bodyMarkdown.match(/^#\s+(.+)$/m)?.[1]||path.basename(file,path.extname(file))).trim();
 return {title,bodyMarkdown,sourceRef:path.basename(file),assets};
}

export async function preparePreview(input:ContentInput,dataDir:string) {
 if(typeof input.title!=='string'||!input.title.trim()||typeof input.bodyMarkdown!=='string')fail('INVALID_INPUT','缺少标题或 Markdown 正文');
 const platform=input.platform||'stub';
 const wechat=platform==='wechat_oa'?wechatOptions(input.wechat):undefined;
 if(!SUPPORTED_PLATFORMS.includes(platform))fail('UNSUPPORTED_PLATFORM','不支持的平台');
 let size=Buffer.byteLength(input.bodyMarkdown);if(size>MAX_CONTENT_BYTES)fail('CONTENT_TOO_LARGE','内容包超过 100 MiB');
 const supplied=new Map<string,ContentAsset>();
 for(const asset of input.assets||[]) {if(supplied.has(asset.source))fail('INVALID_ASSET','重复素材来源');supplied.set(asset.source,asset);}
 const mapping:Record<string,string>={};
 const assets:Array<{source:string;hash:string;mime:string;size:number}>=[];
 const assetDir=path.join(dataDir,'assets');await fs.mkdir(assetDir,{recursive:true,mode:0o700});
 for(const source of new Set([...contentImageSources(input.bodyMarkdown),...(wechat?.cover?[wechat.cover]:[])])) {
  const suppliedAsset=supplied.get(source);
  const bytes=suppliedAsset?decode(suppliedAsset.base64,suppliedAsset.mime):isData(source)?dataImage(source):isRemote(source)?await remoteImage(source):fail('ASSET_MISSING',`缺少素材：${source}`);
  const mime=imageMime(bytes);size+=bytes.length;if(size>MAX_CONTENT_BYTES)fail('CONTENT_TOO_LARGE','内容包超过 100 MiB');
  const sha=hash(bytes);await fs.writeFile(path.join(assetDir,sha),bytes,{flag:'wx',mode:0o600}).catch((e:NodeJS.ErrnoException)=>{if(e.code!=='EEXIST')throw e;});
  mapping[source]=`data:${mime};base64,${bytes.toString('base64')}`;assets.push({source,hash:sha,mime,size:bytes.length});
 }
 if(wechat?.cover)wechat.cover=mapping[wechat.cover];
 const bodyMarkdown=freezeMarkdownImages(input.bodyMarkdown,mapping);
 const base={title:input.title.trim(),bodyMarkdown};
 let title=base.title,contentMarkdown=bodyMarkdown,contentHtml='';
 if(platform==='csdn'){const x=await formatCsdnPublishAsync(base);title=x.title;contentMarkdown=x.markdown;contentHtml=x.html;}
 else if(platform==='zhihu'||platform==='wechat_oa'){const x=await (platform==='zhihu'?formatZhihuAsync:formatWechatAsync)(base);title=x.title;contentHtml=x.body;}
 else if(platform==='juejin'||platform==='cnblogs'){const x=await (platform==='juejin'?formatJuejinPublishAsync:formatCnblogsPublishAsync)(base);title=x.title;contentMarkdown=x.markdown;contentHtml=mdToHtml(x.markdown);}
 else if(platform==='toutiao'){const x=await formatToutiaoPublishAsync(base);title=x.title;contentHtml=x.html;}
 else contentHtml=mdToHtml(contentMarkdown);
 try {assertStaticContentHtml(contentHtml);} catch {fail('CONTENT_UNSUPPORTED','正文含活动内容或属性，请移除后重新预览');}
 for(const source of contentImageSources(contentHtml)) {
  if(!isData(source))fail('ASSET_NOT_FROZEN','平台产物仍包含未冻结图片，请重新准备内容');
  dataImage(source);
 }
 if(Buffer.byteLength(contentHtml)+Buffer.byteLength(contentMarkdown)>MAX_CONTENT_BYTES)fail('CONTENT_TOO_LARGE','渲染后的平台产物超过 100 MiB');
 const previewHtml=safePreviewHtml(contentHtml);
 const warnings:string[]=[];
 if(title!==base.title)warnings.push('标题已按平台长度限制截断，请核对预览');
 if(/<\s*(script|iframe|form|object|embed|video|audio|svg)\b/i.test(contentHtml))fail('CONTENT_UNSUPPORTED','正文含不支持的活动内容，请在 Agent 中移除后重新预览');
 const artifactHash=hash(JSON.stringify({platform,title,contentMarkdown,contentHtml,assets:assets.map(a=>a.hash),formatterVersion:'local-1',wechat}));
 const result={platform,title,sourceMarkdown:input.bodyMarkdown,sourceRef:input.sourceRef,sourceHash:hash(input.bodyMarkdown),bodyMarkdown,contentMarkdown,contentHtml,previewHtml,artifactHash,assets,warnings,formatterVersion:'local-1',...(wechat?{wechat}:{})};
 if(Buffer.byteLength(JSON.stringify(result))>MAX_CONTENT_BYTES)fail('CONTENT_TOO_LARGE','完整预览包超过 100 MiB，请减少图片大小');
 return result;
}
