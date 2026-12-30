# SAHAR AI 2.0 — Phase 6 Staging Architecture

**Document Status:** Staging Architecture & Planning Blueprint ONLY (NO infrastructure provisioned, NO Terraform applied, NO deployments executed)  
**Target Environment:** `sahar-ai-2-staging` (`europe-west1`, `europe-west1-b`) — `ON-DEMAND` isolated staging project  
**Baseline Code State:** Post-Phase 6 Final Integration Remediation (`DEF-01`–`DEF-08` remediated offline; see `PHASE6_FINAL_REMEDIATION_REPORT.md`)  
**Scope Boundary:** Strictly `/sahar-ai-2/`. Completely isolated from SAHAR.UZ production infrastructure, databases, Firestore, buckets, secrets, and user traffic.

---

## 1. Environment Isolation & Architectural Principles

SAHAR AI 2.0 staging MUST be deployed into a **dedicated, isolated Google Cloud project (`sahar-ai-2-staging`)** with zero shared runtime dependencies on SAHAR.UZ production or the AI Studio host project.

| Isolation Layer | Staging Design | Prohibited |
|---|---|---|
| **GCP Project & Billing** | Dedicated `sahar-ai-2-staging` project with independent IAM and billing budget (`$150/mo` alert-only baseline). | Sharing SAHAR.UZ production project, VPC, or host Firestore. |
| **Network** | Dedicated VPC `sahar-ai-2-staging-vpc`, Direct VPC Egress subnet (`10.40.0.0/26`), ClamAV subnet (`10.40.1.0/28`), Private Service Access `/20` peering. | VPC peering to production, public IPv4 on Cloud SQL, public TCP `3310` on ClamAV, Serverless VPC Access connector (`e2-micro` pair avoided). |
| **Database** | Dedicated Cloud SQL `POSTGRES_16` instance `sahar-ai-2-staging-pg16`, private IP only, `ENCRYPTED_ONLY` SSL, dedicated `sahar_ai_app` runtime role. | Any direct connection to SAHAR.UZ database or Firestore business collections. |
| **Cache & Ephemeral State** | Dedicated Memorystore `REDIS_7_0` `sahar-ai-2-staging-redis7` with AUTH + server-authenticated TLS CA cert. | Shared Redis instances or plaintext Redis in staging/production. |
| **Object Storage** | Dedicated private GCS bucket `sahar-ai-2-staging-attachments` (`europe-west1`, uniform access, public access prevention enforced). | Public buckets, shared production buckets, unauthenticated object URLs. |
| **Identity & Service Accounts** | Dedicated least-privilege SAs: `sahar-ai-2-runner`, `sahar-ai-2-migrator`, `sahar-ai-2-clamav-vm`. Dedicated Firebase project auth (`FIREBASE_PROJECT_ID=sahar-ai-2-staging`). | Default Compute Engine SA, production service account keys, shared production Firebase Auth users. |
| **Secrets** | Dedicated Secret Manager shells inside `sahar-ai-2-staging`. Staging-only API keys with low quota/spend caps. | Production API keys, production `VAULT_MASTER_KEY`, secrets committed to Git or `terraform.tfstate`. |
| **Data** | **Synthetic data only by default.** Zero production customer, order, or conversation data in staging. | Copying unredacted production exports or live customer attachments. |

### Production Data Sanitization Policy (If Ever Requested)
By default, staging uses **100% synthetic test fixtures** (synthetic Uzbek/Russian/English documents, mock tenants, fake orders/conversations, EICAR test string for ClamAV). If a future acceptance phase explicitly requests sanitized production-shaped data, all of the following are mandatory before import:
1. Written dual sign-off from the platform owner and security reviewer.
2. Offline extraction outside the staging VPC with deterministic pseudonymization/removal of names, emails, phone numbers, addresses, payment details, API keys, and tokens.
3. Exclusion of `secret_vault_entries`, `audit_logs`, `users`, and private attachments.
4. SHA-256 verification log confirming zero unredacted PII fields remain.
5. Mandatory deletion/wipe of the staging snapshot after the test window.

