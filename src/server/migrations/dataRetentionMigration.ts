import fs from 'fs';
import path from 'path';
import { Product, ProductLifecycleStatus, CustomerVisibility, StockStatus } from '../../types';
import type { DatabaseSchema } from '../../services/database';

export interface DataRetentionMigrationResult {
  success: boolean;
  backupPath?: string;
  productsMigrated: number;
  categoriesPreserved: number;
  customersPreserved: number;
  ordersPreserved: number;
  inboundPreserved: number;
  errors: string[];
  appliedAt: string;
}

/**
 * SAHAR.UZ Data Retention Policy & Product Lifecycle Migration
 *
 * Core Principle: "Once stored, never physically deleted."
 *
 * 1. Ensures every product has explicit:
 *    - lifecycle_status: 'ACTIVE' | 'ARCHIVED'
 *    - customer_visibility: 'VISIBLE' | 'HIDDEN'
 *    - stock_status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'
 * 2. When stock === 0:
 *    - Product record remains in database
 *    - stock_status = 'OUT_OF_STOCK'
 *    - customer_visibility = 'HIDDEN' (Hidden from customers)
 *    - lifecycle_status = 'ACTIVE' (Visible in Admin Panel)
 * 3. When stock > 0:
 *    - stock_status = 'IN_STOCK' / 'LOW_STOCK'
 *    - customer_visibility = 'VISIBLE' (Automatically visible in customer catalog)
 *    - lifecycle_status = 'ACTIVE'
 * 4. When Admin / Super Admin archives product:
 *    - lifecycle_status = 'ARCHIVED'
 *    - customer_visibility = 'HIDDEN'
 *    - Record stays in database forever
 */
export function runDataRetentionMigration(
  db: DatabaseSchema,
  options?: { persistToFile?: boolean; dbFilePath?: string }
): DataRetentionMigrationResult {
  const result: DataRetentionMigrationResult = {
    success: false,
    productsMigrated: 0,
    categoriesPreserved: Array.isArray(db.categories) ? db.categories.length : 0,
    customersPreserved: Array.isArray(db.customers) ? db.customers.length : 0,
    ordersPreserved: Array.isArray(db.orders) ? db.orders.length : 0,
    inboundPreserved: Array.isArray(db.inbound_receipts) ? db.inbound_receipts.length : 0,
    errors: [],
    appliedAt: new Date().toISOString(),
  };

  const dbPath = options?.dbFilePath || path.resolve(process.cwd(), 'data/sahar_central_db.json');

  // 1. Safe Backup of original data before migration
  if (options?.persistToFile !== false && fs.existsSync(dbPath)) {
    try {
      const backupDir = path.resolve(process.cwd(), 'data/backups');
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }
      const backupPath = path.join(backupDir, `sahar_backup_pre_data_retention_${Date.now()}.json`);
      fs.copyFileSync(dbPath, backupPath);
      result.backupPath = backupPath;
    } catch (err: any) {
      result.errors.push(`Backup creation failed: ${err.message}`);
    }
  }

  // 2. Migrate and normalize Products
  if (Array.isArray(db.products)) {
    db.products.forEach((product: Product) => {
      try {
        const rawStock = product.stock_quantity ?? product.stockQuantity ?? 0;
        const stockQty = Math.max(0, Number(rawStock) || 0);
        const lowStockThresh = product.low_stock_threshold ?? product.lowStockThreshold ?? 10;

        product.stock_quantity = stockQty;
        product.stockQuantity = stockQty;
        product.low_stock_threshold = lowStockThresh;
        product.lowStockThreshold = lowStockThresh;

        const isArchived =
          product.lifecycle_status === 'ARCHIVED' ||
          product.lifecycleStatus === 'ARCHIVED' ||
          product.status === 'archived' ||
          product.is_active === false ||
          product.is_deleted === true;

        if (isArchived) {
          // Explicitly Archived Product
          product.lifecycle_status = 'ARCHIVED';
          product.lifecycleStatus = 'ARCHIVED';
          product.customer_visibility = 'HIDDEN';
          product.customerVisibility = 'HIDDEN';
          product.stock_status = stockQty > 0 ? (stockQty <= lowStockThresh ? 'LOW_STOCK' : 'IN_STOCK') : 'OUT_OF_STOCK';
          product.stockStatus = product.stock_status;
          product.is_active = false;
          product.is_available = false;
          product.inStock = false;
          product.is_deleted = true;
          product.isDeleted = true;
          product.status = 'archived';
        } else {
          // Active Lifecycle Product
          product.lifecycle_status = 'ACTIVE';
          product.lifecycleStatus = 'ACTIVE';
          product.is_active = true;
          product.is_deleted = false;
          product.isDeleted = false;

          if (stockQty <= 0) {
            // OUT OF STOCK: Kept in database, hidden from customer catalog, visible in admin panel
            product.stock_status = 'OUT_OF_STOCK';
            product.stockStatus = 'OUT_OF_STOCK';
            product.customer_visibility = 'HIDDEN';
            product.customerVisibility = 'HIDDEN';
            product.is_available = false;
            product.inStock = false;
            product.status = 'out_of_stock';
          } else {
            // IN STOCK: Visible in customer catalog and admin panel
            const currentStockStatus: StockStatus = stockQty <= lowStockThresh ? 'LOW_STOCK' : 'IN_STOCK';
            product.stock_status = currentStockStatus;
            product.stockStatus = currentStockStatus;
            product.customer_visibility = 'VISIBLE';
            product.customerVisibility = 'VISIBLE';
            product.is_available = true;
            product.inStock = true;
            product.status = 'active';
          }
        }

        // Ensure category and compatibility fields
        if (!product.categoryId && product.category_id) product.categoryId = product.category_id;
        if (!product.category_id && product.categoryId) product.category_id = product.categoryId;
        if (!product.nameUz && product.name_uz) product.nameUz = product.name_uz;
        if (!product.name_uz && product.nameUz) product.name_uz = product.nameUz;
        if (!product.nameRu) product.nameRu = product.name_ru || product.name_uz;
        if (!product.name_ru) product.name_ru = product.nameRu || product.name_uz;
        if (!product.descriptionUz && product.description_uz) product.descriptionUz = product.description_uz;
        if (!product.description_uz && product.descriptionUz) product.description_uz = product.descriptionUz;

        result.productsMigrated++;
      } catch (err: any) {
        result.errors.push(`Product migration error (${product.id}): ${err.message}`);
      }
    });
  }

  // 3. Ensure Categories are preserved with is_active flag
  if (Array.isArray(db.categories)) {
    db.categories.forEach((cat) => {
      if (cat.is_active === undefined && cat.isActive === undefined) {
        cat.is_active = true;
        cat.isActive = true;
      }
    });
  }

  result.success = result.errors.length === 0;
  return result;
}
