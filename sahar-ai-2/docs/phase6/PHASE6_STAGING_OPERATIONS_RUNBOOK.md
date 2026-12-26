# SAHAR AI 2.0 — Phase 6 Staging Operations Runbook

**Document Status:** Operations Runbook & Alerting Blueprint ONLY (NO Cloud Monitoring policies provisioned yet)  
**Target Environment:** `sahar-ai-2-staging` (`europe-west1`) — `ON-DEMAND` isolated staging  
**Cross-References:** `COST_CONTROLS_AND_OPERATIONS.md`, `DATABASE_MIGRATION_BACKUP_RECOVERY.md`, `docs/operations/EVENT_RETENTION_POLICY.md`, `PHASE6_STAGING_ARCHITECTURE.md`

> **Threshold Disclaimer:** Every numeric alert threshold in Section 2 is an **initial staging recommendation**, *not* a verified production SLA or empirically tuned value. Recalibrate after 14–30 days of live staging telemetry before promoting to production.

---

## 1. Core Observability Surfaces

| Surface | Primary Source | What to Check |
|---|---|---|
| **API Health & Readiness** | `GET /healthz` (liveness), `GET /readyz` (6 deps: `postgres`, `redis`, `firebaseAuth`, `gcsStorage`, `malwareScanner`, `embeddings`) | HTTP `200`, per-dependency latency and status, revision digest. *(Note drift `D-3`: `health.ts` currently reports `phase: 3` until updated.)* |
| **Structured Logs** | Cloud Logging (JSON stdout from `services/api/src/lib/logger.ts`) | `level: "error"`, `requestId`, `tenantId`, `event`, HTTP `5xx`, auth/RBAC denials, fail-closed `503`s. Never contain raw secrets. |
| **PostgreSQL 16** | Cloud SQL Insights + Metrics + `log_checkpoints = on` | Active connections vs `max_connections = 50`, CPU, RAM, SSD utilization (max 50 GB autoresize), slow queries, deadlocks, replication/WAL lag, backup status. |
| **Redis 7** | Memorystore Metrics | Memory usage vs 1 GB Basic cap, evicted keys, connection errors, rejected commands, TLS CA expiry timeline. |
| **GCS & ClamAV** | GCS Metrics + GCE VM Ops Agent / `freshclam` logs | 4xx/5xx access errors, bucket size, soft-delete volume, VM CPU/RAM/disk, `clamav-daemon` uptime, `freshclam` last signature update timestamp. |
| **Phase 6 Operational Queues** | PostgreSQL read-only aggregate SQL queries | `knowledge_ingestion_jobs` backlog/failures, `workflow_runs` & `agent_runs` stuck/failed counts, `eval_runs` status, overdue `approval_requests` / `mcp_approvals`. |
| **AI Providers & Spend** | `usage_events` table + GCP Billing Budget (`$150/mo` alert-only) | Error rates (`429`, `5xx`, timeout), latency p95, embedding dim validation errors, daily USD spend per tenant vs caps (`$10/day` agent cap). |

*Gap Note (`D-6`):* Only the billing budget notification channel exists in `infra/terraform/budget.tf`. Uptime checks, log-based metrics, and Cloud Monitoring alert policies should be codified before continuous staging operation.

---

## 2. Recommended Initial Alert Thresholds *(Recommendations — NOT Verified Production Values)*

