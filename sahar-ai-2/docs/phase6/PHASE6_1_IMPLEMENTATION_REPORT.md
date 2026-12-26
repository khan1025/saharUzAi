# SAHAR AI 2.0 — Sub-Phase 6.1 Implementation Report
**Module:** Visual Workflow Builder & Execution Engine (`6.1a` + `6.1b`)  
**Verdict:** **`CONDITIONAL PASS`** (isolated code, offline/unit verification complete; live PostgreSQL/Redis/external provider verification pending staging infrastructure)  
**Phase 3 Live Acceptance:** **`BLOCKED`** (unchanged)

---

## 1. Strict Boundaries Preserved
- All changes confined strictly inside `/sahar-ai-2/`.
- Historical migrations `0000`–`0010` untouched (exact byte sizes verified below).
- Migration `0011_phase6_workflows.sql` is forward-only and **unapplied**.
- Zero cloud provisioning, zero secrets generated/read, zero paid API calls, zero external MCP connections.
- `WORKFLOW_TRIGGERS_ENABLED` defaults to `false` (`env.phase6.workflowTriggersEnabled`).
- Phases `6.6` (Marketplace) and `6.7` (Analytics) NOT started.

---

## 2. Implemented Architecture

### Shared Contracts (`/sahar-ai-2/packages/contracts/src/phase6.ts` & `index.ts`)
- Limits: `WORKFLOW_MAX_NODES=40`, `WORKFLOW_MAX_EDGES=80`, `WORKFLOW_MAX_DEPTH=8`, `WORKFLOW_MAX_DURATION_MS=300_000`, `WORKFLOW_MAX_RETRIES_PER_IDEMPOTENT_NODE=3`.
- Explicit forbidden node list (`WORKFLOW_FORBIDDEN_NODE_TYPES`: `shell`, `bash`, `exec`, `eval`, `script`, `code`, `function`, `raw_http`, `http`, `fetch`, `network`, `filesystem`, `fs`, `dynamic_import`, `module_load`, `sql_raw`).
- Strongly typed workflow definitions, condition expressions, validation results, dry-run traces, version records, run/node-run records, checkpoints, events, node catalog entries, and cursor pagination.

### Forward-Only Database Migration `0011_phase6_workflows.sql` (13,461 bytes, unapplied) & Drizzle Parity
- 6 new tables with `ON DELETE RESTRICT` foreign keys (zero `ON DELETE CASCADE`):
  1. `workflows` (`is_enabled=FALSE`, `triggers_enabled=FALSE`, `requires_approval_for_writes=TRUE`, unique `(tenant_id, slug)`)
  2. `workflow_versions` (immutable once `status='published'` via trigger `prevent_published_workflow_version_mutation()`)
  3. `workflow_runs` (unique `(tenant_id, idempotency_key)`, lease columns, budget cap/total, `pending_approval_request_id` FK -> `approval_requests`, `cancel_requested`)
  4. `workflow_node_runs` (unique `(workflow_run_id, node_id, attempt)`, FKs -> `agent_runs`, `mcp_executions`, `approval_requests`)
  5. `workflow_checkpoints` (append-only trigger `prevent_workflow_immutable_mutation()`, canonical `checkpoint_sha256` CHAR(64))
  6. `workflow_run_events` (append-only trigger, `actor_type IN ('system','human','workflow')`)
