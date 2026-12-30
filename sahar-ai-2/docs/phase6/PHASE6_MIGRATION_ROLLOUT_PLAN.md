# SAHAR AI 2.0 — Phase 6 Migration Inventory & Rollout Plan

**Document Status:** Inspection & Rollout Plan ONLY (**NO migrations applied; NO live database exists or was accessed**)  
**Migration Directory:** `sahar-ai-2/services/api/src/db/migrations/`  
**Total SQL Migrations:** **14 files** (`0000` through `0013`)  
**SQL vs Drizzle Parity:** **61 SQL tables / 60 Drizzle tables** (`sqlOnly: ["schema_migrations"]`, `drizzleOnly: []`, `dupCreates: 0`)  
**Applied Status (All 14 Migrations):** **`UNVERIFIED / NOT APPLIED`** (no live PostgreSQL database or `schema_migrations` ledger is accessible in this offline environment)

---

## 1. Non-Negotiable Migration Rules

1. **Historical Immutability:** Migrations `0000`–`0012` are historical and **MUST remain byte-for-byte unchanged**. After `0013` is applied in any shared environment, `0013` becomes permanently immutable as well. All future schema changes require new numbered forward-only migrations (`0014+`).
2. **No Automatic Startup Execution:** The API container (`CMD ["node", "services/api/dist/src/index.js"]`) does **not** run migrations on startup. Migrations run solely through a dedicated, explicitly authorized execution of `node services/api/dist/src/db/migrate.js`.
3. **Staging-Only Targeting:** Never run against SAHAR.UZ production or any database lacking explicit staging identity confirmation (`sahar-ai-2-staging-pg16`).
4. **Separate Explicit Authorization:** Infrastructure provisioning and schema migration execution are separate approval gates.

---

## 2. Complete Migration Inventory (`0000`–`0013`)

Every byte size and SHA-256 checksum below was freshly computed directly from the files on disk on `2026-12-25` (read-only inspection).

