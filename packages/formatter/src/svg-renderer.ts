import {readFile} from 'node:fs/promises';
import type {Browser, Page} from 'puppeteer-core';
import {findChromeExecutable} from './mermaid-to-img.js';

/** One offline page per article, created only for the first local SVG. */
export async function withLocalSvgRenderer<T>(work:(render:(bytes:Buffer,name:string)=>Promise<Buffer>)=>Promise<T>):Promise<T> {
  let browser:Browser|undefined, page:Page|undefined;
  let moduleUrl:string;
  try {
    return await work(async (bytes,name) => {
      if (!page) {
        const executablePath=await findChromeExecutable();
        if (!executablePath) throw Error('本地 SVG 转换需要 Chrome，请设置 LINGGO_CHROME_PATH');
        const {default:puppeteer}=await import('puppeteer-core');
        browser=await puppeteer.launch({executablePath,headless:true});
        page=await browser.newPage();
        await page.setOfflineMode(true);
        const js=await readFile(new URL('../browser/svg.js',import.meta.url));
        moduleUrl='data:text/javascript;base64,'+js.toString('base64');
      }
      const uri=await page.evaluate(async (url,text,filename) => {
        const {svgToPngData}=await import(url);
        return svgToPngData(new File([text],filename,{type:'image/svg+xml'}));
      },moduleUrl!,bytes.toString('utf8'),name);
      return Buffer.from(uri.slice('data:image/png;base64,'.length),'base64');
    });
  } finally { await browser?.close(); }
}
