# SAHAR AI 2.0 — Phase 6 Architecture
## Enterprise Intelligence & Automation Platform

**Document Status:** Architecture & Planning Only (No implementation code written)  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Prerequisite Gate:** `docs/phase6/PRE_PHASE6_FINAL_GATE.md` (`GO FOR ISOLATED PHASE 6 CODE DEVELOPMENT`)  
**Phase 3 Live Acceptance:** **`BLOCKED`** (unchanged; no cloud infrastructure provisioned)  
**Production Isolation:** Zero contact with SAHAR.UZ production backend, frontend, database, Firestore, Telegram bot, or deployments.

---

## 1. Architectural Mandate & Design Principles

Phase 6 elevates SAHAR AI 2.0 from a tool-enabled Autonomous Agent Engine (Phases 0–5) into an **Enterprise Intelligence & Automation Platform** composed of seven tightly scoped modules:

1. **Module 6.1 — Visual Workflow Builder** (`services/workflows/` + `apps/web/.../WorkflowStudio.tsx`)
2. **Module 6.2 — Knowledge Base Engine** (`services/knowledge/` + `apps/web/.../KnowledgeBaseCenter.tsx`)
3. **Module 6.3 — RAG 2.0** (`services/rag/` — hybrid retrieval, reranking, grounded context assembly & citations)
4. **Module 6.4 — AI Evaluation Engine** (`services/evaluations/` + `apps/web/.../EvaluationCenter.tsx`)
5. **Module 6.5 — Human-in-the-loop Workspace** (`services/approvals/` — unified inbox & escalation layer over Phase 4/5 tables + `apps/web/.../ApprovalInbox.tsx`)
6. **Module 6.6 — Automation Marketplace** (`services/marketplace/` + `apps/web/.../MarketplaceCenter.tsx`)
7. **Module 6.7 — Enterprise Analytics** (`services/analytics/` + `apps/web/.../AnalyticsCenter.tsx`)

### Non-Negotiable Architecture Rules
- **Extend, Never Duplicate:** Phase 6 reuses Phase 1–5 primitives instead of building parallel auth, provider, attachment, vector, approval, MCP, or agent subsystems:
  - Reuse **`knowledge_documents`**, **`knowledge_chunks`** (`vector(1536)`), and **`attachments`** (GCS + ClamAV fail-closed pipeline).
  - Reuse **`automations`**, **`agent_runs`**, **`agent_task_steps`**, **`agent_checkpoints`**, and **`AgentCoreRuntime`**.
  - Reuse **`approval_requests`**, **`mcp_approvals`**, and **`AgentApprovalService.verifyAndConsumeLinkedApprovals`**.
  - Reuse **`skills`**, **`skill_versions`**, **`agent_definitions`**, and **`McpSecureExecutor`**.
  - Reuse **`ModelRouterService`**, **`UsageTrackerService`**, **`GeminiEmbeddingProvider` (1536 dims)**, **`audit_logs`**, **`usage_events`**, **`agent_usage_ledger`**, and **`routing_logs`**.
- **Strict Acyclic Layering:** Routes → Phase 6 Domain Engines → Phase 1–5 Services → Shared Core (`lib/`, `db/schema.ts`, `packages/contracts/`). **Zero circular imports** (currently 0 cycles across 75 files in `services/api/src/`).
- **Fail-Closed by Default:** In staging/production (`strictEnv === true`), missing PostgreSQL, Redis, GCS, ClamAV, or embedding provider immediately denies/aborts (`503 ServiceUnavailableError`). No silent in-memory fallback for persistent or distributed state.
- **Human-Only Approvals:** Neither autonomous agents, workflows, nor marketplace templates can self-approve or consume unapproved `'pending'` requests.
- **Feature-Flagged Safety Defaults:** External MCP execution (`MCP_EXTERNAL_EXECUTION_ENABLED=false`), stdio (`MCP_ALLOW_STDIO=false`), agent scheduler (`AGENT_SCHEDULER_ENABLED=false`), workflow auto-triggers (`WORKFLOW_TRIGGERS_ENABLED=false`), and marketplace external/unverified template execution (`MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false`) all default to **`false`**.
- **Canonical Determinism:** All graph hashes, workflow checksums, template digests, dataset hashes, and approval payload hashes MUST reuse `src/lib/canonicalJson.ts` (`computeCanonicalSha256`) so PostgreSQL `jsonb` round-trips never break integrity checks.
- **Forward-Only Migrations:** Schema extensions continue sequentially from **`0007+`** (`0000`–`0006` are strictly immutable). No migrations are created or applied in this planning stage.

