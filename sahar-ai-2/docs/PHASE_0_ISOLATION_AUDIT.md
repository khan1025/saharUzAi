# Phase 0 — Isolation Audit

**Date:** 2026-12-20  
**Scope:** Read-only inspection of the existing workspace (`/`) and creation of isolated foundation (`/sahar-ai-2/`).

## 1. Existing SAHAR.UZ Inventory (Read-Only, Unchanged)
- Monolithic Express/Vite entrypoint: `/server.ts`
- Existing embedded AI modules: `/src/server/saharAi*.ts`, `/src/server/jarvis*.ts`
- Existing runtime storage: `/data/sahar_central_db.json`, `/data/sahar_ai_conversations.json`, Firestore config (`/firebase-applet-config.json`, `/firestore.rules`)
- Existing deployment configs: `/Dockerfile`, `/docker-compose.yml`, `/ecosystem.config.cjs`, `/nginx/`, `/systemd/`

## 2. Hard Isolation Boundaries Enforced
| Boundary | Status | Enforcement |
|---|---|---|
| Source code | PASS | All SAHAR AI 2.0 code resides strictly under `/sahar-ai-2/` |
| Package dependencies | PASS | Separate `package.json` workspaces; root `package.json` untouched |
| Database | PASS | Dedicated PostgreSQL 16 + `pgvector` schema (`infra/db/init.sql`); zero direct access to SAHAR.UZ DB or JSON store |
| Cache / Queues | PASS | Dedicated Redis 7 container on port `6380` with isolated volume |
| Network / Ports | PASS | Isolated Docker bridge network (`sahar_ai_2_isolated_net`); ports `4100`, `5175`, `5433`, `6380` |
| Secrets / Vault | PASS | Dedicated `.env.example`; envelope-encrypted Vault (`VAULT_MASTER_KEY` / Cloud KMS) |
| Legacy AI code | PASS | Zero imports or reuse of `/src/server/saharAi*.ts` or `/src/server/jarvis*.ts` |
| Production deploy | PASS | No deployment executed; `infra/cloudrun/service.yaml` is a template only |
| AI self-approval | PASS | Enforced at DB constraint level (`CHECK (status IN ('pending','expired') OR decided_by_user IS NOT NULL)`) |

## 3. Verification Check
- Run `git status` (or compare timestamps/hashes) at the end of Phase 0 to confirm zero existing SAHAR.UZ files were modified by Phase 0 work.
- All Phase 0 edits are strictly inside `/sahar-ai-2/`.
