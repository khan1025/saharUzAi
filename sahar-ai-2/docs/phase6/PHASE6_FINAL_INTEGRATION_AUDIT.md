# SAHAR AI 2.0 — Phase 6 Final Integration Audit & Acceptance Gate

**Audit Date:** 2026-12-25  
**Project Root:** `/sahar-ai-2/`  
**Audit Type:** **AUDIT ONLY** (Zero source code, config, test, or migration modifications performed)  
**Environment Verified:** **A. Offline implementation verification ONLY** (Local infrastructure & live staging NOT verified)

---

## Final Verdicts (Separate Statuses)

| Scope | Verdict | Rationale |
| --- | --- | --- |
| **Phase 6 Isolated Implementation** | **`CONDITIONAL PASS`** | All 8 Phase 6 sub-phases pass typecheck, full API test suite (`151/151`), production build, security scan (`5/5`), secret scan, circular dependency scan (`0` cycles), and migration immutability (`0000`–`0012`). Documented non-critical defects (`DEF-01`–`DEF-08`) remain open. |
| **Phase 6 Cross-Module Integration** | **`CONDITIONAL PASS`** | Contracts, DI wiring, L3→L4 callback inversion (`onApprovalDecided`), RBAC boundaries, and offline lifecycle flows integrate cleanly without duplicate engines or cycles. Conditional on resolving `DEF-01` (analytics `usage_events` non-`user:` tenant scope & 50-row cap), `DEF-02` (`routes/mcp.ts` override audit), `DEF-03` (DB post-commit audit ordering), and completing live staging verification. |
| **Phase 3 Live Acceptance** | **`BLOCKED`** | Unchanged. Zero live PostgreSQL/pgvector, Redis TLS, GCS, ClamAV, or external provider staging verification has been performed. |

---

## 1. Executive Summary

This final audit cross-checked all eight Phase 6 implementation reports (`6.0` through `6.7`) and `PHASE6_IMPLEMENTATION_ROADMAP.md` against the actual codebase, contracts, migrations `0000`–`0012`, frontend components, and freshly executed offline verification commands inside `/sahar-ai-2/`.

- **Core integrity holds:** Zero circular dependencies (`126` TS files / `0` cycles), zero hardcoded secrets, zero `ON DELETE CASCADE` in Phase 6 migrations (`0007`–`0012`), zero duplicate registries or approval/workflow engines, default-disabled automation flags (`WORKFLOW_TRIGGERS_ENABLED=false`, `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false`), and `151/151` passing API tests (`0` failed, `0` skipped).
- **Schema parity resolved:** The `61 SQL / 60 Drizzle` difference is confirmed to be **`schema_migrations`** (`0000_phase1_init.sql:277`), an intentionally SQL-only internal migration-tracking table. Zero Drizzle definitions are missing (`drizzleOnly: []`).
- **Audit-uncovered defects (not fixed per audit-only mandate):** Found **1** analytics scoping/truncation issue (`DEF-01`, Medium), **3** previously carried hardening items still open (`DEF-02`–`DEF-04`, Medium), **1** minor report-vs-code audit claim discrepancy (`DEF-05`, Low), **1** pseudonym salting hardening note (`DEF-06`, Low), **1** UI polish/bundle item (`DEF-07`, Low), and **1** global user-assignee scoping note (`DEF-08`, Info).
- **No live infrastructure acceptance is claimed.** All executed checks are strictly offline.

---

## 2. Phase 6 Module-by-Module Status

