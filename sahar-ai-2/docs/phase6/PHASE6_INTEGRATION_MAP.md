# SAHAR AI 2.0 — Phase 6 Integration Map

**Document Status:** Architecture & Planning Only (No implementation code written)  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Related Docs:** `PHASE6_ARCHITECTURE.md`, `PHASE6_MODULE_SPECIFICATIONS.md`, `PHASE0_5_INTEGRATION_AUDIT.md`, `PRE_PHASE6_FINAL_GATE.md`

This document maps **every** integration contract between the seven Phase 6 modules (6.1–6.7) and existing Phases 1–5 services, confirming data ownership, auth/authz propagation, error handling, idempotency, audit logging, failure isolation, and zero-cycle dependency direction.

---

## 1. Zero-Duplication Policy

Phase 6 introduces **zero** parallel subsystems for:
- Authentication / JWT / RBAC (reuses Phase 1 `middleware/auth.ts`, `auth.users`)
- AI Provider Routing & Secret Vault (reuses Phase 2 `ModelRouterService`, `SecretVaultService`, `UsageTrackerService`)
- File Storage & Malware Scanning (reuses Phase 3 `AttachmentService`, private GCS, ClamAV fail-closed gate)
- Vector Embeddings (reuses Phase 3 `GeminiEmbeddingProvider`, `gemini-embedding-001`, `1536` dims)
- Tool Registry, Permissions & Guarded Execution (reuses Phase 4 `McpToolRegistry`, `McpPermissionEngine`, `McpSecureExecutor`)
- Agent Execution, Checkpoints & Atomic Approvals (reuses Phase 5 `AgentCoreRuntime`, `AgentCheckpointStore`, `AgentApprovalService.verifyAndConsumeLinkedApprovals`, `AgentCoordinator`)
- Audit Logs & Request Tracing (reuses Phase 1 `recordMandatoryAudit`, `audit_logs`, `x-request-id`)

---

## 2. Module-by-Module Integration Contracts

### 2.1 Phase 1 — Core API, Auth, RBAC, DB, Redis, SSRF Guard & Audit

| Contract Aspect | Integration Detail |
|---|---|
| **Existing APIs / Services Reused** | `middleware/auth.ts` (`requireAuth`, `requireRole`, `requirePermission`, `getPermissionsForRole`), `middleware/requestContext.ts` (`requestId`), `middleware/rateLimit.ts` (`ipRateLimiter`, `userRateLimiter`), `lib/errors.ts` (`ApiErrorResponse`, `AppError`, `ServiceUnavailableError`), `lib/canonicalJson.ts` (`computeCanonicalSha256`), `lib/urlGuard.ts` (socket-pinned SSRF guard), `db/pool.ts`, `redis/client.ts`, `services/audit/*` (`recordMandatoryAudit`). |
| **Phase 6 Consumers** | All 7 modules (6.1–6.7). |
| **Data Ownership** | Phase 1 owns `users` and `audit_logs`. Phase 6 references `users.id` via FKs (or `TEXT` actor IDs where existing pattern matches) and appends only to `audit_logs`. |
| **Auth & Tenant Propagation** | Server extracts `req.authUser` (`userId`, `email`, `role`, `tenantId`). `SUPER_ADMIN` may pass `x-tenant-id` header strictly validated against non-empty safe identifier; all other roles are locked to `req.authUser.tenantId`. Internal services receive immutable `RequestContext = { tenantId, userId, role, requestId, isAgentActor: false }`. |
| **Error Handling** | All routes emit canonical `ApiErrorResponse` (`{ error: { code, message, details?, requestId } }`). Missing strict-mode dependencies fail closed with `503 SERVICE_UNAVAILABLE`. |
| **Idempotency** | Client mutations accept `Idempotency-Key` header (validated string ≤ 128 chars). Payload digests computed exclusively via `computeCanonicalSha256`. |
| **Audit Requirements** | Every mutating action, ACL change, export/import, approval decision, and fail-closed denial calls `recordMandatoryAudit(...)` (aborting with `503` if write fails). |
| **Failure Isolation** | DB or Redis failure returns `503` on stateful endpoints; never falls back to silent in-memory maps in strict staging/production. |

---

### 2.2 Phase 2 — AI Provider Engine, Model Router, Secret Vault & Usage Tracking