| # | Filename | Bytes | SHA-256 Checksum | Phase / Purpose | Depends On | Extensions | Tables Created (`61` total) | Key Indexes / Functions / Triggers | Applied Status |
|---|---|---:|---|---|---|---|---|---|---|
| `0000` | `0000_phase1_init.sql` | `12,926` | `c8bdddd0ab9bbac6580d8f4c1e9b8ddef619decf6ca0c15cb860651ce0511cd3` | Phase 1 core identity, providers, vault, conversations, MCP/skill/agent stubs, memories, KB, usage, automations, audit, ledger | None (base) | `vector`, `pgcrypto` | `users`, `ai_providers`, `ai_models`, `secret_vault_entries`, `conversations`, `messages`, `mcp_servers`, `mcp_tools`, `skills`, `skill_versions`, `agent_runs`, `approval_requests`, `memories`, `knowledge_documents`, `knowledge_chunks`, `usage_events`, `automations`, `audit_logs`, `schema_migrations` (`19`) | `7` indexes, `19` CHECKs | `UNVERIFIED` |
| `0001` | `0001_phase2_providers.sql` | `2,600` | `3848af524ac8cecd1b5f2dcb021775494affd77c2fc4a7c6bb50eb8e22ed3a42` | Phase 2 provider routing telemetry & model/usage columns | `0000` | — | `routing_logs` (`1`); alters `ai_models`, `usage_events` | `2` indexes (`idx_routing_logs_created`, `idx_usage_events_created`) | `UNVERIFIED` |
| `0002` | `0002_phase3_conversations_memory.sql` | `6,687` | `3e2bfb1891ef535537d44cfd591a1e6e6b024f90c3e36f513186019952f745de` | Phase 3 folders, branching messages, HNSW memory vectors, memory settings, attachments | `0000`, `0001` | `vector` | `conversation_folders`, `user_memory_settings`, `attachments` (`3`); alters `conversations`, `messages`, `memories` | `13` indexes (incl. `idx_memories_embedding_hnsw`, FTS), `5` CHECKs | `UNVERIFIED` |
| `0003` | `0003_phase3_security_remediation.sql` | `2,465` | `0ea28c757685ad2440a884ed80807cc5e5b750dd9806b5f958654d4553a9501e` | Phase 3 unique message sequencing & immutable `audit_logs` trigger | `0000`–`0002` | — | Alters `memories` (`0` new) | `2` unique indexes; `prevent_audit_log_mutation()` + `trg_audit_logs_no_update_delete`; `2` CHECKs | `UNVERIFIED` |
| `0004` | `0004_phase4_mcp_engine.sql` | `13,830` | `1ce557186ee00a6bab73e09147110eeed98e91d074520324e0371fb4771e641d` | Phase 4 MCP registry versions, vault refs, tool perms, approvals, executions, append-only events | `0000`–`0003` | — | `mcp_server_versions`, `mcp_credentials_references`, `mcp_tool_permissions`, `mcp_approvals`, `mcp_executions`, `mcp_execution_events` (`6`); alters `mcp_servers`, `mcp_tools` | `15` indexes; `prevent_mcp_execution_event_mutation()` + `trg_mcp_execution_events_no_mutation`; `18` CHECKs | `UNVERIFIED` |
| `0005` | `0005_phase5_agent_engine.sql` | `13,284` | `4f924abc151e0a03a1d862369f715b7941af5bf366bd4e92326bf7344693ddd4` | Phase 5 agent definitions, version snapshots, task steps, checkpoints, events, usage ledger | `0000`–`0004` | — | `agent_definitions`, `agent_definition_versions`, `agent_task_steps`, `agent_checkpoints`, `agent_run_events`, `agent_usage_ledger` (`6`); alters `agent_runs`, `approval_requests`, `automations` | `15` indexes; `prevent_agent_run_event_mutation()` + `trg_agent_run_events_no_mutation`; `13` CHECKs | `UNVERIFIED` |
| `0006` | `0006_phase5_integration_remediation.sql` | `6,446` | `6d59d47a40db0e9ab92b77bd618362c61627e6a03dbdd1e4f20e839b60413bc2` | Phase 5 `ON DELETE RESTRICT` + soft-archive `archived_at` for append-only audit preservation | `0004`, `0005` | — | Alters `mcp_servers`, `mcp_executions`, `agent_runs`, `mcp_execution_events`, `agent_run_events` (`0` new) | `6` indexes (incl. `idx_approval_requests_mcp_approval`) | `UNVERIFIED` |
| `0007` | `0007_phase6_hitl_workspace.sql` | `8,970` | `0c8046a94f1e66eeb5b3ab2af0dfacd312cb19909b420c13dcf23734ff994111` | Phase 6.5 HITL escalation policies, review comments, escalations, immutable checkpoints | `0004`–`0006` | — | `approval_escalation_policies`, `approval_review_comments`, `approval_escalations` (`3`); alters `agent_checkpoints`, `approval_requests`, `mcp_approvals` | `7` indexes; `3` immutable trigger functions + triggers (`agent_checkpoints`, `approval_review_comments`, `approval_escalations`); `16` CHECKs | `NOT APPLIED` |
| `0008` | `0008_phase6_knowledge_engine.sql` | `13,240` | `935d45d4f6f05fbfe32635bf5776143e1df54eff7e719ea0e37584916d9b32da` | Phase 6.2 multi-KB containers, memberships, doc versions, ingestion jobs, chunk HNSW + FTS | `0000`, `0002` | `vector` | `knowledge_bases`, `knowledge_base_memberships`, `knowledge_document_versions`, `knowledge_ingestion_jobs` (`4`); alters `knowledge_documents`, `knowledge_chunks` | `16` indexes (incl. `idx_knowledge_chunks_embedding_hnsw`, `content_fts`); `18` CHECKs | `NOT APPLIED` |
| `0009` | `0009_phase6_rag_v2.sql` | `7,517` | `ffbf7e7bdde0ad75e6b8c23436435d939de69b3a3a32c78602aedbbead7b9cff` | Phase 6.3 RAG tenant configs & immutable retrieval logs | `0008` | — | `rag_tenant_configs`, `rag_retrieval_logs` (`2`) | `4` indexes (incl. `idx_knowledge_chunks_rag_active`); `prevent_rag_retrieval_log_mutation()` + `trg_rag_retrieval_logs_immutable`; `13` CHECKs | `NOT APPLIED` |
| `0010` | `0010_phase6_evaluations.sql` | `14,325` | `477e606b80a99e4d12712db1413401402b1d92525034af95cdfcf701c19826bf` | Phase 6.4 eval datasets, immutable versions/items/results, configs, runs, baselines | `0000`–`0009` | — | `eval_datasets`, `eval_dataset_versions`, `eval_dataset_items`, `eval_tenant_configs`, `eval_runs`, `eval_baselines`, `eval_results` (`7`) | `13` indexes; `prevent_eval_immutable_mutation()` + `3` triggers; `26` CHECKs | `NOT APPLIED` |
| `0011` | `0011_phase6_workflows.sql` | `13,461` | `ab53277645e039fb42d90b597d8775ed54adf322e845870eebcff30dbe254977` | Phase 6.1 workflows, immutable published versions, runs, node runs, checkpoints, events | `0004`–`0007` | — | `workflows`, `workflow_versions`, `workflow_runs`, `workflow_node_runs`, `workflow_checkpoints`, `workflow_run_events` (`6`) | `13` indexes; `2` immutable trigger functions + `3` triggers; `16` CHECKs | `NOT APPLIED` |
| `0012` | `0012_phase6_marketplace.sql` | `6,689` | `e364b60fc65fa87a875dc1d6f3d70782d0ca2d2700c2e173302213eaa960ec1d` | Phase 6.6 curated/private marketplace templates, immutable versions, installations, append-only events | `0011` | — | `marketplace_templates`, `marketplace_template_versions`, `marketplace_installations`, `marketplace_package_events` (`4`) | `7` indexes; `2` immutable trigger functions + `2` triggers; `10` CHECKs | `NOT APPLIED` |
| `0013` | `0013_phase6_remediation_usage_tenant.sql` | `717` | `1b04f78d3a68b62351b78bc1561679f92c7c54f20c2fd62d2526102436046202` | Phase 6 remediation `DEF-01`: tenant scoping column & index on `usage_events` | `0000`, `0001` | — | Alters `usage_events` (`0` new) | `1` index (`idx_usage_events_tenant_created`) | `NOT APPLIED` |

