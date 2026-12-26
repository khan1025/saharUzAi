# SAHAR AI 2.0 — Phase 5 Architecture: Autonomous AI Agent Engine

> **Status**: Isolated Architecture & Implementation (Strict `/sahar-ai-2/` scope)
> **Phase 3 Live Acceptance**: Remains **`BLOCKED`** (`/healthz` and `/readyz` continue reporting `phase: 3`)
> **MCP External Execution**: Disabled by default (`MCP_EXTERNAL_EXECUTION_ENABLED=false`, `MCP_ALLOW_STDIO=false`)

## 1. Objective & Reuse Strategy

Phase 5 builds an Autonomous AI Agent Engine that plans, executes, checkpoints, monitors, and completes user-authorized tasks **exclusively by composing existing Phase 1–4 engines** without duplicating functionality:

| Existing Module | Phase | How Phase 5 Reuses It |
| --- | --- | --- |
| `ModelRouterService` & `ProviderRegistryService` | Phase 2 | Routed LLM calls via `AgentModelCaller` adapter (zero paid calls in tests) |
| `UsageTrackerService` & `computeEstimatedCost` | Phase 2 | Verified token/cost accounting (never fabricates zero cost for unpriced models) |
| `IMemoryRepository`, `assembleContext`, `fenceMemoriesAsUntrustedContext` | Phase 3 | Token-budgeted context assembly and untrusted memory fencing |
| `McpContextBridge` & `McpSecureExecutor` | Phase 4 | Every MCP tool discovery and execution passes MCP RBAC, kill switch, AJV, rate limits, redaction, prompt-injection fencing, and fail-closed audit |
| `RedisManager` | Phase 1/3 | Strict TLS CA-verified Redis client for distributed locks, idempotency, budgets, cancellation, and scheduler coordination |
| `agent_runs`, `approval_requests`, `automations`, `audit_logs` | Phase 1 | Extended additively in migration `0005` — migrations `0000`–`0004` are untouched |

## 2. Independent Modules (`services/api/src/services/agents/`)

1. **`coordination.ts`** — Redis-backed distributed lease locks (`SET NX PX` + Lua compare-renew/release), atomic idempotency ledger, distributed rate/concurrency counters, and cross-instance cancellation signals. `InMemoryAgentCoordinator` is strictly for local dev/test and explicitly flagged `productionReady: false`; strict staging/production fails closed (`503`) if Redis is unavailable.
2. **`audit.ts`** — Reuses `redactMcpSecrets` and `detectPromptInjection`. Writes mandatory `audit_logs` and append-only `agent_run_events` (DB immutability trigger). Fails closed (`503`) on audit failure.
3. **`budgets.ts`** — Hard caps before and after every step: `maxSteps`, `maxDurationMs`, `maxInputTokens`, `maxOutputTokens`, `maxTotalTokens`, `maxCostUsd`, `maxSubAgents`. Backed by `agent_usage_ledger` + optional Redis reservations.
4. **`registry.ts`** — Tenant-scoped Agent Builder & Configuration Registry (`agent_definitions` + immutable `agent_definition_versions` with SHA-256 hash). Custom agents default to disabled, `allowMcpTools: false`, `requiresApprovalForWrites: true`, and forbid unrestricted shell, filesystem, or network access.
5. **`checkpoints.ts`** — Durable task/step state and SHA-256-verified immutable checkpoints (`agent_task_steps`, `agent_checkpoints`). Fails closed on persistence failure.
6. **`approvals.ts`** — Reuses and extends `approval_requests` with tenant scope, `step_id`, `args_sha256`, `idempotency_key`, and single-use `consumed_at`. PostgreSQL CHECK + service layer block any non-human/agent actor from approving or rejecting.
7. **`memoryBridge.ts`** — Reuses Phase 3 context assembly and memory fencing with strict owner/tenant scoping and token compression.
8. **`toolBridge.ts`** — Bridges authorized tool selection and execution through Phase 4 `McpContextBridge` and `McpSecureExecutor`, enforcing agent tool allowlists and distributed idempotency keys for non-idempotent actions.
9. **`planner.ts`** — Bounded DAG task planning & decomposition engine with cycle detection, max-step checks, risk classification, and mandatory human approval gates for write/destructive/unknown actions.
10. **`resilience.ts`** — Bounded exponential backoff retry (strictly for idempotent operations), step/run `AbortController` timeouts, cooperative distributed cancellation, and checkpoint-verified crash recovery.
11. **`orchestrator.ts`** — Multi-agent delegation manager with depth limit, child-agent cap, strict subset budget slicing, cycle detection, tenant isolation, and untrusted output fencing between agents.
12. **`scheduler.ts`** — Extends `automations` with safe cron/interval parsing, Redis-locked tick execution, and idempotency windows to prevent duplicate multi-instance triggers. Schedules default to disabled and require human approval.
13. **`runtime.ts`** — Core lifecycle manager coordinating the full state machine and graceful shutdown.

