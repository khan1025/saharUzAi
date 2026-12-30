# SAHAR AI 2.0 — Phase 6 Staging Readiness Checklist

**Document Status:** Actionable Release-Gate Checklist (**Planning / Verification Tracking ONLY**)  
**Rule:** Leave unexecuted live items marked `PENDING` or `NOT STARTED`. Mark `DONE` only with verifiable evidence (no secrets or production data in evidence).

---

## Gate A — Offline Code & Documentation Readiness

| # | Check | Status | Evidence / Reference |
|---|---|---|---|
| `A-01` | Phase 6.0–6.7 implementation complete & isolated in `/sahar-ai-2/` | `DONE` | `PHASE6_FINAL_REMEDIATION_REPORT.md` |
| `A-02` | All 8 audit findings (`DEF-01`–`DEF-08`) remediated offline | `DONE` | `161/161` API tests PASS (Fast Track baseline) |
| `A-03` | Workspace `typecheck` & Vite `build` passing (`0` errors) | `DONE` | `PHASE6_FINAL_REMEDIATION_REPORT.md` & Fast Track run (`707.47 kB` / `185.48 kB` gzip) |
| `A-04` | Security isolation scan, secret scan (`0` hits), static TF check (`71/71`), env validation (`69` keys) | `DONE` | Verified offline via `scripts/staging/*.mjs` |
| `A-05` | Historical migrations `0000`–`0012` byte-for-byte unchanged; `0013` drafted (`717 B`) | `DONE` | `PHASE6_MIGRATION_ROLLOUT_PLAN.md` (14 files intact, unapplied) |
| `A-06` | `Dockerfile` copies migrations to `./services/api/dist/src/db/migrations` (`DEF-04`) | `DONE` *(static)* | Verified in `Dockerfile`; container build itself still `PENDING` |
| `A-07` | Staging architecture, migration plan, test plan, runbook, cost estimate, report & `operator-launch.sh` created | `DONE` | `docs/phase6/PHASE6_STAGING_*.md` & `scripts/staging/operator-launch.sh` |

---

## Gate B — Pre-Provisioning Configuration Drift Fixes *(Before `terraform apply`)*

| # | Check | Status | Reference / Owner |
|---|---|---|---|
| `B-01` | Add `ANALYTICS_PSEUDONYM_SECRET` to `infra/terraform/secrets.tf`, `service.staging.yaml`, `.env.staging.example`, and Cloud Run env binding (`D-1`) | `DONE` *(local)* | Verified by `validate-env.mjs` & `validate-terraform-static.mjs` |
| `B-02` | Explicitly pin `MCP_EXTERNAL_EXECUTION_ENABLED=false`, `AGENT_SCHEDULER_ENABLED=false`, `WORKFLOW_TRIGGERS_ENABLED=false`, `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false` in TF/YAML/env templates (`D-2`) | `DONE` *(local)* | Verified by `validate-env.mjs` & `validate-terraform-static.mjs` |
| `B-03` | Update stale Phase 3 metadata/comments (`health.ts`, `index.ts`, `admin.ts`, `versions.tf`, `iam.tf`, `service.staging.yaml`, `docker-compose.yml`, `live-health-check.sh`) & `sahar_ai_2_staging` doc typos (`D-3`) | `DONE` *(local)* | Completed & verified offline |
| `B-04` | `resolveMigrationSqlConfig()` maps `SQL_ADMIN_USER`/`SQL_ADMIN_PASSWORD` (fallback `SQL_USER`/`SQL_PASSWORD`) + `cloudrun_migrate_job.tf` (`D-4`) | `DONE` *(local)* | Unit-tested in `phase6_final_remediation.test.ts` |
| `B-05` | Create private versioned GCS tfstate bucket (`sahar-ai-2-staging-tfstate`) and enable backend in `versions.tf` (`D-5`) | `PENDING` | Requires operator workstation `gcloud` (`operator-launch.sh --step bootstrap`) |
| `B-06` | Add opt-in Cloud Monitoring uptime check & alert policies (`infra/terraform/monitoring.tf`) + Firebase Hosting deploy step (`D-6`) | `DONE` *(local TF)* | Live apply pending Gate C |
| `B-07` | Create non-destructive Cloud SQL backup restore verification script in `scripts/staging/` (`D-7`) | `DONE` *(local script)* | `scripts/staging/verify-db-restore.sh` (dry-run default, live drill pending `F-06`) |
| `B-08` | Obtain explicit written approval for staging cost scenario (`Minimal` vs `Recommended`) & billing account budget | `PENDING` | `PHASE6_STAGING_COST_ESTIMATE.md` |

---

## Gate C — Isolated Staging Infrastructure Provisioning *(Requires Separate Authorization)*