**Note on Historical Parity:** Migrations `0000`–`0012` byte sizes match `PHASE6_FINAL_REMEDIATION_REPORT.md` exactly (`0000`:12926, `0001`:2600, `0002`:6687, `0003`:2465, `0004`:13830, `0005`:13284, `0006`:6446, `0007`:8970, `0008`:13240, `0009`:7517, `0010`:14325, `0011`:13461, `0012`:6689, `0013`:717).

---

## 3. Forward Compatibility & Deep-Dive: Migration `0013`

Exact SQL of `0013_phase6_remediation_usage_tenant.sql`:

```sql
ALTER TABLE usage_events
  ADD COLUMN IF NOT EXISTS tenant_id TEXT NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS idx_usage_events_tenant_created
  ON usage_events (tenant_id, created_at DESC);
```

- **Why Required:** Remediates `DEF-01` from `PHASE6_FINAL_INTEGRATION_AUDIT.md`. Without `tenant_id` on `usage_events`, SQL queries cannot isolate org-level or multi-tenant `SUPER_ADMIN` usage/cost records at the database layer.
- **Safety & Lock Characteristics (PostgreSQL 16):**
  - `ADD COLUMN ... NOT NULL DEFAULT 'default'` is a metadata-only catalog operation in PostgreSQL 11+ (does **not** rewrite existing table heap pages) while acquiring a brief `ACCESS EXCLUSIVE` lock on `usage_events`.
  - `CREATE INDEX IF NOT EXISTS` (without `CONCURRENTLY`) runs inside `migrate.ts`'s `BEGIN ... COMMIT` transaction and holds a `SHARE` lock (blocks concurrent writes on `usage_events` while indexing; safe on empty/small staging tables, schedule in a maintenance window if table grows large).
