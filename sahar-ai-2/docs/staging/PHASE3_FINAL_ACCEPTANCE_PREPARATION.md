# SAHAR AI 2.0 — Phase 3 Final Acceptance Preparation

> **Scope:** Strictly inside `/sahar-ai-2/` (isolated from SAHAR.UZ production and host environments).  
> **Target Environment (Planned, NOT Provisioned):** `sahar-ai-2-staging` · `europe-west1` · `ON-DEMAND` · `gemini-embedding-001` (`1536` dims) · `$150/mo` budget alert.  
> **Phase Status:** Code-level pre-acceptance gates **PASS** · Live cloud acceptance **BLOCKED — NOT EXECUTED** (no resources provisioned).  
> **Explicit Boundary:** Phase 3 Live Acceptance is **NOT claimed**. Phase 4 and MCP have **NOT** been started. SAHAR.UZ production has **NOT** been accessed or modified.

---

## 1. Gate Status Summary

| Gate | Status | Evidence / Result |
| --- | --- | --- |
| Phase 3 Security & Data Integrity Remediation | `PASS` | Implemented across API, DB migration `0003`, Terraform, Cloud Run YAML, Dockerfile, and staging runbooks. |
| SSRF Socket-Level DNS Pinning & TLS Verification | `PASS` | `services/api/src/lib/urlGuard.ts` pins resolved IPs at socket level (`agent: false`, `createPinnedLookup`), verifies connected remote IP before sending HTTP bytes, enforces `rejectUnauthorized: true` + explicit SNI/hostname verification, blocks IPv4-mapped IPv6 & NAT64 (`64:ff9b::/96`, `64:ff9b:1::/48`), re-validates/re-pins every redirect (max 3, cross-origin blocked). All outbound custom provider calls routed through `ssrfSafeFetch` (`anthropicAdapter.ts`, `openAiCompatibleAdapter.ts`, `registry.ts`). |
| Migration `0003` Consistency vs `schema.ts` & `0000`–`0002` | `PASS` | See Section 2 matrix. Forward-only; `0000`–`0002` untouched. |
| Strict Staging/Prod Startup Config & Fail-Closed Behavior | `PASS` | See Section 3 matrix. Verified by `tests/phase3_remediation.test.ts` and `tests/ssrf_socket_pinning.test.ts`. |
| TypeScript Typecheck (`contracts`, `api`, `web`) | `PASS` | `npm --prefix sahar-ai-2 run typecheck` — exit `0`, 0 errors. |
| API Test Suite (6 test files) | `PASS` | `npm --prefix sahar-ai-2 run test --workspace @sahar-ai/api` — **46/46 passed, 0 failed, 0 skipped**. |
| Full Monorepo Build (`contracts`, `api`, `web`) | `PASS` | `npm --prefix sahar-ai-2 run build` — exit `0` (`apps/web/dist/` built cleanly; non-blocking Vite >500 kB chunk warning noted). |
| Security Isolation Check | `PASS` | `node sahar-ai-2/scripts/staging/check-security-isolation.mjs` — clean (zero hardcoded keys, zero `rejectUnauthorized: false`, zero SAHAR.UZ refs, zero SA JSON/PEM/tfstate, Cloud Run staging YAML compliant). |
| Staging Env Template Validation | `PASS` | `node sahar-ai-2/scripts/staging/validate-env.mjs --template sahar-ai-2/.env.staging.example` — **64 keys checked**. |
| Post-Build Frontend Bundle Secret Scan | `PASS` | Clean grep scan across freshly built `sahar-ai-2/apps/web/dist/` (zero API keys, private keys, secret names, or SAHAR.UZ refs). |
| Live Health-Check Script Syntax | `PASS` | `bash -n sahar-ai-2/scripts/staging/live-health-check.sh` — exit `0`. |
| Terraform Static Validation | `PASS` | `node sahar-ai-2/scripts/staging/validate-terraform-static.mjs` — **58/58 static checks passed**. |
| Official Terraform Validation (`terraform init/validate`) | `SKIPPED` | `terraform` and `tofu` CLIs are absent in this container. Must run on operator workstation before apply. |
| Docker Image Build (`docker build`) | `SKIPPED` | `docker` CLI is absent in this container. Must run on operator workstation or Cloud Build before staging deploy. |
| Staging Runbooks, Backup/Restore, Rollback & Checklist | `PASS` | All 4 runbooks verified (`DATABASE_MIGRATION_BACKUP_RECOVERY.md`, `DEPLOYMENT_AND_ENV_RUNBOOK.md`, `COST_CONTROLS_AND_OPERATIONS.md`, `PHASE3_LIVE_ACCEPTANCE_CHECKLIST.md`). Fixed stale `0000 -> 0001 -> 0002` reference in Checklist Check #1 to include `0003`. |
| Live Staging Acceptance (12 Checks + `live-health-check.sh`) | `BLOCKED` | **NOT EXECUTED.** No `sahar-ai-2-staging` cloud resources, Firebase project, secrets, or `gcloud`/`psql`/`redis-cli`/`clamd` CLIs exist here. |

