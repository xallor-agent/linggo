import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocket } from 'ws';
import { LocalService } from '@linggo/application';
import { startDaemon, rpc, proofFor } from './runtime.js';
test('CLI to daemon to authenticated executor: frozen preview, confirmation, stages and receipt', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linggo-local-e2e-'));
    const daemon = await startDaemon(() => new LocalService({ dataDir: dir }), dir, 0);
    let ws: WebSocket | undefined;
    try {
        const pair = await rpc(dir, 'pair.create');
        ws = new WebSocket(`ws://127.0.0.1:${daemon.port}/`, { origin: 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' });
        const socket = ws;
        let next = 0;
        const pending = new Map<string, {
            resolve: (v: any) => void;
            reject: (v: any) => void;
        }>();
        const clientNonce=crypto.randomBytes(32).toString('hex');let transcript='',secret='';
        socket.on('open',()=>socket.send(JSON.stringify({type:'hello',clientNonce})));
        const connected = new Promise<void>((resolve, reject) => { socket.on('message', raw => {
            try {
                const m=JSON.parse(raw.toString());
                if(m.type==='challenge') {
                    assert.equal(m.clientNonce,clientNonce);
                    transcript=`${m.nonce}:${m.sessionId}:test-browser:${clientNonce}:1.0`;
                    socket.send(JSON.stringify({type:'pair',instanceId:'test-browser',proof:proofFor(pair.code,'pair-client:'+transcript)}));
                }
                if(m.type==='paired') { assert.equal(m.pairProof,proofFor(pair.code,'pair:'+transcript+':'+m.secret)); secret=m.secret; }
                if(m.type==='ready') { assert.ok(secret); assert.equal(m.serverProof,proofFor(secret,'server:'+transcript));resolve(); }
                if(m.type==='error')reject(Error(m.error.message));
                if(m.type==='response'){const p=pending.get(m.requestId);if(p){pending.delete(m.requestId);m.ok?p.resolve(m.data):p.reject(Error(m.error.message));}}
            }catch(e){reject(e);}
        });socket.on('error',reject);});
        await connected;
        const call = (method: string, params: any = {}) => new Promise<any>((resolve, reject) => { const requestId = String(++next); pending.set(requestId, { resolve, reject }); socket.send(JSON.stringify({ type: 'request', requestId, method, params })); });
        const accounts = await call('account.snapshot', { platforms: [{ platform: 'csdn', name: 'CSDN test fixture', identity: 'test-user', displayName: 'Test user', available: true, capabilities: ['draft', 'publish'] }] });
        const preview = await rpc(dir, 'preview.create', { requestId: 'p1', platform: 'csdn', title: '本地测试', bodyMarkdown: '# 本地测试\n\n**冻结正文**', assets: [] });
        assert.match(preview.previewHtml, /冻结正文/);
        const draft = await rpc(dir, 'publish.create', { requestId: 'j1', previewId: preview.id, accountRef: accounts.platforms[0].accountRef, mode: 'draft' });
        await assert.rejects(rpc(dir, 'intent.confirm', { jobId: draft.id, intentHash: draft.intentHash }), /Extension/);
        const confirmed = await call('intent.confirm', { jobId: draft.id, intentHash: draft.intentHash });
        const args = { jobId: draft.id, executionKey: confirmed.executionKey, identity: 'test-user' };
        const permit = await call('job.start', args);
        assert.equal(permit.allowed, true);
        assert.equal(permit.job.delivery.contentHtml, preview.contentHtml);
        assert.equal((await call('job.start', args)).allowed, false);
        await call('job.stage', { ...args, stage: 'draft.created', evidence: { externalId: 'fixture-draft' } });
        const result = await call('job.result', { ...args, outcome: 'drafted', result: { externalId: 'fixture-draft', draftUrl: 'https://example.invalid/draft' } });
        assert.equal(result.status, 'drafted');
        assert.equal(result.stages.length, 1);
        assert.equal((await rpc(dir, 'request.status', { requestId: 'j1' })).response.id, draft.id);
        assert.equal((await rpc(dir, 'job.get', { jobId: draft.id })).status, 'drafted');
        await assert.rejects(call('pair.create'), /Only local CLI/);
    }
    finally {
        ws?.terminate();
        await daemon.close();
    }
});
