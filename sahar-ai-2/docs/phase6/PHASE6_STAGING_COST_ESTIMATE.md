# SAHAR AI 2.0 — Phase 6 Staging Cost Estimate

**Document Status:** Planning Estimate ONLY (**NOT a formal Google Cloud or AI provider quote; NO resources provisioned**)  
**Region Basis:** `europe-west1` (Belgium), USD/month, on-demand pricing assumptions (no committed-use discounts)  
**Cross-Reference:** Reconciles with `sahar-ai-2/docs/staging/COST_CONTROLS_AND_OPERATIONS.md` and `sahar-ai-2/infra/terraform/budget.tf` (`$150/mo` alert-only budget)

> **Pricing Disclaimer:** All dollar amounts below are **order-of-magnitude planning estimates** derived from typical GCP `europe-west1` list pricing tiers and the existing repository Terraform template (`db-custom-1-3840`, Redis Basic 1 GB, `e2-medium` ClamAV, Cloud Run `min=0`). Actual invoices vary with exchange rates, usage duration, egress, storage growth, log volume, tax, and provider price changes. Confirm exact quotes in the Google Cloud Pricing Calculator and AI provider rate cards before approving spend.

---

## 1. Scenario Definitions

| Scenario | Intended Use | Always-On vs ON-DEMAND | Terraform Alignment |
|---|---|---|---|
| **Minimal Staging** | Short test sprints (stop SQL + ClamAV + delete Redis when idle); ~40–60 active compute hours/month | `ON-DEMAND` (aggressive stop/destroy when idle) | Matches `infra/terraform/` with `enable_cloud_sql_running=false`, `enable_clamav_vm=false`, `enable_redis=false` between sprints |
| **Recommended Staging** | Active Phase 3 + Phase 6 staging acceptance & QA; business-day usage or continuous low-scale baseline | Baseline shown both **24×7 Always-On** (matches `COST_CONTROLS_AND_OPERATIONS.md`) and **Idle (Redis kept)** | **Direct match to current `infra/terraform/` defaults** (`db-custom-1-3840`, Redis Basic 1 GB, `e2-medium`, Cloud Run `min=0/max=3`) |
| **Expanded Staging** | Concurrent load testing, multi-tenant QA, dedicated worker service, HA Redis evaluation | 24×7 Always-On (requires future TF sizing changes) | Exceeds current `infra/terraform/` defaults (higher SQL RAM / `max_connections`, Redis Standard HA or larger tier, dedicated worker) |

---

## 2. Fixed Monthly Infrastructure Cost Estimates (USD/month — Excludes AI Usage)

| Cost Component | Minimal Staging *(~50h active, stopped/deleted idle)* | Recommended Staging *(Current TF — 24×7 Always-On)* | Expanded Staging *(Larger QA / Load Test — 24×7)* | Notes & Assumptions |
|---|---:|---:|---:|---|
| **PostgreSQL 16 (Cloud SQL)** | `$8 – $14` *(disk + backups retained; ~50h compute)* | `$55 – $68` *(`db-custom-1-3840`, zonal, 20 GB PD_SSD, 7d backup/PITR)* | `$155 – $210` *(`db-custom-2-7680` or HA zonal+replica, 50 GB PD_SSD, higher `max_connections`)* | Storage (~$0.17–$0.20/GB-mo SSD + backups) bills even when stopped. Compute stops via `activation_policy=NEVER`. |
| **Redis 7 (Memorystore)** | `$2 – $4` *(created only during active test days, then deleted)* | `$34 – $39` *(Basic 1 GB, 24×7)* | `$85 – $115` *(Standard HA 1–2 GB, 24×7)* | Basic tier **cannot pause** — must destroy (`enable_redis=false`) to stop billing. |
| **ClamAV VM (GCE)** | `$3 – $6` *(20 GB `pd-balanced` disk + ~50h `e2-medium`)* | `$24 – $30` *(`e2-medium` 24×7 + 20 GB `pd-balanced`)* | `$26 – $35` *(`e2-medium`/`e2-standard-2` + ops monitoring)* | Private IP only; no external IP fee. |
| **Cloud Run API (+ Optional Worker)** | `$0 – $2` *(`min=0`, low requests, within/near free tier)* | `$0 – $5` *(`min=0, max=3`, 1 vCPU/1Gi, scale-to-zero)* | `$25 – $65` *(`min=1`, higher concurrency + separate worker service)* | Billing only on active request/CPU time when `min=0`. |
| **GCS Storage (Attachments + Soft Delete)** | `$0.2 – $1` *(< 5 GB synthetic fixtures)* | `$0.5 – $2` *(< 25 GB staging docs + 7d soft delete)* | `$2 – $8` *(50–200 GB load test fixtures)* | `STANDARD` `europe-west1`; lifecycle deletes `private/test-` after 30d. |
| **Network (Cloud NAT + Egress)** | `$1 – $3` *(minimal `freshclam` traffic)* | `$2 – $6` *(Cloud NAT gateway + minimal outbound)* | `$8 – $20` *(higher NAT data processing + egress)* | Direct VPC Egress avoids Serverless VPC Access connector (`e2-micro` pair saves ~$12–$15/mo). |
| **Secrets, Artifact Registry, Logging & Monitoring** | `$1 – $3` *(low log ingestion, 5 images)* | `$2 – $6` *(12–13 secret versions, AR cleanup policy, standard logs)* | `$8 – $20` *(extended log retention, uptime checks, alert policies)* | AR cleanup deletes images >30d and keeps 5 recent. |
| **Subtotal — Fixed Infrastructure** | **`$15 – $33 / mo`** | **`$118 – $156 / mo`** *(see reconciliation below)* | **`$309 – $473 / mo`** | **Excludes variable AI / embedding API calls.** |

