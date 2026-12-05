import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalService } from './index.js';
const cli = { role: 'cli' as const, clientId: 'local', sessionId: 'cli' };
const ext = { role: 'extension' as const, clientId: 'browser', instanceId: 'browser', sessionId: 'session' };
async function fixture() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linggo-ledger-'));
    const service = new LocalService({ dataDir: dir });
    const preview = await service.dispatch('preview.create', { requestId: 'preview-1', platform: 'stub', title: 'Title', bodyMarkdown: 'Body', assets: [] }, cli);
    await service.dispatch('account.snapshot', { platforms: [{ platform: 'stub', name: 'Test', identity: 'user1', displayName: 'Test', available: true, capabilities: ['draft', 'publish'] }] }, ext);
    const { platforms } = await service.dispatch('platforms.list', {}, cli);
    const create = { requestId: 'publish-1', previewId: preview.id, accountRef: platforms[0].accountRef, mode: 'draft' };
    const job = await service.dispatch('publish.create', create, cli);
    return { service, dir, preview, create, job };
}
test('publish idempotence, CLI cannot confirm, cancel/start races and atomic attempt', async () => {
    const { service, create, job } = await fixture();
    assert.equal((await service.dispatch('publish.create', create, cli)).jobId, job.jobId);
    await assert.rejects(service.dispatch('publish.create', { ...create, mode: 'publish' }, cli), /conflict/i);
    await assert.rejects(service.dispatch('intent.confirm', { jobId: job.id, intentHash: job.intentHash }, cli), /extension/i);
    const [a, b] = await Promise.all([service.dispatch('intent.confirm', { jobId: job.id, intentHash: job.intentHash }, ext), service.dispatch('intent.confirm', { jobId: job.id, intentHash: job.intentHash }, ext)]);
    assert.equal(a.executionKey, b.executionKey);
    await service.dispatch('job.cancel', { requestId: 'cancel', jobId: job.id }, cli);
    await assert.rejects(service.dispatch('job.start', { jobId: job.id, executionKey: a.executionKey, identity: 'user1' }, ext), /cancel|ready/i);
});
test('only one start, wrong identity refuses, replay receipt after disconnect does not execute', async () => {
    const { service, job } = await fixture();
    const ready = await service.dispatch('intent.confirm', { jobId: job.id, intentHash: job.intentHash }, ext);
    await assert.rejects(service.dispatch('job.start', { jobId: job.id, executionKey: ready.executionKey, identity: 'other' }, ext), /account/i);
    const args = { jobId: job.id, executionKey: ready.executionKey, identity: 'user1' };
    assert.equal((await service.dispatch('job.start', args, ext)).allowed, true);
    assert.equal((await service.dispatch('job.start', args, ext)).allowed, false);
    service.disconnected('browser', 'session');
    assert.equal((await service.dispatch('job.get', { jobId: job.id }, cli)).status, 'outcome_unknown');
    const receipt = { jobId: job.id, executionKey: ready.executionKey, outcome: 'drafted', result: { externalId: 'draft1' } };
    assert.equal((await service.dispatch('job.result', receipt, { ...ext, sessionId: 'reconnected' })).status, 'drafted');
    assert.equal((await service.dispatch('job.result', receipt, ext)).status, 'drafted');
    await assert.rejects(service.dispatch('job.result', { ...receipt, outcome: 'published' }, ext), /conflict/i);
});
test('restart preserves unknown and original request result; retry never inherits confirmation', async () => {
    const { service, dir, job } = await fixture();
    const ready = await service.dispatch('intent.confirm', { jobId: job.id, intentHash: job.intentHash }, ext);
    await service.dispatch('job.start', { jobId: job.id, executionKey: ready.executionKey, identity: 'user1' }, ext);
    const restored = new LocalService({ dataDir: dir });
    assert.equal((await restored.dispatch('job.get', { jobId: job.id }, cli)).status, 'outcome_unknown');
    assert.equal((await restored.dispatch('request.status', { requestId: 'publish-1' }, cli)).response.jobId, job.id);
    await assert.rejects(restored.dispatch('job.retry', { jobId: job.id, requestId: 'retry' }, cli), /unknown|risk/i);
    const retry = await restored.dispatch('job.retry', { jobId: job.id, requestId: 'retry2', acknowledgeUnknown: true }, cli);
    assert.equal(retry.status, 'awaiting_confirmation');
    assert.notEqual(retry.jobId, job.id);
    assert.equal(retry.executionKey, undefined);
});
test('other browser cannot read/confirm bound job or impersonate result', async () => {
    const { service, job } = await fixture();
    const other = { ...ext, instanceId: 'other', clientId: 'other' };
    await assert.rejects(service.dispatch('job.get', { jobId: job.id }, other), /bound|forbidden/i);
    await assert.rejects(service.dispatch('intent.confirm', { jobId: job.id, intentHash: job.intentHash }, other), /bound|forbidden/i);
});
test('extension UI cannot create a second publish workflow or silently retry', async () => {
 const {service,preview,create,job}=await fixture();
 await assert.rejects(service.dispatch('publish.create',{...create,previewId:preview.id,requestId:'ui-create'},ext),/CLI/);
 await service.dispatch('job.cancel',{jobId:job.id,requestId:'cancel-for-retry'},cli);
 await assert.rejects(service.dispatch('job.retry',{jobId:job.id,requestId:'ui-retry'},ext),/CLI/);
});