| Sub-Phase | Module | Report Verdict | Audit Status | Test File & Count | Registered in `package.json` |
| --- | --- | --- | --- | --- | --- |
| `6.0` | Prerequisites & Backlog Hardening | `CONDITIONAL PASS` | `CONDITIONAL PASS` | `phase6_0_remediation.test.ts` (**8**) | Yes |
| `6.5` | Human-in-the-loop Workspace | `CONDITIONAL PASS` | `CONDITIONAL PASS` | `phase6_5_hitl.test.ts` (**7**) | Yes |
| `6.2` | Knowledge Base Engine | `CONDITIONAL PASS` | `CONDITIONAL PASS` | `phase6_2_knowledge.test.ts` (**10**) | Yes |
| `6.3` | RAG 2.0 | `CONDITIONAL PASS` | `CONDITIONAL PASS` | `phase6_3_rag.test.ts` (**10**) | Yes |
| `6.4` | AI Evaluation Engine | `CONDITIONAL PASS` | `CONDITIONAL PASS` | `phase6_4_evaluations.test.ts` (**9**) | Yes |
| `6.1` | Visual Workflow Builder & Execution Engine (`6.1a`+`6.1b`) | `CONDITIONAL PASS` | `CONDITIONAL PASS` | `phase6_1_workflows.test.ts` (**9**) | Yes |
| `6.6` | Automation Marketplace | `CONDITIONAL PASS` | `CONDITIONAL PASS` | `phase6_6_marketplace.test.ts` (**7**) | Yes |
| `6.7` | Enterprise Analytics | `CONDITIONAL PASS` | `CONDITIONAL PASS` | `phase6_7_analytics.test.ts` (**5**) | Yes |

*Total Phase 6 dedicated tests: **65 tests** across 8 files. Total API suite: **151 tests** (including Phases 1–5 + SSRF + approval atomicity).*

### Report-vs-Code Cross-Check Notes
- **Confirmed Accurate:** Migration byte sizes (`0000`–`0012`), zero circular dependencies, lazy chunking of all 7 UI workspaces, default-false automation flags, `61/60` parity explanation, and workflow/HITL/RAG/eval/marketplace security invariants all match actual code on disk.
- **Discrepancy Found (`DEF-05`):** `PHASE6_7_IMPLEMENTATION_REPORT.md` line 62 claims *"Every analytics query emits a mandatory `analytics.read` audit event."* Actual code (`services/api/src/services/analytics/analyticsService.ts`) calls `this.auditAccess(...)` on **10** endpoints and omits it on **`getFilters`** (line `1705`) and **`getMetadata`** (line `1739`).
- **Stale Carryover Confirmed (`DEF-02`, `DEF-03`, `DEF-04`):** `routes/mcp.ts` override audit (flagged in `6.0`), `AgentApprovalService.decideApproval` post-commit audit ordering in DB mode (flagged in `6.5`), and `Dockerfile` `.sql` migration packaging (flagged in `6.0`) remain open.
- **Report/Code Naming Alignment:** `PHASE6_IMPLEMENTATION_ROADMAP.md` §1 still shows older draft migration numbers in its ASCII diagram (`0008` part B, `0010` part A/B) while §2 reflects actual migration numbers (`0007`–`0012`). Recommend keeping §1 synchronized in a future doc update.

---

## 3. Cross-Module Integration Results

Verified wiring inside `services/api/src/app.ts` and service factories:

- **Contracts (`@sahar-ai/contracts`):** Built cleanly; shared types (`RagSearchPort`, `PlatformRole`, workflow/approval/eval/marketplace/analytics DTOs) are acyclic with type-only imports where appropriate.
- **No Duplicate Engines:**
  - Single `AgentApprovalService` (`approval_requests`) + `McpPermissionEngine` (`mcp_approvals`); `HitlWorkspaceService` (6.5) is strictly a facade over both.
  - Single `WorkflowRegistryService` & `WorkflowExecutor` (6.1); `MarketplaceService` (6.6) delegates install draft creation directly to `WorkflowRegistryService`.
  - Single `KnowledgeStore` (6.2); `RagService` (6.3) queries active searchable chunks through it; `EvalRunnerService` (6.4) reuses `RagService` (`isAgentActor: true`).
  - Single `EnterpriseAnalyticsService` (6.7) reads strictly from existing engine stores/services — zero mutation paths, `GET` routes only.
- **Callback Inversion (Layer Hygiene):** `hitlEngine` (L3) accepts `onApprovalDecided` in `app.ts:238-245` invoking `workflowEngineRef.executor.handleApprovalDecided(event)` (L4), preserving **0 circular dependencies** across 126 files.
- **Feature Flags (`services/api/src/config/env.ts:122-123, 332-334`):**
  - `WORKFLOW_TRIGGERS_ENABLED`: defaults `'false'` (strict `=== 'true'`); enforced in `workflows/registry.ts:170` and `workflows/executor.ts:171`.
  - `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED`: defaults `'false'` (strict `=== 'true'`).
