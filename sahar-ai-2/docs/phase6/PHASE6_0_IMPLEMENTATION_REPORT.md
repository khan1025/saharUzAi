# SAHAR AI 2.0 — Phase 6.0 Implementation Report

**Sub-Phase:** `6.0` — Prerequisites & Backlog Remediation ONLY  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Phase 6.0 Acceptance Verdict:** **`CONDITIONAL PASS`** (isolated code & unit/integration verification passed; live PostgreSQL, Redis, Docker runtime, and Cloud Run staging verification remain untested)  
**Phase 3 Live Acceptance:** **`BLOCKED`** (unchanged; mock tests do not constitute live infrastructure acceptance)  
**Phases 6.1–6.7 Status:** Not started (strictly out of scope for this task)

---

## 1. Backlog Items & Foundation Resolutions

### Phase 6.0 Shared Foundation
- **Contracts (`packages/contracts/src/phase6.ts`)**: Added shared Phase 6 permission keys (`PHASE6_PERMISSION_KEYS`, 12 keys), `WORKFLOW_NODE_ALLOWLIST`, `KNOWLEDGE_VISIBILITIES`, `RAG_MODES`, `EVAL_TARGET_TYPES`, `MARKETPLACE_SOURCES`, `IdempotencyKeyState`, `RagCitationHandle`, `RagSearchPortResult`, and `RagSearchPort`. Re-exported from `packages/contracts/src/index.ts`.
- **Feature Flags (`services/api/src/config/env.ts`)**: Added `WORKFLOW_TRIGGERS_ENABLED` and `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED` under `env.phase6`, both defaulting strictly to `false`.
- **RBAC (`services/api/src/middleware/auth.ts`)**: Added the 12 Phase 6 permission keys additively in `getPermissionsForRole(...)` without removing or loosening any Phase 0–5 permissions.

### P0 — Backlog #10 (`docker-compose.yml` Migration Bootstrap)
- **Previous Defect**: `docker-compose.yml` mounted legacy `./infra/db/init.sql` into `/docker-entrypoint-initdb.d/001_init.sql`, drifting from official migrations `0000`–`0006`.
- **Resolution**:
  - Removed the legacy `init.sql` volume mount from the `postgres` service.
  - Added a one-shot `migrate` service executing `node services/api/dist/src/db/migrate.js` with `./services/api/src/db/migrations:/app/services/api/dist/src/db/migrations:ro`, gated on `postgres: service_healthy`.
  - Gated `api` startup on `migrate: service_completed_successfully`.
- **Boundary**: Migrations `0000`–`0006` were **not** modified; no `0007` migration was created or applied.

