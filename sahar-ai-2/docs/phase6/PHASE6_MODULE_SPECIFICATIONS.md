# SAHAR AI 2.0 — Phase 6 Module Specifications

**Document Status:** Architecture & Planning Only (No implementation code written)  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`

This document defines the exact responsibilities, components, state machines, invariants, and boundaries of all seven Phase 6 modules.

---

## Module 6.1 — Visual Workflow Builder

### Purpose
Provide a tenant-isolated, versioned, DAG-based visual workflow designer and execution engine allowing operators and admins to compose automated business flows using existing triggers, conditions, branches, RAG queries, AI calls, Agent runs, MCP tools, and human approval checkpoints — **without** arbitrary code execution or host shell access.

### Core Sub-Components
1. **Workflow Registry & Versioning (`services/workflows/registry.ts`)**
   - Stores mutable metadata (`workflows`) and immutable version snapshots (`workflow_versions`) hashed with `computeCanonicalSha256`.
   - Status lifecycle: `draft` → `published` → `archived` (publishing creates an immutable version; editing always creates a new draft version).
   - Safe default: `is_enabled = false`, `triggers_enabled = false`, `requires_approval_for_writes = true`.
2. **Graph Validator (`services/workflows/validator.ts`)**
   - Enforces DAG acyclicity (Kahn's topological sort, reusing the pattern from `services/agents/planner.ts`).
   - Strict node allowlist: `trigger`, `condition`, `switch`, `parallel_join`, `ai_prompt`, `rag_retrieve`, `agent_run`, `mcp_tool`, `human_approval`, `transform_template`, `notify_internal`, `end`. **Strictly forbids** `shell`, `eval`, `script`, `raw_http` (no unguarded outbound HTTP).
   - Bounds: max `40` nodes, max `80` edges, max branch depth `8`, max total run duration clamped to server cap.
   - Verifies referenced `mcp_tool` exists in tenant registry, `agent_run` references enabled tenant agent definition, `rag_retrieve` references accessible knowledge base, and every `write`/`destructive` MCP node is preceded by or wrapped with a `human_approval` checkpoint.
   - Produces structured validation errors tied to `nodeId` / `edgeId` for inline UI highlighting.
3. **Dry-Run Simulator (`services/workflows/dryRun.ts`)**
   - Walks the DAG with sample input JSON using pure condition evaluation (JSONLogic-like safe operator allowlist: `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `contains`, `exists`, `and`, `or`, `not` — zero `eval`/`new Function`).
   - Zero side effects: never invokes MCP tools, never consumes approvals, never emits mutating writes; optionally estimates token/cost range from `ModelRegistryEntry` pricing metadata.
4. **Execution Engine (`services/workflows/executor.ts`)**
   - Runs as a state machine persisting `workflow_runs`, `workflow_node_runs`, and append-only `workflow_run_events` (`ON DELETE RESTRICT` + immutability trigger).
   - Uses DB row claiming + Redis leases (reusing `AgentCoordinator`) to prevent duplicate execution across replicas.
   - Supports idempotency keys (`canonicalJson` SHA-256 of `workflowVersionId + triggerEventId + normalizedInput`), per-node retry (strictly for idempotent nodes only, exponential backoff with jitter), per-node timeout (`AbortController`), cooperative cancellation, and failure branches (`onError: fail | compensate | pause`).
   - Human approval checkpoints pause the run (`status = 'awaiting_approval'`), create a linked Phase 5 `approval_requests` (and Phase 4 `mcp_approvals` when bound to an MCP tool), and resume strictly upon verified human decision via `AgentApprovalService`.
