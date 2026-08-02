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
| 2026-07-12 | wechatsync (zhihu draft API order + extension session model) | apps/extension + packages/publisher/src/zhihu.ts | clean-room rewrite | no GPL source; Node cookie path removed |

## Rules

1. Shallow clone + checkout pinned commit (`powershell -ExecutionPolicy Bypass -File ./scripts/clone-references.ps1`).
2. CI and Docker never `COPY references/`.
3. Deleting `references/` must not break `pnpm build` or M0 stub E2E.

## Upgrade Policy

- **Default**: pins stay frozen.
- **Bump when**: (1) we need a protocol/behavior the pin lacks; (2) security issue; (3) quarterly review says worth it.
- **On bump**: new SHA → re-check LICENSE → update this table → never auto-merge upstream into `packages/`.
