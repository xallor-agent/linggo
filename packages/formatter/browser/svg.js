const units = {px:1, in:96, cm:96/2.54, mm:96/25.4, q:96/101.6, pt:96/72, pc:16};
function pixels(value) {
  const match = /^([+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|in|cm|mm|q|pt|pc)?$/i.exec((value || '').trim());
  const n = match && Number(match[1]) * units[(match[2] || 'px').toLowerCase()];
  return n > 0 && Number.isFinite(n) ? n : undefined;
}
function viewport(svg) {
  const box = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const hasBox = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0;
  const side = name => pixels(svg.style?.getPropertyValue(name) || svg.getAttribute(name));
  let w = side('width'), h = side('height');
  if (hasBox) {
    w ??= h === undefined ? box[2] : (h / box[3]) * box[2];
    h ??= (w / box[2]) * box[3];
  }
  w ??= 300; h ??= 150;
  if (![w,h].every(n => n > 0 && Number.isFinite(n))) throw Error('无效的 SVG 尺寸');
  return {w,h,hasBox};
}
function bounded(w,h) {
  const scale = Math.min(1,4096/w,4096/h,4000/Math.sqrt(w)/Math.sqrt(h));
  return {width:Math.max(1,Math.floor(w*scale+1e-8)),height:Math.max(1,Math.floor(h*scale+1e-8))};
}
export function svgSize(svg) {
  const {w,h} = viewport(svg);
  return bounded(w,h);
}
function dataUrl(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
export async function svgToPngData(file) {
  const doc = new DOMParser().parseFromString(await file.text(),'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg' || doc.querySelector('parsererror')) throw Error('SVG 解析失败：'+file.name);
  if (doc.getElementsByTagNameNS('*','foreignObject').length) throw Error('SVG 含 HTML 标签，请先导出为 PNG：'+file.name);
  for (const node of doc.querySelectorAll('script,iframe,object,embed,link')) node.remove();
  for (const node of doc.querySelectorAll('*')) for (const attr of [...node.attributes]) {
    const src = attr.value.trim();
    const embeddedImage = ['image','feImage'].includes(node.localName) && /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml)(?:;|,)/i.test(src);
    if (attr.localName.startsWith('on') || (attr.localName === 'href' && !src.startsWith('#') && !embeddedImage)) node.removeAttributeNode(attr);
  }
  const {w,h,hasBox} = viewport(root), {width,height} = bounded(w,h);
  if (!hasBox) root.setAttribute('viewBox','0 0 '+w+' '+h);
  root.setAttribute('width',String(width)); root.setAttribute('height',String(height));
  root.style.setProperty('width',width+'px','important'); root.style.setProperty('height',height+'px','important');
  const image = new Image();
  image.src = await dataUrl(new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml'}));
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw Error('浏览器不支持 SVG 转换');
  context.drawImage(image,0,0,width,height);
  const png = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
  if (!png || !png.size) throw Error('SVG 转换失败：'+file.name);
  if (png.size > 20*1024*1024) throw Error('转换后的 PNG 超过 20 MiB：'+file.name);
  return dataUrl(png);
}
