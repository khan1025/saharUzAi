# SAHAR AI 2.0 — Sub-Phase 6.2 Implementation Report

**Sub-Phase:** `6.2` — Knowledge Base Engine  
**Date:** 2026-12-22  
**Project Root:** `/sahar-ai-2/`  
**Verdict:** **`CONDITIONAL PASS`** (isolated code, offline/mock verification complete; live PostgreSQL/pgvector, Redis, GCS, ClamAV, and Gemini Embedding API remain untested)  
**Phase 3 Live Acceptance:** **`BLOCKED`** (unchanged)  
**Deferred Sub-Phases:** `6.3` (RAG 2.0), `6.1` (Workflows), `6.4` (Evaluations), `6.6` (Marketplace), `6.7` (Analytics) — **NOT started**

---

## 1. Architecture Summary

Sub-Phase 6.2 adds a **Layer L2** Knowledge Base Engine (`services/knowledge/`) with zero reverse imports from `agents/` or `approvals/` (`91` TS files, `0` cycles). It reuses existing Phase 2/3 infrastructure:
- **Attachment & Malware Gate (`AttachmentSecurityService`)**: Only files with `scanStatus === 'clean'` owned by the authenticated actor may enter knowledge ingestion (`422 ATTACHMENT_NOT_CLEAN` otherwise).
- **Embeddings (`EmbeddingProvider` / `GeminiEmbeddingProvider`)**: Locked to `gemini-embedding-001` at exactly **`1536`** dimensions with L2 normalization via `validateEmbeddingVector`. Fails closed (`EMBEDDING_PROVIDER_NOT_CONFIGURED` / `EMBEDDING_DIMENSION_MISMATCH`) — **zero fake or random vectors**.
- **Usage Metering (`UsageTrackerService`)**: Records embedding token consumption to `usage_events` with `modality: 'embedding'` and deterministic idempotency keys.
- **Audit & Redaction (`KnowledgeAuditService` + `redactMcpSecrets`)**: Fail-closed mandatory audit writes to `audit_logs` (`503` on audit sink failure).
- **Idempotency (`KnowledgeIdempotencyStore`)**: Canonical SHA-256 `Idempotency-Key` replay (`X-Idempotent-Replay: true`) and `409 IDEMPOTENCY_CONFLICT` using `node-redis` v5 `{ EX: ttl }` syntax.

---

## 2. Files Added & Updated

### Contracts (`@sahar-ai/contracts`)
- Updated `packages/contracts/src/phase6.ts` and `packages/contracts/src/index.ts`: added `KNOWLEDGE_DOCUMENT_STATUSES`, `KNOWLEDGE_INGESTION_JOB_STATUSES`, `KNOWLEDGE_MEMBERSHIP_SUBJECT_TYPES`, `KNOWLEDGE_MEMBERSHIP_LEVELS`, `KNOWLEDGE_SUPPORTED_MIME_TYPES`, and all Knowledge Base DTO interfaces.

### Database (Forward-Only, **NOT Applied**)
- Created `services/api/src/db/migrations/0008_phase6_knowledge_engine.sql` (`13240` bytes):
  - Creates `knowledge_bases`, `knowledge_base_memberships`, `knowledge_document_versions`, and `knowledge_ingestion_jobs`.
  - Extends `knowledge_documents` (tenant, KB, attachment, `active_version_id`, `content_sha256`, visibility, allowed roles, embedding model/dims `CHECK (= 1536)`, metadata, `updated_at`, `archived_at`).
  - Extends `knowledge_chunks` with versioning metadata, offsets, token counts, prompt-injection flags, replaces the legacy global `(document_id, chunk_index)` unique index with partial version-aware unique indexes (`uq_knowledge_chunks_ver_idx`, `uq_knowledge_chunks_legacy_doc_idx`), and adds `idx_knowledge_chunks_content_fts` (GIN `to_tsvector('simple', content)`) and `idx_knowledge_chunks_embedding_hnsw` (partial `WHERE embedding IS NOT NULL`).
  - Strictly excludes `rag_retrieval_logs` (deferred to Sub-Phase `6.3`).
- Updated `services/api/src/db/schema.ts` to match migration `0008` (`42` SQL vs `41` Drizzle, `SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`).
- Historical migrations `0000`–`0006` and `0007` remain **byte-for-byte untouched**.

### Minimal Additive L1 Extensions
- `services/api/src/services/storage/objectStorage.ts`: added `text/markdown` and `application/json` to `ALLOWED_ATTACHMENT_MIMES` and `validateMagicBytes`.
- `services/api/src/services/usage/usageTracker.ts`: added optional `modality` parameter to `record()` (defaults to `'chat'`).

### Layer L2 Services (`services/api/src/services/knowledge/`)
- `audit.ts` — `KnowledgeAuditService` (fail-closed `audit_logs` writer with secret redaction).
- `idempotency.ts` — `KnowledgeIdempotencyStore` (`node-redis` v5 `{ EX }` + dev map fallback in non-strict mode).
- `injectionScanner.ts` — deterministic prompt-injection detection (`injectionWarning`, `injectionPatterns`) + `fenceUntrustedKnowledgeContent`.
- `parser.ts` — bounded safe text extraction for `text/plain`, `text/markdown`, `application/json`, `text/csv`, pure-Node XXE-free zip-bomb-bounded DOCX/XLSX, and readable-stream PDF (returns explicit `422 PARSE_FAILED` for encrypted or scanned/image-only PDFs).
- `chunker.ts` — deterministic structure-aware chunker (`headingPath`, `pageNumber`, `sheetRange`, `charStart`, `charEnd`, `tokenCount`, per-chunk SHA-256, max 2000 chunks).
- `store.ts` — dual-mode `KnowledgeStore` (PostgreSQL Drizzle transactions + `FOR UPDATE SKIP LOCKED` job leasing in PG mode; fail-closed `503` in strict mode; atomic snapshot rollback in dev/test mode).
- `kbRegistry.ts` — tenant-isolated KB CRUD, archive, ACL resolution, and user/role membership management.
- `documentService.ts` — scan-gated document registration, version history, metadata updates, soft-archive, and retention sweeps.
- `ingestionWorker.ts` — leased 10-step ingestion worker with SHA-256 dedupe, retries/backoff, embedding validation, usage metering, and atomic `active_version_id` swap (preserving prior active version on failure).
- `index.ts` — `createKnowledgeEngine()` bundle factory.

