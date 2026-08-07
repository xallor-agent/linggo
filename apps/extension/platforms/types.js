/**
 * Shared platform contracts for the Linggo bridge extension.
 *
 * Agent note: add a new platform by copying a thin adapter (e.g. `platforms/juejin/index.js`),
 * declare `transportSpecId` / `mediaProviderId` when needed, register in `platforms/registry.js`,
 * and mirror host_permissions in `manifest.json`. See `apps/extension/AGENTS.md` and
 * `docs/plans/platform-adapter-runtime.md`.
 */

/**
 * @typedef {'browser' | 'server' | 'none'} AuthMode
 *   - browser: extension can probe login via cookies/fetch (`checkAuth`)
 *   - server: credentials live on Linggo API (e.g. WeChat OA)
 *   - none: listed in UI only; no detector yet
 *
 * @typedef {'detect' | 'draft' | 'publish'} PlatformCapability
 *
 * @typedef {Object} PlatformFeatures
 * @property {boolean} detect
 * @property {boolean} draft
 * @property {boolean} publish
 * @property {boolean} mediaUpload   true when browser-side MediaProvider is wired (or interim override)
 * @property {boolean} taxonomy      true when deliver consumes job.taxonomy (not “can list”)
 *
 * @typedef {'ok' | 'need_login' | 'need_setup' | 'server' | 'unchecked' | 'checking'} UiAuthKind
 *
 * @typedef {Object} AuthResult
 * @property {boolean} ok
 * @property {string} [name]
 * @property {string} [id]
 * @property {string} [error]
 * @property {'need_blog' | 'inconclusive' | 'need_reload'} [code]
 *   need_blog = blog not opened; inconclusive = write probe unknown;
 *   need_reload = extension transport (e.g. DNR) not ready
 * @property {string} [setupUrl]    「去开通 / 打开后台 / 打开扩展页」target
 *
 * @typedef {Object} DeliverResult
 * @property {string} externalId
 * @property {string} [draftUrl]
 * @property {string} [articleUrl]
 * @property {boolean} [published]
 * @property {string[]} [warnings]  non-fatal (e.g. media soft-fail); surfaced via complete note
 *
 * @typedef {Object} DeliveryTaxonomy
 * @property {string} [categoryId]
 * @property {string[]} [tagIds]
 * @property {string[]} [columnIds]
 * @property {Record<string, unknown>} [extra]
 *
 * @typedef {Object} DeliverJob
 * @property {string} jobId
 * @property {string} outboxId
 * @property {string} platform
 * @property {string} title
 * @property {string} contentHtml
 * @property {string} [contentMarkdown]  CSDN saveArticle.markdowncontent / juejin mark_content
 * @property {'draft' | 'publish' | string} [deliveryMode]
 * @property {string} [clientDeliveryKey]  claim/outbox key for idempotency tests / future dedupe
 * @property {DeliveryTaxonomy} [taxonomy]  pre-resolved by application; adapter must not list/resolve projects
 *
 * @typedef {Object} PlatformAdapter
 * @property {string} id                 Stable id (matches Linggo PlatformId)
 * @property {string} name               UI label
 * @property {string} color              Avatar chip
 * @property {string} loginUrl           「去登录」target
 * @property {AuthMode} authMode
 * @property {PlatformCapability[]} capabilities
 * @property {string[]} hostPermissions  Documented for agents; must match manifest
 * @property {string} [note]             Extra UI hint (server platforms)
 * @property {string} [transportSpecId]  declarative DNR spec in shared/transport.js
 * @property {string} [mediaProviderId]  browser MediaProvider id in platforms/media/
 * @property {Partial<PlatformFeatures>} [features]  overrides merged onto capability-derived features
 * @property {() => Promise<boolean>} [ensureTransport]  optional; prefer transportSpecId
 * @property {() => Promise<AuthResult>} [checkAuth]
 * @property {(job: DeliverJob) => Promise<DeliverResult>} [deliver]
 *
 * @typedef {Object} UiPlatformMeta
 * @property {string} id
 * @property {string} name
 * @property {string} color
 * @property {string} loginUrl
 * @property {AuthMode} authMode
 * @property {PlatformCapability[]} capabilities
 * @property {PlatformFeatures} [features]
 * @property {string} [note]
 *
 * @typedef {Object} UiPlatformState
 * @property {UiAuthKind} kind
 * @property {string} [detail]
 * @property {string} [error]
 * @property {string} [actionUrl]
 * @property {string} [actionLabel]
 * @property {'blog' | 'confirm' | 'reload'} [setupKind]  Subtype when kind=need_setup
 *
 * @typedef {Object} MediaProvider
 * @property {string} id
 * @property {(input: { markdown?: string, html?: string }) => Promise<{ markdown?: string, html?: string, warnings?: string[] }>} materialize
 *   Soft-fail contract: upload errors → warnings + keep original src (never abort article).
 *   Process markdown and/or html as needed; unused fields pass through.
 *   Adapters call `applyMediaProvider(mediaProviderId, input)` — do not inline OBS/ImageX/AWS.
 *   Image scan/replace loops must use `media/rewrite.js` (not copy-pasted per platform).
 */

export {};
