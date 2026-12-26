-- ============================================================================
-- Migration 0011: SAHAR AI 2.0 Sub-Phase 6.1 — Visual Workflow Builder & Engine
-- Forward-only, additive migration. Does NOT modify migrations 0000-0010.
-- NOT applied automatically; requires approved staging/production rollout.
--
-- Scope:
--   1. `workflows` — tenant-scoped declarative workflow containers
--      (default disabled: is_enabled = FALSE, triggers_enabled = FALSE).
--   2. `workflow_versions` — versioned DAG definitions with canonical SHA-256;
--      immutable once published via trigger.
--   3. `workflow_runs` — execution instances with tenant-scoped idempotency,
--      leases, budgets, cancellation, and approval pause references.
--   4. `workflow_node_runs` — per-node execution attempts linked to Phase 4/5
--      MCP executions, agent runs, and approval requests.
--   5. `workflow_checkpoints` — append-only canonical-hashed recovery snapshots.
--   6. `workflow_run_events` — append-only execution audit event stream.
--
-- Safety & Integrity:
--   - All foreign keys referencing historical/versioned records use
--     `ON DELETE RESTRICT`.
--   - Published workflow_versions cannot be updated or deleted.
--   - workflow_checkpoints and workflow_run_events are strictly append-only.
--   - Zero raw secrets or arbitrary executable code stored in DB.
-- ============================================================================