- **Tenant & Audit Propagation:**
  - Verified `resolveTenantScope` (`middleware/auth.ts:184-218`) is used in all Phase 4–6.7 routers.
  - **Gap noted (`DEF-02`):** `routes/mcp.ts:98-100` calls `resolveTenantScope(req).tenantId` without auditing `isCrossTenantOverride`.
  - **Gap noted (`DEF-01`):** `analyticsService.ts:206-208, 284-293` passes `undefined` to `usageTracker.getSummaryFromDb` / `getSummary` for non-`user:` tenants and truncates `recentEvents` at 50 rows (`usageTracker.ts:340`).

---

## 4. Workflow Lifecycle Verification (Offline Deterministic Trace)

Traced end-to-end across `services/api/src/services/workflows/{validator,dryRun,registry,executor}.ts`, `routes/workflows.ts`, `services/marketplace/`, `services/approvals/`, `services/analytics/`, and test suites (`phase6_1_workflows.test.ts`, `phase6_6_marketplace.test.ts`, `phase6_7_analytics.test.ts`):

| Lifecycle Step | Status | Evidence |
| --- | --- | --- |
| 1. Workflow creation | **PASS** | Draft creation disabled by default (`is_enabled=FALSE`, `triggers_enabled=FALSE`, `requires_approval_for_writes=TRUE`). |
| 2. DAG validation | **PASS** | `validator.ts` enforces allowlist, forbidden node/config regex scan, 40/80/depth-8 bounds, Kahn cycle detection, retry bans on non-idempotent/write nodes (`lines 292-301, 371-375`), and upstream `human_approval` gate enforcement. |
| 3. Workflow versioning | **PASS** | Immutable once published (`prevent_published_workflow_version_mutation()` in `0011_phase6_workflows.sql:228, 247`). |
| 4. Dry-run | **PASS** | `dryRun.ts` is pure zero-side-effect simulation (`sideEffectsExecuted: 0`). |
| 5. Execution start | **PASS** | Requires `Idempotency-Key`; non-manual triggers blocked when `WORKFLOW_TRIGGERS_ENABLED=false` (`executor.ts:171`). |
| 6. Agent invocation | **PASS** | Wired through `AgentCoreRuntime` (or injectable stub in offline tests). |
| 7. Knowledge retrieval | **PASS** | Wired through `RagService` (reusing L2 KB ACL pre-filter). |
| 8. Approved MCP invocation | **PASS** | Wired through `McpSecureExecutor`; write/destructive tools require upstream approval gate. |
| 9. Human approval pause | **PASS** | `executor.ts:800` calls `approvals.requestApproval(...)` with `sourceType: 'workflow'`. |
| 10. Approval / rejection | **PASS** | `APPROVAL_REJECTED` (`executor.ts:334, 492`) and `APPROVAL_EXPIRED` (`executor.ts:344`) terminate fail-closed; `request_changes` leaves status `pending`. |
| 11. Resume / termination | **PASS** | `executor.ts:370` consumes approval atomically via `approvals.verifyAndConsumeApproval(...)`; rejected/expired cannot resume. |
| 12. Checkpoint persistence | **PASS** | Canonical SHA-256 verified before resume (`CHECKPOINT_TAMPERED` fail-closed at `executor.ts:614`). |
| 13. Final execution result | **PASS** | Distributed lease renewal checked via `coordinator.renewLease` (`executor.ts:745`); lease loss fences stale worker writes. |
| 14. Analytics aggregation | **PASS (with `DEF-01` caveat)** | `phase6_7_analytics.test.ts` confirms seeded workflow/agent/approval/marketplace/cost aggregation with zero raw prompt/goal/arg leakage; non-`user:` `usage_events` scope caveat documented in `DEF-01`. |

