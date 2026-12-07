import {parseHTML} from 'linkedom';
import {wechatOptions,type WechatOptions} from './wechat-options.js';
type Event = (name:string, evidence:Record<string,unknown>)=>Promise<void>;
export class WechatApi {
    constructor(private token:string, private request:typeof fetch=fetch) {}
    async call(endpoint:string, body:Record<string,unknown>|FormData, stage?:Event, method:'POST'|'GET'='POST') {
        if(stage) await stage('request.started',{path:endpoint.split('?')[0]});
        let response:Response, data:any;
        try {
            response=await this.request('https://api.weixin.qq.com/cgi-bin/'+endpoint+(endpoint.includes('?')?'&':'?')+'access_token='+encodeURIComponent(this.token),{method,body:method==='GET'?undefined:body instanceof FormData?body:JSON.stringify(body),headers:body instanceof FormData?{}:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});
            data=await response.json();
        } catch { throw Object.assign(Error('微信接口响应中断，请核实平台结果'),{uncertain:!!stage}); }
        if(!response.ok||!data||typeof data!=='object')throw Object.assign(Error('微信接口响应异常，请核实平台结果'),{uncertain:!!stage});
        if(data.errcode){
            const code=Number(data.errcode);const message=code===48001?'公众号未获得此接口权限，请检查微信后台接口权限':code===40164?'本机公网出口 IP 未加入微信白名单':code===40001||code===42001?'微信凭证已失效，请重新验证配置':code===40009?'图片超过微信接口大小限制':code===53503?'草稿未通过微信发布检查':code===53504||code===53505?'此草稿需在微信公众平台手动保存或发表':`微信接口拒绝操作（${Number.isFinite(code)?code:'未知'}）`;
            if(stage)await stage('request.rejected',{code});throw Error(message);
        }
        if(stage)await stage('request.completed',{externalId:String(data.media_id||data.publish_id||''),status:response.status});
        return data;
    }
}

