-- ============================================================================
-- Migration 0005: SAHAR AI 2.0 Phase 5 — Autonomous AI Agent Engine
-- Forward-only, idempotent migration. Does NOT modify migrations 0000-0004.
-- Reuses and additively extends agent_runs, approval_requests, and automations.
-- Enforces human-only approvals, immutable run events, and hard budget checks.
-- ============================================================================

-- 1. Agent Builder & Configuration Registry
CREATE TABLE IF NOT EXISTS agent_definitions (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                   TEXT NOT NULL DEFAULT 'default',
  slug                        TEXT NOT NULL,
  base_blueprint_slug         TEXT,
  name                        TEXT NOT NULL,
  description                 TEXT NOT NULL DEFAULT '',
  system_prompt               TEXT NOT NULL DEFAULT '',
  default_provider_slug       TEXT,
  default_model_id            TEXT,
  allowed_mcp_tool_names      JSONB NOT NULL DEFAULT '[]'::jsonb,
  allowed_delegate_slugs      JSONB NOT NULL DEFAULT '[]'::jsonb,
  sandbox_policy              JSONB NOT NULL DEFAULT '{"allowShell":false,"allowFilesystem":false,"allowUnrestrictedNetwork":false,"allowMemoryRead":true,"allowMemoryWriteProposal":false,"allowSubAgentDelegation":true}'::jsonb,
  budgets                     JSONB NOT NULL DEFAULT '{"maxSteps":12,"maxDurationMs":120000,"maxInputTokens":50000,"maxOutputTokens":16000,"maxTotalTokens":66000,"maxCostUsd":1,"maxSubAgents":4,"maxDelegationDepth":2,"maxRetriesPerIdempotentStep":2,"requireVerifiedPricingForAutoRun":true}'::jsonb,
  requires_approval_for_writes BOOLEAN NOT NULL DEFAULT TRUE,
  allow_mcp_tools             BOOLEAN NOT NULL DEFAULT FALSE,
  auto_execution_enabled      BOOLEAN NOT NULL DEFAULT FALSE,
  is_enabled                  BOOLEAN NOT NULL DEFAULT FALSE,
  active_version_id           UUID,
  created_by                  UUID REFERENCES users(id),
  updated_by                  UUID REFERENCES users(id),
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT agent_defs_no_host_shell_check CHECK (
    coalesce((sandbox_policy->>'allowShell')::boolean, false) = false
    AND coalesce((sandbox_policy->>'allowFilesystem')::boolean, false) = false
    AND coalesce((sandbox_policy->>'allowUnrestrictedNetwork')::boolean, false) = false
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_defs_tenant_slug
  ON agent_definitions(tenant_id, slug);
CREATE INDEX IF NOT EXISTS idx_agent_defs_tenant_enabled
  ON agent_definitions(tenant_id, is_enabled);

-- 2. Immutable Agent Configuration Versions
CREATE TABLE IF NOT EXISTS agent_definition_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  definition_id   UUID NOT NULL REFERENCES agent_definitions(id) ON DELETE CASCADE,
  version_number  INTEGER NOT NULL,
  config_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  config_sha256   TEXT NOT NULL,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT agent_def_versions_sha_len CHECK (length(config_sha256) = 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_def_versions_num
  ON agent_definition_versions(definition_id, version_number);

-- 3. Extend existing agent_runs table additively
ALTER TABLE agent_runs
  ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS agent_definition_id UUID REFERENCES agent_definitions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS agent_version_id UUID REFERENCES agent_definition_versions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS parent_run_id UUID REFERENCES agent_runs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS root_run_id UUID REFERENCES agent_runs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delegation_depth INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS budgets_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS usage_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS error_code TEXT,
  ADD COLUMN IF NOT EXISTS error_message_redacted TEXT,
  ADD COLUMN IF NOT EXISTS checkpoint_seq INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lease_owner_id TEXT,
  ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deadline_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ;

ALTER TABLE agent_runs DROP CONSTRAINT IF EXISTS agent_runs_status_check;
ALTER TABLE agent_runs
  ADD CONSTRAINT agent_runs_status_check
  CHECK (status IN (
    'pending',
    'planning',
    'running',
    'paused',
    'awaiting_approval',
    'recovering',
    'completed',
    'cancelled',
    'failed',
    'timed_out',
    'budget_exceeded',
    'audit_failed'
  ));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agent_runs_depth_check') THEN
    ALTER TABLE agent_runs
      ADD CONSTRAINT agent_runs_depth_check
      CHECK (delegation_depth >= 0 AND delegation_depth <= 5);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_agent_runs_tenant_created
  ON agent_runs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_runs_status_lease
  ON agent_runs(status, lease_expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_runs_tenant_idempotency
  ON agent_runs(tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 4. Agent Task Steps
CREATE TABLE IF NOT EXISTS agent_task_steps (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id                 UUID NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  tenant_id              TEXT NOT NULL DEFAULT 'default',
  step_id                TEXT NOT NULL,
  step_order             INTEGER NOT NULL DEFAULT 0,
  title                  TEXT NOT NULL,
  type                   TEXT NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'pending',
  idempotent             BOOLEAN NOT NULL DEFAULT TRUE,
  idempotency_key        TEXT NOT NULL,
  risk_level             TEXT NOT NULL DEFAULT 'low',
  requires_approval      BOOLEAN NOT NULL DEFAULT FALSE,
  approval_id            UUID REFERENCES approval_requests(id) ON DELETE SET NULL,
  mcp_execution_id       UUID REFERENCES mcp_executions(id) ON DELETE SET NULL,
  sub_run_id             UUID REFERENCES agent_runs(id) ON DELETE SET NULL,
  attempt_count          INTEGER NOT NULL DEFAULT 0,
  max_retries            INTEGER NOT NULL DEFAULT 0,
  input_redacted         JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_redacted        TEXT,
  injection_warning      BOOLEAN NOT NULL DEFAULT FALSE,
  input_tokens           INTEGER NOT NULL DEFAULT 0,
  output_tokens          INTEGER NOT NULL DEFAULT 0,
  cost_usd               NUMERIC(12, 6) NOT NULL DEFAULT 0,
  error_code             TEXT,
  error_message_redacted TEXT,
  started_at             TIMESTAMPTZ,
  finished_at            TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT agent_steps_type_check CHECK (type IN ('llm_reasoning', 'memory_recall', 'mcp_tool', 'sub_agent', 'approval_gate', 'synthesis')),
  CONSTRAINT agent_steps_status_check CHECK (status IN ('pending', 'ready', 'running', 'awaiting_approval', 'retrying', 'completed', 'failed', 'skipped', 'cancelled', 'timed_out')),
  CONSTRAINT agent_steps_risk_check CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  CONSTRAINT agent_steps_retries_check CHECK (attempt_count >= 0 AND max_retries >= 0 AND max_retries <= 5)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_steps_run_step
  ON agent_task_steps(run_id, step_id);
CREATE INDEX IF NOT EXISTS idx_agent_steps_idempotency
  ON agent_task_steps(tenant_id, idempotency_key);

-- 5. Immutable SHA-256 Verified Checkpoints
CREATE TABLE IF NOT EXISTS agent_checkpoints (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id                     UUID NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  tenant_id                  TEXT NOT NULL DEFAULT 'default',
  checkpoint_seq             INTEGER NOT NULL,
  status                     TEXT NOT NULL,
  completed_step_ids         JSONB NOT NULL DEFAULT '[]'::jsonb,
  executed_idempotency_keys  JSONB NOT NULL DEFAULT '[]'::jsonb,
  state_snapshot_redacted    JSONB NOT NULL DEFAULT '{}'::jsonb,
  usage_snapshot             JSONB NOT NULL DEFAULT '{}'::jsonb,
  snapshot_sha256            TEXT NOT NULL,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT agent_checkpoints_sha_len CHECK (length(snapshot_sha256) = 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agent_checkpoints_run_seq
  ON agent_checkpoints(run_id, checkpoint_seq);

-- 6. Extend existing approval_requests additively for Agent step binding & single-use consumption
ALTER TABLE approval_requests
  ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS step_id TEXT,
  ADD COLUMN IF NOT EXISTS args_sha256 TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS consumed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mcp_approval_id UUID REFERENCES mcp_approvals(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_approval_requests_tenant_status
  ON approval_requests(tenant_id, status, expires_at);

-- 7. Immutable Append-Only Agent Run Events
CREATE TABLE IF NOT EXISTS agent_run_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id           UUID NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  tenant_id        TEXT NOT NULL DEFAULT 'default',
  step_id          TEXT,
  event_type       TEXT NOT NULL,
  severity         TEXT NOT NULL DEFAULT 'info',
  message          TEXT NOT NULL,
  details_redacted JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT agent_run_events_severity_check CHECK (severity IN ('debug', 'info', 'warn', 'error'))
);

CREATE INDEX IF NOT EXISTS idx_agent_run_events_run_created
  ON agent_run_events(run_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_agent_run_events_tenant_created
  ON agent_run_events(tenant_id, created_at DESC);

CREATE OR REPLACE FUNCTION prevent_agent_run_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'agent_run_events is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_agent_run_events_no_mutation ON agent_run_events;
CREATE TRIGGER trg_agent_run_events_no_mutation
  BEFORE UPDATE OR DELETE ON agent_run_events
  FOR EACH ROW
  EXECUTE FUNCTION prevent_agent_run_event_mutation();

-- 8. Agent Usage & Cost Ledger
CREATE TABLE IF NOT EXISTS agent_usage_ledger (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          TEXT NOT NULL DEFAULT 'default',
  run_id             UUID NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  user_id            UUID NOT NULL REFERENCES users(id),
  provider_slug      TEXT NOT NULL,
  model_id           TEXT NOT NULL,
  input_tokens       INTEGER NOT NULL DEFAULT 0,
  output_tokens      INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(12, 6),
  actual_cost_usd    NUMERIC(12, 6),
  cost_source        TEXT NOT NULL DEFAULT 'unavailable',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT agent_usage_cost_source_check CHECK (cost_source IN ('provider_reported', 'registry_estimate', 'unavailable'))
);

CREATE INDEX IF NOT EXISTS idx_agent_usage_tenant_created
  ON agent_usage_ledger(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_usage_run
  ON agent_usage_ledger(run_id);

-- 9. Extend existing automations table additively for Scheduled Agent Tasks
ALTER TABLE automations
  ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default',
  ADD COLUMN IF NOT EXISTS agent_definition_id UUID REFERENCES agent_definitions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cron_expression TEXT,
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'UTC',
  ADD COLUMN IF NOT EXISTS max_concurrent_runs INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS overlap_policy TEXT NOT NULL DEFAULT 'skip',
  ADD COLUMN IF NOT EXISTS next_run_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_run_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_run_id UUID REFERENCES agent_runs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_error_redacted TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'automations_overlap_policy_check') THEN
    ALTER TABLE automations
      ADD CONSTRAINT automations_overlap_policy_check
      CHECK (overlap_policy IN ('skip', 'queue'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'automations_max_conc_check') THEN
    ALTER TABLE automations
      ADD CONSTRAINT automations_max_conc_check
      CHECK (max_concurrent_runs >= 1 AND max_concurrent_runs <= 10);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_automations_due
  ON automations(is_enabled, next_run_at)
  WHERE is_enabled = TRUE;
