const previewReads=new Set(['preview.get']);
const panelMethods=new Set(['system.status','preview.get','preview.list','platforms.list','jobs.list','job.get','job.cancel','config.get','config.set','intent.confirm','wechat.config.get','wechat.config.save']);
const panelActions=new Set(['platform-catalog','platform-selection','import.inspect','import.begin','import.upload','import.write','import.end','status','connect','refresh','platform-meta','accounts','sync-accounts','platform-state','open-preview','pat-status','pat-save']);
export function assertUiOperation(message,sender,extensionId,base){
 if(sender.id!==extensionId||typeof sender.url!=='string'||!sender.url.startsWith(base))throw Error('禁止来自网页的操作');
 const page=new URL(sender.url).pathname.slice(1);
 if(page==='preview.html'&&((message.type==='rpc'&&previewReads.has(message.method))||message.type==='open-preview'))return;
 if(page==='popup.html'&&((message.type==='rpc'&&panelMethods.has(message.method))||panelActions.has(message.type)))return;
 throw Error('此界面不允许该操作');
}
