# SAHAR AI 2.0 — Sub-Phase 6.5 Implementation Report
## Human-in-the-loop (HITL) Workspace

**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Prerequisite Gate:** Phase 6.0 **`CONDITIONAL PASS`** (`PHASE6_0_IMPLEMENTATION_REPORT.md`)  
**Scope:** Isolated Sub-Phase `6.5` code development only (zero cloud provisioning, zero applied migrations, zero external MCP calls, zero paid API calls, zero changes to SAHAR.UZ production or historical migrations `0000`–`0006`)  
**Phase 3 Live Acceptance:** **`BLOCKED`** (unchanged)  
**Sub-Phase 6.5 Verdict:** **`CONDITIONAL PASS`**

---

## 1. Architecture & Reuse Summary

Sub-Phase `6.5` delivers **one unified Human-in-the-loop (HITL) Workspace** strictly as a facade over the existing Phase 4 and Phase 5 approval engines—**with zero competing approval engines and zero duplicate approval tables**:

- **Authoritative Storage Reused:** `approval_requests` (Phase 5) and `mcp_approvals` (Phase 4).
- **Authoritative Decision & Consumption Engines Reused:**
  - `HitlWorkspaceService.decide()` delegates `approve` / `reject` exclusively to `AgentApprovalService.decideApproval()` (for `approval_request`, which updates linked `approval_requests` + `mcp_approvals` atomically in a single PostgreSQL transaction) and `McpPermissionEngine.decideApproval()` (for standalone `mcp_approval`).
  - `AgentApprovalService.verifyAndConsumeLinkedApprovals()` remains the sole authoritative consumption transaction before tool execution.
- **Layering:** All new HITL services live at **Layer L3** (`services/api/src/services/approvals/`) with **0 circular dependencies** across all **80 TypeScript files** in `services/api/src/`.
- **Workflow Future Hook:** An optional `onApprovalDecided` callback is exposed on `AppDependencies` so Sub-Phase `6.1b` can resume paused workflows cleanly without introducing reverse imports.

---

## 2. Files Created & Modified

### Created
| File | Purpose |
| --- | --- |
| `services/api/src/db/migrations/0007_phase6_hitl_workspace.sql` | Forward-only additive migration (`8,970` bytes, **NOT applied**). Hardens `agent_checkpoints` (`ON DELETE RESTRICT` + append-only trigger), adds inbox/SLA metadata columns & indexes on `approval_requests` and `mcp_approvals`, and creates `approval_escalation_policies`, `approval_review_comments`, and `approval_escalations`. |
| `services/api/src/services/approvals/idempotencyStore.ts` | `ApprovalIdempotencyStore` enforcing canonical SHA-256 `Idempotency-Key` replay and `409 IDEMPOTENCY_CONFLICT` (`node-redis` v5 `{ EX }` in strict mode failing closed with `503`; in-memory Map in non-strict dev mode). |
| `services/api/src/services/approvals/escalationService.ts` | `ApprovalEscalationService` managing tenant SLA policies (strict `on_timeout = 'expire_deny'`), append-only `approval_escalations`, and `evaluatePendingEscalations()`. |
| `services/api/src/services/approvals/workspaceService.ts` | `HitlWorkspaceService` unifying `approval_requests` + standalone `mcp_approvals`, deduplicating linked pairs, filtering, deterministic base64url cursor pagination, redaction, `requestChanges`, secret-redacted comments, reviewer assignment, critical-read mandatory audit, and decision delegation. |
| `services/api/src/services/approvals/index.ts` | `createHitlWorkspaceEngine()` factory wiring workspace, escalation, and idempotency services. |
| `services/api/src/routes/approvals.ts` | Express router mounted at `/api/v1/approvals` with `requireAuth`, `resolveTenantScope` + mandatory `authz.super_admin_tenant_override` audit, `requireRole`, `requireHumanOperator`, Zod validation, and `X-Idempotent-Replay: true` header. |
| `apps/web/src/components/ApprovalInbox.tsx` | Responsive split-pane HITL Workspace (code-split via `React.lazy`) with Approval Inbox, Review History, My Decisions, and SLA Policies views; filters; approval ≠ execution notice; redacted payload preview & hashes; Approve/Reject confirmation dialogs; Request Changes form; Assign Reviewer; Comments; Escalation & Audit timeline; loading/empty/error/permission-denied/previewMode states. |
| `services/api/tests/phase6_5_hitl.test.ts` | 7 end-to-end tests (`6.5-1` through `6.5-7`). |
| `docs/phase6/PHASE6_5_IMPLEMENTATION_REPORT.md` | This report. |

