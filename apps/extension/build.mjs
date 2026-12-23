import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const formatter = new URL('../../packages/formatter/', import.meta.url);
const {resolve} = createRequire(new URL('package.json',formatter));
await mkdir('dist',{recursive:true});
for (const name of ['svg.js','diagram.js']) {
  await copyFile(new URL('browser/'+name,formatter),'dist/'+name);
}
await copyFile(resolve('mermaid/dist/mermaid.min.js'),'dist/mermaid.min.js');
await copyFile(resolve('mermaid/LICENSE'),'dist/mermaid.LICENSE');
