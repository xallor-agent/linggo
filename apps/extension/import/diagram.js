import { svgToPngData } from '../dist/svg.js';

// The renderer gets only one definition, without extension permissions or a network connection.
export async function renderDiagram(text) {
  const frame = document.createElement('iframe');
  frame.src = 'import/diagram.html';
  frame.inert = true;
  frame.style.cssText = 'position:fixed;left:0;top:0;width:960px;height:600px;opacity:0;pointer-events:none';
  const {port1,port2} = new MessageChannel();
  let timer;
  try {
    const svg = await new Promise((resolve,reject)=>{
      timer = setTimeout(reject,30000);
      port1.onmessage = ({data}) => data ? resolve(data) : reject();
      frame.onerror = reject;
      frame.onload = () => frame.contentWindow.postMessage(text,'*',[port2]);
      document.body.append(frame);
    });
    return await svgToPngData(new File([svg],'diagram.svg',{type:'image/svg+xml'}));
  } catch {
    throw Error('Mermaid 渲染失败，请检查图表语法和大小。');
  } finally {
    clearTimeout(timer);
    port1.close();
    frame.remove();
  }
}
