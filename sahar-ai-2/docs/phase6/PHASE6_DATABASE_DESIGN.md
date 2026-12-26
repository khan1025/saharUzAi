# SAHAR AI 2.0 — Phase 6 Database Design

**Document Status:** Architecture & Planning Only (**NO migrations created or applied**)  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Existing Schema Baseline:** 34 Drizzle tables in `services/api/src/db/schema.ts` + `schema_migrations` (35 SQL tables total) across immutable migrations **`0000`–`0006`**.

---

## 1. Compatibility & Migration Policy

1. **Migrations `0000`–`0006` are strictly immutable.** Do not edit, rename, reorder, or re-run any existing migration file.
2. **Forward-only sequence starting at `0007`:**
   - `0007_phase6_hitl_workflow_foundation.sql` (Modules 6.5 & 6.1 + additive prerequisite hardening)
   - `0008_phase6_knowledge_rag_v2.sql` (Modules 6.2 & 6.3 — extends `knowledge_documents` & `knowledge_chunks` in place)
   - `0009_phase6_evaluations.sql` (Module 6.4)
   - `0010_phase6_marketplace_analytics.sql` (Modules 6.6 & 6.7)
3. **Standard conventions matching `0006`:**
   - Primary keys: `UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - Multi-tenancy: `tenant_id TEXT NOT NULL` on every new table, indexed with leading `tenant_id` for all list/lookup queries.
   - Timestamps: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Soft-delete / archive: `archived_at TIMESTAMPTZ` on mutable parent entities (never hard-delete records referenced by audit/execution history).
   - Referential integrity: `ON DELETE RESTRICT` on audit, execution, event, and approval history FKs (matching `0006` hardening).
   - Append-only event tables: `BEFORE UPDATE OR DELETE` trigger invoking existing immutability function (preventing silent tampering/deletion of run/event logs).
   - Determinism: JSONB payload digests generated via `src/lib/canonicalJson.ts` (`computeCanonicalSha256`) and stored as `CHAR(64)` / `TEXT` hex.
   - Vectors: `vector(1536)` matching `gemini-embedding-001` (`EMBEDDING_DIMENSIONS=1536`).
   - Full-text search: `to_tsvector('simple', ...)` GIN index matching `memories` (safe for Uzbek, Russian, English without English-only stemming corruption).

---

## 2. Existing Table Compatibility Review (34 Drizzle Tables)

| Table Group | Existing Tables | Phase 6 Action |
|---|---|---|
| **Identity & Audit** | `users`, `audit_logs` | **Reuse as-is** (FK references & append-only inserts). |
| **AI Providers & Billing** | `ai_providers`, `ai_models`, `secret_vault_entries`, `usage_events`, `routing_logs` | **Reuse as-is**; write embedding/doc/eval usage into `usage_events` (`usage_modality_check` already includes `'chat'`, `'embedding'`, `'voice_live'`, `'voice_tts'`, `'vision'`, `'research'`, `'document'`). |
| **Conversations & Memory** | `conversation_folders`, `conversations`, `messages`, `user_memory_settings`, `memories`, `attachments` | **Reuse as-is**; `attachments` serves as the mandatory ClamAV-gated file source for Module 6.2. |
| **Knowledge (Existing)** | `knowledge_documents`, `knowledge_chunks` | **EXTEND in place (`0008`)** — do NOT duplicate. Add `kb_id`, `attachment_id`, `active_version_id`, `sha256`, `visibility`, `allowed_roles`, `archived_at` on `knowledge_documents`; add `version_id`, `is_active_version`, `heading_path`, `page_number`, `token_count`, `injection_warning`, `archived_at` + HNSW/GIN FTS indexes on `knowledge_chunks`. |
| **MCP Engine** | `mcp_servers`, `mcp_server_versions`, `mcp_tools`, `mcp_credentials_references`, `mcp_tool_permissions`, `mcp_approvals`, `mcp_executions`, `mcp_execution_events` | **Reuse as-is**; optional forward-only hardening in `0007` tracks Audit Items #11 (global `UNIQUE(name)` on `mcp_servers`) & #12 (nullable `mcp_credentials_references.tenant_id`) once verified non-breaking. |
| **Agents, Skills & Approvals** | `skills`, `skill_versions`, `agent_definitions`, `agent_definition_versions`, `agent_runs`, `approval_requests`, `agent_task_steps`, `agent_checkpoints`, `agent_run_events`, `agent_usage_ledger` | **Reuse as-is**; additive columns on `approval_requests` in `0007` (`source_type`, `source_ref_id`, `assigned_to_user_id`, `escalation_level`) while preserving `approval_human_only_check`, `approval_status_check` (`pending|approved|rejected|expired`), and `approval_risk_check` (`medium|high|critical`). Optional immutability trigger on `agent_checkpoints` (Audit Item #12). |
| **Automations (Existing)** | `automations` | **Reuse / link** via nullable `automations.workflow_id` (added in `0007`) so existing `AgentScheduler` tests keep passing while scheduled workflows share trigger governance. |

---

## 3. Planned Migration `0007_phase6_hitl_workflow_foundation.sql`

### 3.1 Prerequisite Additive Hardening (Audit Items #12, #20)
- `agent_checkpoints`: attach existing append-only `BEFORE UPDATE OR DELETE` immutability trigger (if not yet present in `0000`–`0006` — verify before drafting SQL).
- `approval_requests` (additive columns, zero breaking change):
  - `source_type TEXT NOT NULL DEFAULT 'agent' CHECK (source_type IN ('agent','mcp_tool','workflow'))`
  - `source_ref_id UUID NULL` (points to `workflow_runs.id` or `agent_runs.id`)
  - `assigned_to_user_id TEXT NULL`
  - `escalation_level INTEGER NOT NULL DEFAULT 0 CHECK (escalation_level >= 0)`
  - `sla_due_at TIMESTAMPTZ NULL`
  - *Note on Audit Item #20:* `approval_risk_check` stays `('medium','high','critical')` by default because `'low'` actions should not block on approval; widen only if a product rule explicitly requires low-risk approvals.
- `automations`: add `workflow_id UUID NULL` (FK added below after `workflows` creation).

### 3.2 Module 6.5 — HITL Workspace Tables

**`approval_escalation_policies`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `risk_level TEXT NOT NULL CHECK (risk_level IN ('medium','high','critical'))`
- `warn_after_seconds INTEGER NOT NULL CHECK (warn_after_seconds > 0)`
- `escalate_after_seconds INTEGER NOT NULL CHECK (escalate_after_seconds > warn_after_seconds)`
- `max_ttl_seconds INTEGER NOT NULL CHECK (max_ttl_seconds >= escalate_after_seconds)`
- `escalate_to_role TEXT NOT NULL CHECK (escalate_to_role IN ('ADMIN','SUPER_ADMIN'))`
- `on_timeout TEXT NOT NULL DEFAULT 'expire_deny' CHECK (on_timeout = 'expire_deny')` *(DB-enforced fail-closed: timeout can never auto-approve)*
- `is_enabled BOOLEAN NOT NULL DEFAULT TRUE`, `created_at`, `updated_at`
- Unique: `(tenant_id, risk_level)`

**`approval_review_comments`** (append-only)
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `approval_target_type TEXT NOT NULL CHECK (approval_target_type IN ('approval_request','mcp_approval'))`
- `approval_target_id UUID NOT NULL`
- `author_user_id TEXT NOT NULL`, `author_role TEXT NOT NULL`
- `comment_type TEXT NOT NULL CHECK (comment_type IN ('note','change_request','escalation_note','decision_rationale'))`
- `body_redacted TEXT NOT NULL` (bounded length check `<= 4000`)
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- Index: `(tenant_id, approval_target_type, approval_target_id, created_at)`
- Trigger: append-only `BEFORE UPDATE OR DELETE`

**`approval_escalations`** (append-only)
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `approval_target_type TEXT NOT NULL CHECK (approval_target_type IN ('approval_request','mcp_approval'))`
- `approval_target_id UUID NOT NULL`
- `from_level INTEGER NOT NULL`, `to_level INTEGER NOT NULL`
- `escalated_to_role TEXT NOT NULL`, `reason TEXT NOT NULL`
- `action_taken TEXT NOT NULL CHECK (action_taken IN ('warned','escalated','expired_denied'))`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- Trigger: append-only `BEFORE UPDATE OR DELETE`

### 3.3 Module 6.1 — Workflow Builder Tables

**`workflows`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `slug TEXT NOT NULL`, `name TEXT NOT NULL`, `description TEXT`
- `status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived'))`
- `active_version_id UUID NULL` (FK → `workflow_versions.id` added after creation)
- `is_enabled BOOLEAN NOT NULL DEFAULT FALSE` *(safe default)*
- `triggers_enabled BOOLEAN NOT NULL DEFAULT FALSE` *(safe default)*
- `requires_approval_for_writes BOOLEAN NOT NULL DEFAULT TRUE`
- `source_template_version_id UUID NULL` (links to Module 6.6 if installed from Marketplace)
- `created_by_user_id TEXT NOT NULL`, `updated_by_user_id TEXT NOT NULL`
- `created_at`, `updated_at`, `archived_at TIMESTAMPTZ NULL`
- Unique: `(tenant_id, slug)` (partial or standard)

