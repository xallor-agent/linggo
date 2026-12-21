import {svgToPngData} from '../dist/svg.js';
export {svgSize, svgToPngData} from '../dist/svg.js';
export function normalizeRelative(base,source){
 let raw;try{raw=decodeURIComponent(source.split('#')[0]);}catch{throw Error('图片路径编码无效：'+source);}
 raw=raw.replace(/\\/g,'/');
 if(/^[a-z][a-z\d+.-]*:/i.test(raw)||raw.startsWith('/'))throw Error('请将绝对图片路径改为相对路径：'+source);
 const parts=[...base];for(const part of raw.split('/')){if(!part||part==='.')continue;if(part==='..'){if(!parts.length)return null;parts.pop();}else parts.push(part);}return parts;
}
async function openAt(root,parts){let dir=root;for(const segment of parts.slice(0,-1))dir=await dir.getDirectoryHandle(segment);return dir.getFileHandle(parts.at(-1));}
export async function resolveImage(fileHandle,source,roots){
 let found=null,covered=false;
 for(const item of roots){
  if(await item.handle.queryPermission({mode:'read'})!=='granted')continue;
  const path=await item.handle.resolve(fileHandle);
  let parts;
  if(path)parts=normalizeRelative(path.slice(0,-1),source);
  else if(item.prefix&&source.replace(/\\/g,'/').startsWith(item.prefix))parts=normalizeRelative([],source.replace(/\\/g,'/').slice(item.prefix.length));
  if(!parts?.length)continue;covered=true;
  try{const candidate=await openAt(item.handle,parts);if(found&&!await found.isSameEntry(candidate))throw Error('图片目录映射冲突：'+source);found=candidate;}
  catch(e){if(e.name!=='NotFoundError'&&e.name!=='TypeMismatchError')throw e;}
 }
 if(!found)throw Object.assign(Error((covered?'已授权目录内找不到图片：':'图片位于授权范围外：')+source),{code:covered?'ASSET_MISSING':'ASSET_ACCESS',source});return found.getFile();
}
export function planDirectoryAccess(sources){
 const local=[...new Set(sources.filter(source=>! /^(?:https?:|data:)/i.test(source)))];
 let ancestorLevels=0;
 for(const source of local){
  normalizeRelative([],source); // Reject absolute/invalid paths before any permission request.
  const parts=decodeURIComponent(source.split('#')[0]).replace(/\\/g,'/').split('/'),stack=[];
  for(const part of parts){if(!part||part==='.')continue;if(part==='..'&&stack.length&&stack.at(-1)!=='..')stack.pop();else stack.push(part);}
  let up=0;while(stack[up]==='..')up++;ancestorLevels=Math.max(ancestorLevels,up);
 }
 return {sources:local,ancestorLevels};
}
async function coverage(handle,fileHandle,plan){
 const path=await handle.resolve(fileHandle);
 if(!path||!plan.sources.every(source=>normalizeRelative(path.slice(0,-1),source)?.length))return null;
 return path.length-1-plan.ancestorLevels;
}
export async function findCoveringDirectory(fileHandle,plan,roots){
 const candidates=[];
 for(const root of roots){try{
  const distance=await coverage(root.handle,fileHandle,plan);if(distance===null)continue;
  const permission=await root.handle.queryPermission({mode:'read'});candidates.push({root,permission,distance});
 }catch{/* An inaccessible or unrelated saved grant is not a reason to prompt for it. */}}
 candidates.sort((a,b)=>Number(b.permission==='granted')-Number(a.permission==='granted')||a.distance-b.distance);
 return candidates[0]||null;
}
export async function directoryBinding(handle,fileHandle,plan){
 if(await coverage(handle,fileHandle,plan)===null)throw Error('选择的目录不能覆盖文章和全部图片，请选择共同上级目录');
 return {handle,prefix:''};
}
export async function imageData(file){
 if(!file.size||file.size>20*1024*1024)throw Error('图片为空或超过 20 MiB：'+file.name);
 if(/\.svg$/i.test(file.name)||file.type==='image/svg+xml')return svgToPngData(file);
 const bytes=new Uint8Array(await file.arrayBuffer());let mime;
 if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)mime='image/png';
 else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)mime='image/jpeg';
 else if(String.fromCharCode(...bytes.slice(0,4))==='GIF8')mime='image/gif';
 else if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')mime='image/webp';
 else throw Error('不支持的图片格式：'+file.name);
 let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.slice(i,i+8192));
 return 'data:'+mime+';base64,'+btoa(binary);
}
export async function loadDirectories(){const db=await openDb();return new Promise((resolve,reject)=>{const r=db.transaction('dirs').objectStore('dirs').get('roots');r.onsuccess=()=>{db.close();resolve(r.result||[]);};r.onerror=()=>{db.close();reject(r.error);};});}
export async function saveDirectories(roots){const db=await openDb();return new Promise((resolve,reject)=>{const tx=db.transaction('dirs','readwrite');tx.objectStore('dirs').put(roots,'roots');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};});}
function openDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open('linggo-local-import',1);r.onupgradeneeded=()=>r.result.createObjectStore('dirs');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