### Reconciliation with Existing `COST_CONTROLS_AND_OPERATIONS.md`
- Existing Phase 3 baseline doc cites:
  - **24×7 Always-On:** `~$115 – $146 / mo` (before accounting for extra Phase 6 log/NAT headroom; overlaps tightly with `$118 – $156 / mo` above).
  - **Idle (SQL + ClamAV stopped, Redis kept):** `~$43 – $55 / mo`.
  - **Idle (SQL + ClamAV stopped, Redis deleted):** `~$9 – $16 / mo`.
- **Budget Alert Alignment:** `infra/terraform/budget.tf` sets `$150/month` (`25% / 50% / 80% / 100%` actual + `100%` forecasted). Note that **`budget.tf` is alert-only and does NOT automatically shut down resources**.

---

## 3. Variable AI & Embedding Provider Usage (Separated from Fixed Infra)

All AI usage in staging is optional/synthetic and bounded by explicit env caps (`AGENT_DAILY_TENANT_COST_CAP_USD=10.0`, `AGENT_MAX_COST_USD=1.0`, `eval_tenant_configs.llm_judge_allowed_by_tenant=FALSE`).

| Usage Component | Minimal Staging *(Smoke & Gate Only)* | Recommended Staging *(Active Phase 3 + 6 QA)* | Expanded Staging *(Eval / Load Suites)* | Assumptions |
|---|---:|---:|---:|---|
| **Embeddings (`gemini-embedding-001`, 1536d)** | `$0 – $1` | `$1 – $5` | `$5 – $20` | Synthetic UZ/RU/EN fixture docs + test queries only (low volume). |
| **Chat / RAG / Agent LLM Calls** | `$0 – $5` | `$5 – $25` | `$25 – $100` | Low-cost staging model keys; optional providers unset when not testing. |
| **Eval LLM-as-a-Judge** | `$0` *(disabled by default)* | `$0 – $10` *(only if explicitly enabled for test)* | `$10 – $50` | Disabled unless `llm_judge_allowed_by_tenant = true` on a test tenant. |
| **Subtotal — Variable AI Usage** | **`$0 – $6 / mo`** | **`$6 – $40 / mo`** | **`$40 – $170 / mo`** | Depends heavily on model selection, token volume, and test frequency. |

---

## 4. Combined Planning Summary (Fixed + Variable)

| Scenario | Fixed Infra | Variable AI | Combined Monthly Estimate |
|---|---:|---:|---:|
| **Minimal Staging (`ON-DEMAND`, idle stopped/deleted)** | `$15 – $33` | `$0 – $6` | **`$15 – $39 / mo`** |
| **Recommended Staging (24×7 Current Terraform)** | `$118 – $156` | `$6 – $40` | **`$124 – $196 / mo`** *(may cross `$150` alert if left 24×7 with heavy AI QA)* |
| **Recommended Staging (Stopped Idle, Redis Kept)** | `$43 – $55` | `$6 – $40` | **`$49 – $95 / mo`** |
| **Expanded Staging (24×7 Larger QA / HA)** | `$309 – $473` | `$40 – $170` | **`$349 – $643 / mo`** |

---

## 5. Cost Optimization Recommendations
1. **Default to `ON-DEMAND`:** Run staging during scheduled test windows only; stop Cloud SQL + ClamAV VM between sprints (`$43–$55/mo`), and delete Memorystore Redis during pauses `>= 1 week` (`$9–$16/mo`).
2. **Keep `min_instance_count = 0` on Cloud Run** and retain Direct VPC Egress (avoids ~$12–$15/mo Serverless VPC Access connector cost).
3. **Keep `eval_tenant_configs.llm_judge_allowed_by_tenant = FALSE`** and leave unused optional provider Secret Manager keys empty so staging cannot incur accidental provider billing.
4. **Enforce Staging Provider Key Caps:** Configure hard monthly/daily spend caps directly inside each staging AI provider console in addition to the `$150/mo` GCP billing budget alert.
5. **Re-check `$150/mo` Budget Threshold:** If running Recommended Staging **24×7** alongside active LLM QA, expect alerts at `80%–100%` (`$120–$150`) — either switch to `ON-DEMAND` stop/start or intentionally adjust `budget_amount_usd` with owner approval.