| Category | Metric / Signal | Warning *(Recommended)* | Critical *(Recommended)* | Initial Operator Action |
|---|---|---|---|---|
| **App Health** | `/healthz` or `/readyz` uptime check failures | 1 failed check (`>1 min`) | 2 consecutive failed checks (`>3 min`) | Inspect failing dependency in `/readyz` JSON and recent Cloud Run logs. |
| **API Errors** | HTTP `5xx` ratio (5-min window) | `> 2%` (min 20 reqs) | `> 5%` (min 20 reqs) | Check recent revision rollout, DB pool timeouts, Redis TLS, or provider outages. |
| **API Latency** | HTTP p95 latency (excluding streaming/LLM) | `> 1,500 ms` | `> 3,000 ms` | Check Cloud SQL Query Insights and cold-start counts (`min_instance_count=0`). |
| **DB Connections** | Active PG connections / `max_connections (50)` | `> 30` (`60%`) | `> 40` (`80%`) | Check API instance count (`max=3` × pool `10` = `30`), idle-in-transaction sessions, or stuck jobs. |
| **DB Resources** | Cloud SQL CPU / Memory / Disk | CPU `>70%` or Disk `>75%` (`15 GB` of `20 GB`) | CPU `>85%` or Disk `>85%` (`42.5 GB` of `50 GB` cap) | Inspect heavy HNSW/FTS queries, `usage_events` growth, or raise disk ceiling. |
| **DB Backups** | Automated backup age / status | Backup age `> 28 h` | Backup `FAILED` or age `> 36 h` | Trigger manual on-demand backup immediately; verify IAM/quota/maintenance logs. |
| **Redis Memory & Health** | Memory usage (`1 GB` Basic) / evicted keys | `> 70%` memory or any eviction | `> 85%` memory or TLS/connection error spike | Inspect rate-limit key TTLs; recall Basic tier cannot auto-failover. |
| **Redis TLS Expiry** | Managed Server CA expiration | `< 30 days` remaining | `< 7 days` remaining | Perform dual-CA PEM rollover in `REDIS_TLS_CA_CERT_PEM` and deploy new revision. |
| **Worker / Job Queue** | Pending/queued `knowledge_ingestion_jobs` or `eval_runs` | Age `> 15 min` or `> 20` queued | Age `> 60 min` or `> 50` queued | Inspect worker/API ingestion logs, `clamd` health, and Gemini embedding rate limits. |
| **Failed Executions** | `workflow_runs` / `agent_runs` / `knowledge_ingestion_jobs` failure rate | `> 10%` over 30 min (min 5 runs) | `> 25%` over 30 min or `>= 5` consecutive failures | Check provider errors, checkpoint errors, approval timeouts, or DB constraints. |
| **Stuck Leases** | `agent_runs` / `workflow_runs` in `running` past lease expiry | `>= 1` run stale `> 5 min` | `>= 3` runs stale `> 15 min` | Verify instance crash logs and lease recovery; do not blindly force-complete. |
| **Approval Backlog** | Pending `approval_requests` / `mcp_approvals` past SLA / expiring | `>= 3` pending within `15 min` of expiry | Any `high`/`critical` risk approval overdue `> 1 h` | Notify staging `ADMIN` reviewers; never auto-approve expired requests. |
| **ClamAV / Storage** | `clamd` TCP `3310` unreachable / scan `503`s | `>= 1` scan timeout (`10s`) | `>= 2` consecutive `503` scan failures | Check GCE VM status via IAP, `clamav-daemon` service, and RAM (`e2-medium`). |
| **ClamAV Signatures** | `freshclam` signature DB age | `> 24 h` stale | `> 72 h` stale | Verify Cloud NAT outbound path from `10.40.1.0/28` and run `freshclam` via IAP. |
| **AI Provider Errors** | `429` / `5xx` / timeout rate in `usage_events` | `> 5%` over 15 min | `> 15%` over 15 min | Check staging provider quota/key status; reduce test concurrency. |
| **Embedding Integrity** | Dimension mismatch (`502`) or `NaN`/`Infinity` errors | `>= 1` event | `>= 3` events in 10 min | Freeze KB ingestion; verify `EMBEDDING_MODEL=gemini-embedding-001` and `1536` dims. |
| **Audit Fail-Closed** | `503` from mandatory audit write / `analytics.read` / override audit | `>= 1` event | `>= 2` events in 5 min | Treat as P1 governance incident; do **not** bypass audit checks. |
| **Usage & Budget** | GCP billing budget (`$150/mo`, **alert only!**) | `25%` (`$37.50`) / `50%` (`$75`) | `80%` (`$120`) / `100%` (`$150`) actual or forecast | Review idle resources (Redis/SQL/ClamAV) and variable AI spend; apply Section 5 stop steps if unbudgeted. |
| **Restore Drill** | Days since last verified restore drill | `> 30 days` | `> 60 days` (before any major release) | Schedule non-destructive Cloud SQL backup restore test to isolated clone. |