---

## 2. High-Level System Architecture

```text
+----------------------------------------------------------------------------------+
|                       apps/web (React + Vite + TypeScript)                       |
|  Existing: Chat | Providers | Memory | MCP | Agents | Admin                      |
|  Phase 6:  WorkflowStudio | KnowledgeBaseCenter | EvaluationCenter |             |
|            ApprovalInbox | MarketplaceCenter | AnalyticsCenter                   |
+----------------------------------------+-----------------------------------------+
                                         | HTTPS + Firebase Bearer JWT + x-request-id
                                         v
+----------------------------------------------------------------------------------+
|                   services/api (Express + Zod + Security Headers)                |
|  Existing Middleware: helmet, cors, requestContext, ipRateLimiter, auth (RBAC),  |
|                       userRateLimiter, validateRequest                           |
|  New Phase 6 Routes:  /api/v1/workflows   /api/v1/knowledge   /api/v1/rag        |
|                       /api/v1/evaluations /api/v1/approvals   /api/v1/marketplace|
|                       /api/v1/analytics                                          |
+-------+----------------+----------------+-----------------+----------------------+
        |                |                |                 |
        v                v                v                 v
+---------------+ +--------------+ +--------------+ +---------------+
| 6.1 Workflows | | 6.2 Knowledge| | 6.4 Evals    | | 6.6 Market-   |
| DAG Engine,   | | Base Engine, | | Datasets,    | | place, Import/|
| Versioning,   | | Ingestion &  | | Judges,      | | Export, Admin |
| Dry-Run       | | Chunking     | | Regression   | | Publishing    |
+-------+-------+ +------+-------+ +------+-------+ +-------+-------+
        |                |                |                 |
        |                v                |                 |
        |         +--------------+        |                 |
        |         | 6.3 RAG 2.0  |<-------+                 |
        |         | Hybrid FTS + |                          |
        |         | Vector(1536),|                          |
        |         | Rerank,Cite  |                          |
        |         +------+-------+                          |
        |                |                                  |
        +----------------+----------------+-----------------+
                         |                |
                         v                v
          +------------------+     +-----------------------+
          | 6.5 HITL         |     | 6.7 Enterprise        |
          | Workspace        |     | Analytics             |
          | Unified Inbox,   |     | Read-only Aggregators,|
          | Escalation, SLA  |     | Cost/Latency/RAG KPIs |
          +--------+---------+     +-----------+-----------+
                   |                           |
                   v                           v
+----------------------------------------------------------------------------------+
|                Existing Phase 1–5 Engines (Unmodified Core Contracts)            |
|  Phase 1: auth, RBAC, audit_logs, rateLimit, db/redis, urlGuard                  |
|  Phase 2: ProviderRegistry, ModelRouter, SecretVault, UsageTracker               |
|  Phase 3: Conversations, Memories, ContextManager, AttachmentService (GCS+ClamAV)|
|           GeminiEmbeddingProvider (gemini-embedding-001, 1536 dims)              |
|  Phase 4: McpCoreRuntime, Server/ToolRegistry, McpPermissionEngine,              |
|           McpSecureExecutor, RedisMcpRateLimiter                                 |
|  Phase 5: AgentCoreRuntime, AgentPlanner, AgentCheckpointStore,                  |
|           AgentApprovalService (single-tx linked consumption), AgentCoordinator  |
+----------------------------------------------------------------------------------+
                                         |
                                         v
+----------------------------------------------------------------------------------+
|          Infrastructure (Staging Prepared — Live Provisioning BLOCKED)           |
|  PostgreSQL 16 + pgvector(1536) + FTS GIN | Memorystore Redis 7 (TLS)            |
|  Private GCS + ClamAV VM | Secret Manager | Cloud Run (Direct VPC Egress)        |
+----------------------------------------------------------------------------------+
```

---

## 3. Target Module Dependency Direction (Zero-Cycle Guarantee)

