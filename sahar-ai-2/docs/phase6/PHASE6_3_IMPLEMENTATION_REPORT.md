# SAHAR AI 2.0 — Sub-Phase 6.3 Implementation Report

**Sub-Phase:** `6.3` — RAG 2.0 (Advanced Retrieval & Grounded Answer Engine)  
**Date:** 2026-12-24  
**Project Root:** `/sahar-ai-2/`  
**Verdict:** **`CONDITIONAL PASS`** (isolated code, offline/mock verification complete; live PostgreSQL/pgvector, Redis, GCS, ClamAV, and Gemini Embedding/LLM APIs remain untested)  
**Phase 3 Live Acceptance:** **`BLOCKED`** (unchanged)  
**Deferred Sub-Phases:** `6.1` (Workflows), `6.4` (Evaluations), `6.6` (Marketplace), `6.7` (Analytics) — **NOT started**

---

## 1. Architecture Summary

Sub-Phase 6.3 implements a **Layer L2** RAG 2.0 Engine (`services/rag/`) with zero reverse imports from `agents/`, `approvals/`, or routes (`100` TS files, `0` cycles). It implements the L0 `RagSearchPort` contract from `@sahar-ai/contracts` and reuses existing Phase 2–6.2 infrastructure:
- **ACL Pre-Filter (`RagQueryPlanner`)**: Resolves tenant scope and authorized KB IDs strictly **before** any vector or lexical query executes. Explicit unauthorized `kbIds` fail closed (`403`) with mandatory `rag.access_denied` audit events. Document visibility (`private`, `team`, `tenant`, `role_restricted`) is enforced prior to ranking.
- **Dual-Mode Hybrid Retrieval (`HybridRetriever`)**:
  - **`postgres_pgvector` backend** (when PostgreSQL is configured): Executes parameterized SQL combining `pgvector` HNSW cosine distance (`<=>`) and PostgreSQL `simple` GIN full-text search (`to_tsvector('simple', kc.content) @@ plainto_tsquery('simple', ...)` + `ts_rank_cd`) with inline ACL, active-version, and non-archived filters.
  - **`dev_memory_simulation` backend** (explicitly tagged; non-strict dev/test ONLY when PostgreSQL is unconfigured): Runs cosine similarity + Unicode multilingual (UZ/RU/EN) lexical overlap scoring over `KnowledgeStore.getActiveSearchableChunksForKbs(...)`. **Never claimed as real `pgvector` execution.**
  - **Strict mode fail-closed**: When `strictMode` is enabled without PostgreSQL, retrieval immediately fails closed with `503`.
- **Reciprocal Rank Fusion & Deduplication**: Deterministic RRF fusion (`rrfK = 60`, configurable weights, stable tie-breaking), deduplication by `chunkId` and `contentSha256`, cooperative `AbortSignal` cancellation.
- **Embedding Safeguards**: Enforces `validateEmbeddingVector(vec, 1536)` (`502 EMBEDDING_DIMENSION_MISMATCH`), meters embedding token consumption to `usage_events` (`modality: 'embedding'`), and fails closed (`503`) on outage when `strictMode || mode === 'semantic' || requireSemantic`; otherwise returns explicit `degradedMode: 'lexical_only'`.
- **Deterministic Reranker (`DeterministicRagReranker`)**: Pluggable `RagReranker` interface combining normalized RRF, exact phrase, title/heading matches, hybrid bonus, and prompt-injection penalty with deterministic tie-breaking.
- **Context Assembly & Fencing (`assembleRagContext`)**: Enforces `minScore`, `topK`, and `tokenBudget` (via `estimateTokenCount`), re-runs defense-in-depth `scanChunkForPromptInjection`, wraps every chunk with `fenceUntrustedKnowledgeContent`, assigns deterministic `[cite:1]..[cite:N]` handles, and flags `insufficientEvidence`.
- **Grounded Generation (`GroundedGenerator`)**: Skips LLM calls completely when `insufficientEvidence` is true, separates system policy instructions from `<untrusted_knowledge_data>`, supports `strict` and `labeled_inference` (`[INFERENCE]`) modes, sanitizes/rejects fabricated or out-of-range `[cite:N]` references, and routes generation via Phase 2 `ModelRouterService.generateWithFallback` + `UsageTrackerService` (or injectable `RagModelCaller` in offline tests).
- **Privacy-Safe Telemetry (`RagTelemetryStore`)**: Persists tenant RAG config (`rag_tenant_configs`) and retrieval logs (`rag_retrieval_logs`) storing **only** `query_sha256` (zero raw query text, chunks, PII, or secrets). Supports one-time feedback rating (`-1 | 1`, `409` on duplicate).
- **Idempotency & Audit**: Reuses `KnowledgeIdempotencyStore` (`X-Idempotent-Replay: true`, `409 IDEMPOTENCY_CONFLICT`) and `KnowledgeAuditService` (fail-closed mandatory audit writes, `503` on sink failure).