| # | Check | Status | Notes |
|---|---|---|---|
| `C-01` | Dedicated GCP project `sahar-ai-2-staging` created & verified isolated from SAHAR.UZ prod | `NOT STARTED` | Never reuse prod project |
| `C-02` | `terraform init` / `plan` reviewed & approved (zero prod resources in plan) | `NOT STARTED` | `terraform` binary absent in offline container |
| `C-03` | Required 16 GCP APIs enabled (`infra/terraform/apis.tf`) | `NOT STARTED` | — |
| `C-04` | VPC, Direct VPC Egress subnet (`10.40.0.0/26`), ClamAV subnet (`10.40.1.0/28`), Cloud NAT, PSA `/20` created | `NOT STARTED` | — |
| `C-05` | Cloud SQL PG 16 (`db-custom-1-3840`, private IP only, `ENCRYPTED_ONLY`, `max_connections=50`, PITR 7d, deletion protection) running | `NOT STARTED` | — |
| `C-06` | Memorystore Redis 7 Basic 1 GB (AUTH + `SERVER_AUTHENTICATION` TLS) running | `NOT STARTED` | — |
| `C-07` | Private GCS bucket (`uniform_bucket_level_access`, PAP enforced, 7d soft delete) created | `NOT STARTED` | — |
| `C-08` | GCE ClamAV VM (`e2-medium`, no external IP, TCP `3310` from `10.40.0.0/26` only, IAP SSH only) running & `freshclam` current | `NOT STARTED` | — |
| `C-09` | Dedicated least-privilege SAs (`runner`, `migrator`, `clamav-vm`) & Firebase Auth staging project configured | `NOT STARTED` | — |
| `C-10` | Billing budget alert (`$150/mo`, alert-only) enabled (`enable_budget_resource=true`) | `NOT STARTED` | — |
| `C-11` | Container image built from `Dockerfile`, scanned, and pushed to Artifact Registry | `NOT STARTED` | Verify migrations copied inside image |

---

## Gate D — Secrets & Database Role Setup *(Staging-Only, Zero Prod Credentials)*

| # | Check | Status | Notes |
|---|---|---|---|
| `D-01` | Secret Manager versions populated: `SQL_PASSWORD`, `SQL_ADMIN_PASSWORD`, `REDIS_PASSWORD`, `REDIS_TLS_CA_CERT_PEM`, `VAULT_MASTER_KEY`, `EMBEDDING_API_KEY`, `ANALYTICS_PSEUDONYM_SECRET` | `NOT STARTED` | Optional LLM keys populated only if testing |
| `D-02` | Hard spend caps set in staging AI provider consoles | `NOT STARTED` | — |
| `D-03` | Zero production keys, tokens, or `VAULT_MASTER_KEY` reused | `NOT STARTED` | Verify with owner |
| `D-04` | DB admin/migration role & least-privilege `sahar_ai_app` runtime role created outside Terraform | `NOT STARTED` | `REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs` |

---

## Gate E — Controlled Migration Rollout (`0000`–`0013`) *(Separate Explicit Authorization)*

| # | Check | Status | Notes |
|---|---|---|---|
| `E-01` | Target DB identity verified (`sahar-ai-2-staging-pg16` / `sahar_ai_2_staging`, NOT prod) | `NOT STARTED` | Step 1–2 of `PHASE6_MIGRATION_ROLLOUT_PLAN.md` |
| `E-02` | Pre-migration on-demand Cloud SQL backup taken & status = `SUCCESSFUL` | `NOT STARTED` | Step 3–4 |
| `E-03` | Current `schema_migrations` state recorded & local SHA-256 checksums matched | `NOT STARTED` | Step 5–6 |
| `E-04` | Separate explicit human authorization obtained for migration apply | `NOT STARTED` | Step 7 |
| `E-05` | Migrations `0000`–`0013` applied cleanly in strict order (exit code `0`) | `NOT STARTED` | Step 8 |
| `E-06` | `61` tables, `vector` + `pgcrypto` extensions, `usage_events.tenant_id`, 15 immutable triggers, and `sahar_ai_app` grants verified | `NOT STARTED` | Step 9 |
| `E-07` | API deployed & `live-health-check.sh --execute` passed (`200` on `/healthz`, `/readyz`, `401` on protected routes) | `NOT STARTED` | Step 10 |

---

## Gate F — Live Acceptance, Security & Observability Sign-Off

| # | Check | Status | Reference |
|---|---|---|---|
| `F-01` | Infrastructure tests `INF-01` – `INF-06` all `PASS` | `NOT STARTED` | `PHASE6_LIVE_ACCEPTANCE_TEST_PLAN.md` |
| `F-02` | Phase 3 live acceptance tests `P3-01` – `P3-07` all `PASS` (incl. `PHASE3_LIVE_ACCEPTANCE_CHECKLIST.md` 12/12) | `BLOCKED` | Blocked on infrastructure provisioning |
| `F-03` | Phase 6 cross-module live tests `P6-01` – `P6-11` all `PASS` | `NOT STARTED` | Includes atomic rollback, `>50` rows analytics, HMAC stability |
| `F-04` | Security tests `SEC-01` – `SEC-08` all `PASS` | `NOT STARTED` | Release-blocking gate |
| `F-05` | Core Monitoring uptime checks & alert policies configured (initial thresholds) | `NOT STARTED` | `PHASE6_STAGING_OPERATIONS_RUNBOOK.md` |
| `F-06` | Non-destructive Cloud SQL backup restore drill executed & verified once | `NOT STARTED` | Verify `pgvector`, triggers, ledger |
| `F-07` | Test evidence archived cleanly (zero secrets/PII in evidence) | `NOT STARTED` | — |
| `F-08` | Final stakeholder sign-off recorded (Platform Owner + Security Reviewer) | `NOT STARTED` | — |
