# SAHAR AI 2.0 — Phase 6 Implementation Roadmap

**Document Status:** Architecture & Planning Only (No implementation code written)  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Prerequisite Gate:** `PRE_PHASE6_FINAL_GATE.md` (`GO FOR ISOLATED PHASE 6 CODE DEVELOPMENT`)  
**Phase 3 Live Acceptance:** **`BLOCKED`** (independent of isolated Phase 6 code dev)

Phase 6 is broken into **9 small, independently testable, rollback-safe sub-phases**. Do **not** implement all modules in a single branch/PR. Each sub-phase must pass `typecheck`, unit/integration tests (mocked — zero paid APIs), `build`, `check-security-isolation.mjs`, and circular-dependency check before advancing.

---

## 1. Dependency Order (Execution DAG)

```text
6.0 Prerequisites & Backlog Hardening
 ├──> 6.5 HITL Workspace (over Phase 4/5 approvals) ──┐
 ├──> 6.2 Knowledge Base Engine (0008 part A)         │
 │     └──> 6.3 RAG 2.0 (0008 part B)                 │
 │           ├──> 6.1a Workflow Registry & Validator ─┼──> 6.1b Workflow Executor & Studio
 │           │                                        │          └──> 6.6 Automation Marketplace (0010 part A)
 │           └──> 6.4 AI Evaluation Engine (0009) <───┘
 └──────────────────────────────────────────────────────────────────> 6.7 Enterprise Analytics (0010 part B)
```

---

## 2. Sub-Phase Breakdown

### Sub-Phase `6.0` — Prerequisites & Carried Backlog Hardening
- **Objective:** Close the carried Phase 0–5 operational prerequisites required for safe Phase 6 workers and UI.
- **Scope / Files:**
  - `packages/contracts/src/phase6.ts` (shared enums, permissions, `RagSearchPort`, Zod schemas).
  - `services/api/src/config/env.ts` (`WORKFLOW_TRIGGERS_ENABLED=false`, `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false`).
  - `services/api/src/middleware/auth.ts` (additive Phase 6 permission keys).
  - Fix Backlog #14 (`scheduler.runDueTick` wiring + releasing Redis `idemKey` on failure), #15 (`renewLease` return check + clean shutdown), #13 (`AgentMemoryBridge` tenant-safe owner filter & surfaced errors), and #10 (`docker-compose.yml` migration bootstrap check).
- **DB / API Changes:** None (zero schema change).
- **Security Controls:** Default-false feature flags; unit tests proving RBAC denials.
- **Tests:** Unit tests for scheduler idemKey release, heartbeat lease loss abort, permission matrix, env flag fail-closed parsing.
- **Acceptance:** `typecheck` + existing 86+ tests + new 6.0 tests PASS; 0 circular deps.
- **Status (2026-12-22):** **Completed — `CONDITIONAL PASS`** (`94/94` API tests, `typecheck`, `build`, security isolation, secret scan, `0` cycles; see `PHASE6_0_IMPLEMENTATION_REPORT.md`). Live PostgreSQL/Redis/Docker execution remains untested; Phase 3 Live Acceptance remains **`BLOCKED`**.
- **Rollback:** Revert single PR; zero schema impact.

---

### Sub-Phase `6.5` — Human-in-the-loop Workspace (`0007` Part A)
- **Objective:** Deliver unified approval inbox, comments/`request_changes`, assignee routing, and SLA escalation policies (`on_timeout='expire_deny'`) over existing Phase 4/5 tables.
- **Scope / Files:**
  - Migration `0007_phase6_hitl_workflow_foundation.sql` (Part A tables + additive `approval_requests` columns; verify `agent_checkpoints` trigger).
  - `services/api/src/db/schema.ts` updates.
  - `services/api/src/services/approvals/{workspaceService,escalationService}.ts`.
  - `services/api/src/routes/approvals.ts` mounted at `/api/v1/approvals`.
  - `apps/web/src/components/ApprovalInbox.tsx` (with `previewMode` & surfaced errors).