| Contract Aspect | Integration Detail |
|---|---|
| **Existing APIs / Services Reused** | `ProviderRegistryService`, `ModelRouterService` (`selectModel` / routed completion with circuit breaker & fallback), `SecretVaultService` (never exposes decrypted values to Phase 6), `UsageTrackerService` (`recordUsageEvent` writing `usage_events` and `routing_logs`). |
| **Phase 6 Consumers** | **6.1 Workflows** (`ai_prompt` node, dry-run cost estimation), **6.3 RAG 2.0** (optional disabled-by-default LLM reranker), **6.4 Evaluations** (candidate execution + optional LLM-as-Judge), **6.7 Analytics** (read-only aggregation over `usage_events`, `routing_logs`, `ai_providers`, `ai_models`). |
| **Data Ownership** | Phase 2 owns `ai_providers`, `ai_models`, `secret_vault_entries`, `usage_events`, `routing_logs`. Phase 6 **never** mutates provider configs or vault secrets. |
| **Auth & Tenant Propagation** | Routed model calls carry `{ tenantId, userId, requestId, taskType }`. Custom provider outbound calls continue exclusively through Phase 2's socket-pinned SSRF guard (`lib/urlGuard.ts`). |
| **Error Handling** | Provider `429`/timeout triggers Phase 2 circuit breaker & fallback metadata; exhausted routes surface structured `502`/`503`/`504` with `requestId`. |
| **Idempotency** | Workflow `ai_prompt` and Eval items pass deterministic `idempotencyKey` (`runId + nodeId/itemId + attempt`) to prevent duplicate billing on network retry. |
| **Audit & Usage Attribution** | Every Phase 6 LLM and embedding call emits a `usage_events` row tagged with `modality` (`'chat' | 'embedding' | 'research' | 'document'`), `cost_source` (`provider_reported | registry_estimate | unavailable`), and metadata (`workflowRunId` / `evalRunId` / `kbIngestionJobId`). |
| **Failure Isolation** | Circuit-breaker open in one provider does not stall unrelated workflows or RAG lexical retrieval; cost budget cap aborts BEFORE dispatching the next call. |

---

### 2.3 Phase 3 — Conversations, Memory, Context Manager, Attachments & Embeddings

| Contract Aspect | Integration Detail |
|---|---|
| **Existing APIs / Services Reused** | `AttachmentService` (private GCS signed upload/download + SHA-256 + ClamAV fail-closed `scan_status`), `GeminiEmbeddingProvider` (`services/memory/embeddingProvider.ts`, `gemini-embedding-001`, `outputDimensionality = 1536`, `validateEmbeddingVector`), `ContextManager` (token budgeting), `conversations` / `messages` / `memories`, `knowledge_documents` / `knowledge_chunks`. |
| **Phase 6 Consumers** | **6.2 Knowledge Base Engine** (extends `knowledge_documents` & `knowledge_chunks` in place; mandates `attachments.scan_status === 'clean'`), **6.3 RAG 2.0** (uses `GeminiEmbeddingProvider` 1536-dim + feeds citation-backed context into `ContextManager`), **6.7 Analytics** (reads `usage_events` for embedding/document modalities). |
| **Data Ownership** | Phase 3 owns `conversations`, `messages`, `memories`, `user_memory_settings`, `attachments`. Module 6.2/6.3 extend `knowledge_documents` and `knowledge_chunks` via additive forward-only migration `0008` without altering existing column types or dropping indexes. |
| **Auth & Tenant Propagation** | **Mitigating Open Audit Item #13:** Knowledge Base & RAG strictly separate `tenant_id` (isolation boundary) from `visibility` (`private | team | tenant | role_restricted`) and `allowed_roles`. Chat RAG integration resolves allowed `kb_ids` strictly from the authenticated user's tenant & role **before** querying `knowledge_chunks`. |
| **Error Handling** | Unscanned/quarantined attachment (`scan_status !== 'clean'`) fails closed with `422 ATTACHMENT_NOT_CLEAN`. Embedding dimension mismatch (`!== 1536`, `NaN`, `Infinity`) throws `502 INVALID_EMBEDDING_VECTOR`. |
| **Idempotency** | Document ingestion deduplicates by `(kb_id, sha256)`; chunk inserts run atomically inside a versioned transaction before swapping `active_version_id`. |
| **Audit Requirements** | Attachment access, KB upload, quarantine rejection, version swap, archive, and RAG retrieval denials emit `audit_logs` records. |
| **Failure Isolation** | Ingestion failures stay isolated in `knowledge_ingestion_jobs` (`status = 'failed'`) and never replace a document's previously active `ready` version. Chat continues gracefully if RAG returns `insufficientEvidence: true` or optional lexical fallback in non-strict dev mode. |

---

### 2.4 Phase 4 — Universal MCP Integration Engine

