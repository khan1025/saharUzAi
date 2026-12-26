-- ============================================================================
-- Migration 0004: SAHAR AI 2.0 Phase 4 — Universal MCP Integration Engine
-- Forward-only, idempotent migration. Does NOT modify migrations 0000-0003.
-- Zero plaintext credentials are stored in any MCP table; all credentials
-- reference AES-256-GCM envelope-encrypted rows in secret_vault_entries.
-- ============================================================================

-- 1. Extend existing mcp_servers table additively
ALTER TABLE mcp_servers
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS owner_tenant_id TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS allowed_hosts JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS transport_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS protocol_version TEXT NOT NULL DEFAULT '2025-11-25',
  ADD COLUMN IF NOT EXISTS capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS health_status TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS runtime_state TEXT NOT NULL DEFAULT 'disabled',
  ADD COLUMN IF NOT EXISTS external_execution_approved BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS max_concurrency INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS timeout_ms INTEGER NOT NULL DEFAULT 15000,
  ADD COLUMN IF NOT EXISTS rate_limit_rpm INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS consecutive_failures INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS active_version_id UUID,
  ADD COLUMN IF NOT EXISTS last_health_check_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES users(id);

-- Backfill slug safely for any legacy rows before enforcing unique index
UPDATE mcp_servers
SET slug = lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || left(id::text, 8)
WHERE slug IS NULL OR slug = '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_servers_tenant_slug
  ON mcp_servers(owner_tenant_id, slug);
