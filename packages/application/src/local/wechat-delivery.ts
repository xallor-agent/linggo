import {parseHTML} from 'linkedom';
type Event = (name:string, evidence:Record<string,unknown>)=>Promise<void>;
export class WechatApi {
    constructor(private token:string, private request:typeof fetch=fetch) {}
    async call(endpoint:string, body:Record<string,unknown>|FormData, stage?:Event) {
        if(stage) await stage('request.started',{path:endpoint.split('?')[0]});
        let response:Response, data:any;
        try {
            response=await this.request('https://api.weixin.qq.com/cgi-bin/'+endpoint+(endpoint.includes('?')?'&':'?')+'access_token='+encodeURIComponent(this.token),{method:'POST',body:body instanceof FormData?body:JSON.stringify(body),headers:body instanceof FormData?{}:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});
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
function image(source:string){
    const m=source.match(/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/);
    if(!m)throw Error('公众号正文图片需为 PNG/JPEG，请在 Agent 中转换后重新预览');
    const bytes=Buffer.from(m[2],'base64');if(!bytes.length||bytes.length>=1024*1024)throw Error('公众号正文图片需小于 1 MiB，请压缩后重新预览');
    return new Blob([bytes],{type:m[1]});
}
export async function deliverWechat(api:WechatApi,preview:{title:string;contentHtml:string},mode:string,stage:Event){
    const {document}=parseHTML('<html><body>'+preview.contentHtml+'</body></html>');
    const images=[...document.querySelectorAll('img')];
    if(!images.length)throw Error('公众号图文需要封面，请在正文开头添加封面图片并重新预览');
    if([...preview.title].length>32)throw Error('公众号标题最多 32 个字，请修改后重新预览');
    // Frozen first image is the visible cover policy; validate all files before writing anything.
    const sources=[...new Set(images.map(el=>el.getAttribute('src')||''))];
    const blobs=new Map(sources.map(source=>[source,image(source)]));
    const upload=(blob:Blob)=>{const f=new FormData();f.append('media',blob,blob.type==='image/png'?'image.png':'image.jpg');return f;};
    const cover=await api.call('material/add_material?type=image',upload(blobs.get(sources[0])!),stage);
    if(!cover.media_id)throw Object.assign(Error('微信未返回封面素材 ID，请核实素材库'),{uncertain:true});
    await stage('cover.saved',{externalId:cover.media_id});
    for(const source of sources){const result=await api.call('media/uploadimg',upload(blobs.get(source)!),stage);if(typeof result.url!=='string'||!/^https?:\/\//.test(result.url))throw Object.assign(Error('微信未返回正文图片地址'),{uncertain:true});for(const el of images)if(el.getAttribute('src')===source)el.setAttribute('src',result.url);}
    const content=document.body.innerHTML;
    if(content.length>=20000||Buffer.byteLength(content)>=1024*1024)throw Error('公众号正文超过接口长度限制，请精简后重新预览');
    const draft=await api.call('draft/add',{articles:[{article_type:'news',title:preview.title,content,thumb_media_id:cover.media_id,need_open_comment:0,only_fans_can_comment:0}]},stage);
    if(!draft.media_id)throw Object.assign(Error('微信未返回草稿 ID，请核实草稿箱'),{uncertain:true});
    await stage('draft.saved',{externalId:draft.media_id});
    if(mode==='draft')return {outcome:'drafted',result:{externalId:draft.media_id,draftUrl:'https://mp.weixin.qq.com/'}};
    const published=await api.call('freepublish/submit',{media_id:draft.media_id},stage);
    if(!published.publish_id)throw Object.assign(Error('微信未返回发布任务 ID，请核实平台结果'),{uncertain:true});
    return {outcome:'submitted',result:{externalId:String(published.publish_id),publishId:String(published.publish_id),draftId:draft.media_id}};
}