function image(source:string,body=true){
 const m=source.match(/^data:(image\/(?:png|jpeg|gif));base64,([A-Za-z0-9+/=]+)$/);
 if(!m||(body&&m[1]==='image/gif'))throw Error(body?'公众号正文图片需为 PNG/JPEG':'封面及图片消息支持 PNG/JPEG/GIF');
 const bytes=Buffer.from(m[2],'base64');if(!bytes.length||bytes.length>=(body?1024*1024:10*1024*1024))throw Error(body?'公众号正文图片需小于 1 MiB':'公众号素材需小于 10 MiB');
 return new Blob([bytes],{type:m[1]});
}
export interface WechatPreview {title:string;contentHtml:string;wechat?:WechatOptions}
function parseArticle(preview:WechatPreview){
 const options=wechatOptions(preview.wechat),{document}=parseHTML('<html><body>'+preview.contentHtml+'</body></html>');
 const images=[...document.querySelectorAll('img')],sources=images.map(el=>el.getAttribute('src')||'');
 const cover=options.cover||sources[0],picture=options.articleType==='newspic';
 if(!preview.title||[...preview.title].length>32)throw Error('公众号标题需要 1–32 个字');
 if(picture){if(sources.length<1||sources.length>20)throw Error('图片消息需要 1–20 张图片');if(options.cover&&options.cover!==sources[0])throw Error('图片消息以第一张图片为封面，请调整图片顺序');}
 else if(!cover)throw Error('公众号图文需要封面，请指定 cover 或在正文开头添加图片');
 for(const source of sources)image(source,!picture);if(cover)image(cover,false);
 return {options,document,images,sources,cover,picture};
}
const form=(blob:Blob)=>{const f=new FormData();f.append('media',blob,'image.'+blob.type.split('/')[1]);return f;};
export async function prepareWechatArticle(api:WechatApi,preview:WechatPreview,stage:Event){
 const {options,document,images,sources,cover,picture}=parseArticle(preview);
 const article:Record<string,any>={article_type:picture?'newspic':'news',title:preview.title,need_open_comment:options.comments?1:0,only_fans_can_comment:options.fansOnly?1:0};
 for(const [key,value] of Object.entries({author:options.author,digest:options.digest,content_source_url:options.sourceUrl}))if(value!==undefined)article[key]=value;
 if(picture){
  const cache=new Map<string,string>();for(const source of sources)if(!cache.has(source)){const result=await api.call('material/add_material?type=image',form(image(source,false)),stage);if(!result.media_id)throw Object.assign(Error('微信未返回永久素材 ID'),{uncertain:true});cache.set(source,result.media_id);}
  article.image_info={image_list:sources.map(source=>({image_media_id:cache.get(source)}))};
  for(const el of images)el.remove();
  for(const el of document.body.querySelectorAll('br'))el.replaceWith(document.createTextNode('\n'));
  for(const el of document.body.querySelectorAll('p,div,h1,h2,h3,h4,h5,h6,li,tr,td,th'))el.appendChild(document.createTextNode('\n'));
  article.content=(document.body.textContent||'').replace(/\u00a0/g,' ').replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').split('\n').map((x:string)=>x.trim()).join('\n').trim();
 }else{
  let coverId='';
  for(const source of new Set(sources)){
   const uploaded=await api.call('media/uploadimg',form(image(source)),stage);
   if(typeof uploaded.url!=='string'||!/^https?:\/\//.test(uploaded.url))throw Object.assign(Error('微信未返回正文图片地址'),{uncertain:true});
   for(const el of images)if(el.getAttribute('src')===source)el.setAttribute('src',uploaded.url);
   if(!options.cover&&!coverId){const result=await api.call('material/add_material?type=image',form(image(source,false)),stage);if(!result.media_id)throw Object.assign(Error('微信未返回封面素材 ID'),{uncertain:true});coverId=result.media_id;}
  }
  if(options.cover){const result=await api.call('material/add_material?type=image',form(image(cover,false)),stage);if(!result.media_id)throw Object.assign(Error('微信未返回封面素材 ID'),{uncertain:true});coverId=result.media_id;}
  article.thumb_media_id=coverId;await stage('cover.saved',{externalId:coverId});
  article.content=document.body.innerHTML;
 }
 if(article.content.length>=20000||Buffer.byteLength(article.content)>=1024*1024)throw Error('公众号正文超过接口长度限制');
 return article;
}
export async function createWechatDraft(api:WechatApi,previews:WechatPreview[],stage:Event){
 if(!previews.length||previews.length>8)throw Error('一次图文草稿需要 1–8 篇文章');
 for(const p of previews)parseArticle(p); // Validate every article before the first write.
 if(previews.length>1&&previews.some(p=>p.wechat?.articleType==='newspic'))throw Error('图片消息请单独创建');
 const articles=[];for(const p of previews)articles.push(await prepareWechatArticle(api,p,stage));
 const draft=await api.call('draft/add',{articles},stage);
 if(!draft.media_id)throw Object.assign(Error('微信未返回草稿 ID，请核实草稿箱'),{uncertain:true});
 await stage('draft.saved',{externalId:draft.media_id});return String(draft.media_id);
}
export async function submitWechatDraft(api:WechatApi,mediaId:string,stage:Event){
 const published=await api.call('freepublish/submit',{media_id:mediaId},stage);
 if(!published.publish_id)throw Object.assign(Error('微信未返回发布任务 ID，请核实平台结果'),{uncertain:true});
 return {outcome:'submitted',result:{externalId:String(published.publish_id),publishId:String(published.publish_id),draftId:mediaId}};
}
export async function deliverWechat(api:WechatApi,preview:WechatPreview,mode:string,stage:Event){
 const mediaId=await createWechatDraft(api,[preview],stage);
 if(mode==='draft')return {outcome:'drafted',result:{externalId:mediaId,draftUrl:'https://mp.weixin.qq.com/'}};
 return submitWechatDraft(api,mediaId,stage);
}
