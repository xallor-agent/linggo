import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {openDb} from '@linggo/db';
import {LocalService} from './index.js';
import {preparePreview} from './content.js';

test('removed platform is rejected, old snapshots hidden and pending tasks cannot execute',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'linggo-retired-'));
 const cli={role:'cli' as const,clientId:'cli',sessionId:'cli'},ext={role:'extension' as const,clientId:'browser',instanceId:'browser',sessionId:'session'};
 const service=new LocalService({dataDir:dir}),db=openDb(path.join(dir,'local.db'));
 const retired='jianshu'; // Regression target only: never a supported registry entry.
 const put=(kind:string,id:string,value:unknown)=>db.run('INSERT OR REPLACE INTO local_objects(kind,id,value) VALUES(?,?,?)',[kind,id,JSON.stringify(value)]);
 const account={platform:retired,available:true,identity:'old',instanceId:'browser',accountRef:'old-account',capabilities:['draft']};
 put('accounts','browser',{platforms:[account]});
 put('preview','old-preview',{id:'old-preview',previewId:'old-preview',platform:retired,title:'原文章',artifactHash:'hash'});
 put('job','old-job',{id:'old-job',jobId:'old-job',platform:retired,previewId:'old-preview',artifactHash:'hash',instanceId:'browser',intentHash:'intent',status:'ready',executionKey:'key',identity:'old'});
 assert.deepEqual((await service.dispatch('platforms.list',{},cli)).platforms,[]);
 assert.deepEqual(await service.dispatch('preview.list',{},cli),[]);
 assert.deepEqual((await service.dispatch('jobs.list',{},cli)).jobs,[]);
 await assert.rejects(preparePreview({title:'test',bodyMarkdown:'body',platform:retired},dir),/不支持的平台/);
 for(const method of ['preview.get','preview.show'])await assert.rejects(service.dispatch(method,{previewId:'old-preview'},cli),/停止支持/);
 await assert.rejects(service.dispatch('publish.create',{requestId:'new',previewId:'old-preview',accountRef:'old-account',mode:'draft'},cli),/停止支持/);
 await assert.rejects(service.dispatch('intent.confirm',{jobId:'old-job',intentHash:'intent'},ext),/停止支持/);
 await assert.rejects(service.dispatch('job.start',{jobId:'old-job',executionKey:'key',identity:'old'},ext),/停止支持/);
 await assert.rejects(service.dispatch('job.retry',{jobId:'old-job',requestId:'retry'},cli),/停止支持/);
 const result=await service.dispatch('account.snapshot',{platforms:[account,{platform:'csdn',identity:'current',available:true,capabilities:['draft']}]},ext);
 assert.deepEqual(result.platforms.map((p:any)=>p.platform),['csdn']);
 assert.ok(db.get('SELECT value FROM local_objects WHERE kind=? AND id=?',['preview','old-preview']),'historical content is retained');
});