**`workflow_versions`** (immutable once `status = 'published'`)
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE RESTRICT`
- `version_number INTEGER NOT NULL CHECK (version_number >= 1)`
- `status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','deprecated'))`
- `schema_version INTEGER NOT NULL DEFAULT 1`
- `definition_json JSONB NOT NULL` (validated DAG nodes/edges/params — no code nodes)
- `input_schema_json JSONB NULL`
- `definition_sha256 CHAR(64) NOT NULL` (`computeCanonicalSha256`)
- `trigger_config_json JSONB NOT NULL DEFAULT '{"type":"manual"}'`
- `created_by_user_id TEXT NOT NULL`, `published_by_user_id TEXT NULL`
- `created_at`, `published_at TIMESTAMPTZ NULL`
- Unique: `(workflow_id, version_number)`

**`workflow_runs`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE RESTRICT`
- `workflow_version_id UUID NOT NULL REFERENCES workflow_versions(id) ON DELETE RESTRICT`
- `trigger_type TEXT NOT NULL CHECK (trigger_type IN ('manual','schedule','event','webhook'))`
- `trigger_event_id TEXT NULL`
- `idempotency_key CHAR(64) NOT NULL`
- `status TEXT NOT NULL CHECK (status IN ('queued','running','awaiting_approval','completed','failed','cancelled','timeout'))`
- `initiated_by_user_id TEXT NOT NULL`, `initiated_by_role TEXT NOT NULL`
- `input_json JSONB NOT NULL DEFAULT '{}'` (redacted/bounded)
- `output_json JSONB NULL` (redacted/bounded)
- `error_code TEXT NULL`, `error_message_redacted TEXT NULL`
- `lease_owner TEXT NULL`, `lease_expires_at TIMESTAMPTZ NULL`
- `max_duration_ms INTEGER NOT NULL DEFAULT 300000`
- `budget_usd_cap NUMERIC(12,6) NULL`, `cost_usd_total NUMERIC(12,6) NOT NULL DEFAULT 0`
- `started_at`, `completed_at`, `created_at`, `updated_at`
- Unique: `(tenant_id, idempotency_key)`
- Index: `(status, lease_expires_at)` (for `SKIP LOCKED` claim & stale recovery), `(tenant_id, workflow_id, created_at DESC)`

**`workflow_node_runs`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `workflow_run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE RESTRICT`
- `node_id TEXT NOT NULL`, `node_type TEXT NOT NULL`
- `attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1)`
- `status TEXT NOT NULL CHECK (status IN ('pending','running','awaiting_approval','completed','failed','skipped','cancelled','timeout'))`
- `input_redacted_json JSONB NULL`, `output_redacted_json JSONB NULL`
- `linked_agent_run_id UUID NULL REFERENCES agent_runs(id) ON DELETE RESTRICT`
- `linked_mcp_execution_id UUID NULL REFERENCES mcp_executions(id) ON DELETE RESTRICT`
- `linked_approval_request_id UUID NULL REFERENCES approval_requests(id) ON DELETE RESTRICT`
- `error_code TEXT NULL`, `error_message_redacted TEXT NULL`
- `latency_ms INTEGER NULL`, `cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0`
- `started_at`, `completed_at`, `created_at`
- Unique: `(workflow_run_id, node_id, attempt)`
- Index: `(tenant_id, workflow_run_id, created_at)`

**`workflow_run_events`** (append-only)
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `workflow_run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE RESTRICT`
- `node_run_id UUID NULL REFERENCES workflow_node_runs(id) ON DELETE RESTRICT`
- `event_type TEXT NOT NULL`, `payload_redacted_json JSONB NOT NULL DEFAULT '{}'`
- `actor_type TEXT NOT NULL CHECK (actor_type IN ('system','human','workflow'))`
- `actor_id TEXT NULL`, `request_id TEXT NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- Trigger: append-only `BEFORE UPDATE OR DELETE`