5. **Frontend Designer (`apps/web/src/components/WorkflowStudio.tsx`)**
   - Visual drag-and-drop DAG canvas (dependency choice to be finalized in Sub-Phase 6.1: e.g., `@xyflow/react` — evaluated for bundle size given current `840.71 kB` chunk warning).
   - Side-panel node inspector, version diff viewer, validation badge list, dry-run console, execution history timeline, and `previewMode` + explicit error banners (avoiding Audit Item #18).

### Trigger Types
- `manual` (default), `schedule` (safe cron parser; gated by `WORKFLOW_TRIGGERS_ENABLED=false` default), `event` (internal platform events only), `webhook` (disabled by default; requires HMAC signature + replay nonce + idempotency key when later enabled).

---

## Module 6.2 — Knowledge Base Engine

### Purpose
Manage tenant-isolated enterprise knowledge bases and safely ingest, parse, malware-scan, chunk, version, and index documents for RAG 2.0 — **reusing** Phase 3's `attachments`, private GCS, ClamAV fail-closed scanner, `knowledge_documents`, and `knowledge_chunks`.

### Core Sub-Components
1. **Knowledge Base Registry (`services/knowledge/kbRegistry.ts`)**
   - CRUD for logical collections (`knowledge_bases`) with `tenant_id`, `slug` (unique per tenant), `visibility` (`private | team | tenant | role_restricted`), `allowed_roles`, `embedding_model` (locked to `gemini-embedding-001` / `1536`), `chunk_size_tokens`, `chunk_overlap_tokens`, `retention_policy`, and `archived_at`.
2. **Document Lifecycle & Versioning (`services/knowledge/documentService.ts`)**
   - Extends existing `knowledge_documents` (additive columns in `0008`) and adds `knowledge_document_versions` so re-uploading or editing a document creates a new immutable version while preserving historical citation integrity.
   - Status machine: `uploaded` → `scanning` → `queued` → `parsing` → `chunking` → `embedding` → `ready` | `quarantined` | `failed` | `archived`.
   - Hard gate: **No file enters parsing/chunking unless `attachments.scan_status === 'clean'`** (fail-closed ClamAV invariant from Phase 3).
   - Deduplication: SHA-256 content hash per `(kb_id, sha256)` avoids redundant re-embedding.
3. **Safe Parser & Chunker (`services/knowledge/parser.ts`, `services/knowledge/chunker.ts`)**
   - Strict MIME allowlist matching Phase 3 upload controls: `text/plain`, `text/markdown`, `application/json`, `text/csv`, `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (DOCX), `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (XLSX). No executables, archives-with-macros, or HTML script execution.
   - Resource limits: max file size (aligned with Phase 3 GCS policy), max parsed text characters, max chunks per document (e.g., 2,000), parser timeout, and zero external entity expansion (XXE disabled).
   - Structure-aware chunking preserving heading path, page number, sheet/row range, character offsets, and token count estimate for exact source attribution.
   - Prompt-injection screening on extracted text: flags suspicious instruction patterns (`injection_warning: true`) stored in chunk metadata without mutating original source text (fencing applied at RAG context assembly time).
4. **Ingestion Worker (`services/knowledge/ingestionWorker.ts`)**
   - DB-backed job table (`knowledge_ingestion_jobs`) claimed with `FOR UPDATE SKIP LOCKED` + lease expiry, safe retry on transient embedding rate limits, dead-letter state (`failed`) after max attempts, and atomic version activation (`active_version_id` swap only when ALL chunks are indexed successfully).
5. **Frontend Console (`apps/web/src/components/KnowledgeBaseCenter.tsx`)**
   - Knowledge base management, upload queue with scan/index status, version history, chunk inspector with injection badges, ACL controls, and safe soft-delete/archive.

---

## Module 6.3 — RAG 2.0

### Purpose
Deliver accurate, permission-filtered, citation-backed enterprise retrieval using **hybrid semantic + lexical search**, **reranking**, **bounded context assembly**, **injection fencing**, and **quality telemetry**, strictly aligned with the existing **1536-dimensional** embedding contract.

### Core Pipeline
1. **Query Preparation (`services/rag/queryPlanner.ts`)**
   - Normalizes multilingual query (UZ/RU/EN — note PostgreSQL `simple` FTS configuration avoids English-only stemming corruption for Uzbek/Russian).
   - Validates caller's `(tenantId, userId, role)` and resolves allowed `knowledge_base_ids` **BEFORE** executing any vector or keyword query (pre-filter ACL — never retrieve unauthorized chunks and drop later).
2. **Hybrid Retrieval (`services/rag/hybridRetriever.ts`)**
   - **Semantic leg:** Embeds query via Phase 3 `EmbeddingProvider` (`gemini-embedding-001`, `1536` dims, L2-normalized, `validateEmbeddingVector`). Executes pgvector HNSW cosine distance query (`<=>`) filtered by `tenant_id`, `kb_id IN allowed`, `is_active_version = true`, `archived_at IS NULL`, `status = 'ready'`, and optional metadata filters.
   - **Lexical leg:** Executes PostgreSQL `to_tsvector('simple', ...)` GIN `ts_rank_cd` query with exact same ACL & active-version predicates.
   - **Fusion:** Combines rankings via **Reciprocal Rank Fusion (RRF)** (`score = Σ w_i / (k + rank_i)`, default `k = 60`, configurable semantic/lexical weights).
   - **Graceful vs Fail-Closed Policy:**
     - If embedding provider fails in non-strict dev mode: explicit `degradedMode: 'lexical_only'` flag returned in response metadata.
     - In staging/production (`strictEnv`): embedding outage surfaces `503` (fail-closed) when `requireSemantic === true`; never fabricates fake/random embeddings.
3. **Reranking (`services/rag/reranker.ts`)**
   - Pluggable interface (`RagReranker`) with default **zero-extra-cost deterministic cross-signal reranker** (RRF score + exact phrase/title match + heading relevance + recency/authority weight + injection penalty).
   - Optional future LLM/cross-encoder reranker routed strictly through Phase 2 `ModelRouterService` (disabled by default; bounded top-N candidate cap, e.g., top 25 → top 6).
4. **Grounded Context Assembly & Citations (`services/rag/contextAssembler.ts`)**
   - Strict token budget ceiling (fits inside Phase 3 `ContextManager` budget without starving conversation history or system prompt).
   - Deduplicates overlapping chunks from the same document/section.
   - Wraps every retrieved chunk in untrusted-data fencing tags (reusing `fenceUntrustedAgentContent` pattern) and assigns stable citation handles (`[cite:1]`, `[cite:2]`) mapped to `{ documentId, versionId, chunkId, title, page, headingPath, snippet, score }`.
   - **Relevance threshold gate:** Drops chunks below minimum score threshold; returns explicit `insufficientEvidence: true` when no chunk qualifies so downstream prompts abstain rather than hallucinate.
5. **Retrieval Quality Monitoring (`services/rag/telemetry.ts`)**
   - Records privacy-safe, query-hashed or redacted `rag_retrieval_logs` (latency per leg, candidate count, top score, `insufficient_evidence`, `degraded_mode`, `injection_warning_count`, cited chunk IDs, optional user feedback rating).
   - Feeds directly into Module 6.4 (RAG Evaluation) and Module 6.7 (Enterprise Analytics).

---

## Module 6.4 — AI Evaluation Engine

### Purpose
Provide systematic, reproducible, regression-safe evaluation of **AI models/providers**, **prompts**, **RAG pipelines**, and **workflow/agent outputs** using managed datasets, objective & rubric metrics, side-by-side comparison, and budget caps.

### Core Sub-Components
1. **Dataset Management (`services/evaluations/datasets.ts`)**
   - Tenant-scoped `eval_datasets` and immutable `eval_dataset_items` (input query, expected answer/facts, expected citation doc IDs, metadata tags, `canonicalJson` SHA-256 dataset hash).
   - PII/secret redaction check on dataset import; soft-delete retention policy.
2. **Evaluator Registry & Metrics (`services/evaluations/metrics.ts`)**
   - **Deterministic metrics (zero LLM cost):** Exact/normalized match, JSON Schema validity, citation presence & recall@k, MRR, NDCG@k, hit-rate, latency p50/p95, token count, cost per run, safety/injection refusal rate.
   - **LLM-as-Judge metrics (opt-in, budget-capped, routed via Phase 2):** Relevance (`0–1`), Groundedness/Faithfulness (`0–1`), Answer Completeness (`0–1`), Hallucination Flag (`boolean`). Judge prompts are versioned and hashed; judge model SHOULD differ from candidate model when available to reduce self-preference bias.
3. **Evaluation Run Engine (`services/evaluations/runner.ts`)**
   - Executes `eval_runs` and per-item `eval_results` asynchronously via leased jobs.
   - Hard cost/token/item caps enforced BEFORE each item executes (reusing Phase 5 budget check patterns).
   - Reuses `ModelRouterService` (models/prompts), `RagService` (RAG retrieval), and `UsageTrackerService` (tracks every eval token & cost with `modality: 'research'` or new evaluation tag — note existing `usage_modality_check` allows `('chat','embedding','voice_live','voice_tts','vision','research','document')`).
   - Supports **offline mock/deterministic mode** in CI/tests with zero paid API calls.
4. **Regression Gate & Model Comparison (`services/evaluations/comparator.ts`)**
   - Compares any `eval_run` against a designated `baseline_run_id` over identical `dataset_hash`.
   - Computes metric deltas (`Δ groundedness`, `Δ recall@5`, `Δ latency_p95`, `Δ cost_usd`) and flags `regression_detected: true` when thresholds are breached.
5. **Frontend Console (`apps/web/src/components/EvaluationCenter.tsx`)**
   - Dataset editor/importer, run launcher (with explicit cost ceiling input), comparison matrix, per-item failure drilldown with groundedness evidence, and regression alerts.

---

## Module 6.5 — Human-in-the-loop Workspace

### Purpose
Unify **all** human approval, review, rejection, request-changes, timeout, and escalation workflows across **Phase 4 MCP tools**, **Phase 5 Agent actions**, and **Phase 6 Workflows** — strictly **over** the existing `approval_requests` and `mcp_approvals` tables (zero duplicate approval system).

### Core Sub-Components
1. **Unified Approval Inbox Facade (`services/approvals/workspaceService.ts`)**
   - Queries across `approval_requests` (agent + workflow approvals, linked via `mcp_approval_id`), standalone `mcp_approvals`, and `workflow_approvals` metadata view.
   - Filters by `tenant_id`, `status` (`pending | changes_requested | approved | rejected | expired`), `sourceType` (`agent | mcp_tool | workflow`), `riskLevel`, `assignee`, and `slaUrgency`.
   - Surfaces **redacted** payload previews, canonical `args_sha256`, `tool_schema_hash`, requester identity, linked run/workflow context, and risk explanation.
2. **Decision Actions (`approve`, `reject`, `request_changes`)**
   - Delegates `approve`/`reject` directly to existing atomic transactional `AgentApprovalService.decideApproval` and `McpPermissionEngine.decideApproval` (enforcing `isAgentActor === false`, `ADMIN`/`SUPER_ADMIN`, `WHERE status = 'pending' AND expires_at > now`, exact 1-row update).
   - Adds **`request_changes`** workflow annotation stored in an additive table (`approval_review_comments` + escalation state in `approval_escalations`) — **without** breaking existing `approval_status_check` (`('pending','approved','rejected','expired')`). In `approval_requests`, the record remains `'pending'` (or is rejected with structured `change_request` comment requiring resubmission), preserving DB human-only check invariants and preventing execution until explicitly human-approved.
3. **Timeout & Escalation Engine (`services/approvals/escalationService.ts`)**
   - Evaluates SLA policies (`approval_escalation_policies`: `tenant_id`, `risk_level`, `warn_after_seconds`, `escalate_after_seconds`, `max_ttl_seconds`, `escalate_to_role`, `on_timeout: 'expire_deny'`).
   - Hard invariant: **Timeout ALWAYS resolves to `expired` (deny / fail-closed) — NEVER auto-approve.**
   - Escalation records append to `approval_escalations` and emit audit events (`approval.escalated`, `approval.expired_auto_denied`).
   - Executed via leased periodic tick (disabled by default until scheduler infrastructure is approved).
4. **Immutable Audit Trail**
   - Every view of sensitive payload (optional read audit for `critical`), comment, change request, escalation, decision, and consumption writes to `audit_logs` + append-only event stream.
5. **Frontend Workspace (`apps/web/src/components/ApprovalInbox.tsx`)**
   - Triage queue sorted by SLA deadline & risk, unified diff/payload viewer, `Approve` / `Reject` / `Request Changes` modal requiring note for `high`/`critical`, escalation badge, and audit timeline.

---

## Module 6.6 — Automation Marketplace

### Purpose
Provide a curated, versioned, **admin-controlled** catalog of reusable workflow templates and automation component bundles with safe import/export, strict compatibility checks, and fail-closed default-disabled publishing.

### Core Sub-Components
1. **Catalog & Versioning (`services/marketplace/catalog.ts`)**
   - Stores `marketplace_templates` and immutable `marketplace_template_versions` with `canonicalJson` SHA-256 package digest.
   - Sources: `internal` (tenant-authored), `platform_curated` (repo-bundled vetted templates), `imported` (JSON bundle upload).
   - **No remote URL auto-fetch** (prevents SSRF/supply-chain pulls); external marketplace downloads are out of scope unless later explicitly approved with allowlist + signature verification.
2. **Compatibility & Policy Checker (`services/marketplace/compatibility.ts`)**
   - Validates imported/published template manifest against:
     - Current workflow schema version & node allowlist (Module 6.1).
     - Required MCP tools / permissions (flags missing tools rather than auto-creating servers).
     - Required Knowledge Base / embedding compatibility (`1536` dims).
     - Required agent definitions & RBAC roles.
     - Security scan: rejects disallowed node types, shell/filesystem flags, unredacted secret patterns (`AIza...`, `sk-...`, PEM headers), and missing approval gates on write/destructive steps.
3. **Import / Export Service (`services/marketplace/portability.ts`)**
   - Export strips **all** tenant secrets, credentials, vault references, conversation data, user IDs, and runtime history; exports strictly declarative DAG + parameter schema + metadata + canonical digest.
   - Import verifies digest, size limit, schema, and security scan, creating an entry with **`status = 'draft'`, `is_enabled = false`, `source_verified = false`**.
4. **Admin-Controlled Publishing & Install Lifecycle (`services/marketplace/lifecycle.ts`)**
   - Publishing to tenant or platform catalog requires human `SUPER_ADMIN` (or `ADMIN` for tenant-internal scope) with audit event.
   - Installing a template into a tenant (`marketplace_installations`) creates a **disabled draft** workflow/automation bound to tenant-specific parameter mappings — **never auto-enables or auto-runs**!
   - Non-negotiable invariant: **Unknown, unverified, or disabled templates cannot execute** (`MARKETPLACE_EXTERNAL_EXECUTION_ENABLED=false` default).
5. **Frontend Console (`apps/web/src/components/MarketplaceCenter.tsx`)**
   - Catalog grid with verified/internal badges, compatibility checklist, JSON import/export dialogs, install wizard (forcing manual parameter mapping & approval review), and admin publish/disable controls.

---

## Module 6.7 — Enterprise Analytics

### Purpose
Deliver tenant- and role-scoped operational visibility across workflows, agents, AI providers, tokens/costs, RAG quality, failures, latency, and human approvals — built as a **read-only aggregation layer** over authoritative Phase 1–6 tables.

### Metrics Domains
1. **Workflow Execution Analytics:** Total runs, completion/failure/timeout/cancelled/awaiting rates, node-level failure hotspots, p50/p95 duration, retry counts (from `workflow_runs`, `workflow_node_runs`).
2. **Agent Performance:** Run success rate, average steps/run, delegation depth distribution, budget-exceeded & orphan recovery counts (from `agent_runs`, `agent_task_steps`, `agent_run_events`).
3. **AI Provider Usage, Tokens & Cost:** Unified aggregation across **both** `usage_events` (chat, embedding, document, eval) and `agent_usage_ledger` (avoiding double-counting by explicit `source` / `run_id` tagging!), broken down by provider, model, routing mode, fallback switch rate, `cost_source` (`provider_reported | registry_estimate | unavailable`), and unpriced-call count.
4. **RAG Quality Metrics:** Retrieval latency (vector vs lexical vs rerank), average top score, `insufficient_evidence` rate, `degraded_mode` rate, injection-warning rate, citation feedback score, plus latest Module 6.4 eval scores (`recall@k`, `groundedness`, `relevance`).
5. **Failure & Latency Monitoring:** HTTP/tool/provider error code distribution, circuit-breaker open events (`routing_logs`), MCP execution failures/timeouts (`mcp_executions`), ingestion job failures (`knowledge_ingestion_jobs`).
6. **Approval Statistics:** Pending backlog count, median/p95 time-to-decision, approve/reject/change-request/expired-timeout ratios, escalation count by risk level (from `approval_requests`, `mcp_approvals`, `approval_escalations`).

### Data Architecture & Access Control
- **Single-source queries + optional rollups:** Start with indexed SQL time-window queries; introduce incremental hourly rollup table (`analytics_hourly_rollups`) populated by a leased worker only if live query benchmarks require it (keeping zero speculative complexity).
- **Strict Tenant & Role Enforcement:**
  - `SUPER_ADMIN`: cross-tenant read (with explicit `tenantId` filter or global aggregate view).
  - `ADMIN` & `ANALYST`: strictly own `tenant_id` (note existing `getPermissionsForRole('ANALYST')` already grants `'analytics.read'`).
  - `OPERATOR`: operational approval & workflow failure summaries for own `tenant_id` only (no cross-tenant or cost-contract admin exposure).
  - `USER`: denied (`403`) on enterprise analytics endpoints.
- **Privacy Guarantee:** Analytics responses contain aggregated metrics and redacted IDs only — **never** raw prompts, document chunks, API keys, or user PII.
- **Frontend Console (`apps/web/src/components/AnalyticsCenter.tsx`)**
  - Date-range & tenant (if `SUPER_ADMIN`) filters, KPI overview cards, provider/cost breakdown, RAG quality trends, approval SLA gauges, and failure drilldown tables.