---

## 2. Migration `0003` Consistency Matrix

Verified `services/api/src/db/migrations/0003_phase3_security_remediation.sql` against `services/api/src/db/schema.ts` and `0000`–`0002`:

| Object / Change | Migration `0003` | Drizzle `schema.ts` | Status |
| --- | --- | --- | --- |
| Historical migrations `0000`–`0002` | Unmodified (forward-only remediation) | Reconciled | `PASS` |
| `memories_confidence_range_check` | `CHECK (confidence >= 0 AND confidence <= 1)` | Matches (`schema.ts:468`) | `PASS` |
| `memories_importance_range_check` | `CHECK (importance >= 0 AND importance <= 1)` | Matches (`schema.ts:469`) | `PASS` |
| `uq_messages_conv_seq_ver` | `UNIQUE INDEX` on `(conversation_id, sequence_no, version)` (replaces `idx_messages_conv_seq`) | Matches (`schema.ts:231`) | `PASS` |
| `uq_messages_root_ver` | `UNIQUE INDEX` on `(root_message_id, version) WHERE root_message_id IS NOT NULL` (replaces `idx_messages_root_ver`) | Matches (`schema.ts:232–234`) | `PASS` |
| `trg_audit_logs_no_update_delete` / `prevent_audit_log_mutation()` | `BEFORE UPDATE OR DELETE ON audit_logs` enforcing append-only immutability at DB layer | SQL-only (triggers are not natively modeled in Drizzle `schema.ts`) | `PASS` |
| Duplicate pre-check & transaction safety | Wrapped in transaction by `migrate.ts` | N/A | `PASS` |
| Runtime DB user least-privilege grant | Runbook explicitly runs `REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM sahar_ai_app;` | Documented in `DATABASE_MIGRATION_BACKUP_RECOVERY.md` & Checklist #1 | `PASS` |

---

## 3. Strict Startup Configuration & Fail-Closed Matrix

