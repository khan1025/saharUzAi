-- SAHAR AI 2.0 — Forward-Only Migration 0006: Phase 0–5 Integration Remediation
-- Resolves the conflict between append-only audit event triggers and ON DELETE CASCADE
-- WITHOUT modifying historical migrations 0000–0005 and WITHOUT weakening append-only triggers.
--
-- Strategy:
--   1. Preserve trg_mcp_execution_events_no_mutation and trg_agent_run_events_no_mutation unchanged.
--   2. Replace ON DELETE CASCADE with ON DELETE RESTRICT on:
--        - mcp_execution_events.execution_id -> mcp_executions(id)
--        - mcp_execution_events.server_id    -> mcp_servers(id)
--        - mcp_executions.server_id          -> mcp_servers(id)
--        - agent_run_events.run_id           -> agent_runs(id)
--      So deleting a parent record with immutable audit history fails safely (SQLSTATE 23503)
--      instead of attempting to cascade-delete append-only audit events.
--   3. Add nullable soft-delete / archive columns (`archived_at`) on mutable parent tables
--      so retention, offboarding, and deactivation workflows archive cleanly without erasing history.
--   4. Add supporting indexes for atomic approval lookup and tenant-scoped event retention queries.
--
-- See docs/operations/EVENT_RETENTION_POLICY.md for the regulated archive & purge procedure.

-- ── 1. Soft-delete / archive columns for safe retention ──────────────────────
ALTER TABLE mcp_servers
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE mcp_executions
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE agent_runs
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_mcp_servers_tenant_archived
  ON mcp_servers(owner_tenant_id, archived_at)
  WHERE archived_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_mcp_executions_tenant_archived
  ON mcp_executions(tenant_id, archived_at)
  WHERE archived_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_agent_runs_tenant_archived
  ON agent_runs(tenant_id, archived_at)
  WHERE archived_at IS NOT NULL;

-- ── 2. Replace ON DELETE CASCADE with ON DELETE RESTRICT on audit history FKs ─
DO $$
DECLARE
  fk_rec RECORD;
BEGIN
  -- mcp_execution_events.execution_id -> mcp_executions(id)
  FOR fk_rec IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE rel.relname = 'mcp_execution_events'
      AND con.contype = 'f'
      AND att.attname = 'execution_id'
  LOOP
    EXECUTE format('ALTER TABLE mcp_execution_events DROP CONSTRAINT %I', fk_rec.conname);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_mcp_exec_events_execution_restrict'
  ) THEN
    ALTER TABLE mcp_execution_events
      ADD CONSTRAINT fk_mcp_exec_events_execution_restrict
      FOREIGN KEY (execution_id) REFERENCES mcp_executions(id) ON DELETE RESTRICT;
  END IF;

  -- mcp_execution_events.server_id -> mcp_servers(id)
  FOR fk_rec IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE rel.relname = 'mcp_execution_events'
      AND con.contype = 'f'
      AND att.attname = 'server_id'
  LOOP
    EXECUTE format('ALTER TABLE mcp_execution_events DROP CONSTRAINT %I', fk_rec.conname);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_mcp_exec_events_server_restrict'
  ) THEN
    ALTER TABLE mcp_execution_events
      ADD CONSTRAINT fk_mcp_exec_events_server_restrict
      FOREIGN KEY (server_id) REFERENCES mcp_servers(id) ON DELETE RESTRICT;
  END IF;

  -- mcp_executions.server_id -> mcp_servers(id) (prevent server deletion from wiping executions)
  FOR fk_rec IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE rel.relname = 'mcp_executions'
      AND con.contype = 'f'
      AND att.attname = 'server_id'
  LOOP
    EXECUTE format('ALTER TABLE mcp_executions DROP CONSTRAINT %I', fk_rec.conname);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_mcp_executions_server_restrict'
  ) THEN
    ALTER TABLE mcp_executions
      ADD CONSTRAINT fk_mcp_executions_server_restrict
      FOREIGN KEY (server_id) REFERENCES mcp_servers(id) ON DELETE RESTRICT;
  END IF;

  -- agent_run_events.run_id -> agent_runs(id)
  FOR fk_rec IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE rel.relname = 'agent_run_events'
      AND con.contype = 'f'
      AND att.attname = 'run_id'
  LOOP
    EXECUTE format('ALTER TABLE agent_run_events DROP CONSTRAINT %I', fk_rec.conname);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_agent_run_events_run_restrict'
  ) THEN
    ALTER TABLE agent_run_events
      ADD CONSTRAINT fk_agent_run_events_run_restrict
      FOREIGN KEY (run_id) REFERENCES agent_runs(id) ON DELETE RESTRICT;
  END IF;
END $$;

-- ── 3. Re-assert append-only trigger presence (never weaken protection) ───────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_mcp_execution_events_no_mutation'
      AND tgrelid = 'mcp_execution_events'::regclass
  ) THEN
    RAISE EXCEPTION 'Expected append-only trigger trg_mcp_execution_events_no_mutation is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_agent_run_events_no_mutation'
      AND tgrelid = 'agent_run_events'::regclass
  ) THEN
    RAISE EXCEPTION 'Expected append-only trigger trg_agent_run_events_no_mutation is missing';
  END IF;
END $$;

-- ── 4. Supporting tenant & atomic approval indexes ───────────────────────────
CREATE INDEX IF NOT EXISTS idx_mcp_exec_events_tenant_created
  ON mcp_execution_events(tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mcp_approvals_pending_expires
  ON mcp_approvals(tenant_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_approval_requests_mcp_approval
  ON approval_requests(mcp_approval_id)
  WHERE mcp_approval_id IS NOT NULL;