---

## 4. Planned Migration `0008_phase6_knowledge_rag_v2.sql`

### 4.1 New Tables

**`knowledge_bases`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `slug TEXT NOT NULL`, `name TEXT NOT NULL`, `description TEXT`
- `visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','team','tenant','role_restricted'))`
- `allowed_roles TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`
- `embedding_model TEXT NOT NULL DEFAULT 'gemini-embedding-001'`
- `embedding_dimensions INTEGER NOT NULL DEFAULT 1536 CHECK (embedding_dimensions = 1536)`
- `chunk_size_tokens INTEGER NOT NULL DEFAULT 512 CHECK (chunk_size_tokens BETWEEN 128 AND 2048)`
- `chunk_overlap_tokens INTEGER NOT NULL DEFAULT 64 CHECK (chunk_overlap_tokens >= 0 AND chunk_overlap_tokens < chunk_size_tokens)`
- `retention_days INTEGER NULL CHECK (retention_days IS NULL OR retention_days >= 1)`
- `owner_user_id TEXT NOT NULL`
- `created_at`, `updated_at`, `archived_at TIMESTAMPTZ NULL`
- Unique: `(tenant_id, slug)`

**`knowledge_document_versions`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE RESTRICT`
- `version_number INTEGER NOT NULL CHECK (version_number >= 1)`
- `attachment_id UUID NULL REFERENCES attachments(id) ON DELETE RESTRICT` *(must have `scan_status = 'clean'` before parsing)*
- `sha256 CHAR(64) NOT NULL`
- `mime_type TEXT NOT NULL`, `byte_size BIGINT NOT NULL CHECK (byte_size >= 0)`
- `status TEXT NOT NULL CHECK (status IN ('uploaded','scanning','queued','parsing','chunking','embedding','ready','quarantined','failed','archived'))`
- `chunk_count INTEGER NOT NULL DEFAULT 0`, `injection_warning_count INTEGER NOT NULL DEFAULT 0`
- `error_code TEXT NULL`, `error_message_redacted TEXT NULL`
- `created_by_user_id TEXT NOT NULL`, `created_at`, `indexed_at TIMESTAMPTZ NULL`
- Unique: `(document_id, version_number)`

**`knowledge_ingestion_jobs`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `kb_id UUID NOT NULL REFERENCES knowledge_bases(id) ON DELETE RESTRICT`
- `document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE RESTRICT`
- `version_id UUID NOT NULL REFERENCES knowledge_document_versions(id) ON DELETE RESTRICT`
- `status TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed','cancelled'))`
- `attempt INTEGER NOT NULL DEFAULT 0`, `max_attempts INTEGER NOT NULL DEFAULT 3`
- `lease_owner TEXT NULL`, `lease_expires_at TIMESTAMPTZ NULL`, `next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `last_error_redacted TEXT NULL`
- `created_at`, `updated_at`, `completed_at`
- Index: `(status, next_run_at, lease_expires_at)` (for `SKIP LOCKED` claiming)

**`rag_retrieval_logs`** (append-only telemetry, zero raw chunk dump)
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `user_id TEXT NOT NULL`, `user_role TEXT NOT NULL`
- `request_id TEXT NULL`
- `query_sha256 CHAR(64) NOT NULL` *(privacy-safe hash; optional redacted preview only if tenant enables)*
- `kb_ids UUID[] NOT NULL`
- `semantic_latency_ms INTEGER NULL`, `lexical_latency_ms INTEGER NULL`, `rerank_latency_ms INTEGER NULL`, `total_latency_ms INTEGER NOT NULL`
- `candidate_count INTEGER NOT NULL`, `returned_count INTEGER NOT NULL`
- `top_score REAL NULL`, `insufficient_evidence BOOLEAN NOT NULL DEFAULT FALSE`
- `degraded_mode TEXT NULL CHECK (degraded_mode IS NULL OR degraded_mode = 'lexical_only')`
- `injection_warning_count INTEGER NOT NULL DEFAULT 0`
- `cited_chunk_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[]`
- `feedback_rating SMALLINT NULL CHECK (feedback_rating IS NULL OR feedback_rating IN (-1, 1))`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- Index: `(tenant_id, created_at DESC)`

### 4.2 Additive Extensions to Existing Tables (`0008`)
- **`knowledge_documents`** (add nullable columns first for backfill compatibility, enforce `NOT NULL` only where safe):
  - `kb_id UUID NULL REFERENCES knowledge_bases(id) ON DELETE RESTRICT`
  - `attachment_id UUID NULL REFERENCES attachments(id) ON DELETE RESTRICT`
  - `active_version_id UUID NULL REFERENCES knowledge_document_versions(id) ON DELETE RESTRICT`
  - `content_sha256 CHAR(64) NULL`
  - `visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','team','tenant','role_restricted'))`
  - `allowed_roles TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`
  - `archived_at TIMESTAMPTZ NULL`
  - Index: `(tenant_id, kb_id, archived_at)`