CREATE INDEX IF NOT EXISTS idx_mcp_servers_tenant_enabled
  ON mcp_servers(owner_tenant_id, is_enabled);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcp_servers_health_status_check') THEN
    ALTER TABLE mcp_servers
      ADD CONSTRAINT mcp_servers_health_status_check
      CHECK (health_status IN ('healthy', 'degraded', 'unhealthy', 'unknown'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcp_servers_runtime_state_check') THEN
    ALTER TABLE mcp_servers
      ADD CONSTRAINT mcp_servers_runtime_state_check
      CHECK (runtime_state IN ('idle', 'connecting', 'initializing', 'ready', 'degraded', 'disconnected', 'error', 'disabled'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcp_servers_limits_check') THEN
    ALTER TABLE mcp_servers
      ADD CONSTRAINT mcp_servers_limits_check
      CHECK (max_concurrency >= 1 AND max_concurrency <= 50 AND timeout_ms >= 500 AND timeout_ms <= 60000 AND rate_limit_rpm >= 1 AND rate_limit_rpm <= 600);
  END IF;
END $$;

-- 2. Immutable server configuration version history
CREATE TABLE IF NOT EXISTS mcp_server_versions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id             UUID NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
  version_number        INTEGER NOT NULL,
  protocol_version      TEXT NOT NULL,
  transport             TEXT NOT NULL,
  config_snapshot       JSONB NOT NULL DEFAULT '{}'::jsonb,
  capabilities_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  config_sha256         TEXT NOT NULL,
  created_by            UUID REFERENCES users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mcp_server_versions_transport_check CHECK (transport IN ('streamable_http', 'stdio', 'legacy_sse'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_server_versions_num
  ON mcp_server_versions(server_id, version_number);

-- 3. Extend existing mcp_tools table additively
ALTER TABLE mcp_tools
  ADD COLUMN IF NOT EXISTS server_version_id UUID REFERENCES mcp_server_versions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS output_schema JSONB,
  ADD COLUMN IF NOT EXISTS annotations JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS classification TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS schema_hash TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_schema_valid BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS schema_validation_errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS rate_limit_rpm INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS timeout_ms INTEGER NOT NULL DEFAULT 15000,
  ADD COLUMN IF NOT EXISTS max_output_bytes INTEGER NOT NULL DEFAULT 262144,
  ADD COLUMN IF NOT EXISTS requires_human_approval BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS discovered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcp_tools_classification_check') THEN
    ALTER TABLE mcp_tools
      ADD CONSTRAINT mcp_tools_classification_check
      CHECK (classification IN ('read_only', 'write', 'destructive', 'unknown'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcp_tools_limits_check') THEN
    ALTER TABLE mcp_tools
      ADD CONSTRAINT mcp_tools_limits_check
      CHECK (rate_limit_rpm >= 1 AND rate_limit_rpm <= 600 AND timeout_ms >= 500 AND timeout_ms <= 60000 AND max_output_bytes >= 1024 AND max_output_bytes <= 2097152);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_mcp_tools_server_enabled ON mcp_tools(server_id, is_enabled);

-- 4. Encrypted credential references ONLY (never plaintext credentials)
CREATE TABLE IF NOT EXISTS mcp_credentials_references (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id       UUID NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
  tenant_id       TEXT,
  label           TEXT NOT NULL,
  auth_type       TEXT NOT NULL,
  header_name     TEXT,
  env_var_name    TEXT,
  vault_ref_key   TEXT NOT NULL REFERENCES secret_vault_entries(ref_key) ON DELETE RESTRICT,
  masked_hint     TEXT NOT NULL,
  key_version     INTEGER NOT NULL DEFAULT 1,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  last_rotated_at TIMESTAMPTZ,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mcp_creds_auth_type_check CHECK (auth_type IN ('none', 'bearer_token', 'api_key_header', 'basic_auth', 'custom_header', 'stdio_env'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_creds_server_label
  ON mcp_credentials_references(server_id, label);
CREATE INDEX IF NOT EXISTS idx_mcp_creds_vault_ref
  ON mcp_credentials_references(vault_ref_key);

-- 5. Granular tool permissions (separate read/write + RBAC/user/tenant scoping)
CREATE TABLE IF NOT EXISTS mcp_tool_permissions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tool_id                 UUID NOT NULL REFERENCES mcp_tools(id) ON DELETE CASCADE,
  server_id               UUID NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
  tenant_id               TEXT NOT NULL DEFAULT 'default',
  subject_type            TEXT NOT NULL,
  subject_id              TEXT NOT NULL,
  can_read                BOOLEAN NOT NULL DEFAULT FALSE,
  can_write               BOOLEAN NOT NULL DEFAULT FALSE,
  decision                TEXT NOT NULL DEFAULT 'deny',
  rate_limit_rpm_override INTEGER,
  created_by              UUID REFERENCES users(id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mcp_perm_subject_type_check CHECK (subject_type IN ('role', 'user', 'tenant')),
  CONSTRAINT mcp_perm_decision_check CHECK (decision IN ('allow', 'deny', 'require_approval')),
  CONSTRAINT mcp_perm_rpm_check CHECK (rate_limit_rpm_override IS NULL OR (rate_limit_rpm_override >= 1 AND rate_limit_rpm_override <= 600))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mcp_tool_perm_subject
  ON mcp_tool_permissions(tool_id, tenant_id, subject_type, subject_id);
CREATE INDEX IF NOT EXISTS idx_mcp_tool_perm_server_tenant
  ON mcp_tool_permissions(server_id, tenant_id);

-- 6. Explicit human-only approvals bound to exact args SHA-256 & tool schema hash
CREATE TABLE IF NOT EXISTS mcp_approvals (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             TEXT NOT NULL DEFAULT 'default',
  server_id             UUID NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
  tool_id               UUID NOT NULL REFERENCES mcp_tools(id) ON DELETE CASCADE,
  tool_name             TEXT NOT NULL,
  requested_by_user_id  UUID NOT NULL REFERENCES users(id),
  conversation_id       UUID REFERENCES conversations(id) ON DELETE SET NULL,
  args_preview_redacted JSONB NOT NULL DEFAULT '{}'::jsonb,
  args_sha256           TEXT NOT NULL,
  tool_schema_hash      TEXT NOT NULL,
  classification        TEXT NOT NULL,
  risk_level            TEXT NOT NULL,
  reason                TEXT,
  status                TEXT NOT NULL DEFAULT 'pending',
  decision_note         TEXT,
  decided_by_user_id    UUID REFERENCES users(id),
  decided_at            TIMESTAMPTZ,
  consumed_at           TIMESTAMPTZ,
  expires_at            TIMESTAMPTZ NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mcp_approvals_class_check CHECK (classification IN ('read_only', 'write', 'destructive', 'unknown')),
  CONSTRAINT mcp_approvals_risk_check CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  CONSTRAINT mcp_approvals_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  CONSTRAINT mcp_approvals_human_only_check CHECK (status IN ('pending', 'expired') OR decided_by_user_id IS NOT NULL),
  CONSTRAINT mcp_approvals_sha_nonempty CHECK (length(args_sha256) = 64)
);
CREATE INDEX IF NOT EXISTS idx_mcp_approvals_tenant_status
  ON mcp_approvals(tenant_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_mcp_approvals_requester
  ON mcp_approvals(requested_by_user_id, created_at DESC);

-- 7. Tool execution records (redacted args/output, size/duration, audit linkage)
CREATE TABLE IF NOT EXISTS mcp_executions (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              TEXT NOT NULL DEFAULT 'default',
  user_id                UUID NOT NULL REFERENCES users(id),
  server_id              UUID NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
  tool_id                UUID NOT NULL REFERENCES mcp_tools(id) ON DELETE CASCADE,
  tool_name              TEXT NOT NULL,
  conversation_id        UUID REFERENCES conversations(id) ON DELETE SET NULL,
  approval_id            UUID REFERENCES mcp_approvals(id) ON DELETE SET NULL,
  request_id             TEXT,
  status                 TEXT NOT NULL,
  classification         TEXT NOT NULL,
  args_redacted          JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_preview_redacted TEXT,
  output_bytes           INTEGER NOT NULL DEFAULT 0,
  output_truncated       BOOLEAN NOT NULL DEFAULT FALSE,
  injection_warning      BOOLEAN NOT NULL DEFAULT FALSE,
  duration_ms            INTEGER,
  error_code             TEXT,
  error_message_redacted TEXT,
  audit_event_id         UUID REFERENCES audit_logs(id),
  started_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at            TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mcp_executions_status_check CHECK (status IN ('pending_approval', 'running', 'succeeded', 'failed', 'timed_out', 'cancelled', 'denied', 'audit_failed')),
  CONSTRAINT mcp_executions_class_check CHECK (classification IN ('read_only', 'write', 'destructive', 'unknown'))
);
CREATE INDEX IF NOT EXISTS idx_mcp_executions_tenant_created
  ON mcp_executions(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_executions_server_created
  ON mcp_executions(server_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_executions_user_created
  ON mcp_executions(user_id, created_at DESC);

-- 8. Append-only execution lifecycle events (immutable via DB trigger)
CREATE TABLE IF NOT EXISTS mcp_execution_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  execution_id     UUID NOT NULL REFERENCES mcp_executions(id) ON DELETE CASCADE,
  tenant_id        TEXT NOT NULL DEFAULT 'default',
  server_id        UUID NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
  event_type       TEXT NOT NULL,
  severity         TEXT NOT NULL DEFAULT 'info',
  message          TEXT NOT NULL,
  details_redacted JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT mcp_exec_events_severity_check CHECK (severity IN ('debug', 'info', 'warn', 'error'))
);
CREATE INDEX IF NOT EXISTS idx_mcp_exec_events_execution
  ON mcp_execution_events(execution_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_mcp_exec_events_server_created
  ON mcp_execution_events(server_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_mcp_execution_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'mcp_execution_events is append-only; % is prohibited', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_mcp_execution_events_no_mutation ON mcp_execution_events;
CREATE TRIGGER trg_mcp_execution_events_no_mutation
  BEFORE UPDATE OR DELETE ON mcp_execution_events
  FOR EACH ROW
  EXECUTE FUNCTION prevent_mcp_execution_event_mutation();
