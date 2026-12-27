import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { openDb, type AppDb } from '@linggo/db';
import { preparePreview, SUPPORTED_PLATFORMS } from './content.js';
import { WechatCredentials } from './wechat-credentials.js';
import { WechatApi, deliverWechat } from './wechat-delivery.js';
import {readWechat,normalizeAction,prepareAction,actionSummary,executeAction} from './wechat-management.js';
export { collectContent } from './content.js';
export type LocalContext = {
    role: 'cli' | 'extension';
    clientId: string;
    instanceId?: string;
    sessionId: string;
};
type RecordData = Record<string, any>;
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
const hash = (v: unknown) => crypto.createHash('sha256').update(stable(v)).digest('hex');
function stable(v: any): string { if (Array.isArray(v))
    return '[' + v.map(stable).join(',') + ']'; if (v && typeof v === 'object')
    return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'; return JSON.stringify(v); }
function fail(code: string, message: string): never { throw Object.assign(new Error(message), { code }); }
function required(v: unknown, label: string): string { if (typeof v !== 'string' || !v.trim() || v.length > 512)
    fail('INVALID_INPUT', `${label} is required`); return v; }
const terminal = ['drafted', 'published', 'submitted', 'failed', 'cancelled', 'simulated', 'completed'];
export class LocalService {
    private db: AppDb;
    private dir: string;
    private inflight = new Map<string, Promise<any>>();
    private wechat: WechatCredentials;
    private request: typeof fetch;
    private officialRuns = new Set<string>();
    private officialQueries = new Map<string, number>();
    readonly destinationId: string;
    constructor({ dataDir, request = fetch }: {
        dataDir: string;
        request?: typeof fetch;
    }) {
        this.dir = dataDir;
        fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
        this.request=request;
        this.wechat = new WechatCredentials(dataDir,request);
        this.db = openDb(path.join(dataDir, 'local.db'));
        this.db.run('CREATE TABLE IF NOT EXISTS local_objects (kind TEXT NOT NULL,id TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(kind,id))');
        this.db.run('CREATE TABLE IF NOT EXISTS local_requests (client TEXT NOT NULL,id TEXT NOT NULL,input_hash TEXT NOT NULL,response TEXT NOT NULL,PRIMARY KEY(client,id))');
        let identity = this.get('meta', 'identity');
        if (!identity) {
            identity = { destinationId: id('desktop') };
            this.put('meta', 'identity', identity);
        }
        this.destinationId = identity.destinationId;
        if (!this.get('meta', 'config'))
            this.put('meta', 'config', { revision: 1, previewAutoShow: true });
        for (const job of this.list('job'))
            if (job.status === 'executing') {
                job.status = 'outcome_unknown';
                job.error = '后台重新启动，需核实最后一次平台操作';
                this.saveJob(job);
            }
    }
    private get(kind: string, key: string): RecordData | undefined { const r = this.db.get<{
        value: string;
    }>('SELECT value FROM local_objects WHERE kind=? AND id=?', [kind, key]); return r ? JSON.parse(r.value) : undefined; }
    private put(kind: string, key: string, value: unknown) { this.db.run('INSERT INTO local_objects(kind,id,value) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value', [kind, key, JSON.stringify(value)]); }
    private list(kind: string): RecordData[] { return this.db.all<{
        value: string;
    }>('SELECT value FROM local_objects WHERE kind=? ORDER BY rowid DESC', [kind]).map(r => JSON.parse(r.value)); }
    private saveJob(j: RecordData) { j.updatedAt = new Date().toISOString(); this.put('job', j.id, j); return j; }
    private extension(c: LocalContext) { if (c.role !== 'extension' || !c.instanceId)
        fail('FORBIDDEN', 'Extension identity required'); }
    private job(p: RecordData, c: LocalContext) { const j = this.get('job', required(p.jobId, 'jobId')); if (!j)
        fail('NOT_FOUND', 'Job not found'); if (c.role === 'extension' && j.instanceId !== c.instanceId)
        fail('FORBIDDEN', 'Job bound to another extension'); return j; }
    private async mutate(p: RecordData, c: LocalContext, method: string, run: (prepared?: any) => any, prepare?: () => Promise<any>): Promise<any> {
        const key = required(p.requestId, 'requestId');
        const client = c.clientId;
        const digest = hash({ method, params: p });
        const cached = this.db.get<{
            input_hash: string;
            response: string;
        }>('SELECT input_hash,response FROM local_requests WHERE client=? AND id=?', [client, key]);
        if (cached) {
            if (cached.input_hash !== digest)
                fail('REQUEST_CONFLICT', 'Request ID conflict');
            return JSON.parse(cached.response);
        }
        const running = this.inflight.get(client + ':' + key);
        if (running) {
            await running;
            return this.mutate(p, c, method, run, prepare);
        }
        const task = (async () => { const prepared = prepare ? await prepare() : undefined; return this.db.transaction(() => { const result = run(prepared); this.db.run('INSERT INTO local_requests(client,id,input_hash,response) VALUES(?,?,?,?)', [client, key, digest, JSON.stringify(result)]); return result; }); })();
        this.inflight.set(client + ':' + key, task);
        try {
            return await task;
        }
        finally {
            this.inflight.delete(client + ':' + key);
        }
    }
    disconnected(instanceId: string, sessionId: string) { for (const j of this.list('job'))
        if (j.platform !== 'wechat_oa' && j.instanceId === instanceId && j.status === 'executing' && j.executionSession === sessionId) {
            j.status = 'outcome_unknown';
            j.error = '扩展连接中断，需核实平台结果';
            this.saveJob(j);
        } }
    async dispatch(method: string, p: RecordData = {}, c: LocalContext): Promise<any> {
        if (!c || !['cli', 'extension'].includes(c.role))
            fail('FORBIDDEN', 'Authenticated client required');
        if (c.role !== 'cli' && ['publish.create', 'job.retry','wechat.read','wechat.action.create'].includes(method)) fail('FORBIDDEN', 'CLI workflow required');
        switch (method) {
            case 'wechat.read': {
                const account=this.officialAccount(p.accountRef);
                const token=await this.wechat.access(account.instanceId,account.identity);
                return readWechat(new WechatApi(token,this.request),p);
            }
            case 'wechat.action.create': return this.mutate(p,c,method,(prepared)=>{
                const {account,action,previews}=prepared;
                const mode=action.operation==='draft.create'?'draft':action.operation==='draft.publish'?'publish':'manage';
                const intent={platform:'wechat_oa',accountRef:account.accountRef,identity:account.identity,instanceId:account.instanceId,destinationId:this.destinationId,mode,action,previewRefs:previews.map((x:RecordData)=>({id:x.id,hash:x.artifactHash}))};
                const key=id('job');const manual=p.requireConfirmation===true;return this.saveJob({...intent,id:key,jobId:key,intentId:id('intent'),intentHash:hash(intent),...actionSummary(action),title:action.targetTitle||previews.map((x:RecordData)=>x.title).join(' / '),...(manual?{status:'awaiting_confirmation'}:{status:'ready',executionKey:id('execution')}),stages:[],createdAt:new Date().toISOString()});
            },async()=>{
                const account=this.officialAccount(p.accountRef),action=normalizeAction(p);
                if(!account.capabilities.includes('manage'))fail('EXTENSION_UPDATE_REQUIRED','请重新加载支持文章管理的新版扩展');
                const previews=(action.previewIds||[]).map((key:string)=>{const preview=this.get('preview',key);if(!preview||preview.platform!=='wechat_oa')fail('NOT_FOUND','公众号预览不存在');return preview;});
                const token=await this.wechat.access(account.instanceId,account.identity);
                Object.assign(action,await prepareAction(new WechatApi(token,this.request),action));
                return {account,action,previews};
            });
            case 'wechat.config.get': this.extension(c); return this.wechat.status(c.instanceId!);
            case 'wechat.config.save': this.extension(c); return this.wechat.save(c.instanceId!, p);
            case 'wechat.execute': {
                this.extension(c); const j=this.job(p,c);
                if(j.platform!=='wechat_oa'||j.executionKey!==p.executionKey)fail('FORBIDDEN','Invalid official execution');
                if(j.status!=='ready'||this.officialRuns.has(j.id))return j;
                const state=this.wechat.status(c.instanceId!);
                if(!state.configured||state.appId!==j.identity)fail('ACCOUNT_CHANGED','公众号配置已改变，请重新确认目标账号');
                const permit=await this.dispatch('job.start',{jobId:j.id,executionKey:j.executionKey,identity:state.appId},c);
                if(permit.allowed){this.officialRuns.add(j.id);void this.executeOfficial(j,c).finally(()=>this.officialRuns.delete(j.id));}
                return this.job(p,c);
            }
            case 'system.status': return { destinationId: this.destinationId, protocolVersion: '1.0', executing: this.list('job').filter(j => j.status === 'executing').length };
            case 'preview.create': {
                if (c.role !== 'cli')
                    fail('FORBIDDEN', 'CLI submission required');
                return this.mutate(p, c, method, (prepared) => { const key = id('preview'); const preview = { ...prepared, id: key, previewId: key, destinationId: this.destinationId, status: 'ready', createdAt: new Date().toISOString() }; this.put('preview', key, preview); return preview; }, () => preparePreview(p as any, this.dir));
            }
            case 'preview.list': return this.list('preview').filter(p=>SUPPORTED_PLATFORMS.includes(p.platform)).map(({ id, previewId, title, platform, status, artifactHash, createdAt }) => ({ id, previewId, title, platform, status, artifactHash, createdAt }));
            case 'preview.get':
            case 'preview.show': {
                const preview = this.get('preview', required(p.previewId, 'previewId'));
                if (!preview)
                    fail('NOT_FOUND', 'Preview not found');
                if(!SUPPORTED_PLATFORMS.includes(preview.platform))fail('UNSUPPORTED_PLATFORM','平台已停止支持');
                return preview;
            }
            case 'account.snapshot': {
                this.extension(c);
                if (!Array.isArray(p.platforms) || p.platforms.length > 50)
                    fail('INVALID_INPUT', 'Invalid platform snapshot');
                const platforms = p.platforms.filter((a:RecordData)=>SUPPORTED_PLATFORMS.includes(a.platform)).map((a: RecordData) => { const platform = required(a.platform, 'platform'); const identity = typeof a.identity === 'string' ? a.identity : ''; return { platform, name: String(a.name || platform), identity, displayName: String(a.displayName || ''), available: a.available === true && !!identity, capabilities: Array.isArray(a.capabilities) ? a.capabilities.filter((x: string) => ['draft', 'publish','manage'].includes(x)) : [], error: typeof a.error === 'string' ? a.error : undefined, loginUrl: typeof a.loginUrl === 'string' ? a.loginUrl : undefined, instanceId: c.instanceId, accountRef: 'account_' + hash([this.destinationId, c.instanceId, platform, identity]).slice(0, 24), observedAt: new Date().toISOString() }; });
                this.put('accounts', c.instanceId!, { platforms });
                return { platforms };
            }
            case 'platforms.list': return { platforms: this.list('accounts').flatMap(a => a.platforms).filter(a => SUPPORTED_PLATFORMS.includes(a.platform)&&(c.role === 'cli' || a.instanceId === c.instanceId)) };
            case 'publish.create': return this.mutate(p, c, method, () => {
                const preview = this.get('preview', required(p.previewId, 'previewId'));
                if (!preview)
                    fail('NOT_FOUND', 'Preview not found');
                if(!SUPPORTED_PLATFORMS.includes(preview.platform))fail('UNSUPPORTED_PLATFORM','平台已停止支持');
                const account = this.list('accounts').flatMap(x => x.platforms).find(a => a.accountRef === p.accountRef);
                if (!account || account.platform !== preview.platform)
                    fail('ACCOUNT_REQUIRED', 'Select a matching platform account');
                if(preview.platform==='wechat_oa'&&Object.keys(preview.wechat||{}).length&&!account.capabilities.includes('manage'))fail('EXTENSION_UPDATE_REQUIRED','文章参数需要新版预览，请重新加载扩展');
                if (c.role === 'extension' && account.instanceId !== c.instanceId)
                    fail('FORBIDDEN', 'Account bound to another extension');
                if (!['draft', 'publish'].includes(p.mode) || !account.capabilities.includes(p.mode))
                    fail('UNSUPPORTED_MODE', 'Select supported draft or publish mode');
                const intent = { previewId: preview.id, artifactHash: preview.artifactHash, accountRef: account.accountRef, identity: account.identity, instanceId: account.instanceId, platform: preview.platform, mode: p.mode, taxonomy: p.taxonomy || {}, destinationId: this.destinationId };
                const key = id('job');
                const manual = p.requireConfirmation === true;
                return this.saveJob({ ...intent, id: key, jobId: key, intentId: id('intent'), intentHash: hash(intent), title: preview.title, ...(manual ? { status: 'awaiting_confirmation' } : { status: 'ready', executionKey: id('execution') }), stages: [], createdAt: new Date().toISOString() });
            });
            case 'jobs.list': return { jobs: await Promise.all(this.list('job').filter(j => SUPPORTED_PLATFORMS.includes(j.platform)&&(c.role === 'cli' || j.instanceId === c.instanceId)).map(j=>j.platform==='wechat_oa'&&j.status==='submitted'?this.dispatch('job.get',{jobId:j.id},c):j)) };
            case 'job.get': {
                const j=this.job(p,c);
                if(j.platform==='wechat_oa'&&j.status==='submitted'&&j.result?.publishId&&Date.now()-(this.officialQueries.get(j.id)||0)>5000){
                    this.officialQueries.set(j.id,Date.now());
                    try{
                        const token=await this.wechat.access(j.instanceId,j.identity);
                        const result=await new WechatApi(token,this.request).call('freepublish/get',{publish_id:j.result.publishId});
                        if(result.publish_status===0&&result.article_id){j.status='published';j.result.articleId=result.article_id;j.result.articleUrl=result.article_detail?.item?.[0]?.article_url;delete j.error;this.saveJob(j);}
                        else if([2,3,4,5,6].includes(result.publish_status)){j.status='failed';j.error='微信发布未完成：'+({2:'原创校验失败',3:'发布失败',4:'平台审核未通过',5:'文章已删除',6:'文章已被封禁'} as any)[result.publish_status];this.saveJob(j);}
                    }catch{ /* Preserve submitted and known publish ID; queries never resubmit. */ }
                }
                return j;
            }
            case 'intent.confirm': {
                this.extension(c);
                return this.db.transaction(() => {
                    const j = this.job(p, c);
                    if(!SUPPORTED_PLATFORMS.includes(j.platform))fail('UNSUPPORTED_PLATFORM','平台已停止支持');
                    if (j.intentHash !== p.intentHash)
                        fail('VERSION_CONFLICT', 'Confirmation version mismatch');
                    if (['executing', 'outcome_unknown', ...terminal].includes(j.status) && j.executionKey)
                        return j;
                    if (j.status === 'ready' && (!j.confirmationExpiresAt || Date.now() < Date.parse(j.confirmationExpiresAt)))
                        return j;
                    if (j.status !== 'awaiting_confirmation' && j.status !== 'ready')
                        fail('STATE_CONFLICT', 'Job cannot be confirmed');
                    j.status = 'ready';
                    j.executionKey = id('execution');
                    j.confirmationExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
                    delete j.blockedReason;
                    return this.saveJob(j);
                });
            }
            case 'job.start': {
                this.extension(c);
                return this.db.transaction(() => {
                    const j = this.job(p, c);
                    if(!SUPPORTED_PLATFORMS.includes(j.platform))fail('UNSUPPORTED_PLATFORM','平台已停止支持');
                    if (j.executionKey !== p.executionKey)
                        fail('FORBIDDEN', 'Execution key mismatch');
                    if (['executing', 'outcome_unknown', ...terminal].includes(j.status)) {
                        if (j.status === 'cancelled')
                            fail('STATE_CONFLICT', 'Job cancelled');
                        return { allowed: false, job: j };
                    }
                    if (j.status !== 'ready')
                        fail('STATE_CONFLICT', 'Job is not ready');
                    if (j.confirmationExpiresAt && Date.now() >= Date.parse(j.confirmationExpiresAt)) {
                        j.status = 'awaiting_confirmation';
                        j.blockedReason = 'confirmation_expired';
                        this.saveJob(j);
                        return { allowed: false, job: j };
                    }
                    if (!p.identity || p.identity !== j.identity)
                        fail('ACCOUNT_CHANGED', 'Account identity mismatch');
                    const account = this.get('accounts', c.instanceId!)?.platforms.find((a: RecordData) => a.accountRef === j.accountRef);
                    if (!account?.available || !account.capabilities.includes(j.action?'manage':j.mode))
                        fail('ACCOUNT_UNAVAILABLE', 'Account or requested mode unavailable');
                    const preview = j.previewId?this.get('preview', j.previewId):undefined;
                    if (j.action ? !j.previewRefs.every((ref:RecordData)=>this.get('preview',ref.id)?.artifactHash===ref.hash) : !preview || preview.artifactHash !== j.artifactHash)
                        fail('VERSION_CONFLICT', 'Frozen artifact unavailable');
                    j.status = 'executing';
                    j.executionSession = c.sessionId;
                    delete j.blockedReason;
                    this.saveJob(j);
                    if(j.action)return {allowed:true,job:j};
                    return { allowed: true, job: { ...j, delivery: { jobId: j.id, platform: j.platform, title: preview!.title, contentHtml: preview!.contentHtml, contentMarkdown: preview!.contentMarkdown, deliveryMode: j.mode, taxonomy: j.taxonomy, clientDeliveryKey: j.executionKey, expectedIdentity: j.identity, strict: true } } };
                });
            }
            case 'job.block': {
                this.extension(c);
                const j = this.job(p, c);
                if (j.status !== 'ready')
                    return j;
                j.blockedReason = String(p.code || 'blocked');
                j.error = String(p.message || '');
                if (['account_changed', 'ACCOUNT_CHANGED', 'confirmation_expired'].includes(j.blockedReason))
                    j.status = 'awaiting_confirmation';
                return this.saveJob(j);
            }
            case 'job.stage': {
                this.extension(c);
                const j = this.job(p, c);
                if (j.executionKey !== p.executionKey || j.executionSession !== c.sessionId)
                    fail('FORBIDDEN', 'Execution session mismatch');
                if (!['executing', 'outcome_unknown'].includes(j.status))
                    fail('STATE_CONFLICT', 'Execution finished');
                if (j.stages.length >= 500)
                    fail('TOO_MANY_EVENTS', 'Stage limit reached');
                if (Buffer.byteLength(JSON.stringify(p.evidence || {})) > 65536)
                    fail('TOO_LARGE', 'Stage evidence too large');
                j.stages.push({ stage: required(p.stage, 'stage'), evidence: p.evidence || {}, at: new Date().toISOString() });
                return this.saveJob(j);
            }
            case 'job.result': {
                this.extension(c);
                if (Buffer.byteLength(JSON.stringify({ result: p.result, error: p.error })) > 65536)
                    fail('TOO_LARGE', 'Receipt exceeds 64 KiB');
                return this.db.transaction(() => {
                    const j = this.job(p, c);
                    if (j.executionKey !== p.executionKey)
                        fail('FORBIDDEN', 'Execution key mismatch');
                    if (!['drafted', 'published', 'submitted', 'failed', 'outcome_unknown','completed'].includes(p.outcome))
                        fail('INVALID_INPUT', 'Invalid outcome');
                    if(p.outcome==='completed'&&j.mode!=='manage')fail('INVALID_RECEIPT','Only management actions can complete');
                    if(j.mode==='manage'&&['drafted','submitted','published'].includes(p.outcome))fail('INVALID_RECEIPT','Invalid management outcome');
                    const receipt = { outcome: p.outcome, result: p.result || null, error: p.error || null };
                    const receiptHash = hash(receipt);
                    if (j.receiptHash === receiptHash)
                        return j;
                    if (terminal.includes(j.status))
                        fail('RECEIPT_CONFLICT', 'Receipt conflict');
                    if (!['executing', 'outcome_unknown'].includes(j.status))
                        fail('STATE_CONFLICT', 'Execution has not started');
                    if (j.mode === 'publish' && p.outcome === 'drafted')
                        fail('INVALID_RECEIPT', 'Public target cannot silently become draft');
                    if (j.mode === 'draft' && ['published', 'submitted'].includes(p.outcome))
                        fail('INVALID_RECEIPT', 'Draft target cannot become public');
                    if (['drafted', 'published', 'submitted','completed'].includes(p.outcome) && !p.result?.externalId)
                        fail('INVALID_RECEIPT', 'Platform result requires external ID');
                    j.status = p.outcome;
                    j.result = p.result || null;
                    j.error = p.error || null;
                    j.receiptHash = receiptHash;
                    return this.saveJob(j);
                });
            }
            case 'job.cancel': return this.mutate(p, c, method, () => { const j = this.job(p, c); if (['ready', 'awaiting_confirmation'].includes(j.status))
                j.status = 'cancelled';
            else if (j.status === 'executing')
                j.stopRequested = true; return this.saveJob(j); });
            case 'job.retry': return this.mutate(p, c, method, () => { const j = this.job(p, c); if(!SUPPORTED_PLATFORMS.includes(j.platform))fail('UNSUPPORTED_PLATFORM','平台已停止支持'); if (!['failed', 'outcome_unknown', 'cancelled'].includes(j.status))
                fail('STATE_CONFLICT', 'Only failed, unknown or cancelled jobs can be retried'); if (j.status === 'outcome_unknown' && !p.acknowledgeUnknown)
                fail('UNKNOWN_RISK', 'Unknown outcome requires explicit duplicate risk acknowledgement'); const key = id('job'); const manual = p.requireConfirmation === true; const copy: RecordData = { ...j, id: key, jobId: key, intentId: id('intent'), stages: [], createdAt: new Date().toISOString(), retryOf: j.id }; for (const k of ['executionKey', 'executionSession', 'confirmationExpiresAt', 'result', 'error', 'receiptHash', 'stopRequested', 'blockedReason'])
                delete copy[k]; return this.saveJob({ ...copy, ...(manual ? { status: 'awaiting_confirmation' } : { status: 'ready', executionKey: id('execution') }) }); });
            case 'request.status': {
                const r = this.db.get<{
                    response: string;
                }>('SELECT response FROM local_requests WHERE client=? AND id=?', [c.clientId, required(p.requestId, 'requestId')]);
                return r ? { found: true, response: JSON.parse(r.response) } : { found: false };
            }
            case 'config.get': return this.get('meta', 'config');
            case 'config.set': {
                return this.db.transaction(() => { const current = this.get('meta', 'config')!; if (p.revision !== current.revision)
                    fail('CONFIG_CONFLICT', 'Configuration revision conflict'); if (typeof p.previewAutoShow !== 'boolean')
                    fail('INVALID_INPUT', 'previewAutoShow must be boolean'); const next = { revision: current.revision + 1, previewAutoShow: p.previewAutoShow }; this.put('meta', 'config', next); return next; });
            }
            default: fail('UNKNOWN_METHOD', `Unknown method: ${method}`);
        }
    }
    private officialAccount(ref:string){
        const account=this.list('accounts').flatMap(x=>x.platforms).find(x=>x.accountRef===ref);
        if(!account||account.platform!=='wechat_oa'||!account.available)fail('ACCOUNT_REQUIRED','请选择已连接的公众号账号');
        return account;
    }
    private async executeOfficial(job:RecordData,c:LocalContext){
        let pending=false;
        try{
            const token=await this.wechat.access(job.instanceId,job.identity);
            const stage=async(stage:string,evidence:RecordData)=>{
                if(stage==='request.started'){
                    const current=this.job({jobId:job.id},c);
                    if(current.stopRequested||current.status!=='executing')throw Error('已停止后续投递，已完成的平台操作保留');
                    pending=true;
                }
                await this.dispatch('job.stage',{jobId:job.id,executionKey:job.executionKey,stage,evidence},c);
                if(stage==='request.completed'||stage==='request.rejected')pending=false;
            };
            const api=new WechatApi(token,this.request);
            const receipt=job.action?await executeAction(api,job.action,job.previewRefs.map((ref:RecordData)=>this.get('preview',ref.id)),stage):await deliverWechat(api,this.get('preview',job.previewId) as any,job.mode,stage);
            await this.dispatch('job.result',{jobId:job.id,executionKey:job.executionKey,...receipt},c);
        }catch(e:any){
            const current=this.job({jobId:job.id},c);
            const draft=current.stages.find((x:any)=>x.stage==='draft.saved')?.evidence?.externalId;
            await this.dispatch('job.result',{jobId:job.id,executionKey:job.executionKey,outcome:pending||e.uncertain?'outcome_unknown':'failed',error:e.message||'公众号投递失败',result:draft?{externalId:draft,draftId:draft}:null},c);
        }
    }
}
