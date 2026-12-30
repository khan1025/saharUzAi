# SAHAR AI 2.0 — Phase 6 Staging Readiness & Live Acceptance Preparation Report

**Date:** 2026-12-26  
**Scope:** Strictly `/sahar-ai-2/` — updated after local Fast Track P0 fixes, `monitoring.tf`, and `operator-launch.sh`  
**Boundaries Verified:** Zero edits to migrations `0000`–`0013` or SAHAR.UZ production systems. Zero cloud resources provisioned, zero deployments executed, zero migrations applied, zero secrets accessed/generated/rotated, zero paid API calls, zero external MCP connections.

---

## 1. Executive Status Summary

| Gate | Status | Basis |
|---|---|---|
| **Phase 6 Isolated Implementation** | **`READY`** | Offline-verified (`typecheck` PASS, `161/161` API tests PASS in Fast Track run, `build` PASS, security isolation PASS, `0` secret hits). |
| **Phase 6 Cross-Module Integration** | **`CONDITIONALLY READY`** | All 8 audit findings (`DEF-01`–`DEF-08`) plus all local drift items (`D-1`–`D-4`, `D-6`, `D-7`) remediated offline. Remaining conditions: live infrastructure provisioning, remote tfstate bucket (`D-5`), applying `0000`–`0013` in an authorized staging gate, and deferred `tenant_memberships` IAM table (`DEF-08`). |
| **Staging Documentation Readiness** | **`READY`** | All 7 staging architecture, migration rollout, live acceptance test, operations runbook, cost estimate, checklist, and report documents are complete, synced, and evidence-grounded (incl. `sahar_ai_2_staging` DB name fixes). |
| **Staging Infrastructure Provisioning** | **`NOT STARTED`** | No GCP project, Cloud SQL, Memorystore Redis, GCS bucket, ClamAV VM, Cloud Run service, or Monitoring alerts exist or were provisioned. |
| **Phase 3 Live Acceptance** | **`BLOCKED`** | Remains blocked until isolated staging infrastructure is provisioned, migrations are applied cleanly, and tests `INF-01`–`INF-06`, `P3-01`–`P3-07`, and `SEC-01`–`SEC-05` pass on live services. |

---

## 2. Deliverable Index

All 7 deliverables live strictly inside `/sahar-ai-2/docs/phase6/`:

1. **`PHASE6_STAGING_ARCHITECTURE.md`** — Isolated `sahar-ai-2-staging` (`europe-west1`) blueprint covering Cloud SQL PG 16 + `pgvector` (connection pool math: `3 × 10 = 30` vs `max_connections = 50`), Redis 7 TLS + dual-CA rotation, private GCS + ClamAV fail-closed VM, staging AI/embedding caps, Secret Manager separation, synthetic-data policy, and drift table `D-1`–`D-7`.
2. **`PHASE6_MIGRATION_ROLLOUT_PLAN.md`** — Complete inventory of all **14 migrations (`0000`–`0013`)** with exact byte sizes, SHA-256 checksums, extensions, `61` tables (`61` SQL / `60` Drizzle parity), indexes, functions, triggers, CHECK counts, deep-dive on `0013_phase6_remediation_usage_tenant.sql`, Dockerfile packaging verification, and 11-step controlled rollout + rollback matrix.
3. **`PHASE6_LIVE_ACCEPTANCE_TEST_PLAN.md`** — **32 structured live tests** (`INF-01`–`INF-06`, `P3-01`–`P3-07`, `P6-01`–`P6-11`, `SEC-01`–`SEC-08`) preserving `PHASE3_LIVE_ACCEPTANCE_CHECKLIST.md`, each with Test ID, Preconditions, Procedure, Expected Result, Evidence to Collect (no secrets), and Pass/Fail Criteria.
4. **`PHASE6_STAGING_OPERATIONS_RUNBOOK.md`** — Observability surfaces, read-only operational queries, **initial recommended alert thresholds** (explicitly labeled as recommendations, not verified prod values), SEV-1–SEV-4 incident response with kill switches, `ON-DEMAND` safe stop/start steps, and maintenance cadence.
5. **`PHASE6_STAGING_COST_ESTIMATE.md`** — Planning estimates across **Minimal** (`$15–$39/mo`), **Recommended** (`$124–$196/mo` 24×7; `$49–$95/mo` idle w/ Redis kept), and **Expanded** (`$349–$643/mo`) scenarios, separating fixed infrastructure from variable AI spend and reconciling with the existing `$150/mo` alert-only budget.
6. **`PHASE6_STAGING_READINESS_CHECKLIST.md`** — Gate-by-gate checklist (`A`–`F`) tracking completed offline work, pending drift fixes, unstarted provisioning/secrets/migrations, and blocked live acceptance.
7. **`PHASE6_STAGING_READINESS_REPORT.md`** — This executive summary.

---

## 3. Pre-Provisioning Drift Status (Local Remediation Completed)