- **API:** `/api/v1/approvals/*`.
- **Security Controls:** Zero agent self-approval; delegates `approve`/`reject` exclusively to Phase 4/5 atomic methods; `on_timeout='expire_deny'` DB check; append-only comments/escalations.
- **Tests:** Mocked DB concurrency tests, `request_changes` never approves, timeout auto-deny, cross-tenant `404`, `OPERATOR` vs `ADMIN` RBAC.
- **Acceptance:** Unified inbox lists both `approval_requests` and `mcp_approvals` cleanly; existing Phase 4/5 approval tests unchanged.
- **Status (2026-12-22):** **Completed — `CONDITIONAL PASS`** (`101/101` API tests, `typecheck`, `build` with separate `57.97 kB` lazy `ApprovalInbox` chunk, security isolation `5/5`, secret scan clean, `0` cycles, `38` SQL vs `37` Drizzle parity; see `PHASE6_5_IMPLEMENTATION_REPORT.md`). Migration `0007_phase6_hitl_workspace.sql` is **NOT applied**; live PostgreSQL/Redis/Docker execution remains untested; Phase 3 Live Acceptance remains **`BLOCKED`**.
- **Rollback:** Disable `/api/v1/approvals` route mount; additive columns/tables leave Phase 4/5 untouched.

---

### Sub-Phase `6.2` — Knowledge Base Engine (`0008` Part A)
- **Objective:** Build tenant-isolated KB registry, document versioning, safe parsing/chunking, injection screening, and leased ingestion worker reusing `attachments` (GCS + ClamAV).
- **Scope / Files:**
  - Migration `0008_phase6_knowledge_rag_v2.sql` (extends `knowledge_documents` & `knowledge_chunks`, adds `knowledge_bases`, `knowledge_document_versions`, `knowledge_ingestion_jobs`, `rag_retrieval_logs`).
  - `services/api/src/services/knowledge/{kbRegistry,documentService,parser,chunker,ingestionWorker}.ts`.
  - `services/api/src/routes/knowledge.ts` mounted at `/api/v1/knowledge`.
  - `apps/web/src/components/KnowledgeBaseCenter.tsx`.
- **Security Controls:** Rejects `scan_status !== 'clean'` (`422`); strict MIME allowlist; XXE off; max size/chunk/timeout limits; `1536`-dim embedding validation; usage metered to `usage_events` (`modality: 'embedding'`).
- **Tests:** Unclean/quarantined attachment denial, SHA-256 dedupe, atomic version swap on failure (active version stays intact), prompt-injection warning tagging, tenant ACL isolation.
- **Acceptance:** Full mocked upload → scan gate → parse → chunk → embed (fake deterministic 1536-dim test stub) → ready pipeline passes.
- **Status (2026-12-22):** **Completed — `CONDITIONAL PASS`** (`111/111` API tests, `typecheck`, `build` with separate `68.64 kB` lazy `KnowledgeBaseCenter` chunk, security isolation `5/5`, prod secret scan clean, `91` files / `0` cycles, `42` SQL vs `41` Drizzle parity; see `PHASE6_2_IMPLEMENTATION_REPORT.md`). Migration `0008_phase6_knowledge_engine.sql` is **NOT applied**; live PostgreSQL/pgvector, Redis, GCS, ClamAV, and Gemini embeddings remain untested; Phase 3 Live Acceptance remains **`BLOCKED`**.
- **Rollback:** Unmount `/api/v1/knowledge` and stop ingestion worker; nullable additive columns preserve Phase 3.

---

### Sub-Phase `6.3` — RAG 2.0 (`0008` Part B)
- **Objective:** Hybrid semantic (`pgvector` HNSW cosine 1536) + lexical (`tsvector('simple')` GIN) retrieval with RRF, deterministic reranker, untrusted fencing, citations, insufficient-evidence threshold, and telemetry.
- **Scope / Files:**
  - `services/api/src/services/rag/{queryPlanner,hybridRetriever,reranker,contextAssembler,telemetry}.ts`.
  - `services/api/src/routes/rag.ts` mounted at `/api/v1/rag`.
  - Optional `RagSearchPort` callback adapter wired into Phase 3 `ContextManager` / Phase 5 `AgentCoreRuntime` (zero reverse import).