---

## 2. Logical Topology (Planned — NOT Provisioned)

```text
Internet (HTTPS only)
  ├── [Optional Frontend Hosting — NOT yet in Terraform]
  │     https://sahar-ai-2-staging.web.app (Firebase Hosting / static Vite SPA)
  │
  └── Cloud Run v2 API: sahar-ai-2-api (non-public allowlist by default)
        SA: sahar-ai-2-runner | 1 vCPU / 1Gi | min=0, max=3 | concurrency=80
        Direct VPC Egress (10.40.0.0/26, private-ranges-only)
        │
        ├── Unix Socket (Cloud SQL Auth Proxy, encrypted) ──► Cloud SQL PG 16 + pgvector
        │                                                     sahar-ai-2-staging-pg16
        │                                                     (db-custom-1-3840, private IP only,
        │                                                      max_connections=50, PITR 7d)
        │
        ├── Private IP + TLS 6378 (AUTH + CA cert) ─────────► Memorystore Redis 7.0 Basic 1 GB
        │                                                     sahar-ai-2-staging-redis7
        │
        ├── Private TCP 3310 (firewall: 10.40.0.0/26 only) ─► GCE ClamAV VM (e2-medium)
        │                                                     sahar-ai-2-staging-clamav
        │                                                     (no external IP; Cloud NAT for freshclam)
        │
        ├── Google APIs (IAM SA auth, private signed URLs) ─► GCS Bucket
        │                                                     sahar-ai-2-staging-attachments
        │
        ├── Secret Manager (pinned versions at runtime) ────► Staging secrets only
        │
        └── Outbound HTTPS (urlGuard.ts SSRF protection) ───► Staging AI / Embedding APIs
                                                              (Gemini embedding 1536-dim +
                                                               optional capped provider keys)

Operator Access (No public SSH)
  └── Cloud IAP (35.235.240.0/20) ──► ClamAV VM OS Login (maintenance only)
```

*Important:* None of the resources above exist yet. All Terraform files under `infra/terraform/` are prepared templates only (`enable_cloud_run_service = false` and `enable_budget_resource = false` by default).

---

## 3. Component-by-Component Architecture

### 3.1 Database — PostgreSQL 16 + `pgvector`
- **Template Source:** `infra/terraform/data.tf`, `services/api/src/db/index.ts`, `infra/db/init.sql`
- **Instance:** `sahar-ai-2-staging-pg16` (`POSTGRES_16`, `ENTERPRISE`, `db-custom-1-3840` — 1 vCPU, 3.75 GB RAM, `ZONAL`, `PD_SSD` 20 GB with autoresize capped at 50 GB).
- **Networking & Encryption:** `ipv4_enabled = false`, `ssl_mode = "ENCRYPTED_ONLY"`, Private Service Access peering (`/20`). Cloud Run connects via the Cloud SQL Auth Proxy Unix socket mount; `DatabaseManager` also enforces `ssl: { rejectUnauthorized: true }` whenever `SQL_SSL=true` on TCP connections.
- **Extensions Required:** `vector` (verified by `DatabaseManager.checkHealth()` via `SELECT extversion FROM pg_extension WHERE extname = 'vector'`) and `pgcrypto` (used by migrations `0000`, `0002`, `0008`).
- **Connection Pool Budget (Critical Sizing Check):**
  - Cloud SQL `max_connections = 50` (`database_flags` in `data.tf`).
  - API `pg.Pool` (`services/api/src/db/index.ts`): `max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 2500`.
  - With `max_instance_count = 3` on Cloud Run: `3 × 10 = 30` peak API connections.
  - Remaining headroom: `50 − 30 = 20` connections for Cloud SQL internal/proxy overhead (~3–5), temporary migration jobs (`1–2`), and emergency DBA inspection.
  - **Scaling Rule:** Do **not** raise `max_instance_count` above `3` or add separate background worker services without either increasing `max_connections` (with proportional RAM sizing) or introducing PgBouncer / Cloud SQL connection pooling.