- **`knowledge_chunks`** (preserves existing `embedding vector(1536)` column!):
  - `version_id UUID NULL REFERENCES knowledge_document_versions(id) ON DELETE RESTRICT`
  - `is_active_version BOOLEAN NOT NULL DEFAULT TRUE`
  - `heading_path TEXT NULL`, `page_number INTEGER NULL`, `sheet_range TEXT NULL`
  - `char_start INTEGER NULL`, `char_end INTEGER NULL`, `token_count INTEGER NULL`
  - `injection_warning BOOLEAN NOT NULL DEFAULT FALSE`
  - `archived_at TIMESTAMPTZ NULL`
  - **Vector Index:** `CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw ON knowledge_chunks USING hnsw (embedding vector_cosine_ops) WHERE is_active_version = TRUE AND archived_at IS NULL;` *(if partial HNSW unsupported in target pgvector version, use non-partial HNSW index matching `memories`)*
  - **Lexical FTS Index:** `CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_content_fts ON knowledge_chunks USING gin (to_tsvector('simple', content));`
  - **ACL Lookup Index:** `(tenant_id, document_id, is_active_version)`

---

## 5. Planned Migration `0009_phase6_evaluations.sql`

**`eval_datasets`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`, `name TEXT NOT NULL`, `description TEXT`
- `target_type TEXT NOT NULL CHECK (target_type IN ('model','prompt','rag','agent','workflow'))`
- `dataset_sha256 CHAR(64) NOT NULL`
- `item_count INTEGER NOT NULL DEFAULT 0`
- `created_by_user_id TEXT NOT NULL`, `created_at`, `updated_at`, `archived_at TIMESTAMPTZ NULL`

**`eval_dataset_items`** (immutable per dataset revision)
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `dataset_id UUID NOT NULL REFERENCES eval_datasets(id) ON DELETE RESTRICT`
- `item_index INTEGER NOT NULL`
- `input_json JSONB NOT NULL` (secret/PII-redacted on import)
- `expected_output_json JSONB NULL`
- `expected_citation_doc_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[]`
- `tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`
- `item_sha256 CHAR(64) NOT NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- Unique: `(dataset_id, item_index)`

