export function normalizeRelative(base,source){
 let raw;try{raw=decodeURIComponent(source.split('#')[0]);}catch{throw Error('图片路径编码无效：'+source);}
 raw=raw.replace(/\\/g,'/');
 if(/^[a-z][a-z\d+.-]*:/i.test(raw)||raw.startsWith('/'))throw Error('请将绝对图片路径改为相对路径：'+source);
 const parts=[...base];for(const part of raw.split('/')){if(!part||part==='.')continue;if(part==='..'){if(!parts.length)return null;parts.pop();}else parts.push(part);}return parts;
}
async function openAt(root,parts){let dir=root;for(const segment of parts.slice(0,-1))dir=await dir.getDirectoryHandle(segment);return dir.getFileHandle(parts.at(-1));}
export async function resolveImage(fileHandle,source,roots){
 let found=null;
 for(const item of roots){
  if(await item.handle.queryPermission({mode:'read'})!=='granted')continue;
  const path=await item.handle.resolve(fileHandle);
  let parts;
  if(path)parts=normalizeRelative(path.slice(0,-1),source);
  else if(item.prefix&&source.replace(/\\/g,'/').startsWith(item.prefix))parts=normalizeRelative([],source.replace(/\\/g,'/').slice(item.prefix.length));
  if(!parts?.length)continue;
  try{const candidate=await openAt(item.handle,parts);if(found&&!await found.isSameEntry(candidate))throw Error('图片目录映射冲突：'+source);found=candidate;}
  catch(e){if(e.name!=='NotFoundError'&&e.name!=='TypeMismatchError')throw e;}
 }
 if(!found)throw Object.assign(Error('未找到或未授权：'+source),{code:'ASSET_ACCESS',source});return found.getFile();
}
export async function directoryBinding(handle,fileHandle,source){
 if(await handle.resolve(fileHandle))return {handle,prefix:''};
 const normalized=source.replace(/\\/g,'/'),slash=normalized.lastIndexOf('/');
 const prefix=slash<0?'':normalized.slice(0,slash+1);
 let name;try{name=decodeURIComponent(prefix.split('/').filter(Boolean).at(-1)||'');}catch{throw Error('图片目录路径编码无效');}
 if(!prefix||name==='..'||handle.name!==name)throw Error('请选择包含文章和图片的共同上级目录，或引用路径对应的图片目录');
 return {handle,prefix};
}
export async function imageData(file){
 if(!file.size||file.size>20*1024*1024)throw Error('图片为空或超过 20 MiB：'+file.name);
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