| Layer | Allowed Imports | Forbidden Imports |
|---|---|---|
| **L0 — Contracts & Primitives** (`packages/contracts/src/phase6.ts`, `lib/canonicalJson.ts`, `lib/errors.ts`, `lib/urlGuard.ts`) | Standard libs, Zod | Services, routes, DB managers |
| **L1 — Existing Phase 1–4 Services** (`auth`, `providers`, `router`, `usage`, `storage`, `memory`, `mcp`) | L0, `db/schema.ts` | L2, L3, L4 |
| **L2 — Knowledge & RAG** (`services/knowledge/`, `services/rag/`) | L0, L1 (`storage`, `memory/embeddingProvider`, `usage`, `audit`) | `agents/`, `workflows/`, `evaluations/`, `marketplace/`, `analytics/` |
| **L3 — Existing Phase 5 Agent Engine & Unified HITL** (`services/agents/`, `services/approvals/`) | L0, L1 (`mcp`, `providers`, `usage`), L2 (optional read-only RAG bridge) | `workflows/`, `evaluations/`, `marketplace/`, `analytics/` |
| **L4 — Workflows & Marketplace** (`services/workflows/`, `services/marketplace/`) | L0, L1, L2, L3 | `evaluations/`, `analytics/` |
| **L5 — Evaluations & Analytics** (`services/evaluations/`, `services/analytics/`) | L0, L1, L2, L3, L4 (read-only metrics/triggers) | Express routes |
| **L6 — HTTP Routes & `app.ts`** | L0–L5 | Direct SQL bypassing domain repos |

This strict DAG ordering (`L0 → L1 → L2 → L3 → L4 → L5 → L6`) prevents circular dependencies by construction. Cross-layer callbacks (e.g., `workflows` executing an `agent_run` or `rag` query) follow the exact same dependency-inversion pattern already proven in Phase 5 (`consumeLinkedApprovals` callback).

---

## 4. Runtime Execution & Isolation Architecture

### 4.1 Stateless Cloud Run Horizontal Scaling
- All mutable workflow state, ingestion jobs, evaluation runs, escalation timers, marketplace registry, and analytics aggregates reside in **PostgreSQL 16** and **Redis 7** (no process-local authoritative maps in strict mode).
- Long-running tasks (document ingestion, chunk embedding, evaluation suites, workflow orchestration ticks) execute via **DB-backed leased job claiming** (`SKIP LOCKED` + Redis lease TTL) so multiple Cloud Run replicas never double-process a job.

### 4.2 Embedding & Vector Standard (1536 Dimensions)
- Existing staging and Phase 3 contract (`services/api/src/services/memory/embeddingProvider.ts:4`, `services/api/src/config/env.ts:93-94`) mandates **`gemini-embedding-001`** with **`outputDimensionality = 1536`**, L2 normalization, and `vector(1536)` columns.
- Both `memories.embedding` and `knowledge_chunks.embedding` share this exact 1536-dim contract with HNSW cosine indexes (`vector_cosine_ops`).
- Every chunk embedding call MUST pass through `validateEmbeddingVector(vec, 1536)` (rejecting wrong dimensions, `NaN`, or `Infinity`) and emit a `usage_events` row with `modality: 'embedding'`.