**`eval_runs`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `dataset_id UUID NOT NULL REFERENCES eval_datasets(id) ON DELETE RESTRICT`
- `dataset_sha256 CHAR(64) NOT NULL`
- `baseline_run_id UUID NULL REFERENCES eval_runs(id) ON DELETE RESTRICT`
- `target_type TEXT NOT NULL`, `target_config_json JSONB NOT NULL`
- `judge_enabled BOOLEAN NOT NULL DEFAULT FALSE`, `judge_model TEXT NULL`, `judge_prompt_version TEXT NULL`
- `status TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed','cancelled','budget_exceeded'))`
- `budget_usd_cap NUMERIC(12,6) NOT NULL`, `cost_usd_total NUMERIC(12,6) NOT NULL DEFAULT 0`
- `token_total INTEGER NOT NULL DEFAULT 0`
- `summary_metrics_json JSONB NULL`, `regression_detected BOOLEAN NOT NULL DEFAULT FALSE`
- `lease_owner TEXT NULL`, `lease_expires_at TIMESTAMPTZ NULL`
- `created_by_user_id TEXT NOT NULL`, `started_at`, `completed_at`, `created_at`

**`eval_results`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `eval_run_id UUID NOT NULL REFERENCES eval_runs(id) ON DELETE RESTRICT`
- `dataset_item_id UUID NOT NULL REFERENCES eval_dataset_items(id) ON DELETE RESTRICT`
- `output_redacted_json JSONB NULL`
- `metrics_json JSONB NOT NULL` (`exact_match`, `recall_at_k`, `mrr`, `ndcg_at_k`, `groundedness`, `relevance`, `hallucination_flag`, etc.)
- `latency_ms INTEGER NULL`, `tokens_used INTEGER NOT NULL DEFAULT 0`, `cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0`
- `status TEXT NOT NULL CHECK (status IN ('passed','failed','error','skipped_budget'))`
- `error_redacted TEXT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- Unique: `(eval_run_id, dataset_item_id)`

---

## 6. Planned Migration `0010_phase6_marketplace_analytics.sql`

### 6.1 Module 6.6 — Automation Marketplace

**`marketplace_templates`**
- `id UUID PK`, `tenant_id TEXT NULL` *(NULL = `platform_curated` global read-only template)*
- `slug TEXT NOT NULL`, `name TEXT NOT NULL`, `summary TEXT NOT NULL`, `category TEXT NOT NULL`
- `source TEXT NOT NULL CHECK (source IN ('internal','platform_curated','imported'))`
- `status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','disabled','archived'))`
- `source_verified BOOLEAN NOT NULL DEFAULT FALSE` *(always `false` on import)*
- `is_enabled BOOLEAN NOT NULL DEFAULT FALSE` *(default disabled)*
- `active_version_id UUID NULL`
- `created_by_user_id TEXT NOT NULL`, `created_at`, `updated_at`, `archived_at TIMESTAMPTZ NULL`
- Unique: `(COALESCE(tenant_id, '__platform__'), slug)` via unique expression index

