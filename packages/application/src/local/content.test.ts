import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {collectContent,preparePreview,publicAddress} from './content.js';
import {contentImageSources,freezeMarkdownImages,safePreviewHtml} from '@linggo/formatter';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
async function temp(t:test.TestContext){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'linggo-content-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return dir;}
test('collects reference-style and HTML images, leaves fenced examples unchanged',()=>{
 const md='![picture][p]\n\n[p]: image.png\n\n<img src="other.png">\n\n```md\n![picture][p]\n```';
 assert.deepEqual(contentImageSources(md),['image.png','other.png']);
 const frozen=freezeMarkdownImages(md,{'image.png':'data:image/png;base64,AA==','other.png':'data:image/png;base64,AQ=='});
 assert.match(frozen,/!\[picture\]\(data:image\/png;base64,AA==\)/);assert.match(frozen,/src="data:image\/png;base64,AQ=="/);assert.match(frozen,/```md\n!\[picture\]\[p\]\n```/);
});
test('snapshot remains immutable when source image and article change',async t=>{
 const dir=await temp(t);await fs.writeFile(path.join(dir,'image.png'),png);await fs.writeFile(path.join(dir,'article.md'),'# Hello\n\n![picture](image.png)');
 const input=await collectContent(path.join(dir,'article.md'));const first=await preparePreview({...input,platform:'csdn'},path.join(dir,'store'));
 await fs.writeFile(path.join(dir,'article.md'),'changed');await fs.writeFile(path.join(dir,'image.png'),'bad');
 const second=await preparePreview({...input,platform:'csdn'},path.join(dir,'store'));
 assert.equal(first.artifactHash,second.artifactHash);assert.match(first.contentMarkdown,/data:image\/png;base64/);assert.match(first.previewHtml,/data:image\/png;base64/);assert.equal(first.assets.length,1);assert.equal((await fs.readFile(path.join(dir,'store','assets',first.assets[0]!.hash))).toString('base64'),png.toString('base64'));
});
test('rejects escaping relative asset and unknown supplied image type',async t=>{
 const dir=await temp(t);await fs.mkdir(path.join(dir,'inside'));await fs.writeFile(path.join(dir,'image.png'),png);await fs.writeFile(path.join(dir,'inside','article.md'),'![x](../image.png)');
 await assert.rejects(collectContent(path.join(dir,'inside','article.md')),{code:'ASSET_PATH_UNSAFE'});
 await assert.rejects(preparePreview({title:'x',bodyMarkdown:'![x](a.png)',assets:[{source:'a.png',mime:'image/png',base64:Buffer.from('<html>').toString('base64')}]},dir),{code:'ASSET_TYPE_UNSUPPORTED'});
});
test('rejects active payloads and never renders external URLs',async t=>{
 const dir=await temp(t);
 for(const bodyMarkdown of ['<script>alert(1)</script>','<img src="data:image/png;base64,'+png.toString('base64')+'" onerror="alert(1)">'])await assert.rejects(preparePreview({title:'x',bodyMarkdown},dir),{code:'CONTENT_UNSUPPORTED'});
 const html=safePreviewHtml('<p style="background:url(https://example.com)">text<a href="https://example.com">link</a><img src="https://example.com/a.png"><iframe src="x"></iframe></p>');
 assert.doesNotMatch(html,/https:|iframe|style=|href=/);
});
test('private DNS/literal endpoints rejected and public-address validator excludes mapped IPs',async t=>{
 assert.equal(publicAddress('127.0.0.1'),false);assert.equal(publicAddress('::ffff:127.0.0.1'),false);assert.equal(publicAddress('169.254.169.254'),false);assert.equal(publicAddress('8.8.8.8'),true);
 await assert.rejects(preparePreview({title:'x',bodyMarkdown:'![x](http://127.0.0.1/secret)'},await temp(t)),{code:'ASSET_URL_UNSAFE'});
});
test('missing bytes never fall back to daemon filesystem',async t=>{
 await assert.rejects(preparePreview({title:'x',bodyMarkdown:'![x](secret.png)'},await temp(t)),{code:'ASSET_MISSING'});
});
test('freezes images in GFM tables, nested lists and blockquotes',()=>{
 const uri='data:image/png;base64,AA==';
 for(const md of ['| pic |\n| --- |\n| ![x](image.png) |','> line\n> ![x](image.png)','- text\n  - ![x](image.png)']) {
  const out=freezeMarkdownImages(md,{'image.png':uri});assert.deepEqual(contentImageSources(out),[uri]);
 }
});
test('preserves inert typography styles and section content but not layout overlays',()=>{
 const out=safePreviewHtml('<section style="color:#123;font-size:16px;position:fixed;z-index:999"><p style="line-height:1.8">Text</p></section>');
 assert.match(out,/Text/);assert.match(out,/color:#123/);assert.match(out,/line-height:1.8/);assert.doesNotMatch(out,/position|z-index/);
});
test('Mermaid is rendered into a frozen preview image',async t=>{
 const p=await preparePreview({title:'Diagram',bodyMarkdown:'```mermaid\ngraph TD\n A-->B\n```',platform:'csdn'},await temp(t));
 assert.match(p.contentMarkdown,/data:image\/png;base64,/);assert.match(p.previewHtml,/<img/);assert.doesNotMatch(p.previewHtml,/<svg|<script/);
});
test('inline code example preceding an actual image is not rewritten',()=>{
 const md='`![x](a.png)` and ![x](a.png)';const frozen=freezeMarkdownImages(md,{'a.png':'data:image/png;base64,AA=='});
 assert.match(frozen,/^`!\[x\]\(a.png\)`/);assert.deepEqual(contentImageSources(frozen),['data:image/png;base64,AA==']);
});
