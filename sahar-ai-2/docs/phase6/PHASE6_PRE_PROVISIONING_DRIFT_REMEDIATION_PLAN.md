# SAHAR AI 2.0 — Pre-Provisioning Drift Remediation Plan

**Document Status:** Inspection & Remediation Plan ONLY (**NO code, config, Terraform, YAML, Dockerfile, env template, or migration modified; NO cloud resources provisioned; NO authorization granted by this document**)  
**Scope:** Strictly `/sahar-ai-2/`  
**Source Documents Cross-Referenced:**
- `docs/phase6/PHASE6_STAGING_ARCHITECTURE.md` (source of `D-1`–`D-7`)
- `docs/phase6/PHASE6_STAGING_READINESS_REPORT.md`
- `docs/phase6/PHASE6_MIGRATION_ROLLOUT_PLAN.md`
- `docs/phase6/PHASE6_STAGING_READINESS_CHECKLIST.md`
- `docs/phase6/PHASE6_LIVE_ACCEPTANCE_TEST_PLAN.md`
- `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md`

---

## 1. Complete Drift Analysis (`D-1` through `D-7`)

Each drift item below was re-verified directly against the repository files on `2026-12-25` (read-only inspection).

### `D-1` — `ANALYTICS_PSEUDONYM_SECRET` Missing Across Staging Config & Startup Validation
- **Root Cause:** Added during Phase 6 Final Integration Remediation (`DEF-06`) to `.env.example` and `services/api/src/config/env.ts`, but never propagated to staging Terraform, Cloud Run YAML, `.env.staging.example`, `validate-env.mjs`, or `assertStagingProdSecurityConfig()`. Additionally, `stats.ts` reads `process.env` directly rather than `env.phase6.analyticsPseudonymSecret`.
- **Affected Files & Layers:**
  - Terraform secrets & IAM: `infra/terraform/secrets.tf` (absent from `local.runtime_secrets`, lines 9–15)
  - Terraform Cloud Run: `infra/terraform/cloudrun.tf` (absent from `secret_key_ref` env block, lines 208–252)
  - Cloud Run YAML: `infra/cloudrun/service.staging.yaml` (absent from `secretKeyRef` env block, lines 105–129)
  - Env templates: `.env.staging.example` (absent entirely); `.env.example:107` (present, empty)
  - Static env validator: `scripts/staging/validate-env.mjs` (absent from `REQUIRED_KEYS` lines 51–81 and `SECRET_KEYS` lines 97–104)
  - App config & startup validation: `services/api/src/config/env.ts:125,215,338` (parsed) vs `env.ts:356–412` (`assertStagingProdSecurityConfig` **omits** check)
  - Runtime consumer: `services/api/src/services/analytics/stats.ts:168–180` (reads `process.env.ANALYTICS_PSEUDONYM_SECRET?.trim()` directly; silently generates process-local `ephemeralStrictHmacKey` via `crypto.randomBytes(32)` in strict mode when unset)
- **Expected vs Actual State:**
  - *Expected:* Dedicated Secret Manager shell (`sahar-ai-2-staging-analytics-pseudonym-secret`), per-secret IAM for `sahar-ai-2-runner`, `secret_key_ref` mount in both `cloudrun.tf` and `service.staging.yaml`, placeholder in `.env.staging.example`, validation in `validate-env.mjs`, and explicit startup check (or documented policy decision) in `assertStagingProdSecurityConfig()`.
  - *Actual:* Missing from all staging IaC, YAML, template, and validator layers. API starts cleanly without it and silently mints a random per-process key.
- **Security & Operational Impact:** **High** for acceptance/integrity (low confidentiality risk since random key still prevents raw UUID exposure). Operator pseudonyms (`op_<12hex>`) silently drift across every Cloud Run restart and across concurrent replicas (`max_instance_count=3`), breaking HITL operator metrics consistency and causing live test `P6-11` to fail.
- **Dependencies:** Must be fixed before creating Secret Manager shells (`terraform apply`) and before running `P6-11`.
- **Required Change:** Add `ANALYTICS_PSEUDONYM_SECRET` to `secrets.tf` (`runtime_secrets`), `cloudrun.tf`, `service.staging.yaml`, `.env.staging.example`, and `validate-env.mjs`. Decide whether `assertStagingProdSecurityConfig()` should fail closed when unset (recommended for staging/prod) and optionally inject `env.phase6.analyticsPseudonymSecret` into `hashOperatorId`. Populate an out-of-band CSPRNG secret value in Secret Manager after apply (never in Git/tfstate).
- **Regression Tests:** Extend `validate-env.mjs` template test and `validate-terraform-static.mjs` assertion; add unit test in `services/api/tests/phase6_final_remediation.test.ts` verifying startup validation behavior when missing vs set (if startup check added). Live test: `P6-11` pseudonym stability before/after Cloud Run revision restart.
- **Acceptance Evidence:** Passing static validator output, Terraform plan showing 1 new secret shell + 1 `runner` IAM binding (zero secret values), and `P6-11` matching pseudonym before/after restart.
- **Explicit Authorization Required:** **Yes** (code/IaC edit approval; separate approval to create Secret Manager version in cloud).

---

### `D-2` — Phase 6 Execution & Safety Kill-Switches Not Explicitly Pinned in Staging Templates
- **Root Cause:** Phase 4–6 added four global fail-safe flags to `services/api/src/config/env.ts` defaulting to `'false'`, but staging templates (`cloudrun.tf`, `service.staging.yaml`, `.env.staging.example`, `.env.example`) and `validate-env.mjs` / `validate-terraform-static.mjs` were never updated beyond the Phase 3 flags (`SAHAR_UZ_ENABLE_WRITES`, `MCP_ALLOW_STDIO`, `AI_ALLOW_PRIVATE_URLS`).
- **Affected Files & Layers:**
  - `infra/terraform/cloudrun.tf:93–105` (only pins 3 Phase 3 guardrails)
  - `infra/cloudrun/service.staging.yaml:49–55` (only pins 3 Phase 3 guardrails)
  - `.env.staging.example:84–94` (only pins 3 Phase 3 guardrails)
  - `.env.example:85,95,98` (only pins 3 Phase 3 guardrails)
  - `scripts/staging/validate-env.mjs:78–80,92–94` (only validates 3 Phase 3 guardrails)
  - `scripts/staging/validate-terraform-static.mjs:143–148` (only checks `SAHAR_UZ_ENABLE_WRITES` and `MCP_ALLOW_STDIO`)
  - `services/api/src/config/env.ts:99,108,122,123` (code defaults exist)
  - *Additional code finding:* `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED` (`env.ts:123,214,336–337`) has **zero runtime consumers** inside `services/api/src/services/marketplace/` or `routes/marketplace.ts` (unlike the other 3 flags, which are actively enforced in `mcp/runtime.ts:73`, `agents/scheduler.ts:126,335,382`, and `workflows/executor.ts:171` / `workflows/registry.ts:167–170`).