### Modified
| File | Narrow Change |
| --- | --- |
| `packages/contracts/src/phase6.ts` & `src/index.ts` | Added and re-exported HITL constants and types (`APPROVAL_*`, `UnifiedApprovalItem`, `ApprovalReviewCommentRecord`, `ApprovalEscalationRecord`, `ApprovalEscalationPolicyRecord`, `ApprovalAuditTimelineEntry`, `ApprovalCursorPage`). |
| `services/api/src/db/schema.ts` | Synced Drizzle schema with `0007_phase6_hitl_workspace.sql` (`agentCheckpoints` `onDelete: 'restrict'`, additive columns on `approvalRequests`/`mcpApprovals`, and 3 new metadata tables). |
| `services/api/src/services/agents/approvals.ts` | Added `expireIfOverdue(approvalId, tenantId, now?, forceSlaExpire?)` (atomically expiring linked `mcp_approvals` too) and added rollback of dev-memory state if mandatory audit write fails during `decideApproval`. |
| `services/api/src/services/mcp/permissions.ts` | Added `expireIfOverdue(approvalId, tenantId, now?, forceSlaExpire?)`. |
| `services/api/src/app.ts` | Wired `hitlEngine`, mounted `/api/v1/approvals`, added `Idempotency-Key` and `X-Tenant-Id` to CORS `allowedHeaders`, added optional `onApprovalDecided` and `approvalAssigneeResolver` dependencies. |
| `apps/web/src/App.tsx` | Lazy-loaded `ApprovalInbox` via `React.lazy` + `<Suspense>`, added `'approvals'` view and sidebar button. |
| `apps/web/src/i18n/translations.ts` | Added `approvalsNav` labels in `uz`, `ru`, and `en`. |
| `services/api/package.json` | Registered `tests/phase6_5_hitl.test.ts` in the `test` script. |
| `services/api/tests/approval_atomicity.test.ts` | Populated additive nullable metadata fields (`null` / `'agent'` / `0`) on mock DB rows. |
| `services/api/tests/phase6_0_remediation.test.ts` | Updated test `6.0-2` to verify `files.slice(0, 7)` matches `0000`–`0006` in exact order while allowing forward-only `0007`. |

---

## 3. API Endpoints & RBAC Matrix (`/api/v1/approvals`)

All routes enforce `requireAuth`, `resolveTenantScope` (rejecting non-`SUPER_ADMIN` `X-Tenant-Id` spoofing with `403`, auditing `SUPER_ADMIN` overrides via `authz.super_admin_tenant_override`), and Zod request validation.

| Method & Path | Roles Allowed | Human-Only | Idempotency-Key | Notes |
| --- | --- | --- | --- | --- |
| `GET /inbox` | `SUPER_ADMIN`, `ADMIN`, `OPERATOR` | No | — | Unified inbox with status/source/risk/assignee/decider/requester/date/search filters + cursor pagination. Linked MCP+Agent pairs deduplicated. |
| `GET /history` | `SUPER_ADMIN`, `ADMIN`, `OPERATOR` | No | — | Review History / My Decisions (`?decidedByMe=true`); excludes unreviewed `pending` items unless `?status=` is explicitly supplied. |
| `GET /policies` | `SUPER_ADMIN`, `ADMIN`, `OPERATOR` | No | — | Lists tenant SLA escalation policies. |
| `PUT /policies/:riskLevel` | `SUPER_ADMIN`, `ADMIN` | **Yes** | — | Upserts SLA policy; rejects any `onTimeout` other than `'expire_deny'` (`400`). |
| `POST /escalations/evaluate` | `SUPER_ADMIN`, `ADMIN` | **Yes** | — | Runs escalation evaluation for the tenant; overdue items expire/deny, never auto-approve. |
| `GET /:targetType/:approvalId` | `SUPER_ADMIN`, `ADMIN`, `OPERATOR` | No | — | Full detail, redacted payload preview, hashes, comments, escalations, and audit timeline. Mandatory audit on `critical` reads (fails closed `503`). |
| `POST /:targetType/:approvalId/decide` | `SUPER_ADMIN`, `ADMIN` | **Yes** | Supported | Delegates `approved` / `rejected` to Phase 4/5 atomic decision engine; emits `X-Idempotent-Replay: true` on replay, `409 IDEMPOTENCY_CONFLICT` on mismatched payload. |
| `POST /:targetType/:approvalId/request-changes` | `SUPER_ADMIN`, `ADMIN` | **Yes** | Supported | Appends `change_request` comment; item remains **`pending`** (`workspaceStatus: 'changes_requested'`); **never approves**. |
| `POST /:targetType/:approvalId/comments` | `SUPER_ADMIN`, `ADMIN`, `OPERATOR` | **Yes** | Supported | Appends secret-redacted `note` comment. |
| `POST /:targetType/:approvalId/assign` | `SUPER_ADMIN`, `ADMIN` | **Yes** | Supported | Validates assignee is an active `ADMIN` or `SUPER_ADMIN` before updating `assigned_to_user_id`. |

