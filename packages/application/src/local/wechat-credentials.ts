import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

type Saved = { appId: string; appSecret: string; verifiedAt: string };
export class WechatCredentials {
    private saving = false;
    constructor(private dir: string, private request: typeof fetch = fetch) {}
    private file(instance: string) { return path.join(this.dir, 'wechat-' + crypto.createHash('sha256').update(instance).digest('hex') + '.json'); }
    private read(instance: string): Saved | undefined {
        try { return JSON.parse(fs.readFileSync(this.file(instance), 'utf8')); }
        catch (e: any) { if (e.code === 'ENOENT') return undefined; throw Error('无法读取公众号配置'); }
    }
    status(instance: string) {
        const saved = this.read(instance);
        return { configured: !!saved, appId: saved?.appId || '', verifiedAt: saved?.verifiedAt || '' };
    }
    async access(instance: string, expectedIdentity: string) {
        const saved = this.read(instance);
        if (!saved || saved.appId !== expectedIdentity) throw Error('公众号配置已改变，请重新选择账号并确认');
        const response = await this.request('https://api.weixin.qq.com/cgi-bin/stable_token', {method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000),body:JSON.stringify({grant_type:'client_credential',appid:saved.appId,secret:saved.appSecret,force_refresh:false})});
        const result = await response.json() as any;
        if (!response.ok || result?.errcode || !result?.access_token) throw Error(result?.errcode===40164?'本机公网出口 IP 未加入微信白名单':result?.errcode===40125?'AppSecret 已失效，请修改配置':`公众号凭证不可用（${Number(result?.errcode)||'网络错误'}），请重新验证`);
        return String(result.access_token);
    }
    async save(instance: string, input: { appId?: string; appSecret?: string }) {
        if (this.saving) throw Error('正在验证，请稍候');
        const appId = String(input.appId || '').trim();
        const old = this.read(instance);
        const appSecret = String(input.appSecret || '').trim() || (old?.appId === appId ? old.appSecret : '');
        if (!appId || !appSecret || appId.length > 128 || appSecret.length > 256) throw Error('请填写 AppID 和 AppSecret');
        this.saving = true;
        try {
            let response: Response;
            try {
                response = await this.request('https://api.weixin.qq.com/cgi-bin/stable_token', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
                    body: JSON.stringify({ grant_type: 'client_credential', appid: appId, secret: appSecret, force_refresh: false }),
                    signal: AbortSignal.timeout(15000),
                });
            } catch { throw Error('无法连接微信接口，请检查本机网络后重试'); }
            if (!response.ok) throw Error('微信接口暂时不可用，请稍后重试');
            let result: any;
            try { result = await response.json(); } catch { throw Error('微信接口返回异常，请稍后重试'); }
            if (!result || typeof result !== 'object') throw Error('微信接口返回异常，请稍后重试');
            const errors: Record<string, string> = {
                '40013': 'AppID 不正确，请核对公众号开发密钥',
                '40125': 'AppSecret 不正确或已重置，请重新填写',
                '40164': '本机公网出口 IP 未加入微信白名单，请在微信开发者平台添加后重试',
                '89503': '此次调用需要公众号管理员确认，确认后再验证',
                '89506': '管理员已拒绝此 IP 的调用，请联系管理员并于 24 小时后重试',
                '89507': '管理员已拒绝此 IP 的调用，请联系管理员并于 1 小时后重试',
                '45009': '微信接口今日调用额度已用完，请稍后重试',
                '45011': '验证过于频繁，请稍后重试',
            };
            if ((result.errcode && result.errcode !== 0) || typeof result.access_token !== 'string' || !result.access_token || !(result.expires_in > 0)) {
                const code = Number.isInteger(result.errcode) ? result.errcode : '未知';
                throw Error(errors[String(code)] || `微信凭证验证失败（错误码 ${code}）`);
            }
            // Tokens and raw API responses are never persisted or returned to the UI.
            const saved = { appId, appSecret, verifiedAt: new Date().toISOString() };
            const file = this.file(instance), temp = file + '.' + crypto.randomUUID() + '.tmp';
            try { fs.writeFileSync(temp, JSON.stringify(saved), { mode: 0o600, flag: 'wx' }); fs.renameSync(temp, file); }
            finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
            return this.status(instance);
        } finally { this.saving = false; }
    }
}
