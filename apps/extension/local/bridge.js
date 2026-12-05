export const VERSION = '1.1.0';
export function validEndpoint(value) {
  const url = new URL(value);
  if (url.protocol !== 'ws:' || url.hostname !== '127.0.0.1' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw Error('仅支持 ws://127.0.0.1:端口/');
  }
  return url.href;
}
export async function proof(secret, input) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(input)))].map(x => x.toString(16).padStart(2, '0')).join('');
}
export class Bridge {
  constructor(storage, onEvent) {
    this.storage = storage;
    this.onEvent = onEvent;
    this.pending = new Map();
    this.ready = false;
    this.error = '尚未连接';
  }
  rejectPending(message) {
    for (const item of this.pending.values()) { clearTimeout(item.timer); item.reject(Error(message)); }
    this.pending.clear();
  }
  async connect(code, force = false) {
    if (this.socket && this.socket.readyState < 2) {
      if (!code && !force) return;
      this.socket.close();
    }
    this.ready = false;
    this.rejectPending('连接已更换，请查询原任务结果');
    const settings = await this.storage.get(['endpoint', 'instanceId', 'secret']);
    this.instanceId = settings.instanceId || crypto.randomUUID();
    await this.storage.set({ instanceId: this.instanceId });
    const ws = new WebSocket(validEndpoint(settings.endpoint || 'ws://127.0.0.1:17373/'));
    this.socket = ws;
    const instanceId = this.instanceId;
    const clientNonce = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join('');
    let transcript, sessionId, challengeSeen = false, pairSeen = false, sessionSecret = settings.secret;
    // Serialize frames: paired and ready can arrive while WebCrypto is still verifying.
    let frames = Promise.resolve();
    const current = () => this.socket === ws;
    const send = data => { if (current() && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
    const fail = error => {
      if (!current()) return;
      this.error = error.message || String(error);
      this.ready = false;
      this.rejectPending(this.error);
      ws.close();
    };
    ws.onopen = () => { if (current()) send({ type: 'hello', clientNonce }); };
    const handle = async event => {
      if (!current()) return;
      const message = JSON.parse(event.data);
      if (message.type === 'challenge') {
        if (challengeSeen || this.ready || message.protocolVersion !== '1.0' || message.clientNonce !== clientNonce || !/^[a-f0-9]{64}$/.test(message.nonce) || typeof message.sessionId !== 'string') throw Error('后台握手无效');
        challengeSeen = true;
        sessionId = message.sessionId;
        transcript = `${message.nonce}:${sessionId}:${instanceId}:${clientNonce}:1.0`;
        if (code) send({ type: 'pair', instanceId, proof: await proof(code, 'pair-client:' + transcript) });
        else {
          if (!sessionSecret) throw Error('尚未配对，请运行 linggo connect');
          send({ type: 'authenticate', instanceId, proof: await proof(sessionSecret, 'client:' + transcript) });
        }
        return;
      }
      if (message.type === 'paired') {
        if (!code || !challengeSeen || pairSeen || message.instanceId !== instanceId || message.sessionId !== sessionId || !/^[a-f0-9]{64}$/.test(message.secret)) throw Error('后台配对响应无效');
        const expected = await proof(code, 'pair:' + transcript + ':' + message.secret);
        if (!current()) return;
        if (message.pairProof !== expected) throw Error('后台配对身份验证失败');
        pairSeen = true;
        sessionSecret = message.secret;
        return;
      }
      if (message.type === 'ready') {
        if (!challengeSeen || this.ready || !sessionSecret || (code && !pairSeen) || message.sessionId !== sessionId || message.protocolVersion !== '1.0') throw Error('后台认证未完成');
        const expected = await proof(sessionSecret, 'server:' + transcript);
        if (!current()) return;
        if (message.serverProof !== expected) throw Error('后台身份验证失败');
        if (code) await this.storage.set({ secret: sessionSecret });
        if (!current()) return;
        this.sessionId = sessionId;
        this.ready = true;
        this.error = '';
        this.onEvent({ method: 'connected' });
        return;
      }
      if (message.type === 'error') throw Error(message.error?.message || '认证失败');
      if (!this.ready) throw Error('后台认证前禁止业务消息');
      if (message.type === 'response') {
        const item = this.pending.get(message.requestId);
        if (item) {
          clearTimeout(item.timer);
          this.pending.delete(message.requestId);
          message.ok ? item.resolve(message.data) : item.reject(Object.assign(Error(message.error?.message || '请求失败'), message.error));
        }
      } else if (message.type === 'event') this.onEvent(message);
    };
    ws.onmessage = event => { frames = frames.then(() => handle(event)).catch(fail); };
    ws.onclose = () => { if (!current()) return; this.ready = false; this.rejectPending('连接断开，请查询原任务结果'); };
    ws.onerror = () => { if (current()) this.error = '无法连接本地后台，请运行 linggo connect'; };
  }
  request(method, params = {}) {
    if (!this.ready) return Promise.reject(Error(this.error || '未连接'));
    const requestId = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(requestId); reject(Error('请求超时，请查询原任务')); }, 30000);
      this.pending.set(requestId, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ type: 'request', requestId, method, params }));
    });
  }
  ping() { if (this.ready) this.socket.send(JSON.stringify({ type: 'ping' })); }
}