- **Backups & PITR:** Daily automated backup at `03:00 UTC` (`retained_backups = 7`), Point-in-Time Recovery enabled (`transaction_log_retention_days = 7`), `deletion_protection = true`.
- **Database Users (Intentional Out-of-State Separation):** Database roles/passwords are **not** managed in Terraform so credentials never enter `terraform.tfstate`. Operators create:
  - Dedicated migration/admin role (maps to `SQL_USER` / `SQL_PASSWORD` inside the one-shot migration job — see Section 6 drift note).
  - Least-privilege runtime role `sahar_ai_app` (no `SUPERUSER`, no DDL, `REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs` and append-only event tables).
- **Observability Flags:** `log_checkpoints = on`, `query_insights_enabled = true`.
- **Tenant Isolation Enforcement:** Enforced at the application query layer across Phase 1–6 modules (including `usage_events.tenant_id` introduced in forward-only migration `0013`) and verified by live cross-tenant acceptance tests (`SEC-01`). PostgreSQL Row-Level Security (RLS) is not enabled in migrations `0000`–`0013`.
- **Restore Testing:** Periodic restore to a temporary isolated Cloud SQL clone (never overwriting active staging) to validate `pgvector` HNSW indexes, append-only triggers, `schema_migrations`, and row counts (see `PHASE6_STAGING_OPERATIONS_RUNBOOK.md`).

### 3.2 Cache, Rate Limiting & Ephemeral State — Memorystore Redis 7
- **Template Source:** `infra/terraform/data.tf`, `services/api/src/config/env.ts`
- **Instance:** `sahar-ai-2-staging-redis7` (`BASIC`, `1 GB`, `REDIS_7_0`, `PRIVATE_SERVICE_ACCESS`, `auth_enabled = true`, `transit_encryption_mode = "SERVER_AUTHENTICATION"`, port `6378`).
- **Security & TLS:** `assertStagingProdSecurityConfig()` (`services/api/src/config/env.ts`) fails closed at startup unless `REDIS_TLS=true` and either `REDIS_TLS_CA_CERT_PEM` or `REDIS_TLS_CA_CERT_PATH` is set.
- **CA Rotation Strategy:** During Google-managed CA rotation, stage both active and upcoming server CA PEM blocks in `REDIS_TLS_CA_CERT_PEM` (dual-CA bundle), roll out a new Cloud Run revision, verify `/readyz`, then remove the expired CA after rotation finishes.
- **Persistence & Recovery Limitations:** Memorystore `BASIC` tier provides **no replication, no automated failover, and no persistence SLA**. Treat Redis strictly as ephemeral state (rate limits, short-lived leases/locks, cache). Authoritative state for workflows, checkpoints, approvals, conversations, evaluations, and marketplace records lives solely in PostgreSQL.
- **Failure Behavior:** On Redis outage, `/readyz` returns `503` (dependency check `redis` fails) and protected distributed state paths fail closed rather than silently downgrading to process-local memory in strict mode.
- **Cost/Pause Limitation:** Memorystore **cannot be paused**. To stop billing during idle periods, destroy it via `enable_redis = false`; recreating provisions a new IP, AUTH string, and server CA certificate that must be updated in Secret Manager before starting the API.

