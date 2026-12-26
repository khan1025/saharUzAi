# SAHAR AI 2.0 — Sub-Phase 6.7 Implementation Report: Enterprise Analytics

**Status:** **`CONDITIONAL PASS`** (Isolated offline code development complete; live PostgreSQL/Redis/staging infrastructure not yet verified)  
**Date:** 2026-12-25  
**Scope:** `/sahar-ai-2/` ONLY  
**Phase 3 Live Acceptance:** **`BLOCKED`**

---

## 1. Summary & Strict Boundaries

Implemented the read-only, privacy-preserving **Enterprise Analytics** module inside `/sahar-ai-2/` without adding any new database migrations, altering historical migrations `0000`–`0012`, modifying SAHAR.UZ production systems, provisioning cloud infrastructure, accessing secrets, making paid API calls, or connecting external MCP servers.

- **Read-Only Invariant:** Exposes `GET` endpoints only under `/api/v1/analytics`. Never triggers workflows, agents, MCP tools, approvals, or marketplace imports/exports.
- **Zero New Migrations:** Reuses existing operational stores/tables from Phases 1–6.6. SQL vs Drizzle parity remains **61 SQL / 60 Drizzle** (`sqlOnly: ["schema_migrations"]`, `drizzleOnly: []`).

---

## 2. Files Added / Modified

- **Contracts:**
  - `packages/contracts/src/phase6.ts` (analytics constants, time window, nullable metric wrapper, coverage, and all 12 endpoint response DTOs)
  - `packages/contracts/src/index.ts` (re-exports)
- **Backend Service & Routes:**
  - `services/api/src/services/analytics/stats.ts` (UTC window resolution, 90-day clamp, hourly/daily UTC bucketing, nearest-rank percentiles, nullable metric helper, tenant-salted SHA-256 operator pseudonymization)
  - `services/api/src/services/analytics/analyticsService.ts` (`EnterpriseAnalyticsService` read-only aggregator across workflows, agents, usage/cost, evaluations, RAG, knowledge base, HITL approvals, and marketplace)
  - `services/api/src/services/analytics/index.ts` (`createAnalyticsEngine` factory + exports)
  - `services/api/src/routes/analytics.ts` (12 validated `GET` routes under `/api/v1/analytics`)
  - `services/api/src/app.ts` (wires `analyticsAuditSink`, `analyticsAuditService`, `analyticsEngine`, and mounts `/api/v1/analytics`)
- **Frontend UI (Lazy-Loaded):**
  - `apps/web/src/components/EnterpriseAnalyticsCenter.tsx` (time range controls, filter dropdowns, role-aware tabs, SVG/Tailwind charts, explicit `N/A` vs `0`, source coverage status, `previewMode` handling)
  - `apps/web/src/App.tsx` (lazy route/tab wiring)
  - `apps/web/src/i18n/translations.ts` (`analyticsNav` in `uz`, `ru`, `en`)
- **Tests:**
  - `services/api/tests/phase6_7_analytics.test.ts` (5 comprehensive test cases covering helpers, empty-dataset nulls, seeded end-to-end aggregates & privacy redaction, RBAC/tenant isolation, strict-mode & audit-outage `503`)
  - `services/api/package.json` (registered `tests/phase6_7_analytics.test.ts` in `test` script)

---

## 3. API Endpoints (`/api/v1/analytics`, Read-Only `GET`)

| Endpoint | Allowed Roles | Notes |
| --- | --- | --- |
| `/overview` | `SUPER_ADMIN`, `ADMIN`, `ANALYST` | Executive KPIs, rates, duration percentiles, usage/cost trust, RAG/eval/KB/marketplace rollups |
| `/trends` | `SUPER_ADMIN`, `ADMIN`, `ANALYST`, `OPERATOR` | UTC time series (`hour` for `24h`, `day` otherwise); cost stripped server-side for `OPERATOR` |
| `/workflows` | `SUPER_ADMIN`, `ADMIN`, `ANALYST`, `OPERATOR` | Per-workflow runs, duration distribution, node performance, failure categories, retries |
| `/agents` | `SUPER_ADMIN`, `ADMIN`, `ANALYST` | Per-agent runs, duration, tokens, cost, activity trend |
| `/evaluations` | `SUPER_ADMIN`, `ADMIN`, `ANALYST` | Dataset/run summary and deterministic metric trends (`recall@k`, `MRR`, `NDCG@k`, `groundedness`) |
| `/rag` | `SUPER_ADMIN`, `ADMIN`, `ANALYST` | RAG latency/score/insufficient/degraded telemetry plus KB document & ingestion job rollups |
| `/hitl` | `SUPER_ADMIN`, `ADMIN`, `ANALYST`, `OPERATOR` | Approval queue/outcomes & decision latency; `operatorActivity` restricted to `ADMIN`/`SUPER_ADMIN` with tenant-salted pseudonyms (`op_<12hex>`) |
| `/marketplace` | `SUPER_ADMIN`, `ADMIN`, `ANALYST` | Templates, installs, imports, exports, previews, validation failures, security rejection categories |
| `/usage-cost` | `SUPER_ADMIN`, `ADMIN`, `ANALYST` | Separate-ledger aggregation (`separate_ledgers_no_double_counting`), `unpricedCalls` kept separate from `$0` |
| `/failures` | `SUPER_ADMIN`, `ADMIN`, `ANALYST`, `OPERATOR` | Cross-domain failure counts filterable by `domain` |
| `/filters` | `SUPER_ADMIN`, `ADMIN`, `ANALYST`, `OPERATOR` | Tenant-scoped filter options |
| `/metadata` | `SUPER_ADMIN`, `ADMIN`, `ANALYST`, `OPERATOR` | Metric definitions, privacy guarantees, timezone, max window, source coverage |

