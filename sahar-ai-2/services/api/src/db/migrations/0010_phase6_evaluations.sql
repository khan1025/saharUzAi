-- ============================================================================
-- Migration 0010: SAHAR AI 2.0 Sub-Phase 6.4 — AI Evaluation Engine
-- Forward-only, additive migration. Does NOT modify migrations 0000-0009.
-- NOT applied automatically; requires approved staging/production rollout.
--
-- Scope:
--   1. `eval_datasets` — tenant-scoped versioned evaluation dataset containers.
--   2. `eval_dataset_versions` — immutable hashed version snapshots.
--   3. `eval_dataset_items` — immutable test cases linked to a dataset version.
--   4. `eval_tenant_configs` — tenant defaults, budgets, thresholds, and
--      `llm_judge_allowed_by_tenant` (defaults FALSE).
--   5. `eval_runs` — evaluation runs with reproducibility metadata, budgets,
--      optional LLM-as-Judge config, and gate status.
--   6. `eval_baselines` — human-approved versioned regression baselines.
--   7. `eval_results` — append-only per-item evaluation outputs & metrics.
--
-- Safety & Integrity:
--   - All foreign keys referencing historical/versioned records use
--     `ON DELETE RESTRICT`.
--   - Dataset versions, dataset items, and eval_results are protected by
--     append-only immutability triggers (`BEFORE UPDATE OR DELETE`).
--   - `eval_baselines` enforces `approved_by_is_agent = FALSE`.
--   - Zero raw secret values; dataset inputs and eval outputs are redacted
--     before persistence.
-- ============================================================================

