export interface WechatOptions { articleType?:'news'|'newspic'; cover?:string; author?:string; digest?:string; sourceUrl?:string; comments?:boolean; fansOnly?:boolean }
export function wechatOptions(raw:unknown):WechatOptions {
 if(raw===undefined)return {};if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('wechat 必须是文章参数对象');
 const input=raw as Record<string,unknown>,out:WechatOptions={};
 for(const key of Object.keys(input))if(!['articleType','cover','author','digest','sourceUrl','comments','fansOnly'].includes(key))throw Error('不支持的公众号文章参数：'+key);
 for(const key of ['cover','author','digest','sourceUrl'] as const)if(input[key]!==undefined){if(typeof input[key]!=='string')throw Error(key+' 必须是字符串');out[key]=input[key] as string;}
 if(input.articleType!==undefined){if(!['news','newspic'].includes(String(input.articleType)))throw Error('articleType 必须为 news 或 newspic');out.articleType=input.articleType as 'news'|'newspic';}
 for(const key of ['comments','fansOnly'] as const)if(input[key]!==undefined){if(typeof input[key]!=='boolean')throw Error(key+' 必须是布尔值');out[key]=input[key] as boolean;}
 if([...out.author||''].length>16||[...out.digest||''].length>120)throw Error('公众号作者最多 16 字，摘要最多 120 字');
 if(out.sourceUrl){let url;try{url=new URL(out.sourceUrl);}catch{throw Error('原文链接格式无效');}if(!['https:','http:'].includes(url.protocol)||Buffer.byteLength(out.sourceUrl)>1024)throw Error('原文链接须为 HTTP(S) 且不超过 1 KiB');}
 if(out.fansOnly&&!out.comments)throw Error('仅粉丝评论需要同时开启评论');
 return out;
}