## 3. Execution Data Flow

```text
User Request (Auth + RBAC + Tenant)
  -> AgentCoreRuntime.startRun()
  -> Acquire Redis Lease + Distributed Concurrency Slot
  -> Fail-closed Pre-Audit & Initial Checkpoint (PostgreSQL)
  -> AgentPlanner.plan() (validated DAG, cycles rejected, approval gates inserted)
  -> For each ready step in topological order:
       1. Poll Redis/local cancellation flag & verify lease ownership
       2. Check hard budgets (steps, duration, tokens, cost)
       3. Persist step state ('running') + pre-step audit
       4. If approval_gate or sensitive action without valid human approval:
            -> Persist checkpoint, transition run to 'awaiting_approval', release lease
       5. If mcp_tool:
            -> Check distributed idempotency ledger (skip/prevent duplicate non-idempotent call)
            -> Delegate to Phase 4 McpSecureExecutor (full permissions, kill switch, AJV, redaction, fencing)
       6. If sub_agent:
            -> Delegate via MultiAgentOrchestrator (bounded depth, sliced budget, fenced output)
       7. If llm_reasoning / synthesis:
            -> Recall fenced memory via AgentMemoryBridge
            -> Call AgentModelCaller (ModelRouter / mocked test caller)
            -> Record usage/cost via AgentBudgetManager + UsageTrackerService
       8. Redact & fence untrusted output, persist step result + SHA-256 checkpoint
  -> Finalize run + mandatory post-audit + release Redis lease
```

## 4. Database Migration (`0005_phase5_agent_engine.sql`)

Forward-only and idempotent; migrations `0000`–`0004` are **never modified**:
- Extends `agent_runs` additively (tenant, definition/version refs, budgets, usage totals, idempotency key, lease metadata, parent/root lineage, depth, deadline, expanded status CHECK).
- Extends `approval_requests` additively (`tenant_id`, `step_id`, `args_sha256`, `idempotency_key`, `consumed_at`, `mcp_approval_id`).
- Extends `automations` additively (`tenant_id`, `agent_definition_id`, `cron_expression`, `timezone`, `next_run_at`, `last_run_at`, `last_run_id`, `last_error_redacted`, `max_concurrent_runs`, `overlap_policy`).
- Adds `agent_definitions`, `agent_definition_versions`, `agent_task_steps`, `agent_checkpoints`, `agent_run_events` (append-only trigger `trg_agent_run_events_no_mutation`), and `agent_usage_ledger`.

## 5. Non-Negotiable Security Invariants

1. `MCP_EXTERNAL_EXECUTION_ENABLED=false` and `MCP_ALLOW_STDIO=false` remain default.
2. Zero autonomous approval of sensitive, write, destructive, or unknown actions; DB CHECK + `requireHumanOperator` enforce human-only decisions.
3. No unrestricted shell, filesystem, or network flags allowed in any agent definition.
4. Tenant isolation and RBAC enforced on every endpoint, definition, run, checkpoint, approval, schedule, and tool call.
5. Distributed Redis coordination is mandatory in strict staging/production; in-memory mode is strictly dev/test only and explicitly marked `productionReady: false`.
6. Non-idempotent actions are guarded by distributed idempotency keys and never auto-retried blindly.
7. Approval, persistence, or audit failure fails closed (`503`) and halts execution safely.
8. Tool outputs, external content, recalled memories, and sub-agent responses are treated as untrusted input and fenced against prompt injection.
