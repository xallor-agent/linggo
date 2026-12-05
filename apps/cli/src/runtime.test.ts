import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocket } from 'ws';
import { startDaemon, rpc, proofFor, type Service, type Context, TRUSTED_ORIGIN } from './runtime.js';
const transcript = (c:any,instance='instance_123')=>`${c.nonce}:${c.sessionId}:${instance}:${c.clientNonce}:1.0`;
const origin = TRUSTED_ORIGIN;
function connection(port: number, from = origin) { const ws = new WebSocket(`ws://127.0.0.1:${port}/`, { origin: from }); ws.on('open',()=>ws.send(JSON.stringify({type:'hello',clientNonce:crypto.randomBytes(32).toString('hex')}))); const queued: any[] = []; const waiting: ((v: any) => void)[] = []; ws.on('message', b => { const value = JSON.parse(String(b)); const r = waiting.shift(); if (r)
    r(value);
else
    queued.push(value); }); return { ws, next: () => queued.length ? Promise.resolve(queued.shift()) : new Promise<any>(r => waiting.push(r)) }; }
test('automatic enrollment enforces trusted origin, pinned secrets, replay, roles and revoke tombstones', async () => {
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
        for(const invalidOrigin of ['https://evil.test','chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']) await new Promise<void>((resolve, reject) => { const ws = new WebSocket(`ws://127.0.0.1:${runtime.port}`, { origin: invalidOrigin }); ws.on('unexpected-response', (_q, r) => { assert.equal(r.statusCode, 403); ws.terminate(); resolve(); }); ws.on('open', () => reject(Error('bad origin accepted'))); ws.on('error', () => { }); });

        const c = connection(runtime.port);
        sockets.push(c.ws);
        const challenge = await c.next();
        assert.equal(challenge.type, 'challenge');
        c.ws.send(JSON.stringify({ type: 'enroll', instanceId: 'instance_123' }));
        const paired = await c.next();
        assert.equal(paired.type, 'enrolled');

        const ready=await c.next();assert.equal(ready.type,'ready');assert.equal(ready.serverProof,proofFor(paired.secret,'server:'+transcript(challenge)));
        c.ws.send(JSON.stringify({ type: 'request', requestId: 'r1', method: 'pair.reset', params: {} }));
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
        const used = connection(runtime.port); sockets.push(used.ws); await used.next();
        used.ws.send(JSON.stringify({type:'enroll',instanceId:'instance_123'}));
        assert.equal((await used.next()).error.code,'INSTANCE_EXISTS');
        const wrong=connection(runtime.port);sockets.push(wrong.ws);const wrongChallenge=await wrong.next();
        wrong.ws.send(JSON.stringify({type:'authenticate',instanceId:'instance_123',proof:proofFor('wrong','client:'+transcript(wrongChallenge))}));
        assert.equal((await wrong.next()).error.code,'AUTH_FAILED');
        await rpc(dir, 'pair.revoke', { instanceId: 'instance_123' });
        await new Promise(r => setTimeout(r, 50));
        assert.ok(gone.includes('instance_123'));
        const revoked = connection(runtime.port);
        sockets.push(revoked.ws);
        const ch3 = await revoked.next();
        revoked.ws.send(JSON.stringify({ type: 'authenticate', instanceId: 'instance_123', proof: proofFor(paired.secret, 'client:'+transcript(ch3)) }));
        assert.equal((await revoked.next()).error.code, 'AUTH_FAILED');
        const denied=connection(runtime.port);sockets.push(denied.ws);await denied.next();denied.ws.send(JSON.stringify({type:'enroll',instanceId:'instance_123'}));assert.equal((await denied.next()).error.code,'REVOKED');
        await rpc(dir,'pair.reset',{instanceId:'instance_123'});
        const reset=connection(runtime.port);sockets.push(reset.ws);await reset.next();reset.ws.send(JSON.stringify({type:'enroll',instanceId:'instance_123'}));assert.equal((await reset.next()).type,'enrolled');assert.equal((await reset.next()).type,'ready');
    }
    finally {
        for (const s of sockets)
            s.terminate();
        await runtime.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('enrollment secret persists across daemon restart and public manifest matches allowlist', async () => {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'linggo-reconnect-'));
    const service:Service={async dispatch(){return {};},disconnected(){}};
    let runtime=await startDaemon(service,dir,0);const sockets:WebSocket[]=[];
    try{
        const c=connection(runtime.port);sockets.push(c.ws);await c.next();c.ws.send(JSON.stringify({type:'enroll',instanceId:'restart_instance'}));
        const enrolled=await c.next();assert.equal(enrolled.type,'enrolled');assert.equal((await c.next()).type,'ready');
        c.ws.terminate();await runtime.close();runtime=await startDaemon(service,dir,0);
        const re=connection(runtime.port);sockets.push(re.ws);const ch=await re.next();
        re.ws.send(JSON.stringify({type:'authenticate',instanceId:'restart_instance',proof:proofFor(enrolled.secret,'client:'+transcript(ch,'restart_instance'))}));
        const ready=await re.next();assert.equal(ready.type,'ready');assert.equal(ready.serverProof,proofFor(enrolled.secret,'server:'+transcript(ch,'restart_instance')));
        const identity=JSON.parse(fs.readFileSync(new URL('./trusted-extension.json',import.meta.url),'utf8'));
        const digest=crypto.createHash('sha256').update(Buffer.from(identity.manifestKey,'base64')).digest('hex').slice(0,32);
        const calculated=[...digest].map(x=>String.fromCharCode(97+parseInt(x,16))).join('');
        assert.equal(identity.extensionId,calculated);assert.equal(TRUSTED_ORIGIN,`chrome-extension://${calculated}`);
    }finally{for(const ws of sockets)ws.terminate();await runtime.close();fs.rmSync(dir,{recursive:true,force:true});}
});