- **Security Controls:** Pre-filter ACL **before** vector/FTS query; fencing tags on every chunk; query hash only in `rag_retrieval_logs`; strict-mode `503` if embedding unavailable (`requireSemantic=true`).
- **Tests:** Cross-tenant/role ACL pre-filter test, RRF ranking determinism, UZ/RU/EN lexical normalization, insufficient-evidence threshold, injection fencing, strict vs degraded mode.
- **Acceptance:** Citation handles map deterministically to exact `(documentId, versionId, chunkId, page, headingPath)`.
- **Status (2026-12-24):** **Completed — `CONDITIONAL PASS`** (`121/121` API tests, `typecheck`, `build` with separate `51.92 kB` lazy `RagWorkspace` chunk, security isolation `5/5`, prod secret scan `0` hits, `100` files / `0` cycles, `44` SQL vs `43` Drizzle parity; see `PHASE6_3_IMPLEMENTATION_REPORT.md`). Migration `0009_phase6_rag_v2.sql` is **NOT applied**; offline tests use `dev_memory_simulation` (live PostgreSQL/pgvector, Redis, GCS, ClamAV, Gemini embedding/LLM APIs remain untested); Phase 3 Live Acceptance remains **`BLOCKED`**.
- **Rollback:** Unmount `/api/v1/rag` and disable optional callback injection.

---

### Sub-Phase `6.1a` — Workflow Registry, Validator & Dry-Run (`0011`) — **`CONDITIONAL PASS`**
- **Objective:** Build versioned workflow storage, strict DAG validator, and zero-side-effect dry-run simulator.
- **Scope / Files:**
  - Migration `0011_phase6_workflows.sql` (unapplied, 13,461 bytes; 6 tables, `ON DELETE RESTRICT`, immutability triggers).
  - `services/api/src/services/workflows/{nodeCatalog,registry,validator,conditionEval,dryRun,store}.ts`.
  - Partial `/api/v1/workflows` CRUD + `/validate` + `/dry-run` + `/publish`.
- **Security Controls:** Forbids `shell`/`eval`/`script`/`raw_http`; safe operator allowlist; write/destructive MCP nodes require `human_approval` gate; bounds (40 nodes / 80 edges / depth 8); `is_enabled=false` default.
- **Tests:** Cycle detection, forbidden node rejection, missing MCP approval gate rejection, canonical hash stability across JSONB key reorder, dry-run zero side-effect assertion (`tests/phase6_1_workflows.test.ts` — 9/9 PASS; suite 139/139 PASS).
- **Acceptance:** Invalid DAGs cannot publish (`422`); published versions are immutable (`409`). See `docs/phase6/PHASE6_1_IMPLEMENTATION_REPORT.md`.
- **Rollback:** Feature-flag off `/api/v1/workflows`.

---

### Sub-Phase `6.1b` — Workflow Execution Engine & Visual Studio — **`CONDITIONAL PASS`**
- **Objective:** Implement durable DAG executor (`workflow_runs`, `workflow_node_runs`, `workflow_checkpoints`, `workflow_run_events`) integrated with `AgentCoreRuntime`, `McpSecureExecutor`, `RagService`, `AgentApprovalService`, plus lazy-loaded `WorkflowStudio.tsx`.
- **Scope / Files:**
  - `services/api/src/services/workflows/{executor,index}.ts` and `services/api/src/routes/workflows.ts`.
  - Complete `/api/v1/workflows/runs/*` endpoints + inverted `onApprovalDecided` callback in `app.ts` (0 cycles).
  - `apps/web/src/components/WorkflowStudio.tsx` (**code-split via `React.lazy`**: `WorkflowStudio-DnboQQC_.js` **57.74 kB** / **10.30 kB** gzip).
