import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import net from 'node:net';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
export type Context = {
    role: 'cli' | 'extension';
    clientId: string;
    sessionId: string;
    instanceId?: string;
};
export interface Service {
    dispatch(method: string, params: any, context: Context): Promise<any>;
    disconnected(instance: string, session: string): void;
}
export function homeDir() { return path.resolve(process.env.LINGGO_HOME || path.join(os.homedir(), '.linggo')); }
export function socketPath(dir: string) { return process.platform === 'win32' ? `\\\\.\\pipe\\linggo-${crypto.createHash('sha256').update(fs.realpathSync(dir)).digest('hex').slice(0, 24)}` : path.join(dir, 'runtime.sock'); }
const fail = (code: string, message: string) => Object.assign(new Error(message), { code });
const equal = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const proofFor = (secret: string, transcript: string) => crypto.createHmac('sha256', secret).update(transcript).digest('hex');
export async function startDaemon(factory: Service | (() => Service), dir: string, port = 17373) {
    let service: Service;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const secretFile = path.join(dir, 'ipc-secret');
    let ipcSecret: string;
    try {
        ipcSecret = fs.readFileSync(secretFile, 'utf8');
    }
    catch {
        ipcSecret = crypto.randomBytes(32).toString('hex');
        try {
            fs.writeFileSync(secretFile, ipcSecret, { flag: 'wx', mode: 0o600 });
        }
        catch {
            ipcSecret = fs.readFileSync(secretFile, 'utf8');
        }
    }
    const pairFile = path.join(dir, 'paired.json');
    let pairs: Record<string, {
        secret: string;
        origin: string;
    }> = {};
    try {
        pairs = JSON.parse(fs.readFileSync(pairFile, 'utf8'));
    }
    catch { }
    const savePairs = () => { fs.writeFileSync(pairFile + '.tmp', JSON.stringify(pairs), { mode: 0o600 }); fs.renameSync(pairFile + '.tmp', pairFile); };
    let code = '', expires = 0, failures = 0;
    const clients = new Map<WebSocket, Context>();
    const broadcast = (method: string, data: any = {}) => { for (const ws of clients.keys())
        if (ws.readyState === WebSocket.OPEN)
            ws.send(JSON.stringify({ type: 'event', method, data })); };
    const server = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
    const wss = new WebSocketServer({ noServer: true, maxPayload: 140 * 1024 * 1024, perMessageDeflate: false });
    server.on('upgrade', (req, socket, head) => {
        const address = server.address();
        const p = typeof address === 'object' && address ? address.port : port;
        if (!/^chrome-extension:\/\/[a-p]{32}$/.test(req.headers.origin || '') || req.headers.host !== `127.0.0.1:${p}` || req.url !== '/') {
            socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
            return;
        }
        wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
    });
    let closing = false;
    const cliCtx: Context = { role: 'cli', clientId: 'local', sessionId: 'ipc' };
    async function invoke(method: string, params: any, ctx: Context) {
        if (method === 'pair.create') {
            if (ctx.role !== 'cli')
                throw fail('FORBIDDEN', 'Only local CLI can create pairing');
            code = crypto.randomBytes(16).toString('hex');
            expires = Date.now() + 300000;
            failures = 0;
            return { code, expiresAt: new Date(expires).toISOString(), url: `ws://127.0.0.1:${(server.address() as net.AddressInfo).port}` };
        }
        if (method === 'pair.revoke') {
            if (ctx.role !== 'cli')
                throw fail('FORBIDDEN', 'Only local CLI can revoke pairing');
            delete pairs[String(params.instanceId)];
            savePairs();
            for (const [ws, c] of clients)
                if (c.instanceId === params.instanceId) {
                    clients.delete(ws);
                    service.disconnected(c.instanceId!, c.sessionId);
                    ws.close(4003, 'revoked');
                }
            return { revoked: true };
        }
        if (method === 'bridge.stop') {
            if (ctx.role !== 'cli')
                throw fail('FORBIDDEN', 'Only local CLI can stop daemon');
            const j = await service.dispatch('jobs.list', {}, ctx);
            if (j.jobs?.some((x: any) => x.status === 'executing'))
                throw fail('BUSY', 'An execution is active');
            setTimeout(() => void close(), 100);
            return { stopping: true };
        }
        if (method === 'system.status') {
            const s = await service.dispatch(method, params, ctx);
            return { ...s, connectedInstances: [...clients.values()].map(x => x.instanceId), pairedInstances: Object.keys(pairs), webSocketPort: (server.address() as net.AddressInfo).port, pid: process.pid };
        }
        const data = await service.dispatch(method, params, ctx);
        if (!/(?:\.get|\.list|\.status)$/.test(method))
            broadcast('changed');
        if (method === 'preview.show')
            broadcast('preview.present', { previewId: params.previewId });
        if (method === 'preview.create') {
            const config = await service.dispatch('config.get', {}, ctx);
            if (config.previewAutoShow)
                broadcast('preview.present', { previewId: data.previewId || data.id });
        }
        return data;
    }
    const response = async (req: any, ctx: Context) => { try {
        if (req.type !== 'request' || typeof req.requestId !== 'string' || typeof req.method !== 'string')
            throw fail('INVALID_INPUT', 'Invalid request');
        return { type: 'response', requestId: req.requestId, ok: true, data: await invoke(req.method, req.params || {}, ctx) };
    }
    catch (e: any) {
        return { type: 'response', requestId: req?.requestId, ok: false, error: { code: e.code || 'INTERNAL', message: e.message || 'Request failed' } };
    } };
    wss.on('connection', (ws, req) => {
        const sessionId = crypto.randomUUID(), nonce = crypto.randomBytes(32).toString('hex');
        let authenticated = false, clientNonce = '';
        const timer = setTimeout(() => ws.close(4001, 'authentication timeout'), 15000);

        let chain = Promise.resolve();
        ws.on('message', raw => {
            chain = chain.then(async () => {
                try {
                    if (!authenticated && raw.toString().length > 4096)
                        throw fail('AUTH_FAILED', 'Handshake too large');
                    const m = JSON.parse(raw.toString());
                    if (!authenticated) {
                        if (!clientNonce) {
                            if (m.type !== 'hello' || typeof m.clientNonce !== 'string' || !/^[a-f0-9]{64}$/.test(m.clientNonce))
                                throw fail('AUTH_FAILED', 'Fresh client nonce required');
                            clientNonce = m.clientNonce;
                            ws.send(JSON.stringify({ type: 'challenge', nonce, sessionId, clientNonce, protocolVersion: '1.0' }));
                            return;
                        }
                        if (typeof m.instanceId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(m.instanceId))
                            throw fail('AUTH_FAILED', 'Invalid instance');
                        const transcript = `${nonce}:${sessionId}:${m.instanceId}:${clientNonce}:1.0`;
                        let authenticatedSecret: string;
                        if (m.type === 'pair') {
                            if (failures >= 10 || Date.now() > expires || !code || typeof m.proof !== 'string' || !equal(proofFor(code, 'pair-client:' + transcript), m.proof)) {
                                failures++;
                                throw fail('AUTH_FAILED', 'Pairing code invalid or expired');
                            }
                            if (pairs[m.instanceId])
                                throw fail('INSTANCE_EXISTS', 'Authenticate existing instance or revoke before pairing again');
                            const pairingCode = code; code = '';
                            const secret = crypto.randomBytes(32).toString('hex');
                            pairs[m.instanceId] = { secret, origin: req.headers.origin! };
                            savePairs();
                            authenticatedSecret = secret;
                            ws.send(JSON.stringify({ type: 'paired', secret, instanceId: m.instanceId, sessionId, pairProof: proofFor(pairingCode, 'pair:' + transcript + ':' + secret) }));
                        }
                        else if (m.type === 'authenticate') {
                            const pair = pairs[m.instanceId];
                            if (!pair || pair.origin !== req.headers.origin || typeof m.proof !== 'string' || !equal(proofFor(pair.secret, 'client:' + transcript), m.proof))
                                throw fail('AUTH_FAILED', 'Authentication failed');
                            authenticatedSecret = pair.secret;
                        }
                        else
                            throw fail('AUTH_REQUIRED', 'Authenticate first');
                        for (const [other, c] of clients)
                            if (c.instanceId === m.instanceId) {
                                clients.delete(other);
                                service.disconnected(c.instanceId!, c.sessionId);
                                other.close(4000, 'superseded');
                            }
                        authenticated = true;
                        clearTimeout(timer);
                        clients.set(ws, { role: 'extension', clientId: m.instanceId, instanceId: m.instanceId, sessionId });
                        ws.send(JSON.stringify({ type: 'ready', sessionId, protocolVersion: '1.0', serverProof: proofFor(authenticatedSecret, 'server:' + transcript) }));
                        return;
                    }
                    if (!clients.has(ws))
                        throw fail('AUTH_REQUIRED', 'Session revoked');
                    if (m.type === 'ping') {
                        ws.send(JSON.stringify({ type: 'pong' }));
                        return;
                    }
                    const r = await response(m, clients.get(ws)!);
                    if (ws.readyState === WebSocket.OPEN)
                        ws.send(JSON.stringify(r));
                }
                catch (e: any) {
                    if (ws.readyState === WebSocket.OPEN)
                        ws.send(JSON.stringify({ type: 'error', error: { code: e.code || 'INVALID_INPUT', message: e.message } }));
                    ws.close(4001, 'invalid message');
                }
            }).catch(() => ws.close(1011));
        });
        ws.on('error', () => { });
        ws.on('close', () => { clearTimeout(timer); const c = clients.get(ws); clients.delete(ws); if (c) {
            service.disconnected(c.instanceId!, c.sessionId);
            broadcast('changed');
        } });
    });
    const ipc = net.createServer(socket => { socket.setEncoding('utf8'); let buffer = '', handled = false; socket.setTimeout(120000, () => socket.destroy()); socket.on('error', () => { }); socket.on('data', chunk => { if (handled)
        return; buffer += chunk.toString(); if (buffer.length > 150 * 1024 * 1024) {
        socket.destroy();
        return;
    } const end = buffer.indexOf('\n'); if (end < 0)
        return; handled = true; void (async () => { try {
        const req = JSON.parse(buffer.slice(0, end));
        if (typeof req.token !== 'string' || !equal(req.token, ipcSecret))
            throw fail('FORBIDDEN', 'Invalid IPC identity');
        socket.end(JSON.stringify(await response(req, cliCtx)) + '\n');
    }
    catch (e: any) {
        socket.end(JSON.stringify({ ok: false, error: { code: e.code || 'INVALID_INPUT', message: e.message } }) + '\n');
    } })(); }); });
    const endpoint = socketPath(dir);
    if (process.platform !== 'win32' && fs.existsSync(endpoint)) {
        const stale = await new Promise<boolean>(resolve => { const probe = net.connect(endpoint); probe.once('connect', () => { probe.destroy(); resolve(false); }); probe.once('error', (e: NodeJS.ErrnoException) => resolve(e.code === 'ECONNREFUSED')); });
        if (stale)
            fs.unlinkSync(endpoint);
    }
    try {
        await new Promise<void>((resolve, reject) => { ipc.once('error', reject); ipc.listen(endpoint, () => { ipc.off('error', reject); resolve(); }); });
    }
    catch (e) {
        wss.close();
        throw e;
    }
    try {
        service = typeof factory === 'function' ? factory() : factory;
    }
    catch (e) {
        ipc.close();
        wss.close();
        throw e;
    }
    if (process.platform !== 'win32')
        fs.chmodSync(endpoint, 0o600);
    try {
        await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
    }
    catch (e) {
        ipc.close();
        throw e;
    }
    async function close() { if (closing)
        return; closing = true; for (const ws of clients.keys())
        ws.terminate(); await Promise.all([new Promise<void>(r => ipc.close(() => r())), new Promise<void>(r => server.close(() => r()))]); wss.close(); }
    return { port: (server.address() as net.AddressInfo).port, close };
}
export async function rpc(dir: string, method: string, params: any = {}, requestId: string = crypto.randomUUID()): Promise<any> {
    const token = fs.readFileSync(path.join(dir, 'ipc-secret'), 'utf8');
    return new Promise((resolve, reject) => { const socket = net.connect(socketPath(dir)); socket.setEncoding('utf8'); let data = ''; socket.setTimeout(120000, () => socket.destroy(fail('TIMEOUT', 'Request timed out; query original request ID'))); socket.on('error', reject); socket.on('connect', () => socket.write(JSON.stringify({ type: 'request', requestId, method, params, token }) + '\n')); socket.on('data', c => { data += c.toString(); if (data.length > 150 * 1024 * 1024)
        socket.destroy(fail('TOO_LARGE', 'Response too large')); }); socket.on('end', () => { try {
        const r = JSON.parse(data);
        if (!r.ok)
            reject(fail(r.error.code, r.error.message));
        else
            resolve(r.data);
    }
    catch (e) {
        reject(e);
    } }); });
}