- **Marketplace Import Safety:** Verified in `phase6_6_marketplace.test.ts` — import creates `draft` / `isEnabled: false` / `sourceVerified: false`; install creates disabled draft workflow (`triggersEnabled: false`); zero workflow execution occurs during preview/validate/import/install.

---

## 5. HITL & Approval Security Results

- **Unified Facade:** `HitlWorkspaceService` delegates `approve`/`reject` exclusively to `AgentApprovalService.decideApproval` (atomic single-tx update of linked `approval_requests` + `mcp_approvals` in PG mode) and `McpPermissionEngine.decideApproval`.
- **Human-Only Enforcement:** `requireHumanOperator` blocks `isAgentActor: true` (`403`) across `agents`, `mcp`, `approvals`, `knowledge`, `rag`, `evaluations`, `workflows`, and `marketplace` mutation routes.
- **No Auto-Approve on Timeout:** Both app logic and SQL `CHECK (on_timeout = 'expire_deny')` prohibit timeout auto-approval; `expireIfOverdue` transitions overdue items to `expired`.
- **Audit Ordering Note (`DEF-03`):** In DB mode, `AgentApprovalService.decideApproval` emits `recordMandatoryAudit` after transaction commit (`approvals.ts:220, 267`). Dev-memory mode rolls back cleanly on audit error.

---

## 6. Tenant Isolation & RBAC Results

- **Auth Middleware (`middleware/auth.ts`):** Fail-closed `401` on missing/invalid/malformed token; `503` on auth DB outage; server-side role bootstrapping only (`emailVerified` required for email match).
- **Role Matrix Verified:**
  - `USER`: `['chat.use']` only; denied `403` on all 12 `/api/v1/analytics/*` endpoints, HITL, evals, etc.
  - `OPERATOR`: ops subset only; denied cost & `operatorActivity` in analytics; denied admin mutations.
  - `ANALYST`: read-only analytics/workflows/knowledge/evals/marketplace.
  - `ADMIN` / `SUPER_ADMIN`: full domain controls; global `platform` marketplace publish restricted strictly to `SUPER_ADMIN`.
- **Cross-Tenant Spoofing:** Verified `resolveTenantScope` blocks non-`SUPER_ADMIN` and agent actors from overriding `X-Tenant-Id` (`403`).
- **Analytics Privacy:** Verified zero raw prompts, goals, approval args, emails, or raw admin UUIDs appear in tested responses (`phase6_7_analytics.test.ts`); `operatorActivity` returns `op_<12hex>` pseudonyms to `ADMIN`/`SUPER_ADMIN` only and `null` to `OPERATOR`.
- **Analytics `usage_events` Scope Caveat (`DEF-01`):** See §11.
- **MCP Override Audit Gap (`DEF-02`):** See §11.

---

## 7. Database & Migration Audit (`0000`–`0012`)

All 13 forward-only SQL migrations remain intact, unchanged in byte size, strictly ordered, and **NOT applied** to any database:

| Migration File | Exact Size (bytes) |
| --- | ---: |
| `0000_phase1_init.sql` | `12,926` |
| `0001_phase2_providers.sql` | `2,600` |
| `0002_phase3_conversations_memory.sql` | `6,687` |
| `0003_phase3_security_remediation.sql` | `2,465` |
| `0004_phase4_mcp_engine.sql` | `13,830` |
| `0005_phase5_agent_engine.sql` | `13,284` |
| `0006_phase5_integration_remediation.sql` | `6,446` |
| `0007_phase6_hitl_workspace.sql` | `8,970` |
| `0008_phase6_knowledge_engine.sql` | `13,240` |
| `0009_phase6_rag_v2.sql` | `7,517` |
| `0010_phase6_evaluations.sql` | `14,325` |
| `0011_phase6_workflows.sql` | `13,461` |
| `0012_phase6_marketplace.sql` | `6,689` |

