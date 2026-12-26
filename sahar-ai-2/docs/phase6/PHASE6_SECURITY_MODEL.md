# SAHAR AI 2.0 — Phase 6 Security Model

**Document Status:** Architecture & Planning Only (No implementation code written)  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Prerequisite Baseline:** Phase 0–5 security controls, SSRF socket-level pinning (`lib/urlGuard.ts`), Pre-Phase-6 P1 single-transaction approval atomicity (`PRE_PHASE6_FINAL_GATE.md`), `check-security-isolation.mjs` (5/5 clean).

---

## 1. Security Posture & Default-Closed Flags

All high-risk automation capabilities default to **disabled** (`false`) in `services/api/src/config/env.ts` and fail closed (`503 FEATURE_DISABLED`) if invoked while disabled:

| Feature Flag | Default | Governs |
|---|---|---|
| `MCP_ALLOW_STDIO` | `false` | Local subprocess MCP transports (Phase 4 — unchanged) |
| `MCP_EXTERNAL_EXECUTION_ENABLED` | `false` | External network MCP execution (Phase 4 — unchanged) |
| `AGENT_SCHEDULER_ENABLED` | `false` | Automated agent cron execution (Phase 5 — unchanged) |
| **`WORKFLOW_TRIGGERS_ENABLED`** *(new)* | **`false`** | Automated workflow `schedule`, `event`, and `webhook` triggers (6.1) |
| **`MARKETPLACE_EXTERNAL_EXECUTION_ENABLED`** *(new)* | **`false`** | Execution of imported/unverified marketplace templates (6.6) |

---

## 2. STRIDE Threat Model & Mitigations

| Threat | Category | Affected Modules | Concrete Architectural Mitigation |
|---|---|---|---|
| **Cross-tenant data leakage via RAG / KB / Workflows / Analytics** | Information Disclosure | 6.1, 6.2, 6.3, 6.4, 6.7 | Mandatory `tenant_id TEXT NOT NULL` on every table; server-derived `req.authUser.tenantId` (`x-tenant-id` header honored strictly for `SUPER_ADMIN`); **pre-filter** ACL (`kb_id IN allowed`) before vector/FTS retrieval (never post-filter); fixes Audit Item #13 pattern by separating `tenant_id` from `visibility` & `allowed_roles`. |
| **Agent / Workflow self-approval or double-consumption** | Elevation of Privilege / Tampering | 6.1, 6.5 | Reuses `approval_human_only_check`, `isAgentActor === false`, and Phase 5 single-transaction `verifyAndConsumeLinkedApprovals` (`WHERE status='pending' AND consumed_at IS NULL AND expires_at > NOW()`, exact 1-row update). Pre-consumption failure keeps `awaiting_approval`. |
| **Approval timeout accidentally executing destructive action** | Tampering / Repudiation | 6.5 | DB `CHECK (on_timeout = 'expire_deny')` on `approval_escalation_policies`. Timeout ALWAYS transitions to `expired` (deny / fail-closed). |
| **Arbitrary code execution via Workflow nodes or conditions** | Tampering / EoP | 6.1, 6.6 | Strict node allowlist (forbids `shell`, `eval`, `script`, `raw_http`); condition evaluator uses safe JSONLogic-like operator allowlist (zero `eval`, `new Function`, VM sandboxes). |
| **SSRF via workflow webhooks, KB document URLs, or Marketplace fetch** | Information Disclosure / Spoofing | 6.1, 6.2, 6.6 | **No `raw_http` workflow node**, **no remote URL document ingestion**, **no remote marketplace auto-fetch**. Any future outbound provider/MCP request passes solely through `lib/urlGuard.ts` socket-pinned DNS/TLS guard rejecting private, loopback, link-local, multicast, reserved, IPv4-mapped IPv6, and NAT64 destinations. |
| **Malware / XXE / parser DoS via Knowledge Base uploads** | DoS / Tampering | 6.2 | Mandatory Phase 3 `attachments.scan_status === 'clean'` gate (fail-closed ClamAV); strict MIME allowlist; XXE disabled; max file size, parsed character cap, max 2,000 chunks/doc, parser timeout. |
| **Indirect Prompt Injection in RAG chunks or workflow outputs** | Tampering / EoP | 6.1, 6.2, 6.3, 6.4 | Chunking flags suspicious instruction patterns (`injection_warning: true`); RAG context assembly wraps every chunk in untrusted-data fencing tags (`fenceUntrustedAgentContent` pattern); downstream agents cannot bypass MCP approval even when instructed by retrieved text. |
| **Supply-chain / secret exfiltration via Marketplace templates** | Tampering / Info Disclosure | 6.6 | Export strips all secrets, vault references, user IDs, credentials, and runtime logs. Import runs regex/pattern secret scan (`AIza...`, `sk-...`, PEM, Bearer tokens), verifies `canonicalJson` SHA-256 digest, checks node allowlist & approval gates, and saves strictly as `draft`, `is_enabled=false`, `source_verified=false`. |
| **Runaway LLM/embedding cost & DoS** | DoS | 6.1, 6.2, 6.3, 6.4 | Hard `budgetUsdCap` checked BEFORE each workflow step, eval item, or LLM rerank; rate limits per user & IP; `topK <= 20`, `dataset <= 500` items, `workflow <= 40` nodes / `80` edges / depth `8`. |
| **Replay / duplicate side effects on retry** | Tampering | 6.1, 6.4, 6.6 | Canonical `Idempotency-Key` + `UNIQUE (tenant_id, idempotency_key)` on `workflow_runs`; non-idempotent MCP write nodes never auto-retry without fresh approval; webhook triggers (when later enabled) require HMAC-SHA256 + timestamp window + replay nonce. |
| **Tampering or deleting audit/execution history** | Repudiation | All | Append-only triggers (`BEFORE UPDATE OR DELETE`) + `ON DELETE RESTRICT` FKs across `audit_logs`, `workflow_run_events`, `approval_review_comments`, `approval_escalations`, `mcp_execution_events`, `agent_run_events`. `recordMandatoryAudit` aborts with `503` if write fails. |
| **Secret leakage in logs, UI previews, or Analytics** | Info Disclosure | 6.1–6.7 | `redactMcpSecrets` applied before persisting inputs/outputs/errors; `rag_retrieval_logs` stores `query_sha256` (no raw prompt PII); Analytics exposes aggregates only. |