1. **`D-1` (Resolved locally):** `ANALYTICS_PSEUDONYM_SECRET` enforced as required in `assertStagingProdSecurityConfig()`, added to `infra/terraform/secrets.tf`, mounted via `secret_key_ref` (`cloudrun.tf`, `service.staging.yaml`), `.env.staging.example`, and validated by `validate-env.mjs` and `validate-terraform-static.mjs`.
2. **`D-2` (Resolved locally):** `MCP_EXTERNAL_EXECUTION_ENABLED`, `AGENT_SCHEDULER_ENABLED`, `WORKFLOW_TRIGGERS_ENABLED`, and `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED` explicitly pinned to `"false"` across TF, Cloud Run YAML, `.env.staging.example`, `.env.example`, and validators.
3. **`D-3` (Resolved locally):** Stale Phase 3 metadata updated to Phase 6 across `health.ts`, `index.ts`, `admin.ts`, Terraform labels/descriptions, `service.staging.yaml`, `docker-compose.yml` (`0000–0013+`), `live-health-check.sh`, and 3 `sahar_ai_2` → `sahar_ai_2_staging` doc typos corrected.
4. **`D-4` (Resolved locally):** `resolveMigrationSqlConfig()` added to `services/api/src/db/migrate.ts` (prefers `SQL_ADMIN_USER`/`SQL_ADMIN_PASSWORD` with fallback to `SQL_USER`/`SQL_PASSWORD` and fail-closed strict validation) + `infra/terraform/cloudrun_migrate_job.tf` added.
5. **`D-5` (Pending external action):** Remote GCS Terraform backend in `infra/terraform/versions.tf` remains commented out until private versioned bucket `sahar-ai-2-staging-tfstate` is created on an operator workstation.
6. **`D-6` (Resolved locally — TF prepared):** `infra/terraform/monitoring.tf` added with opt-in `enable_monitoring_alerts` (`/healthz` uptime check + 5 alert policies) and `cloudrun_migrate_job.tf` added. Live deployment remains pending.
7. **`D-7` (Resolved locally — script prepared):** `scripts/staging/verify-db-restore.sh` added (non-destructive `--dry-run` default clone + read-only SQL checks + guarded `--cleanup-clone`); live drill pending Gate F (`F-06`).

---

## 4. Next Sequence (Run From Authorized Workstation With `gcloud`, `terraform`, `docker`)

Use `bash sahar-ai-2/scripts/staging/operator-launch.sh --step <STEP> --execute` (defaults to `--dry-run` with explicit confirmation and `sahar-ai-2-*` isolation guard):

1. **`bootstrap`:** Create isolated GCP project `sahar-ai-2-staging` and private versioned bucket `sahar-ai-2-staging-tfstate`, then uncomment `backend "gcs"` in `infra/terraform/versions.tf` (`D-5`).
2. **`tf-validate` & `tf-apply-core`:** Run real `terraform init/validate/plan/apply` with `enable_cloud_run_service=false` and `enable_budget_resource=true`.
3. **`secrets`:** Populate staging-only Secret Manager versions out-of-band via hidden stdin and create PostgreSQL admin + least-privilege `sahar_ai_app` roles outside Terraform.
4. **`build-push`:** Build `Dockerfile` and push image to Artifact Registry.
5. **`migrate` (separate authorization):** Take verified pre-migration Cloud SQL backup and execute `sahar-ai-2-migrate` (`0000`–`0013`).
6. **`deploy-api` → `deploy-web` → `verify`:** Launch `sahar-ai-2-api`, deploy `apps/web` to Firebase Hosting, enable `enable_monitoring_alerts=true` when ready, and execute the 32 tests in `PHASE6_LIVE_ACCEPTANCE_TEST_PLAN.md`.

---

## 5. Offline Integrity Snapshot (Latest Verified Checks)

- **`validate-terraform-static.mjs`:** **`71/71 PASS`** (15 `.tf` files incl. `monitoring.tf` and `cloudrun_migrate_job.tf`; real `terraform validate` pending operator workstation CLI).
- **`validate-env.mjs --template .env.staging.example`:** **`PASS`** (69 keys checked, zero secret values printed).
- **`check-security-isolation.mjs`:** **`PASS`** (clean).
- **`operator-launch.sh`:** `bash -n`, `--step all-dry-run`, and negative `sahar-uz-prod` isolation guard all **`PASS`**.
- **Migrations `0000`–`0013`:** All 14 SQL files intact and untouched (not applied); SQL/Drizzle parity `61` SQL / `60` Drizzle tables (`schema_migrations` SQL-only).
- **Prior full API test/build baseline:** `161/161` API tests PASS, workspace `typecheck` PASS, Vite production `build` PASS (no TypeScript source files modified since that run).
- **Secrets in Docs:** Zero real secrets, tokens, or production data included in any of the 7 deliverables.