- **Expected vs Actual State:**
  - *Expected:* All 7 environment-level safety/kill-switch flags explicitly pinned to `"false"` across `cloudrun.tf`, `service.staging.yaml`, `.env.staging.example`, and `.env.example`, and asserted by both `validate-env.mjs` and `validate-terraform-static.mjs`.
  - *Actual:* Only 3 of 7 are pinned/validated; 4 rely solely on code defaults (and 1 has no runtime consumer yet).
- **Security & Operational Impact:** **Medium.** No immediate exploit while code defaults remain `'false'`, but a future code default change or manual env override would lack IaC drift protection and static-gate enforcement.
- **Dependencies:** Independent; should land alongside `D-1` before `terraform apply`.
- **Required Change:** Explicitly pin `MCP_EXTERNAL_EXECUTION_ENABLED=false`, `AGENT_SCHEDULER_ENABLED=false`, `WORKFLOW_TRIGGERS_ENABLED=false`, and `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false` in `cloudrun.tf`, `service.staging.yaml`, `.env.staging.example`, and `.env.example`; add exact-value checks in `validate-env.mjs` and `validate-terraform-static.mjs`. Separately document or wire `marketplaceExternalExecutionEnabled` if external marketplace execution is ever designed (currently structural safety keeps installs `draft_disabled` and `source_verified=false`).
- **Regression Tests:** Run `validate-env.mjs --template`, `validate-terraform-static.mjs`, and verify `SEC-07`/`SEC-08` in live acceptance.
- **Acceptance Evidence:** Static validator logs asserting all 7 flags equal `"false"`; rendered Terraform plan diff showing 4 explicit `env` blocks.
- **Explicit Authorization Required:** **Yes** (IaC/template/script edits; runtime code edit only if wiring `marketplaceExternalExecutionEnabled`).

---

### `D-3` — Stale Phase 3 Metadata, Labels, Descriptions & Health Check Expectations
- **Root Cause:** Templates, runtime health metadata, and operational scripts were authored during Phase 3 and not updated during Phases 4–6.
- **Affected Files & Layers:** *(See complete inventory in Section 2.3 below.)* Includes `services/api/src/routes/health.ts:13`, `services/api/src/index.ts:8`, `services/api/src/routes/admin.ts:215`, `infra/terraform/versions.tf:27,47`, `infra/terraform/iam.tf:21`, `infra/terraform/variables.tf:128,150,156`, `infra/cloudrun/service.staging.yaml:12`, `docker-compose.yml:41`, `scripts/staging/live-health-check.sh:35,39`, and `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md:6,29,61`.
- **Expected vs Actual State:**
  - *Expected:* Consistent Phase 6 platform metadata, accurate `0000`–`0013` migration references, and synchronized smoke-test expectations.
  - *Actual:* Runtime `/healthz`, `/readyz`, `/api/v1/meta/architecture`, Terraform `common_labels`, Cloud Run YAML label, IAM description, and smoke script all still report Phase 3 / `0000-0003` / `0000–0006+`.
- **Security & Operational Impact:** **Low** (zero runtime security breach). Creates operator confusion during rollout/incidents and risks false `FAIL`/confusion if `live-health-check.sh` expects `phase=3` after `health.ts` is updated to `6` (note: updating `versions.tf` `common_labels.phase` *after* provisioning causes harmless in-place label updates across all labeled GCP resources — cleaner to fix *before* first `apply`).
- **Dependencies:** Update `health.ts` and `live-health-check.sh` in the **same commit** so smoke checks stay consistent. Update `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md` to reference `0000`–`0013` (and avoid contradicting `PHASE6_MIGRATION_ROLLOUT_PLAN.md`).
- **Required Change:** Update stale Phase 3 strings listed in Section 2.3 cleanly (do **not** alter historical migration filenames, `phase3.ts` contract filename, or Phase 3 historical audit statements like `"Phase 3 Live Acceptance: BLOCKED"`).
- **Regression Tests:** Search for any tests asserting `phase === 3` or `CURRENT_PLATFORM_PHASE` / `status === 'phase3_active'` before editing; run full API tests + `validate-terraform-static.mjs` + `live-health-check.sh --dry-run`.
- **Acceptance Evidence:** Clean grep confirming zero stale `phase-3` labels or `0000-0003` / `0000–0006+` strings in active IaC/scripts; passing dry-run output.
- **Explicit Authorization Required:** **Yes** (source/IaC/script edits).

---

