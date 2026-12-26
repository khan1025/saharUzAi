# SAHAR AI 2.0 — Pre-Provisioning Acceptance Matrix & Release Gates

**Document Status:** Gate Matrix & Readiness Tracking ONLY (**NO implementation, Terraform apply, cloud provisioning, or migration execution authorized by this document**)  
**Companion Document:** `docs/phase6/PHASE6_PRE_PROVISIONING_DRIFT_REMEDIATION_PLAN.md`  
**Scope:** Strictly `/sahar-ai-2/`

> **Integrity Rule:** A gate is **never** marked `READY` solely because a plan exists. Every gate stays `BLOCKED` or `NOT READY` until verifiable evidence satisfies every mandatory row.

---

## 1. Final Verdicts (Reported Separately)

| Gate | Verdict | Evidence-Based Rationale |
|---|---|---|
| **Drift Investigation Completeness** | **`COMPLETE`** | All 7 documented drift items (`D-1`–`D-7`), `ANALYTICS_PSEUDONYM_SECRET`, all 7 env kill-switches (+ DB `llm_judge_allowed_by_tenant`), stale Phase 3 metadata, `SQL_USER`/`SQL_PASSWORD` → `migrate.ts`, `tenant_memberships` IAM, and migrations `0007`–`0013` were inspected read-only with exact file:line citations. Two additional findings captured (`MARKETPLACE_EXTERNAL_EXECUTION_ENABLED` unwired placeholder; `sahar_ai_2` doc typo vs actual `sahar_ai_2_staging`). |
| **Pre-Provisioning Remediation Readiness** | **`NOT READY`** | Plan is complete, but **none** of the code/IaC/template remediation edits (`D-1`–`D-7`) have been authorized or implemented yet. |
| **Terraform Pre-Apply Readiness** | **`BLOCKED`** | Blocked on `D-1`, `D-2`, `D-4`, `D-5`, `D-6` (remote tfstate bucket missing, `ANALYTICS_PSEUDONYM_SECRET` shell missing, 4 kill-switches unpinned, Migration Job/Hosting/Monitoring not codified, `terraform` CLI unavailable in offline container). |
| **Migration Rollout Readiness** | **`BLOCKED`** | Blocked on staging infrastructure provisioning, pre-migration backup verification, `D-4` credential mapping, `D-6` Migration Job definition, and separate explicit migration authorization. Migrations `0000`–`0013` remain `UNVERIFIED / NOT APPLIED`. |
| **Live Staging Readiness** | **`BLOCKED`** | No staging GCP project, Cloud SQL, Memorystore Redis, GCS bucket, ClamAV VM, Cloud Run service, or secrets exist. Phase 3 Live Acceptance remains `BLOCKED`. |

---

## 2. Gate 1 — Terraform Pre-Apply Gate *(Must ALL Pass Before `terraform apply`)*

| Gate ID | Mandatory Check | Linked Item(s) | Verification Method / Evidence Required | Current Status |
|---|---|---|---|---|
| `TF-01` | Isolated GCP project `sahar-ai-2-staging` exists & billing account approved (`Minimal` or `Recommended ON-DEMAND` cost scenario) | Owner Gate | Project ID/number confirmed; zero link to SAHAR.UZ prod | `NOT STARTED` |
| `TF-02` | Private versioned GCS state bucket `sahar-ai-2-staging-tfstate` created (UBLA + PAP enforced + versioning on) and `backend "gcs"` enabled in `versions.tf` | `D-5` | `gcloud storage buckets describe` JSON + `terraform init` log | `BLOCKED` |
| `TF-03` | `ANALYTICS_PSEUDONYM_SECRET` shell declared in `secrets.tf` (`runtime_secrets`), IAM bound to `sahar-ai-2-runner`, mounted via `secret_key_ref` in `cloudrun.tf` & `service.staging.yaml`, listed in `.env.staging.example` & `validate-env.mjs` | `D-1` | Diff + `validate-env.mjs --template` PASS + `terraform plan` shows 1 shell & 1 IAM member | `BLOCKED` |
| `TF-04` | All 7 env kill-switch/safety flags pinned explicitly to `"false"` across `cloudrun.tf`, `service.staging.yaml`, `.env.staging.example`, `.env.example` and asserted in static validators | `D-2` | `validate-env.mjs --template` PASS + `validate-terraform-static.mjs` PASS | `BLOCKED` |
| `TF-05` | Stale Phase 3 labels/descriptions/placeholders updated in `versions.tf`, `iam.tf`, `variables.tf`, `service.staging.yaml`, `docker-compose.yml`, `health.ts`, `live-health-check.sh` | `D-3` | Clean grep + `live-health-check.sh --dry-run` PASS + API tests PASS | `PENDING` *(recommended pre-apply)* |
| `TF-06` | `sahar-ai-2-migrate` Cloud Run Job (using `sahar-ai-2-migrator` SA + explicit `SQL_USER` / `SQL_PASSWORD` ← `SQL_ADMIN_PASSWORD` mapping) codified | `D-4`, `D-6` | Job TF/YAML reviewed; zero `runner` access to `SQL_ADMIN_PASSWORD` | `BLOCKED` |
| `TF-07` | Core Cloud Monitoring uptime checks & alert policies codified (reusing `budget.tf` email channel) and Firebase Hosting config prepared | `D-6` | TF/Hosting config validated; `enable_budget_resource=true` planned | `BLOCKED` |
| `TF-08` | Official `terraform init` + `terraform validate` executed cleanly on operator workstation (`terraform` binary present) | Pre-apply | Zero HCL/provider errors | `NOT STARTED` |
| `TF-09` | `terraform plan -var-file=staging.tfvars` saved, reviewed by human reviewer (zero `allUsers`, zero `roles/owner`/`editor`, zero secrets/values in plan, zero prod project/DB names, `enable_cloud_run_service=false` on first apply) | Pre-apply | Reviewed plan summary signed off by Platform Owner + Security Reviewer | `NOT STARTED` |
| `TF-10` | Explicit written human authorization granted for `terraform apply` | Pre-apply | Signed approval record referencing reviewed plan hash | `NOT STARTED` |