- **SQL vs Drizzle Parity:** **57 SQL / 56 Drizzle** (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`).

### Layer L4 Services (`/sahar-ai-2/services/api/src/services/workflows/`)
- `nodeCatalog.ts` — Allowlisted catalog covering 12 node types (`trigger`, `condition`, `switch`, `parallel_join`, `ai_prompt`, `rag_retrieve`, `agent_run`, `mcp_tool`, `human_approval`, `transform_template`, `notify_internal`, `end`).
- `conditionEval.ts` — Zero-`eval` safe path reader (throws `ForbiddenError` on `__proto__`/`constructor`/`prototype`), 12-operator boolean evaluator, and safe template/mapping resolver.
- `validator.ts` — Enforces allowlist/forbidden types, forbidden config regex scan, 40/80/depth-8 bounds, valid timeout range (`500..120000ms`), retry prohibition on non-idempotent/write/non-retryable nodes, Kahn topological cycle detection, reachability, and reverse-DFS upstream `human_approval` gate enforcement on ALL paths to write/destructive `mcp_tool` nodes; plus optional async reference checks.
- `dryRun.ts` — Pure zero-side-effect simulator returning `simulated: true`, `sideEffectsExecuted: 0`, simulated approval branching (`approved`/`rejected`), redacted previews, and cost estimate.
- `store.ts` — Dual-mode `WorkflowStore` (PostgreSQL Drizzle + non-strict dev memory; fails closed `503` in strict environments), immutable published versions (`409`), idempotent run storage, append-only SHA-256 checkpoints & events.
- `registry.ts` — CRUD (disabled by default), draft creation/updates, validation, immutable publishing (re-validates and rejects invalid DAGs with `422`), trigger flag gating (`503` when `WORKFLOW_TRIGGERS_ENABLED=false`), soft-archive, dry-run delegation, and mandatory audit logging.
- `executor.ts` — Durable DAG executor reusing `AgentCoordinator` (distributed lease acquire/renew with immediate abort on lease loss, cooperative cancel, concurrency slots), `AgentApprovalService` (`requestApproval` + `verifyAndConsumeApproval`), `McpSecureExecutor`, `AgentCoreRuntime`, `RagService`, and `ModelRouterService` (plus injectable callers for offline testing). Enforces:
  - Immutable published version execution only (`409` on draft/deprecated)
  - `Idempotency-Key` replay (`200`) and payload-mismatch conflict (`409`)
  - Canonical SHA-256 checkpoint verification before resume/recovery (`CHECKPOINT_TAMPERED` fail-closed)
  - Duplicate step prevention (skips completed/skipped nodes from verified checkpoint)
  - Hard budget cap & duration deadline checked before each node
  - Per-node `AbortController` timeouts
  - Retries strictly limited to idempotent retry-capable non-write nodes (`maxRetries = 0` otherwise)
  - `human_approval` pause (`awaiting_approval`), resume only after verified human approval (`APPROVAL_REQUIRED` `409` if pending), and fail-closed on rejection/expiry (`APPROVAL_REJECTED` / `APPROVAL_EXPIRED`).
- `index.ts` — `createWorkflowEngine()` factory and exports.

### Minimal Additive Compatibility Fixes (Phase 5 & 6.5)
- `services/agents/approvals.ts`: Added optional `sourceType`/`sourceRefId` support on `requestApproval`, `validateApprovalForStep`, and `verifyAndConsumeApproval` (plus `getSourceMeta`) so workflow approvals use `agent_run_id = NULL`, `source_type = 'workflow'`, and `source_ref_id = workflowRunId` without altering any Phase 5 behavior.
- `services/approvals/workspaceService.ts`: 1-line fallback to `agentApprovals.getSourceMeta(rec.id)` so `sourceType: 'workflow'` renders accurately in HITL Workspace dev mode too.
- `services/api/src/app.ts`: Inverted `onApprovalDecided` callback from `hitlEngine` (L3) to `workflowEngine.executor.handleApprovalDecided` (L4) to preserve **0 circular dependencies**.

### HTTP API (`/sahar-ai-2/services/api/src/routes/workflows.ts`, mounted at `/api/v1/workflows`)
- `GET /node-catalog`, `GET /`, `POST /`, `GET /:workflowId`, `PATCH /:workflowId`, `GET /:workflowId/versions`, `POST /:workflowId/versions`, `PATCH /:workflowId/versions/:versionId`, `POST /:workflowId/validate`, `POST /:workflowId/dry-run`, `POST /:workflowId/publish`, `POST /:workflowId/archive`, `GET /:workflowId/runs`, `POST /:workflowId/runs` (`Idempotency-Key` required), `GET /runs/:runId`, `POST /runs/:runId/cancel`, `POST /runs/:runId/resume`, `POST /runs/:runId/recover`.
- Enforces `resolveTenantScope`, `authz.super_admin_tenant_override` audit, RBAC roles, and `requireHumanOperator` (blocks agent actors from mutating/publishing/running/cancelling/resuming).

### Frontend (`/sahar-ai-2/apps/web/src/components/WorkflowStudio.tsx`)
- Lazy-loaded via `React.lazy` + `Suspense` in `App.tsx` with localized `workflowsNav` (`uz`, `ru`, `en`).
- Dependency-free SVG/HTML drag-and-drop DAG canvas (node palette, drag-to-reposition with 16px snap grid, Bezier edges, connect handles with optional branch labels, zoom controls, undo/redo history).
- Inspector tabs: Config, Validate, Dry-Run (explicitly labeled `SIMULATED` with `sideEffectsExecuted: 0`), Versions (immutable SHA-256 display, Publish, Enable/Disable, Archive), Runs (history, detail, Resume/Cancel/Recover).
- Separate lazy chunk: **`WorkflowStudio-DnboQQC_.js` (`57.74 kB` / `10.30 kB` gzip)**.

---

## 3. Verification Results (Actual Run Output)
- `@sahar-ai/contracts` build: **PASS**
- Monorepo `typecheck` (contracts, api, web): **PASS (0 errors)**
- `@sahar-ai/api` full test suite: **139 / 139 PASS** (`0` fail, `0` skipped, `52,824 ms`) — includes all **9** tests in `phase6_1_workflows.test.ts`
- Monorepo `build`: **PASS** (`WorkflowStudio-DnboQQC_.js` **57.74 kB** / **10.30 kB** gzip)
- Security isolation scan (`check-security-isolation.mjs`): **5 / 5 PASS (clean)**
- Circular dependency scan (`services/api/src/`): **117 files / 0 cycles**
- Historical migration immutability (`0000`–`0010`):
  - `0000_phase1_init.sql`: `12926` bytes
  - `0001_phase2_providers.sql`: `2600` bytes
  - `0002_phase3_conversations_memory.sql`: `6687` bytes
  - `0003_phase3_security_remediation.sql`: `2465` bytes
  - `0004_phase4_mcp_engine.sql`: `13830` bytes
  - `0005_phase5_agent_engine.sql`: `13284` bytes
  - `0006_phase5_integration_remediation.sql`: `6446` bytes
  - `0007_phase6_hitl_workspace.sql`: `8970` bytes
  - `0008_phase6_knowledge_engine.sql`: `13240` bytes
  - `0009_phase6_rag_v2.sql`: `7517` bytes
  - `0010_phase6_evaluations.sql`: `14325` bytes
  - `0011_phase6_workflows.sql` (new, unapplied): `13461` bytes
- SQL vs Drizzle table parity: **57 SQL / 56 Drizzle** (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`)

---

## 4. Known Limitations & Rollback
- All workflow persistence, Redis lease coordination, HITL integration, and external node callers were exercised via offline/in-memory simulation and deterministic stubs; live PostgreSQL (`0011`), Redis, and staging provider acceptance remain pending.
- **Rollback:** Disable via `WORKFLOW_TRIGGERS_ENABLED=false` (already default), revert `/api/v1/workflows` router mount in `app.ts`, and do not apply `0011_phase6_workflows.sql`. No historical migrations (`0000`–`0010`) require reversal.
- **Phase 3 Live Acceptance:** Remains **`BLOCKED`**.
