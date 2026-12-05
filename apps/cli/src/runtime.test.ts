import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocket } from 'ws';
import { startDaemon, rpc, proofFor, type Service, type Context } from './runtime.js';
const transcript = (c:any,instance='instance_123')=>`${c.nonce}:${c.sessionId}:${instance}:${c.clientNonce}:1.0`;
const origin = 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
function connection(port: number, from = origin) { const ws = new WebSocket(`ws://127.0.0.1:${port}/`, { origin: from }); ws.on('open',()=>ws.send(JSON.stringify({type:'hello',clientNonce:crypto.randomBytes(32).toString('hex')}))); const queued: any[] = []; const waiting: ((v: any) => void)[] = []; ws.on('message', b => { const value = JSON.parse(String(b)); const r = waiting.shift(); if (r)
    r(value);
else
    queued.push(value); }); return { ws, next: () => queued.length ? Promise.resolve(queued.shift()) : new Promise<any>(r => waiting.push(r)) }; }
test('paired WS enforces origin, one-use pairing, HMAC replay, roles and revocation', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linggo-ipc-'));
    const calls: {
        method: string;
        ctx: Context;
    }[] = [];
    const gone: string[] = [];
    const service: Service = { async dispatch(method, _p, ctx) { calls.push({ method, ctx }); if (method === 'jobs.list')
            return { jobs: [] }; return { destinationId: 'test' }; }, disconnected(i) { gone.push(i); } };
    const runtime = await startDaemon(service, dir, 0);
    const sockets: WebSocket[] = [];
    try {
        await new Promise<void>((resolve, reject) => { const ws = new WebSocket(`ws://127.0.0.1:${runtime.port}`, { origin: 'https://evil.test' }); ws.on('unexpected-response', (_q, r) => { assert.equal(r.statusCode, 403); ws.terminate(); resolve(); }); ws.on('open', () => reject(Error('bad origin accepted'))); ws.on('error', () => { }); });
        const pair = await rpc(dir, 'pair.create');
        const c = connection(runtime.port);
        sockets.push(c.ws);
        const challenge = await c.next();
        assert.equal(challenge.type, 'challenge');
        c.ws.send(JSON.stringify({ type: 'pair', proof:proofFor(pair.code,'pair-client:'+transcript(challenge)), instanceId: 'instance_123' }));
        const paired = await c.next();
        assert.equal(paired.type, 'paired');
        assert.equal(paired.pairProof,proofFor(pair.code,'pair:'+transcript(challenge)+':'+paired.secret));
        const ready=await c.next();assert.equal(ready.type,'ready');assert.equal(ready.serverProof,proofFor(paired.secret,'server:'+transcript(challenge)));
        c.ws.send(JSON.stringify({ type: 'request', requestId: 'r1', method: 'pair.create', params: {} }));
        assert.equal((await c.next()).error.code, 'FORBIDDEN');
        c.ws.send(JSON.stringify({ type: 'request', requestId: 'r2', method: 'platforms.list', params: { role: 'cli' } }));
        assert.equal((await c.next()).ok, true);
        assert.equal(calls.at(-1)?.ctx.role, 'extension');
        const second = connection(runtime.port);
        sockets.push(second.ws);
        const ch2 = await second.next();
        second.ws.send(JSON.stringify({ type: 'authenticate', instanceId: 'instance_123', proof: proofFor(paired.secret, 'client:'+transcript(ch2)) }));
        assert.equal((await second.next()).type, 'ready');
        const replay = connection(runtime.port);
        sockets.push(replay.ws);
        await replay.next();
        replay.ws.send(JSON.stringify({ type: 'authenticate', instanceId: 'instance_123', proof: proofFor(paired.secret, 'client:'+transcript(ch2)) }));
        assert.equal((await replay.next()).error.code, 'AUTH_FAILED');
        const used = connection(runtime.port);
        sockets.push(used.ws);
        const usedChallenge=await used.next();
        used.ws.send(JSON.stringify({ type: 'pair', proof:proofFor(pair.code,'pair-client:'+transcript(usedChallenge,'instance_456')), instanceId: 'instance_456' }));
        assert.equal((await used.next()).error.code, 'AUTH_FAILED');
        await rpc(dir, 'pair.revoke', { instanceId: 'instance_123' });
        await new Promise(r => setTimeout(r, 50));
        assert.ok(gone.includes('instance_123'));
        const revoked = connection(runtime.port);
        sockets.push(revoked.ws);
        const ch3 = await revoked.next();
        revoked.ws.send(JSON.stringify({ type: 'authenticate', instanceId: 'instance_123', proof: proofFor(paired.secret, 'client:'+transcript(ch3)) }));
        assert.equal((await revoked.next()).error.code, 'AUTH_FAILED');
    }
    finally {
        for (const s of sockets)
            s.terminate();
        await runtime.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
