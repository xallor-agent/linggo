"""Run with Python Playwright and its Chromium installed; no platform account needed."""
import os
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
            route.fulfill(content_type='text/javascript', body=(root/'import'/name).read_bytes())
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
      let foreign, size, intrinsic;
      try {await png('', '<foreignObject/>')} catch(e) {foreign=e.message}
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function(img,...args) {intrinsic=[img.naturalWidth,img.naturalHeight];return draw.call(this,img,...args)};
      const large = await decode(await png('width="10000" height="5000"'));
      const measured = intrinsic;
      HTMLCanvasElement.prototype.toBlob = callback => callback(new Blob([new Uint8Array(20*1024*1024+1)]));
      try {await png('width="4" height="4"')} catch(e) {size=e.message}
      return {dims,foreign,size,large,intrinsicBeforeSmall:measured};
    }""")
    assert result['dims'] == [[600,300],[300,150],[800,400],[96,16]], result
    assert result['large'] == result['intrinsicBeforeSmall'] == [4096,2048], result
    assert 'PNG' in result['foreign'] and '20 MiB' in result['size'], result
    print('PASS: PNG dimensions, decode bounds, foreignObject preflight and PNG output limit')
    browser.close()
