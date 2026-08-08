# Reference repositories

Read-only clones live under `references/` (gitignored). Product code must **never** import from that directory.

Pin SHAs after first successful `scripts/clone-references.ps1`. Update this table when you re-pin.

## Clone set

| Dir | URL | Default branch | Pin SHA | License (see LICENSE_AUDIT) | Study for | Do not |
|-----|-----|----------------|---------|------------------------------|-----------|--------|
| `ai-auto-publisher` | https://github.com/yupeng0512/ai-auto-publisher | main | `8bb85b4344bc40b68858f6a4fc61cb3dced73e09` | verify on clone | Job status, dedup, retry shapes | Copy as runtime dep without audit |
| `elog` | https://github.com/LetTTGACO/elog | master | `232e201d81892627e9ae56a9062305d615c6c636` | verify on clone | Doc export / front-matter | Treat as live sync engine |
| `wechatsync` | https://github.com/wechatsync/Wechatsync | v2 | `a98e42865387285afcc027c61836488748f3b30f` | GPL-3.0 | Draft API call order, platform quirks | Vendor source into MIT packages |
| `multi-publisher` | https://github.com/xwh5/multi-publisher | main | _(clone when needed)_ | verify | Playwright login/cookie flows | Bundle browser farm in Cloud |
| `openclaw` | https://github.com/openclaw/openclaw | main | _(clone when needed)_ | verify | Notify / channel patterns only | Use as SSOT / cron / state machine |
| `pipepost` | https://github.com/DenSul/pipepost | main | _(clone when needed)_ | verify | Pipeline step naming | Import whole pipeline |

## Copy log

Record each rewrite:

