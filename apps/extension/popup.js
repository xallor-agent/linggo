import { setupInstall } from './install-ui.js';
import {$,send,rpc,notice,run,node,statuses} from './ui.js';
async function load(){const status=await send('status');$('connection').textContent=status.connected?'本地已连接':'尚未连接';$('onboarding').hidden=status.connected;$('content').hidden=!status.connected;if(!status.connected)return;
 const p=await rpc('preview.list');$('previews').replaceChildren();for(const item of (p.previews||p).slice(0,6)){const b=node('button',item.title+' · '+item.platform);b.onclick=run(()=>send('open-preview',{previewId:item.previewId||item.id}));$('previews').append(b);}if(!$('previews').children.length)$('previews').textContent='通过 Agent 提交 Markdown 后，文章会出现在这里。';
 const {jobs}=await rpc('jobs.list');$('jobs').replaceChildren(...jobs.slice(0,5).map(j=>node('div',`${j.title} · ${statuses[j.status]||j.status}`,'task')));
}
$('pair').onclick=run(async()=>{await send('connect',{code:$('code').value.trim()});notice('正在配对…');});
void run(load)();setInterval(()=>void run(load)(),2500);

setupInstall();
