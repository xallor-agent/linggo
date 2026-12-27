# Local product implementation contract

Scope: user-level CLI + shared Skill + extension popup/preview/options + local publishing. Linggo accounts, AI review/billing deferred. Existing browser platform identities remain necessary. The extension is the BestEffort bridge from local CLI to platform: CLI `publish`/`retry` explicitly authorizes one ready job and the extension executes it by default. `requireConfirmation:true` is the explicit opt-in state for human preview/confirmation in the extension side panel.

## Shared runtime protocol (implementation agreement)

Application exports LocalService from packages/application/src/local/index.ts.
`new LocalService({dataDir})`; `await service.dispatch(method, params, context)`.
context `{role:'cli'|'extension', clientId:string, instanceId?:string, sessionId:string}`.
Errors throw `{code:string,message:string}`. Data plain JSON. LocalService owns sqlite ledger and content artifacts. Transport owns authentication/pair credentials, lifetime and connection set.

Wire WS request `{type:'request',requestId,method,params}` -> `{type:'response',requestId,ok,data,error:{code,message}}`. After state mutations server broadcasts `{type:'event',method:'changed'}`; `preview.show` broadcasts `{type:'event',method:'preview.present',data:{previewId}}`. Extension may query jobs on events/reconnect; no offer is execution permission.

CLI transport named pipe/domain socket uses one newline JSON request/response, same request shape. Role is enforced by transport, never provided by caller. Extension cannot access CLI setup, pairing generation or daemon stop.

Methods:
- `system.status` -> `{destinationId,protocolVersion:'1.0',...}` (transport augments connection info)
- `preview.create` (CLI): `{requestId,title,bodyMarkdown,sourceRef?,platform,assets:[{source,base64,mime}]}`. CLI reads local files; content module provides collection helper. Return Preview.
- `preview.list` -> Preview summaries; `preview.get` `{previewId}` -> full Preview. `preview.show` `{previewId}` -> preview.
- `platforms.list` -> `{platforms:[Account]}`; `account.snapshot` extension `{platforms:[{platform,name,identity,displayName,available,capabilities:['draft','publish'],error?,loginUrl?}]}`. service adds accountRef/instanceId/observedAt; ignore missing identity for writes.
- `publish.create` CLI `{requestId,previewId,accountRef,mode:'draft'|'publish',taxonomy?:object}` -> Job ready + executionKey.
- `jobs.list` -> `{jobs:Job[]}`; `job.get` `{jobId}` -> Job.
- `intent.confirm` extension sidepanel only for `requireConfirmation` awaiting_confirmation jobs `{jobId,intentHash}` -> Job ready + executionKey. Atomic by job irrespective requestId; binds extension instance.
- `job.start` extension `{jobId,executionKey,identity}` -> `{allowed:boolean,job:Job}`; identity must match account, session exact; repeated start returns allowed:false. Permission state persisted first. allowed job includes frozen `delivery` object with title/contentHtml/contentMarkdown/platform/deliveryMode/taxonomy/jobId/clientDeliveryKey=executionKey + account identity.
- `job.block` extension `{jobId,code,message}` -> Job; only before execution; leaves ready unless confirmation invalid.
- `job.stage` extension `{jobId,executionKey,stage,evidence}` -> Job; persists stage evidence scoped to bound instance/session.
- `job.result` extension `{jobId,executionKey,outcome:'drafted'|'published'|'submitted'|'failed'|'outcome_unknown',result?,error?}` -> Job; idempotent receipts, no new side effects. Matching instance may replay saved receipt after reconnect.
- `job.cancel` CLI/extension `{requestId,jobId}` -> Job; prestart cancelled; executing stopRequested.
- `job.retry` CLI `{requestId,jobId,acknowledgeUnknown?:boolean}` -> new Job ready + new executionKey (old preserved).
- `request.status` `{requestId}` -> `{found,response?}` namespace by authenticated clientId.
- `config.get` -> `{revision,previewAutoShow}`; `config.set` `{revision,previewAutoShow}` -> config.

Preview: `{id,previewId,platform,title,bodyMarkdown,contentMarkdown,contentHtml,previewHtml,artifactHash,status:'ready',assets,warnings,createdAt}`. assets contain frozen bytes encoded inline where needed (bounded bundle). Never remote URLs in display HTML without safe freezing.
Job: `{id,jobId,intentId,previewId,platform,title,accountRef,identity,instanceId,mode,taxonomy,intentHash,status,executionKey?,confirmationExpiresAt?,blockedReason?,error?,result?,stages:[],createdAt,updatedAt,stopRequested?}`.

Daemon recover: LocalService marks persisted executing jobs outcome_unknown on startup; no re-execution. On connection loss transport should call service.disconnected(instanceId,sessionId) to park active executing jobs unknown. Data retained by default.

Content module owned separately: packages/application/src/local/content.ts exports `collectContent(filePath, {title?,assetRoot?}) -> {title,bodyMarkdown,sourceRef,assets}` and `preparePreview(input,dataDir) -> Preview-compatible fields (without IDs/times)`. Reuse formatter. Snapshot local and remote images, bounded bytes, reject unauthorized file traversal. Must ensure ready frozen delivery + preview rendering, no later mutable source reads.

Ownership: root owns local ledger/service/tests + integration/docs. daemon agent owns apps/cli frontend/daemon/transport/tests. extension agent owns apps/extension UI/runtime/adapter integration/tests. content agent owns local/content.ts/tests and formatter helper if necessary. packaging agent owns scripts packaging/install + skills/linggo. Coordinate package.json changes; each agent edits only own package.json, root manages root workspace scripts/deps/lockfile.


## Implementation verification

- Local ledger, immutable content preparation, CLI/daemon and paired extension are implemented.
- WS authentication is mutual, domain-separated and binds both nonces/session/instance/protocol. Pair code is never transmitted raw.
- Old standalone HTTP API/worker applications and launch scripts removed. Legacy library/domain tests remain as historical business coverage, not a second runtime.
- Browser UI verified with actual isolated Chromium and controlled account responses; no real platform publication was performed.
- Windows portable package contains Node/runtime dependencies and shared Skill; actual signed ZIP install tested in an isolated long-path directory. Installed CLI generates ready platform previews.
- Linggo service accounts, AI audit/billing, remote transport and new Official execution entry remain deferred, as documented in PRODUCT.md.