---

## 2. Files Added & Updated

### Contracts (`@sahar-ai/contracts`)
- Updated `packages/contracts/src/phase6.ts` and `packages/contracts/src/index.ts`: added `RAG_ANSWER_MODES`, `RAG_RETRIEVAL_METHODS`, `RAG_BACKENDS`, `RagExtendedCitation`, `RagRetrievedChunk`, `RagTimingMetrics`, `RagDiagnostics`, `RagSearchResponse`, `RagContextResponse`, `RagQueryResponse`, `RagCitationResolution`, `RagConfigRecord`, `RagRetrievalLogRecord`, and `RagCursorPage`.

### Database (Forward-Only, **NOT Applied**)
- Created `services/api/src/db/migrations/0009_phase6_rag_v2.sql` (`7517` bytes):
  - Adds composite active-version ACL index `idx_knowledge_chunks_rag_active` on `knowledge_chunks(tenant_id, document_id, version_id) WHERE is_active_version = TRUE AND archived_at IS NULL` (reusing migration `0008`'s HNSW cosine 1536 and `simple` GIN FTS indexes, with pgvector compatibility notes).
  - Creates `rag_tenant_configs` with strict `CHECK` constraints for tenant defaults.
  - Creates `rag_retrieval_logs` storing `query_sha256` only, protected by `prevent_rag_retrieval_log_mutation()` and trigger `trg_rag_retrieval_logs_immutable` allowing only one-time `feedback_rating` transition from `NULL` to `-1 | 1`.
- Updated `services/api/src/db/schema.ts` to match migration `0009` (`44` SQL vs `43` Drizzle, `SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`).
- Historical migrations `0000`–`0008` remain **byte-for-byte untouched** (`12926, 2600, 6687, 2465, 13830, 13284, 6446, 8970, 13240`).

### Minimal Additive Knowledge Helpers
- `services/api/src/services/knowledge/store.ts`: exported `KnowledgeSearchableChunk`, added read-only `getActiveSearchableChunksForKbs(...)` (dev/test simulation helper verifying active version, unarchived KB/doc/version/chunk, `status IN ('indexed','ready')`, never exposes `storageUri`) and `resolveAuthorizedChunk(...)` (dual PG + dev-memory authorized citation excerpt lookup).
- `services/api/src/services/knowledge/index.ts`: re-exported `KnowledgeSearchableChunk`, `KnowledgeAuditService`, `KnowledgeIdempotencyStore`, `KnowledgeBaseRegistry`, and `KnowledgeStore`.

### Layer L2 Services (`services/api/src/services/rag/`)
- `queryPlanner.ts` — Unicode UZ/RU/EN normalization, `querySha256`, document visibility check, fail-closed ACL pre-filter.
- `hybridRetriever.ts` — dual-mode pgvector + FTS (`simple`) retriever, RRF fusion, dedupe, embedding dim validation, usage metering, strict vs `lexical_only` degradation, cooperative cancel.
- `reranker.ts` — pluggable `RagReranker` + `DeterministicRagReranker`.
- `contextAssembler.ts` — token-budgeted context assembly, live injection re-scan, untrusted fencing, deterministic `[cite:N]` handles, `insufficientEvidence`.
- `groundedGenerator.ts` — citation validator/sanitizer, strict vs `labeled_inference`, Phase 2 `ModelRouterService` + `UsageTrackerService` integration.
- `telemetry.ts` — tenant config store, privacy-safe `query_sha256` retrieval logs, one-time feedback, cursor pagination.
- `ragService.ts` — L0 `RagSearchPort` implementation + 14-step orchestrated RAG pipeline.
- `index.ts` — `createRagEngine()` bundle factory and exports.

### HTTP API (`services/api/src/routes/rag.ts`, `app.ts`)
Mounted at `/api/v1/rag` (`requireAuth`, `resolveTenantScope` + `authz.super_admin_tenant_override` audit, Zod validation, `withRequestAbort`, `Idempotency-Key` replay/`409`):
- `POST /search` — retrieval-only hybrid search + diagnostics.
- `POST /context` — fenced, budgeted prompt context + citations.
- `POST /query` — grounded answer generation + citations + diagnostics.
- `GET /citations/:chunkId` — authorized verified source excerpt lookup.
- `GET /config`, `PUT /config` (`SUPER_ADMIN`/`ADMIN` + `requireHumanOperator`).
- `POST /feedback` — one-time thumbs up/down feedback on `retrievalLogId`.
- `GET /logs` (`SUPER_ADMIN`/`ADMIN`/`ANALYST`) — cursor-paginated privacy-safe logs (`querySha256` only).

### Frontend (`apps/web/src/components/RagWorkspace.tsx`)
- Code-split via **`React.lazy`** + `<Suspense>` in `apps/web/src/App.tsx` with `ragNav` translations (`uz`, `ru`, `en`) in `apps/web/src/i18n/translations.ts`.
- KB multi-select, query/mode/topK/requireSemantic controls, stop/cancel button, visually separated AI Grounded Answer vs Retrieved Source Evidence panels, clickable `[cite:N]` badges opening the verified Source Excerpt viewer (`GET /api/v1/rag/citations/:chunkId`), `[INFERENCE]` chip, insufficient-evidence and degraded-mode banners, one-time thumbs up/down feedback, admin Diagnostics & Logs tab (`querySha256` only), and `previewMode`/loading/error states. Zero `dangerouslySetInnerHTML`, zero inline styles.

### Tests
- Created `services/api/tests/phase6_3_rag.test.ts` (10 suites) and registered in `services/api/package.json`.
- Covers cross-tenant isolation & explicit unauthorized KB denial, ACL pre-filter & document visibility, inactive-version/archived exclusion, semantic + multilingual (UZ/RU/EN) lexical + RRF fusion + chunk-level `contentSha256` dedupe, deterministic reranker tie-breaking & injection demotion, citation integrity + invalid citation stripping + fencing + labeled inference, insufficient evidence skipping LLM + token budget bounds, embedding outage (fail-closed `503` vs degraded `lexical_only`) + dim mismatch (`502`) + provider failure (`503`) + cancellation + audit failure (`503`) + idempotency replay/`409`, RBAC on `/logs` & `/config` + privacy-safe `querySha256` logs + one-time feedback (`409` duplicate), strict staging startup rejection + `createRagEngine({ strictMode: true })` `503` + migration `0009` integrity.

---

## 3. Verification Results

| Check | Result |
|---|---|
| `npm --prefix sahar-ai-2 run typecheck` | **PASS** (0 errors across `contracts`, `api`, `web`) |
| `npm --prefix sahar-ai-2 run build` | **PASS** (`RagWorkspace-B3fEMe2L.js` **51.92 kB** / gzip **8.12 kB**; `ApprovalInbox-BhjKEvq7.js` **57.74 kB** / gzip **8.98 kB**; `KnowledgeBaseCenter-Cj_Vb7Pq.js` **68.64 kB** / gzip **10.11 kB**; `index-Dgo6YyjT.js` **848.31 kB** / gzip **204.90 kB**) |
| `npm --prefix sahar-ai-2 --workspace @sahar-ai/api test` | **121 / 121 PASS** (`111` prior + `10` new Phase 6.3 suites; `0` fail, `0` skipped) |
| `node sahar-ai-2/scripts/staging/check-security-isolation.mjs` | **5 / 5 PASS (clean)** |
| Circular dependency scan (`services/api/src/`) | **`100` files, `0` cycles** |
| Secret scan (`services/api/src/`) | **`0` hits** |
| Migrations `0000`–`0008` immutability | **EXACT MATCH** (`0000`–`0008` byte sizes untouched; `0009` unapplied) |
| SQL vs Drizzle table parity | **`44` SQL / `43` Drizzle** (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`) |

---

## 4. Explicit Limitations & Remaining Live Gates

- **In-memory vs `pgvector` disclosure**: Offline tests exercise the explicitly tagged `dev_memory_simulation` backend using deterministic mock embeddings (`TopicMockEmbeddingProvider`, zero paid calls). Real PostgreSQL `pgvector` HNSW cosine (`<=>`) and `simple` GIN FTS (`ts_rank_cd`) SQL execution require live staging verification.
- **Untested live cloud dependencies**: PostgreSQL/pgvector, Redis TLS, GCS attachments bucket, ClamAV (`clamd`), Gemini embedding API (`gemini-embedding-001`), and live LLM providers via `ModelRouterService`.
- **Migration `0009_phase6_rag_v2.sql`**: Written and parity-verified only — **NOT applied** to any database.
- **Phase 3 Live Acceptance**: Remains **`BLOCKED`** pending live infrastructure verification.
- **Verdict**: **`CONDITIONAL PASS`**.
