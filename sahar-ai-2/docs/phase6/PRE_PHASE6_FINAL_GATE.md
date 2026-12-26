# SAHAR AI 2.0 — Pre-Phase-6 Final Integration Gate

**Gate Date:** 2026-12-22  
**Scope:** Strictly `/sahar-ai-2/`  
**Phase 6 Implementation:** **Not started**  
**Phase 3 Live Acceptance:** **`BLOCKED`** (no cloud infrastructure provisioned or approved)  
**Phase 6 Readiness Verdict:** **`GO FOR ISOLATED PHASE 6 CODE DEVELOPMENT`** *(live staging/production acceptance remains **`BLOCKED`**)*

---

## 1. Approval Transaction Implementation (P1)

### Root Risk Resolved
Previously, `McpSecureExecutor.executeTool` consumed `mcp_approvals` and then invoked a deferred callback consuming `approval_requests` sequentially in two separate atomic operations. A failure or race on the second update could leave `mcp_approvals` consumed while `approval_requests` remained unconsumed.

### Authoritative Single-Transaction Architecture
Implemented across:
- `services/api/src/services/agents/approvals.ts` — `AgentApprovalService.verifyAndConsumeLinkedApprovals(...)`
- `services/api/src/services/mcp/permissions.ts` — `McpPermissionEngine.sharesDatabase(...)`, hardened `consumeApproval(...)` (`isNotNull(decidedByUserId)` + payload/schema/requester/server/tool bindings), and dev-only synchronous rollback helpers (`tryConsumeApprovalMemorySync`, `restoreApprovalMemorySync`)
- `services/api/src/services/mcp/executor.ts` — delegates linked pairs exclusively via `consumeLinkedApprovals(ctx)` (never invokes standalone `permissions.consumeApproval` alongside it); supports `consumeAgentApprovalOnly` only when an agent step requires approval while MCP policy returns `ALLOWED`
- `services/api/src/services/agents/toolBridge.ts` — forwards `consumeLinkedApprovals` and `consumeAgentApprovalOnly`
- `services/api/src/services/agents/runtime.ts` — binds `consumeLinkedApprovals` directly to `verifyAndConsumeLinkedApprovals`, validates `validated.mcpApprovalId === effectiveMcpApprovalId` when `mcpEval.code === 'ALLOWED_WITH_APPROVAL'`, and keeps runs in `awaiting_approval` if pre-consumption validation fails

### Invariants Enforced
1. **Shared connection check (fail-closed):** Verifies `mcpPermissions.sharesDatabase(this.dbManager)` before starting a PostgreSQL transaction; otherwise rejects with `ServiceUnavailableError` (`503`). Never simulates cross-DB atomicity.
2. **Strict mode fail-closed:** When `!dbManager?.isConfigured()` and `strictMode` is enabled, immediately throws `ServiceUnavailableError` (`503`).
3. **Full pre-validation inside the transaction:** Both `approval_requests` and `mcp_approvals` rows are selected and validated inside one `db.transaction(async (tx) => ...)` **before** either `UPDATE` executes:
   - Exact tenant match on both records (cross-tenant → `ForbiddenError`)
   - Human-approved status and non-null decider on both records (`status = 'approved'`, `decided_by_user(_id) IS NOT NULL`)
   - Unconsumed (`consumed_at IS NULL`) and unexpired (`expires_at > now`)
   - Exact link (`approval_requests.mcp_approval_id === mcp_approvals.id`)
   - Exact run/step/idempotency/canonical payload SHA-256 on `approval_requests`
   - Exact `serverId`, `toolId`, `requestedByUserId`, canonical `argsSha256`, and `toolSchemaHash` on `mcp_approvals`
4. **Status lifecycle note (`pending` vs `approved`):**
   - `decideApproval` transitions records using conditional `WHERE status = 'pending' AND expires_at > now` (enforcing human `ADMIN`/`SUPER_ADMIN` role and rejecting `isAgentActor: true`).
   - `verifyAndConsumeLinkedApprovals` and `consumeApproval` strictly require `status = 'approved'` and `decided_by_user(_id) IS NOT NULL` (in addition to `consumed_at IS NULL` and `expires_at > now`). Unapproved `'pending'` rows can **never** be consumed.
5. **Exact 1-row conditional updates & full rollback:** Both `UPDATE` statements assert `returning().length === 1`; any zero-row conflict or DB error throws inside `tx`, triggering full PostgreSQL rollback of both updates (non-`AppError` DB exceptions map to `ServiceUnavailableError`).
6. **No partial consumption of linked pairs:** Standalone `verifyAndConsumeApproval` refuses any `approval_requests` row with a non-null `mcpApprovalId`.
7. **Tool execution protection:** `McpSecureExecutor` invokes `consumeLinkedApprovals` strictly **after** mandatory pre-execution audit succeeds and **before** `session.callTool(...)`. If the shared transaction fails or rolls back, the external tool is never called.
8. **Dev/test memory path:** Strictly gated behind `!strictMode && !dbManager?.isConfigured()`. Performs synchronous validation and commit with explicit rollback on throw (no `await` between check and commit), never used in staging/production.

---

## 2. Test Evidence

### Dedicated Approval Atomicity Suite (`services/api/tests/approval_atomicity.test.ts`)
Executed against a snapshot-and-rollback transactional fake implementing serialized Drizzle transactions and exact conditional update semantics:

| # | Test Case | Result |
|---|---|---|
| 1 | Both approvals consumed atomically inside ONE PostgreSQL transaction | **PASS** |
| 2 | First update succeeds, second fails (`zero_rows` → `ConflictError`; `db_error` → `ServiceUnavailableError`): FULL ROLLBACK (both `consumedAt === null`) | **PASS** |
| 3 | Expired approval (either side) rejected before any update commits | **PASS** |
| 4 | Already-consumed approval (either side) rejected with `ConflictError` | **PASS** |
| 5 | Cross-tenant, unapproved `pending`, missing human decider, agent self-approval (`isAgentActor: true`), canonical args SHA-256 mismatch, and tool schema hash mismatch strictly denied | **PASS** |
| 6 | Concurrent consumption (5 parallel callers): strictly 1 winner committed, 4 rejected with `ConflictError` | **PASS** |
| 7 | DB outage on transaction start, separate `DatabaseManager` instances, strict-mode missing DB (`503`), and standalone `verifyAndConsumeApproval` on linked pair all fail closed | **PASS** |
| 8 | `McpSecureExecutor.executeTool` delegates exclusively to `consumeLinkedApprovals` (`standaloneConsumeCalled === 0`) and aborts `callTool` on rollback (`toolInvoked === 0`) | **PASS** |

**Suite summary:** `8 / 8 PASS`, `0` fail, `0` skipped.

---

## 3. Phase 0–5 Integration Gate Results (2026-12-22)

| Check | Command / Evidence | Result |
|---|---|---|
| **TypeScript Typecheck** (`contracts`, `api`, `web`) | `npm --prefix sahar-ai-2 run typecheck` | **PASS** |
| **Full API Test Suite** | `npm --prefix sahar-ai-2 run test --workspace @sahar-ai/api` | **86 / 86 PASS** (`0` fail, `0` skipped) |
| **Full Monorepo Build** (`contracts`, `api`, `web`) | `npm --prefix sahar-ai-2 run build` | **PASS** *(Vite chunk warning: `840.71 kB` non-blocking)* |
| **Security Isolation Scan** | `node sahar-ai-2/scripts/staging/check-security-isolation.mjs` | **5 / 5 PASS (clean)** |
| **Migration Inventory & Forward-Only Check** | `0000`–`0006` present; `0000`–`0005` untouched (exact sizes preserved); `0006` has `ON DELETE RESTRICT`, `archived_at TIMESTAMPTZ`, re-asserted triggers, zero `DROP TRIGGER` | **PASS (static)** |
| **Migration / Schema Table Parity** | `35` SQL `CREATE TABLE` vs `34` Drizzle `pgTable` (`sqlOnly: ['schema_migrations']`, `drizzleOnly: []`) | **PASS (static)** |
| **Circular Dependency Check** | Static AST/import walk across `75` `.ts` files in `services/api/src/` | **PASS (`0` cycles)** |
| **Source Secret Scan** | Regex scan excluding `node_modules`, `dist`, `tests` | **CLEAN** |
| **Production Bundle Secret Scan** | Regex scan across `contracts/dist`, `api/dist/src`, `web/dist` | **CLEAN** |

### Boundaries Confirmed
- All changes remained strictly inside `/sahar-ai-2/`.
- Historical migrations `0000`–`0005` were **not** modified.
- Zero changes to SAHAR.UZ production, host Firestore DB, or cloud resources.
- Zero cloud provisioning, deployments, paid API calls, external MCP server connections, or secret exposure.
- Phase 6 implementation has **not** started.

---

## 4. Remaining Live Infrastructure Blockers

The following items are **NOT** validated by unit/mocked tests and remain **`BLOCKED`** until staging infrastructure is explicitly approved and provisioned:
1. **PostgreSQL 16 + pgvector runtime behavior:** Real SQL execution of `verifyAndConsumeLinkedApprovals` row-level locks, `jsonb` key-order round-trips, and query plans.
2. **`ON DELETE RESTRICT` & append-only triggers:** Live `23503` FK violation checks and `BEFORE UPDATE OR DELETE` trigger enforcement from migrations `0004`–`0006`.
3. **Real Memorystore Redis 7 TLS & Lua coordination:** Live TLS handshake, `MULTI_SCOPE_SLIDING_WINDOW_LUA` execution, and agent lease/slot Lua scripts.
4. **Multi-replica Cloud Run failover:** Real concurrent replica contention, lease renewal/expiry recovery, and distributed rate limiting under load.
5. **Phase 3 Live Acceptance:** Private GCS, ClamAV scanning, Gemini embeddings, Secret Manager, and Cloud Run staging deployment acceptance.

*(Non-blocking Phase 6 backlog carried from `PHASE0_5_INTEGRATION_AUDIT.md`: Medium/Low items #9–#20 such as split usage ledgers, `docker-compose.yml` booting `init.sql`, `UNIQUE(name)` on `mcp_servers`, nullable `mcp_credentials_references.tenant_id`, missing `agent_checkpoints` trigger, scheduler tick wiring, heartbeat lease-loss abort, Redis reconnect cleanup, `AgentControlCenter` UI gaps, and stale phase copy.)*

---

## 5. Phase 6 Readiness Verdict

- **Isolated Phase 6 Code Development:** **`GO`** — All 1 Critical, 6 High, nested-key canonicalization, and cross-service approval atomicity risks are resolved and verified by 86/86 passing API tests, clean typecheck/build, 0 circular dependencies, clean isolation/secret scans, and static migration parity.
- **Live Staging / Multi-Replica / Phase 3 Acceptance:** **`BLOCKED`** — Do not claim live PostgreSQL, Redis, or Phase 3 acceptance until staging infrastructure is explicitly approved, provisioned, and smoke-tested end-to-end.
