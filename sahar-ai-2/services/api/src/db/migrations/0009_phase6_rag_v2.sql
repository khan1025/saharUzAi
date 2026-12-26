-- ============================================================================
-- Migration 0009: SAHAR AI 2.0 Sub-Phase 6.3 — RAG 2.0 Retrieval & Grounding
-- Forward-only, additive migration. Does NOT modify migrations 0000-0008.
-- NOT applied automatically; requires approved staging/production rollout.
--
-- Scope:
--   1. Adds composite ACL-friendly active-chunk lookup index on knowledge_chunks.
--      (pgvector HNSW cosine index `idx_knowledge_chunks_embedding_hnsw` and
--       GIN simple FTS index `idx_knowledge_chunks_content_fts` already exist
--       from migration 0008 — reused without duplication.)
--   2. Creates `rag_tenant_configs` for tenant-scoped retrieval/RRF defaults.
--   3. Creates `rag_retrieval_logs` (privacy-safe `query_sha256` only — zero raw
--      prompts, chunks, secrets, or PII) with append-only protection allowing
--      only a one-time `feedback_rating` transition from NULL to (-1 | 1).
--
-- pgvector Compatibility Notes:
--   - `knowledge_chunks.embedding` is `vector(1536)` (gemini-embedding-001).
--   - `idx_knowledge_chunks_embedding_hnsw` in 0008 uses `vector_cosine_ops`
--     with partial predicate `WHERE embedding IS NOT NULL`.
--   - On pgvector >= 0.5.0 HNSW supports partial predicates cleanly; if a
--     future target engine rejects partial HNSW, rebuild non-partial matching
--     `memories` without touching historical migration 0008.
--   - FTS uses PostgreSQL built-in `'simple'` dictionary (`to_tsvector('simple', content)`)
--     to avoid corrupting Uzbek/Russian tokens with English-only stemming.
-- ============================================================================

-- ── 1. Composite Active-Version ACL Lookup Index on knowledge_chunks ────────
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_rag_active
  ON knowledge_chunks(tenant_id, document_id, version_id)
  WHERE is_active_version = TRUE AND archived_at IS NULL;

-- ── 2. Tenant-Scoped RAG 2.0 Configuration ──────────────────────────────────
CREATE TABLE IF NOT EXISTS rag_tenant_configs (
  tenant_id           TEXT PRIMARY KEY,
  default_top_k       INTEGER NOT NULL DEFAULT 6,
  min_score           REAL NOT NULL DEFAULT 0.01,
  max_context_tokens  INTEGER NOT NULL DEFAULT 2000,
  default_answer_mode TEXT NOT NULL DEFAULT 'strict',
  rrf_k               INTEGER NOT NULL DEFAULT 60,
  semantic_weight     REAL NOT NULL DEFAULT 1.0,
  lexical_weight      REAL NOT NULL DEFAULT 1.0,
  require_semantic    BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by_user_id  TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT rag_cfg_top_k_check CHECK (default_top_k BETWEEN 1 AND 20),
  CONSTRAINT rag_cfg_min_score_check CHECK (min_score >= 0 AND min_score <= 1),
  CONSTRAINT rag_cfg_max_tokens_check CHECK (max_context_tokens BETWEEN 256 AND 12000),
  CONSTRAINT rag_cfg_answer_mode_check CHECK (default_answer_mode IN ('strict', 'labeled_inference')),
  CONSTRAINT rag_cfg_rrf_k_check CHECK (rrf_k BETWEEN 1 AND 200),
  CONSTRAINT rag_cfg_weights_check CHECK (semantic_weight >= 0 AND lexical_weight >= 0 AND (semantic_weight + lexical_weight) > 0)
);

