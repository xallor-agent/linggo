"""Run pnpm build first. Requires Python Playwright and local Chromium; no platform account needed."""
import os
import subprocess
import tempfile
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / 'apps/extension'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('LINGGO_BROWSER_PATH'))
    page = browser.new_page()
    def serve(route):
        name = route.request.url.split('/')[-1]
        if name in ('files.js', 'svg.js'):
            route.fulfill(content_type='text/javascript', body=(root/('dist' if name == 'svg.js' else 'import')/name).read_bytes())
        else:
            csp = json.loads((root/'manifest.json').read_text(encoding='utf-8'))['content_security_policy']['extension_pages']
            route.fulfill(content_type='text/html', headers={'Content-Security-Policy': csp}, body='<title>Local SVG import</title>')
    page.route('https://fixture.test/**', serve)
    page.goto('https://fixture.test/')
    result = page.evaluate("""async () => {
      const {imageData} = await import('/files.js');
      const png = (attrs, body='<rect width="100%" height="100%" fill="red"/>') =>
        imageData(new File(['<svg xmlns="http://www.w3.org/2000/svg" '+attrs+'>'+body+'</svg>'],'figure.svg'));
      const decode = async data => {const img = new Image();img.src=data;await img.decode();return [img.naturalWidth,img.naturalHeight]};
      const dims = [];
      for (const attrs of ['width="600"', 'height="150"', 'width="100%" height="100%"', 'width="1in" height="12pt"'])
        dims.push(await decode(await png('viewBox="0 0 800 400" '+attrs)));
      const styled = await decode(await png('style="width:96px;height:48px"'));
      const fallback = await decode(await png('width="600"'));
      const nested = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="red"/></svg>';
      const marker = new Image();
      marker.src = await png('width="32" height="32"', '<image width="32" height="32" href="data:image/svg+xml;base64,'+btoa(nested)+'"/>');
      await marker.decode();
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(marker,0,0);
      const pixel = [...ctx.getImageData(16,16,1,1).data];
      const raster = ctx.canvas.toDataURL('image/png').split(',')[1];
      const escaped = Array.from(atob(raster), c => '%'+c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
      marker.src = await png('width="300" height="150"', '<image width="300" height="150" href="data:image/png,'+escaped+'"/>');
      await marker.decode();
      ctx.clearRect(0,0,300,150);
      ctx.drawImage(marker,0,0);
      const rasterPixel = [...ctx.getImageData(16,16,1,1).data];
      let foreign, size, intrinsic;
      try {await png('', '<foreignObject/>')} catch(e) {foreign=e.message}
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function(img,...args) {intrinsic=[img.naturalWidth,img.naturalHeight];return draw.call(this,img,...args)};
      const large = await decode(await png('width="10000" height="5000"'));
      const measured = intrinsic;
      HTMLCanvasElement.prototype.toBlob = callback => callback(new Blob([new Uint8Array(20*1024*1024+1)]));
      try {await png('width="4" height="4"')} catch(e) {size=e.message}
      return {dims,styled,fallback,pixel,rasterPixel,foreign,size,large,intrinsicBeforeSmall:measured};
    }""")
    assert result['dims'] == [[600,300],[300,150],[800,400],[96,16]], result
    assert result['styled'] == [96,48] and result['fallback'] == [600,150], result
    assert result['pixel'] == result['rasterPixel'] == [255,0,0,255], result
    assert result['large'] == result['intrinsicBeforeSmall'] == [4096,2048], result
    assert 'PNG' in result['foreign'] and '20 MiB' in result['size'], result
    print('PASS: PNG dimensions, decode bounds, foreignObject preflight and PNG output limit')
    page.reload()
    # Compare the actual extension entry and the CLI's frozen preview of the same file.
    svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" viewBox="0 0 16 8"><rect x="4" y="2" width="8" height="4" fill="red"/></svg>'
    with tempfile.TemporaryDirectory() as tmp:
        article = Path(tmp) / 'article.md'
        article.write_text('# Diagram\n\n![figure](figure.svg)', encoding='utf-8')
        (article.parent / 'figure.svg').write_text(svg, encoding='utf-8')
        run = subprocess.run(['node', '--input-type=module', '-e', '''
          import {collectContent,preparePreview} from './dist/local/content.js';
          import {readFile} from 'node:fs/promises';
          import path from 'node:path';
          const [file,out]=process.argv.slice(1);
          const preview=await preparePreview({...await collectContent(file),platform:'zhihu'},out);
          const asset=preview.assets[0];
          if(asset.mime!=='image/png' || !preview.contentHtml.includes('data:image/png;base64,')) throw Error('PNG not frozen');
          console.log((await readFile(path.join(out,'assets',asset.hash))).toString('base64'));
        ''', str(article),tmp], cwd=root.parents[1]/'packages/application', capture_output=True,
            text=True, check=True, env={**os.environ,'LINGGO_CHROME_PATH':os.getenv('LINGGO_BROWSER_PATH') or pw.chromium.executable_path})
        equal = page.evaluate('''async ([svg,cli]) => {
          const {imageData}=await import('/files.js');
          const ext=await imageData(new File([svg],'figure.svg'));
          async function pixels(uri) {
            const img=new Image();img.src=uri;await img.decode();
            if(img.naturalWidth!==64 || img.naturalHeight!==32) throw Error('unexpected size');
            const canvas=document.createElement('canvas');canvas.width=64;canvas.height=32;
            const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
            return ctx.getImageData(0,0,64,32).data;
          }
          const a=await pixels(ext), b=await pixels('data:image/png;base64,'+cli);
          const center=(16*64+32)*4;
          return a[center]===255 && a[center+3]===255 && a[3]===0 && a.every((x,i)=>x===b[i]);
        }''',[svg,run.stdout.strip()])
        assert equal, 'extension and CLI PNG pixels differ'
    print('PASS: CLI frozen Zhihu preview and extension PNG have identical dimensions and pixels')
    browser.close()
