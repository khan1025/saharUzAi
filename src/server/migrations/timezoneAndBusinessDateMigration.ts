import fs from 'fs';
import path from 'path';
import { getTashkentDateString, getUtcIsoString } from '../../utils/tashkentDate';
import { Order, DailySaleRecord, OfflineSaleRecord, CashbackLedgerEntry } from '../../types';
import type { DatabaseSchema } from '../../services/database';

export interface MigrationResult {
  success: boolean;
  backupPath?: string;
  ordersMigrated: number;
  offlineSalesMigrated: number;
  dailySalesMigrated: number;
  cashbackLedgerMigrated: number;
  errors: string[];
  appliedAt: string;
}

/**
 * Authoritative Timezone & Business Date Migration for SAHAR.UZ
 * Safely preserves all historical data, ensures UTC timestamps in DB,
 * and attaches exact Asia/Tashkent business_date to all transactions.
 */
export function runTimezoneAndBusinessDateMigration(
  db: DatabaseSchema,
  options?: { persistToFile?: boolean; dbFilePath?: string }
): MigrationResult {
  const result: MigrationResult = {
    success: false,
    ordersMigrated: 0,
    offlineSalesMigrated: 0,
    dailySalesMigrated: 0,
    cashbackLedgerMigrated: 0,
    errors: [],
    appliedAt: getUtcIsoString(),
  };

  const dbPath = options?.dbFilePath || path.resolve(process.cwd(), 'data/sahar_central_db.json');

  // 1. Safe Backup of original data
  if (options?.persistToFile !== false && fs.existsSync(dbPath)) {
    try {
      const backupDir = path.resolve(process.cwd(), 'data/backups');
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }
      const backupPath = path.join(backupDir, `db_backup_pre_timezone_migration_${Date.now()}.json`);
      fs.copyFileSync(dbPath, backupPath);
      result.backupPath = backupPath;
    } catch (err: any) {
      result.errors.push(`Backup creation failed: ${err.message}`);
    }
  }

  // 2. Migrate Orders
  if (Array.isArray(db.orders)) {
    db.orders.forEach((order: Order) => {
      try {
        const rawCreated = order.created_at || (order as any).createdAt || new Date().toISOString();
        const validUtcIso = getUtcIsoString(rawCreated);
        order.created_at = validUtcIso;
        if ((order as any).createdAt) (order as any).createdAt = validUtcIso;
        
        if (order.updated_at) {
          order.updated_at = getUtcIsoString(order.updated_at);
        }

        // Authoritative Asia/Tashkent business date
        order.business_date = getTashkentDateString(validUtcIso);
        result.ordersMigrated++;
      } catch (err: any) {
        result.errors.push(`Error migrating order ${order.id}: ${err.message}`);
      }
    });
  }

  // 3. Migrate Offline POS Sales
  if (Array.isArray(db.offline_sales)) {
    db.offline_sales.forEach((sale: OfflineSaleRecord) => {
      try {
        const rawDevice = sale.device_created_at || sale.createdAt || new Date().toISOString();
        const validDeviceIso = getUtcIsoString(rawDevice);
        sale.device_created_at = validDeviceIso;

        const rawServer = sale.server_created_at || sale.createdAt || validDeviceIso;
        sale.createdAt = getUtcIsoString(rawServer);
        sale.server_created_at = getUtcIsoString(rawServer);

        if (sale.synced_at) {
          sale.synced_at = getUtcIsoString(sale.synced_at);
        } else {
          sale.synced_at = sale.createdAt;
        }

        // Business date belongs to when transaction was performed on device in Asia/Tashkent
        sale.business_date = getTashkentDateString(validDeviceIso);
        result.offlineSalesMigrated++;
      } catch (err: any) {
        result.errors.push(`Error migrating offline sale ${sale.id}: ${err.message}`);
      }
    });
  }

  // 4. Migrate Daily Sales (Manual Register / Z-reports)
  if (Array.isArray(db.daily_sales)) {
    db.daily_sales.forEach((sale: DailySaleRecord) => {
      try {
        // Fix any initial mock sales: if id is 'sale-init-1' ensure fixed historical date 2026-09-10
        if (sale.id === 'sale-init-1' && (!sale.date || sale.date >= '2026-09-14')) {
          sale.date = '2026-09-10';
          sale.createdAt = '2026-09-10T06:59:24.915Z';
          sale.updatedAt = '2026-09-10T06:59:24.915Z';
          sale.note = "Do'kon savdosi (10-sentabr)";
        }
        if (sale.id === 'sale-init-2') {
          sale.date = '2026-09-09';
          sale.createdAt = '2026-09-09T06:59:24.915Z';
          sale.updatedAt = '2026-09-09T06:59:24.915Z';
          sale.note = "Kunlik savdo (9-sentabr)";
        }

        const validDateStr = sale.date && /^\d{4}-\d{2}-\d{2}$/.test(sale.date)
          ? sale.date
          : getTashkentDateString(sale.createdAt);

        sale.date = validDateStr;
        sale.business_date = validDateStr;
        if (sale.createdAt) {
          sale.createdAt = getUtcIsoString(sale.createdAt);
        }
        if (sale.updatedAt) {
          sale.updatedAt = getUtcIsoString(sale.updatedAt);
        }

        result.dailySalesMigrated++;
      } catch (err: any) {
        result.errors.push(`Error migrating daily sale ${sale.id}: ${err.message}`);
      }
    });
  }

  // 5. Migrate Cashback Ledger
  if (Array.isArray(db.cashback_ledger)) {
    // Deduplicate any repeated logs
    const seenTxKeys = new Set<string>();
    const cleanedLedger: CashbackLedgerEntry[] = [];

    db.cashback_ledger.forEach((entry: CashbackLedgerEntry) => {
      try {
        const key = `${entry.orderId || ''}_${entry.receiptNumber || ''}_${entry.type}_${entry.customerId}`;
        if (entry.orderId && seenTxKeys.has(key)) {
          // duplicate detected, skip
          return;
        }
        if (entry.orderId) {
          seenTxKeys.add(key);
        }

        const rawCreated = entry.createdAt || new Date().toISOString();
        const validUtc = getUtcIsoString(rawCreated);
        entry.createdAt = validUtc;
        entry.business_date = getTashkentDateString(validUtc);

        cleanedLedger.push(entry);
        result.cashbackLedgerMigrated++;
      } catch (err: any) {
        result.errors.push(`Error migrating cashback ledger ${entry.id}: ${err.message}`);
      }
    });

    db.cashback_ledger = cleanedLedger;
  }

  // Persist if required
  if (options?.persistToFile !== false && fs.existsSync(path.dirname(dbPath))) {
    try {
      fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf8');
    } catch (err: any) {
      result.errors.push(`Failed to save migrated database file: ${err.message}`);
    }
  }

  result.success = result.errors.length === 0;
  return result;
}
