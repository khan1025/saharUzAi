# SAHAR AI 2.0 — Append-Only Event Retention & Safe Deletion Policy

**Status:** Active (enforced via forward-only migration `0006_phase5_integration_remediation.sql`)  
**Applies to:** `mcp_execution_events`, `mcp_executions`, `mcp_servers`, `agent_run_events`, `agent_runs`

## 1. Design Principle
Immutable audit trails (`mcp_execution_events`, `agent_run_events`) are protected by PostgreSQL `BEFORE UPDATE OR DELETE` triggers (`trg_mcp_execution_events_no_mutation` and `trg_agent_run_events_no_mutation`). Those triggers are **never disabled or weakened** during normal application operations.

Previously, `ON DELETE CASCADE` on parent foreign keys conflicted with those triggers and risked either failing unpredictably mid-cascade or implying silent audit history erasure. Migration `0006` replaces those foreign keys with **`ON DELETE RESTRICT`** and introduces nullable `archived_at` soft-delete columns on parent tables.

## 2. Foreign-Key Referential Integrity
- `mcp_execution_events.execution_id → mcp_executions(id)` (`ON DELETE RESTRICT`)
- `mcp_execution_events.server_id → mcp_servers(id)` (`ON DELETE RESTRICT`)
- `mcp_executions.server_id → mcp_servers(id)` (`ON DELETE RESTRICT`)
- `agent_run_events.run_id → agent_runs(id)` (`ON DELETE RESTRICT`)

Attempting a hard `DELETE` against a parent record that has immutable execution/run audit events fails deterministically with PostgreSQL SQLSTATE `23503` (foreign-key restrict violation), preserving tenant-scoped audit history.

## 3. Application Deactivation & Retention Strategy
1. **Standard deactivation (immediate):**
   - Disable the MCP server (`is_enabled = false`) or mark parent rows archived (`archived_at = now()`) scoped by `tenant_id` / `owner_tenant_id`.
   - Application read queries filter out archived records by default while retaining full audit traceability for compliance and security investigations.
2. **Data-subject erasure (DSAR / GDPR):**
   - Do **not** hard-delete audit events containing only redacted operational metadata.
   - Redact PII fields on mutable parent records where legally required and set `archived_at = now()`.
   - Because `details_redacted` and `output_preview_redacted` are scrubbed via `redactMcpSecrets` before insert, secrets and credentials must never be stored in append-only event tables.
3. **Cold-storage archival & governed purge (future DBA runbook):**
   - After the approved compliance retention window expires, export tenant-partitioned rows from `mcp_execution_events` / `agent_run_events` to immutable WORM cloud storage (e.g., GCS Bucket Lock) with SHA-256 manifest verification.
   - Only after verified export and written dual-operator approval may a dedicated privileged break-glass DBA maintenance window purge expired partitions—never the runtime API database role.