-- ── 1. Workflows ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS workflows (
  id                           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                    TEXT NOT NULL,
  slug                         TEXT NOT NULL,
  name                         TEXT NOT NULL,
  description                  TEXT,
  status                       TEXT NOT NULL DEFAULT 'draft',
  active_version_id            UUID,
  latest_version_number        INTEGER NOT NULL DEFAULT 0,
  is_enabled                   BOOLEAN NOT NULL DEFAULT FALSE,
  triggers_enabled             BOOLEAN NOT NULL DEFAULT FALSE,
  requires_approval_for_writes BOOLEAN NOT NULL DEFAULT TRUE,
  source_template_version_id   UUID,
  created_by_user_id           TEXT NOT NULL,
  updated_by_user_id           TEXT NOT NULL,
  created_at                   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                   TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at                  TIMESTAMPTZ,
  CONSTRAINT workflows_status_check CHECK (
    status IN ('draft', 'validated', 'published', 'enabled', 'disabled', 'archived')
  ),
  CONSTRAINT workflows_ver_num_check CHECK (latest_version_number >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflows_tenant_slug
  ON workflows(tenant_id, slug);
CREATE INDEX IF NOT EXISTS idx_workflows_tenant_status
  ON workflows(tenant_id, status, updated_at DESC)
  WHERE archived_at IS NULL;

-- ── 2. Workflow Versions ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS workflow_versions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           TEXT NOT NULL,
  workflow_id         UUID NOT NULL REFERENCES workflows(id) ON DELETE RESTRICT,
  version_number      INTEGER NOT NULL,
  status              TEXT NOT NULL DEFAULT 'draft',
  schema_version      INTEGER NOT NULL DEFAULT 1,
  definition_json     JSONB NOT NULL,
  input_schema_json   JSONB,
  definition_sha256   CHAR(64) NOT NULL,
  trigger_config_json JSONB NOT NULL DEFAULT '{"type":"manual"}'::jsonb,
  validation_json     JSONB,
  created_by_user_id  TEXT NOT NULL,
  published_by_user_id TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at        TIMESTAMPTZ,
  CONSTRAINT wf_versions_number_check CHECK (version_number >= 1),
  CONSTRAINT wf_versions_status_check CHECK (status IN ('draft', 'validated', 'published', 'deprecated')),
  CONSTRAINT wf_versions_sha_len_check CHECK (char_length(definition_sha256) = 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_versions_wf_num
  ON workflow_versions(workflow_id, version_number);
CREATE INDEX IF NOT EXISTS idx_workflow_versions_tenant_hash
  ON workflow_versions(tenant_id, definition_sha256);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_workflows_active_version'
  ) THEN
    ALTER TABLE workflows
      ADD CONSTRAINT fk_workflows_active_version
      FOREIGN KEY (active_version_id) REFERENCES workflow_versions(id)
      ON DELETE RESTRICT;
  END IF;
END $$;

-- ── 3. Workflow Runs ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS workflow_runs (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                   TEXT NOT NULL,
  workflow_id                 UUID NOT NULL REFERENCES workflows(id) ON DELETE RESTRICT,
  workflow_version_id         UUID NOT NULL REFERENCES workflow_versions(id) ON DELETE RESTRICT,
  workflow_version_number     INTEGER NOT NULL,
  definition_sha256           CHAR(64) NOT NULL,
  trigger_type                TEXT NOT NULL,
  trigger_event_id            TEXT,
  idempotency_key             TEXT NOT NULL,
  status                      TEXT NOT NULL DEFAULT 'queued',
  current_node_id             TEXT,
  initiated_by_user_id        TEXT NOT NULL,
  initiated_by_role           TEXT NOT NULL,
  input_json                  JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_json                 JSONB,
  error_code                  TEXT,
  error_message_redacted      TEXT,
  lease_owner                 TEXT,
  lease_expires_at            TIMESTAMPTZ,
  max_duration_ms             INTEGER NOT NULL DEFAULT 300000,
  budget_usd_cap              NUMERIC(12,6),
  cost_usd_total              NUMERIC(12,6) NOT NULL DEFAULT 0,
  pending_approval_request_id UUID REFERENCES approval_requests(id) ON DELETE RESTRICT,
  cancel_requested            BOOLEAN NOT NULL DEFAULT FALSE,
  started_at                  TIMESTAMPTZ,
  completed_at                TIMESTAMPTZ,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT wf_runs_trigger_check CHECK (trigger_type IN ('manual', 'schedule', 'event', 'webhook')),
  CONSTRAINT wf_runs_status_check CHECK (
    status IN ('queued', 'running', 'awaiting_approval', 'completed', 'failed', 'cancelled', 'timeout')
  ),
  CONSTRAINT wf_runs_budget_check CHECK (
    (budget_usd_cap IS NULL OR budget_usd_cap > 0) AND cost_usd_total >= 0
  ),
  CONSTRAINT wf_runs_duration_check CHECK (max_duration_ms BETWEEN 1000 AND 300000),
  CONSTRAINT wf_runs_sha_len_check CHECK (char_length(definition_sha256) = 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_runs_tenant_idem
  ON workflow_runs(tenant_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_tenant_wf_created
  ON workflow_runs(tenant_id, workflow_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_claimable
  ON workflow_runs(status, lease_expires_at)
  WHERE status IN ('queued', 'running');
CREATE INDEX IF NOT EXISTS idx_workflow_runs_pending_approval
  ON workflow_runs(pending_approval_request_id)
  WHERE pending_approval_request_id IS NOT NULL;

-- ── 4. Workflow Node Runs ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS workflow_node_runs (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                  TEXT NOT NULL,
  workflow_run_id            UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE RESTRICT,
  node_id                    TEXT NOT NULL,
  node_type                  TEXT NOT NULL,
  attempt                    INTEGER NOT NULL DEFAULT 1,
  status                     TEXT NOT NULL,
  input_redacted_json        JSONB,
  output_redacted_json       JSONB,
  linked_agent_run_id        UUID REFERENCES agent_runs(id) ON DELETE RESTRICT,
  linked_mcp_execution_id    UUID REFERENCES mcp_executions(id) ON DELETE RESTRICT,
  linked_approval_request_id UUID REFERENCES approval_requests(id) ON DELETE RESTRICT,
  error_code                 TEXT,
  error_message_redacted     TEXT,
  latency_ms                 INTEGER,
  cost_usd                   NUMERIC(12,6) NOT NULL DEFAULT 0,
  started_at                 TIMESTAMPTZ,
  completed_at               TIMESTAMPTZ,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT wf_node_runs_attempt_check CHECK (attempt >= 1),
  CONSTRAINT wf_node_runs_status_check CHECK (
    status IN ('pending', 'running', 'awaiting_approval', 'completed', 'failed', 'skipped', 'cancelled', 'timeout')
  ),
  CONSTRAINT wf_node_runs_cost_check CHECK (cost_usd >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_node_runs_attempt
  ON workflow_node_runs(workflow_run_id, node_id, attempt);
CREATE INDEX IF NOT EXISTS idx_workflow_node_runs_tenant_run
  ON workflow_node_runs(tenant_id, workflow_run_id, created_at);

-- ── 5. Append-Only Workflow Checkpoints ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS workflow_checkpoints (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                  TEXT NOT NULL,
  workflow_run_id            UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE RESTRICT,
  sequence_number            INTEGER NOT NULL,
  completed_node_ids         TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  skipped_node_ids           TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  pending_node_id            TEXT,
  node_outputs_redacted_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  checkpoint_sha256          CHAR(64) NOT NULL,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT wf_checkpoints_seq_check CHECK (sequence_number >= 1),
  CONSTRAINT wf_checkpoints_sha_len_check CHECK (char_length(checkpoint_sha256) = 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_checkpoints_run_seq
  ON workflow_checkpoints(workflow_run_id, sequence_number);
CREATE INDEX IF NOT EXISTS idx_workflow_checkpoints_tenant_run
  ON workflow_checkpoints(tenant_id, workflow_run_id, sequence_number DESC);

-- ── 6. Append-Only Workflow Run Events ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS workflow_run_events (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             TEXT NOT NULL,
  workflow_run_id       UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE RESTRICT,
  node_run_id           UUID REFERENCES workflow_node_runs(id) ON DELETE RESTRICT,
  event_type            TEXT NOT NULL,
  payload_redacted_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_type            TEXT NOT NULL,
  actor_id              TEXT,
  request_id            TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT wf_run_events_actor_check CHECK (actor_type IN ('system', 'human', 'workflow'))
);

CREATE INDEX IF NOT EXISTS idx_workflow_run_events_tenant_run
  ON workflow_run_events(tenant_id, workflow_run_id, created_at);

-- ── 7. Immutability Triggers ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION prevent_workflow_immutable_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is strictly immutable; % is forbidden', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_published_workflow_version_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'published' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Published workflow_versions row % cannot be deleted', OLD.id;
    END IF;
    IF NEW.definition_json IS DISTINCT FROM OLD.definition_json
      OR NEW.definition_sha256 IS DISTINCT FROM OLD.definition_sha256
      OR NEW.version_number IS DISTINCT FROM OLD.version_number
      OR NEW.trigger_config_json IS DISTINCT FROM OLD.trigger_config_json THEN
      RAISE EXCEPTION 'Published workflow_versions row % is immutable', OLD.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_workflow_versions_immutable ON workflow_versions;
CREATE TRIGGER trg_workflow_versions_immutable
  BEFORE UPDATE OR DELETE ON workflow_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_published_workflow_version_mutation();

DROP TRIGGER IF EXISTS trg_workflow_checkpoints_immutable ON workflow_checkpoints;
CREATE TRIGGER trg_workflow_checkpoints_immutable
  BEFORE UPDATE OR DELETE ON workflow_checkpoints
  FOR EACH ROW EXECUTE FUNCTION prevent_workflow_immutable_mutation();

DROP TRIGGER IF EXISTS trg_workflow_run_events_immutable ON workflow_run_events;
CREATE TRIGGER trg_workflow_run_events_immutable
  BEFORE UPDATE OR DELETE ON workflow_run_events
  FOR EACH ROW EXECUTE FUNCTION prevent_workflow_immutable_mutation();