---

## 4. Security, Privacy & Integrity Controls

- **RBAC:** Unauthenticated requests return `401`. `USER` is denied `403` on all 12 endpoints. `OPERATOR` is restricted to ops endpoints (`/trends` without cost, `/workflows`, `/hitl` without `operatorActivity`, `/failures`, `/filters`, `/metadata`). Non-`SUPER_ADMIN` cannot spoof `X-Tenant-Id` (`403`).
- **Audit Fail-Closed:** Every analytics query emits a mandatory `analytics.read` audit event (and `SUPER_ADMIN` `X-Tenant-Id` overrides emit `authz.super_admin_tenant_override`). Audit sink outages fail closed with `503`.
- **Strict-Mode Fail-Closed:** In staging/production (`strictMode=true`), missing PostgreSQL fails closed with `503`.
- **Data Privacy:** Zero raw prompts, goals, documents, approval payloads, emails, tokens, credentials, or raw user UUIDs are returned. HITL `operatorActivity` uses tenant-salted SHA-256 pseudonyms (`op_<12hex>`).
- **No Fabricated Zeroes:** Missing or unavailable metrics return `{ value: null, availability: 'unavailable', sampleCount: 0 }`.
- **Time Window Bounds:** UTC ISO-8601 only; `24h`, `7d` (default), `30d`, `90d`, or `custom` (`from`/`to`); spans `> 90` days or `from > to` are rejected with `400`.
- **No Double-Counting:** `usage_events` and `agent_usage_ledger` are aggregated independently without overlap; unpriced calls are tracked explicitly rather than coerced to `$0`.

---

## 5. Fixes Applied During Finalization

- Aligned `analyticsService.ts` field references with existing repository contracts:
  - `AgentRunRecord.finishedAt` (replaced `completedAt`)
  - `KnowledgeDocumentRecord.mimeType` and null-safe `d.kbId` lookup
  - `KnowledgeIngestionJobRecord.status === 'running'` (removed invalid `'processing'`)
  - `UsageRecordDto` modality grouping set to `'chat_or_rag'`
- Aligned `tests/phase6_7_analytics.test.ts` test seeding with exact method signatures (`workflowEngine.store.createRun` return type & ISO timestamps, `agentEngine.checkpoints.createRun` `deadlineAt` & 2-arg `updateRun`, `budgetManager.recordModelUsage`, `approvals.requestApproval` with `actionType: 'mcp_tool'`).

---

## 6. Verification Results

- **Workspace Typecheck:** `npm --prefix sahar-ai-2 run typecheck` — **PASS** (0 errors across `@sahar-ai/contracts`, `@sahar-ai/api`, `@sahar-ai/web`)
- **Sub-Phase 6.7 Tests:** `phase6_7_analytics.test.ts` — **5/5 PASS** (`4,748 ms`)
- **Full API Test Suite:** `npm --prefix sahar-ai-2 --workspace @sahar-ai/api test` — **151/151 PASS** (`0` fail, `0` skipped, `59,417 ms`)
- **Production Build:** `npm --prefix sahar-ai-2 run build` — **PASS** (`EnterpriseAnalyticsCenter-CuMDvGFO.js` **62.79 kB** / **7.41 kB** gzip lazy chunk)
- **Security & Isolation Scan:** `node sahar-ai-2/scripts/staging/check-security-isolation.mjs` — **5/5 PASS (clean)**
- **Circular Dependency Scan:** **126** TS files / **0 cycles**
- **Historical Migrations (`0000`–`0012`):** All 13 SQL files intact with unchanged byte sizes
- **SQL vs Drizzle Parity:** **61 SQL / 60 Drizzle** (`sqlOnly: ["schema_migrations"]`, `drizzleOnly: []`)

---

## 7. Known Limitations & Deferred Items

- **Offline Simulation Only:** All tests ran in `dev_memory_simulation` mode. Live PostgreSQL/pgvector query performance, Redis behavior, `v_unified_ai_usage` SQL view / optional hourly rollups (deferred pending real DB profiling), and staging deployment remain unverified.
- **No `UsageRecordDto.modality` Column:** Existing `usage_events` DTO does not expose a modality field, so `groupBy=modality` groups Phase 2/3 records under `chat_or_rag` and Phase 5 agent ledger rows under `agent`.
- **Phase 3 Live Acceptance:** Remains **`BLOCKED`** pending live infrastructure verification.
- **Verdict:** **`CONDITIONAL PASS`**.