### 3.3 Storage & File Security — Private GCS + ClamAV
- **Template Source:** `infra/terraform/storage.tf`, `infra/terraform/clamav.tf`
- **Bucket:** `sahar-ai-2-staging-attachments` (`STANDARD`, `europe-west1`, `uniform_bucket_level_access = true`, `public_access_prevention = "enforced"`, `force_destroy = false`, encryption via Google-managed keys by default; CMEK optional if later required).
- **Retention & Soft Delete:** `soft_delete_policy = 604800s` (7 days). Object versioning is **disabled**. Lifecycle rules: abort incomplete multipart uploads after `1 day`; delete objects under `private/test-` after `30 days`. **No WORM / Bucket Lock** is configured on this staging attachment bucket (future compliance archival for append-only audit exports requires a separate locked bucket per `docs/operations/EVENT_RETENTION_POLICY.md`).
- **Access Pattern:** Only `sahar-ai-2-runner` holds scoped bucket IAM access. Clients upload/download solely via short-lived V4 signed URLs (`GCS_SIGNED_URL_TTL_SECONDS`, default `120s`, bounded `30–900s`).
- **Malware Scanning (ClamAV):**
  - GCE VM `sahar-ai-2-staging-clamav` (`e2-medium`, Debian 12, 20 GB `pd-balanced`, shielded Secure Boot / vTPM / integrity monitoring, OS Login enabled, **no external IP**).
  - Firewall permits TCP `3310` strictly from `10.40.0.0/26` (Cloud Run Direct VPC Egress subnet).
  - SSH maintenance strictly via IAP (`35.235.240.0/20`).
  - Outbound `freshclam` signature updates traverse Cloud NAT.
  - **Fail-Closed Gate:** `MALWARE_SCANNER_MODE=clamd` is mandatory in strict mode. Phase 3 attachments and Phase 6.2 Knowledge Base ingestion **both reject** any file where `attachments.scan_status !== 'clean'` (`422 ATTACHMENT_NOT_CLEAN`). If `clamd` is unreachable or times out (`CLAMD_TIMEOUT_MS=10000`), uploads fail closed with `503` (never marked clean).

### 3.4 AI & Embedding Providers
- **Template Source:** `services/api/src/config/env.ts`, `infra/terraform/secrets.tf`
- **Mandatory Embedding Provider (Strict Mode):** `EMBEDDING_PROVIDER=gemini`, `EMBEDDING_MODEL=gemini-embedding-001`, `EMBEDDING_DIMENSIONS=1536`, `EMBEDDING_TIMEOUT_MS=15000`, `EMBEDDING_API_KEY` from staging Secret Manager.
  - Startup check refuses staging launch unless `EMBEDDING_DIMENSIONS === 1536` (matching `vector(1536)` on `memories` and `knowledge_chunks`).
  - Runtime validates every returned vector via `validateEmbeddingVector` (`NaN`, `Infinity`, dimension mismatch → `502`).
- **Optional Staging LLM Providers:** Secret Manager shells exist for `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`. Populate **only** staging-specific, low-budget, revocable keys; leave unused providers unset.
- **Timeouts, SSRF & Spend Guardrails:**
  - `AI_DEFAULT_TIMEOUT_MS=45000` (bounded `1000–180000`).
  - `AI_ALLOW_PRIVATE_URLS=false` (hard-enforced in strict mode; outbound URLs pass through `lib/urlGuard.ts`).
  - `AGENT_DAILY_TENANT_COST_CAP_USD=10.0`, `AGENT_MAX_COST_USD=1.0`, `AGENT_MAX_STEPS=12`, `AGENT_MAX_INPUT_TOKENS=50000`, `AGENT_MAX_OUTPUT_TOKENS=16000`.
  - Phase 6.4 LLM-as-a-judge defaults to **disabled per tenant** (`eval_tenant_configs.llm_judge_allowed_by_tenant = FALSE`).
- **Health Checks:** `/readyz` checks embedding provider configuration (`embeddings` probe — verifies configured provider/model/dimensions/key presence without making paid generation calls on every probe). Live embedding verification is performed explicitly in acceptance test `P3-04` and `INF-06`.

### 3.5 Application Infrastructure (API, Frontend, Workers, Observability)
- **API Service (`sahar-ai-2-api`):** Cloud Run v2 (`infra/terraform/cloudrun.tf`).
  - `min_instance_count = 0`, `max_instance_count = 3`, `1` vCPU, `1Gi` RAM, `max_instance_request_concurrency = 80`, `timeout = 300s`, non-root container user `saharai`, listens on `PORT=8080`.
  - Probes: startup and liveness HTTP probes on `/healthz:8080`.
  - Access: non-public by default (`cloud_run_invoker_members = []`); grant IAM invoker access only to approved staging operators/IAP proxy.
  - Required container image registry: Artifact Registry `europe-west1-docker.pkg.dev/sahar-ai-2-staging/sahar-ai-2/api` (keep 5 recent, delete older than 30 days).
