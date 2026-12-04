# Plugin + local Agent v1 implementation plan

Goal: remove the Web product and ship the existing local API/CLI + extension workflow.
Spec: ../specs/2026-12-05-plugin-local-agent-v1-design.md

- [x] Add a discovery regression: default connection must select the API even when an old Web endpoint responds. Run `node --test apps/extension/platforms/shared/linggo-api.test.js` and observe failure.
- [x] Remove `apps/web`, `dev:web`, Vite launch/configuration and Web port permissions. Switch extension defaults and discovery to port 3000; retain explicit user-configured API URLs. Run discovery tests again.
- [x] Keep existing HTTP create/read/update/review interfaces; document exact commands for local Agent editing and publication. Retain SQLite as the publication/version ledger. Remove stale Web-first instructions from active docs and mark historical plans as historical.
- [x] Set root and extension release metadata to 1.0.0, regenerate lockfile, run frozen install, recursive build/test and isolated stub E2E. Verify API editing over HTTP with a temporary database.
Release procedure: after review, package extension, commit, push master and annotated v1.0.0 tag, create GitHub Release and verify remote commit/assets. The published release is the completion record.