| Contract Aspect | Integration Detail |
|---|---|
| **Existing APIs / Services Reused** | `McpServerRegistry`, `McpToolRegistry`, `McpPermissionEngine` (`evaluatePermission`, `createApproval`, `decideApproval`, `sharesDatabase`, `tryConsumeApprovalMemorySync`, `restoreApprovalMemorySync`), `McpSecureExecutor` (guarded execution + `consumeLinkedApprovals` callback + `RedisMcpRateLimiter`), `redactMcpSecrets`, `mcp_approvals`, `mcp_executions`, `mcp_execution_events`. |
| **Phase 6 Consumers** | **6.1 Workflows** (`mcp_tool` node delegates strictly to `McpSecureExecutor`), **6.5 HITL Workspace** (unified inbox over `mcp_approvals` + linked `approval_requests`), **6.6 Marketplace** (validates template `requiredMcpTools` against tenant registry — never auto-registers or connects external servers), **6.7 Analytics** (read-only aggregation over `mcp_executions`). |
| **Data Ownership** | Phase 4 owns all `mcp_*` tables. Phase 6 **never** mutates `mcp_servers`, `mcp_tools`, `mcp_tool_permissions`, or `mcp_credentials_references` behind Phase 4's API, and **never** bypasses `MCP_EXTERNAL_EXECUTION_ENABLED=false` or `MCP_ALLOW_STDIO=false`. |
| **Auth & Tenant Propagation** | Every `mcp_tool` node carries `tenantId`, `userId`, `role`, `requestId`, and `toolSchemaHash` computed from the pinned tool snapshot. |
| **Error Handling** | Disabled external execution (`MCP_EXTERNAL_EXECUTION_ENABLED=false`), missing permission, expired/tampered approval, or schema hash drift returns structured `403`/`409`/`503` without executing the tool. |
| **Idempotency** | `McpSecureExecutor` enforces canonical `args_sha256` and idempotency keys; workflow retries MUST NOT re-execute non-idempotent write MCP tools without fresh approval. |
| **Audit Requirements** | Reuses `mcp_executions` and append-only `mcp_execution_events` (`ON DELETE RESTRICT` + immutability trigger). |
| **Failure Isolation** | Circuit-breaker/rate-limit/timeout inside MCP marks only the workflow node `failed`/`paused` (respecting `onError`) without tearing down the workflow worker or bypassing approval state. |

---

### 2.5 Phase 5 — Autonomous AI Agent Engine