- **Backfill Behavior:** Existing rows inserted before `0013` read as `tenant_id = 'default'`. Historical rows belonging to individual users still retain `user_id` so they can be reconciled if ever required; they are never leaked into non-`'default'` org tenants.
- **Compatibility with Pre-`0013` Application Code:** Fully additive (`DEFAULT 'default'`), so pre-`0013` code inserting without `tenant_id` continues working cleanly. However, post-`0013` `UsageTrackerService` expects `tenant_id` to exist and **must not** be deployed against a DB where `0013` is unapplied.
- **Rollback Impact:** Because `0013` is forward-only and additive, normal rollback is reverting the API image (leaving `tenant_id` in place harmlessly) or restoring the pre-migration backup snapshot. Dropping `tenant_id` is **not** recommended after post-`0013` writes exist because multi-tenant cost attribution would be lost.

---

## 4. Runner Mechanics & Container Packaging Verification

- **Runner:** `services/api/src/db/migrate.ts`
  - Ensures `schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())` exists.
  - Lists `.sql` files in `path.join(__dirname, 'migrations')` sorted lexicographically (`0000` → `0013`).
  - Skips any filename already present in `schema_migrations`.
  - Validates resolved path stays inside `migrationsDir` (path-traversal guard).
  - Executes each pending file + ledger `INSERT` inside an explicit `BEGIN ... COMMIT` transaction with `ROLLBACK` on error.
  - **Operator Mapping Note (Drift D-4):** `migrate.ts` reads `env.sql.user` / `env.sql.password` (`SQL_USER` / `SQL_PASSWORD`), **not** `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD`. When running the Cloud Run Migration Job under `sahar-ai-2-migrator`, map the admin role username to `SQL_USER` and secret `SQL_ADMIN_PASSWORD` to `SQL_PASSWORD`.
- **Container Packaging (`DEF-04` Remediated):** `Dockerfile` `api-runtime` stage explicitly includes:
  ```dockerfile
  COPY --from=builder --chown=saharai:saharai /app/services/api/src/db/migrations ./services/api/dist/src/db/migrations
  ```
  This matches `path.join(__dirname, 'migrations')` when executing `services/api/dist/src/db/migrate.js`. *(Note: Docker image build/run has not yet been executed in this offline environment.)*

---

## 5. Controlled 11-Step Staging Rollout Procedure

Execute **only** after staging infrastructure is provisioned, all drift items (`D-1`–`D-5`) are resolved, and explicit written authorization is granted for database migrations.

