-- ============================================================================
-- Migration 0008: SAHAR AI 2.0 Sub-Phase 6.2 — Knowledge Base Engine
-- Forward-only, additive migration. Does NOT modify migrations 0000-0006.
-- Independent of migration 0007 (HITL Workspace); sequential numbering only.
-- NOT applied automatically; requires approved staging/production rollout.
--
-- Scope (Sub-Phase 6.2 ONLY — RAG 2.0 telemetry rag_retrieval_logs deferred to 6.3):
--   1. Creates knowledge_bases (tenant-isolated, 1536-dim gemini-embedding-001 lock).
--   2. Creates knowledge_base_memberships (RBAC user/role membership).
--   3. Extends existing knowledge_documents in place with tenant_id, kb_id,
--      attachment_id, active_version_id, content_sha256, visibility, allowed_roles,
--      lifecycle status check, embedding metadata, metadata jsonb, archived_at, updated_at.
--   4. Creates knowledge_document_versions (immutable version lineage).
--   5. Extends existing knowledge_chunks in place with tenant_id, version_id,
--      is_active_version, content_sha256, section/page/sheet/offset/token metadata,
--      injection_warning/patterns, embedding metadata, archived_at; replaces global
--      (document_id, chunk_index) unique index with version-aware unique indexes;
--      adds HNSW cosine vector index and simple FTS GIN index (UZ/RU/EN safe).
--   6. Creates knowledge_ingestion_jobs (DB-backed leased job queue with SKIP LOCKED).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;

