-- ============================================================================
-- SAHAR AI 2.0 — Phase 3 Migration: Universal Conversation & Memory Engine
-- PostgreSQL 16 + pgvector source of truth for folders, conversations,
-- versioned/branched messages, smart summaries, memories, and attachments.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS conversation_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_folder_owner_name UNIQUE (owner_id, name)
);

CREATE INDEX IF NOT EXISTS idx_folders_owner ON conversation_folders (owner_id);

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS folder_id uuid REFERENCES conversation_folders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS parent_conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS branch_source_message_id uuid,
  ADD COLUMN IF NOT EXISTS branch_label text,
  ADD COLUMN IF NOT EXISTS summary_short text,
  ADD COLUMN IF NOT EXISTS summary_long text,
  ADD COLUMN IF NOT EXISTS summary_decisions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS summary_unresolved jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS summary_task_state text,
  ADD COLUMN IF NOT EXISTS summary_updated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_conversations_owner_updated
  ON conversations (owner_id, is_pinned DESC, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_folder ON conversations (folder_id);
CREATE INDEX IF NOT EXISTS idx_conversations_parent ON conversations (parent_conversation_id);
CREATE INDEX IF NOT EXISTS idx_conversations_title_fts
  ON conversations USING gin (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(summary_short, '')));

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS root_message_id uuid,
  ADD COLUMN IF NOT EXISTS parent_message_id uuid,
  ADD COLUMN IF NOT EXISTS sequence_no integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_active_version boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'complete',
  ADD COLUMN IF NOT EXISTS error_code text,
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

UPDATE messages SET root_message_id = id WHERE root_message_id IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_status_check') THEN
    ALTER TABLE messages
      ADD CONSTRAINT messages_status_check
      CHECK (status IN ('complete', 'streaming', 'failed', 'aborted'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_messages_conv_seq
  ON messages (conversation_id, sequence_no, version);
CREATE INDEX IF NOT EXISTS idx_messages_root_ver
  ON messages (root_message_id, version DESC);

CREATE TABLE IF NOT EXISTS user_memory_settings (
  owner_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  memory_enabled boolean NOT NULL DEFAULT true,
  enabled_categories jsonb NOT NULL DEFAULT '["user_preferences","communication_preferences","long_term_goals","projects","business_context","important_decisions","approved_personal_context","recurring_workflows"]'::jsonb,
  default_retention_policy text NOT NULL DEFAULT 'days_365',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE memories
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'business_context',
  ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'user_explicit',
  ADD COLUMN IF NOT EXISTS source_conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS confidence real NOT NULL DEFAULT 0.8,
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'private',
  ADD COLUMN IF NOT EXISTS retention_policy text NOT NULL DEFAULT 'days_365',
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_accessed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'memories_category_check') THEN
    ALTER TABLE memories
      ADD CONSTRAINT memories_category_check
      CHECK (category IN (
        'user_preferences',
        'communication_preferences',
        'long_term_goals',
        'projects',
        'business_context',
        'important_decisions',
        'approved_personal_context',
        'recurring_workflows'
      ));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'memories_visibility_check') THEN
    ALTER TABLE memories
      ADD CONSTRAINT memories_visibility_check
      CHECK (visibility IN ('private', 'workspace_shared'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'memories_retention_check') THEN
    ALTER TABLE memories
      ADD CONSTRAINT memories_retention_check
      CHECK (retention_policy IN ('indefinite', 'days_30', 'days_90', 'days_365', 'session_only'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_memories_owner_cat
  ON memories (owner_id, category, importance DESC);
CREATE INDEX IF NOT EXISTS idx_memories_expires
  ON memories (expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_memories_content_fts
  ON memories USING gin (to_tsvector('simple', coalesce(content, '')));
CREATE INDEX IF NOT EXISTS idx_memories_embedding_hnsw
  ON memories USING hnsw (embedding vector_cosine_ops)
  WHERE embedding IS NOT NULL;

CREATE TABLE IF NOT EXISTS attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES conversations(id) ON DELETE SET NULL,
  message_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  filename text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  sha256 text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  scan_status text NOT NULL DEFAULT 'pending',
  scan_detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attachments_scan_status_check CHECK (scan_status IN ('pending', 'clean', 'quarantined', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_attachments_owner ON attachments (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attachments_conv ON attachments (conversation_id);
