-- ============================================================================
-- SAHAR AI 2.0 — Sub-Phase 6.6: Automation Marketplace (Forward-Only Migration)
-- Status: AUTHORED / UNAPPLIED — Do NOT modify migrations 0000–0011.
-- Tables:
--   1. marketplace_templates
--   2. marketplace_template_versions (immutable once published/verified)
--   3. marketplace_installations (draft_disabled by default; links to workflows)
--   4. marketplace_package_events (append-only import/export/lifecycle history)
-- Security invariants:
--   - ON DELETE RESTRICT on all relational references (no cascade loss).
--   - Imported templates default draft, is_enabled=FALSE, source_verified=FALSE.
--   - Zero raw secrets/credentials/user PII stored in manifests or events.
-- ============================================================================

CREATE TABLE IF NOT EXISTS marketplace_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  summary TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'general'
    CHECK (category IN (
      'operations',
      'customer_support',
      'knowledge_rag',
      'sales_crm',
      'finance',
      'governance',
      'general'
    )),
  source TEXT NOT NULL
    CHECK (source IN ('internal', 'platform_curated', 'imported')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'disabled', 'archived')),
  source_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  active_version_id UUID,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_by_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  archived_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_marketplace_templates_scope_slug
  ON marketplace_templates (COALESCE(tenant_id, '__platform__'), slug);

CREATE INDEX IF NOT EXISTS idx_marketplace_templates_catalog
  ON marketplace_templates (source, category, status, updated_at DESC)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS marketplace_template_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES marketplace_templates(id) ON DELETE RESTRICT,
  tenant_id TEXT,
  version_semver TEXT NOT NULL,
  manifest_json JSONB NOT NULL,
  required_mcp_tools TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  required_roles TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  embedding_dimensions_required INTEGER
    CHECK (embedding_dimensions_required IS NULL OR embedding_dimensions_required = 1536),
  package_sha256 CHAR(64) NOT NULL
    CHECK (char_length(package_sha256) = 64),
  security_scan_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (security_scan_status IN ('pending', 'passed', 'rejected')),
  security_findings_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  published_by_user_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_marketplace_tpl_ver_semver
  ON marketplace_template_versions (template_id, version_semver);

CREATE INDEX IF NOT EXISTS idx_marketplace_tpl_ver_sha
  ON marketplace_template_versions (package_sha256);

CREATE TABLE IF NOT EXISTS marketplace_installations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  template_id UUID NOT NULL REFERENCES marketplace_templates(id) ON DELETE RESTRICT,
  template_version_id UUID NOT NULL REFERENCES marketplace_template_versions(id) ON DELETE RESTRICT,
  installed_workflow_id UUID REFERENCES workflows(id) ON DELETE RESTRICT,
  parameter_bindings_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  status TEXT NOT NULL DEFAULT 'draft_disabled'
    CHECK (status IN ('draft_disabled', 'active', 'disabled', 'uninstalled')),
  idempotency_key TEXT,
  installed_by_user_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_marketplace_installations_tenant_idem
  ON marketplace_installations (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_marketplace_installations_tenant_created
  ON marketplace_installations (tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS marketplace_package_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id TEXT NOT NULL,
  event_type TEXT NOT NULL
    CHECK (event_type IN (
      'export',
      'preview',
      'validate',
      'import',
      'install',
      'publish',
      'disable',
      'archive'
    )),
  template_id UUID REFERENCES marketplace_templates(id) ON DELETE RESTRICT,
  template_version_id UUID REFERENCES marketplace_template_versions(id) ON DELETE RESTRICT,
  workflow_id UUID REFERENCES workflows(id) ON DELETE RESTRICT,
  package_sha256 CHAR(64)
    CHECK (package_sha256 IS NULL OR char_length(package_sha256) = 64),
  outcome TEXT NOT NULL
    CHECK (outcome IN ('allowed', 'denied', 'error')),
  actor_user_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  request_id TEXT,
  summary_redacted_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketplace_pkg_events_tenant_created
  ON marketplace_package_events (tenant_id, created_at DESC);

-- Immutability guard: published marketplace template versions cannot be altered or deleted.
CREATE OR REPLACE FUNCTION prevent_published_marketplace_version_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'marketplace_template_versions rows cannot be deleted';
  END IF;
  IF OLD.published_at IS NOT NULL THEN
    RAISE EXCEPTION 'Published marketplace_template_versions row % is immutable', OLD.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_marketplace_version_immutable ON marketplace_template_versions;
CREATE TRIGGER trg_marketplace_version_immutable
  BEFORE UPDATE OR DELETE ON marketplace_template_versions
  FOR EACH ROW
  EXECUTE FUNCTION prevent_published_marketplace_version_mutation();

-- Append-only guard: marketplace_package_events cannot be mutated or deleted.
CREATE OR REPLACE FUNCTION prevent_marketplace_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'marketplace_package_events is append-only; % is forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_marketplace_event_append_only ON marketplace_package_events;
CREATE TRIGGER trg_marketplace_event_append_only
  BEFORE UPDATE OR DELETE ON marketplace_package_events
  FOR EACH ROW
  EXECUTE FUNCTION prevent_marketplace_event_mutation();
