# License Audit

Audit date: 2026-07-12. Re-check before shipping Cloud SaaS or redistributing binaries.

## Product license

| Item | Choice |
|------|--------|
| linggo source (this repo) | MIT (see root `LICENSE`) |
| Branding | Do not use OpenClaw / Wechatsync names in product/package names |
| Local DB | Node.js built-in `node:sqlite` (no native compile) |

## Reference / dependency matrix

| Project | Repo | License (as of audit) | Commercial SaaS | Link into closed core? | linggo policy |
|---------|------|----------------------|-----------------|------------------------|------------------|
| OpenClaw | https://github.com/openclaw/openclaw | Verify on clone | Usually OK if MIT | Only via optional `agent-bridge` | Optional notify; not SSOT |
| Wechatsync | https://github.com/wechatsync/Wechatsync | **GPL-3.0** (confirmed in clone) | Copyleft | **No** | Behavior reference only; clean-room adapters |
| Elog | https://github.com/LetTTGACO/elog | **MIT** (confirmed in clone) | OK | OK as dep or rewrite | Prefer rewrite into `ingest` |
| ai-auto-publisher | https://github.com/yupeng0512/ai-auto-publisher | No LICENSE file in shallow clone — treat as unknown until clarified | Hold | Hold | Study patterns only; rewrite |
| multi-publisher | https://github.com/xwh5/multi-publisher | Verify on clone | Depends | Depends | BestEffort reference for M2 |
| PipePost | https://github.com/DenSul/pipepost | Verify on clone | Depends | Depends | Pipeline naming only |

## Rules

1. Run `scripts/clone-references.ps1` then open each upstream `LICENSE` and update this table if drift.
2. **GPL-3.0 code must not be vendored into MIT-licensed packages** that ship as the commercial core.
3. BestEffort publishers that learn from Wechatsync must be **clean-room / protocol-level** rewrites under MIT, or live in a separately licensed process.
4. Prefer npm dependencies with OSI licenses over copying files.
5. Attribution for verbatim MIT copies goes in `docs/REFERENCES.md`.

## Runtime dependencies

| Package | Typical license | Notes |
|---------|-----------------|-------|
| hono | MIT | API |
| vite | MIT | Review web |
| node:sqlite | Node.js | Built-in DB |

## Sign-off

- [x] `references/wechatsync` LICENSE read (GPL-3.0)
- [x] `references/elog` LICENSE read (MIT)
- [x] `references/ai-auto-publisher` — no root LICENSE; do not vendor
- [x] No GPL source under `packages/` or `apps/`
- [x] Docker image does not COPY `references/`