### HTTP API (`services/api/src/routes/knowledge.ts`, `app.ts`)
Mounted at `/api/v1/knowledge` (`1mb` JSON limit; file uploads go through `/api/v1/attachments`):
- `GET/POST /bases`, `GET/PATCH/DELETE /bases/:kbId`, `POST /bases/:kbId/retention-sweep`
- `GET/PUT /bases/:kbId/memberships`, `DELETE /bases/:kbId/memberships/:membershipId`
- `GET/POST /bases/:kbId/documents`
- `GET/PATCH/DELETE /documents/:docId`, `GET/POST /documents/:docId/versions`, `GET /documents/:docId/chunks`, `POST /documents/:docId/reindex`
- `GET /jobs`, `GET /jobs/:jobId`, `POST /jobs/:jobId/process`, `POST /jobs/:jobId/retry`

### Frontend (`apps/web/src/components/KnowledgeBaseCenter.tsx`)
- Code-split via **`React.lazy`** + `<Suspense>` in `apps/web/src/App.tsx`.
- Added `knowledgeNav` translations (`uz`, `ru`, `en`) in `apps/web/src/i18n/translations.ts`.
- Covers KB Overview, Detail & Stats, Document Library (search/filter), Upload & Register (`contentBase64` → `/api/v1/attachments` → `/api/v1/knowledge/bases/:kbId/documents`), Ingestion Queue & Retry, Version History & Chunk Inspector (with `injectionWarning` badges), Access & Memberships, and Retention/Archive.
- Includes loading, empty, error, permission-denied, and `previewMode` states; never marks documents `indexed` before the backend confirms indexing completed.

### Tests
- Created `services/api/tests/phase6_2_knowledge.test.ts` (10 comprehensive suites covering KB ACLs, tenant isolation, agent-actor blocks, `X-Tenant-Id` spoof rejection, cross-tenant attachment denial, quarantined scan rejection, invalid MIME/EICAR blocking, end-to-end ingestion, SHA-256 dedupe, deterministic chunking, prompt-injection flagging & fencing, version preservation on embedding outage & dimension mismatch, unconfigured embedding provider fail-closed, DB tx rollback, storage read failure, mandatory audit failure `503`, `Idempotency-Key` replay/`409`, DOCX/XLSX/XXE/PDF parsing, retention sweep, migration `0008` integrity, and lazy frontend wiring).
- Registered in `services/api/package.json`.

---

## 3. Verification Results

| Check | Result |
|---|---|
| `npm --prefix sahar-ai-2 run typecheck` | **PASS** (0 errors across `contracts`, `api`, `web`) |
| `npm --prefix sahar-ai-2 run build` | **PASS** (`KnowledgeBaseCenter-CJkd39Iv.js` **68.64 kB** / gzip **10.11 kB**; `ApprovalInbox-p0_3_qX7.js` **57.74 kB** / gzip **8.98 kB**; `index-DX6R5V9W.js` **846.44 kB** / gzip **204.72 kB**) |
| `npm --prefix sahar-ai-2 --workspace @sahar-ai/api test` | **111 / 111 PASS** (0 fail, 0 skipped; includes 101 prior + 10 new 6.2 suites) |
| `check-security-isolation.mjs` | **5 / 5 PASS (clean)** |
| Circular dependency scan (`services/api/src/`) | **91 files, 0 cycles** |
| Secret scan (`src/` & prod `dist/`) | **0 hits** (4 test-only dummy redaction fixtures remain in `services/api/dist/tests/`) |
| Migration immutability (`0000`–`0007`) | **Untouched** (`12926, 2600, 6687, 2465, 13830, 13284, 6446, 8970` bytes) |
| Migration `0008` status | Present (`13240` bytes), **NOT applied** |
| SQL vs Drizzle table parity | **42 SQL / 41 Drizzle** (`SQL_ONLY: ["schema_migrations"]`, `DRIZZLE_ONLY: []`) |

---

## 4. Known Limitations & Rollback

- **Not yet verified against live infrastructure**: PostgreSQL + `pgvector` HNSW/GIN execution, Redis idempotency, GCS private bucket reads, ClamAV `clamd` scanning, and live Gemini Embedding API calls have not been exercised (all tests used isolated local fakes / deterministic offline mock embeddings).
- **PDF & Office parsing**: Pure-Node extraction handles text-based PDFs and simple OOXML DOCX/XLSX cleanly; scanned/image-only PDFs or encrypted documents return explicit `422 PARSE_FAILED` (OCR is out of scope for 6.2).
- **Main bundle size**: Pre-existing Vite `>500 kB` chunk warning remains on `index-DX6R5V9W.js`; `KnowledgeBaseCenter` is cleanly code-split into its own lazy chunk.
- **Rollback**: Unmount `/api/v1/knowledge` in `app.ts` and remove the `knowledge` sidebar view in `App.tsx`; additive migration `0008` has not been applied and leaves Phases 0–5 and 6.5 unaffected.