---

## 3. Gate 2 — Separate Migration Rollout Gate *(Distinct Approval After Provisioning)*

*(Do NOT bundle with Terraform provisioning approval. Applies `0000`–`0013` strictly in order to `sahar-ai-2-staging-pg16` / `sahar_ai_2_staging`.)*

| Gate ID | Mandatory Check | Linked Item(s) | Verification Method / Evidence Required | Current Status |
|---|---|---|---|---|
| `MIG-01` | Cloud SQL `sahar-ai-2-staging-pg16` (`POSTGRES_16`, private IP only, `ENCRYPTED_ONLY`, `max_connections=50`, PITR 7d) running & reachable via Cloud SQL Auth Proxy | Provisioning | `gcloud sql instances describe` (no public IPv4, no credentials) | `NOT STARTED` |
| `MIG-02` | Target DB identity double-checked (`sahar-ai-2-staging:europe-west1:sahar-ai-2-staging-pg16`, DB `sahar_ai_2_staging`; NOT prod / `sahar-uz` / `sahardana`) | Safety | Operator verification log | `NOT STARTED` |
| `MIG-03` | Migration admin role + least-privilege `sahar_ai_app` created out-of-band; `SQL_ADMIN_PASSWORD` stored in Secret Manager (`sahar-ai-2-migrator` only) | `D-4` | Role names confirmed (zero passwords printed) | `NOT STARTED` |
| `MIG-04` | Container image built from `Dockerfile` (`DEF-04` migration copy path verified inside image) & pushed to Artifact Registry | `DEF-04` | Image digest + `ls /app/services/api/dist/src/db/migrations` confirming 14 `.sql` files | `NOT STARTED` |
| `MIG-05` | On-demand pre-migration Cloud SQL backup created and confirmed `SUCCESSFUL` | Rollback safety | Backup ID + timestamp + `SUCCESSFUL` status | `NOT STARTED` |
| `MIG-06` | Current `schema_migrations` ledger queried & SHA-256 checksums of all 14 files (`0000`–`0013`) match `PHASE6_MIGRATION_ROLLOUT_PLAN.md` | Integrity | Checksum diff = `0` mismatches | `NOT STARTED` |
| `MIG-07` | **Separate explicit human authorization** obtained specifically for executing migrations `0000`–`0013` against `sahar_ai_2_staging` | Governance | Signed migration approval record | `NOT STARTED` |
| `MIG-08` | `sahar-ai-2-migrate` Job executed with `SQL_USER=<admin_role>` and `SQL_PASSWORD` ← `sahar-ai-2-staging-sql-admin-password`; exit code `0` | `D-4`, `0007`–`0013` | Sanitized Job execution log showing all pending files committed | `NOT STARTED` |
| `MIG-09` | Post-migration schema checks pass: `14` rows in `schema_migrations`, `61` public tables, `vector` + `pgcrypto` extensions, `vector(1536)` columns, `usage_events.tenant_id` + `idx_usage_events_tenant_created`, all `15` immutable triggers, `eval_tenant_configs.llm_judge_allowed_by_tenant` default `FALSE` | `0000`–`0013` | Read-only SQL verification output (zero PII) | `NOT STARTED` |
| `MIG-10` | Least-privilege grants verified for `sahar_ai_app`: no `SUPERUSER`/DDL, `REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs` and append-only event tables | Security | PostgreSQL `\dp` / `has_table_privilege` check | `NOT STARTED` |
| `MIG-11` | `sahar-ai-2-api` enabled (`enable_cloud_run_service=true`) with `sahar-ai-2-runner` & all staging secrets mounted; `/healthz`, `/readyz`, and `live-health-check.sh --execute` PASS | Post-rollout | Sanitized HTTP status log (`200` on probes, `401` on protected routes) | `NOT STARTED` |