`USER` and `ANALYST` receive `403` on all endpoints. Agent identities (`isAgentActor: true`) are blocked (`403`) on all mutations and decisions. Unauthenticated requests receive `401`.

---

## 4. Approval Lifecycle & Invariants

1. **States:** Persisted `status` remains strictly `pending | approved | rejected | expired`. When a `pending` item has at least one `change_request` comment, `workspaceStatus` is projected as `changes_requested` while persisted `status` **remains `pending`**.
2. **Approval ≠ Execution:** Every `UnifiedApprovalItem` carries an explicit `executionNote`, and the UI displays a permanent banner explaining that approval authorizes one bound attempt and does not guarantee or immediately trigger execution.
3. **Human-Only & No Self-Approval:** Agent actors cannot approve, reject, request changes, comment, assign, or modify SLA policies.
4. **SLA Timeout (`expire_deny`):** Both application validation and PostgreSQL `CHECK (on_timeout = 'expire_deny')` prohibit auto-approval. When `maxTtlSeconds` elapses, `evaluatePendingEscalations` calls `expireIfOverdue(..., true)` so items transition to `expired` even if row-level `expiresAt` was longer than the tenant policy TTL, and linked `mcp_approvals` expire atomically with their parent `approval_requests`.
5. **Immutable Review History:** `approval_review_comments` and `approval_escalations` are protected by PostgreSQL append-only mutation-blocking triggers.
6. **Concurrent & Linked Atomicity:** Simultaneous decisions allow at most one winner (`409 ConflictError` for losers). Linked `approval_requests` + `mcp_approvals` remain governed by the single-transaction decision and consumption logic in `AgentApprovalService`.

---

## 5. Database Changes (`0007_phase6_hitl_workspace.sql` — NOT Applied)

- **Historical Migrations `0000`–`0006`:** Completely untouched (exact byte sizes verified: `12926`, `2600`, `6687`, `2465`, `13830`, `13284`, `6446`).
- **Migration `0007` Status:** Forward-only SQL written (`8,970` bytes); **NOT applied** to any database.
  - Replaces `agent_checkpoints` `ON DELETE CASCADE` with `ON DELETE RESTRICT` (`fk_agent_checkpoints_run_restrict`) and adds `trg_agent_checkpoints_no_mutation`.
  - Adds nullable/defaulted metadata columns and indexes to `approval_requests` (`source_type`, `source_ref_id`, `assigned_to_user_id`, `escalation_level`, `sla_due_at`) and `mcp_approvals` (`assigned_to_user_id`, `escalation_level`, `sla_due_at`).
  - Creates `approval_escalation_policies`, `approval_review_comments`, and `approval_escalations` (all `tenant_id TEXT NOT NULL`, zero duplicate approval tables).
  - Explicitly defers Module `6.1` workflow tables until Sub-Phase `6.1` is authorized.