| Contract Aspect | Integration Detail |
|---|---|
| **Existing APIs / Services Reused** | `AgentCoreRuntime` (launch, resume, cancel, recover), `AgentDefinitionRegistry`, `AgentCheckpointStore` (canonical JSON SHA-256 checkpoints), `AgentApprovalService` (`verifyAndConsumeLinkedApprovals` — **single PostgreSQL transaction** consuming `approval_requests` + `mcp_approvals` atomically), `AgentCoordinator` (DB/Redis leases, heartbeats, cancellation tokens), `AgentScheduler` (after resolving Backlog #14 & #15), `agent_usage_ledger`. |
| **Phase 6 Consumers** | **6.1 Workflows** (`agent_run` node + reuses `AgentCoordinator` lease pattern + `human_approval` creates Phase 5 `approval_requests`), **6.3 RAG 2.0** (read-only RAG bridge injected into agents via optional callback, preserving L2 → L3 direction), **6.4 Evaluations** (optional agent-run benchmark target), **6.5 HITL Workspace** (unified inbox facade directly over `approval_requests` + `mcp_approvals`), **6.6 Marketplace** (references tenant `agent_definitions` and `skills`), **6.7 Analytics** (read-only aggregation over `agent_runs`, `agent_task_steps`, `agent_usage_ledger`). |
| **Data Ownership** | Phase 5 owns `agent_*`, `skills`, `skill_versions`, and `approval_requests`. Phase 6 links to them via foreign keys (`agent_run_id`, `approval_request_id`) and **never** replaces `AgentApprovalService`. |
| **Auth & Tenant Propagation** | Workflow invoking `agent_run` propagates the initiating human actor's `tenantId` and bounded permission ceiling; sets `isAgentActor: true` during agent step execution so the agent **can never self-approve** a `human_approval` checkpoint (`approval_human_only_check`). |
| **Error Handling** | Pre-consumption validation rejection preserves `awaiting_approval` (does NOT mark `failed` or consume approvals), matching the P1 gate contract in `PRE_PHASE6_FINAL_GATE.md`. |
| **Idempotency** | Linked `workflow_run_id + node_id + attempt` passed as agent run idempotency key; single-tx `verifyAndConsumeLinkedApprovals` prevents concurrent double-consumption across replicas. |
| **Audit Requirements** | Uses `agent_run_events` (append-only) + `audit_logs`. |
| **Failure Isolation** | Agent budget overrun, max-step cap, or timeout cleanly returns terminal status (`failed`/`timeout`/`cancelled`) to the calling workflow node without leaking leases or corrupting checkpoints. |

---

## 3. Cross-Phase Dependency Matrix (Acyclic L0–L6 Check)

| Phase 6 Module (Layer) | Uses Phase 1 | Uses Phase 2 | Uses Phase 3 | Uses Phase 4 | Uses Phase 5 | Uses Other Phase 6 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **6.2 Knowledge Base** (L2) | Auth, DB, Audit, Error | Usage (embed) | `attachments`, GCS, ClamAV, `GeminiEmbeddingProvider`, extends `knowledge_*` | — | — | — |
| **6.3 RAG 2.0** (L2) | Auth, DB, Audit | ModelRouter (optional rerank), Usage | `GeminiEmbeddingProvider`, `ContextManager`, `knowledge_chunks` | — | — | 6.2 (read-only) |
| **6.5 HITL Workspace** (L3) | Auth, RBAC, DB, Audit | — | — | `mcp_approvals`, `McpPermissionEngine` | `approval_requests`, `AgentApprovalService` | 6.1 metadata (read callback) |
| **6.1 Workflows** (L4) | Auth, DB, Redis, Audit, `canonicalJson` | ModelRouter, Usage | — | `McpSecureExecutor` | `AgentCoreRuntime`, `AgentCoordinator`, `AgentApprovalService` | 6.3 (read), 6.5 (approval facade) |
| **6.6 Marketplace** (L4) | Auth, RBAC, DB, Audit, `canonicalJson` | — | — | Registry check (read-only) | Agent/Skill check (read-only) | 6.1 (validator & draft creator), 6.2 (embedding check) |
| **6.4 Evaluations** (L5) | Auth, DB, Audit, `canonicalJson` | ModelRouter, Usage | — | — | AgentCoreRuntime (optional target) | 6.1 (optional target), 6.3 (RAG target & logs) |
| **6.7 Analytics** (L5) | `audit_logs`, Auth, RBAC | `usage_events`, `routing_logs` | `usage_events` (embeddings) | `mcp_executions` | `agent_runs`, `agent_usage_ledger` | 6.1–6.6 (read-only) |

**Cycle Verification:** Strict topological order `L0 → L1 → L2 → L3 → L4 → L5 → L6`. Zero reverse imports. Note the single subtle boundary: **6.5 HITL Workspace (L3)** displays workflow metadata from **6.1 Workflows (L4)** strictly via either (a) a denormalized nullable `source_type` + `source_ref_id` + `source_summary` stored on `approval_requests` / `approval_review_comments` or (b) an injected read-only resolver callback wired in `app.ts` (L6) — **never** by importing `services/workflows/` inside `services/approvals/`.

---

## 4. Callback Inversion & Shared Transaction Boundaries

1. **Workflow → Approval Resume (Dependency Inversion):**
   - `services/approvals/workspaceService.ts` (L3) does NOT import `services/workflows/executor.ts` (L4).
   - When a human approves/rejects a workflow-originated `approval_requests` row, `workspaceService` notifies an optional registered hook (`onApprovalDecided`) wired during composition in `app.ts` (L6), **or** the workflow scheduler/worker polls `approval_requests.status` on claim. This guarantees durable recovery even if the API process restarts between approval commit and workflow resume.
2. **Workflow → Linked Approval Consumption:**
   - A workflow `mcp_tool` node behind a `human_approval` checkpoint MUST consume both `approval_requests` and `mcp_approvals` through the **exact same** `AgentApprovalService.verifyAndConsumeLinkedApprovals` single PostgreSQL transaction introduced in Pre-Phase-6 P1.
3. **Agent → RAG 2.0 (Optional Bridge):**
   - `services/agents/runtime.ts` (L3) may consume an optional injected `ragRetriever` callback implementing a narrow L0 interface (`RagSearchPort` in `packages/contracts/src/phase6.ts`). Phase 5 works cleanly without RAG when omitted.
4. **Usage Ledger Unification (Resolving Backlog #9):**
   - New Phase 6 embeddings (`6.2`/`6.3`) and evaluations (`6.4`) write exclusively to `usage_events`.
   - Module 6.7 Analytics queries `usage_events` UNION `agent_usage_ledger` with explicit `source` tagging and excludes `usage_events` rows already mirrored by `agent_run_id` + `step_id` so total token/cost figures are **never double-counted**.

---

## 5. Compatibility Constraints with Existing API & Tests

- Do **not** alter existing routes under `/api/v1/auth`, `/api/v1/admin`, `/api/v1/providers`, `/api/v1/conversations`, `/api/v1/memories`, `/api/v1/attachments`, `/api/v1/chat`, `/api/v1/mcp`, or `/api/v1/agents`.
- Existing `GET /api/v1/meta/architecture` continues reporting `phase: 3` until Phase 3 live acceptance exits `BLOCKED`.
- Existing 86/86 `@sahar-ai/api` tests remain unchanged and must continue passing across every Phase 6 sub-phase PR.
- Existing `automations` table remains supported by `/api/v1/agents/schedules`; Module 6.1 links scheduled workflows to `automations` via nullable FK or dedicated `workflow_schedules` pointer without breaking existing `AgentScheduler` tests.