| Control | Behavior | Verification |
| --- | --- | --- |
| Staging/Prod startup guard (`assertStagingProdSecurityConfig`) | Rejects boot when `FIREBASE_PROJECT_ID`, `VAULT_MASTER_KEY`, SQL credentials, Redis TLS + CA PEM, GCS bucket, ClamAV TCP host/port, Gemini embedding provider/`1536` dims, or `AI_ALLOW_PRIVATE_URLS=false` are missing/invalid. | `PASS` (unit-tested in `tests/phase3_remediation.test.ts`) |
| Auth middleware (`auth.ts`) | Calls Firebase `verifyIdToken(token, true)` (`checkRevoked: true`); fails closed (`503`) if DB/role lookup unavailable. | `PASS` (unit-tested; live check `BLOCKED`) |
| Secret Vault (`SecretVaultService`) | Fails closed (`503`) when DB unavailable; `POST /api/v1/providers/vault/rotate` intentionally returns `501 UNSUPPORTED_OPERATION` so master keys are never transmitted in HTTP bodies. | `PASS` (unit-tested + documented in `DEPLOYMENT_AND_ENV_RUNBOOK.md`) |
| Rate limiter (`rateLimit.ts`) | Atomic Redis Lua script; fails closed (`503`) in strict envs when Redis is unreachable. | `PASS` (unit-tested) |
| Malware scanner (`ClamdMalwareScanner`) | TCP `INSTREAM` protocol; fails closed (`503`) when `clamd` is unreachable or returns errors; never falls back to signature-only in staging/prod. | `PASS` (unit-tested; live check `BLOCKED`) |
| Redis TLS (`redis.ts`) | Enforces `rejectUnauthorized: true` with strict Memorystore CA PEM validation and dual-CA bundle support for zero-downtime rotation. | `PASS` (unit-tested; live negative test `BLOCKED`) |
| SSRF outbound networking (`urlGuard.ts`) | Socket-level DNS pinning, pre-send peer IP verification, strict TLS + SNI + hostname check, private/loopback/link-local/multicast/reserved/IPv4-mapped IPv6/NAT64 blocking, per-hop redirect re-validation & pinning. | `PASS` (`tests/ssrf_socket_pinning.test.ts`) |
| Non-idempotent tool execution | No automatic retry or silent fallback. | `PASS` |
| Safety flags | `SAHAR_UZ_ENABLE_WRITES=false`, `MCP_ALLOW_STDIO=false`, `AI_ALLOW_PRIVATE_URLS=false`, `REDIS_TLS=true`, `ATTACHMENT_STORAGE_BACKEND=gcs`, `MALWARE_SCANNER_MODE=clamd`. | `PASS` (env template + isolation scan) |

---

## 4. Runbooks, Backup/Restore, Rollback & Checklist Verification

| Document | Verification Notes |
| --- | --- |
| `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md` | Covers mandatory pre-migration snapshot, `0000` → `0001` → `0002` → `0003` execution order, verification queries (including `memories_confidence_range_check`, `memories_importance_range_check`, `uq_messages_conv_seq_ver`, `uq_messages_root_ver`, `trg_audit_logs_no_update_delete`), least-privilege `sahar_ai_app` grants with `REVOKE` on `audit_logs`, PITR restore, 7-day GCS soft-delete restore, traffic rollback, and teardown. |
| `docs/staging/DEPLOYMENT_AND_ENV_RUNBOOK.md` | Covers `sahar-ai-2-staging` project isolation guard, tfstate bucket, out-of-band Secret Manager creation (no secrets in shell history/Terraform state), zero-downtime Redis dual-CA rotation, `VAULT_MASTER_KEY` rotation (`501` HTTP endpoint note), out-of-band Firebase Google IdP option, 3 test users, `roles/firebaseauth.viewer`, `0000`–`0003` migration step, non-public `cloud_run_invoker_members`, and `live-health-check.sh --execute`. |
| `docs/staging/COST_CONTROLS_AND_OPERATIONS.md` | Documents `ON-DEMAND` mode, Direct VPC Egress savings, Cloud NAT data charge, `$150/mo` budget alert (`projects/<number>`, alerts only — does not auto-stop spend), short pause vs extended idle (deleting Redis), safe restart/recreate (new Redis IP/AUTH/CA), and overrun response. |
| `docs/staging/PHASE3_LIVE_ACCEPTANCE_CHECKLIST.md` | **Updated in this gate closure:** Check #1 now references `migrations 0000 -> 0001 -> 0002 -> 0003`, `memories_confidence_range_check`, `memories_importance_range_check`, `uq_messages_conv_seq_ver`, `uq_messages_root_ver`, `trg_audit_logs_no_update_delete`, and `REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM sahar_ai_app`. All 12 checks remain `PENDING` / `BLOCKED — NOT EXECUTED`. |

