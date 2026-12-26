-- ============================================================================
-- Migration 0007: SAHAR AI 2.0 Sub-Phase 6.5 — Human-in-the-loop Workspace
-- Forward-only, additive migration. Does NOT modify migrations 0000-0006.
-- NOT applied automatically; requires approved staging/production rollout.
--
-- Scope:
--   1. Hardens agent_checkpoints with ON DELETE RESTRICT + append-only trigger
--      (closing the gap verified in Phase 6.0 P4).
--   2. Additively extends approval_requests & mcp_approvals with workspace
--      routing, SLA, and escalation metadata (zero duplicate approval tables).
--   3. Creates approval_escalation_policies (DB-enforced expire_deny timeout),
--      approval_review_comments (append-only), and approval_escalations (append-only).
-- ============================================================================

-- ── 1. Harden agent_checkpoints: ON DELETE RESTRICT + append-only trigger ────
DO $$
DECLARE
  fk_rec RECORD;
BEGIN
  FOR fk_rec IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY(con.conkey)
    WHERE rel.relname = 'agent_checkpoints'
      AND con.contype = 'f'
      AND att.attname = 'run_id'
  LOOP
    EXECUTE format('ALTER TABLE agent_checkpoints DROP CONSTRAINT %I', fk_rec.conname);
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_agent_checkpoints_run_restrict'
  ) THEN
    ALTER TABLE agent_checkpoints
      ADD CONSTRAINT fk_agent_checkpoints_run_restrict
      FOREIGN KEY (run_id) REFERENCES agent_runs(id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION prevent_agent_checkpoint_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'agent_checkpoints is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_agent_checkpoints_no_mutation ON agent_checkpoints;
CREATE TRIGGER trg_agent_checkpoints_no_mutation
  BEFORE UPDATE OR DELETE ON agent_checkpoints
  FOR EACH ROW
  EXECUTE FUNCTION prevent_agent_checkpoint_mutation();

-- ── 2. Additive workspace metadata on existing approval_requests ─────────────
-- Preserves approval_human_only_check, approval_status_check, approval_risk_check.
ALTER TABLE approval_requests
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'agent',
  ADD COLUMN IF NOT EXISTS source_ref_id UUID,
  ADD COLUMN IF NOT EXISTS assigned_to_user_id TEXT,
  ADD COLUMN IF NOT EXISTS escalation_level INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_requests_source_type_check') THEN
    ALTER TABLE approval_requests
      ADD CONSTRAINT approval_requests_source_type_check
      CHECK (source_type IN ('agent', 'mcp_tool', 'workflow'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'approval_requests_escalation_level_check') THEN
    ALTER TABLE approval_requests
      ADD CONSTRAINT approval_requests_escalation_level_check
      CHECK (escalation_level >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_approval_requests_inbox
  ON approval_requests(tenant_id, status, sla_due_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_approval_requests_assignee
  ON approval_requests(tenant_id, assigned_to_user_id, status)
  WHERE assigned_to_user_id IS NOT NULL;

-- ── 3. Additive workspace metadata on existing mcp_approvals ─────────────────
ALTER TABLE mcp_approvals
  ADD COLUMN IF NOT EXISTS assigned_to_user_id TEXT,
  ADD COLUMN IF NOT EXISTS escalation_level INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sla_due_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mcp_approvals_escalation_level_check') THEN
    ALTER TABLE mcp_approvals
      ADD CONSTRAINT mcp_approvals_escalation_level_check
      CHECK (escalation_level >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_mcp_approvals_inbox
  ON mcp_approvals(tenant_id, status, sla_due_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mcp_approvals_assignee
  ON mcp_approvals(tenant_id, assigned_to_user_id, status)
  WHERE assigned_to_user_id IS NOT NULL;

-- ── 4. Tenant SLA Escalation Policies (fail-closed expire_deny ONLY) ─────────
CREATE TABLE IF NOT EXISTS approval_escalation_policies (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              TEXT NOT NULL,
  risk_level             TEXT NOT NULL,
  warn_after_seconds     INTEGER NOT NULL,
  escalate_after_seconds INTEGER NOT NULL,
  max_ttl_seconds        INTEGER NOT NULL,
  escalate_to_role       TEXT NOT NULL,
  on_timeout             TEXT NOT NULL DEFAULT 'expire_deny',
  is_enabled             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT approval_esc_pol_risk_check CHECK (risk_level IN ('medium', 'high', 'critical')),
  CONSTRAINT approval_esc_pol_warn_pos CHECK (warn_after_seconds > 0),
  CONSTRAINT approval_esc_pol_esc_gt_warn CHECK (escalate_after_seconds > warn_after_seconds),
  CONSTRAINT approval_esc_pol_ttl_ge_esc CHECK (max_ttl_seconds >= escalate_after_seconds),
  CONSTRAINT approval_esc_pol_role_check CHECK (escalate_to_role IN ('ADMIN', 'SUPER_ADMIN')),
  CONSTRAINT approval_esc_pol_timeout_deny_only CHECK (on_timeout = 'expire_deny')
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_esc_pol_tenant_risk
  ON approval_escalation_policies(tenant_id, risk_level);

-- ── 5. Append-Only Approval Review Comments (incl. request_changes) ──────────
CREATE TABLE IF NOT EXISTS approval_review_comments (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            TEXT NOT NULL,
  approval_target_type TEXT NOT NULL,
  approval_target_id   UUID NOT NULL,
  author_user_id       TEXT NOT NULL,
  author_role          TEXT NOT NULL,
  comment_type         TEXT NOT NULL,
  body_redacted        TEXT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT approval_comments_target_type_check CHECK (approval_target_type IN ('approval_request', 'mcp_approval')),
  CONSTRAINT approval_comments_type_check CHECK (comment_type IN ('note', 'change_request', 'escalation_note', 'decision_rationale')),
  CONSTRAINT approval_comments_body_len_check CHECK (length(body_redacted) >= 1 AND length(body_redacted) <= 4000)
);

CREATE INDEX IF NOT EXISTS idx_approval_comments_target
  ON approval_review_comments(tenant_id, approval_target_type, approval_target_id, created_at ASC);

CREATE OR REPLACE FUNCTION prevent_approval_comment_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'approval_review_comments is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_approval_review_comments_no_mutation ON approval_review_comments;
CREATE TRIGGER trg_approval_review_comments_no_mutation
  BEFORE UPDATE OR DELETE ON approval_review_comments
  FOR EACH ROW
  EXECUTE FUNCTION prevent_approval_comment_mutation();

-- ── 6. Append-Only Approval Escalations History ──────────────────────────────
CREATE TABLE IF NOT EXISTS approval_escalations (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            TEXT NOT NULL,
  approval_target_type TEXT NOT NULL,
  approval_target_id   UUID NOT NULL,
  from_level           INTEGER NOT NULL,
  to_level             INTEGER NOT NULL,
  escalated_to_role    TEXT NOT NULL,
  reason               TEXT NOT NULL,
  action_taken         TEXT NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT approval_esc_target_type_check CHECK (approval_target_type IN ('approval_request', 'mcp_approval')),
  CONSTRAINT approval_esc_levels_check CHECK (from_level >= 0 AND to_level >= from_level),
  CONSTRAINT approval_esc_role_check CHECK (escalated_to_role IN ('ADMIN', 'SUPER_ADMIN')),
  CONSTRAINT approval_esc_action_check CHECK (action_taken IN ('warned', 'escalated', 'expired_denied'))
);

CREATE INDEX IF NOT EXISTS idx_approval_escalations_target
  ON approval_escalations(tenant_id, approval_target_type, approval_target_id, created_at ASC);

CREATE OR REPLACE FUNCTION prevent_approval_escalation_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'approval_escalations is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_approval_escalations_no_mutation ON approval_escalations;
CREATE TRIGGER trg_approval_escalations_no_mutation
  BEFORE UPDATE OR DELETE ON approval_escalations
  FOR EACH ROW
  EXECUTE FUNCTION prevent_approval_escalation_mutation();