- **Frontend Service (Gap — Not Yet in Terraform):**
  - `apps/web` builds to static SPA assets (Vite, `707.47 kB` / `185.48 kB` gzip entry chunk + 11 lazy-split chunks).
  - `terraform.tfvars.example` references `web_origin = "https://sahar-ai-2-staging.web.app"`, and `apis.tf` enables `firebase.googleapis.com` and `identitytoolkit.googleapis.com`, **but no Firebase Hosting / Cloud Storage CDN deployment resource is currently defined in `infra/terraform/`**.
  - Before staging acceptance with browser UI, provision Firebase Hosting (preferred for staging SPA) or private static hosting inside `sahar-ai-2-staging`.
- **Background Worker Process (Gap — Not Yet in Terraform):**
  - There is currently **no standalone Cloud Run worker service or Cloud Run Job** defined in `infra/terraform/` for:
    - Database migrations (`node services/api/dist/src/db/migrate.js`)
    - Async Knowledge Base ingestion (`knowledge_ingestion_jobs`)
    - Scheduled agent/workflow execution (both currently disabled by default: `AGENT_SCHEDULER_ENABLED=false`, `WORKFLOW_TRIGGERS_ENABLED=false`)
    - Evaluation runs (`eval_runs`)
  - For initial staging acceptance, migrations run as a dedicated one-shot Cloud Run Job using SA `sahar-ai-2-migrator`, and KB/eval/workflow jobs run via API-invoked in-process paths (respecting the `max_connections=50` pool budget). If a separate worker service is introduced later, reduce API/worker pool limits or add pooling.
- **Structured Logging & Error Monitoring:**
  - API uses structured JSON logging (`services/api/src/lib/logger.ts`, `LOG_LEVEL=info`) written to stdout/stderr and ingested automatically by Cloud Logging.
  - Secret redaction scrubs API keys, Bearer tokens, PEM blocks, and vault values before logging or audit insertion.
  - **Gap:** Cloud Monitoring uptime checks, log-based error metrics, and alert policies are **not** yet defined in Terraform (only the billing budget alert channel exists). See `PHASE6_STAGING_OPERATIONS_RUNBOOK.md` for recommended alerts.

---

## 4. Configuration vs Secret Manager Separation

### 4.1 Non-Secret Configuration (Environment Variables / `terraform.tfvars`)

| Variable | Staging Target Value | Source / Notes |
|---|---|---|
| `NODE_ENV` / `APP_ENV` | `production` / `staging` | Activates `assertStagingProdSecurityConfig()` strict mode. |
| `PORT` / `BIND_HOST` | `8080` / `0.0.0.0` | Cloud Run runtime contract. |
| `WEB_ORIGIN` | `https://sahar-ai-2-staging.web.app` | Exact CORS allowlist origin. |
| `LOG_LEVEL` | `info` | Structured JSON logs. |
| `SQL_HOST` / `SQL_PORT` / `SQL_DB_NAME` / `SQL_USER` / `SQL_SSL` | `/cloudsql/<PROJECT>:<REGION>:<INSTANCE>` / `5432` / `sahar_ai_2_staging` / `sahar_ai_app` / `false` (Unix socket) | `SQL_SSL=true` required if connecting via TCP. |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_DB` / `REDIS_TLS` | `<PRIVATE_IP>` / `6378` / `0` / `true` | TLS mandatory in strict mode. |
| `FIREBASE_PROJECT_ID` | `sahar-ai-2-staging` | Must NOT equal production Firebase project. |
| `SUPER_ADMIN_EMAILS` / `SUPER_ADMIN_FIREBASE_UIDS` | Dedicated staging operator allowlist | Never use personal prod-only accounts if avoidable. |
| `ATTACHMENT_STORAGE_BACKEND` / `GCS_ATTACHMENTS_BUCKET` / `GCS_SIGNED_URL_TTL_SECONDS` | `gcs` / `sahar-ai-2-staging-attachments` / `120` | Mandatory `gcs` in strict mode. |
| `MALWARE_SCANNER_MODE` / `CLAMD_HOST` / `CLAMD_PORT` / `CLAMD_TIMEOUT_MS` | `clamd` / `<CLAMAV_INTERNAL_IP>` / `3310` / `10000` | Fail-closed scanning. |
| `EMBEDDING_PROVIDER` / `EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | `gemini` / `gemini-embedding-001` / `1536` | Exact `1536` required to match `vector(1536)`. |
| `AI_ALLOW_PRIVATE_URLS` | `false` | Hard SSRF safeguard (mandatory `false`). |
| `SAHAR_UZ_ENABLE_WRITES` | `false` | Business writes disabled. |
| `MCP_ALLOW_STDIO` | `false` | Stdio MCP transport disabled. |
| `MCP_EXTERNAL_EXECUTION_ENABLED` | `false` | **Pin explicitly** (currently relies on code default — see Section 6). |
| `AGENT_SCHEDULER_ENABLED` | `false` | **Pin explicitly** (currently relies on code default — see Section 6). |
| `WORKFLOW_TRIGGERS_ENABLED` | `false` | **Pin explicitly** (currently relies on code default — see Section 6). |
| `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED` | `false` | **Pin explicitly** (currently relies on code default — see Section 6). |
| `AGENT_MAX_STEPS` / `AGENT_MAX_COST_USD` / `AGENT_DAILY_TENANT_COST_CAP_USD` | `12` / `1.0` / `10.0` | Bounded staging safety limits. |

