# SAHAR AI 2.0 — Phase 6 Acceptance Criteria & Final Architecture Review

**Document Status:** Architecture & Planning Only (No implementation code written)  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Phase 3 Live Acceptance:** **`BLOCKED`** (no cloud infrastructure provisioned; unchanged)

---

## 1. Distinction Between Acceptance Tiers

| Tier | Meaning | Current Status |
|---|---|---|
| **Tier A — Architecture & Planning Sign-Off** | All 8 design docs complete, grounded in repo contracts, zero contradictions, GO verdict for isolated coding. | **READY (this document set)** |
| **Tier B — Mock / Static Implementation Acceptance** | Code passes `typecheck`, unit + mocked integration tests, `build`, security isolation, secret scan, 0 cycles, schema parity (offline). | Pending implementation (`6.0`–`6.7`) |
| **Tier C — Live Staging Acceptance** | Real PostgreSQL 16 + `pgvector` HNSW/GIN/`23503`/triggers, Redis 7 TLS Lua, GCS, ClamAV, real Gemini `gemini-embedding-001` (1536 dims), load test & failover drill. | **`BLOCKED`** (awaiting approved staging provisioning) |

> **Rule:** Tier B (mock/static) results MUST NEVER be reported as Tier C (live staging) or Phase 3 Live Acceptance.

---

## 2. Measurable Exit Criteria by Module (Tier B)

| Module | Measurable Acceptance Criteria |
|---|---|
| **6.0 Prerequisites** | Feature flags default `false`; RBAC keys additive & tested; scheduler `idemKey` released on failure; `renewLease === false` aborts work; `AgentMemoryBridge` tenant isolation test passes; 0 circular deps. |
| **6.1 Visual Workflow Builder** | Acyclicity enforced (`422` on cycle); forbidden nodes (`shell`/`eval`/`script`/`raw_http`) rejected; published versions immutable (`409`); dry-run causes **0** DB writes/MCP calls; pause/resume across simulated restart works; idempotent trigger prevents duplicate run; budget & cancel stop execution before next node; `WorkflowStudio` lazy-loaded. |
| **6.2 Knowledge Base Engine** | `attachments.scan_status !== 'clean'` rejected (`422`); MIME allowlist & XXE-off enforced; SHA-256 dedupe avoids re-embedding; failed re-index keeps previous `active_version_id` intact; chunks enforce `1536` dims (`validateEmbeddingVector`) and log `usage_events` (`modality: 'embedding'`); prompt-injection patterns flagged (`injection_warning: true`). |
| **6.3 RAG 2.0** | Pre-filter ACL verified (unauthorized KB chunk never enters ranking); hybrid RRF combines semantic + `simple` FTS deterministically; UZ/RU/EN lexical tests pass; citations map exactly to `(docId, versionId, chunkId, page, headingPath)`; retrieved chunks wrapped in untrusted fencing tags; `insufficientEvidence: true` triggered below threshold; strict mode returns `503` on embedding outage (`requireSemantic=true`). |
| **6.4 AI Evaluation Engine** | Dataset import strips/rejects secrets & hashes via `canonicalJson`; deterministic metrics (`recall@k`, `MRR`, `NDCG@k`, exact match, latency p50/p95) verified against golden fixtures; hard `budgetUsdCap` halts run before overrun; compare rejects mismatched `dataset_sha256` (`409`); regression flag triggers on threshold breach; 0 paid API calls in CI. |
| **6.5 HITL Workspace** | Unified inbox displays both `approval_requests` and `mcp_approvals`; `approve`/`reject` delegates atomically to Phase 4/5 single-tx code; `isAgentActor=true` always rejected (`403`); `request_changes` never approves; `on_timeout='expire_deny'` DB-enforced (0 auto-approves); concurrent decide/consume leaves exactly 1 winner. |
| **6.6 Automation Marketplace** | Export contains 0 secrets/vault refs/user IDs/runtime rows; import rejects secret patterns, code nodes, and bad digests (`422`); imported templates save as `draft`/`is_enabled=false`/`source_verified=false`; install creates disabled draft workflow only; non-`SUPER_ADMIN` blocked from platform publish (`403`); unverified execution blocked while `MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false` (`503`). |
| **6.7 Enterprise Analytics** | Unified cost query (`v_unified_ai_usage`) shows **0** double-counting between `usage_events` and `agent_usage_ledger`; `USER` gets `403`; `ADMIN`/`ANALYST` locked to own tenant; `OPERATOR` sees ops subset without cost contracts; 0 raw prompts/chunks/PII in response; max 90-day range clamp enforced. |

---

## 3. Final Architecture Review (7 Required Dimensions)

### 3.1 Phase 0–5 Compatibility Review
- **Status:** **PASS**
- All existing 34 Drizzle tables and immutable migrations `0000`–`0006` remain intact; extensions occur strictly via forward-only migrations `0007`–`0010`.
- Zero duplication of Auth, Provider Router, Vault, Attachments/ClamAV, 1536-dim Embeddings, MCP Executor, Agent Runtime, Checkpoints, or Approvals.
- Existing API mounts (`/auth` through `/agents`), `GET /api/v1/meta/architecture` (`phase: 3`), and all 86 existing API tests remain unmodified.