---

## 4. Gate 3 — Live Acceptance & Security Sign-Off Summary

| Gate ID | Scope | Requirement | Current Status |
|---|---|---|---|
| `ACC-01` | Infrastructure (`INF-01`–`INF-06`) | PG16 private, `pgvector` HNSW, Redis TLS + invalid-CA fail-closed, private GCS + 7d soft delete, ClamAV clean/EICAR/down-503, staging 1536d embedding | `NOT STARTED` |
| `ACC-02` | Phase 3 Live Acceptance (`P3-01`–`P3-07`) | Persistence across restart, memories, isolation, real 1536d embeddings, real hybrid retrieval, scale-to-zero recovery, Redis `503` fail-closed | `BLOCKED` |
| `ACC-03` | Phase 6 Live Acceptance (`P6-01`–`P6-11`) | Workflows, checkpoints, HITL pause/resume, atomic linked approval rollback (`DEF-03`), MCP allowlist, marketplace import/tamper, KB clean gate, RAG citations/fencing, deterministic eval, analytics `>50` rows + 12/12 audited + stable HMAC (`DEF-01`, `DEF-05`, `DEF-06`, `D-1`) | `NOT STARTED` |
| `ACC-04` | Security & Governance (`SEC-01`–`SEC-08`) | Cross-tenant isolation, RBAC, append-only audit + `SUPER_ADMIN` override audit (`DEF-02`), secret redaction, upload gate, prompt-injection non-bypass, no unauthorized workflow/external execution or SSRF | `NOT STARTED` |
| `ACC-05` | Non-Destructive Backup Restore Drill | Run `verify-db-restore.sh --execute` (`D-7`) once against temp clone; verify schema/triggers/vectors; delete clone | `NOT STARTED` |

---

## 5. Exact Changes Requiring Separate Authorization

No action below is authorized by this task. Each requires explicit user/owner approval before execution:

1. **Drift Remediation Code/IaC PR (`D-1`–`D-4`, `D-3` doc typo, optional `D-7` & Marketplace flag wiring):**
   - Edit `infra/terraform/secrets.tf`, `cloudrun.tf`, `versions.tf`, `iam.tf`, `variables.tf`
   - Edit `infra/cloudrun/service.staging.yaml`, `.env.staging.example`, `.env.example`, `docker-compose.yml`
   - Edit `scripts/staging/validate-env.mjs`, `validate-terraform-static.mjs`, `live-health-check.sh`
   - Add `scripts/staging/verify-db-restore.sh`
   - Edit `services/api/src/config/env.ts`, `services/api/src/services/analytics/stats.ts`, `services/api/src/routes/health.ts`, `services/api/src/routes/admin.ts`, `services/api/src/index.ts` (and optionally `services/api/src/db/migrate.ts` & `services/api/src/services/marketplace/service.ts` + `app.ts`)
   - Update `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md` and fix `sahar_ai_2_staging` typo in `docs/phase6/PHASE6_STAGING_ARCHITECTURE.md` / `PHASE6_MIGRATION_ROLLOUT_PLAN.md`
2. **Additional IaC Additions (`D-6`):**
   - Add Cloud Run Migration Job (`sahar-ai-2-migrate`), core Cloud Monitoring uptime/alert policies, and Firebase Hosting staging config
3. **Cloud Project & Remote State Bootstrap (`D-5`):**
   - Create isolated GCP project `sahar-ai-2-staging`, link billing account, create private versioned GCS bucket `sahar-ai-2-staging-tfstate`
4. **Terraform Provisioning (`Gate 1`):**
   - Run `terraform init` / `validate` / `plan` / human review / `terraform apply` for `sahar-ai-2-staging`
5. **Out-of-Band Staging Secrets & Database Roles:**
   - Generate/populate staging-only Secret Manager versions (including `ANALYTICS_PSEUDONYM_SECRET`, `VAULT_MASTER_KEY`, `SQL_PASSWORD`, `SQL_ADMIN_PASSWORD`, `REDIS_PASSWORD`, `REDIS_TLS_CA_CERT_PEM`, `EMBEDDING_API_KEY`) and create PostgreSQL admin + `sahar_ai_app` roles
6. **Container Build & Push:**
   - Build Docker image from `Dockerfile` and push to staging Artifact Registry
7. **Database Migration Rollout (`Gate 2` — Separate Approval):**
   - Take pre-migration backup and execute `0000`–`0013` against `sahar_ai_2_staging`
8. **Live Acceptance Execution (`Gate 3`) & Future `tenant_memberships` IAM Phase:**
   - Run `INF`, `P3`, `P6`, `SEC` tests (synthetic data only) and monthly restore drill
   - Separately scope/design `tenant_memberships` (`0014+` + `approvalAssigneeResolver`) if multi-user org-tenant HITL assignment is ever needed