### 4.3 Multi-Tenant & Role Isolation
- Every Phase 6 table carries `tenant_id TEXT NOT NULL` (fixing legacy nullable/missing gaps strictly via additive `0007+` migrations; never mutating `0000`–`0006`).
- Every repository query filters explicitly by `tenant_id` derived from the verified server-side request context (`req.authUser` + validated `x-tenant-id` header for `SUPER_ADMIN` only, matching existing `routes/mcp.ts` & `routes/agents.ts` behavior).
- **Important Repository Fact (Open Audit Item #13):** Current `AgentMemoryBridge` passes `actor.userId` as `ownerId` on memory recall; Phase 6 Knowledge Base & RAG MUST separate `tenantId` (workspace/tenant boundary) from `visibility` (`private | team | tenant | role_restricted`) and `allowedRoles` so cross-tenant leakage is impossible even during `SUPER_ADMIN` impersonation.

### 4.4 Observability & Audit Compatibility
- Every mutating action and every fail-closed denial writes to existing append-only `audit_logs` via `recordMandatoryAudit(...)` (aborting with `503` on failure).
- Workflow, ingestion, evaluation, and approval lifecycle events append to dedicated immutable event tables protected by `BEFORE UPDATE OR DELETE` triggers and `ON DELETE RESTRICT` foreign keys (matching the `0006` pattern).
- Secrets and sensitive payloads pass through existing `redactMcpSecrets` before persistence or logging.

---

## 5. Key Architectural Decisions (ADRs)

| ADR | Decision | Rationale & Repository Evidence |
|---|---|---|
| **ADR-6.1** | Execute Workflow DAG steps via `AgentCoreRuntime` / `McpSecureExecutor` / `RagService` instead of a custom sandbox interpreter | Reuses proven retry, timeout, budget, cancellation, SSRF pinning, and audit controls without introducing `eval` or host shell risk. |
| **ADR-6.2** | Extend `knowledge_documents` & `knowledge_chunks` in place (`0008`) instead of creating `kb_documents`/`kb_chunks` | Avoids duplicate vector storage; preserves existing `vector(1536)` schema parity. |
| **ADR-6.3** | Keep `approval_requests` + `mcp_approvals` as the single source of truth for approvals; Module 6.5 is a unified workspace & escalation facade | Preserves Phase 5 single-transaction `verifyAndConsumeLinkedApprovals` invariant and DB `CHECK` constraints (`approval_human_only_check`). |
| **ADR-6.4** | Build Hybrid RAG 2.0 on PostgreSQL `pgvector` (HNSW cosine) + PostgreSQL `tsvector` GIN (`simple` config for UZ/RU/EN) + Reciprocal Rank Fusion (RRF) | Zero new cloud services or cost; matches existing `memories` index pattern (`idx_memories_content_fts`, `idx_memories_embedding_hnsw`). |
| **ADR-6.5** | Use strict JSON Schema/Zod DAG workflow definitions (no arbitrary JS/Python code nodes) | Enforces `allowShell: false`, `allowFilesystem: false`, `allowUnrestrictedNetwork: false` invariants from Phase 5. |
| **ADR-6.6** | Keep `usage_events` + `agent_usage_ledger` readable through one unified Analytics query/view while unifying new Phase 6 modalities (`embedding`, `document`, `research`) into `usage_events` | Zero breaking changes to Phase 2/5 tests; resolves Analytics visibility of split ledgers (Audit Item #9). |
| **ADR-6.7** | Marketplace templates are declarative, signed/hashed (`canonicalJson` SHA-256), disabled by default on import, and validated against current MCP/agent/RBAC policies before enabling | Prevents supply-chain execution and unapproved external tool invocation. |

---

## 6. Known Architectural Constraints & Carried Backlog

1. **Live Cloud Infrastructure:** PostgreSQL 16 + pgvector runtime, `ON DELETE RESTRICT` (`23503`), Memorystore Redis 7 TLS Lua, GCS, ClamAV, and live Gemini embeddings remain **`BLOCKED`** until staging provisioning is explicitly approved.
2. **Phase 3 Meta Parity:** API readiness/overview endpoints continue reporting `phase: 3` until Phase 3 live acceptance is completed.
3. **Existing Backlog Items Relevant to Phase 6 (tracked in `PHASE0_5_INTEGRATION_AUDIT.md`):**
   - #9 Split usage ledgers & unmetered embeddings → addressed in Phase 6.3 / 6.7 design.
   - #10 `docker-compose.yml` legacy `init.sql` → must migrate to `0000`–`0006+` before local full-stack E2E tests.
   - #13 `AgentMemoryBridge` cross-tenant `ownerId` + swallowed recall errors → addressed when wiring RAG/Memory bridge in Phase 6.3.
   - #14 `scheduler.runDueTick` unwired + 24h Redis `idemKey` stuck on failure → prerequisite for Phase 6.1 scheduled workflow triggers.
   - #15 Heartbeat `renewLease` ignored return value → prerequisite for reliable long-running workflow/ingestion workers.
   - #18 `AgentControlCenter` missing `previewMode` / error surfacing → pattern MUST be fixed for all Phase 6 React control centers.
   - #20 `approval_requests.risk_level` lacks `'low'` → preserve DB check constraint (`'medium'|'high'|'critical'`) or widen forward-only in `0007` only if explicitly needed.