1. **Verify Target Database Identity:** Confirm Cloud SQL connection string, project ID, instance name, and database name match `sahar-ai-2-staging:europe-west1:sahar-ai-2-staging-pg16` / `sahar_ai_2_staging`. Abort immediately if any string contains `prod`, `sahar-uz`, or `sahardana`.
2. **Confirm Not Production:** Cross-check `GCP` project number, VPC peering range (`10.40.0.0/26`), and Secret Manager secret versions belong exclusively to `sahar-ai-2-staging`.
3. **Create Pre-Migration On-Demand Backup:** Trigger an on-demand Cloud SQL backup labeled `pre-phase6-mig-YYYYMMDD-HHMM` before executing any DDL.
4. **Verify Backup Integrity:** Wait until Cloud SQL reports backup status `SUCCESSFUL` (verify backup ID and timestamp in release record). Do not proceed on `PENDING` or `FAILED`.
5. **Record Current `schema_migrations` State:** Query `SELECT filename, applied_at FROM schema_migrations ORDER BY filename;` (or record that the table does not yet exist on a fresh database). Store output in the rollout log.
6. **Review Pending Migrations & Checksums:** Compare local SHA-256 checksums of every pending `.sql` file against Section 2 above. Verify historical files (`0000`–`0012`) are unchanged. Review lock impact of any `ALTER TABLE` / `CREATE INDEX`.
7. **Obtain Separate Explicit Authorization:** Pause for human sign-off specifically approving the list of pending migration filenames and target instance.
8. **Apply Pending Migrations in Strict Order:** Run the one-shot migrator (`node services/api/dist/src/db/migrate.js`) with SA `sahar-ai-2-migrator`, `SQL_USER=<admin_role>`, and `SQL_PASSWORD` bound to Secret Manager `SQL_ADMIN_PASSWORD`. Verify exit code `0` and structured log lines showing each pending file applied cleanly.
9. **Verify Schema, Indexes, Triggers, Constraints & Least-Privilege Grants:**
   - Confirm `schema_migrations` contains all 14 rows (`0000`–`0013`).
   - Confirm `pg_extension` includes `vector` and `pgcrypto`.
   - Confirm total public table count = `61`.
   - Confirm `usage_events.tenant_id` (`NOT NULL`, default `'default'`) and `idx_usage_events_tenant_created` exist.
   - Confirm all append-only triggers exist (`trg_audit_logs_no_update_delete`, `trg_mcp_execution_events_no_mutation`, `trg_agent_run_events_no_mutation`, `trg_agent_checkpoints_no_mutation`, `trg_approval_review_comments_no_mutation`, `trg_approval_escalations_no_mutation`, `trg_rag_retrieval_logs_immutable`, `trg_eval_dataset_versions_immutable`, `trg_eval_dataset_items_immutable`, `trg_eval_results_immutable`, `trg_workflow_versions_immutable`, `trg_workflow_checkpoints_immutable`, `trg_workflow_run_events_immutable`, `trg_marketplace_version_immutable`, `trg_marketplace_event_append_only`).
   - Confirm `sahar_ai_app` runtime grants are least-privilege (`CONNECT`, `USAGE`, `SELECT/INSERT/UPDATE/DELETE` on operational tables, **`REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs`** and append-only event tables, no `CREATE`/DDL, no `SUPERUSER`).
10. **Run Post-Migration Smoke Tests:** Start/update the Cloud Run API revision with `sahar-ai-2-runner`, confirm `/healthz` (`200`) and `/readyz` (`200`, `postgres` + `pgvector` healthy), and run `scripts/staging/live-health-check.sh --execute --base-url https://<STAGING_URL>`.
11. **Verify Rollback & Recovery Readiness:** Record post-migration `schema_migrations` state, confirm the pre-migration backup ID remains retained, and confirm the previous API revision digest is documented for fast image rollback if acceptance tests fail.

---

## 6. Rollback & Recovery Matrix

| Failure Scenario | Action | Data Impact |
|---|---|---|
| **Migration fails mid-file** | `migrate.ts` automatically executes `ROLLBACK` for that single file's transaction and exits non-zero. Prior files committed cleanly. Fix root cause via new forward-only understanding; never edit an already-committed migration. | Atomic per file; no partial DDL inside the failed file. |
| **Post-migration API bug (schema OK)** | Roll back Cloud Run traffic to previous image revision (note: pre-`0013` code is compatible with `0013`, whereas pre-`0007` code should avoid calling Phase 6 endpoints). | Zero data loss. |
| **Severe migration/data corruption** | Stop API traffic, restore pre-migration Cloud SQL backup (Step 3) to an isolated recovery instance, verify checksums/row counts, then cut over connection name. | Restores database to exact pre-migration state. |
| **Accidental `DROP`/`DELETE` attempt on audit trail** | Blocked by PostgreSQL `ON DELETE RESTRICT` foreign keys (`0006`+), append-only triggers, and `sahar_ai_app` privilege revokes (`EVENT_RETENTION_POLICY.md`). | Audit trail preserved. |
