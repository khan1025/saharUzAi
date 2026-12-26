# SAHAR AI 2.0 — Phase 6 Staging Readiness & Live Acceptance Preparation Report

**Date:** 2026-12-25  
**Scope:** Strictly `/sahar-ai-2/` — **Documentation, Inspection, and Planning ONLY**  
**Boundaries Verified:** Zero edits to application source code, configuration, Terraform, Dockerfiles, migrations `0000`–`0013`, or SAHAR.UZ production systems. Zero cloud resources provisioned, zero deployments executed, zero migrations applied, zero secrets accessed/generated/rotated, zero paid API calls, zero external MCP connections.

---

## 1. Executive Status Summary

| Gate | Status | Basis |
|---|---|---|
| **Phase 6 Isolated Implementation** | **`READY`** | Offline-verified in `PHASE6_FINAL_REMEDIATION_REPORT.md` (`typecheck` PASS, `160/160` API tests PASS, `build` PASS, security isolation `5/5`, `0` secret hits, `0` circular deps). |
| **Phase 6 Cross-Module Integration** | **`CONDITIONALLY READY`** | All 8 audit findings (`DEF-01`–`DEF-08`) remediated offline. Remaining conditions: live infrastructure verification, applying `0007`–`0013` in an authorized staging gate, resolving drift items `D-1`–`D-7`, and deferred `tenant_memberships` IAM table (`DEF-08`). |
| **Staging Documentation Readiness** | **`READY`** | All 7 staging architecture, migration rollout, live acceptance test, operations runbook, cost estimate, checklist, and report documents are complete and evidence-grounded. |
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

## 3. Critical Pre-Provisioning Drift Items Discovered (No Files Edited)

Before authorizing `terraform apply`, address these repository drift items uncovered during read-only inspection (full table in `PHASE6_STAGING_ARCHITECTURE.md` Section 6):

1. **`D-1` (High):** `ANALYTICS_PSEUDONYM_SECRET` (`DEF-06`) is missing from `infra/terraform/secrets.tf`, `infra/cloudrun/service.staging.yaml`, and `.env.staging.example`. Without it, strict mode uses an ephemeral per-process key and pseudonyms drift across restarts.
2. **`D-2` (Medium):** Phase 6 safety flags (`MCP_EXTERNAL_EXECUTION_ENABLED`, `AGENT_SCHEDULER_ENABLED`, `WORKFLOW_TRIGGERS_ENABLED`, `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED`) rely on code defaults instead of being explicitly pinned to `"false"` in Terraform/Cloud Run/env templates.
3. **`D-3` (Low):** Stale Phase 3 metadata/comments remain in `services/api/src/routes/health.ts:13` (`CURRENT_PLATFORM_PHASE = 3`), `infra/terraform/versions.tf:47`, `service.staging.yaml:12`, `infra/terraform/iam.tf:21` (`0000-0003`), `docker-compose.yml:41` (`0000–0006+`), and `scripts/staging/live-health-check.sh`.
4. **`D-4` (Medium):** `services/api/src/db/migrate.ts` reads `SQL_USER` / `SQL_PASSWORD` (not `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD`), requiring explicit env mapping in the migration Cloud Run Job.
5. **`D-5` (Medium):** Remote GCS Terraform backend in `infra/terraform/versions.tf` is commented out; create a private versioned tfstate bucket before `terraform init`.
6. **`D-6` (Medium):** No Terraform resources currently exist for frontend hosting (Firebase Hosting), a standalone worker/migration Cloud Run Job, or Cloud Monitoring alert policies/uptime checks.
7. **`D-7` (Low):** No automated non-destructive Cloud SQL restore-verification script exists in `scripts/staging/`.

---

## 4. Recommended Next Sequence (Requires Explicit Approvals at Each Gate)

1. **Drift Remediation PR (Code/Infra Templates Only):** Resolve `D-1`–`D-5` (and optionally `D-6`–`D-7`) inside `/sahar-ai-2/` and confirm offline checks still pass.
2. **Owner Cost & Security Approval:** Select staging sizing scenario (`Minimal` or `Recommended ON-DEMAND`), confirm synthetic-only data rule, and authorize creating isolated project `sahar-ai-2-staging`.
3. **Provisioning Gate:** Create remote tfstate bucket, enable APIs, run `terraform plan` → human review → `terraform apply`, build & push Docker image, populate **staging-only** Secret Manager secrets, create DB roles outside Terraform.
4. **Separate Migration Gate:** Execute the 11-step rollout in `PHASE6_MIGRATION_ROLLOUT_PLAN.md` (`0000`–`0013`) after verified pre-migration backup.
5. **Live Acceptance Gate:** Execute all 32 tests in `PHASE6_LIVE_ACCEPTANCE_TEST_PLAN.md` (no secrets/PII in evidence) to lift `Phase 3 Live Acceptance: BLOCKED` and confirm live Phase 6 readiness.

---

## 5. Offline Integrity Snapshot (Verified During Preparation)

- **Migrations `0000`–`0013`:** All 14 SQL files intact and untouched; exact byte sizes and SHA-256 checksums documented in `PHASE6_MIGRATION_ROLLOUT_PLAN.md`.
- **SQL / Drizzle Parity:** `61` SQL tables / `60` Drizzle tables (`schema_migrations` intentionally SQL-only).
- **Secrets in Docs:** Zero real secrets, tokens, or production data included in any of the 7 deliverables.
