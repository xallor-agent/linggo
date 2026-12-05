/** Frozen raster image bytes are local data, never a network request. */
export function dataImageToBlob(source) {
 const match=String(source).match(/^data:(image\/(?:png|jpeg|jpg|gif|webp));base64,([A-Za-z0-9+/]*={0,2})$/i);
 if(!match||!match[2]||match[2].length%4!==0)throw new Error('图片 data URI 格式无效');
 if(match[2].length>Math.ceil(20*1024*1024/3)*4)throw new Error('图片超过 20 MiB');
 let binary;try{binary=atob(match[2]);}catch{throw new Error('图片 base64 无效');}
 if(binary.length>20*1024*1024)throw new Error('图片超过 20 MiB');
 const bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0));
 return new Blob([bytes],{type:match[1].toLowerCase().replace('image/jpg','image/jpeg')});
}

/** Cache successes and failures only within this one materialization operation. */
export function cachedImageUpload(upload) {
 const cache=new Map();
 return source=>{
  if(!cache.has(source))cache.set(source,Promise.resolve().then(()=>upload(source)));
  return cache.get(source);
 };
}