**`marketplace_template_versions`** (immutable)
- `id UUID PK`, `template_id UUID NOT NULL REFERENCES marketplace_templates(id) ON DELETE RESTRICT`
- `version_semver TEXT NOT NULL`
- `manifest_json JSONB NOT NULL` (declarative DAG + param schema; **zero secrets/credentials/user IDs**)
- `required_mcp_tools TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`
- `required_roles TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`
- `embedding_dimensions_required INTEGER NULL CHECK (embedding_dimensions_required IS NULL OR embedding_dimensions_required = 1536)`
- `package_sha256 CHAR(64) NOT NULL` (`computeCanonicalSha256`)
- `security_scan_status TEXT NOT NULL CHECK (security_scan_status IN ('pending','passed','rejected'))`
- `security_findings_json JSONB NOT NULL DEFAULT '[]'`
- `published_by_user_id TEXT NULL`, `created_at`, `published_at TIMESTAMPTZ NULL`
- Unique: `(template_id, version_semver)`

**`marketplace_installations`**
- `id UUID PK`, `tenant_id TEXT NOT NULL`
- `template_id UUID NOT NULL REFERENCES marketplace_templates(id) ON DELETE RESTRICT`
- `template_version_id UUID NOT NULL REFERENCES marketplace_template_versions(id) ON DELETE RESTRICT`
- `installed_workflow_id UUID NULL REFERENCES workflows(id) ON DELETE RESTRICT`
- `parameter_bindings_json JSONB NOT NULL DEFAULT '{}'` *(no raw secret values — vault ref IDs only)*
- `status TEXT NOT NULL DEFAULT 'draft_disabled' CHECK (status IN ('draft_disabled','active','disabled','uninstalled'))`
- `installed_by_user_id TEXT NOT NULL`, `created_at`, `updated_at`