| Date | Source path | Target path | Rewrite? | Attribution |
|------|-------------|-------------|----------|-------------|
| 2026-07-12 | ai-auto-publisher (job/status concepts) | packages/application + packages/queue | rewrite | ideas only |
| 2026-07-12 | wechatsync (behavior) | packages/publisher ZhihuRunnerPublisher | clean-room stub | no GPL source copied |
| 2026-08-03 | wechatsync weixin (inline CSS, strip external links, latex→codecogs, section wrap) | packages/formatter/src/platforms/wechat | clean-room rewrite | no GPL source; no juice dep |
| 2026-08-03 | wechatsync csdn (markdown outputFormat for md editor) | packages/formatter/src/platforms/csdn | clean-room rewrite | preview HTML derived from prepared markdown |
| 2026-08-04 | wechatsync csdn (HMAC sign + saveArticle draft) + community publish fields (status/pubStatus) | apps/extension/platforms/csdn | clean-room rewrite | Draft=`status:2,pubStatus:draft`; publish=`status:0,pubStatus:publish` (same endpoint; upstream Wechatsync adapter hardcodes draft; publish toggle from common CSDN blog tooling / acedata). No GPL source vendored. |
| 2026-08-04 | wechatsync juejin (CSRF + article_draft/create) + community article/publish | apps/extension/platforms/juejin | clean-room rewrite | Upstream draft-only; publish via `content_api/v1/article/publish` from community tooling. No GPL vendored. |
| 2026-08-08 | wechatsync juejin ImageX control flow (gen_token→Apply→TOS CRC32→Commit→get_img_url) + AWS SigV4 / IEEE CRC32 public algos | apps/extension/platforms/media/juejin-imagex/* | clean-room rewrite | Behavior/constants from editor traffic; **no GPL source copied**. Adapter only sets `mediaProviderId`. |
| 2026-08-08 | wechatsync juejin `getCategories` → `tag_api/v1/query_category_briefs` | apps/extension/platforms/juejin/categories.js | clean-room rewrite | Parse `{category_id, category_name}`; Web mapping is paste-ID (T2), list not wired to dropdown yet. |
| 2026-08-04 | wechatsync old JianShuAdapter (notes create/PUT HTML) | apps/extension/platforms/jianshu | clean-room rewrite | v2 private; public old driver is draft-only — no invent publicize API. |
| 2026-08-04 | wechatsync cnblogs draft protocol (XSRF + POST /api/posts markdown) | apps/extension/platforms/cnblogs + packages formatter/publisher | clean-room rewrite | no GPL source |
| 2026-08-06 | wechatsync cnblogs DNR Origin/Referer for i.cnblogs.com write (403 antiforgery) | apps/extension/platforms/shared/transport.js (`cnblogs` TransportSpec) + cnblogs deliver | clean-room rewrite | behavior only; no GPL vendored. Lesson: checkAuth via account HTML ≠ write-ready; platform job error text must stay extension complete SoT. (header-rules.js retired → transport.js) |
| 2026-08-06 | wechatsync cnblogs publish order: DNR → raw XSRF cookie → POST (no api/user gate; no decodeURIComponent) | apps/extension/platforms/cnblogs | clean-room rewrite | Invented `i.cnblogs.com/api/user` deliver preflight removed; deliver must keep `apiUserHits===0`. |
| 2026-08-06 | cnblogs write-ready: shared postDraft + whitelist validation / inconclusive≠可用 | apps/extension/platforms/cnblogs | clean-room | **Superseded 2026-08-08**: interpret still rejects unknown 4xx as `opened`; sidebar maps gray/`unknown` → optimistic ready + PAT（retired「待确认」UI）. HTML hints never sole `opened`; DNR fail-fast. |
| 2026-08-08 | cnblogs: retire sidebar inconclusive/「待确认」; gray write-gate → ready + PAT | apps/extension/platforms/cnblogs + shared/auth-ui | product cleanup | Hard stops only need_blog / need_login / need_reload; deliver remains fail-closed. |
| 2026-08-08 | cnblogs official OpenAPI PAT publish (`i.cnblogs.com/openapi/v1/posts` + Authorization-Type:pat) | apps/extension/platforms/cnblogs/{openapi,pat,delivery}.js | official docs rewrite | Token only in extension storage; no save-time probe posts; Cookie draft path unchanged. |
| 2026-08-04 | xhs login probe (`/api/sns/web/v2/user/me` guest flag) | apps/extension/platforms/xiaohongshu | partial | Deliver not wired: Wechatsync xhs adapter private (ProseMirror + signing); public tools are Playwright/CDP, not thin API transport. |
| 2026-08-03 | wechatsync zhihu (style strip / empty blocks / compactHtml **intent**) | packages/formatter zhihu-html | **partial / incorrect first pass** | First pass used string chunk-split “compact” and claimed alignment; **not** TreeWalker-equivalent. Corrected 2026-08-03 evening: linkedom DOM TreeWalker + empty-block rules in `shared/dom-preprocess.ts`. Mermaid `alt/data-caption="mermaid"` was a product bug (fence lang ≠ caption); fixed to empty. |
| 2026-08-03 | wechatsync content-processor compactHtml / removeEmptyLines / removeEmptyDivs | packages/formatter/src/shared/dom-preprocess.ts | clean-room rewrite (DOM via linkedom) | Same control flow as extension TreeWalker; GPL source not vendored |

## Rules

1. Shallow clone + checkout pinned commit (`powershell -ExecutionPolicy Bypass -File ./scripts/clone-references.ps1`).
2. CI and Docker never `COPY references/`.
3. Deleting `references/` must not break `pnpm build` or M0 stub E2E.
4. **Honest copy log**: do not mark a rewrite as aligned until behavior matches the reference control flow (e.g. DOM TreeWalker ≠ string chunk-split). Prefer community approach over invented shortcuts; record partial/incorrect passes explicitly.
5. Clean-room means MIT-safe reimplementation of **rules**, not “ignore the reference and invent a different algorithm.”

## Upgrade Policy

- **Default**: pins stay frozen.
- **Bump when**: (1) we need a protocol/behavior the pin lacks; (2) security issue; (3) quarterly review says worth it.
- **On bump**: new SHA → re-check LICENSE → update this table → never auto-merge upstream into `packages/`.