-- ── 3. Privacy-Safe RAG Retrieval Logs (Append-Only + One-Time Feedback) ────
CREATE TABLE IF NOT EXISTS rag_retrieval_logs (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              TEXT NOT NULL,
  user_id                TEXT NOT NULL,
  user_role              TEXT NOT NULL,
  request_id             TEXT,
  query_sha256           CHAR(64) NOT NULL,
  kb_ids                 UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  mode                   TEXT NOT NULL DEFAULT 'hybrid',
  answer_mode            TEXT,
  backend                TEXT NOT NULL DEFAULT 'postgres_pgvector',
  semantic_count         INTEGER NOT NULL DEFAULT 0,
  lexical_count          INTEGER NOT NULL DEFAULT 0,
  rrf_count              INTEGER NOT NULL DEFAULT 0,
  returned_count         INTEGER NOT NULL DEFAULT 0,
  semantic_latency_ms    INTEGER,
  lexical_latency_ms     INTEGER,
  rerank_latency_ms      INTEGER,
  total_latency_ms       INTEGER NOT NULL DEFAULT 0,
  context_token_estimate INTEGER NOT NULL DEFAULT 0,
  provider_slug          TEXT,
  model_id               TEXT,
  citation_count         INTEGER NOT NULL DEFAULT 0,
  top_score              REAL,
  insufficient_evidence  BOOLEAN NOT NULL DEFAULT FALSE,
  degraded_mode          TEXT,
  injection_warning_count INTEGER NOT NULL DEFAULT 0,
  cited_chunk_ids        UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  failure_category       TEXT,
  feedback_rating        SMALLINT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT rag_logs_mode_check CHECK (mode IN ('hybrid', 'semantic', 'lexical')),
  CONSTRAINT rag_logs_answer_mode_check CHECK (answer_mode IS NULL OR answer_mode IN ('strict', 'labeled_inference')),
  CONSTRAINT rag_logs_backend_check CHECK (backend IN ('postgres_pgvector', 'dev_memory_simulation')),
  CONSTRAINT rag_logs_counts_check CHECK (
    semantic_count >= 0 AND lexical_count >= 0 AND rrf_count >= 0 AND
    returned_count >= 0 AND citation_count >= 0 AND injection_warning_count >= 0 AND
    context_token_estimate >= 0 AND total_latency_ms >= 0
  ),
  CONSTRAINT rag_logs_degraded_check CHECK (degraded_mode IS NULL OR degraded_mode = 'lexical_only'),
  CONSTRAINT rag_logs_feedback_check CHECK (feedback_rating IS NULL OR feedback_rating IN (-1, 1)),
  CONSTRAINT rag_logs_query_sha_len_check CHECK (char_length(query_sha256) = 64)
);

CREATE INDEX IF NOT EXISTS idx_rag_retrieval_logs_tenant_created
  ON rag_retrieval_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rag_retrieval_logs_tenant_insufficient
  ON rag_retrieval_logs(tenant_id, insufficient_evidence, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rag_retrieval_logs_tenant_user
  ON rag_retrieval_logs(tenant_id, user_id, created_at DESC);

-- Prevent DELETE and arbitrary UPDATE while allowing one-time feedback_rating
CREATE OR REPLACE FUNCTION prevent_rag_retrieval_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'rag_retrieval_logs is append-only; DELETE is forbidden';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.feedback_rating IS NULL
      AND NEW.feedback_rating IN (-1, 1)
      AND OLD.id = NEW.id
      AND OLD.tenant_id = NEW.tenant_id
      AND OLD.user_id = NEW.user_id
      AND OLD.query_sha256 = NEW.query_sha256
      AND OLD.kb_ids = NEW.kb_ids
      AND OLD.mode = NEW.mode
      AND OLD.backend = NEW.backend
      AND OLD.semantic_count = NEW.semantic_count
      AND OLD.lexical_count = NEW.lexical_count
      AND OLD.rrf_count = NEW.rrf_count
      AND OLD.returned_count = NEW.returned_count
      AND OLD.total_latency_ms = NEW.total_latency_ms
      AND OLD.citation_count = NEW.citation_count
      AND OLD.insufficient_evidence = NEW.insufficient_evidence
      AND OLD.cited_chunk_ids = NEW.cited_chunk_ids
      AND OLD.created_at = NEW.created_at
    THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'rag_retrieval_logs is immutable except one-time feedback_rating set from NULL';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_rag_retrieval_logs_immutable ON rag_retrieval_logs;
CREATE TRIGGER trg_rag_retrieval_logs_immutable
  BEFORE UPDATE OR DELETE ON rag_retrieval_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_rag_retrieval_log_mutation();
