# Self-hosted checklist (M2.5)

## Goal

A stranger can run the Official (WeChat dry-run / stub) path in ~30 minutes.

## Steps

1. Install Node 22+ and enable pnpm (`npm i -g pnpm@9.15.0`).
2. `git clone <this-repo> && cd Linggo`
3. `cp .env.example .env`
4. `pnpm install`
5. `pnpm e2e:stub` — must print `ok: true` and at least one platform post.
6. Optional UI: `pnpm dev:api`, `pnpm dev:worker`, `pnpm dev:web`
7. Optional Docker: `cd deploy && docker compose up --build`

## Backup

- Copy `data/linggo.db` (+ `-wal`/`-shm` if present) and `outbox/`.
- Secrets live in `.env` — back up separately, never commit.

## Support matrix

See [PRODUCT.md](PRODUCT.md). Cloud cookie proxy publishing is out of scope.