- **Schema Parity Check:** **38 SQL tables vs 37 Drizzle tables** (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`).

---

## 6. Security Controls & Issues Caught During Verification

- **Tenant isolation & IDOR protection:** Every query and mutation filters by resolved `tenantId`; cross-tenant lookups return `404` / `403`.
- **Payload & comment redaction:** Secrets are stripped from previews and comments; UI renders payloads strictly as `<pre>` text (no `dangerouslySetInnerHTML`).
- **Fail-closed strict mode:** Missing PostgreSQL/Redis in strict mode returns `503`. Mandatory audit failure blocks `critical` reads, `requestChanges`, and decisions (`503`).
- **Real defects caught and fixed during verification:**
  1. `services/api/src/services/approvals/idempotencyStore.ts`: Switched `client.set` to `node-redis` v5 `{ EX: ttl }` options syntax and `AppError(409, 'IDEMPOTENCY_CONFLICT', ...)`.
  2. `services/api/src/services/agents/approvals.ts`, `mcp/permissions.ts`, & `approvals/escalationService.ts`: Added `forceSlaExpire` handling in `expireIfOverdue` (and linked MCP expiration) so tenant SLA `maxTtlSeconds` genuinely transitions `pending -> expired` even when row `expiresAt` is farther out.
  3. `services/api/src/services/agents/approvals.ts`: Added dev-memory state rollback on `recordMandatoryAudit` failure inside `decideApproval` so failed audit leaves the request `pending`.

---

## 7. Verification Results (Actual Executed Outputs)

| Check | Result | Details |
| --- | --- | --- |
| `npm --prefix sahar-ai-2 run typecheck` | **PASS** | Exit `0` across `@sahar-ai/contracts`, `@sahar-ai/api`, `@sahar-ai/web`. |
| `npm --prefix sahar-ai-2 run build` | **PASS** | Exit `0`; Vite emitted separate lazy chunk `dist/assets/ApprovalInbox-CsdH7MDm.js` (`57.97 kB` \| gzip `9.01 kB`); main chunk `dist/assets/index-KBtQrk4h.js` (`843.85 kB` \| gzip `204.32 kB`, +`3.14 kB` vs Phase 6.0's `840.71 kB`). |
| `npm --prefix sahar-ai-2 --workspace @sahar-ai/api run test` | **PASS** | **101 / 101** passed, `0` failed, `0` cancelled, `0` skipped (`36,995.8 ms`), including all 7 new `6.5-1`–`6.5-7` tests and all prior Phase 1–6.0 tests. |
| `check-security-isolation.mjs` | **PASS** | All 5/5 checks clean (zero keys, zero `rejectUnauthorized: false`, zero SAHAR.UZ prod refs, zero credential/tfstate files, Cloud Run staging YAML controls intact). |
| Circular dependency scan (`services/api/src/`) | **PASS** | `80` TS files, **`0` cycles**. |
| Secret scan (`src/` & `dist/` across `contracts`, `api`, `web`) | **CLEAN** | Zero real secrets; only synthetic redaction test strings in `dist/tests/{phase2,phase3,phase4_mcp,phase6_5_hitl}.test.js`. |
| SQL vs Drizzle parity (`0000`–`0007`) | **PASS** | `38` SQL tables vs `37` Drizzle tables (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`). |
| Historical migrations `0000`–`0006` immutability | **PASS** | Exact byte sizes unchanged. |
| Live PostgreSQL / Redis / Docker / Cloud Run | **SKIPPED / NOT RUN** | Out of scope for isolated code development; no cloud provisioning or migration execution permitted. |

---

## 8. Known Limitations

1. **No Live Infrastructure Validation:** PostgreSQL triggers (`trg_agent_checkpoints_no_mutation`, `trg_approval_review_comments_no_mutation`, `trg_approval_escalations_no_mutation`), `CHECK (on_timeout = 'expire_deny')`, `ON DELETE RESTRICT`, Redis v5 `SET ... EX` idempotency, and concurrent PG row locking were tested statically / with mocks only—not against a live PostgreSQL or Redis instance.
2. **Assignee Tenant Scoping:** Phase 1's `users` table has no `tenant_id` column. In DB mode, `assign()` validates `isActive && role ∈ {ADMIN, SUPER_ADMIN}` globally; strict per-tenant assignee membership requires supplying `approvalAssigneeResolver` in multi-tenant deployments.
3. **Migration `0007` Not Applied:** Must be applied during controlled staging rollout after Phase 3 infrastructure readiness.
4. **PostgreSQL Decision Audit Ordering:** In `AgentApprovalService.decideApproval`'s DB path, `recordMandatoryAudit` executes right after the transaction commits (unchanged from Phase 5 to avoid refactoring working Phase 5 code). If audit persistence fails after commit in DB mode, the caller receives `503` even though the DB decision committed; aligning audit inside the same transaction can be handled in a targeted hardening pass.
5. **Workflow Resume Integration:** `onApprovalDecided` callback is exposed but intentionally unwired until Sub-Phase `6.1b` is authorized.

---

## 9. Rollback Instructions

Because migration `0007_phase6_hitl_workspace.sql` has **not been applied** to any database, rollback is purely code-level:
1. Revert the Sub-Phase `6.5` files (or unmount `/api/v1/approvals` in `app.ts` and remove the lazy `ApprovalInbox` route in `App.tsx`).
2. Restore `services/api/src/db/migrations/0007_phase6_hitl_workspace.sql` removal if desired.
3. Historical migrations `0000`–`0006` and Phase 4/5 approval behavior remain completely intact.

*(If `0007` is ever applied in staging later, rolling back application code alone is safe because all new columns/tables are strictly additive and leave Phase 4/5 reads/writes operational.)*

---

## 10. Final Acceptance Verdict

- **Sub-Phase 6.5 (Isolated Code & Verification): `CONDITIONAL PASS`**
  - All isolated backend, API, migration, contract, test (`101/101`), security, circular-dependency (`0` cycles), and lazy-loaded frontend (`57.97 kB` separate chunk) gates passed.
  - Conditional solely on pending live PostgreSQL/Redis/Docker verification of migration `0007` triggers/constraints, Redis idempotency, and DB-backed audit ordering (Limitation #4).
- **Phase 3 Live Acceptance: `BLOCKED`** (unchanged; mock/static verification does not constitute live acceptance).