### 6.2 Module 6.7 — Enterprise Analytics (Optional Rollups & Indexes)

- **Primary source:** Indexed read-only queries directly over `workflow_runs`, `workflow_node_runs`, `agent_runs`, `agent_usage_ledger`, `usage_events`, `routing_logs`, `mcp_executions`, `knowledge_ingestion_jobs`, `rag_retrieval_logs`, `eval_runs`, `approval_requests`, `mcp_approvals`, `approval_escalations`.
- **Optional additive rollup table (`analytics_hourly_rollups`)** (created in `0010` or deferred until load testing justifies it):
  - `tenant_id TEXT NOT NULL`, `bucket_hour TIMESTAMPTZ NOT NULL`, `metric_domain TEXT NOT NULL`, `dimension_key TEXT NOT NULL`, `metrics_json JSONB NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
  - Primary Key: `(tenant_id, bucket_hour, metric_domain, dimension_key)`
- **Unified Cost View (`v_unified_ai_usage`)**:
  - Combines `usage_events` and `agent_usage_ledger` with explicit `ledger_source` tag (`'usage_events' | 'agent_usage_ledger'`) and deduplication predicate so Phase 6 Analytics resolves Backlog #9 without mutating existing Phase 2/5 tables.

---

## 7. Data Retention, Archival & DSAR Deletion Policy

- **Soft-delete first:** Deleting a workflow, KB, document, dataset, or template sets `archived_at = NOW()` and flips `is_enabled = FALSE` so historical `audit_logs`, `workflow_runs`, `eval_runs`, and citations remain valid (`ON DELETE RESTRICT`).
- **Retention enforcement:**
  - `knowledge_bases.retention_days`: leased sweep archives expired documents and marks inactive chunks `archived_at = NOW()` (dropping them from RAG retrieval immediately).
  - `rag_retrieval_logs`: query hash stored instead of raw PII query by default; retention sweep allowed on non-audit telemetry rows per tenant policy (default 90 days).
  - **Immutable compliance tables** (`audit_logs`, `workflow_run_events`, `approval_review_comments`, `approval_escalations`, `mcp_execution_events`, `agent_run_events`): never mutated or row-deleted by user-facing APIs.
- **DSAR / Right to Erasure:** Purge/anonymize user PII from `knowledge_documents` (content & active/historical chunks upon verified `SUPER_ADMIN` legal purge job outside normal app triggers) while keeping anonymized audit hashes (`[REDACTED_DSAR]`).

---

## 8. Verification Plan (When Implementation Begins)

- Schema parity check: Drizzle `schema.ts` vs SQL `0000`–`0010` (must report 0 `drizzleOnly`, only `schema_migrations` in `sqlOnly`).
- Live PostgreSQL 16 + `pgvector` validation (HNSW cosine index, `to_tsvector('simple', ...)` GIN index, `ON DELETE RESTRICT` `23503`, immutability triggers, `FOR UPDATE SKIP LOCKED` lease contention) remains **`BLOCKED`** until staging database provisioning is approved.