### P1 — Backlog #13 (Tenant Isolation & `AgentMemoryBridge`)
- **Previous Defect**: `AgentMemoryBridge` used `actor.userId` as `ownerId` across tenants, lacked explicit cross-tenant admin guardrails, and swallowed recall errors; route-level `x-tenant-id` header handling needed uniform fail-closed validation and override auditing.
- **Resolution**:
  - Added `ResolvedTenantScope` and `resolveTenantScope(req)` in `services/api/src/middleware/auth.ts` enforcing fail-closed `401` (missing/inactive user), `400` (malformed `x-tenant-id`), `403` (non-`SUPER_ADMIN` or `isAgentActor` cross-tenant `x-tenant-id` spoof), and flagging explicit `SUPER_ADMIN` `isCrossTenantOverride`.
  - Hardened `AgentMemoryBridge` (`services/api/src/services/agents/memoryBridge.ts`) with `strictMode` support (wired via `services/api/src/services/agents/index.ts`):
    - Requires valid `tenantId` and `ownerId`.
    - Blocks non-`SUPER_ADMIN` cross-tenant `user:<other>` recall with `ForbiddenError`.
    - Blocks `SUPER_ADMIN` cross-tenant `user:<other>` recall unless `allowCrossTenantAdminRecall: true` is explicitly set (querying `targetOwnerId` rather than the admin's own `ownerId`).
    - Returns `crossTenantSkipped: true` for non-`user:` workspace tenants.
    - Applies defense-in-depth owner filtering on returned rows.
    - Stops swallowing `ForbiddenError`, `ValidationError`, `ServiceUnavailableError`, and `AppError`; fails closed with `503` in `strictMode`.
  - Updated `services/api/src/services/agents/runtime.ts` (`memory_recall` step) to pass `tenantId`, `ownerId`, `actorRole`, and `isAgentActor`.
  - Updated `services/api/src/routes/agents.ts` and `services/api/src/routes/mcp.ts` to use `resolveTenantScope(req)`; `routes/agents.ts` additionally awaits fail-closed `recordMandatoryAudit` for `authz.super_admin_tenant_override` immediately after `requireAuth`.

### P2 — Backlog #14 (Idempotency Key Lifecycle & Scheduler Concurrency)
- **Previous Defect**: `scheduler.runDueTick` left Redis idempotency keys stuck for 24h when `triggerRun` failed, lacked owner-scoped key release/completion, did not enforce `maxConcurrentRuns` slots per schedule, and lacked a default-disabled periodic loop helper.
- **Resolution**:
  - Extended `AgentCoordinator`, `RedisAgentCoordinator`, and `InMemoryDevAgentCoordinator` (`services/api/src/services/agents/coordination.ts`) with atomic `COMPLETE_IDEM_IF_OWNED_LUA`, `markIdempotencyCompletedIfOwned`, and `releaseIdempotencyKeyIfOwned`, plus input validation on `renewLease` and `releaseLease` for empty keys/tokens and `ttlMs <= 0`.
  - Updated `services/api/src/services/agents/scheduler.ts`:
    - Added `startLoop()` / `stopLoop()` (strictly no-op when `AGENT_SCHEDULER_ENABLED` is `false`).
    - Updated `runDueTick()` to use tenant-scoped keys (`sched:${tenantId}:${id}:${windowBucket}`), unique `in_flight:<uuid>` owner tokens with bounded `inFlightTtlMs` (default 5m), per-schedule `acquireConcurrencySlot` honoring `maxConcurrentRuns` (capped at 10), `markIdempotencyCompletedIfOwned` on success, and `releaseIdempotencyKeyIfOwned` on failure (keeping `nextRunAt` retryable). Returns `{ locked, triggered, skipped, failed, releasedKeys, runIds }`.
  - Updated `services/api/src/services/agents/toolBridge.ts` to use the same unique owner token, bounded 5m `inFlightTtlMs`, `markIdempotencyCompletedIfOwned`, and `releaseIdempotencyKeyIfOwned` lifecycle.

### P3 — Backlog #15 (Atomic Lease Renewal, Fencing & Graceful Shutdown)
- **Previous Defect**: Agent heartbeat ignored `renewLease` return values and Redis errors, allowing a stale worker to continue and overwrite run state; process shutdown in `index.ts` closed only DB and Redis without aborting active runs or releasing leases/MCP sessions.
- **Resolution**:
  - Exported `AgentLeaseLostError` (`code = 'AGENT_LEASE_LOST'`) from `services/api/src/services/agents/runtime.ts`.
  - Added optional `heartbeatIntervalMs`, `activeRunControllers`, and `gracefulShutdown(timeoutMs?)` on `AgentCoreRuntime`.
  - Prevented overlapping heartbeat ticks; checked `renewLease` boolean return and threw on `false` or Redis error; immediately aborted `leaseAbortController` and fenced subsequent writes on lease loss or outage.
  - Updated both `executeRunLoop`'s catch block **and** `startRun`'s outer catch block so a fenced worker (`leaseLost === true` or `err instanceof AgentLeaseLostError`) **never** overwrites `agent_runs.status` or clears `leaseOwnerId` (only appends a best-effort `lease_lost_fenced` event), and `finally` skips `releaseLease` when `leaseLost` so it never touches a new owner's lease.
  - Updated `services/api/src/index.ts` with a double-signal guard, 15s forced-exit timer, and ordered shutdown calling `agentEngine.runtime.gracefulShutdown(5_000)` and `mcpEngine.runtime.shutdown()` before closing `dbManager` and `redisManager`.

### P4 — Checkpoint & Migration Compatibility Verification
- Confirmed `migrations/` contains strictly `0000`–`0006` (exact byte sizes unchanged; zero `0007+` files).
- Confirmed table parity across SQL migrations and Drizzle schema: **35 SQL tables vs 34 Drizzle tables** (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`).
- Confirmed `computeCheckpointHash` produces deterministic canonical hashes across JSONB key reordering and nested structures.
- **Important Verified Finding**: `agent_checkpoints` append-only immutability trigger is **ABSENT** in both `0005_phase5_agent_engine.sql` (lines 156–173) and `0006_phase5_integration_remediation.sql` (which only re-asserts `trg_mcp_execution_events_no_mutation` and `trg_agent_run_events_no_mutation`). Adding that trigger and switching `agent_checkpoints.run_id` FK from `ON DELETE CASCADE` to `ON DELETE RESTRICT` is documented for **migration `0007`** (Sub-Phase `6.5`).

---

## 2. Files Created & Modified

### Created
- `/sahar-ai-2/packages/contracts/src/phase6.ts`
- `/sahar-ai-2/services/api/tests/phase6_0_remediation.test.ts`
- `/sahar-ai-2/docs/phase6/PHASE6_0_IMPLEMENTATION_REPORT.md`

### Modified
- `/sahar-ai-2/packages/contracts/src/index.ts`
- `/sahar-ai-2/services/api/src/config/env.ts`
- `/sahar-ai-2/services/api/src/middleware/auth.ts`
- `/sahar-ai-2/services/api/src/services/agents/memoryBridge.ts`
- `/sahar-ai-2/services/api/src/services/agents/index.ts`
- `/sahar-ai-2/services/api/src/services/agents/coordination.ts`
- `/sahar-ai-2/services/api/src/services/agents/scheduler.ts`
- `/sahar-ai-2/services/api/src/services/agents/toolBridge.ts`
- `/sahar-ai-2/services/api/src/services/agents/runtime.ts`
- `/sahar-ai-2/services/api/src/routes/agents.ts`
- `/sahar-ai-2/services/api/src/routes/mcp.ts`
- `/sahar-ai-2/services/api/src/index.ts`
- `/sahar-ai-2/services/api/package.json`
- `/sahar-ai-2/docker-compose.yml`
- `/sahar-ai-2/docs/phase6/PHASE6_IMPLEMENTATION_ROADMAP.md`

### Explicitly Unchanged
- All SQL migrations `0000_phase1_init.sql` through `0006_phase5_integration_remediation.sql`
- `services/api/src/db/schema.ts`
- SAHAR.UZ production backend, frontend, Firestore, Telegram bot, and deployments

---

## 3. Security Improvements
- **Fail-closed tenant scoping**: `resolveTenantScope` rejects missing/inactive actors (`401`), malformed `x-tenant-id` (`400`), and unauthorized/agent cross-tenant overrides (`403`).
- **Audited `SUPER_ADMIN` overrides**: `routes/agents.ts` records a mandatory fail-closed `authz.super_admin_tenant_override` audit event before proceeding.
- **No silent recall error swallowing**: `AgentMemoryBridge` propagates authorization, validation, and strict-mode availability errors instead of silently returning empty memory.
- **Owner-bound Redis idempotency**: Foreign workers cannot release or complete another worker's active claim, preventing duplicate execution races and 24-hour failure lockouts.
- **Stale-worker lease fencing**: Workers that lose their lease (or hit Redis outage during renewal) abort immediately, emit `lease_lost_fenced`, never overwrite run status, and never release a replacement owner's lease.
- **Safe defaults preserved**: `WORKFLOW_TRIGGERS_ENABLED=false`, `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false`, `AGENT_SCHEDULER_ENABLED=false`, and MCP external execution disabled by default.

---

## 4. Database & Redis Behavior
- **Database migrations**: Zero schema changes added in Phase 6.0. Official migration sizes verified untouched:
  - `0000_phase1_init.sql`: `12926 B`
  - `0001_phase2_providers.sql`: `2600 B`
  - `0002_phase3_conversations_memory.sql`: `6687 B`
  - `0003_phase3_security_remediation.sql`: `2465 B`
  - `0004_phase4_mcp_engine.sql`: `13830 B`
  - `0005_phase5_agent_engine.sql`: `13284 B`
  - `0006_phase5_integration_remediation.sql`: `6446 B`
- **`agent_checkpoints` trigger**: Confirmed absent in `0005` and `0006`; scheduled for migration `0007`.
- **Redis coordinator**: Uses atomic Lua compare-and-delete/compare-and-update semantics (`COMPLETE_IDEM_IF_OWNED_LUA`, lease renewal/release scripts) and fails closed with `ServiceUnavailableError` on Redis errors.
- **Live PostgreSQL & Redis status**: **NOT EXECUTED / `BLOCKED`**. All database/Redis behaviors were verified against in-memory and mocked Redis clients only.

---

## 5. Verification Results (Actual Executed Outputs)

| Check | Command / Scope | Result |
|---|---|---|
| TypeScript Typecheck | `npm --prefix sahar-ai-2 run typecheck` (`contracts`, `api`, `web`) | **PASS** (exit `0`) |
| API Test Suite | `npm --prefix sahar-ai-2 run test --workspace @sahar-ai/api` (11 test files, incl. 8 new `6.0-1`..`6.0-8` tests) | **PASS** (`94/94` passed, `0` failed, `0` skipped, `48.4s`) |
| Monorepo Build | `npm --prefix sahar-ai-2 run build` (`contracts`, `api`, `web` Vite production bundle) | **PASS** (exit `0`, Vite built in `7.88s`) |
| Security Isolation Scan | `node sahar-ai-2/scripts/staging/check-security-isolation.mjs` | **PASS** (clean — 5/5 checks passed) |
| Circular Dependency Scan | `services/api/src` AST import graph (`75` TS files) | **PASS** (`0` cycles) |
| Secret Scan | Pattern scan across `services/api/{src,dist}`, `packages/contracts/src`, `apps/web/src` | **CLEAN** (only 2 matches, both synthetic redaction test assertions in `dist/tests/phase4_mcp.test.js`) |
| Migration & Schema Parity | `services/api/src/db/migrations` vs `schema.ts` | **PASS** (`0000`–`0006` only, `35` SQL vs `34` Drizzle, `SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`) |
| Live PostgreSQL / Redis / Docker / Cloud | Not authorized in Phase 6.0 | **SKIPPED / `BLOCKED`** |

---

## 6. Known Limitations
1. **`Dockerfile` SQL packaging**: The `api-runtime` image copies compiled `services/api/dist` JS without `.sql` migration files. `docker-compose.yml` mounts `./services/api/src/db/migrations` read-only for the `migrate` service, which works for local Compose but Cloud Run migration jobs will need SQL files baked into the image or a dedicated migration container image.
2. **`routes/mcp.ts` override audit**: `routes/mcp.ts` enforces `resolveTenantScope` (`403` on spoofed headers) but does not yet await a mandatory `authz.super_admin_tenant_override` audit event like `routes/agents.ts`. Recommended as a small follow-up hardening patch before live multi-tenant staging.
3. **No live infrastructure run**: Mocked Redis Lua behavior and Compose YAML syntax were not exercised against live PostgreSQL, Redis, or Docker daemons.
4. **`agent_checkpoints` append-only trigger**: Still absent until migration `0007` (Sub-Phase `6.5`).

---

## 7. Remaining Risks
- **Carried Backlog**: Items `#9`, `#11`, `#12`, and `#16`–`#20` from `PHASE0_5_INTEGRATION_AUDIT.md` remain outside Sub-Phase `6.0` scope and should be tracked into subsequent sub-phases and staging hardening.
- **Phase 3 Live Acceptance**: Remains **`BLOCKED`** pending live GCP/Cloud SQL/Memorystore/GCS/ClamAV staging verification.
- **Bundle Size**: `@sahar-ai/web` emits a Vite chunk size warning (`dist/assets/index-CbE8MJJW.js` `840.71 kB`); Phase 6.1+/6.4 UI components should remain code-split via `React.lazy`.

---

## 8. Rollback Instructions
Zero database schema rollback is required because no migrations were added or modified. To roll back Sub-Phase `6.0`:
1. Revert code changes to `packages/contracts/src/{phase6.ts,index.ts}`, `services/api/src/config/env.ts`, `services/api/src/middleware/auth.ts`, `services/api/src/services/agents/{memoryBridge,index,coordination,scheduler,toolBridge,runtime}.ts`, `services/api/src/routes/{agents,mcp}.ts`, `services/api/src/index.ts`, `services/api/package.json`, `services/api/tests/phase6_0_remediation.test.ts`, and `docker-compose.yml`.
2. Re-run `npm --prefix sahar-ai-2 run typecheck && npm --prefix sahar-ai-2 run build && npm --prefix sahar-ai-2 run test --workspace @sahar-ai/api`.
3. Note: Reverting `docker-compose.yml` restores the legacy `init.sql` drift risk; revert only if a local Compose workflow requires temporary investigation.

---

## 9. Phase 6.0 Acceptance Verdict

**Verdict: `CONDITIONAL PASS`**

- All scoped Sub-Phase `6.0` code remediations (foundation, Backlog `#10`, `#13`, `#14`, `#15`, and P4 verification) are implemented cleanly strictly within `/sahar-ai-2/`.
- `typecheck`, `94/94` API tests, full monorepo `build`, security isolation scan, secret scan, circular dependency scan (`0` cycles), and migration immutability/parity checks all **PASS**.
- Verdict is **`CONDITIONAL PASS`** (rather than unconditional live `PASS`) because live PostgreSQL, Redis, Docker Compose execution, and Cloud Run migration packaging were not tested in this offline environment, and **Phase 3 Live Acceptance remains `BLOCKED`**.
- Ready to proceed to **Sub-Phase `6.5` (HITL Workspace)** once authorized. Do **not** treat this report as Phase 3 live acceptance.
