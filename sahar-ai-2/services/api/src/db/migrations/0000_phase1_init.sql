-- ============================================================================
-- Migration 0000: SAHAR AI 2.0 Phase 1 Baseline Schema (PostgreSQL 16 + pgvector)
-- Idempotent migration with strict constraints, FKs, and audit safeguards.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid      TEXT UNIQUE NOT NULL,
  email             TEXT NOT NULL,
  display_name      TEXT NOT NULL DEFAULT '',
  role              TEXT NOT NULL DEFAULT 'USER',
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_role_check CHECK (role IN ('SUPER_ADMIN', 'ADMIN', 'ANALYST', 'OPERATOR', 'USER'))
);

CREATE TABLE IF NOT EXISTS ai_providers (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              TEXT UNIQUE NOT NULL,
  display_name      TEXT NOT NULL,
  adapter_type      TEXT NOT NULL,
  base_url          TEXT,
  is_enabled        BOOLEAN NOT NULL DEFAULT FALSE,
  supports_stream   BOOLEAN NOT NULL DEFAULT TRUE,
  supports_vision   BOOLEAN NOT NULL DEFAULT FALSE,
  supports_tools    BOOLEAN NOT NULL DEFAULT FALSE,
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ai_providers_adapter_check CHECK (adapter_type IN ('gemini', 'anthropic', 'openai', 'deepseek', 'groq', 'openrouter', 'custom_openai', 'custom_http'))
);

CREATE TABLE IF NOT EXISTS ai_models (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id        UUID NOT NULL REFERENCES ai_providers(id) ON DELETE CASCADE,
  model_id           TEXT NOT NULL,
  display_name       TEXT NOT NULL,
  capabilities       JSONB NOT NULL DEFAULT '{}'::jsonb,
  input_cost_per_1m  NUMERIC(12, 6) NOT NULL DEFAULT 0,
  output_cost_per_1m NUMERIC(12, 6) NOT NULL DEFAULT 0,
  context_window     INTEGER NOT NULL DEFAULT 128000,
  routing_priority   INTEGER NOT NULL DEFAULT 100,
  is_enabled         BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_models_provider_model_uidx ON ai_models(provider_id, model_id);

CREATE TABLE IF NOT EXISTS secret_vault_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope           TEXT NOT NULL,
  ref_key         TEXT UNIQUE NOT NULL,
  ciphertext_b64  TEXT NOT NULL,
  iv_b64          TEXT NOT NULL,
  auth_tag_b64    TEXT NOT NULL,
  wrapped_dek_b64 TEXT,
  key_version     INTEGER NOT NULL DEFAULT 1,
  masked_hint     TEXT NOT NULL,
  updated_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT vault_scope_check CHECK (scope IN ('provider', 'voice', 'mcp', 'sahar_uz', 'skill', 'integration'))
);

CREATE TABLE IF NOT EXISTS conversations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           TEXT NOT NULL DEFAULT 'Yangi suhbat',
  active_provider TEXT,
  active_model    TEXT,
  agent_id        TEXT,
  system_prompt   TEXT,
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL,
  content_blocks  JSONB NOT NULL DEFAULT '[]'::jsonb,
  model_used      TEXT,
  provider_used   TEXT,
  citations       JSONB NOT NULL DEFAULT '[]'::jsonb,
  tool_activity   JSONB NOT NULL DEFAULT '[]'::jsonb,
  input_tokens    INTEGER NOT NULL DEFAULT 0,
  output_tokens   INTEGER NOT NULL DEFAULT 0,
  latency_ms      INTEGER,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT messages_role_check CHECK (role IN ('system', 'user', 'assistant', 'tool'))
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS mcp_servers (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT UNIQUE NOT NULL,
  transport         TEXT NOT NULL,
  endpoint_url      TEXT,
  stdio_command     TEXT,
  stdio_args        JSONB NOT NULL DEFAULT '[]'::jsonb,
  auth_vault_ref    TEXT REFERENCES secret_vault_entries(ref_key),
  status            TEXT NOT NULL DEFAULT 'disconnected',
  is_enabled        BOOLEAN NOT NULL DEFAULT FALSE,
  last_connected_at TIMESTAMPTZ,
  last_error        TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mcp_transport_check CHECK (transport IN ('streamable_http', 'stdio', 'legacy_sse')),
  CONSTRAINT mcp_status_check CHECK (status IN ('connected', 'disconnected', 'error'))
);

CREATE TABLE IF NOT EXISTS mcp_tools (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id       UUID NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
  tool_name       TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  input_schema    JSONB NOT NULL DEFAULT '{}'::jsonb,
  permission_mode TEXT NOT NULL DEFAULT 'deny',
  risk_level      TEXT NOT NULL DEFAULT 'high',
  is_enabled      BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT mcp_tools_permission_check CHECK (permission_mode IN ('deny', 'read_only_auto', 'require_approval', 'super_admin_only')),
  CONSTRAINT mcp_tools_risk_check CHECK (risk_level IN ('low', 'medium', 'high', 'critical'))
);
CREATE UNIQUE INDEX IF NOT EXISTS mcp_tools_server_name_uidx ON mcp_tools(server_id, tool_name);