-- ── 1. Evaluation Datasets ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS eval_datasets (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             TEXT NOT NULL,
  slug                  TEXT NOT NULL,
  name                  TEXT NOT NULL,
  description           TEXT,
  target_type           TEXT NOT NULL,
  active_version_id     UUID,
  latest_version_number INTEGER NOT NULL DEFAULT 0,
  created_by_user_id    TEXT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at           TIMESTAMPTZ,
  CONSTRAINT eval_datasets_target_check CHECK (target_type IN ('model', 'prompt', 'rag', 'agent', 'workflow')),
  CONSTRAINT eval_datasets_ver_num_check CHECK (latest_version_number >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_datasets_tenant_slug
  ON eval_datasets(tenant_id, slug);
CREATE INDEX IF NOT EXISTS idx_eval_datasets_tenant_target
  ON eval_datasets(tenant_id, target_type, created_at DESC)
  WHERE archived_at IS NULL;

-- ── 2. Immutable Dataset Versions ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS eval_dataset_versions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          TEXT NOT NULL,
  dataset_id         UUID NOT NULL REFERENCES eval_datasets(id) ON DELETE RESTRICT,
  version_number     INTEGER NOT NULL,
  schema_version     INTEGER NOT NULL DEFAULT 1,
  dataset_sha256     CHAR(64) NOT NULL,
  item_count         INTEGER NOT NULL,
  notes              TEXT,
  created_by_user_id TEXT NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT eval_ds_ver_number_check CHECK (version_number >= 1),
  CONSTRAINT eval_ds_ver_count_check CHECK (item_count BETWEEN 1 AND 500),
  CONSTRAINT eval_ds_ver_sha_len_check CHECK (char_length(dataset_sha256) = 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_ds_ver_dataset_num
  ON eval_dataset_versions(dataset_id, version_number);
CREATE INDEX IF NOT EXISTS idx_eval_ds_ver_tenant_hash
  ON eval_dataset_versions(tenant_id, dataset_sha256);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_eval_datasets_active_version'
  ) THEN
    ALTER TABLE eval_datasets
      ADD CONSTRAINT fk_eval_datasets_active_version
      FOREIGN KEY (active_version_id) REFERENCES eval_dataset_versions(id)
      ON DELETE RESTRICT;
  END IF;
END $$;

-- ── 3. Immutable Dataset Items ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS eval_dataset_items (
  id                             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                      TEXT NOT NULL,
  dataset_id                     UUID NOT NULL REFERENCES eval_datasets(id) ON DELETE RESTRICT,
  dataset_version_id             UUID NOT NULL REFERENCES eval_dataset_versions(id) ON DELETE RESTRICT,
  item_index                     INTEGER NOT NULL,
  input_json                     JSONB NOT NULL,
  expected_output_json           JSONB,
  expected_citation_doc_ids      UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  expected_chunk_ids             UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  expected_insufficient_evidence BOOLEAN NOT NULL DEFAULT FALSE,
  language                       TEXT NOT NULL DEFAULT 'en',
  category                       TEXT,
  tags                           TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  item_sha256                    CHAR(64) NOT NULL,
  created_at                     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT eval_ds_items_idx_check CHECK (item_index >= 0),
  CONSTRAINT eval_ds_items_lang_check CHECK (language IN ('uz', 'ru', 'en', 'multi')),
  CONSTRAINT eval_ds_items_sha_len_check CHECK (char_length(item_sha256) = 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_ds_items_ver_idx
  ON eval_dataset_items(dataset_version_id, item_index);
CREATE INDEX IF NOT EXISTS idx_eval_ds_items_tenant_dataset
  ON eval_dataset_items(tenant_id, dataset_id, dataset_version_id);

-- ── 4. Tenant Evaluation Configuration ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS eval_tenant_configs (
  tenant_id                  TEXT PRIMARY KEY,
  default_budget_usd_cap     NUMERIC(12,6) NOT NULL DEFAULT 1.000000,
  default_token_budget       INTEGER NOT NULL DEFAULT 100000,
  max_concurrency            INTEGER NOT NULL DEFAULT 2,
  item_timeout_ms            INTEGER NOT NULL DEFAULT 30000,
  max_items_per_run          INTEGER NOT NULL DEFAULT 500,
  default_top_k              INTEGER NOT NULL DEFAULT 5,
  llm_judge_allowed_by_tenant BOOLEAN NOT NULL DEFAULT FALSE,
  thresholds_json            JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by_user_id         TEXT,
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT eval_cfg_budget_pos CHECK (default_budget_usd_cap > 0),
  CONSTRAINT eval_cfg_tokens_pos CHECK (default_token_budget >= 1000),
  CONSTRAINT eval_cfg_conc_check CHECK (max_concurrency BETWEEN 1 AND 5),
  CONSTRAINT eval_cfg_timeout_check CHECK (item_timeout_ms BETWEEN 1000 AND 120000),
  CONSTRAINT eval_cfg_max_items_check CHECK (max_items_per_run BETWEEN 1 AND 500),
  CONSTRAINT eval_cfg_top_k_check CHECK (default_top_k BETWEEN 1 AND 20)
);

-- ── 5. Evaluation Runs ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS eval_runs (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            TEXT NOT NULL,
  dataset_id           UUID NOT NULL REFERENCES eval_datasets(id) ON DELETE RESTRICT,
  dataset_version_id   UUID NOT NULL REFERENCES eval_dataset_versions(id) ON DELETE RESTRICT,
  dataset_sha256       CHAR(64) NOT NULL,
  baseline_id          UUID,
  baseline_run_id      UUID REFERENCES eval_runs(id) ON DELETE RESTRICT,
  target_type          TEXT NOT NULL,
  target_config_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
  reproducibility_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  judge_enabled        BOOLEAN NOT NULL DEFAULT FALSE,
  judge_model          TEXT,
  judge_prompt_version TEXT,
  judge_config_json    JSONB,
  status               TEXT NOT NULL DEFAULT 'queued',
  gate_status          TEXT NOT NULL DEFAULT 'pending',
  budget_usd_cap       NUMERIC(12,6) NOT NULL,
  token_budget         INTEGER NOT NULL DEFAULT 100000,
  cost_usd_total       NUMERIC(12,6) NOT NULL DEFAULT 0,
  token_total          INTEGER NOT NULL DEFAULT 0,
  summary_metrics_json JSONB,
  regression_detected  BOOLEAN NOT NULL DEFAULT FALSE,
  cancel_requested     BOOLEAN NOT NULL DEFAULT FALSE,
  error_redacted       TEXT,
  lease_owner          TEXT,
  lease_expires_at     TIMESTAMPTZ,
  created_by_user_id   TEXT NOT NULL,
  started_at           TIMESTAMPTZ,
  completed_at         TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT eval_runs_target_check CHECK (target_type IN ('model', 'prompt', 'rag', 'agent', 'workflow')),
  CONSTRAINT eval_runs_status_check CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled', 'budget_exceeded')),
  CONSTRAINT eval_runs_gate_check CHECK (gate_status IN ('pending', 'pass', 'warning', 'fail')),
  CONSTRAINT eval_runs_budget_pos CHECK (budget_usd_cap > 0 AND cost_usd_total >= 0),
  CONSTRAINT eval_runs_tokens_check CHECK (token_budget >= 1 AND token_total >= 0),
  CONSTRAINT eval_runs_sha_len_check CHECK (char_length(dataset_sha256) = 64)
);

CREATE INDEX IF NOT EXISTS idx_eval_runs_tenant_created
  ON eval_runs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_eval_runs_tenant_dataset
  ON eval_runs(tenant_id, dataset_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_eval_runs_claimable
  ON eval_runs(status, lease_expires_at)
  WHERE status IN ('queued', 'running');

-- ── 6. Human-Approved Versioned Baselines ───────────────────────────────────
CREATE TABLE IF NOT EXISTS eval_baselines (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            TEXT NOT NULL,
  dataset_id           UUID NOT NULL REFERENCES eval_datasets(id) ON DELETE RESTRICT,
  dataset_sha256       CHAR(64) NOT NULL,
  target_type          TEXT NOT NULL,
  name                 TEXT NOT NULL,
  version_number       INTEGER NOT NULL,
  eval_run_id          UUID NOT NULL REFERENCES eval_runs(id) ON DELETE RESTRICT,
  is_active            BOOLEAN NOT NULL DEFAULT FALSE,
  thresholds_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
  summary_metrics_json JSONB NOT NULL,
  notes                TEXT,
  approved_by_user_id  TEXT NOT NULL,
  approved_by_is_agent BOOLEAN NOT NULL DEFAULT FALSE,
  approved_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT eval_baselines_target_check CHECK (target_type IN ('model', 'prompt', 'rag', 'agent', 'workflow')),
  CONSTRAINT eval_baselines_ver_pos CHECK (version_number >= 1),
  CONSTRAINT eval_baselines_human_only_check CHECK (approved_by_is_agent = FALSE),
  CONSTRAINT eval_baselines_sha_len_check CHECK (char_length(dataset_sha256) = 64)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_baselines_ds_target_ver
  ON eval_baselines(tenant_id, dataset_id, target_type, version_number);
CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_baselines_one_active
  ON eval_baselines(tenant_id, dataset_id, target_type)
  WHERE is_active = TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_eval_runs_baseline'
  ) THEN
    ALTER TABLE eval_runs
      ADD CONSTRAINT fk_eval_runs_baseline
      FOREIGN KEY (baseline_id) REFERENCES eval_baselines(id)
      ON DELETE RESTRICT;
  END IF;
END $$;

-- ── 7. Append-Only Evaluation Item Results ──────────────────────────────────
CREATE TABLE IF NOT EXISTS eval_results (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                  TEXT NOT NULL,
  eval_run_id                UUID NOT NULL REFERENCES eval_runs(id) ON DELETE RESTRICT,
  dataset_item_id            UUID NOT NULL REFERENCES eval_dataset_items(id) ON DELETE RESTRICT,
  item_index                 INTEGER NOT NULL,
  output_redacted_json       JSONB,
  deterministic_metrics_json JSONB NOT NULL,
  judge_metrics_json         JSONB,
  cited_handles              TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  invalid_citation_handles   TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  latency_ms                 INTEGER,
  tokens_used                INTEGER NOT NULL DEFAULT 0,
  cost_usd                   NUMERIC(12,6) NOT NULL DEFAULT 0,
  status                     TEXT NOT NULL,
  error_redacted             TEXT,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT eval_results_status_check CHECK (status IN ('passed', 'failed', 'error', 'skipped_budget')),
  CONSTRAINT eval_results_nonneg_check CHECK (item_index >= 0 AND tokens_used >= 0 AND cost_usd >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_eval_results_run_item
  ON eval_results(eval_run_id, dataset_item_id);
CREATE INDEX IF NOT EXISTS idx_eval_results_tenant_run_status
  ON eval_results(tenant_id, eval_run_id, status, item_index);

-- ── 8. Append-Only Immutability Triggers ────────────────────────────────────
CREATE OR REPLACE FUNCTION prevent_eval_immutable_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is strictly immutable; % is forbidden', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_eval_dataset_versions_immutable ON eval_dataset_versions;
CREATE TRIGGER trg_eval_dataset_versions_immutable
  BEFORE UPDATE OR DELETE ON eval_dataset_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_eval_immutable_mutation();

DROP TRIGGER IF EXISTS trg_eval_dataset_items_immutable ON eval_dataset_items;
CREATE TRIGGER trg_eval_dataset_items_immutable
  BEFORE UPDATE OR DELETE ON eval_dataset_items
  FOR EACH ROW EXECUTE FUNCTION prevent_eval_immutable_mutation();

DROP TRIGGER IF EXISTS trg_eval_results_immutable ON eval_results;
CREATE TRIGGER trg_eval_results_immutable
  BEFORE UPDATE OR DELETE ON eval_results
  FOR EACH ROW EXECUTE FUNCTION prevent_eval_immutable_mutation();