### `D-4` — Migration Credentials Naming Mismatch (`SQL_ADMIN_*` vs `SQL_USER` / `SQL_PASSWORD`)
- **Root Cause:** `.env.staging.example`, `infra/terraform/secrets.tf`, and `services/api/drizzle.config.ts` use `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` for migration privileges, whereas `services/api/src/config/env.ts` and `services/api/src/db/migrate.ts` read **only** `SQL_USER` / `SQL_PASSWORD`.
- **Affected Files & Layers:**
  - `infra/terraform/secrets.tf:18–20` (`SQL_ADMIN_PASSWORD` shell, bound exclusively to `sahar-ai-2-migrator`)
  - `.env.staging.example:21–26` (`SQL_USER=sahar_ai_app`, `SQL_PASSWORD=...`, `SQL_ADMIN_USER=postgres`, `SQL_ADMIN_PASSWORD=...`)
  - `.env.example:21–25` (`SQL_USER=sahar_ai_app`, `SQL_PASSWORD=`, `SQL_ADMIN_USER=`, `SQL_ADMIN_PASSWORD=`)
  - `services/api/drizzle.config.ts:15–16` (`process.env.SQL_ADMIN_USER || process.env.SQL_USER`, `process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD`)
  - `services/api/src/config/env.ts:36–37,253–254,367–368` (does NOT parse `SQL_ADMIN_*`)
  - `services/api/src/db/migrate.ts` (uses `new DatabaseManager(env.sql)` directly; does **not** call `assertStagingProdSecurityConfig()`)
  - `services/api/src/db/index.ts:27–29` (`isConfigured()` checks `host && database && user` only — omits password)
  - `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md:40–41` (already works around it manually by exporting `SQL_USER=postgres` and `SQL_PASSWORD=$(gcloud secrets access ... sql-admin-password)`)
- **Expected vs Actual State:**
  - *Expected:* One consistent, documented, fail-closed credential contract for migration execution (either explicit Cloud Run Job mapping `SQL_USER` / `SQL_PASSWORD` ← `sahar-ai-2-staging-sql-admin-password`, or `migrate.ts` explicitly preferring `SQL_ADMIN_*` with fail-closed validation on empty password).
  - *Actual:* `migrate.ts` silently ignores `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` if passed, and attempts to connect with `SQL_USER` (default `'sahar_ai_app'`) and empty password (default `''`).
- **Security & Operational Impact:** **Medium** (operational failure/confusion risk). Running `migrate.ts` with `SQL_ADMIN_*` set does not elevate privileges — it fails authentication (or fails permission denied if `SQL_USER=sahar_ai_app` is still present without DDL rights). Because `migrate.ts` runs each file in a transaction, failure is fail-safe with no partial DDL, but wastes rollout time and risks operators accidentally giving DDL rights to `sahar_ai_app` to "make it work".
- **Dependencies:** Must be finalized before codifying the Migration Cloud Run Job (`D-6`) and before executing the Migration Rollout Gate.
- **Required Change:** Either (Option A — minimal, zero runtime risk): keep `migrate.ts` unchanged and codify explicit `SQL_USER=postgres` (or dedicated migrator role) + `SQL_PASSWORD` ← `sahar-ai-2-staging-sql-admin-password` in the Migration Cloud Run Job spec and runbook; **or** (Option B — recommended clarity improvement): update `migrate.ts` to read `SQL_ADMIN_USER`/`SQL_ADMIN_PASSWORD` when present, validate non-empty password in strict mode, and fail closed with a clear error message if unset or if `SQL_USER === 'sahar_ai_app'` in strict migration mode.
- **Regression Tests:** Unit test for `migrate.ts` credential resolution (mocked env, zero DB connection) confirming fail-closed rejection on empty password and proper admin override precedence (if Option B), or static validation of Cloud Run Job YAML (if Option A).
- **Acceptance Evidence:** Passing unit/static test and verified dry-run Cloud Run Job spec referencing `sahar-ai-2-migrator` + `sahar-ai-2-staging-sql-admin-password`.
- **Explicit Authorization Required:** **Yes** (code/IaC/doc edit approval).

---

### `D-5` — Remote Terraform State Backend Commented Out
- **Root Cause:** Intentional bootstrap placeholder in `infra/terraform/versions.tf:25–28` because the GCS state bucket (`sahar-ai-2-staging-tfstate`) does not exist yet.
- **Affected Files & Layers:** `infra/terraform/versions.tf:21–28` (backend block commented out; also uses stale `prefix = "staging/phase3"`).
- **Expected vs Actual State:**
  - *Expected:* Private, versioned GCS bucket (`uniform_bucket_level_access=true`, `public_access_prevention=enforced`) created out-of-band before `terraform init`, with `backend "gcs"` uncommented and pointing to `staging/phase6` (or stable `staging/core` prefix).
  - *Actual:* Local state fallback only; running `terraform apply` creates `terraform.tfstate` on the operator's local machine.