### 3.2 Circular Dependency Risk Analysis
- **Status:** **PASS (Low Risk — Enforced by L0–L6 DAG)**
- Baseline: **0 cycles** across 75 files in `services/api/src/`.
- Main risk identified & mitigated: `services/approvals` (L3) needing workflow context from `services/workflows` (L4), and `services/agents` (L3) optionally querying `services/rag` (L2).
- Mitigation: Denormalized `source_type` / `source_ref_id` on `approval_requests`, callback inversion hook (`onApprovalDecided`) wired in `app.ts` (L6), and L0 port interface (`RagSearchPort`) for optional agent RAG bridge.

### 3.3 Security Threat Analysis
- **Status:** **PASS (Controls Designed; Live Tests Pending Tier C)**
- Key threats addressed: cross-tenant leakage, agent self-approval, timeout auto-approve, code/shell injection, SSRF (`raw_http`/remote fetch disallowed; `urlGuard` reused), malware/XXE, prompt injection, marketplace supply-chain/secrets, runaway AI cost, replay/duplicate side effects, and audit tampering.
- Residual risk: Unverified webhook HMAC trigger surface and optional LLM reranker — both remain **disabled by default** behind explicit feature flags.

### 3.4 Database Consistency Review
- **Status:** **PASS (With 2 Pre-SQL Verification Checks)**
- Additive-first schema preserves backward compatibility; `ON DELETE RESTRICT`, append-only triggers, `vector(1536)` + `simple` GIN FTS, and `canonicalJson` SHA-256 digests keep integrity tight.
- **Checks required before writing SQL `0007`/`0008`:**
  1. Confirm whether `agent_checkpoints` already carries an immutability trigger in `0005`/`0006` before attaching in `0007` (Audit Item #12).
  2. Verify target `pgvector` version supports partial HNSW index predicates (`WHERE is_active_version = TRUE AND archived_at IS NULL`); if not, fall back to standard HNSW index matching `memories`.

### 3.5 Performance & Scalability Review
- **Status:** **PASS (Manageable Risks Tracked)**
- Risks:
  1. Large KB ingestion / embedding latency → mitigated by `FOR UPDATE SKIP LOCKED` async job table + dedupe by SHA-256 + max 2,000 chunks/doc.
  2. Heavy Analytics aggregation over raw execution tables → start with leading `(tenant_id, created_at)` indexes and 90-day cap; enable `analytics_hourly_rollups` only when live benchmarks demand it.
  3. Frontend bundle growth (Vite already warns `840.71 kB` chunk) → **mandatory `React.lazy` code-splitting** for all 6 new Phase 6 React consoles (especially `WorkflowStudio` DAG canvas).
  4. High-QPS hybrid RAG → HNSW cosine + GIN `simple` FTS + strict `topK <= 20` + optional bounded rerank cap.

### 3.6 Multi-Tenant Isolation Review
- **Status:** **PASS (Strong Guardrails)**
- Every new table enforces `tenant_id TEXT NOT NULL` (except intentionally global `platform_curated` templates where `tenant_id IS NULL` is read-only and non-executable).
- Pre-filter ACL executes inside SQL BEFORE ranking or hydration; `SUPER_ADMIN` cross-tenant access requires explicit validated `x-tenant-id`.
- Carry-over Backlog #13 (`AgentMemoryBridge` owner filter) is scheduled in Sub-Phase `6.0` before RAG/Agent wiring.

### 3.7 Failure Recovery Review
- **Status:** **PASS**
- Workflow runs, ingestion jobs, and eval runs use DB-persisted states + Redis/DB leases with expiry (`lease_expires_at`) for safe multi-replica stale-job recovery.
- Atomic version swaps ensure failed re-indexing never breaks an active ready document.
- Approval pause/resume persists in PostgreSQL so API restarts never lose approved executions or double-consume approvals.
- Prerequisite Backlog #14 (Redis `idemKey` stuck 24h on failure) and #15 (`renewLease` ignored boolean) are gated inside Sub-Phase `6.0`.

---

## 4. Phase 6 Implementation Verdict

| Gate | Verdict | Notes |
|---|---|---|
| **Phase 6 Architecture & Planning (Tier A)** | **PASS** | Complete 8-document specification anchored to verified repo facts. |
| **Isolated Phase 6 Code Implementation (`6.0` → `6.7`)** | **GO** | Start strictly with **Sub-Phase `6.0`** (prerequisites & backlog hardening), proceeding one small PR at a time with mocked tests and zero changes to `0000`–`0006` or SAHAR.UZ production. |
| **Phase 3 & Phase 6 Live Staging Acceptance (Tier C)** | **`BLOCKED`** | Requires explicit user approval to provision staging PostgreSQL 16 + `pgvector`, Redis 7 TLS, GCS, ClamAV, Secret Manager, and run live verification drills. |
