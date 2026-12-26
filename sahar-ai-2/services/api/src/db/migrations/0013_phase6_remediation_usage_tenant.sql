-- SAHAR AI 2.0 — Forward-Only Remediation Migration 0013
-- Remediates Phase 6 Final Integration Audit finding DEF-01:
-- Adds explicit tenant_id scoping to usage_events so multi-tenant analytics
-- queries never mix usage/cost records across organizations or users.
--
-- SAFETY:
--   - Forward-only, additive, idempotent.
--   - Does NOT modify historical migrations 0000-0012.
--   - Existing rows safely backfill to 'default'.
--   - Do NOT apply automatically; apply only through controlled release gate.

ALTER TABLE usage_events
  ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS idx_usage_events_tenant_created
  ON usage_events (tenant_id, created_at DESC);