### 4.2 Staging Secrets (Secret Manager Shells in `infra/terraform/secrets.tf`)

| Secret ID | IAM Accessor SA | Purpose | Status in `secrets.tf` |
|---|---|---|---|
| `SQL_PASSWORD` | `sahar-ai-2-runner` | Runtime `sahar_ai_app` DB password | Shell declared |
| `SQL_ADMIN_PASSWORD` | `sahar-ai-2-migrator` | One-shot migration/admin role password | Shell declared |
| `REDIS_PASSWORD` | `sahar-ai-2-runner` | Memorystore AUTH string | Shell declared |
| `REDIS_TLS_CA_CERT_PEM` | `sahar-ai-2-runner` | Memorystore server CA cert PEM (supports dual-CA during rotation) | Shell declared |
| `VAULT_MASTER_KEY` | `sahar-ai-2-runner` | Base64 32-byte AES-256-GCM master key (kept outside PG) | Shell declared |
| `EMBEDDING_API_KEY` | `sahar-ai-2-runner` | Dedicated low-quota staging Gemini embedding key | Shell declared |
| `GEMINI_API_KEY` | `sahar-ai-2-runner` | Optional staging chat/eval key | Shell declared (optional) |
| `ANTHROPIC_API_KEY` | `sahar-ai-2-runner` | Optional staging provider key | Shell declared (optional) |
| `OPENAI_API_KEY` | `sahar-ai-2-runner` | Optional staging provider key | Shell declared (optional) |
| `DEEPSEEK_API_KEY` | `sahar-ai-2-runner` | Optional staging provider key | Shell declared (optional) |
| `GROQ_API_KEY` | `sahar-ai-2-runner` | Optional staging provider key | Shell declared (optional) |
| `OPENROUTER_API_KEY` | `sahar-ai-2-runner` | Optional staging provider key | Shell declared (optional) |
| `ANALYTICS_PSEUDONYM_SECRET` | `sahar-ai-2-runner` (planned) | Keyed HMAC-SHA256 key for HITL operator pseudonyms (`DEF-06`) | **MISSING — add before apply!** |

### 4.3 Prohibited Secrets in Staging
- SAHAR.UZ production database passwords, Firebase service account keys, or Telegram bot tokens.
- Production `VAULT_MASTER_KEY` or `VAULT_PREVIOUS_MASTER_KEYS`.
- Uncapped production AI provider keys.
- Any secret stored inside `.env` committed to Git, `terraform.tfvars`, `terraform.tfstate`, Docker image layers, or frontend `VITE_*` variables.

---

## 5. Required GCP APIs (`infra/terraform/apis.tf`)

