# SAHAR AI 2.0 — Database Migration, Backup, Recovery & Rollback Runbook

> **Database:** Cloud SQL PostgreSQL 16 (`sahar-ai-2-staging-pg16`, private IP only, `europe-west1`)
> **Database Name:** `sahar_ai_2_staging`
> **Migrations Directory:** `sahar-ai-2/services/api/src/db/migrations/`
> **Execution Order:** `0000_phase1_init.sql` → `0001_phase2_providers.sql` → `0002_phase3_conversations_memory.sql` → `0003_phase3_security_remediation.sql`
> **Runner:** `sahar-ai-2/services/api/src/db/migrate.ts` (`npm --prefix sahar-ai-2 run db:migrate --workspace @sahar-ai/api`)

---

## 1. Mandatory Pre-Migration Snapshot

**Never run migrations without a fresh on-demand backup**, even in staging:
```bash
gcloud sql backups create \
  --instance=sahar-ai-2-staging-pg16 \
  --project=sahar-ai-2-staging \
  --description="pre-migration-phase3-$(date -u +%Y%m%dT%H%M%SZ)"

# Confirm backup succeeded (status: SUCCESSFUL)
gcloud sql backups list \
  --instance=sahar-ai-2-staging-pg16 \
  --project=sahar-ai-2-staging \
  --limit=3
```

---

## 2. Executing Migrations (`0000` → `0001` → `0002` → `0003`)

Because Cloud SQL PostgreSQL 16 has **no public IP**, execute migrations either from:
- A dedicated Cloud Run Job using `sahar-ai-2-migrator` SA + Cloud SQL Auth Proxy mount + `SQL_ADMIN_PASSWORD` secret, **or**
- An operator workstation running `cloud-sql-proxy` locally against the private IP via IAP tunnel.

Set migration environment variables (never export `SQL_ADMIN_PASSWORD` into shell history; fetch from Secret Manager):
```bash
export SQL_HOST=/cloudsql/sahar-ai-2-staging:europe-west1:sahar-ai-2-staging-pg16
export SQL_PORT=5432
export SQL_DB_NAME=sahar_ai_2_staging
export SQL_USER=postgres
export SQL_PASSWORD="$(gcloud secrets versions access latest --secret=sahar-ai-2-staging-sql-admin-password --project=sahar-ai-2-staging)"
export SQL_SSL=false

npm --prefix sahar-ai-2 run db:migrate --workspace @sahar-ai/api
```
`migrate.ts` wraps each file in `BEGIN ... COMMIT` and records applied filenames in `schema_migrations`, making reruns idempotent.

---

## 3. Post-Migration Verification Queries

Connect via `psql` (over Cloud SQL Auth Proxy) and run all checks below:

```sql
-- 1. PostgreSQL version (must be 16.x)
SELECT version();

-- 2. pgvector extension installed
SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';

-- 3. Migration ledger (must list 0000, 0001, 0002, 0003)
SELECT filename, applied_at FROM schema_migrations ORDER BY filename;

-- 4. Expected Phase 1-3 tables
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 5. Verify GIN, unique, & HNSW vector indexes
SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
    'idx_conversations_owner_updated',
    'idx_conversations_folder',
    'idx_conversations_parent',
    'idx_conversations_title_fts',
    'uq_messages_conv_seq_ver',
    'uq_messages_root_ver',
    'idx_memories_expires',
    'idx_memories_content_fts',
    'idx_memories_embedding_hnsw',
    'idx_attachments_conv'
  )
ORDER BY indexname;

-- 6. Verify CHECK constraints on memories
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conname IN (
  'memories_category_check',
  'memories_retention_check',
  'memories_confidence_range_check',
  'memories_importance_range_check'
);

-- 7. Verify append-only trigger on audit_logs
SELECT tgname, tgenabled
FROM pg_trigger
WHERE tgname = 'trg_audit_logs_no_update_delete';

-- 8. Verify embedding column dimension is strictly vector(1536)
SELECT table_name, column_name, format_type(atttypid, atttypmod) AS col_type
FROM information_schema.columns c
JOIN pg_attribute a ON a.attname = c.column_name
JOIN pg_class cl ON cl.oid = a.attrelid AND cl.relname = c.table_name
WHERE c.table_schema = 'public'
  AND c.table_name = 'memories'
  AND c.column_name = 'embedding';
-- Expected: vector(1536)
```

### Grant Least-Privilege Runtime Access to `sahar_ai_app`
```sql
GRANT CONNECT ON DATABASE sahar_ai_2_staging TO sahar_ai_app;
GRANT USAGE ON SCHEMA public TO sahar_ai_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sahar_ai_app;
-- audit_logs is strictly append-only (enforced both by IAM grants and trigger trg_audit_logs_no_update_delete)
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM sahar_ai_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sahar_ai_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sahar_ai_app;
-- Note: For future tables requiring append-only semantics, explicitly REVOKE UPDATE, DELETE, TRUNCATE after creation.
```

---

## 4. Backup & Point-in-Time Recovery (PITR)

Configured in `sahar-ai-2/infra/terraform/data.tf`:
- **Daily automated backups:** 03:00 UTC, 7 retained backups
- **Point-in-Time Recovery (PITR):** Enabled, 7 days transaction log retention
- **GCS Attachments:** 7-day bucket-level `softDeletePolicy` (`604800s`)

### Restore Cloud SQL to a New Instance (Non-Destructive)
```bash
gcloud sql instances clone sahar-ai-2-staging-pg16 sahar-ai-2-staging-pg16-restore \
  --point-in-time="YYYY-MM-DDTHH:MM:SSZ" \
  --project=sahar-ai-2-staging
```
Always validate restored data before repointing Cloud Run `SQL_HOST`.

### Restore a Soft-Deleted GCS Object (Within 7 Days)
```bash
gcloud storage objects list gs://sahar-ai-2-staging-attachments/** --soft-deleted
gcloud storage restore gs://sahar-ai-2-staging-attachments/private/<ownerId>/<attachmentId>#<generation>
```

---

## 5. Rollback & Teardown Cleanup

### Application Rollback (Zero Schema Loss)
Route Cloud Run traffic back to the previous healthy revision:
```bash
gcloud run services update-traffic sahar-ai-2-api \
  --region=europe-west1 \
  --project=sahar-ai-2-staging \
  --to-revisions=<PREVIOUS_REVISION>=100
```

### Schema Rollback
Restore the pre-migration snapshot created in Section 1 (do **not** run destructive `DROP TABLE` ad-hoc against staging data).

### Complete Staging Teardown (ONLY When Explicitly Approved)
1. Empty test objects from `gs://sahar-ai-2-staging-attachments` (note: soft-deleted objects clear automatically after 7d).
2. Set `enable_deletion_protection = false` in `staging.tfvars` and apply once to disable protection flags.
3. Run `terraform destroy -var-file=staging.tfvars`.
4. Confirm zero remaining compute, SQL, Redis, or NAT resources in `sahar-ai-2-staging`.