CREATE TABLE IF NOT EXISTS skills (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              TEXT UNIQUE NOT NULL,
  name              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  source_type       TEXT NOT NULL,
  source_ref        TEXT,
  active_version_id UUID,
  is_enabled        BOOLEAN NOT NULL DEFAULT FALSE,
  sandbox_policy    JSONB NOT NULL DEFAULT '{"network":"deny","fs":"readonly","timeoutMs":5000,"memoryMb":128}'::jsonb,
  created_by        UUID REFERENCES users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT skills_source_check CHECK (source_type IN ('manual', 'zip', 'github'))
);

CREATE TABLE IF NOT EXISTS skill_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  skill_id        UUID NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  version         TEXT NOT NULL,
  skill_md        TEXT NOT NULL,
  manifest        JSONB NOT NULL DEFAULT '{}'::jsonb,
  artifact_sha256 TEXT NOT NULL,
  storage_uri     TEXT NOT NULL,
  dependencies    JSONB NOT NULL DEFAULT '[]'::jsonb,
  status          TEXT NOT NULL DEFAULT 'draft',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT skill_versions_status_check CHECK (status IN ('draft', 'tested', 'active', 'rolled_back', 'rejected'))
);
CREATE UNIQUE INDEX IF NOT EXISTS skill_versions_skill_version_uidx ON skill_versions(skill_id, version);

CREATE TABLE IF NOT EXISTS agent_runs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  owner_id        UUID NOT NULL REFERENCES users(id),
  agent_slug      TEXT NOT NULL,
  goal            TEXT NOT NULL,
  plan_json       JSONB NOT NULL DEFAULT '[]'::jsonb,
  status          TEXT NOT NULL DEFAULT 'planning',
  result_summary  TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT agent_runs_status_check CHECK (status IN ('planning', 'running', 'awaiting_approval', 'completed', 'cancelled', 'failed'))
);

CREATE TABLE IF NOT EXISTS approval_requests (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_run_id      UUID REFERENCES agent_runs(id) ON DELETE SET NULL,
  requested_by_user UUID NOT NULL REFERENCES users(id),
  action_type       TEXT NOT NULL,
  target_ref        TEXT NOT NULL,
  payload_preview   JSONB NOT NULL DEFAULT '{}'::jsonb,
  risk_level        TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending',
  decision_note     TEXT,
  decided_by_user   UUID REFERENCES users(id),
  decided_at        TIMESTAMPTZ,
  expires_at        TIMESTAMPTZ NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT approval_risk_check CHECK (risk_level IN ('medium', 'high', 'critical')),
  CONSTRAINT approval_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  CONSTRAINT approval_human_only_check CHECK (status IN ('pending', 'expired') OR decided_by_user IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS memories (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope             TEXT NOT NULL,
  content           TEXT NOT NULL,
  importance        REAL NOT NULL DEFAULT 0.5,
  embedding         vector(1536),
  source_message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT memories_scope_check CHECK (scope IN ('user', 'agent', 'workspace'))
);
CREATE INDEX IF NOT EXISTS idx_memories_owner ON memories(owner_id, scope);

CREATE TABLE IF NOT EXISTS knowledge_documents (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  size_bytes  BIGINT NOT NULL,
  sha256      TEXT NOT NULL,
  storage_uri TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'queued',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT knowledge_docs_status_check CHECK (status IN ('queued', 'indexing', 'ready', 'failed'))
);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content     TEXT NOT NULL,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding   vector(1536)
);
CREATE UNIQUE INDEX IF NOT EXISTS knowledge_chunks_doc_idx_uidx ON knowledge_chunks(document_id, chunk_index);

CREATE TABLE IF NOT EXISTS usage_events (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID REFERENCES users(id),
  provider_slug      TEXT NOT NULL,
  model_id           TEXT NOT NULL,
  modality           TEXT NOT NULL,
  input_tokens       INTEGER NOT NULL DEFAULT 0,
  output_tokens      INTEGER NOT NULL DEFAULT 0,
  audio_seconds      NUMERIC(10, 2) NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(12, 6) NOT NULL DEFAULT 0,
  latency_ms         INTEGER,
  status             TEXT NOT NULL DEFAULT 'ok',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT usage_modality_check CHECK (modality IN ('chat', 'embedding', 'voice_live', 'voice_tts', 'vision', 'research', 'document'))
);

CREATE TABLE IF NOT EXISTS automations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id          UUID NOT NULL REFERENCES users(id),
  name              TEXT NOT NULL,
  trigger_type      TEXT NOT NULL,
  trigger_config    JSONB NOT NULL DEFAULT '{}'::jsonb,
  workflow_steps    JSONB NOT NULL DEFAULT '[]'::jsonb,
  requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
  is_enabled        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT automations_trigger_check CHECK (trigger_type IN ('manual', 'schedule', 'webhook', 'event'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id),
  actor_role    TEXT,
  event_type    TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id   TEXT,
  outcome       TEXT NOT NULL,
  ip_address    TEXT,
  request_id    TEXT,
  details       JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT audit_outcome_check CHECK (outcome IN ('allowed', 'denied', 'error', 'approved', 'rejected'))
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS schema_migrations (
  filename   TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
