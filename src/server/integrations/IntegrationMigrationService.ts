import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { DatabaseSchema } from '../../services/database';
import type { DatabaseMigrationRecord } from '../../types';
import { connectorRegistry } from './ConnectorRegistry';

export const INTEGRATION_MIGRATION_VERSION = '1.0.0-universal-integration-center';

export interface IntegrationMigrationReport {
  version: string;
  dryRun: boolean;
  executedAt: string;
  providersToSeed: number;
  connectorsToSeed: number;
  versionsToSeed: number;
  templatesToSeed: number;
  tablesEnsured: string[];
  existingBranchesDetected: number;
  existingSalesPreserved: number;
  existingOrdersPreserved: number;
  existingProductsPreserved: number;
  backupPath?: string;
  warnings: string[];
}

function createBackupFile(snapshot: DatabaseSchema, backupDir: string): string {
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.join(backupDir, `integration_migration_backup_${stamp}.json`);
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
  return filePath;
}

export function runIntegrationCenterMigration(
  sourceSchema: DatabaseSchema,
  options: {
    dryRun: boolean;
    actor?: { id?: string; name?: string };
    backupDir?: string;
  }
): {
  success: boolean;
  dryRun: boolean;
  report: IntegrationMigrationReport;
  migratedState?: DatabaseSchema;
  migrationRecord?: DatabaseMigrationRecord;
  error?: string;
} {
  const dryRun = options.dryRun !== false;
  const working: DatabaseSchema = dryRun ? JSON.parse(JSON.stringify(sourceSchema)) : sourceSchema;
  const now = new Date().toISOString();
  const warnings: string[] = [];

  let backupPath: string | undefined;
  if (!dryRun) {
    const dir = options.backupDir || path.resolve(process.cwd(), 'data', 'backups');
    backupPath = createBackupFile(JSON.parse(JSON.stringify(working)), dir);
  }

  const tablesEnsured = [
    'integration_providers',
    'integration_connectors',
    'integration_connector_versions',
    'integration_configurations',
    'integration_credentials',
    'branch_integrations',
    'register_integrations',
    'integration_templates',
    'integration_health_logs',
    'integration_audit_logs',
    'integration_webhooks',
    'webhook_events_queue',
    'payment_transactions',
    'payment_events',
    'payment_reconciliation',
    'fiscal_transactions',
    'fiscal_events',
    'fiscal_reconciliation',
    'connector_execution_logs',
    'integration_receipt_print_logs',
  ];

  for (const tbl of tablesEnsured) {
    if (!Array.isArray((working as any)[tbl])) {
      (working as any)[tbl] = [];
    }
  }
  if (!working.integration_settings) {
    working.integration_settings = {
      allow_sandbox_testing: true,
      require_server_callback_verification: true,
      auto_fiscalize_after_terminal_paid: true,
      auto_print_bank_slip: true,
      auto_print_fiscal_receipt: true,
      auto_print_sale_receipt: true,
      webhook_replay_window_seconds: 300,
      health_check_interval_seconds: 60,
      block_untrusted_connectors: true,
      updated_at: now,
      updated_by: options.actor?.name || 'IntegrationMigration',
    };
  }
  if (!Array.isArray(working.db_migrations)) {
    working.db_migrations = [];
  }

  const providers = connectorRegistry.getBuiltinProviders(now);
  const connectors = connectorRegistry.getBuiltinConnectorRecords(now);
  const versions = connectorRegistry.getBuiltinConnectorVersions(now);
  const templates = connectorRegistry.getBuiltinTemplates(now);

  const existingProviderIds = new Set((working.integration_providers || []).map((p) => p.id));
  const providersToSeed = providers.filter((p) => !existingProviderIds.has(p.id));
  working.integration_providers!.push(...providersToSeed);

  const existingConnectorIds = new Set((working.integration_connectors || []).map((c) => c.connector_id));
  const connectorsToSeed = connectors.filter((c) => !existingConnectorIds.has(c.connector_id));
  working.integration_connectors!.push(...connectorsToSeed);

  const existingVersionIds = new Set((working.integration_connector_versions || []).map((v) => v.id));
  const versionsToSeed = versions.filter((v) => !existingVersionIds.has(v.id));
  working.integration_connector_versions!.push(...versionsToSeed);

  const existingTplIds = new Set((working.integration_templates || []).map((t) => t.id));
  const templatesToSeed = templates.filter((t) => !existingTplIds.has(t.id));
  working.integration_templates!.push(...templatesToSeed);

  if (!process.env.INTEGRATION_VAULT_MASTER_KEY) {
    warnings.push(
      'INTEGRATION_VAULT_MASTER_KEY muhit o‘zgaruvchisi belgilanmagan — maxfiy kalitlarni doimiy saqlash uchun .env ga 64-hex kalit kiriting.'
    );
  }

  const report: IntegrationMigrationReport = {
    version: INTEGRATION_MIGRATION_VERSION,
    dryRun,
    executedAt: now,
    providersToSeed: providersToSeed.length,
    connectorsToSeed: connectorsToSeed.length,
    versionsToSeed: versionsToSeed.length,
    templatesToSeed: templatesToSeed.length,
    tablesEnsured,
    existingBranchesDetected: Array.isArray(working.branches) ? working.branches.length : 0,
    existingSalesPreserved: Array.isArray(working.offline_sales) ? working.offline_sales.length : 0,
    existingOrdersPreserved: Array.isArray(working.orders) ? working.orders.length : 0,
    existingProductsPreserved: Array.isArray(working.products) ? working.products.length : 0,
    backupPath,
    warnings,
  };

  let migrationRecord: DatabaseMigrationRecord | undefined;
  if (!dryRun) {
    migrationRecord = {
      id: `mig_ic_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      version: INTEGRATION_MIGRATION_VERSION,
      name: 'Universal Integration Center Schema & Catalog Seed',
      status: 'APPLIED',
      dry_run: false,
      backup_path: backupPath,
      applied_by: options.actor?.name || 'Super Admin',
      applied_at: now,
      summary: {
        total_products_migrated: report.existingProductsPreserved,
        total_orders_migrated: report.existingOrdersPreserved,
        total_sales_migrated: report.existingSalesPreserved,
        tables_ensured: report.tablesEnsured.length,
        warehouses_created: 0,
        registers_created: 0,
        reconciliation_flagged: 0,
      },
    };
    working.db_migrations.unshift(migrationRecord);
    working.integration_audit_logs!.unshift({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: 'ALL',
      actor_id: options.actor?.id || 'system',
      actor_name: options.actor?.name || 'Super Admin',
      actor_role: 'SUPER_ADMIN',
      action: 'MIGRATION_EXECUTED',
      entity_type: 'db_migration',
      entity_id: migrationRecord.id,
      summary: `Integration Center migration (${INTEGRATION_MIGRATION_VERSION}) muvaffaqiyatli qo‘llandi.`,
      created_at: now,
    });
  }

  return {
    success: true,
    dryRun,
    report,
    migratedState: dryRun ? working : undefined,
    migrationRecord,
  };
}

export function rollbackIntegrationCenterMigration(params: {
  backupPath: string;
}): {
  success: boolean;
  restoredSnapshot?: DatabaseSchema;
  error?: string;
} {
  try {
    if (!fs.existsSync(params.backupPath)) {
      return { success: false, error: 'Backup fayli topilmadi.' };
    }
    const raw = fs.readFileSync(params.backupPath, 'utf-8');
    const parsed = JSON.parse(raw) as DatabaseSchema;
    return { success: true, restoredSnapshot: parsed };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Rollback bajarishda xato.' };
  }
}