- **Security & Operational Impact:** **Medium.** Local state risks accidental loss, divergence between operators, or accidental commit of sensitive infrastructure identifiers/outputs.
- **Dependencies:** Requires dedicated `sahar-ai-2-staging` GCP project to exist first.
- **Required Change:** Bootstrap private versioned GCS tfstate bucket out-of-band; uncomment `backend "gcs"` in `versions.tf` and update prefix (`staging/core` recommended so future phases don't relocate state). Confirm `.gitignore` excludes `*.tfstate*`.
- **Regression Tests:** Run `terraform init` and `terraform validate` on operator workstation; confirm remote state lock object works cleanly.
- **Acceptance Evidence:** `gsutil`/`gcloud storage buckets describe` showing UBLA + PAP + versioning enabled; `terraform state list` confirming GCS backend (zero local `.tfstate` files).
- **Explicit Authorization Required:** **Yes** (cloud bucket creation + `versions.tf` edit).

---

### `D-6` — Missing Terraform / Deployment Specs for Frontend, Worker/Migration Job, and Monitoring Alerts
- **Root Cause:** Current `infra/terraform/` (15 files) intentionally scopes Phase 3 core API infrastructure (`sahar-ai-2-api`, Cloud SQL, Redis, GCS, ClamAV VM, Secret Manager shells, Firebase Auth config, billing budget alert) and defers frontend hosting, standalone workers, migration Cloud Run Jobs, and Cloud Monitoring alert policies.
- **Affected Files & Layers:**
  - Missing in `infra/terraform/`: Firebase Hosting site/config (`firebase.tf` enables Auth only, though `variables.tf:134` references `https://sahar-ai-2-staging.web.app`), Cloud Run Job for migrations (`sahar-ai-2-migrator`), standalone worker service (optional — API currently handles in-process triggers/ingestion on demand), Cloud Monitoring uptime checks + log-based metrics + alert policies (`budget.tf` only defines the billing email channel and budget alert).
  - Check existing `apps/web` deployment config: no `firebase.json` hosting config inside `infra/terraform/`.
- **Expected vs Actual State:**
  - *Expected:* Reproducible migration Cloud Run Job (`sahar-ai-2-migrator` + `SQL_ADMIN_PASSWORD` mapping), frontend hosting target for browser-based acceptance tests, and minimum Cloud Monitoring uptime/error alerts codified before continuous staging operation.
  - *Actual:* Only `sahar-ai-2-api` Cloud Run service and billing budget alert exist in Terraform.
- **Security & Operational Impact:** **Medium** (operational/repeatability gap). Manual migration runs from laptops via `cloud-sql-proxy` are error-prone and harder to audit; lack of uptime/error/audit-failure alerts leaves staging blind to failures (`503` fail-closed events, ClamAV outages, `max_connections` saturation).
- **Dependencies:** Depends on `D-1`, `D-2`, `D-4`, and `D-5`.
- **Required Change:**
  - **Required for clean rollout:** Add Cloud Run v2 Job resource (or committed Job YAML) for `sahar-ai-2-migrate` using `sahar-ai-2-migrator`, Direct VPC Egress, Cloud SQL mount, and explicit `SQL_USER` / `SQL_PASSWORD` mapping (`D-4`).
  - **Required for browser UI acceptance:** Define Firebase Hosting deployment config (`sahar-ai-2-staging.web.app`) pointing `VITE_API_BASE_URL` at staging Cloud Run URL.
  - **Required before ongoing staging:** Add Cloud Monitoring uptime checks (`/healthz`, `/readyz`) and core alert policies (5xx, DB connections `>30`/`>40`, Redis memory/TLS, ClamAV `503`, audit write `503`) reusing `budget.tf` email notification channel.
  - **Deferred (not blocking initial staging acceptance):** Separate background worker service (only add if async volume justifies splitting, **and** revisit `max_connections = 50` pool budget first!).
- **Regression Tests:** `validate-terraform-static.mjs` (extended checks for Migration Job least-privilege SA & zero `allUsers`), `terraform validate` / `plan`.
- **Acceptance Evidence:** Plan showing Migration Job bound to `sahar-ai-2-migrator`, Monitoring policies referencing valid notification channel, and Hosting site URL resolving to isolated staging SPA.
- **Explicit Authorization Required:** **Yes** (new IaC/hosting config + cloud apply).

---

### `D-7` — Automated Non-Destructive Cloud SQL Backup Restore Script Missing
- **Root Cause:** `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md:136–142` documents manual `gcloud sql instances clone` commands, but no reusable verification script exists under `scripts/staging/`.
- **Affected Files & Layers:** `scripts/staging/` currently contains only `check-security-isolation.mjs`, `live-health-check.sh`, `validate-env.mjs`, `validate-terraform-static.mjs`.
- **Expected vs Actual State:**
  - *Expected:* Dry-run-by-default restore verification script (`--dry-run` default, `--execute` opt-in, hard refusal of any `prod`/`sahar-uz`/`sahardana` name) that checks restored `schema_migrations`, `61` tables, `pgvector` extension, HNSW indexes, and immutable triggers.
  - *Actual:* Manual operator copy/paste only.
- **Security & Operational Impact:** **Low** (not a provisioning blocker, not a security defect; increases risk of untested backups over time).
- **Dependencies:** Depends on Cloud SQL existing to run live (`--execute`), but script authoring has zero dependencies.
- **Required Change:** Author dry-run-by-default script in `scripts/staging/verify-db-restore.sh` (mirrors `live-health-check.sh` safety guards).
- **Regression Tests:** Run with `--dry-run` and negative test with a fake `sahar-uz-prod` instance name verifying exit code `2` refusal.
- **Acceptance Evidence:** Passing dry-run + refusal test offline; executed monthly restore drill log once staging is live.
- **Explicit Authorization Required:** **Yes** (script creation; separate approval for executing live clone due to Cloud SQL cost).

---

### Documentation Minor Discrepancy Discovered During Inspection
- In our previous turn's docs (`PHASE6_STAGING_ARCHITECTURE.md` Section 4.1 and `PHASE6_MIGRATION_ROLLOUT_PLAN.md` Step 1), the example `SQL_DB_NAME` was written as `sahar_ai_2` instead of **`sahar_ai_2_staging`**. Verified ground truth across **all** staging templates is **`sahar_ai_2_staging`** (`infra/terraform/data.tf:76`, `infra/cloudrun/service.staging.yaml:62`, `.env.staging.example:20`, `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md:4,39`). Local Docker/dev default remains `sahar_ai_2` (`env.ts:35`, `.env.example:20`, `docker-compose.yml:9`). *Note: Previous docs were left untouched in this task to respect strict scope boundaries; update them when resolving `D-3`.*

---

## 2. Deep-Dive Audits of Additional Required Items

### 2.1 End-to-End Trace: `ANALYTICS_PSEUDONYM_SECRET` *(Zero Secret Values Exposed)*

| Layer | File & Line | Present? | Actual Behavior |
|---|---|---|---|
| **Terraform Variables** | `infra/terraform/variables.tf` | No (correct — secrets must not be TF vars) | No variable declared (consistent with `secrets.tf` pattern). |
| **Terraform Secret Manager** | `infra/terraform/secrets.tf:9–15` | **No** | Missing from `local.runtime_secrets`, so no secret shell or `runner_access` IAM binding is created. |
| **Terraform Cloud Run** | `infra/terraform/cloudrun.tf:208–252` | **No** | Not mounted via `secret_key_ref`. |
| **Cloud Run Knative YAML** | `infra/cloudrun/service.staging.yaml:105–129` | **No** | Not mounted via `secretKeyRef`. |
| **Staging Env Template** | `.env.staging.example` | **No** | Completely absent. |
| **Local Env Template** | `.env.example:107` | Yes | Empty placeholder (`ANALYTICS_PSEUDONYM_SECRET=`). |
| **Static Env Validator** | `scripts/staging/validate-env.mjs:51–104` | **No** | Not in `REQUIRED_KEYS` or `SECRET_KEYS` (so missing key passes validation silently). |
| **App Config Schema** | `services/api/src/config/env.ts:125,215,338` | Yes | Zod string default `''`, exposed at `env.phase6.analyticsPseudonymSecret`. |
| **Startup Security Gate** | `services/api/src/config/env.ts:356–412` | **No** | `assertStagingProdSecurityConfig()` does **not** check `ANALYTICS_PSEUDONYM_SECRET`. |
| **Runtime Consumer** | `services/api/src/services/analytics/stats.ts:168–198` | Yes | Reads `process.env.ANALYTICS_PSEUDONYM_SECRET?.trim()` directly (ignores `env` object!). In strict env (`NODE_ENV=production` or `APP_ENV=staging|production`), if empty, silently generates a per-process random 32-byte hex key (`ephemeralStrictHmacKey`). In non-strict dev/test, uses hardcoded `DEV_ONLY_HMAC_FALLBACK`. |
| **Call Site** | `services/api/src/services/analytics/analyticsService.ts:1381` | Yes | Calls `hashOperatorId(actor.tenantId, a.decidedByUserId)` (without passing `secretOverride`). |

**Conclusion:** Because both `secrets.tf` and `assertStagingProdSecurityConfig()` omit `ANALYTICS_PSEUDONYM_SECRET`, staging would boot with **no error**, yet silently produce inconsistent operator pseudonyms across container restarts and replicas.

---

### 2.2 Complete Inventory: Kill-Switch & Safety Flags

| Flag Name | Layer / Default (`env.ts` or DB) | Pinned in Staging Templates? | Validated in `validate-env.mjs`? | Enforced in `assertStagingProdSecurityConfig()`? | Active Runtime Consumer | Staging Default | Prod Separation & Fail-Safe Behavior |
|---|---|---|---|---|---|---|---|
| `SAHAR_UZ_ENABLE_WRITES` | `env.ts:54` (`'false'`) | Yes (`cloudrun.tf:95`, `yaml:50`, `.env.staging:85`) | Yes (exact `'false'`) | No (relies on template + code default) | Exposed in `admin.ts`, `index.ts`; hard block on business writes | **`false`** | Must stay `false` in staging; requires dedicated approved phase + separate prod credentials for prod. |
| `MCP_ALLOW_STDIO` | `env.ts:55` (`'false'`) | Yes (`cloudrun.tf:99`, `yaml:52`, `.env.staging:88`) | Yes (exact `'false'`) | Conditional (`env.ts:403`: requires non-empty allowlist if `true`) | `mcp/transports.ts:128` (throws `403`) | **`false`** | Blocks local child-process execution in containerized Cloud Run. |
| `AI_ALLOW_PRIVATE_URLS` | `env.ts:72` (`'false'`) | Yes (`cloudrun.tf:103`, `yaml:54`, `.env.staging:82`) | Yes (exact `'false'`) | Yes (`env.ts:400`: must be `false`) | `providers/registry.ts:715,797,881` → `urlGuard.ts` SSRF block | **`false`** | Hard SSRF block protecting metadata (`169.254.169.254`), loopback, and RFC1918 VPC IPs. |
| `MCP_EXTERNAL_EXECUTION_ENABLED` | `env.ts:99` (`'false'`) | **No (`D-2`)** | **No** | No | `mcp/runtime.ts:73`, `agents/toolBridge.ts:197`, `mcp/permissions.ts:204` | **`false`** | Blocks all outbound external MCP calls even if server row exists. Also requires per-server `externalExecutionApproved`. |
| `AGENT_SCHEDULER_ENABLED` | `env.ts:108` (`'false'`) | **No (`D-2`)** | **No** | No | `agents/scheduler.ts:126,335,382` | **`false`** | Prevents periodic autonomous background agent loop from starting in staging. |
| `WORKFLOW_TRIGGERS_ENABLED` | `env.ts:122` (`'false'`) | **No (`D-2`)** | **No** | No | `app.ts:361`, `workflows/executor.ts:171`, `workflows/registry.ts:167–170` | **`false`** | Blocks all non-manual workflow triggers (schedule/webhook/event); manual authorized runs remain testable. |
| `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED` | `env.ts:123` (`'false'`) | **No (`D-2`)** | **No** | No | **None found in `services/marketplace/` or `routes/marketplace.ts`** *(policy placeholder only)* | **`false`** | Structural safety still enforced: imported installs start `draft_disabled` (`is_enabled=false`), non-platform templates stay `source_verified=false`. Wire flag before enabling any future external marketplace execution. |
| `eval_tenant_configs.llm_judge_allowed_by_tenant` *(DB per-tenant flag)* | Migration `0010:121` (`DEFAULT FALSE`) | N/A (DB column) | N/A | N/A | `evaluations/runner.ts:424`, `evaluations/judge.ts:90` | **`FALSE`** | Prevents unapproved paid LLM-as-a-judge calls per tenant; deterministic scorers work with flag `FALSE`. |

*Note on Production Separation:* Staging and production use completely separate Cloud Run services, Secret Manager namespaces, databases, and environment definitions — toggling any flag in staging has zero effect on production. In all fail-safe cases, an unset/malformed value (anything other than exact string `'true'`) parses to **`false`**.

---

### 2.3 Complete Stale Phase 3 Metadata Inventory (`D-3`)

*(Excludes historical Phase 3 migration filenames `0002_*`/`0003_*`, `packages/contracts/src/phase3.ts` module name, historical audit reports, and intentionally preserved `"Phase 3 Live Acceptance: BLOCKED"` gate statements.)*

| File & Line | Current Stale Text | Proposed Replacement |
|---|---|---|
| `services/api/src/routes/health.ts:13` | `export const CURRENT_PLATFORM_PHASE = 3;` *(propagates to `/healthz`, `/readyz`, `/api/v1/meta/architecture` at lines 28, 93, 127)* | `export const CURRENT_PLATFORM_PHASE = 6;` *(verify any unit test expectations first!)* |
| `services/api/src/index.ts:8` | `logger.info('SAHAR AI 2.0 API started (Phase 3)', {` | `logger.info('SAHAR AI 2.0 API started (Phase 6)', {` |
| `services/api/src/routes/admin.ts:215` | `status: 'phase3_active',` | `status: 'phase6_active',` *(check web/test consumers first)* |
| `infra/terraform/versions.tf:27` | `#   prefix = "staging/phase3"` | `#   prefix = "staging/core"` (or `staging/phase6`) |
| `infra/terraform/versions.tf:47` | `phase         = "phase-3"` *(in `common_labels`)* | `phase         = "phase-6"` |
| `infra/terraform/iam.tf:21` | `description = "Dedicated identity used only to execute SQL migrations 0000-0003."` | `description = "Dedicated identity used only to execute forward-only SQL migrations (0000+)."` |
| `infra/terraform/variables.tf:128` | `default = ".../api:PHASE3_STAGING_PLACEHOLDER"` | `default = ".../api:PHASE6_STAGING_PLACEHOLDER"` |
| `infra/terraform/variables.tf:150,156` | `"Confirmed Phase 3 embedding model."` / `"Confirmed Phase 3 embedding vector dimensions..."` | `"Confirmed embedding model (Phase 3+)."` / `"Confirmed embedding vector dimensions (must match vector(1536))."` |
| `infra/cloudrun/service.staging.yaml:12` | `phase: phase-3` | `phase: phase-6` |
| `docker-compose.yml:41` | `# Runs sequential idempotent migrations (0000–0006+)` | `# Runs sequential idempotent migrations (0000–0013+)` |
| `scripts/staging/live-health-check.sh:35,39` | `"=== SAHAR AI 2.0 Phase 3 Staging Health Check..."` / `expect HTTP 200, phase=3` | Update to `Phase 6` and `phase=6` **in the same change as `health.ts:13`** |
| `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md:6,29,61` | Documents only `0000`–`0003` | Cross-reference `docs/phase6/PHASE6_MIGRATION_ROLLOUT_PLAN.md` (`0000`–`0013`) |
| `docs/phase6/PHASE6_STAGING_ARCHITECTURE.md` & `PHASE6_MIGRATION_ROLLOUT_PLAN.md` | Minor typo `sahar_ai_2` in staging DB name table/step | Correct to `sahar_ai_2_staging` |

---

### 2.4 End-to-End Trace: Migration Credentials (`SQL_USER` / `SQL_PASSWORD` → `migrate.ts`)

| Step / Layer | File & Line | Behavior |
|---|---|---|
| **1. Secret Shell** | `infra/terraform/secrets.tf:18–20,68–75` | Declares `SQL_ADMIN_PASSWORD` (`sahar-ai-2-staging-sql-admin-password`); grants `roles/secretmanager.secretAccessor` **strictly** to `sahar-ai-2-migrator`. Runtime SA `sahar-ai-2-runner` only accesses `SQL_PASSWORD`. |
| **2. Staging Template** | `.env.staging.example:21–26` | Lists `SQL_USER=sahar_ai_app` / `SQL_PASSWORD=SECRET_MANAGER:...sql-password` **and** `SQL_ADMIN_USER=postgres` / `SQL_ADMIN_PASSWORD=SECRET_MANAGER:...sql-admin-password`. |
| **3. Drizzle CLI** | `services/api/drizzle.config.ts:15–16` | Uses `SQL_ADMIN_USER \|\| SQL_USER \|\| 'sahar_ai_app'` and `SQL_ADMIN_PASSWORD \|\| SQL_PASSWORD \|\| ''`. |
| **4. App Env Loader** | `services/api/src/config/env.ts:36–37,253–254` | Parses **only** `SQL_USER` (default `'sahar_ai_app'`) and `SQL_PASSWORD` (default `''`). **Ignores `SQL_ADMIN_*`.** |
| **5. Startup Validator** | `services/api/src/config/env.ts:367–368` | Checks `host`, `database`, `user`, `password` **only if `assertStagingProdSecurityConfig()` is called**. |
| **6. Migration Runner** | `services/api/src/db/migrate.ts` | Calls `new DatabaseManager(env.sql)` — **never** calls `assertStagingProdSecurityConfig()`, **never** reads `SQL_ADMIN_*`, and logs `'Migration runner failed'` + `process.exit(1)` on any pool/SQL error. |
| **7. Pool Factory** | `services/api/src/db/index.ts:27–49` | `isConfigured()` checks `host && database && user` (does not check non-empty password); `ssl: this.cfg.ssl ? { rejectUnauthorized: true } : false`; Unix socket skips TCP `port`. |
| **8. Runbook Workaround** | `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md:40–41` | Manually exports `SQL_USER=postgres` and `SQL_PASSWORD=$(gcloud secrets ... sahar-ai-2-staging-sql-admin-password)`. |

**Failure Behavior (Verified Statically — No DB Connected):**
- If operator passes `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` without remapping to `SQL_USER` / `SQL_PASSWORD`, `migrate.ts` connects as `sahar_ai_app` (or default `localhost:5433/sahar_ai_2`) with empty password → fails authentication or connection → exits `1` cleanly with zero DDL executed.
- If `SQL_USER` / `SQL_PASSWORD` are correctly mapped to admin credentials, each pending `.sql` file runs inside `BEGIN ... COMMIT` + `schema_migrations` insert; any error rolls back that file atomically and exits `1`.

---

### 2.5 Assessment: `tenant_memberships` IAM & Tenant Authorization Contracts

**Inspected Contracts:**
- `services/api/src/middleware/auth.ts:79–94` (`resolveBootstrappedRole`: `SUPER_ADMIN` from `SUPER_ADMIN_FIREBASE_UIDS` or verified `SUPER_ADMIN_EMAILS`, else `USER` / DB `users.role`).
- `services/api/src/middleware/auth.ts:96–167` (`getPermissionsForRole`: static role-to-permission mapping for `SUPER_ADMIN`, `ADMIN`, `ANALYST`, `OPERATOR`, `USER`).
- `services/api/src/middleware/auth.ts:184–218` (`resolveTenantScope`):
  - `USER`, `OPERATOR`, `ANALYST`, `ADMIN` → locked to `ownTenantId = "user:${user.id}"`; spoofed `x-tenant-id` rejected with `403`.
  - Human `SUPER_ADMIN` → defaults to `'default'`, or honors valid `x-tenant-id` (flagged `isCrossTenantOverride = true` when non-`'default'` and non-own).
- `services/api/src/services/approvals/workspaceService.ts:921–953` (`HitlWorkspaceService.assign`):
  - When `assigneeResolver` is provided → validates tenant-scoped active `ADMIN`/`SUPER_ADMIN`.
  - When `assigneeResolver` is **not** provided (current `app.ts:246` default unless injected):
    - For `default` or `user:<id>` tenants → queries global `users` table (`id`, `role`, `isActive`).
    - For **org tenants** (not `'default'` and not `user:*`) in `strictMode` → **fails closed with `503 ServiceUnavailableError`** (`DEF-08` remediation).

**Direct Answers (No IAM Policy Invented):**
1. **Is `tenant_memberships` required for initial staging live acceptance?**
   - **No** for single-user (`user:<id>`) and `'default'` tenant flows (`INF-01`–`INF-06`, `P3-01`–`P3-07`, `P6-01`–`P6-11`, `SEC-01`–`SEC-08`) — provided tests do **not** call `HitlWorkspaceService.assign()` for a synthetic org tenant (e.g., `tenant-a`) in strict mode.
   - **Yes (conditional)** *only* if live staging acceptance explicitly tests multi-user **org-tenant** HITL reviewer assignment (`POST /api/v1/approvals/:type/:id/assign` with `x-tenant-id: <org>`) in strict mode.
2. **Schema & Application Dependencies Involved:**
   - **Schema:** Phase 1 `users` table has no `tenant_id` column, and no `tenant_memberships` table exists in migrations `0000`–`0013`. Supporting org-tenant memberships requires a future forward-only migration (`0014+`) — **not** altering historical migrations `0000`–`0013`.
   - **Application:** Implementing `WorkspaceAssigneeResolver` (`workspaceService.ts:80–83`) and injecting it as `deps.approvalAssigneeResolver` in `app.ts:135,246`, plus deciding how org-tenant roles relate to `resolveTenantScope()` (since currently only `SUPER_ADMIN` can enter non-`user:*` tenants!).
3. **Permissions Needed (Conceptual Contract Only — Existing Roles):**
   - Existing `getPermissionsForRole()` already defines `approvals.view` (`OPERATOR`, `ADMIN`, `SUPER_ADMIN`) and `approvals.decide` (`ADMIN`, `SUPER_ADMIN`). No new role names or IAM policy should be invented until multi-tenant org membership requirements are formally specified.

---

### 2.6 Migrations `0007`–`0013` Dependency, Ordering & Rollout Readiness

**Applied State:** **`UNVERIFIED / NOT APPLIED`** (no live PostgreSQL database exists in this environment).

| Order | Migration | FK / Table Dependencies | `ON DELETE` Mode | App Compatibility & Notes |
|---:|---|---|---|---|
| 1 | `0007_phase6_hitl_workspace.sql` | Requires `agent_runs` (`0000`/`0005`), `agent_checkpoints` (`0005`), `approval_requests` (`0000`/`0005`), `mcp_approvals` (`0004`) | `RESTRICT` | Additive + 3 immutable triggers. Required by `HitlWorkspaceService` (`6.5`). |
| 2 | `0008_phase6_knowledge_engine.sql` | Requires `vector` extension (`0000`/`0002`), `attachments` (`0002`), `knowledge_documents`/`knowledge_chunks` (`0000`) | `RESTRICT` | Additive + HNSW/FTS indexes. Required by Knowledge Base Engine (`6.2`). |
| 3 | `0009_phase6_rag_v2.sql` | Index on `knowledge_chunks` (needs `0008` active-version cols) | N/A | Creates `rag_tenant_configs`, immutable `rag_retrieval_logs`. Required by RAG 2.0 (`6.3`). |
| 4 | `0010_phase6_evaluations.sql` | Self-contained FKs among `eval_*` tables; logical dependency on `0000`–`0009` | `RESTRICT` | 7 tables, `llm_judge_allowed_by_tenant DEFAULT FALSE`, 3 immutable triggers. Required by Evals (`6.4`). |
| 5 | `0011_phase6_workflows.sql` | Requires `approval_requests` (`0000`/`0005`), `agent_runs` (`0000`/`0005`), `mcp_executions` (`0004`) | `RESTRICT` | 6 tables, 3 immutable triggers. Required by Workflows (`6.1`). |
| 6 | `0012_phase6_marketplace.sql` | Requires `workflows` (`0011`) | `RESTRICT` | 4 tables, 2 immutable triggers. Required by Marketplace (`6.6`). |
| 7 | `0013_phase6_remediation_usage_tenant.sql` | Alters `usage_events` (`0000`/`0001`) | N/A | Purely additive `tenant_id TEXT NOT NULL DEFAULT 'default'` + index `idx_usage_events_tenant_created`. Post-`DEF-01` API code **requires `0013`**. |

**Rollout Prerequisites (Mandatory Before Applying `0000`–`0013`):**
1. Staging DB identity verified (`sahar-ai-2-staging:europe-west1:sahar-ai-2-staging-pg16`, database `sahar_ai_2_staging`).
2. Pre-migration on-demand Cloud SQL backup completed with status `SUCCESSFUL`.
3. `schema_migrations` ledger checked and SHA-256 checksums of all 14 files matched against `PHASE6_MIGRATION_ROLLOUT_PLAN.md`.
4. Explicit separate human authorization for applying migrations (distinct from Terraform provisioning approval).
5. Admin credentials mapped properly (`D-4`: `SQL_USER` / `SQL_PASSWORD` ← `sahar-ai-2-staging-sql-admin-password`).
6. Post-migration least-privilege grants verified for `sahar_ai_app` (including `REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs` and append-only event tables).

---

## 3. Prioritized Remediation Matrix (Ordered by Dependency & Risk)

| Order | ID | Severity | Owner Role | Exact Files Involved | Proposed Change | Test Required | Rollback Consideration | Required Auth | Provisioning Blocker? |
|---:|---|---|---|---|---|---|---|---|---|
| **1** | **`D-5`** | **Medium** | Cloud / DevOps Engineer | `infra/terraform/versions.tf` (+ out-of-band GCS bucket `sahar-ai-2-staging-tfstate`) | Create private versioned GCS tfstate bucket; uncomment `backend "gcs"` and update prefix to `staging/core` | `terraform init` + `terraform validate` + verify remote lock | Keep state versioning enabled; never delete state bucket during routine teardown | **Yes** (GCP bucket + TF edit) | **Yes** |
| **2** | **`D-1`** | **High** | Security / Cloud Engineer + API Engineer | `infra/terraform/secrets.tf`, `infra/terraform/cloudrun.tf`, `infra/cloudrun/service.staging.yaml`, `.env.staging.example`, `scripts/staging/validate-env.mjs`, `services/api/src/config/env.ts`, `services/api/src/services/analytics/stats.ts` | Add `ANALYTICS_PSEUDONYM_SECRET` shell, `runner` IAM, `secret_key_ref`, template entry, validator check, and strict startup validation; pass config value into `hashOperatorId` | `validate-env.mjs --template`, `validate-terraform-static.mjs`, unit test for strict startup fail-closed, live `P6-11` | Additive secret; revert revision if needed (note: changing key rotates pseudonyms) | **Yes** (code/IaC edit + cloud secret create) | **Yes** |
| **3** | **`D-2`** | **Medium** | Security / Cloud Engineer | `infra/terraform/cloudrun.tf`, `infra/cloudrun/service.staging.yaml`, `.env.staging.example`, `.env.example`, `scripts/staging/validate-env.mjs`, `scripts/staging/validate-terraform-static.mjs` | Pin `MCP_EXTERNAL_EXECUTION_ENABLED`, `AGENT_SCHEDULER_ENABLED`, `WORKFLOW_TRIGGERS_ENABLED`, `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED` to `"false"` and assert in validators | `validate-env.mjs --template`, `validate-terraform-static.mjs`, live `SEC-07`/`SEC-08` | Zero schema impact; rollback by reverting env block | **Yes** (IaC/template/script edit) | **Yes** |
| **4** | **`D-4`** | **Medium** | Backend / DB Engineer | `services/api/src/db/migrate.ts` (optional Option B), `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md` (+ Cloud Run Job spec in `D-6`) | Standardize `SQL_USER`/`SQL_PASSWORD` mapping to `SQL_ADMIN_PASSWORD` secret (and optionally make `migrate.ts` support `SQL_ADMIN_*` + fail closed on empty password) | Unit test (mocked env) + Cloud Run Job dry-run spec check | Pure runner/doc improvement; zero DB impact | **Yes** (code/doc/IaC edit) | **Yes** *(for migration job)* |
| **5** | **`D-3`** | **Low** | Platform / API Engineer | `services/api/src/routes/health.ts`, `services/api/src/index.ts`, `services/api/src/routes/admin.ts`, `infra/terraform/versions.tf`, `infra/terraform/iam.tf`, `infra/terraform/variables.tf`, `infra/cloudrun/service.staging.yaml`, `docker-compose.yml`, `scripts/staging/live-health-check.sh`, `docs/staging/DATABASE_MIGRATION_BACKUP_RECOVERY.md`, `docs/phase6/PHASE6_STAGING_ARCHITECTURE.md`, `docs/phase6/PHASE6_MIGRATION_ROLLOUT_PLAN.md` | Align Phase 3 metadata/labels/descriptions to Phase 6, `0000`–`0013`, and fix `sahar_ai_2_staging` doc typo | API unit tests (check any `phase===3` assertions), `validate-terraform-static.mjs`, `live-health-check.sh --dry-run` | Cosmetic/label rollback only; best done **before** first `apply` to avoid churning labels | **Yes** (code/IaC/script/doc edit) | **No** *(recommended pre-apply)* |
| **6** | **`D-6`** | **Medium** | Cloud / DevOps Engineer | New TF/YAML files in `infra/terraform/` (Migration Cloud Run Job, Monitoring uptime/alert policies) + Firebase Hosting config | Codify `sahar-ai-2-migrate` Cloud Run Job (`sahar-ai-2-migrator`), Firebase Hosting SPA config, and core Monitoring alerts *(defer standalone worker)* | `validate-terraform-static.mjs`, `terraform validate`, `terraform plan` review | Destroy/disable individual jobs or alerts independently of Cloud SQL/GCS | **Yes** (new IaC + cloud apply) | **Yes** *(Migration Job & Hosting for full UI acceptance)* |
| **7** | **`D-7`** | **Low** | DBA / DevOps Engineer | New `scripts/staging/verify-db-restore.sh` | Create dry-run-by-default non-destructive Cloud SQL restore verification script with prod-name refusal | `--dry-run` check + fake prod-name refusal test (`exit 2`) | Script only; delete temp clone after live drill | **Yes** (script creation; separate auth for live clone) | **No** |
| **8** | **`DEF-08` (`tenant_memberships`)** | **Low** *(deferred for Phase 6 initial staging)* | IAM / Backend Engineer | Future `0014_tenant_memberships.sql` (not created), `services/api/src/app.ts`, `services/api/src/middleware/auth.ts` | Defer full multi-tenant org `tenant_memberships` IAM until org-tenant HITL assignment is explicitly scoped; retain strict fail-closed `503` guard | Live `P6-03`/`P6-04` using `'default'` / `user:<id>` tenants; org-tenant `assign()` continues failing closed | N/A until designed | **Yes** (separate future architecture/IAM phase) | **No** *(unless org-tenant `assign()` required in staging)* |
| **9** | **Marketplace flag wiring** *(new finding)* | **Low** | Backend / Security Engineer | `services/api/src/app.ts`, `services/api/src/services/marketplace/service.ts` | Optionally pass `marketplaceExternalExecutionEnabled` into `createMarketplaceEngine` and assert at execution time (currently structural `draft_disabled` protects staging) | Unit test asserting flag `false` blocks any external/unverified activation | Pure additive guard | **Yes** (code edit) | **No** |
