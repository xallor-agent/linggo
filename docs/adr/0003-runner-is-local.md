# ADR 0003 — BestEffort is local (browser extension)

## Status

Accepted (updated 2026-07-12)

## Context

Zhihu / CSDN-class platforms have no partner write API. Publishing needs the user's browser session. Storing those cookies in a cloud vault is unsafe and against product policy.

## Decision

- **Official** platforms: Node `apps/worker` + API credentials.
- **BestEffort** platforms: local **Chrome/Edge extension** (`apps/extension`) claims outbox jobs, calls platform APIs with `credentials: "include"`, reports results to the API.
- No Node Runner; no `ZHIHU_COOKIE` in `.env`.
- Cloud multi-tenant must never hold BestEffort session cookies (`deferred/tenancy` still blocks those keys).

## Consequences

- Day-1 install: load unpacked extension in developer mode (store listing later).
- Web UI shows extension heartbeat status.
- Worker `processQueue` always releases `best_effort` jobs for the extension to claim.
- BestEffort `complete({ ok:false })` / claim prepare failure parks the outbox **`permanent: true`** — no automatic re-claim; Publish Center **手动重试** only ([PRODUCT.md](../PRODUCT.md) Responsibility).
