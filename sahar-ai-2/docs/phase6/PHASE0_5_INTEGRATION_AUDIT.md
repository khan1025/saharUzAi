# SAHAR AI 2.0 — Phase 0–5 Architecture & Integration Compatibility Audit

**Audit Date:** 2026-12-21 *(Updated 2026-12-22 — Post-Remediation & Approval Atomicity Addendum)*  
**Scope:** Strictly `/sahar-ai-2/` (Original Read-Only Audit + Post-Remediation Verification)  
**Production Isolation:** Verified — zero access or changes to SAHAR.UZ production, host Firestore database, cloud resources, or migrations `0000`–`0005`.  
**Phase 3 Live Acceptance Status:** **`BLOCKED`** (no live cloud infrastructure provisioned or validated; `/healthz`, `/readyz`, `/api/v1/meta/architecture`, and `/api/v1/admin/overview` remain `phase: 3`).  
**Phase 6 Implementation Status:** **Not started.**

---

## 1. Executive Summary

This audit evaluated end-to-end architectural alignment, runtime integration contracts, database migration compatibility, Redis/distributed safety, and frontend-to-API integration across Phases 0–5 of SAHAR AI 2.0 prior to starting Phase 6.

### Headline Results
- **Automated baseline checks (original audit):** `typecheck` (`PASS`), `@sahar-ai/api` tests (`71/71 PASS`, `0` fail/skipped), monorepo `build` (`PASS`), `check-security-isolation.mjs` (`PASS`, 5/5), `validate-env.mjs` (`PASS`, 64 keys), `validate-terraform-static.mjs` (`PASS`, 58/58 static checks), `SRC_SECRET_SCAN` (`CLEAN`), and `DIST_SECRET_SCAN` (`CLEAN`).
- **Clean module boundaries:** **0 circular dependencies** across all **72** TypeScript source files under `services/api/src/` (now **75** files, still **0** cycles post-remediation).
- **Schema table parity:** Migrations `0000`–`0005` define **35** PostgreSQL tables; Drizzle `schema.ts` defines **34** tables. The sole SQL-only table is `schema_migrations`, with **0** tables missing from migrations (`IN_SCHEMA_ONLY: []`).
- **Critical & High integration blockers found (original audit):** **1 Critical**, **6 High**, **11 Medium**, and **2 Low** findings were identified. All **1 Critical**, **6 High**, the nested-key canonicalization defect (#8), and the remaining dual-table approval atomicity risk have since been **remediated in code and verified locally** (see Section 12 and `docs/phase6/PRE_PHASE6_FINAL_GATE.md`).

### Phase 6 Readiness Verdict
**Original Audit (2026-12-21):** `CONDITIONAL GO / REMEDIATION REQUIRED BEFORE PHASE 6`  
**Post-Remediation Gate (2026-12-22):** **`GO FOR ISOLATED PHASE 6 DEVELOPMENT`** *(mocked/static verification passed; **Live Staging & Phase 3 Acceptance remain `BLOCKED`** pending cloud provisioning — see `docs/phase6/PRE_PHASE6_FINAL_GATE.md`).*

---

## 2. Architecture Dependency Map

```text
+-------------------------------------------------------------------------+
|                        apps/web (React + Vite)                          |
|  App.tsx | AuthContext | ChatWorkspace | ProvidersControlCenter         |
|  MemoryCenter | McpControlCenter | AgentControlCenter                   |
+------------------------------------+------------------------------------+
                                     | HTTPS + Firebase Bearer JWT
                                     v
+-------------------------------------------------------------------------+
|                  services/api (Express + TypeScript)                    |
|  Middleware: requestId, securityHeaders, cors, rateLimit (Redis/fail-   |
|              closed in strictEnv), auth (Firebase JWT + RBAC + tenant)  |
+-------+----------------+------------------+---------------+-------------+
        |                |                  |               |
        v                v                  v               v
  routes/chat.ts   routes/admin.ts    routes/mcp.ts   routes/agents.ts
        |                |                  |               |
        +----+-----------+--------+         |               |
             |                    |         v               v
             v                    |   services/mcp/   services/agents/
   services/memory/               |   - runtime       - runtime  (NOTE:
   - embeddingProvider (Gemini)   |   - clientMgr     - registry  modelCaller
   - memoryRepo (pgvector)        |   - serverReg     - planner   = null in
   - attachments (GCS + ClamAV)   |   - toolReg       - coord.    app.ts!)
             |                    |   - permissions   - toolBridge ---> McpSecureExecutor
             v                    |   - executor      - memoryBridge -> memoryRepo
   services/providers/            |     (in-mem RL!)  - checkpoints
   - registry / router / vault    |   - healthMon     - approvals  (separate from
   - usageTracker (silent mem!)   |   - audit         - budgets     mcp_approvals!)
             |                    |   - credentials   - scheduler  (unwired tick)
             v                    v         |               |
+-------------------------------------------------------------------------+
|             Shared Infrastructure Layer & Contracts                     |
|  packages/contracts | db/schema.ts (34 tables) | lib/redis.ts           |
|  PostgreSQL 16 + pgvector (1536) | Memorystore Redis 7 (TLS)            |
+-------------------------------------------------------------------------+
```

**Static Boundary Verification:**
- Source files scanned in `services/api/src/`: **72 `.ts` files**
- Circular imports detected: **`CYCLES_FOUND: 0`**
- Direction of dependency is clean (routes → engines → shared contracts/DB/Redis); `services/agents/toolBridge.ts` calls strictly into `services/mcp/`, and `services/agents/memoryBridge.ts` calls into `services/memory/` without reverse imports.
- **Architectural wiring gap:** `services/api/src/app.ts:145-155` never injects `modelRouter` or `usageTracker` into `createAgentEngine`.

---

## 3. Verified End-to-End Data Flow

Target flow:  
`User Request → Auth/RBAC → Conversation Context → Memory Retrieval → Provider Router → Agent Planner → MCP Permission Check → Human Approval → Tool Execution → Audit → Checkpoint → Final Response`

| Flow Stage | Code Path | Status | Verification Notes / Breaks |
|---|---|---|---|
| **User Request → Auth/RBAC → Tenant** | `middleware/auth.ts`, `middleware/rateLimit.ts` | **PASS** | Request ID attached; rate limiter uses `failClosed: strictEnv`; Firebase JWT & RBAC enforced on protected routes. |
| **Chat → Conversation Context** | `routes/chat.ts:290-306` | **PARTIAL** | Two separate `appendMessage` calls (not wrapped in a DB transaction); `requestId` omitted from `POST /chat/messages` error JSON (`chat.ts:367`) and `usageTracker.record`. |
| **Context → Memory Retrieval** | `routes/chat.ts:214-222,394-402`; `agents/memoryBridge.ts:44-47` | **PARTIAL** | When `body.persist === false`, `chat.ts` swallows `ServiceUnavailableError` even in `strictEnv`. `memoryBridge` passes admin's `actor.userId` as `ownerId` across tenants and swallows all recall errors. |
| **Provider Router → Usage Tracking** | `services/providers/`; `services/usage/usageTracker.ts` | **PARTIAL** | Works in `chat.ts`, but `UsageTrackerService` silently falls back to `memory_ephemeral` on DB error, hardcodes `modality: 'chat'`, and embeddings record zero usage events. |
| **Agent Runtime → Provider Router** | `app.ts:145-155` → `agents/runtime.ts:849` | **FAIL** | `agentModelCaller` is `null` by default; `llm_reasoning`/`synthesis` steps emit a placeholder string instead of calling Phase 2 providers or logging `usage_events`. |
| **Agent Planner → MCP Permission Check** | `agents/toolBridge.ts` → `mcp/permissions.ts` | **PASS (with note)** | Tool calls go strictly through `McpContextBridge` and `McpSecureExecutor` (no bypass). However, `computeToolIdempotencyKey` drops nested object keys (`toolBridge.ts:19-22`). |
| **Phase 5 Approval → Phase 4 Approval** | `agents/runtime.ts:535-621,730`; `agents/approvals.ts:276-286`; `mcp/permissions.ts:518-555` | **FAIL** | Dual-approval gap: resuming with only Phase 5 `approvalId` consumes `approval_requests` **before** Phase 4 rejects for missing `mcpApprovalId`. Both stores have non-atomic SQL `UPDATE` statements. |
| **Tool Execution → Rate Limit → Audit** | `mcp/executor.ts:26-41,151-162` | **FAIL (distributed)** | Redaction, AJV validation, SSRF socket pinning, and prompt-injection fencing are intact, but `SlidingWindowRateLimiter` is strictly in-memory across all environments. |
| **Checkpoint Save → PostgreSQL Round-Trip → Resume** | `agents/checkpoints.ts:23-42` → `agents/runtime.ts:364` | **FAIL (CRITICAL)** | Raw `JSON.stringify` without canonical recursive key sorting breaks SHA-256 verification after PostgreSQL `jsonb` key reordering (empirically reproduced). |

---

## 4. Migration Compatibility Results (`0000`–`0005` vs `schema.ts` & `init.sql`)

### Inventory & Parity (Verified Statically)
- Migration files present: `0000_phase1_init.sql`, `0001_phase2_providers.sql`, `0002_phase3_conversations_memory.sql`, `0003_phase3_security_remediation.sql`, `0004_phase4_mcp_engine.sql`, `0005_phase5_agent_engine.sql` (none modified during this audit).
- Table parity: **35** SQL `CREATE TABLE` definitions vs **34** Drizzle `pgTable(...)` definitions (`IN_SQL_ONLY: ["schema_migrations"]`, `IN_SCHEMA_ONLY: []`).
- **Live PostgreSQL 16 + pgvector execution:** **UNTESTED (`BLOCKED`)** — no live PostgreSQL instance provisioned.

### Concrete Schema & Migration Compatibility Findings
| Issue | Exact Location | Impact |
|---|---|---|
| **Append-only triggers conflict with `ON DELETE CASCADE`** | `0004_phase4_mcp_engine.sql:227-229,249-253`; `0005_phase5_agent_engine.sql:190,213-217` | `mcp_execution_events` and `agent_run_events` have `ON DELETE CASCADE` FKs from parent tables (`mcp_executions`, `mcp_servers`, `agent_runs`) **and** `BEFORE UPDATE OR DELETE` triggers that raise exceptions. Any hard `DELETE` on parent rows fails at DB level. |
| **`docker-compose.yml` mounts legacy Phase 0 `init.sql`** | `docker-compose.yml:16`; `infra/db/init.sql:270` vs `0000_phase1_init.sql:275` | Local Postgres boots without `schema_migrations` or migrations `0001`–`0005`, and `idx_audit_logs_created` direction differs (`DESC` in `init.sql` vs ascending default in `0000`). |
| **Global `UNIQUE` retained on `mcp_servers.name`** | `0000_phase1_init.sql:100`; `schema.ts:245` | Two tenants cannot register servers with the same display name despite `0004` adding tenant-scoped `uq_mcp_servers_tenant_slug`. |
| **Nullable `tenant_id` in `mcp_credentials_references`** | `0004_phase4_mcp_engine.sql:112` | Unlike other tenant-scoped Phase 4/5 tables, `tenant_id TEXT` is nullable, weakening DB-enforced tenant isolation. |
| **Missing immutability trigger on `agent_checkpoints`** | `0005_phase5_agent_engine.sql:156-173` | Table is treated as immutable by contract, yet lacks an append-only DB trigger protecting checkpoint rows from mutation. |
| **Risk-level constraint mismatch on `approval_requests`** | `0000_phase1_init.sql:189`; `agents/approvals.ts:75` | `approval_risk_check` permits only `('medium','high','critical')`, forcing `agents/approvals.ts` to silently coerce `'low' → 'medium'`. |

---

## 5. Redis & Distributed Execution Findings

Every `class InMemory`, `new Map<`, and `new Set<` store across `services/api/src/` was audited for multi-replica Cloud Run safety and strict-mode fail-closed behavior:

| Module / Component | Backing Store | Strict Staging/Prod Behavior | Distributed Verdict |
|---|---|---|---|
| `middleware/rateLimit.ts` | Redis (with `failClosed: strictEnv`) | Fails closed on Redis outage | **PASS** |
| `routes/chat.ts` ephemeral sessions | In-memory map gated by `!strictEnv` | Disabled in `strictEnv` | **PASS** |
| `services/mcp/` (`audit`, `credentials`, `serverRegistry`, `toolRegistry`, `permissions`) | DB-first; dev memory fallback | Fails closed in `strictMode` | **PASS** |
| `services/agents/` (`coordination`, `audit`, `registry`, `checkpoints`, `approvals`, `scheduler`) | DB/Redis-first; dev memory fallback | Fails closed in `strictMode` | **PASS** |
| `providers/registry.ts`, `mcp/runtime.ts`, `mcp/clientManager.ts`, `mcp/healthMonitor.ts` | Per-instance `Map` caches/circuits/redaction state | Expected runtime state | **PASS** |
| **`services/mcp/executor.ts` (`SlidingWindowRateLimiter`)** | **In-process `Map<string, number[]>()`** | **NO Redis backing; NO fail-closed** | **FAIL (HIGH)** — Cloud Run replicas multiply effective RPM; resets on restart. |
| **`services/usage/usageTracker.ts` (`UsageTrackerService`)** | **DB with silent fallback to `memory_ephemeral`** | **No `strictMode`; swallows DB errors** | **FAIL (HIGH)** — Violates no-silent-fallback requirement. |
| `lib/redis.ts` (`:54,73-93`) | Redis client reconnect | Creates new client without `disconnect()` on dead instance when `!isReady` | **MEDIUM** — Socket/resource leak on flapping Redis. |
| `agents/coordination.ts:49-58` + `agents/runtime.ts:199-212` | Lua concurrency slot bucket (`ACQUIRE_SLOT_LUA`) | Refreshes tenant bucket TTL on every acquire | **MEDIUM** — A crashed process's leaked slot can persist indefinitely on busy tenants. |
| `agents/runtime.ts:474-477` | Heartbeat `renewLease` | Ignores boolean return value and swallows errors | **MEDIUM** — Split-brain risk if lease expires during GC/network stall. |
| `agents/scheduler.ts:328-384` | `runDueTick` + 24h Redis `idemKey` | Never wired in `index.ts`/routes; `maxConcurrentRuns`/`overlapPolicy` unenforced; failed `triggerRun` leaves `idemKey` stuck for 24h | **MEDIUM** — Scheduler incomplete for distributed execution. |
| `services/api/src/index.ts:18-24` | Graceful `shutdown()` | Closes only `dbManager` & `redisManager` | **MEDIUM** — Active MCP sessions & agent leases wait for expiry instead of clean release. |

*Note: Live Memorystore Redis 7 TLS handshake and multi-replica failover are **UNTESTED (`BLOCKED`)** due to no cloud provisioning.*

---

## 6. API & Frontend Integration Findings

| Area | Exact Location | Finding |
|---|---|---|
| **Missing `previewMode` prop** | `apps/web/src/App.tsx:704-708` | `AgentControlCenter` does not receive `previewMode`, unlike the other 4 control centers (`ChatWorkspace`, `ProvidersControlCenter`, `MemoryCenter`, `McpControlCenter`). |
| **Silent error swallowing in `AgentControlCenter`** | `apps/web/src/components/AgentControlCenter.tsx:84-103` | Fires 7 authenticated calls on mount and silently ignores non-OK (`403`/`503`) responses instead of surfacing errors. |
| **Incomplete Agent UI controls** | `apps/web/src/components/AgentControlCenter.tsx` | Missing UI wiring for `resumeRun`, `recoverOrphanedRuns`, schedule enable/disable toggle, run detail drawer/view (steps/checkpoints/events), and pagination (hardcoded `limit=50/80`). |
| **Incomplete Admin Overview UI** | `apps/web/src/App.tsx:711-754` | Admin tab queries only `/api/v1/admin/overview`; does not expose `/users`, `/audit-logs`, or `/policies/ai-config`. |
| **Nav lock icon vs RBAC mismatch** | `apps/web/src/App.tsx:407,424` | Lock icon displayed to non-`SUPER_ADMIN` users on MCP/Agents nav even though `ADMIN`/`OPERATOR`/`ANALYST` hold read/approval API access. |
| **Stale phase labels & copy** | `services/api/src/routes/admin.ts:19-20`; `apps/web/src/App.tsx:72-73`; `apps/web/src/i18n/translations.ts:66,71-72,125,130-131,184-190` | `agent_orchestration_engine` and `approval_and_permission_engine` report `phase: 6, status: 'foundation_ready'` despite being implemented in Phase 5; `skills_manager` reports `phase: 5, status: 'not_implemented'`; composer/model placeholders carry stale Phase 1/2 copy in `uz`/`ru`/`en`. |
| **Chat error/requestId parity** | `services/api/src/routes/chat.ts:342,367` | `POST /chat/messages` error JSON omits `requestId`; if `appendMessage` fails after generation succeeds, the `catch` block logs a duplicate `status: 'error'` usage row. |
| **Bundle size warning** | `apps/web/dist/assets/index-CbE8MJJW.js` (`840.71 kB`) | Exceeds Vite's 500 kB chunk warning threshold (non-blocking). |

---

## 7. Complete Findings Register (Severity-Sorted)

### CRITICAL
1. **PostgreSQL `jsonb` Key-Order Breaks Checkpoint SHA-256 Resume** (`services/api/src/services/agents/checkpoints.ts:23-42`, `services/api/src/services/agents/runtime.ts:364`)  
   `computeCheckpointHash` calls raw `JSON.stringify` without recursive canonical key sorting for `stateSnapshotRedacted` and `usageSnapshot`. Because PostgreSQL `jsonb` reorders object keys (by length, then lexicographically) on storage round-trip, `verifyCheckpointIntegrity` fails with `403` on real PostgreSQL resume.  
   **Empirically reproduced:**
   - Original hash: `932cdee59175b31a3324f62d04638f0f71ea23279309a2550729e823ca9dc0b4`
   - JSONB-reordered hash: `dda61ab7f65c0f18e486e5b078da26b3a087b1f6de615c1642c3add4341c491b`
   - Match: **`false`**

### HIGH
2. **Phase 2 ↔ Phase 5 Disconnected (`agentModelCaller` Unwired)** (`services/api/src/app.ts:145-155`, `services/api/src/services/agents/runtime.ts:849`)  
   `createApp` passes `modelCaller: deps.agentModelCaller ?? null` and does not wire `modelRouter` or `usageTracker`. Real server runs hit the placeholder string and record no Phase 2 `usage_events`.
3. **Dual Approval Contract Gap (`approval_requests` vs `mcp_approvals`)** (`services/api/src/services/agents/runtime.ts:535-621,730`)  
   Resuming with only a Phase 5 `approvalId` consumes the single-use `approval_requests` row before Phase 4 `McpSecureExecutor` rejects the call for missing `mcpApprovalId`. There is no atomic bridge or unified approval workflow.
4. **Non-Atomic Single-Use Approval Consumption & Decision (TOCTOU Races)** (`services/api/src/services/agents/approvals.ts:276-286`, `services/api/src/services/mcp/permissions.ts:518-529,549-555`)  
   `verifyAndConsumeApproval` and `consumeApproval` omit `AND consumed_at IS NULL` and affected-row checks. `decideApproval` omits `AND status = 'pending'`. Concurrent requests can double-consume or race decisions.
5. **MCP Rate Limiting Is Strictly In-Memory in All Environments** (`services/api/src/services/mcp/executor.ts:26-41,63,151-162`)  
   `SlidingWindowRateLimiter` stores timestamps in a process-local `Map<string, number[]>()`. Multi-replica deployments multiply allowed RPM by replica count and reset counters on restart.
6. **Silent In-Memory Fallback in `UsageTrackerService`** (`services/api/src/services/usage/usageTracker.ts:66-75,142-148,191-196`)  
   Lacks `strictMode`; swallows DB write/read failures and silently drops to `memory_ephemeral`.
7. **Append-Only Triggers Conflict with `ON DELETE CASCADE`** (`services/api/src/db/migrations/0004_phase4_mcp_engine.sql:227-229,249-253`, `services/api/src/db/migrations/0005_phase5_agent_engine.sql:190,213-217`)  
   `trg_mcp_execution_events_no_mutation` and `trg_agent_run_events_no_mutation` reject `DELETE`, causing hard deletes on `mcp_servers`, `mcp_executions`, or `agent_runs` to fail at the DB layer.

### MEDIUM
8. **Broken Nested-Key Canonicalization in `computeToolIdempotencyKey` & `computeStepIdempotencyKey`** (`services/api/src/services/agents/toolBridge.ts:19-22`, `services/api/src/services/agents/runtime.ts:1037-1046`)  
   `JSON.stringify(input.args, Object.keys(input.args).sort())` uses an array replacer, dropping nested object keys that do not exist at root level.  
   **Empirically reproduced:** `{ filter: { a: 1, b: 'x' } }` and `{ filter: { a: 2, b: 'y' } }` both hashed to `df67eb96edf1e091563504be9f596aecf0c64ad3b9b01cd2c211d632d5091c34` (**collision: `true`**). `computeStepIdempotencyKey` also uses non-canonical `JSON.stringify`.
9. **Split Usage/Cost Ledgers & Unmetered Embeddings** (`services/api/src/services/usage/usageTracker.ts:121`, `services/api/src/services/agents/budgets.ts:238`, `services/api/src/services/memory/embeddingProvider.ts:121`)  
   Phase 2 writes `usage_events` (hardcoding `modality: 'chat'`); Phase 5 writes exclusively to `agent_usage_ledger`; Phase 3 embeddings emit zero usage records.
10. **Docker Compose Boots Legacy `init.sql` Instead of Migrations `0000`–`0005`** (`docker-compose.yml:16`, `infra/db/init.sql:270`, `services/api/src/db/migrations/0000_phase1_init.sql:275`)  
    Missing `schema_migrations`, migrations `0001`–`0005`, and differing `idx_audit_logs_created` index direction.
11. **Global `UNIQUE(name)` Retained on `mcp_servers`** (`services/api/src/db/migrations/0000_phase1_init.sql:100`, `services/api/src/db/schema.ts:245`)  
    Prevents two tenants from sharing a server display name despite tenant-scoped `uq_mcp_servers_tenant_slug`.
12. **Nullable `mcp_credentials_references.tenant_id` & Missing `agent_checkpoints` Trigger** (`services/api/src/db/migrations/0004_phase4_mcp_engine.sql:112`, `services/api/src/db/migrations/0005_phase5_agent_engine.sql:156-173`)  
    Weakens DB-enforced tenant isolation and checkpoint immutability guarantees.
13. **Cross-Tenant Memory Recall Leakage & Swallowed Recall Errors** (`services/api/src/services/agents/runtime.ts:694-697`, `services/api/src/services/agents/memoryBridge.ts:44-47`)  
    Passes `actor.userId` as `ownerId` even when `SUPER_ADMIN` targets another tenant via `x-tenant-id`, and swallows all recall errors (including `ServiceUnavailableError`).
14. **Scheduler Loop Unwired & Concurrency/Overlap Policies Unenforced** (`services/api/src/services/agents/scheduler.ts:328-384`)  
    `runDueTick` is never invoked; `maxConcurrentRuns` and `overlapPolicy` are persisted only; failed `triggerRun` leaves Redis `idemKey` stuck for 24h.
15. **Lease-Loss Ignored on Heartbeat & Incomplete Graceful Shutdown** (`services/api/src/services/agents/runtime.ts:474-477`, `services/api/src/index.ts:18-24`)  
    Heartbeat discards `renewLease` boolean return and errors; `shutdown()` closes only DB and Redis without releasing MCP sessions or agent leases.
16. **Redis Reconnect Client Leak & Slot Bucket TTL Drift** (`services/api/src/lib/redis.ts:54,73-93`, `services/api/src/services/agents/coordination.ts:49-58`, `services/api/src/services/agents/runtime.ts:199-212`)  
    Re-instantiates Redis client without disconnecting dead instance; `ACQUIRE_SLOT_LUA` refreshes bucket TTL on every acquire so leaked slots persist on busy tenants.
17. **Chat Persistence Atomicity, Duplicate Error Usage & `requestId` Omission** (`services/api/src/routes/chat.ts:214-222,290-306,342,367,394-402`)  
    Non-transactional `appendMessage` pair; duplicate error usage event if persistence fails post-generation; `requestId` missing from error JSON; `ServiceUnavailableError` swallowed when `body.persist === false`.
18. **`AgentControlCenter` & Admin UI Gaps** (`apps/web/src/App.tsx:704-708,711-754`, `apps/web/src/components/AgentControlCenter.tsx:84-103`)  
    Missing `previewMode` prop, silent fetch failures, missing resume/recovery/toggle/detail/pagination controls, and unexposed admin endpoints.

### LOW
19. **Stale Phase Labels, Copy & Nav Lock Icon Mismatch** (`services/api/src/routes/admin.ts:19-20`, `apps/web/src/App.tsx:72-73,407,424`, `apps/web/src/i18n/translations.ts:66,71-72,125,130-131,184-190`)  
    Outdated phase numbers/statuses for Phase 5 modules and stale Phase 1/2 UI copy.
20. **Risk-Level Coercion, Minor Defense-in-Depth & Bundle Warning** (`services/api/src/db/migrations/0000_phase1_init.sql:189`, `services/api/src/services/agents/approvals.ts:75`, `services/api/src/routes/health.ts:81,88`, `services/api/src/services/agents/budgets.ts:301`, `services/api/src/services/mcp/toolRegistry.ts:360`, `services/api/src/services/usage/usageTracker.ts:130`, `apps/web/dist/assets/index-CbE8MJJW.js`)  
    `'low' → 'medium'` coercion; `health.ts` checks `configured` instead of `ok`; `mergeUsage` sums `estimatedCostUsd + actualCostUsd`; `getTool(toolId)` relies on caller tenant check; `usageTracker` stores `'0'` string when `estimatedCostUsd === null`; frontend bundle is `840.71 kB`.

---

## 8. Exact File Reference Index

| Finding # | Primary File(s) & Line(s) |
|---|---|
| #1 (Critical) | `services/api/src/services/agents/checkpoints.ts:23-42`, `services/api/src/services/agents/runtime.ts:364` |
| #2 (High) | `services/api/src/app.ts:145-155`, `services/api/src/services/agents/runtime.ts:849` |
| #3 (High) | `services/api/src/services/agents/runtime.ts:535-621,730` |
| #4 (High) | `services/api/src/services/agents/approvals.ts:276-286`, `services/api/src/services/mcp/permissions.ts:518-529,549-555` |
| #5 (High) | `services/api/src/services/mcp/executor.ts:26-41,63,151-162` |
| #6 (High) | `services/api/src/services/usage/usageTracker.ts:66-75,142-148,191-196` |
| #7 (High) | `services/api/src/db/migrations/0004_phase4_mcp_engine.sql:227-229,249-253`, `services/api/src/db/migrations/0005_phase5_agent_engine.sql:190,213-217` |
| #8 (Medium) | `services/api/src/services/agents/toolBridge.ts:19-22`, `services/api/src/services/agents/runtime.ts:1037-1046` |
| #9 (Medium) | `services/api/src/services/usage/usageTracker.ts:121`, `services/api/src/services/agents/budgets.ts:238`, `services/api/src/services/memory/embeddingProvider.ts:121` |
| #10 (Medium) | `docker-compose.yml:16`, `infra/db/init.sql:270`, `services/api/src/db/migrations/0000_phase1_init.sql:275` |
| #11 (Medium) | `services/api/src/db/migrations/0000_phase1_init.sql:100`, `services/api/src/db/schema.ts:245` |
| #12 (Medium) | `services/api/src/db/migrations/0004_phase4_mcp_engine.sql:112`, `services/api/src/db/migrations/0005_phase5_agent_engine.sql:156-173` |
| #13 (Medium) | `services/api/src/services/agents/runtime.ts:694-697`, `services/api/src/services/agents/memoryBridge.ts:44-47` |
| #14 (Medium) | `services/api/src/services/agents/scheduler.ts:328-384` |
| #15 (Medium) | `services/api/src/services/agents/runtime.ts:474-477`, `services/api/src/index.ts:18-24` |
| #16 (Medium) | `services/api/src/lib/redis.ts:54,73-93`, `services/api/src/services/agents/coordination.ts:49-58`, `services/api/src/services/agents/runtime.ts:199-212` |
| #17 (Medium) | `services/api/src/routes/chat.ts:214-222,290-306,342,367,394-402` |
| #18 (Medium) | `apps/web/src/App.tsx:704-708,711-754`, `apps/web/src/components/AgentControlCenter.tsx:84-103` |
| #19 (Low) | `services/api/src/routes/admin.ts:19-20`, `apps/web/src/App.tsx:72-73,407,424`, `apps/web/src/i18n/translations.ts:66,71-72,125,130-131,184-190` |
| #20 (Low) | `services/api/src/db/migrations/0000_phase1_init.sql:189`, `services/api/src/services/agents/approvals.ts:75`, `services/api/src/routes/health.ts:81,88`, `services/api/src/services/agents/budgets.ts:301`, `services/api/src/services/mcp/toolRegistry.ts:360`, `services/api/src/services/usage/usageTracker.ts:130` |

---

## 9. Category Verdict Matrix (`PASS / FAIL / BLOCKED`)

| Category | Verdict | Basis (Verified vs Code-Inspected vs Live Infra) |
|---|---|---|
| TypeScript Strictness & Build | **PASS** | Executed: `typecheck` exit `0`, `build` exit `0` (`840.71 kB` chunk warning). |
| Automated API Test Suite | **PASS** | Executed: `71/71` tests passed (`0` fail, `0` skipped, `25.1s`). |
| Module Boundaries & Dependency Graph | **PASS** | Executed: `0` circular imports across 72 files. |
| Security Isolation & Static Secret Scans | **PASS** | Executed: `check-security-isolation.mjs` (`5/5`), `SRC_SECRET_SCAN: CLEAN`, `DIST_SECRET_SCAN: CLEAN` (test fixtures contain synthetic strings only). |
| Staging Env & Static Terraform Validation | **PASS** | Executed: `validate-env.mjs` (`64` keys), `validate-terraform-static.mjs` (`58/58` static checks). |
| Phase 3 Guardrails Preservation | **PASS** | Inspected: `phase: 3`, `MCP_EXTERNAL_EXECUTION_ENABLED=false`, `MCP_ALLOW_STDIO=false`, `AGENT_SCHEDULER_ENABLED=false`. |
| Checkpoint Integrity Across PostgreSQL `jsonb` | **FAIL** | Empirically reproduced: key reordering breaks SHA-256 hash (#1). |
| Phase 2 ↔ Phase 5 Runtime Integration | **FAIL** | Code-inspected: `agentModelCaller` not wired in `app.ts` (#2). |
| Approval Contract & Atomicity (Phases 4 & 5) | **FAIL** | Code-inspected: dual-approval gap (#3) and missing atomic `WHERE` guards (#4). |
| Distributed Rate Limiting & Fail-Closed Usage | **FAIL** | Code-inspected: in-memory MCP limiter (#5) and silent `UsageTrackerService` fallback (#6). |
| Migration Static Parity (`0000`–`0005` vs `schema.ts`) | **PASS** | Executed: 35 SQL vs 34 Drizzle tables (`schema_migrations` only). |
| Migration Delete/Trigger Compatibility & Compose | **FAIL** | Code-inspected: append-only triggers vs `ON DELETE CASCADE` (#7), legacy `init.sql` in `docker-compose.yml` (#10). |
| Frontend Control Center & Admin UI Parity | **FAIL** | Code-inspected: `AgentControlCenter` missing `previewMode`, error surfacing, and controls (#18). |
| Live PostgreSQL 16 + pgvector Execution | **BLOCKED** | Untested — no live database provisioned. |
| Live Memorystore Redis 7 TLS & Multi-Replica | **BLOCKED** | Untested — no live Redis provisioned. |
| Official Terraform HCL Validation & Docker Build | **BLOCKED** | Skipped — `terraform`/`tofu` CLI not installed; no cloud provisioning authorized. |
| Phase 3 Live Acceptance (GCS, ClamAV, Gemini, Cloud Run) | **BLOCKED** | Untested — no cloud provisioning authorized. |

---

## 10. Minimum Fixes Required Before Phase 6

1. **Canonicalize `computeCheckpointHash` recursively** (`services/api/src/services/agents/checkpoints.ts:23-42`): Sort all nested object keys recursively before SHA-256 hashing so PostgreSQL `jsonb` round-trips never break resume. Add a regression test simulating `jsonb` key reordering.
2. **Wire Phase 2 `modelRouter` & `usageTracker` into `createAgentEngine`** (`services/api/src/app.ts:145-155`): Replace `modelCaller: null` default with an adapter backed by the Phase 2 router and usage tracking (without weakening offline test overrides).
3. **Unify or atomically bridge Phase 5 & Phase 4 approvals** (`services/api/src/services/agents/runtime.ts:535-621,730`): Ensure resuming a paused tool step validates/links `mcpApprovalId` **before** consuming `approval_requests`, or expose a single transactional approval workflow covering both records.
4. **Make approval consumption and decisions atomic** (`services/api/src/services/agents/approvals.ts:276-286`, `services/api/src/services/mcp/permissions.ts:518-529,549-555`): Add `AND consumed_at IS NULL` / `AND status = 'pending'` plus `RETURNING`/affected-row verification (`409` on race).
5. **Back MCP rate limiting with Redis (fail-closed in strict mode)** (`services/api/src/services/mcp/executor.ts:26-41,151-162`): Reuse `RedisManager` / sliding-window Lua script in strict staging/production while keeping in-memory only for non-strict local dev/tests.
6. **Enforce `strictMode` fail-closed behavior in `UsageTrackerService`** (`services/api/src/services/usage/usageTracker.ts:66-75,142-148,191-196`): Disable silent `memory_ephemeral` fallback in staging/production; surface `ServiceUnavailableError` on DB failures.
7. **Fix nested-key canonicalization & local migration boot** (`services/api/src/services/agents/toolBridge.ts:19-22`, `services/api/src/services/agents/runtime.ts:1037-1046`, `docker-compose.yml:16`): Switch `computeToolIdempotencyKey` and `computeStepIdempotencyKey` to recursive canonical JSON serialization, and wire `docker-compose.yml` to apply migrations `0000`–`0005` cleanly.

*(Recommended follow-ups alongside Phase 6 hardening: resolve append-only trigger vs `ON DELETE CASCADE` policy via a new forward migration `0006`, wire `scheduler.runDueTick` + overlap policies, enforce lease-loss abort on heartbeat, fix `SUPER_ADMIN` cross-tenant memory `ownerId`, and complete `AgentControlCenter` error/resume/detail UI states.)*

---

## 11. Explicit Phase 6 Readiness Verdict

- **Verdict:** **`CONDITIONAL GO / REMEDIATION REQUIRED BEFORE PHASE 6`**
- **Rationale:** The architectural foundation is modular (`0` import cycles, `35/34` table parity, `71/71` passing tests, clean static security/isolation/secret scans). However, building Phase 6 features directly on top of broken PostgreSQL `jsonb` checkpoint hashing, an unwired Phase 2↔5 LLM caller, disconnected/non-atomic approvals, in-memory MCP rate limiting, and silent usage-tracker fallbacks would compound integration defects.
- **Phase 3 Live Acceptance:** Remains **`BLOCKED`** until live staging infrastructure is provisioned and verified.
- **Audit Integrity:** Original audit was strictly read-only. Subsequent remediation work remained exclusively inside `/sahar-ai-2/` with migrations `0000`–`0005`, SAHAR.UZ production, host Firestore DB, and cloud resources untouched.

---

## 12. Post-Remediation & Shared Approval Atomicity Addendum (2026-12-22)

The 1 Critical finding, all 6 High findings, the nested-key idempotency collision (#8), and the final cross-service approval consumption atomicity risk have been remediated in `/sahar-ai-2/`. Full gate evidence is recorded in `docs/phase6/PRE_PHASE6_FINAL_GATE.md`.

| Audit Finding | Status | Remediation Summary |
|---|---|---|
| #1 (Critical) Checkpoint `jsonb` key-order hash | **CLOSED (mock/unit verified)** | `src/lib/canonicalJson.ts` recursive canonical JSON serialization used in `computeCheckpointHash`; legacy fallback kept in `verifyCheckpointIntegrity`. |
| #2 (High) Phase 2 ↔ Phase 5 `modelCaller` unwired | **CLOSED (mock/unit verified)** | `src/services/agents/modelCaller.ts` wires `ModelRouterService`, `ProviderRegistryService`, and `UsageTrackerService` into `createAgentEngine` / `createApp`; fails closed in strict mode. |
| #3 & #4 (High) Dual approval gap & non-atomic consumption | **CLOSED (transactional fake verified; live PG `BLOCKED`)** | `AgentApprovalService.verifyAndConsumeLinkedApprovals` consumes both `mcp_approvals` and `approval_requests` inside **one** shared PostgreSQL transaction (requiring shared `DatabaseManager`, full pre-validation, conditional `UPDATE`s with `status = 'approved'`, `decided_by_user(_id) IS NOT NULL`, `consumed_at IS NULL`, `expires_at > now`, exact 1-row checks, full rollback on failure). `McpSecureExecutor` delegates exclusively via `consumeLinkedApprovals` instead of separate sequential consumption. `resumeRun` preserves `awaiting_approval` on pre-consumption validation failure. |
| #5 (High) In-memory MCP rate limiter | **CLOSED (Lua mock verified; live Redis `BLOCKED`)** | `src/services/mcp/rateLimiter.ts` (`RedisMcpRateLimiter`) implements an atomic multi-scope Redis Lua sliding-window limiter (`tenant`, `user`, `server`, `tool`), failing closed (`503`) in strict mode. |
| #6 (High) Silent `UsageTrackerService` fallback | **CLOSED (mock/unit verified)** | Strict mode / configured DB failures throw `ServiceUnavailableError`; deterministic SHA-256 UUID `idempotencyKey` prevents duplicate inserts. |
| #7 (High) Append-only triggers vs `ON DELETE CASCADE` | **CLOSED (static/schema verified; live PG `23503` `BLOCKED`)** | Forward-only `0006_phase5_integration_remediation.sql` switches event/parent FKs to `ON DELETE RESTRICT`, adds `archived_at TIMESTAMPTZ` soft-delete columns/indexes, re-asserts append-only triggers with zero `DROP TRIGGER`. |
| #8 (Medium) Nested-key idempotency hash collision | **CLOSED (unit verified)** | `computeToolIdempotencyKey`, `computeStepIdempotencyKey`, `computeSchemaHash`, `computeCanonicalArgsHash`, and `computeArgsHash` use recursive canonical JSON serialization. |

### Updated Verification Summary (2026-12-22)
- `typecheck` (`contracts`, `api`, `web`): **PASS**
- `@sahar-ai/api` tests: **86 / 86 PASS** (includes `phase5_integration_remediation.test.ts` P1–P7 and `approval_atomicity.test.ts` 1–8)
- Monorepo `build`: **PASS** (`contracts`, `api`, `web`)
- `check-security-isolation.mjs`: **5 / 5 PASS (clean)**
- Migrations `0000`–`0006`: **35 SQL vs 34 Drizzle tables** (`schema_migrations` only SQL-only, `0` Drizzle-only; `0000`–`0005` untouched)
- Circular dependency scan: **0 cycles** across **75** files in `services/api/src/`
- Secret scans: `SRC_SECRET_SCAN: CLEAN`; `DIST_PROD_SECRET_SCAN: CLEAN`
- **Live infrastructure validation (PostgreSQL 16 runtime, `ON DELETE RESTRICT` / trigger execution, real Redis Lua coordination, multi-replica failover, Phase 3 Live Acceptance):** Remains **`BLOCKED`** until staging infrastructure is approved and provisioned.