---

## 3. RBAC Matrix Across Phase 6 Modules

Legend: **Full** = create/read/update/manage in scope; **Tenant** = own `tenant_id` only; **Ops** = operational view/run (no admin config); **Denied** = `403 FORBIDDEN`.

| Capability / Module | `SUPER_ADMIN` | `ADMIN` | `ANALYST` | `OPERATOR` | `USER` |
|---|---|---|---|---|---|
| **6.1 Workflows — Read / Run / Dry-Run** | Full (all tenants) | Tenant | Read only | Tenant (run manual) | Denied |
| **6.1 Workflows — Create / Edit / Publish / Archive** | Full | Tenant | Denied | Denied | Denied |
| **6.2 Knowledge Bases — Manage & ACL** | Full | Tenant | Denied | Denied | Denied |
| **6.2 Documents — Upload / Reindex / Archive** | Full | Tenant | Read only | Tenant (write) | Denied |
| **6.3 RAG Search & Context** | Full (ACL pre-filtered) | Tenant ACL | Tenant ACL | Tenant ACL | Tenant ACL (`chat.use`) |
| **6.3 RAG Logs & Quality Telemetry** | Full | Tenant | Tenant | Denied | Denied |
| **6.4 Evaluations — Read** | Full | Tenant | Tenant | Denied | Denied |
| **6.4 Evaluations — Create Dataset / Run** | Full | Tenant | Denied | Denied | Denied |
| **6.5 HITL Inbox — View / Comment** | Full | Tenant | Denied | Tenant | Denied |
| **6.5 HITL — Approve / Reject / Request Changes / Assign** | Full | Tenant | Denied | Denied | Denied |
| **6.5 HITL — SLA Escalation Policies** | Full | Tenant | Denied | Denied | Denied |
| **6.6 Marketplace — Browse / Export** | Full | Tenant + platform | Read only | Read only | Denied |
| **6.6 Marketplace — Import / Install (disabled draft)** | Full | Tenant | Denied | Denied | Denied |
| **6.6 Marketplace — Publish (platform scope)** | Full | Denied (`internal` only) | Denied | Denied | Denied |
| **6.7 Analytics — Overview / Cost / Agents / RAG** | Full (all tenants) | Tenant | Tenant | Ops subset (workflow/approval/failures, no cost contracts) | Denied |

**Invariant:** Non-human tokens (`isAgentActor === true`) hold **zero** rights to `approvals.decide`, `workflows.publish`, `marketplace.publish`, `knowledge.manage`, or `admin.*`.

---

## 4. Human-Only Approval & Non-Bypass Guarantees

1. Both `approval_requests` (Phase 5) and `mcp_approvals` (Phase 4) retain database-level human-only constraints.
2. Any workflow `mcp_tool` node marked `write` or `destructive` fails Graph Validation (`422 GRAPH_VALIDATION_FAILED`) unless preceded by a `human_approval` checkpoint or governed by an existing Phase 4 approval requirement.
3. `request_changes` in Module 6.5 writes solely to `approval_review_comments` and **never** flips approval status to `'approved'`.
4. Approval payload integrity binds `args_sha256` + `tool_schema_hash` via `computeCanonicalSha256`. Any modification to tool schema or arguments after approval invalidates execution (`409 APPROVAL_REQUIRED` / hash mismatch).
5. Concurrent approval-consumption attempts race safely on one PostgreSQL transaction; exactly one wins and the other gets `409`/conflict with zero side effects.

---

## 5. Sandbox & Execution Isolation (Workflows & Marketplace)

- Workflows operate strictly as declarative state machines calling typed internal adapters (`ModelRouterService`, `RagService`, `AgentCoreRuntime`, `McpSecureExecutor`).
- Invariants preserved from Phase 5: `allowShell: false`, `allowFilesystem: false`, `allowUnrestrictedNetwork: false`.
- **Unverified Marketplace Templates:**
  - Cannot auto-fetch external artifacts or credentials.
  - Always imported as `draft` with `is_enabled = false`, `source_verified = false`.
  - Installation produces a disabled draft workflow requiring explicit tenant parameter binding, live compatibility verification, and human admin publish/enable.
  - Execution blocked at runtime whenever `source_verified === false` and `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED === false` (default).

---

## 6. Fail-Closed, Redaction & Retention Rules

- **Strict Mode (`strictEnv === true`):** Missing PostgreSQL, Redis, GCS, ClamAV, or Gemini embedding provider fails closed with `503 SERVICE_UNAVAILABLE`. No silent fallback to in-memory stores or fake/random vectors.
- **Secret Redaction:** Every stored JSON snapshot (`workflow_node_runs`, `approval_review_comments`, `eval_results`, `marketplace_template_versions`) passes through secret-redaction checks prior to write.
- **Zero Production Contact:** All Phase 6 tests, fixtures, and evaluations run locally with mock adapters inside `/sahar-ai-2/` — zero SAHAR.UZ production DB/Firestore/API access, zero paid API calls, zero real secrets.
