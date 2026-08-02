# Tenancy / billing (M3)

> **Status:** deferred. Implementation lives in `deferred/tenancy` (not in the pnpm workspace).  
> Wire after R1/R2 — personal 真发 does not need it.

## M3a — Isolation

- Every row already carries `tenant_id` (see `@linggo/db` schema).
- Swap `EnvCredentialStore` → `EncryptedCredentialStore` from deferred `@linggo/tenancy`.
- Cloud workers are Official-only; BestEffort runs in the local browser extension (`apps/extension`).
- Target: one worker pool per tenant or strict tenant filter on every query (Postgres).

## M3b — Billing

- `UsageMeter` records `llm_tokens` and `official_publish`.
- Wire `assertCanPublish` before Official publisher submit.
- Replace in-memory meter with Postgres ledger + Stripe/Lemon later.

## M3c — Review hardening

- Platform preview from `PlatformFormatter` output
- Scheduled publish (`outbox.available_at`)
- Audit export of `review_decisions` + `platform_posts`

## Hard rules

- Never store `ZHIHU_COOKIE` / XHS / CSDN cookies in cloud KMS vault (`assertOfficialOnlyCredential`).
- BestEffort remains local Runner only.