---

## 3. Useful Read-Only Operational Queries (Staging DB Only)

Run only against `sahar-ai-2-staging-pg16` with read-only credentials (never expose user PII in shared tickets):

```sql
-- 1. Active connections vs max_connections
SELECT state, count(*) FROM pg_stat_activity GROUP BY state ORDER BY count(*) DESC;

-- 2. Ingestion job backlog & failures (last 24h)
SELECT status, count(*) FROM knowledge_ingestion_jobs
WHERE created_at > now() - interval '24 hours' GROUP BY status;

-- 3. Workflow & Agent run status (last 24h)
SELECT status, count(*) FROM workflow_runs
WHERE created_at > now() - interval '24 hours' GROUP BY status;

SELECT status, count(*) FROM agent_runs
WHERE created_at > now() - interval '24 hours' GROUP BY status;

-- 4. Pending HITL approvals & overdue count
SELECT risk_level, count(*),
       count(*) FILTER (WHERE expires_at < now()) AS expired_pending
FROM approval_requests WHERE status = 'pending' GROUP BY risk_level;

-- 5. Daily tenant AI usage & estimated USD spend (requires migration 0013)
SELECT date_trunc('day', created_at) AS day, tenant_id, modality,
       count(*) AS requests, round(sum(estimated_cost_usd), 4) AS est_usd
FROM usage_events
WHERE created_at > now() - interval '7 days'
GROUP BY 1, 2, 3 ORDER BY 1 DESC, 5 DESC;
```

---

## 4. Incident Response Process

### 4.1 Severity Levels

| Severity | Definition | Target Ack (Staging) | Escalation |
|---|---|---|---|
| **SEV-1 (Critical)** | Suspected cross-tenant leak, secret exposure, audit integrity failure, unauthorized external execution, or accidental prod touch. | Immediate (`< 15 min`) | Freeze staging immediately; rotate affected staging secrets; notify platform & security owners. |
| **SEV-2 (High)** | Staging API down (`/readyz` `503`), PostgreSQL unavailable, ClamAV down blocking all uploads, runaway AI spend. | `< 1 hour` | Engage kill switches / rollback revision / restore backup. |
| **SEV-3 (Medium)** | Single module failing (e.g., evals/RAG degradation), Redis eviction warnings, `freshclam` stale `> 24h`. | Next business window | Diagnose via logs, fix forward, verify regression test. |
| **SEV-4 (Low)** | Advisory bundle size warning, non-critical stale label, budget `25%` alert. | Planned backlog | Track for next staging maintenance cycle. |

### 4.2 Triage & Containment Playbook
1. **Verify Scope & Protect Isolation:** Confirm incident is inside `sahar-ai-2-staging` only. Confirm zero impact on SAHAR.UZ production.
2. **Apply Immediate Kill Switches (Fastest Containment):** Deploy Cloud Run env update (no code rebuild needed) setting affected flag(s) to `"false"`:
   - `SAHAR_UZ_ENABLE_WRITES=false` (always keep `false` in staging)
   - `MCP_EXTERNAL_EXECUTION_ENABLED=false`
   - `MCP_ALLOW_STDIO=false`
   - `AGENT_SCHEDULER_ENABLED=false`
   - `WORKFLOW_TRIGGERS_ENABLED=false`
   - `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false`
   - To stop all API traffic during SEV-1: remove `cloud_run_invoker_members` or route to a maintenance revision returning `503`.