The staging project template enables 16 APIs: `artifactregistry`, `billingbudgets`, `cloudresourcemanager`, `compute`, `firebase`, `iam`, `iap`, `identitytoolkit`, `logging`, `monitoring`, `redis`, `run`, `secretmanager`, `servicenetworking`, `sqladmin`, and `storage`. None have been enabled by this task.

---

## 6. Discovered Template & Configuration Drift (Pre-Provisioning Actions)

Inspection of the repository uncovered concrete drift between the Phase 3-era infrastructure templates and the completed Phase 6 codebase. Because this is a documentation-only task, **no code or config files were modified**. Resolve these items in a dedicated approved change before running `terraform apply`:

| # | Area | Observed Drift (Evidence) | Impact if Unresolved | Recommended Action |
|---|---|---|---|---|
| **D-1** | `ANALYTICS_PSEUDONYM_SECRET` missing | Absent from `infra/terraform/secrets.tf`, `infra/cloudrun/service.staging.yaml`, and `.env.staging.example` (only present in `.env.example` and `services/api/src/config/env.ts`). | In strict mode, `stats.ts` falls back to a per-process ephemeral CSPRNG key; HITL operator pseudonyms drift on every Cloud Run restart. | Add Secret Manager shell + `runner` IAM + Cloud Run env binding before Phase 6 analytics acceptance. |
| **D-2** | Phase 6 safety kill-switches not pinned | `MCP_EXTERNAL_EXECUTION_ENABLED`, `AGENT_SCHEDULER_ENABLED`, `WORKFLOW_TRIGGERS_ENABLED`, and `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED` are absent from `cloudrun.tf`, `service.staging.yaml`, and `.env.staging.example`. | Relies purely on application code defaults instead of explicit infrastructure-as-code policy. | Explicitly pin all four to `"false"` in `cloudrun.tf`, `service.staging.yaml`, and `.env.staging.example`. |
| **D-3** | Stale Phase 3 metadata/comments | `services/api/src/routes/health.ts:13` sets `CURRENT_PLATFORM_PHASE = 3`; `infra/terraform/versions.tf:47` & `service.staging.yaml:12` label `phase-3`; `infra/terraform/iam.tf:21` states `"SQL migrations 0000-0003."`; `docker-compose.yml:41` states `"(0000–0006+)"`. | Confuses operators during rollout and health-check verification (also `live-health-check.sh` expects `phase=3`). | Update labels, health metadata, IAM descriptions, and `live-health-check.sh` expectations together before live Phase 6 acceptance. |
| **D-4** | Migrator env var mapping | `services/api/src/db/migrate.ts` reads `env.sql.user` / `env.sql.password` (`SQL_USER` / `SQL_PASSWORD`), not `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD`. | A Cloud Run migrator job injecting `SQL_ADMIN_PASSWORD` without mapping it to `SQL_PASSWORD` would fail authentication or use wrong credentials. | In the migration Job spec, explicitly map `SQL_USER=<admin_role>` and `SQL_PASSWORD` from secret `SQL_ADMIN_PASSWORD`. |
| **D-5** | Remote Terraform state commented out | `infra/terraform/versions.tf:25-28` leaves `backend "gcs"` commented out (`sahar-ai-2-staging-tfstate`). | Running `terraform apply` without a remote private GCS backend risks local state loss or accidental state exposure. | Create private versioned GCS tfstate bucket and enable backend before `terraform init`. |
| **D-6** | Missing TF resources for Frontend / Worker / Migration Job / Alerts | `infra/terraform/` defines `sahar-ai-2-api` only; no Firebase Hosting site resource, no worker service/Cloud Run Job, and no Cloud Monitoring alert policies/uptime checks. | Manual setup steps required unless codified before staging launch. | Codify migration Cloud Run Job, frontend hosting config, and core Monitoring alerts before full staging launch. |
| **D-7** | Automated backup restore script missing | No automated restore-verification script exists in `scripts/staging/`. | Backup restore drills rely on manual `gcloud` commands. | Create and validate a non-destructive restore drill script during staging setup. |