- **Security Controls:** `WORKFLOW_TRIGGERS_ENABLED=false` default; `Idempotency-Key` uniqueness; single-tx linked approval consumption; cooperative cancel; budget cap checked per node; retry restricted to idempotent nodes only; tamper-evident SHA-256 checkpoints.
- **Tests:** End-to-end mocked DAG, duplicate trigger idempotency, pause/resume/reject/expire on HITL approval, cancellation, timeout, lease loss, tampered checkpoint rejection, stale run recovery, strict/audit fail-closed (`503`).
- **Acceptance:** Approval resume survives simulated restart; zero duplicate execution across recovery. Live PostgreSQL/Redis verification pending staging infrastructure; Phase 3 remains `BLOCKED`.
- **Rollback:** Disable `WORKFLOW_TRIGGERS_ENABLED` and unmount run endpoints; revert UI tab.

---

### Sub-Phase `6.4` — AI Evaluation Engine (`0010`)
- **Objective:** Datasets, deterministic & opt-in LLM-as-Judge metrics, budget-capped async runner, baseline regression comparison, and `EvaluationCenter.tsx`.
- **Scope / Files:**
  - Migration `0010_phase6_evaluations.sql` (follows `0009_phase6_rag_v2.sql`).
  - `services/api/src/services/evaluations/{datasets,metrics,judge,store,runner,comparator,index}.ts`.
  - `services/api/src/routes/evaluations.ts` mounted at `/api/v1/evaluations`.
  - `apps/web/src/components/EvaluationCenter.tsx` (lazy-loaded).
- **Security Controls:** Required `budgetUsdCap`; canonical SHA-256 hashing + secret redaction; zero paid calls in offline test mode; LLM-as-Judge disabled by default (`llm_judge_allowed_by_tenant=false`) with prompt hash & disclaimer; human-only baselines (`approved_by_is_agent=false`); snapshot-only `agent`/`workflow` mode (zero execution side effects).
- **Tests:** Deterministic recall@k / precision@k / MRR / NDCG@k / citation / groundedness math, budget stop before next item, mismatched `dataset_sha256` compare rejection (`409`), regression flag trigger (`autoActivated: false`), RAG reuse, LLM-as-Judge opt-in & redaction, cancellation, outage, audit fail-closed (`503`), strict mode fail-closed.
- **Acceptance:** Full offline eval run against mocked RAG & provider adapters completes with reproducible metrics.
- **Status (2026-12-24):** **Completed — `CONDITIONAL PASS`** (`130/130` API tests, `typecheck`, `build` with separate `66.26 kB` lazy `EvaluationCenter` chunk, security isolation `5/5`, prod secret scan `0` hits, `108` files / `0` cycles, `51` SQL vs `50` Drizzle parity; see `PHASE6_4_IMPLEMENTATION_REPORT.md`). Migration `0010_phase6_evaluations.sql` is **NOT applied**; offline tests use `dev_memory_simulation` (live PostgreSQL, Redis, and paid model/judge APIs remain untested); Phase 3 Live Acceptance remains **`BLOCKED`**.
- **Rollback:** Unmount `/api/v1/evaluations`.

---

### Sub-Phase `6.6` — Automation Marketplace (`0012`)
- **Objective:** Curated/internal/imported template catalog, security & compatibility scanner, secret-stripped import/export, admin-controlled publishing, and disabled-draft install wizard.
- **Scope / Files:**
  - Migration `0012_phase6_marketplace.sql` (unapplied; follows `0011_phase6_workflows.sql`).
  - `services/api/src/services/marketplace/{securityScanner,store,service,index}.ts`.
  - `services/api/src/routes/marketplace.ts` mounted at `/api/v1/marketplace`.
  - `apps/web/src/components/MarketplaceCenter.tsx` (lazy-loaded).
