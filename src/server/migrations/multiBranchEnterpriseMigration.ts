import fs from 'fs';
import path from 'path';
import type { DatabaseSchema } from '../../services/database';
import type {
  Branch,
  BranchReconciliationItem,
  BranchWarehouse,
  CashRegister,
  DatabaseMigrationRecord,
  EnterpriseMigrationDryRunReport,
} from '../../types';

export const ENTERPRISE_MIGRATION_VERSION = '2.0.0-enterprise-multi-branch';

function resolveKnownBranch(branches: Branch[], rawRef?: string | null): Branch | undefined {
  const clean = String(rawRef || '').trim();
  if (!clean) return undefined;
  const upper = clean.toUpperCase();
  if (upper === 'ALL' || upper === 'GLOBAL' || /^barcha\s+filial/i.test(clean)) {
    return undefined;
  }
  const lower = clean.toLowerCase();
  return branches.find(
    (b) =>
      b.id === clean ||
      (b.code && b.code.toLowerCase() === lower) ||
      (b.warehouse_id && b.warehouse_id === clean) ||
      String(b.name || '').trim().toLowerCase() === lower ||
      String(b.branch_name || '').trim().toLowerCase() === lower
  );
}

function createTimestampedBackup(snapshot: DatabaseSchema, backupDir: string): string {
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `enterprise_migration_backup_${stamp}.json`);
  const tmpPath = `${backupPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf-8');
  fs.renameSync(tmpPath, backupPath);
  return backupPath;
}

export interface RunEnterpriseMigrationOptions {
  dryRun: boolean;
  actor?: { id?: string; name?: string };
  backupDir?: string;
  dbFilePath?: string;
}

export function runMultiBranchEnterpriseMigration(
  sourceSchema: DatabaseSchema,
  options: RunEnterpriseMigrationOptions
): {
  success: boolean;
  dryRun: boolean;
  report: EnterpriseMigrationDryRunReport;
  migrationRecord?: DatabaseMigrationRecord;
  backupPath?: string;
  migratedState?: DatabaseSchema;
  error?: string;
} {
  const dryRun = options.dryRun !== false;
  const working: DatabaseSchema = dryRun ? JSON.parse(JSON.stringify(sourceSchema)) : sourceSchema;

  const branches = Array.isArray(working.branches) ? working.branches : [];
  if (!Array.isArray(working.warehouses)) working.warehouses = [];
  if (!Array.isArray(working.cash_registers)) working.cash_registers = [];
  if (!Array.isArray(working.branch_inventory)) working.branch_inventory = [];
  if (!Array.isArray(working.branch_reconciliation_items)) working.branch_reconciliation_items = [];
  if (!Array.isArray(working.db_migrations)) working.db_migrations = [];

  const now = new Date().toISOString();
  const warnings: string[] = [];
  const branchIdDistribution: Record<string, number> = {};

  if (branches.length === 0) {
    warnings.push('Filiallar ro‘yxati bo‘sh. Ambiguous yozuvlar reconciliation navbatiga tushiriladi.');
  }

  let backupPath: string | undefined;
  if (!dryRun) {
    const backupDir = options.backupDir || path.resolve(process.cwd(), 'data', 'backups');
    backupPath = createTimestampedBackup(JSON.parse(JSON.stringify(working)), backupDir);
  }

  // 1. Ensure each branch has a BranchWarehouse and default CashRegister
  let warehousesToCreate = 0;
  let registersToCreate = 0;

  for (const br of branches) {
    const whId = br.warehouse_id || `wh-${br.id}`;
    const existingWh = working.warehouses.find((w) => w.id === whId || w.branch_id === br.id);
    if (!existingWh) {
      warehousesToCreate++;
      if (!dryRun) {
        const wh: BranchWarehouse = {
          id: whId,
          branch_id: br.id,
          branch_name: br.name,
          code: `WH-${br.code || br.id.slice(0, 6).toUpperCase()}`,
          name: `${br.name} — Asosiy Ombor`,
          is_primary: true,
          is_active: br.is_active !== false,
          status: br.is_active !== false ? 'ACTIVE' : 'INACTIVE',
          address: br.full_address || br.address,
          created_at: now,
          updated_at: now,
        };
        working.warehouses.push(wh);
        br.warehouse_id = whId;
      }
    }

    const existingReg = working.cash_registers.find((r) => r.branch_id === br.id);
    if (!existingReg) {
      registersToCreate++;
      if (!dryRun) {
        const reg: CashRegister = {
          id: `reg-${br.id}-1`,
          branch_id: br.id,
          branch_name: br.name,
          warehouse_id: whId,
          name: `${br.name} — Kassa №1`,
          code: `${(br.code || br.id.slice(0, 4)).toUpperCase()}-K1`,
          is_default: true,
          is_active: true,
          status: 'ACTIVE',
          assigned_cashier_ids: [],
          hardware_device_ids: [],
          created_at: now,
          updated_at: now,
        };
        working.cash_registers.push(reg);
      }
    }
  }

  // 2. Backfill warehouse_id ONLY where branch_id is already explicit and valid
  let branchInventoryToBackfillWarehouse = 0;
  for (const inv of working.branch_inventory) {
    if (!inv.warehouse_id && inv.branch_id) {
      const br = resolveKnownBranch(branches, inv.branch_id);
      if (br) {
        branchInventoryToBackfillWarehouse++;
        if (!dryRun) {
          inv.warehouse_id = br.warehouse_id || `wh-${br.id}`;
        }
      }
    }
  }

  // 3. Scan ALL operational, inventory, financial, and staff entities — NEVER guess branch_id!
  const existingReconKeys = new Set(
    working.branch_reconciliation_items.map((r) => `${r.entity_type}:${r.entity_id}`)
  );
  let ambiguousRecordsRequiringReview = 0;
  let recordsScanned = 0;
  const collectionCoverage: NonNullable<EnterpriseMigrationDryRunReport['collection_coverage']> = [];

  const scanBranchCollection = (
    collectionName: string,
    classification: 'BRANCH_OPERATIONAL' | 'BRANCH_INFRASTRUCTURE' | 'STAFF_ACCESS',
    records: any[],
    entityType: BranchReconciliationItem['entity_type'] | null,
    getSummary: (r: any) => string,
    optionsCol?: { skipReviewQueue?: boolean; note?: string; treatSuperAdminGlobal?: boolean }
  ) => {
    let resolvedCount = 0;
    let reviewCount = 0;
    for (const record of records || []) {
      if (!record) continue;
      recordsScanned++;
      if (optionsCol?.treatSuperAdminGlobal && String(record.role || '').toLowerCase() === 'super_admin') {
        resolvedCount++;
        continue;
      }
      const rawRefs: string[] = [];
      if (Array.isArray(record.assigned_branch_ids)) {
        rawRefs.push(...record.assigned_branch_ids.map(String));
      }
      const rawRef = String(record?.branch_id || record?.branchId || record?.branch || '').trim();
      if (rawRef) rawRefs.unshift(rawRef);

      const matched = rawRefs.map((r) => resolveKnownBranch(branches, r)).find(Boolean);
      if (matched) {
        resolvedCount++;
        branchIdDistribution[matched.id] = (branchIdDistribution[matched.id] || 0) + 1;
        continue;
      }

      reviewCount++;
      if (entityType && !optionsCol?.skipReviewQueue) {
        ambiguousRecordsRequiringReview++;
        const reconKey = `${entityType}:${record.id}`;
        if (!dryRun && record?.id && !existingReconKeys.has(reconKey)) {
          existingReconKeys.add(reconKey);
          working.branch_reconciliation_items!.push({
            id: `recon-mig-${entityType.toLowerCase()}-${record.id}`,
            entity_type: entityType,
            entity_id: String(record.id),
            legacy_branch_label: rawRef || undefined,
            summary: getSummary(record),
            amount_or_qty:
              Number(
                record.total ??
                  record.total_amount ??
                  record.amount ??
                  record.totalCost ??
                  record.remainingQuantity ??
                  record.quantity ??
                  0
              ) || undefined,
            created_at: record.created_at || record.createdAt || now,
            status: 'NEEDS_REVIEW',
            note: rawRef
              ? `Filial nomi/ID ("${rawRef}") faol filiallarga aniq mos kelmadi — qo‘lda tekshirish talab qilinadi.`
              : 'Yozuvda branch_id mavjud emas — taxminiy filial biriktirilmadi.',
          });
        }
      }
    }
    collectionCoverage.push({
      collection: collectionName,
      classification,
      total: (records || []).length,
      resolved_branch: resolvedCount,
      needs_review: reviewCount,
      ...(optionsCol?.note ? { note: optionsCol.note } : {}),
    });
  };

  scanBranchCollection('orders', 'BRANCH_OPERATIONAL', working.orders || [], 'order', (o) => `Buyurtma #${o.order_number || o.orderNumber || o.id}`);
  scanBranchCollection('offline_sales', 'BRANCH_OPERATIONAL', working.offline_sales || [], 'offline_sale', (s) => `POS savdo #${s.receiptNumber || s.receipt_number || s.id}`);
  scanBranchCollection('inbound_receipts', 'BRANCH_OPERATIONAL', working.inbound_receipts || [], 'inbound_receipt', (r) => `Kirim nakladnoyi #${r.receiptNumber || r.id}`);
  scanBranchCollection('product_batches', 'BRANCH_OPERATIONAL', working.product_batches || [], 'product_batch', (b) => `Partiya #${b.batchNumber || b.id} (${b.productName || b.productId || ''})`);
  scanBranchCollection('stock_movements', 'BRANCH_OPERATIONAL', working.stock_movements || [], 'stock_movement', (m) => `Ombor harakati #${m.id} (${m.product_name || m.type || ''})`);
  scanBranchCollection('inventory_movements', 'BRANCH_OPERATIONAL', working.inventory_movements || [], 'inventory_movement', (m) => `Inventar harakati #${m.id}`);
  scanBranchCollection('accounting_transactions', 'BRANCH_OPERATIONAL', working.accounting_transactions || [], 'accounting_transaction', (a) => `Buxgalteriya yozuvi #${a.id}: ${a.description || a.type || ''}`);
  scanBranchCollection('expenses', 'BRANCH_OPERATIONAL', working.expenses || [], 'expense', (e) => `Xarajat: ${e.description || e.category || e.id}`);
  scanBranchCollection('daily_closings', 'BRANCH_OPERATIONAL', (working as any).daily_closings || [], 'daily_closing', (d) => `Kun yopilishi #${d.id} (${d.date || ''})`);
  scanBranchCollection('cashback_ledger', 'BRANCH_OPERATIONAL', working.cashback_ledger || [], 'cashback_ledger', (c) => `Cashback yozuvi #${c.id}`);
  scanBranchCollection('bread_records', 'BRANCH_OPERATIONAL', working.bread_records || [], 'product_batch', (b) => `Non hisobi #${b.id}`);
  scanBranchCollection('pos_shifts', 'BRANCH_OPERATIONAL', working.pos_shifts || [], 'pos_shift', (sh) => `Kassa smenasi #${sh.id}`);
  scanBranchCollection('inventory_write_offs', 'BRANCH_OPERATIONAL', working.inventory_write_offs || [], 'write_off', (w) => `Hisobdan chiqarish #${w.id}`);
  scanBranchCollection('branch_inventory', 'BRANCH_INFRASTRUCTURE', working.branch_inventory || [], null, (i) => i.id, { skipReviewQueue: true, note: 'Filial kesimidagi qoldiq va narxlar' });
  scanBranchCollection('pos_employees', 'STAFF_ACCESS', working.pos_employees || [], null, (e) => e.full_name || e.employee_id, { skipReviewQueue: true, note: 'Kassir va filial xodimlari' });
  scanBranchCollection('couriers', 'STAFF_ACCESS', working.couriers || [], null, (c) => c.name || c.id, { skipReviewQueue: true, note: 'Kuryerlar filial biriktiruvi' });
  scanBranchCollection('admins', 'STAFF_ACCESS', working.admins || [], null, (a) => a.name || a.id, { skipReviewQueue: true, treatSuperAdminGlobal: true, note: 'Adminlar (super_admin global)' });
  scanBranchCollection('printers', 'BRANCH_INFRASTRUCTURE', working.printers || [], null, (p) => p.name || p.id, { skipReviewQueue: true, note: 'Mavjud legacy printerlar' });
  scanBranchCollection('cash_accounts', 'BRANCH_INFRASTRUCTURE', (working as any).cash_accounts || [], null, (c) => c.name || c.id, { skipReviewQueue: true, note: 'Kassa/Hisob raqamlar' });

  const globalCatalogs: Array<[string, any[], string]> = [
    ['products', working.products || [], 'Yagona master tovar katalogi (narx/qoldiq branch_inventory orqali)'],
    ['customers', working.customers || [], 'Yagona mijozlar bazasi'],
    ['suppliers', working.suppliers || [], 'Global ta’minotchilar katalogi'],
    ['supplier_products', working.supplier_products || [], 'Ta’minotchi–mahsulot narxlar bog‘lanishi'],
    ['categories', working.categories || [], 'Global kategoriyalar'],
    ['delivery_addresses', working.delivery_addresses || [], 'Mijoz yetkazib berish manzillari'],
    ['delivery_slots', working.delivery_slots || [], 'Yetkazib berish vaqt intervallari'],
    ['customer_loyalty_accounts', working.customer_loyalty_accounts || [], 'Sodiqlik/cashback balanslari'],
  ];
  let totalDatabaseRecordsAccounted = recordsScanned;
  for (const [colName, arr, note] of globalCatalogs) {
    const len = Array.isArray(arr) ? arr.length : 0;
    totalDatabaseRecordsAccounted += len;
    collectionCoverage.push({
      collection: colName,
      classification: 'GLOBAL_CATALOG',
      total: len,
      resolved_branch: 0,
      needs_review: 0,
      note,
    });
  }

  const report: EnterpriseMigrationDryRunReport = {
    version: ENTERPRISE_MIGRATION_VERSION,
    executed_at: now,
    dry_run: dryRun,
    records_scanned: recordsScanned,
    total_database_records_accounted: totalDatabaseRecordsAccounted,
    warehouses_to_create: warehousesToCreate,
    registers_to_create: registersToCreate,
    branch_inventory_to_backfill_warehouse: branchInventoryToBackfillWarehouse,
    ambiguous_records_requiring_review: ambiguousRecordsRequiringReview,
    branch_id_distribution: branchIdDistribution,
    collection_coverage: collectionCoverage,
    warnings,
    will_mutate: !dryRun,
    backup_path: backupPath,
  };

  if (dryRun) {
    return { success: true, dryRun: true, report };
  }

  const migrationRecord: DatabaseMigrationRecord = {
    id: `mig-${Date.now()}`,
    version: ENTERPRISE_MIGRATION_VERSION,
    name: 'Universal Multi-Branch Enterprise Infrastructure & Legacy Reconciliation',
    status: 'APPLIED',
    dry_run: false,
    applied_at: now,
    started_at: now,
    completed_at: new Date().toISOString(),
    applied_by: options.actor?.name || options.actor?.id || 'Super Admin',
    backup_path: backupPath,
    summary: {
      warehouses_created: warehousesToCreate,
      registers_created: registersToCreate,
      inventory_warehouses_backfilled: branchInventoryToBackfillWarehouse,
      reconciliation_queued: ambiguousRecordsRequiringReview,
    },
  };
  working.db_migrations.unshift(migrationRecord);

  if (options.dbFilePath) {
    const tmp = `${options.dbFilePath}.mig.tmp.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(working, null, 2), 'utf-8');
    fs.renameSync(tmp, options.dbFilePath);
  }

  return {
    success: true,
    dryRun: false,
    report,
    migrationRecord,
    backupPath,
    migratedState: working,
  };
}

export function rollbackMultiBranchEnterpriseMigration(
  backupPath: string,
  targetDbFilePath: string
): { success: boolean; error?: string; restoredFrom?: string; restoredData?: DatabaseSchema } {
  if (!backupPath || !fs.existsSync(backupPath)) {
    return { success: false, error: `Backup fayli topilmadi: ${backupPath}` };
  }
  try {
    const raw = fs.readFileSync(backupPath, 'utf-8');
    const parsed = JSON.parse(raw) as DatabaseSchema;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.products)) {
      return { success: false, error: 'Backup fayli yaroqsiz formatda' };
    }
    const tmp = `${targetDbFilePath}.rb.tmp.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(parsed, null, 2), 'utf-8');
    fs.renameSync(tmp, targetDbFilePath);
    return { success: true, restoredFrom: backupPath, restoredData: parsed };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Rollback bajarishda xatolik' };
  }
}