- **Duplicate `CREATE TABLE` statements:** `0` (`[]`).
- **SQL Views (`CREATE VIEW`):** `0` (`[]`).
- **`ON DELETE CASCADE` in Phase 6 (`0007`–`0012`):** `0` (all FKs use `ON DELETE RESTRICT`; `0007` also replaced `agent_checkpoints`'s legacy cascade FK). Pre-Phase-6 migrations (`0000`, `0002`, `0004`, `0005`) retain legacy cascades noted in `0006`'s remediation.
- **Append-Only / Immutability Triggers Verified:**
  - `0003`: `trg_audit_logs_no_update_delete`
  - `0004`: `trg_mcp_execution_events_no_mutation`
  - `0005`: `trg_agent_run_events_no_mutation`
  - `0007`: `trg_agent_checkpoints_no_mutation`, `trg_approval_review_comments_no_mutation`, `trg_approval_escalations_no_mutation`
  - `0009`: `trg_rag_retrieval_logs_immutable`
  - `0010`: `trg_eval_dataset_versions_immutable`, `trg_eval_dataset_items_immutable`, `trg_eval_results_immutable`
  - `0011`: `trg_workflow_versions_immutable`, `trg_workflow_checkpoints_immutable`, `trg_workflow_run_events_immutable`
  - `0012`: `trg_marketplace_version_immutable`, `trg_marketplace_event_append_only`
- **Tenant Columns:** All newly introduced Phase 6 tables (`0007`–`0012`) carry `tenant_id TEXT NOT NULL` (or intentionally nullable `tenant_id` for `platform_curated` records in `marketplace_templates` / `marketplace_template_versions`) with tenant-prefixed composite indexes.

---

## 8. Explanation of the `61 / 60` Schema Parity Difference

- **Exact SQL Table Count:** **`61`**
- **Exact Drizzle `pgTable` Count:** **`60`**
- **`drizzleOnly`:** **`[]` (0)**
- **`sqlOnly`:** **`["schema_migrations"]` (1)**
- **Origin:** `services/api/src/db/migrations/0000_phase1_init.sql:277` (`CREATE TABLE IF NOT EXISTS schema_migrations (...)`, also idempotently created by `services/api/src/db/migrate.ts:19`).
- **Classification:** **Intentionally SQL-only internal migration-tracking table** (not an application domain table, not a trigger/view, not a missing Drizzle definition, and not a counting error or schema mismatch). No schema change or migration is required.

---

## 9. Full Offline Test & Build Results (Freshly Executed)

| Verification Gate | Command | Exact Result |
| --- | --- | --- |
| Monorepo Typecheck | `npm --prefix sahar-ai-2 run typecheck` | **PASS** (exit `0`; `contracts`, `api`, `web` — `0` errors) |
| Full API Test Suite | `npm --prefix sahar-ai-2 --workspace @sahar-ai/api test -- --test-reporter=spec` | **PASS** (`151` tests, `151` pass, `0` fail, `0` cancelled, `0` skipped, `58,562.40 ms`) |
| Production Build | `npm --prefix sahar-ai-2 run build` | **PASS** (exit `0`; Vite built `1705` modules in `6.60s`) |
| Security & Isolation Scan | `node sahar-ai-2/scripts/staging/check-security-isolation.mjs` | **PASS** (`5/5` checks clean) |
| Secret Scan | Pattern grep (`AIza…`, `sk-…`, `ghp_…`, `BEGIN … PRIVATE KEY`) across `services/api/{src,dist/src}`, `packages/contracts/src`, `apps/web/src` | **CLEAN** (exit `1` — `0` matches) |
| Circular Dependency Scan | AST import walk over `services/api/src/` | **PASS** (`126` TS files, **`0` cycles**) |
| SQL / Drizzle Parity | Regex inventory across `migrations/*.sql` vs `db/schema.ts` | **PASS** (`61` SQL / `60` Drizzle, `sqlOnly: ["schema_migrations"]`, `drizzleOnly: []`, `0` duplicates) |
| Migration Immutability | Exact byte-size check across `0000`–`0012` | **PASS** (all 13 files match prior reports byte-for-byte) |

---

## 10. Frontend Integration Results

All 7 Phase 6 UI workspaces are registered in `apps/web/src/App.tsx`, code-split via `React.lazy` + `<Suspense>`, expose default exports, guard against `previewMode`, handle errors, show loading/busy indicators, and contain **zero** `dangerouslySetInnerHTML`, `window.alert`, or `window.open` occurrences across `apps/web/src/`:

| Component | Lazy Bundle Chunk | Size (Raw / Gzip) | `previewMode` | Loading / Busy | Error State | API Prefix |
| --- | --- | --- | :---: | :---: | :---: | --- |
| `RagWorkspace.tsx` | `RagWorkspace-BLvEYTmv.js` | `51.70 kB` / `8.10 kB` | Yes | Yes (`loading`) | Yes | `/api/v1/rag/*`, `/api/v1/knowledge/bases` |
| `WorkflowStudio.tsx` | `WorkflowStudio-FAWcnh5u.js` | `57.40 kB` / `10.24 kB` | Yes | Yes (`loading`) | Yes | `/api/v1/workflows/*` |
| `ApprovalInbox.tsx` | `ApprovalInbox-Bk_pj0kf.js` | `57.49 kB` / `8.95 kB` | Yes | Yes (`loading`) | Yes | `/api/v1/approvals/*` |
| `EnterpriseAnalyticsCenter.tsx` | `EnterpriseAnalyticsCenter-CuMDvGFO.js` | `62.79 kB` / `7.41 kB` | Yes | Yes (`busy`) | Yes | `/api/v1/analytics/*` |
| `MarketplaceCenter.tsx` | `MarketplaceCenter-DyL0lZ0B.js` | `65.69 kB` / `9.74 kB` | Yes | Yes (`busy`) | Yes | `/api/v1/marketplace/*` |
| `EvaluationCenter.tsx` | `EvaluationCenter-BN4F-Ud4.js` | `66.26 kB` / `9.44 kB` | Yes | Yes (`loading`) | Yes | `/api/v1/evaluations/*` |
| `KnowledgeBaseCenter.tsx` | `KnowledgeBaseCenter-CnmW0dyr.js` | `67.84 kB` / `9.94 kB` | Yes | Yes (`loading`) | Yes | `/api/v1/knowledge/*`, `/api/v1/attachments` |

- Main entry bundle: `index-BmDmJa28.js` (`857.91 kB` / `206.19 kB` gzip) — exceeds Vite's `500 kB` advisory threshold (`DEF-07`).

---

## 11. Security Findings & Outstanding Defects by Severity

**Critical:** None (`0`).  
**High:** None (`0`) in current isolated single-tenant/per-user operation (note: `DEF-01` escalates to **High** if multi-tenant org workspaces share one DB and `SUPER_ADMIN` uses tenant-scoped cost views).

| ID | Severity | Affected Module / File | Evidence & Risk | Recommended Remediation |
| --- | --- | --- | --- | --- |
| `DEF-01` | **Medium** | `services/api/src/services/analytics/analyticsService.ts:206-208, 284-293` & `services/api/src/services/usage/usageTracker.ts:216-260, 340` | `extractUserFilterId(tenantId)` returns `undefined` for non-`user:` tenants (`default`, org tenants), causing `getSummaryFromDb(undefined)` / `getSummary(undefined)` to aggregate `usage_events` across all users/tenants; `usage_events` lacks `tenant_id`; `recentEvents` is capped at 50 rows, silently truncating busy windows. (`ADMIN`/`ANALYST`/`OPERATOR` remain safe via `user:<id>` scoping.) | Add `tenant_id` to `usage_events` via future migration `0013` and add a dedicated windowed analytics query without the 50-row slice cap. |
| `DEF-02` | **Medium** | `services/api/src/routes/mcp.ts:98-100` | Calls `resolveTenantScope(req).tenantId` directly without emitting mandatory `authz.super_admin_tenant_override` audit when `isCrossTenantOverride` is true (carried from Phase 6.0). | Mirror the override audit pattern from `services/api/src/routes/agents.ts:159-165` in `routes/mcp.ts`. |
| `DEF-03` | **Medium** | `services/api/src/services/agents/approvals.ts:220, 267` | In PostgreSQL mode, `decideApproval` calls `recordMandatoryAudit` after the DB transaction commits; an audit insert failure post-commit returns `503` while the decision remains committed (carried from Phase 6.5). | Persist the `audit_logs` record inside the same DB transaction (`tx`). |
| `DEF-04` | **Medium** | `Dockerfile` | Runtime image does not bundle `.sql` migration files (local `docker-compose.yml` uses a read-only bind mount; carried from Phase 6.0). | Package `services/api/src/db/migrations/*.sql` into the migration/runtime container image before Cloud Run rollout. |
| `DEF-05` | **Low** | `docs/phase6/PHASE6_7_IMPLEMENTATION_REPORT.md:62` vs `services/api/src/services/analytics/analyticsService.ts:1705, 1739` | Report claims all analytics queries emit `analytics.read` audit; code audits **10/12** endpoints (omits `/filters` and `/metadata`). | Either add `auditAccess` to `getFilters` and `getMetadata` or clarify report wording. |
| `DEF-06` | **Low** | `services/api/src/services/analytics/stats.ts:163-169` | `hashOperatorId` uses a fixed prefix string instead of a secret HMAC key; deterministic per tenant and hides raw UUIDs, but vulnerable to known-UUID correlation by insiders. | Switch to HMAC-SHA256 using a dedicated secret env var if unlinkable pseudonyms are required. |
| `DEF-07` | **Low** | `apps/web/src/App.tsx:388-550, 788`, `i18n/translations.ts`, Vite build | Phase 6 sidebar items lack `<Lock>` role indicators for `USER` (backend still enforces `403`); `phaseBadge` still reads `"Phase 3: Conversations & Memory"`; main bundle is `857.91 kB` (>500 kB Vite advisory). | Add role-aware nav lock badges, update `phaseBadge` copy, and split Phase 1–5 control centers with `React.lazy`. |
| `DEF-08` | **Info** | `services/api/src/services/approvals/workspaceService.ts` | Phase 1 `users` table has no `tenant_id`; DB-mode `assign()` checks `ADMIN`/`SUPER_ADMIN` globally unless `approvalAssigneeResolver` is provided (carried from Phase 6.5). | Supply tenant-aware `approvalAssigneeResolver` in multi-tenant staging deployments. |

---

## 12. Offline vs. Live Infrastructure Status

| Tier | Status | Notes |
| --- | --- | --- |
| **A. Offline Implementation Verification** | **VERIFIED (`CONDITIONAL PASS`)** | `typecheck`, `151/151` API tests (`dev_memory_simulation` / mocks), Vite production build, security isolation scan (`5/5`), secret scan, circular dependency scan (`0` cycles), migration immutability (`0000`–`0012`), and `61/60` schema parity all passed. |
| **B. Local Infrastructure Verification** | **NOT PERFORMED** | Local Docker Compose, PostgreSQL + `pgvector`, Redis, and ClamAV daemons were not started or exercised. |
| **C. Live Staging Verification** | **NOT PERFORMED / `BLOCKED`** | Cloud SQL PostgreSQL/pgvector, Memorystore Redis TLS, private GCS attachments, ClamAV `clamd`, Gemini embeddings (`gemini-embedding-001`), live LLM provider calls, and external MCP integrations remain unverified. Migrations `0007`–`0012` are unapplied. |

---

## 13. Pre-Staging Remediation Checklist (Recommended Order)

1. Fix `DEF-01` (`usage_events` tenant scoping & non-truncated analytics query) before multi-tenant `SUPER_ADMIN` cost reporting.
2. Fix `DEF-02` (`routes/mcp.ts` override audit) and `DEF-03` (transactional audit write in `AgentApprovalService.decideApproval`).
3. Fix `DEF-04` (`Dockerfile` SQL migration packaging) before Cloud Run migration job execution.
4. Execute live local/staging verification (Tier B & C): apply `0000`–`0012` in order, verify triggers/FKs/HNSW/GIN indexes, Redis TLS Lua leases/idempotency, GCS/ClamAV pipeline, and real embedding/provider calls to clear **Phase 3 Live Acceptance**.
5. Address `DEF-05`–`DEF-08` polish/hardening items as part of release hygiene.