---

## 5. Exact Remaining Blockers

1. **Absent container CLIs:** `docker`, `terraform`, `tofu`, `gcloud`, `psql`, `redis-cli`, and `clamd` are not installed in this environment, so official `terraform validate` and `docker build` could not run here (`SKIPPED`).
2. **Unprovisioned staging infrastructure:** No `sahar-ai-2-staging` GCP/Firebase project, VPC/Direct VPC Egress/Cloud NAT, Cloud SQL PostgreSQL 16 + `pgvector`, Memorystore Redis 7 + TLS CA, private GCS bucket, private ClamAV GCE VM, Artifact Registry repository, or Cloud Run v2 service exists yet.
3. **No live staging secrets/keys:** No staging `SQL_ADMIN_PASSWORD`, `SQL_PASSWORD`, `REDIS_PASSWORD`, `REDIS_TLS_CA_CERT_PEM`, `VAULT_MASTER_KEY`, or dedicated `EMBEDDING_API_KEY` secret versions have been created.
4. **Live acceptance unexecuted:** All 12 checks in `PHASE3_LIVE_ACCEPTANCE_CHECKLIST.md` and `live-health-check.sh --execute` require the live `sahar-ai-2-staging` environment.

### Non-Blocking Advisory
- Vite emits a chunk-size advisory (>500 kB) during `apps/web` build; does not block compilation or Phase 3 acceptance.

---

## 6. Minimum Ordered Steps to Obtain Phase 3 Live Acceptance

1. **Workstation validation:** Run `terraform init -backend=false && terraform validate` inside `sahar-ai-2/infra/terraform/` and `docker build` for `services/api` (or via Cloud Build).
2. **Approve & provision core infra:** Create `sahar-ai-2-staging` in `europe-west1` (isolated billing/budget `$150/mo`), create versioned `gs://sahar-ai-2-staging-tfstate`, fill local `staging.tfvars` (`enable_cloud_run_service = false`), and apply core Terraform.
3. **Populate Secret Manager out-of-band:** Store `SQL_ADMIN_PASSWORD`, `SQL_PASSWORD` (`sahar_ai_app`), `REDIS_PASSWORD`, `REDIS_TLS_CA_CERT_PEM`, `VAULT_MASTER_KEY`, and dedicated staging `EMBEDDING_API_KEY`.
4. **Build & push API image:** Push `@sahar-ai/api` image to `europe-west1-docker.pkg.dev/sahar-ai-2-staging/sahar-ai-2/api:<TAG>`.
5. **Backup & migrate database:** Create a pre-migration Cloud SQL backup, execute migrations `0000` → `0001` → `0002` → `0003`, run post-migration SQL checks, and apply least-privilege `sahar_ai_app` grants including `REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM sahar_ai_app;`.
6. **Configure Firebase staging Auth:** Verify Email/Password enabled (and enable Google IdP out-of-band if needed), register the staging web app, and create isolated `USER_A`, `USER_B`, and `SUPER_ADMIN` accounts.
7. **Deploy Cloud Run staging API:** Set `enable_cloud_run_service = true`, pin explicit non-public `cloud_run_invoker_members`, and apply Terraform (or deploy `infra/cloudrun/service.staging.yaml`).
8. **Execute live acceptance:** Run `bash sahar-ai-2/scripts/staging/live-health-check.sh --execute --base-url <URL>`, record `PASS` with non-secret evidence for all 12 checks in `PHASE3_LIVE_ACCEPTANCE_CHECKLIST.md` (including negative Redis TLS CA test, EICAR + ClamAV-down `503` fail-closed test, revoked token rejection, cross-user isolation, and `audit_logs` immutability), and perform the `ON-DEMAND` idle pause drill.