- **Security Controls:** `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false`; no remote URL fetch; secret regex scanner; SHA-256 package digest; imported templates default `draft`/`is_enabled=false`/`source_verified=false`; install creates disabled draft workflow only.
- **Tests:** Secret-bearing template rejected (`422`), export strips credentials/vault refs/user IDs, tampered digest rejected, non-admin/agent actions blocked (`403`), disabled template install blocked (`409`), strict mode & audit fail-closed (`503`).
- **Acceptance:** Export → Preview → Validate → Import → Idempotent Install creates a valid disabled draft workflow without side effects.
- **Status (2026-12-24):** **Completed — `CONDITIONAL PASS`** (`146/146` API tests including `7/7` new Phase 6.6 tests, `typecheck`, `build` with separate `65.69 kB` lazy `MarketplaceCenter` chunk, security isolation `5/5`, `122` files / `0` cycles, `61` SQL vs `60` Drizzle parity, migrations `0000`–`0011` intact; see `PHASE6_6_IMPLEMENTATION_REPORT.md`). Migration `0012_phase6_marketplace.sql` is **NOT applied**; live PostgreSQL/Redis verification remains pending; Phase 3 Live Acceptance remains **`BLOCKED`**.
- **Rollback:** Unmount `/api/v1/marketplace`; installed workflows remain independent drafts.

---

### Sub-Phase `6.7` — Enterprise Analytics (Zero New Migrations)
- **Objective:** Read-only unified analytics API aggregating existing operational stores and lazy-loaded `EnterpriseAnalyticsCenter.tsx`.
- **Scope / Files:**
  - Zero new migrations (`0000`–`0012` untouched; parity stays `61` SQL / `60` Drizzle).
  - `services/api/src/services/analytics/{stats,analyticsService,index}.ts`.
  - `services/api/src/routes/analytics.ts` mounted at `/api/v1/analytics` (12 read-only `GET` endpoints).
  - `apps/web/src/components/EnterpriseAnalyticsCenter.tsx` (lazy-loaded).
- **Security Controls:** Strict tenant isolation (`USER` denied `403`; `OPERATOR` limited to ops subset with cost & `operatorActivity` stripped); zero raw prompts/chunks/PII/emails; tenant-salted SHA-256 operator pseudonyms (`ADMIN`/`SUPER_ADMIN` only); 90-day max UTC window clamp; mandatory `analytics.read` audit & strict-mode fail-closed (`503`).
- **Tests:** UTC window/percentile/pseudonym helpers, empty-dataset `null` (never fabricated `0`), end-to-end seeded aggregates & privacy redaction, separate-ledger deduplication (zero double-counting), read-only invariant, cross-tenant isolation, `401`/`403` RBAC, strict-mode & audit-outage `503`.
- **Acceptance:** All 12 analytics endpoints return consistent redacted aggregates across seeded mock data.
- **Status (2026-12-25):** **Completed — `CONDITIONAL PASS`** (`151/151` API tests including `5/5` new Phase 6.7 tests, `typecheck` 0 errors, `build` with separate `62.79 kB` / `7.41 kB` gzip lazy `EnterpriseAnalyticsCenter` chunk, security isolation `5/5`, `126` files / `0` cycles, `61` SQL vs `60` Drizzle parity, migrations `0000`–`0012` intact; see `PHASE6_7_IMPLEMENTATION_REPORT.md`). Live PostgreSQL/Redis verification remains pending; Phase 3 Live Acceptance remains **`BLOCKED`**.
- **Rollback:** Unmount `/api/v1/analytics`; zero impact on transactional workflows.

---

## 3. Verification Gates Between Sub-Phases

Every sub-phase PR MUST record:
1. `npm --prefix sahar-ai-2 run typecheck` — PASS
2. `npm --prefix sahar-ai-2 run test --workspace @sahar-ai/api` — 100% PASS (zero skipped, zero regressions on prior 86 tests)
3. `npm --prefix sahar-ai-2 run build` — PASS (monitor lazy-chunk split vs existing `840.71 kB` warning)
4. `node sahar-ai-2/scripts/staging/check-security-isolation.mjs` — 5/5 PASS
5. Circular dependency scan on `services/api/src/` — **0 cycles**
6. Secret scan on `src/` & `dist/` — **CLEAN**
7. Schema parity check (when adding `0007`–`0010`) — **0 `drizzleOnly`**
