-- ============================================================================
-- SAHAR AI 2.0 — Phase 2 Migration: Universal AI Provider Engine
-- Extends ai_models and usage_events, adds routing_logs for explainability.
-- ============================================================================

ALTER TABLE ai_models
  ADD COLUMN IF NOT EXISTS input_modalities jsonb NOT NULL DEFAULT '["text"]'::jsonb,
  ADD COLUMN IF NOT EXISTS output_modalities jsonb NOT NULL DEFAULT '["text"]'::jsonb,
  ADD COLUMN IF NOT EXISTS supports_streaming boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS supports_tools boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS supports_structured_outputs boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS supports_vision boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS supports_reasoning boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cached_input_cost_per_1m numeric(12, 6),
  ADD COLUMN IF NOT EXISTS pricing_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS availability_status text NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS speed_tier text NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS quality_tier text NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS is_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_verified_at timestamptz;

ALTER TABLE usage_events
  ADD COLUMN IF NOT EXISTS session_id text,
  ADD COLUMN IF NOT EXISTS routing_decision_id text,
  ADD COLUMN IF NOT EXISTS routing_mode text NOT NULL DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS cached_input_tokens integer,
  ADD COLUMN IF NOT EXISTS actual_cost_usd numeric(12, 6),
  ADD COLUMN IF NOT EXISTS cost_source text NOT NULL DEFAULT 'unavailable',
  ADD COLUMN IF NOT EXISTS error_code text,
  ADD COLUMN IF NOT EXISTS switched_via_fallback boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS routing_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  session_id text,
  routing_mode text NOT NULL,
  requested_provider text,
  requested_model text,
  selected_provider text NOT NULL,
  selected_model text NOT NULL,
  switched_from_primary boolean NOT NULL DEFAULT false,
  switch_reason text,
  explanation text NOT NULL,
  candidates_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_routing_logs_created ON routing_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_events_created ON usage_events (created_at DESC);
