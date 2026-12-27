#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { homeDir, rpc, startDaemon } from './runtime.js';
const args = process.argv.slice(2), dir = homeDir();
const value = (flag: string) => { const i = args.indexOf(flag); return i < 0 ? undefined : args[i + 1]; };
const requestId = value('--request-id') || crypto.randomUUID();
const err = (code: string, message: string) => Object.assign(new Error(message), { code });
async function ensureDaemon() {
    try {
        return await rpc(dir, 'system.status');
    }
    catch (e: any) {
        if (!['ENOENT', 'ECONNREFUSED', 'ECONNRESET'].includes(e.code))
            throw e;
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const log = fs.openSync(path.join(dir, 'daemon.log'), 'a', 0o600);
    const entry = fileURLToPath(import.meta.url);
    const child = spawn(process.execPath, [...process.execArgv.filter(x => !x.startsWith('--inspect')), entry, 'daemon'], { detached: true, windowsHide: true, stdio: ['ignore', log, log], env: process.env });
    child.unref();
    fs.closeSync(log);
    for (let i = 0; i < 80; i++) {
        await new Promise(r => setTimeout(r, 100));
        try {
            return await rpc(dir, 'system.status');
        }
        catch { }
    }
    throw err('DAEMON_UNAVAILABLE', '后台启动失败，请检查 ~/.linggo/daemon.log 或端口占用');
}
function installSkill() {
    const candidates = [path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/linggo'), path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../skills/linggo')];
    const source = candidates.find(p => fs.existsSync(path.join(p, 'SKILL.md')));
    if (!source)
        throw err('SKILL_NOT_BUNDLED', '发行包缺少 Linggo Skill');
    const dest = path.join(process.env.LINGGO_SKILL_HOME || path.join(os.homedir(), '.agents', 'skills'), 'linggo');
    const marker = path.join(dest, '.linggo-installed.json');
    let old: Record<string, string> = {};
    try {
        old = JSON.parse(fs.readFileSync(marker, 'utf8'));
    }
    catch { }
    const files: string[] = [];
    const walk = (d: string, p = '') => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.isSymbolicLink())
            throw err('INVALID_SKILL', 'Skill package contains symlink');
        if (e.isDirectory())
            walk(path.join(d, e.name), path.join(p, e.name));
        else
            files.push(path.join(p, e.name));
    } };
    walk(source);
    const hashes: Record<string, string> = {};
    for (const file of files) {
        const bytes = fs.readFileSync(path.join(source, file)), hash = crypto.createHash('sha256').update(bytes).digest('hex');
        hashes[file] = hash;
        const target = path.join(dest, file);
        if (fs.existsSync(target)) {
            const current = crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex');
            if (current !== hash && current !== old[file])
                throw err('SKILL_CONFLICT', `Skill 含用户修改，请备份后重试: ${target}`);
        }
    }
    fs.mkdirSync(dest, { recursive: true });
    for (const file of files) {
        fs.mkdirSync(path.dirname(path.join(dest, file)), { recursive: true });
        fs.copyFileSync(path.join(source, file), path.join(dest, file));
    }
    fs.writeFileSync(marker, JSON.stringify(hashes, null, 2));
    return { path: dest, installed: true, agentLoaded: 'not_verified' };
}
async function main() {
    if (args[0] === 'daemon') {
        const { LocalService } = await import('@linggo/application');
        const runtime = await startDaemon(() => new LocalService({ dataDir: dir }), dir, Number(process.env.LINGGO_WS_PORT || 17373));
        for (const sig of ['SIGTERM', 'SIGINT'] as const)
            process.on(sig, () => void runtime.close().then(() => process.exit(0)));
        return;
    }
    if (!args.length || args.includes('--help'))
        return { commands: ['setup', 'connect [revoke|reset INSTANCE]', 'doctor', 'platforms', 'preview FILE --platform ID', 'preview status|show ID', 'preview list', 'publish PREVIEW --account REF --mode draft|publish [--require-confirmation]', 'status JOB', 'jobs', 'wechat draft list|get|count|create|update|delete|publish --account REF [--require-confirmation]', 'wechat article list|get|delete --account REF [--require-confirmation]', 'wechat preview send --id MEDIA --openid OPENID|--wxname NAME --account REF [--require-confirmation]', 'request status REQUEST', 'wait JOB --timeout 30', 'retry JOB [--require-confirmation]', 'cancel JOB', 'config get|set', 'bridge status|stop'], deferred: ['Linggo accounts', 'AI audit'] };
    if (args[0] === 'setup') {
        await ensureDaemon();
        const skill = installSkill();
        return { skill, connection: await rpc(dir, 'system.status', {}, requestId), nextAction: '扩展将自动连接本地服务' };
    }
    if (args[0] === 'doctor' || (args[0] === 'bridge' && args[1] === 'status')) {
        try {
            return await rpc(dir, 'system.status');
        }
        catch (e: any) {
            if (['ENOENT', 'ECONNREFUSED'].includes(e.code))
                return { connected: false, dataDir: dir, nextAction: '运行 linggo connect' };
            throw e;
        }
    }
    await ensureDaemon();
    let method = '', params: any = { requestId };
    const input = value('--input');
    if (input) {
        const raw = input === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(input, 'utf8');
        params = { ...JSON.parse(raw), requestId };
    }
    switch (args[0]) {
        case 'connect':
            if (args[1] && !['revoke','reset'].includes(args[1])) throw err('INVALID_INPUT','使用 connect [revoke|reset INSTANCE]');
            method = args[1] === 'revoke' ? 'pair.revoke' : args[1] === 'reset' ? 'pair.reset' : 'system.status';
            params.instanceId = args[2];
            break;
        case 'wechat': {
            const operation=args[1]+'.'+args[2];
            const reads=['draft.list','draft.get','draft.count','article.list','article.get'];
            method=reads.includes(operation)?'wechat.read':'wechat.action.create';
            params={...params,operation,accountRef:value('--account')||params.accountRef,targetId:value('--id')||params.targetId};
            for(const flag of ['index','offset','count'])if(value('--'+flag)!==undefined)params[flag]=Number(value('--'+flag));
            if(args.includes('--all'))params.all=true;
            if(value('--preview'))params.previewId=value('--preview');
            if(value('--previews'))params.previewIds=value('--previews')!.split(',');
            if(value('--openid'))params.openid=value('--openid');
            if(value('--wxname'))params.wxname=value('--wxname');
            if(args.includes('--require-confirmation'))params.requireConfirmation=true;
            if(!params.accountRef)throw err('INVALID_INPUT','必须明确 --account');
            break;
        }
        case 'platforms':
            method = 'platforms.list';
            break;
        case 'preview':
            if (['show', 'status', 'get'].includes(args[1] || '')) {
                method = args[1] === 'show' ? 'preview.show' : 'preview.get';
                params.previewId = args[2];
            }
            else if (args[1] === 'list') {
                method = 'preview.list';
            }
            else {
                const { collectContent } = await import('@linggo/application');
                const file = args[1] === 'create' ? args[2] : args[1];
                if (!file)
                    throw err('INVALID_INPUT', '缺少 Markdown 文件');
                const platform = value('--platform') || params.platform;
                if (!platform)
                    throw err('INVALID_INPUT', '需要 --platform');
                const wechat={...params.wechat};
                for(const [flag,key] of [['--cover','cover'],['--author','author'],['--digest','digest'],['--source-url','sourceUrl'],['--article-type','articleType']])if(value(flag)!==undefined)wechat[key]=value(flag);
                for(const [flag,key] of [['--comments','comments'],['--fans-only','fansOnly']])if(value(flag)!==undefined){if(!['true','false'].includes(value(flag)!))throw err('INVALID_INPUT',flag+' 必须为 true 或 false');wechat[key]=value(flag)==='true';}
                if(platform!=='wechat_oa'&&Object.keys(wechat).length)throw err('INVALID_INPUT','公众号参数仅适用于 wechat_oa');
                params = { ...params, ...await collectContent(file, { title: value('--title'), assetRoot: value('--asset-root'),cover:wechat.cover }), platform,...(platform==='wechat_oa'?{wechat}:{}) };
                method = 'preview.create';
            }
            break;
        case 'publish':
            method = 'publish.create';
            params = { ...params, previewId: args[1], accountRef: value('--account') || params.accountRef, mode: value('--mode') || params.mode };
            if (args.includes('--require-confirmation'))
                params.requireConfirmation = true;
            if (!params.mode || !params.accountRef)
                throw err('INVALID_INPUT', '必须明确 --account 和 --mode draft|publish');
            break;
        case 'status':
            method = 'job.get';
            params.jobId = args[1];
            break;
        case 'jobs':
            method = 'jobs.list';
            break;
        case 'request':
            if (args[1] !== 'status')
                throw err('INVALID_INPUT', '使用 request status ID');
            method = 'request.status';
            params.requestId = args[2];
            break;
        case 'cancel':
            method = 'job.cancel';
            params.jobId = args[1];
            break;
        case 'retry':
            method = 'job.retry';
            params.jobId = args[1];
            params.acknowledgeUnknown = args.includes('--acknowledge-unknown');
            if (args.includes('--require-confirmation'))
                params.requireConfirmation = true;
            break;
        case 'wait': {
            const seconds = Number(value('--timeout') || 30);
            if (!Number.isFinite(seconds) || seconds < 0 || seconds > 300)
                throw err('INVALID_INPUT', 'timeout 应为 0–300 秒');
            const until = Date.now() + seconds * 1000;
            let job;
            do {
                job = await rpc(dir, 'job.get', { jobId: args[1] });
                if (!['ready', 'executing', ...(job.platform==='wechat_oa'?['submitted']:[])].includes(job.status) || Date.now() >= until)
                    return job;
                await new Promise(r => setTimeout(r, 1000));
            } while (Date.now() <= until);
            return job;
        }
        case 'config':
            method = args[1] === 'set' ? 'config.set' : 'config.get';
            if (method === 'config.set') {
                if (args[2] !== 'preview.autoShow')
                    throw err('INVALID_INPUT', '仅支持 preview.autoShow');
                if (!['true', 'false'].includes(args[3] || ''))
                    throw err('INVALID_INPUT', '值必须为 true 或 false');
                const config = await rpc(dir, 'config.get');
                params = { ...params, revision: config.revision, previewAutoShow: args[3] === 'true' };
            }
            break;
        case 'bridge':
            if (args[1] !== 'stop')
                throw err('INVALID_INPUT', '使用 bridge status|stop');
            method = 'bridge.stop';
            break;
        default: throw err('INVALID_INPUT', '未知命令，使用 --help');
    }
    return rpc(dir, method, params, requestId);
}
// Formatter diagnostics must never corrupt JSON stdout.
console.log = console.info = console.debug = (...items: unknown[]) => console.error(...items);
main().then(data => { if (args[0] !== 'daemon')
    process.stdout.write(JSON.stringify({ schemaVersion: '1', requestId, ok: true, data, error: null }) + '\n'); }).catch((e: any) => { process.stdout.write(JSON.stringify({ schemaVersion: '1', requestId, ok: false, error: { code: e.code || 'INTERNAL', message: e.message, retryableTransport: ['TIMEOUT', 'ECONNRESET'].includes(e.code) } }) + '\n'); process.exitCode = e.code === 'INVALID_INPUT' ? 2 : 5; });
