/**
 * Shared platform contracts for the Linggo bridge extension.
 *
 * Agent note: add a new platform by copying `platforms/csdn/index.js`,
 * then register it in `platforms/registry.js` and mirror host_permissions
 * in `manifest.json`. See `apps/extension/AGENTS.md`.
 */

/**
 * @typedef {'browser' | 'server' | 'none'} AuthMode
 *   - browser: extension can probe login via cookies/fetch (`checkAuth`)
 *   - server: credentials live on Linggo API (e.g. WeChat OA)
 *   - none: listed in UI only; no detector yet
 *
 * @typedef {'detect' | 'draft' | 'publish'} PlatformCapability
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
 *
 * @typedef {Object} DeliverJob
 * @property {string} jobId
 * @property {string} outboxId
 * @property {string} platform
 * @property {string} title
 * @property {string} contentHtml
 * @property {string} [contentMarkdown]  CSDN saveArticle.markdowncontent
 * @property {'draft' | 'publish' | string} [deliveryMode]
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
 * @property {() => Promise<boolean>} [ensureTransport]  DNR / platform transport hooks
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
 * @property {string} [note]
 *
 * @typedef {Object} UiPlatformState
 * @property {UiAuthKind} kind
 * @property {string} [detail]
 * @property {string} [error]
 * @property {string} [actionUrl]
 * @property {string} [actionLabel]
 * @property {'blog' | 'confirm' | 'reload'} [setupKind]  Subtype when kind=need_setup
 */

export {};