-- ── 1. Knowledge Bases ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS knowledge_bases (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            TEXT NOT NULL,
  slug                 TEXT NOT NULL,
  name                 TEXT NOT NULL,
  description          TEXT NOT NULL DEFAULT '',
  visibility           TEXT NOT NULL DEFAULT 'private',
  allowed_roles        TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  embedding_model      TEXT NOT NULL DEFAULT 'gemini-embedding-001',
  embedding_dimensions INTEGER NOT NULL DEFAULT 1536,
  chunk_size_tokens    INTEGER NOT NULL DEFAULT 512,
  chunk_overlap_tokens INTEGER NOT NULL DEFAULT 64,
  retention_days       INTEGER,
  owner_user_id        TEXT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at          TIMESTAMPTZ,
  CONSTRAINT kb_visibility_check CHECK (visibility IN ('private', 'team', 'tenant', 'role_restricted')),
  CONSTRAINT kb_embedding_dims_check CHECK (embedding_dimensions = 1536),
  CONSTRAINT kb_chunk_size_check CHECK (chunk_size_tokens BETWEEN 128 AND 2048),
  CONSTRAINT kb_chunk_overlap_check CHECK (chunk_overlap_tokens >= 0 AND chunk_overlap_tokens < chunk_size_tokens),
  CONSTRAINT kb_retention_days_check CHECK (retention_days IS NULL OR retention_days >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_knowledge_bases_tenant_slug
  ON knowledge_bases(tenant_id, slug);
CREATE INDEX IF NOT EXISTS idx_knowledge_bases_tenant_active
  ON knowledge_bases(tenant_id, created_at DESC)
  WHERE archived_at IS NULL;

-- ── 2. Knowledge Base Memberships ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS knowledge_base_memberships (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          TEXT NOT NULL,
  kb_id              UUID NOT NULL REFERENCES knowledge_bases(id) ON DELETE RESTRICT,
  subject_type       TEXT NOT NULL,
  subject_id         TEXT NOT NULL,
  permission_level   TEXT NOT NULL,
  granted_by_user_id TEXT NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT kb_members_subject_type_check CHECK (subject_type IN ('user', 'role')),
  CONSTRAINT kb_members_permission_check CHECK (permission_level IN ('reader', 'editor', 'manager'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kb_members_unique
  ON knowledge_base_memberships(tenant_id, kb_id, subject_type, subject_id);
CREATE INDEX IF NOT EXISTS idx_kb_members_lookup
  ON knowledge_base_memberships(tenant_id, subject_type, subject_id);

-- ── 3. Additive Extensions on Existing knowledge_documents ──────────────────
ALTER TABLE knowledge_documents
  ADD COLUMN IF NOT EXISTS tenant_id            TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS kb_id                UUID REFERENCES knowledge_bases(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS attachment_id        UUID REFERENCES attachments(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS active_version_id    UUID,
  ADD COLUMN IF NOT EXISTS content_sha256       CHAR(64),
  ADD COLUMN IF NOT EXISTS visibility           TEXT NOT NULL DEFAULT 'private',
  ADD COLUMN IF NOT EXISTS allowed_roles        TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS embedding_model      TEXT,
  ADD COLUMN IF NOT EXISTS embedding_dimensions INTEGER,
  ADD COLUMN IF NOT EXISTS metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS archived_at          TIMESTAMPTZ;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'knowledge_docs_status_check') THEN
    ALTER TABLE knowledge_documents DROP CONSTRAINT knowledge_docs_status_check;
  END IF;
  ALTER TABLE knowledge_documents
    ADD CONSTRAINT knowledge_docs_status_check
    CHECK (status IN (
      'uploaded', 'scanning', 'clean', 'queued', 'processing', 'indexing',
      'indexed', 'ready', 'rejected', 'quarantined', 'failed', 'archived'
    ));

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'knowledge_docs_visibility_check') THEN
    ALTER TABLE knowledge_documents
      ADD CONSTRAINT knowledge_docs_visibility_check
      CHECK (visibility IN ('private', 'team', 'tenant', 'role_restricted'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'knowledge_docs_embedding_dims_check') THEN
    ALTER TABLE knowledge_documents
      ADD CONSTRAINT knowledge_docs_embedding_dims_check
      CHECK (embedding_dimensions IS NULL OR embedding_dimensions = 1536);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_knowledge_docs_tenant_kb_active
  ON knowledge_documents(tenant_id, kb_id, archived_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_docs_tenant_sha256
  ON knowledge_documents(tenant_id, kb_id, content_sha256)
  WHERE content_sha256 IS NOT NULL AND archived_at IS NULL;

-- ── 4. Knowledge Document Versions ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS knowledge_document_versions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               TEXT NOT NULL,
  document_id             UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE RESTRICT,
  version_number          INTEGER NOT NULL,
  attachment_id           UUID REFERENCES attachments(id) ON DELETE RESTRICT,
  sha256                  CHAR(64) NOT NULL,
  content_sha256          CHAR(64),
  mime_type               TEXT NOT NULL,
  byte_size               BIGINT NOT NULL,
  status                  TEXT NOT NULL DEFAULT 'uploaded',
  embedding_provider      TEXT,
  embedding_model         TEXT,
  embedding_dimensions    INTEGER,
  chunk_count             INTEGER NOT NULL DEFAULT 0,
  injection_warning_count INTEGER NOT NULL DEFAULT 0,
  metadata                JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_code              TEXT,
  error_message_redacted  TEXT,
  created_by_user_id      TEXT NOT NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  indexed_at              TIMESTAMPTZ,
  CONSTRAINT kb_doc_ver_number_check CHECK (version_number >= 1),
  CONSTRAINT kb_doc_ver_size_check CHECK (byte_size >= 0),
  CONSTRAINT kb_doc_ver_chunks_check CHECK (chunk_count >= 0 AND injection_warning_count >= 0),
  CONSTRAINT kb_doc_ver_embedding_dims_check CHECK (embedding_dimensions IS NULL OR embedding_dimensions = 1536),
  CONSTRAINT kb_doc_ver_status_check CHECK (status IN (
    'uploaded', 'scanning', 'clean', 'queued', 'processing', 'indexing',
    'indexed', 'ready', 'rejected', 'quarantined', 'failed', 'archived'
  ))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kb_doc_versions_doc_num
  ON knowledge_document_versions(document_id, version_number);
CREATE INDEX IF NOT EXISTS idx_kb_doc_versions_tenant_sha256
  ON knowledge_document_versions(tenant_id, sha256);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_knowledge_docs_active_version') THEN
    ALTER TABLE knowledge_documents
      ADD CONSTRAINT fk_knowledge_docs_active_version
      FOREIGN KEY (active_version_id) REFERENCES knowledge_document_versions(id) ON DELETE RESTRICT;
  END IF;
END $$;

-- ── 5. Additive Extensions & Indexes on Existing knowledge_chunks ───────────
ALTER TABLE knowledge_chunks
  ADD COLUMN IF NOT EXISTS tenant_id            TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS version_id           UUID REFERENCES knowledge_document_versions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS is_active_version    BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS content_sha256       CHAR(64),
  ADD COLUMN IF NOT EXISTS heading_path         TEXT,
  ADD COLUMN IF NOT EXISTS page_number          INTEGER,
  ADD COLUMN IF NOT EXISTS sheet_range          TEXT,
  ADD COLUMN IF NOT EXISTS char_start           INTEGER,
  ADD COLUMN IF NOT EXISTS char_end             INTEGER,
  ADD COLUMN IF NOT EXISTS token_count          INTEGER,
  ADD COLUMN IF NOT EXISTS injection_warning    BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS injection_patterns   TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS embedding_model      TEXT,
  ADD COLUMN IF NOT EXISTS embedding_dimensions INTEGER,
  ADD COLUMN IF NOT EXISTS archived_at          TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'knowledge_chunks_embedding_dims_check') THEN
    ALTER TABLE knowledge_chunks
      ADD CONSTRAINT knowledge_chunks_embedding_dims_check
      CHECK (embedding_dimensions IS NULL OR embedding_dimensions = 1536);
  END IF;
END $$;

-- Replace global (document_id, chunk_index) unique index so multiple versions coexist safely
DROP INDEX IF EXISTS knowledge_chunks_doc_idx_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS uq_knowledge_chunks_ver_idx
  ON knowledge_chunks(version_id, chunk_index)
  WHERE version_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_knowledge_chunks_legacy_doc_idx
  ON knowledge_chunks(document_id, chunk_index)
  WHERE version_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_tenant_doc_active
  ON knowledge_chunks(tenant_id, document_id, is_active_version)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_content_fts
  ON knowledge_chunks USING gin (to_tsvector('simple', content));

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw
  ON knowledge_chunks USING hnsw (embedding vector_cosine_ops)
  WHERE embedding IS NOT NULL;

-- ── 6. Knowledge Ingestion Jobs (DB-backed leased worker queue) ─────────────
CREATE TABLE IF NOT EXISTS knowledge_ingestion_jobs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           TEXT NOT NULL,
  kb_id               UUID NOT NULL REFERENCES knowledge_bases(id) ON DELETE RESTRICT,
  document_id         UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE RESTRICT,
  version_id          UUID NOT NULL REFERENCES knowledge_document_versions(id) ON DELETE RESTRICT,
  idempotency_key     TEXT,
  status              TEXT NOT NULL DEFAULT 'queued',
  stage               TEXT NOT NULL DEFAULT 'queued',
  attempt             INTEGER NOT NULL DEFAULT 0,
  max_attempts        INTEGER NOT NULL DEFAULT 3,
  lease_owner         TEXT,
  lease_expires_at    TIMESTAMPTZ,
  next_run_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error_code     TEXT,
  last_error_redacted TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at        TIMESTAMPTZ,
  CONSTRAINT kb_jobs_status_check CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  CONSTRAINT kb_jobs_attempts_check CHECK (attempt >= 0 AND max_attempts >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kb_jobs_tenant_idem
  ON knowledge_ingestion_jobs(tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_kb_jobs_claimable
  ON knowledge_ingestion_jobs(status, next_run_at, lease_expires_at);
CREATE INDEX IF NOT EXISTS idx_kb_jobs_tenant_doc
  ON knowledge_ingestion_jobs(tenant_id, document_id, created_at DESC);