3. **Preserve Evidence:** Export sanitized Cloud Logging slice, revision digest, `audit_logs` counts, and incident timestamps before restarting crashed instances or deleting resources.
4. **Recover Safely:**
   - Bad API revision → shift Cloud Run traffic back to prior verified digest.
   - Bad Redis CA → stage dual-CA bundle in `REDIS_TLS_CA_CERT_PEM`, redeploy.
   - ClamAV down → connect via IAP (`gcloud compute ssh sahar-ai-2-staging-clamav --tunnel-through-iap`), inspect `systemctl status clamav-daemon`, RAM/OOM (`dmesg`), and `freshclam` logs.
   - Secret compromised → disable compromised staging Secret Manager version, create new version, revoke key at provider console, deploy new Cloud Run revision. Never rotate production secrets from staging runbook.
   - DB corruption → restore latest verified Cloud SQL backup to a **new isolated instance**, validate `schema_migrations`, row counts, and HNSW indexes before cutover.
5. **Post-Incident Review:** Document timeline, root cause, whether offline tests missed the condition, required regression test, and update thresholds in Section 2.

---

## 5. Safe `ON-DEMAND` Stop & Start Procedures (Cost Control)

Aligned with `docs/staging/COST_CONTROLS_AND_OPERATIONS.md`:

### Stopping Staging (Idle Window)
1. Confirm no active acceptance tests or pending ingestion/migration jobs.
2. Stop ClamAV VM (`enable_clamav_vm = false` or GCE stop — preserves boot disk).
3. Stop Cloud SQL instance (`enable_cloud_sql_running = false` / `activation_policy = NEVER` — retains data & backups; storage continues billing).
4. **Redis Decision:** Memorystore `BASIC` **cannot be paused**.
   - Short pause (`< 3–4 days`): optionally keep Redis running (~$1.10–$1.30/day) to avoid re-issuing AUTH/CA secrets.
   - Extended pause (`>= 1 week`): destroy via `enable_redis = false` to stop ~$34–$39/mo billing.
5. Cloud Run (`min_instance_count = 0`) scales to zero automatically with no manual action required.

### Starting Staging
1. Start Cloud SQL (`enable_cloud_sql_running = true`) and wait until status is `RUNNABLE`.
2. Start ClamAV VM (`enable_clamav_vm = true`) and allow `freshclam` to update signatures if stopped `> 24h`.
3. If Redis was destroyed: recreate (`enable_redis = true`), then update `REDIS_HOST`, Secret Manager `REDIS_PASSWORD`, and Secret Manager `REDIS_TLS_CA_CERT_PEM` with the **newly issued** values before starting the API revision.
4. Deploy/check API Cloud Run revision, verify `GET /healthz` (`200`) and `GET /readyz` (`200` across all 6 checks).

---

## 6. Periodic Maintenance Cadence

| Cadence | Task | Notes |
|---|---|---|
| **Before every release** | Run `check-security-isolation.mjs`, verify migration SHA-256 checksums, capture on-demand pre-migration Cloud SQL backup. | Required gate. |
| **Monthly (recommended)** | Execute non-destructive Cloud SQL backup restore drill to temporary clone; verify `pgvector`, triggers, and `schema_migrations`; delete clone immediately after verification. | Prevents silent backup rot and controls extra disk cost. |
| **Monthly (recommended)** | Review `usage_events`, GCP billing report vs `$150/mo` budget, and revoke any unused optional staging AI provider keys. | Prevents idle/orphan spend. |
| **Before CA expiry** | Dual-CA rotation for Memorystore `REDIS_TLS_CA_CERT_PEM`. | Zero-downtime TLS rollover. |
| **Quarterly (recommended)** | Rotate staging `ANALYTICS_PSEUDONYM_SECRET` (if pseudonym unlinkability desired) and test staging `VAULT_MASTER_KEY` version rotation (`VAULT_PREVIOUS_MASTER_KEYS`). | Keep version history safe before removing old keys. |
