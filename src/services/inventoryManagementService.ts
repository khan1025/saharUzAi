/**
 * SAHAR.UZ — Professional Inventarizatsiya, Shtrix-kod, Srok & Narx Yorlig'i Moduli
 * "Sahardan arzon narxlar!"
 *
 * Full FEFO/FIFO stock management, barcode scanner integration,
 * expiry tier tracking, inventory audits (kamomad/ortiqcha),
 * double-entry accounting reconciliation, price history, and mini-printer label engine.
 */

import { db } from './database';
import { accountingEngine } from './accountingEngine';
import {
  Product,
  ProductVariant,
  ProductBatch,
  InventoryAuditSession,
  InventoryAuditItem,
  PrintJob,
  StockMovement,
  UnitType,
} from '../types';

export interface BarcodeLookupResult {
  found: boolean;
  product?: Product;
  variant?: ProductVariant;
  matchedVariant?: ProductVariant;
  batches: ProductBatch[];
  totalStock: number;
  earliestExpiryDate?: string;
  daysToExpiry?: number;
  expiryTier?: 'HEALTHY' | 'NOTICE_30' | 'WARNING_14' | 'CRITICAL_7' | 'EMERGENCY_3' | 'EXPIRED';
  isSaleBlocked: boolean;
  message?: string;
}

export interface ExpiryTierGroup {
  tier: 'EXPIRED' | 'EMERGENCY_3' | 'CRITICAL_7' | 'WARNING_14' | 'NOTICE_30' | 'HEALTHY';
  labelUz: string;
  labelRu: string;
  badgeClass: string;
  count: number;
  totalQuantity: number;
  totalCostValue: number;
  totalSaleValue: number;
  batches: ProductBatch[];
}

export interface WarehouseFinancialValuation {
  totalSkuCount: number;
  totalStockUnits: number;
  totalValuationAtCost: number;
  totalValuationAtSale: number;
  potentialGrossProfit: number;
  grossMarginPercent: number;
  expiringCostAtRisk: number;
  expiredLossValue: number;
}

class InventoryManagementService {
  /**
   * Fast Barcode / QR / SKU Lookup
   * O(1) indexed lookup through db
   */
  public lookupBarcode(code: string): BarcodeLookupResult {
    if (!code || !code.trim()) {
      return { found: false, batches: [], totalStock: 0, isSaleBlocked: false, message: 'Kiritilgan kod bo‘sh' };
    }

    const clean = code.trim();
    const match = db.findProductAndVariantByBarcode(clean);
    const product = match?.product || db.getProductByBarcode(clean);

    if (!product) {
      return {
        found: false,
        batches: [],
        totalStock: 0,
        isSaleBlocked: false,
        message: '⚠️ Ushbu shtrix-kod bazada topilmadi',
      };
    }

    const matchedVariant = match?.variant;
    const allBatches = db.getProductBatches(product.id);
    const activeBatches = allBatches.filter(
      (b) => b.remainingQuantity > 0 && b.status !== 'DISPOSED' && b.status !== 'RETURNED'
    );

    // Calculate total stock from matched variant or active batches or product stock
    const batchStockSum = activeBatches.reduce((sum, b) => sum + b.remainingQuantity, 0);
    const totalStock = matchedVariant
      ? Number(matchedVariant.stockQuantity || 0)
      : Math.max(batchStockSum, product.stock_quantity ?? product.stockQuantity ?? 0);

    // Calculate earliest expiry date
    let earliestExpiryDate: string | undefined;
    let daysToExpiry: number | undefined;
    let expiryTier: 'HEALTHY' | 'NOTICE_30' | 'WARNING_14' | 'CRITICAL_7' | 'EMERGENCY_3' | 'EXPIRED' = 'HEALTHY';
    let isSaleBlocked = Boolean(product.is_sale_blocked);

    if (activeBatches.length > 0) {
      const sortedByExpiry = [...activeBatches].sort(
        (a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime()
      );
      earliestExpiryDate = sortedByExpiry[0].expiryDate;
      const now = new Date();
      now.setHours(0, 0, 0, 0);
      const exp = new Date(earliestExpiryDate);
      exp.setHours(0, 0, 0, 0);
      daysToExpiry = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

      if (daysToExpiry < 0) {
        expiryTier = 'EXPIRED';
        isSaleBlocked = true;
      } else if (daysToExpiry <= 3) {
        expiryTier = 'EMERGENCY_3';
      } else if (daysToExpiry <= 7) {
        expiryTier = 'CRITICAL_7';
      } else if (daysToExpiry <= 14) {
        expiryTier = 'WARNING_14';
      } else if (daysToExpiry <= 30) {
        expiryTier = 'NOTICE_30';
      } else {
        expiryTier = 'HEALTHY';
      }
    }

    return {
      found: true,
      product,
      variant: matchedVariant,
      matchedVariant,
      batches: activeBatches,
      totalStock,
      earliestExpiryDate,
      daysToExpiry,
      expiryTier,
      isSaleBlocked,
      message: 'Mahsulot topildi',
    };
  }

  /**
   * Register a new product with barcode, srok, unit, weight/volume, and initial batch
   * Enforces barcode uniqueness!
   */
  public registerProductWithBarcode(input: {
    nameUz: string;
    nameRu?: string;
    barcode: string;
    categoryId?: string;
    unit?: UnitType;
    weightVolume?: string; // e.g. "120 g", "1 kg", "0.5 L"
    manufacturer?: string;
    supplier?: string;
    costPrice: number;
    salePrice: number;
    initialQuantity?: number;
    arrivalDate?: string;
    manufactureDate?: string;
    expiryDate?: string;
    branch?: string;
    createdBy?: string;
  }): { success: boolean; product?: Product; batch?: ProductBatch; error?: string } {
    const cleanBarcode = input.barcode.trim();
    if (!cleanBarcode) {
      return { success: false, error: 'Shtrix-kod kiritilishi shart!' };
    }

    // Uniqueness check
    const existing = db.getProductByBarcode(cleanBarcode);
    if (existing) {
      return {
        success: false,
        error: `Bu shtrix-kod allaqachon "${existing.name_uz || existing.nameUz}" mahsulotiga biriktirilgan!`,
      };
    }

    const now = new Date().toISOString();
    const initialQty = Math.max(0, input.initialQuantity || 0);

    // 1. Create product in DB
    const newProduct = db.insertProduct({
      name_uz: input.nameUz,
      name_ru: input.nameRu || input.nameUz,
      nameUz: input.nameUz,
      nameRu: input.nameRu || input.nameUz,
      barcode: cleanBarcode,
      category_id: input.categoryId || 'cat-kundalik',
      categorySlug: 'kundalik',
      price: input.salePrice,
      cost_price: input.costPrice,
      costPrice: input.costPrice,
      unit: input.unit || 'dona',
      weight_volume: input.weightVolume,
      weightVolume: input.weightVolume,
      manufacturer: input.manufacturer,
      supplier_name: input.supplier,
      stock_quantity: initialQty,
      stockQuantity: initialQty,
      stock_status: initialQty > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
      is_available: true,
      inStock: initialQty > 0,
      image: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=500&auto=format&fit=crop&q=80',
    });

    let createdBatch: ProductBatch | undefined;

    // 2. If initial quantity > 0, record batch + stock movement + accounting
    if (initialQty > 0) {
      const arrDate = input.arrivalDate || new Date().toISOString().slice(0, 10);
      const expDate =
        input.expiryDate || new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);

      createdBatch = db.addProductBatch({
        batchNumber: `BATCH-${arrDate.replace(/-/g, '')}-01`,
        productId: newProduct.id,
        productName: newProduct.name_uz || newProduct.nameUz || input.nameUz,
        barcode: cleanBarcode,
        quantity: initialQty,
        remainingQuantity: initialQty,
        arrivalDate: arrDate,
        manufactureDate: input.manufactureDate,
        expiryDate: expDate,
        costPrice: input.costPrice,
        salePrice: input.salePrice,
        branch: input.branch || 'Bosh do‘kon',
        supplier: input.supplier,
        sourceType: 'barcode',
        createdBy: input.createdBy || 'Admin',
        status: 'ACTIVE',
      });

      // Stock Movement Log
      const movement: StockMovement = {
        id: `sm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        product_id: newProduct.id,
        product_name: newProduct.name_uz || newProduct.nameUz || input.nameUz,
        type: 'PURCHASE_IN',
        quantity: initialQty,
        cost_price: input.costPrice,
        balance_after: initialQty,
        reference_id: createdBatch.id,
        date: arrDate,
        created_by: input.createdBy || 'Admin',
        created_at: now,
      };
      db.insertStockMovement(movement);

      // Financial accounting entry
      accountingEngine.postTransaction({
        type: 'PURCHASE',
        sourceAccount: 'SUPPLIER_PAYABLES',
        destinationAccount: 'INVENTORY',
        amount: initialQty * input.costPrice,
        description: `Boshlang‘ich tovar kirimi (Shtrix-kod): ${input.nameUz} (${initialQty} dona)`,
        referenceId: createdBatch.id,
        createdBy: input.createdBy || 'Admin',
        date: arrDate,
      });
    }

    return { success: true, product: newProduct, batch: createdBatch };
  }

  /**
   * FEFO (First Expired, First Out) Sale Stock Deduction
   * Selects batches with earliest expiry first and deducts sequentially.
   */
  public executeFEFOSaleDeduction(
    productId: string,
    quantityToDeduct: number,
    referenceId?: string,
    soldBy?: string,
    allowExpiredOverride = false
  ): {
    success: boolean;
    deductions: { batchId: string; batchNumber: string; expiryDate: string; deducted: number }[];
    error?: string;
  } {
    const product = db.getProductById(productId);
    if (!product) return { success: false, deductions: [], error: 'Mahsulot topilmadi' };

    const batches = db.getProductBatches(productId).filter((b) => b.remainingQuantity > 0);

    // Sort by Expiry Date ASC (earliest expiring first)
    const sortedBatches = [...batches].sort(
      (a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime()
    );

    const now = new Date();
    now.setHours(0, 0, 0, 0);

    // Check if earliest batch is expired
    if (sortedBatches.length > 0 && !allowExpiredOverride) {
      const expDate = new Date(sortedBatches[0].expiryDate);
      expDate.setHours(0, 0, 0, 0);
      if (expDate.getTime() < now.getTime()) {
        return {
          success: false,
          deductions: [],
          error: `⚠️ Sotuv bloklandi: Partiya #${sortedBatches[0].batchNumber} yaroqlilik muddati (${sortedBatches[0].expiryDate}) tugagan! Yaroqsiz deb chiqarish (spisanie) yoki admin tasdig'i talab etiladi.`,
        };
      }
    }

    let remainingToDeduct = quantityToDeduct;
    const deductions: { batchId: string; batchNumber: string; expiryDate: string; deducted: number }[] = [];

    for (const batch of sortedBatches) {
      if (remainingToDeduct <= 0) break;

      const take = Math.min(batch.remainingQuantity, remainingToDeduct);
      const newRemaining = batch.remainingQuantity - take;
      remainingToDeduct -= take;

      db.updateProductBatch(batch.id, {
        remainingQuantity: newRemaining,
        status: newRemaining === 0 ? 'SOLD_OUT' : batch.status,
      });

      deductions.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        deducted: take,
      });
    }

    // Update Product stock and total sold counter
    const currentStock = product.stock_quantity ?? product.stockQuantity ?? 0;
    const newStock = Math.max(0, currentStock - quantityToDeduct);
    const totalSold = (product.total_sold_quantity || 0) + quantityToDeduct;

    db.updateProduct(product.id, {
      stock_quantity: newStock,
      stockQuantity: newStock,
      total_sold_quantity: totalSold,
      stock_status: newStock <= 0 ? 'OUT_OF_STOCK' : newStock <= 10 ? 'LOW_STOCK' : 'IN_STOCK',
      inStock: newStock > 0,
    });

    // Record StockMovement SALE_OUT
    const movement: StockMovement = {
      id: `sm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      product_id: product.id,
      product_name: product.name_uz || product.nameUz || '',
      type: 'SALE_OUT',
      quantity: quantityToDeduct,
      cost_price: product.cost_price || product.costPrice || 0,
      balance_after: newStock,
      reference_id: referenceId,
      date: new Date().toISOString().slice(0, 10),
      created_by: soldBy || 'Kassir / Tizim',
      created_at: new Date().toISOString(),
    };
    db.insertStockMovement(movement);

    return { success: true, deductions };
  }

  /**
   * Sroki O'tgan / Shikastlangan Mahsulotni Yaroqsiz Deb Chiqarish (Spisanie / Loss Write-Off)
   * Deducts stock, marks batch DISPOSED/DAMAGED, creates accounting loss entry.
   */
  public writeOffExpiredOrDamaged(input: {
    productId: string;
    batchId?: string;
    quantity: number;
    reason: 'SROK_OTGAN' | 'SHIKASTLANGAN' | 'YOQOTISH';
    conductedBy: string;
    notes?: string;
  }): { success: boolean; lossAmount: number; error?: string } {
    const product = db.getProductById(input.productId);
    if (!product) return { success: false, lossAmount: 0, error: 'Mahsulot topilmadi' };

    const costPrice = product.cost_price ?? product.costPrice ?? 0;
    const lossAmount = input.quantity * costPrice;
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();

    // 1. Deduct from batch
    if (input.batchId) {
      const batches = db.getProductBatches(product.id);
      const batch = batches.find((b) => b.id === input.batchId);
      if (batch) {
        const newRem = Math.max(0, batch.remainingQuantity - input.quantity);
        db.updateProductBatch(batch.id, {
          remainingQuantity: newRem,
          status: newRem === 0 ? 'DISPOSED' : batch.status,
          notes: `${batch.notes || ''} [Spisanie: ${input.quantity} dona, Sabab: ${input.reason}]`.trim(),
        });
      }
    } else {
      // Deduct from earliest batches
      let rem = input.quantity;
      const batches = db.getProductBatches(product.id).filter((b) => b.remainingQuantity > 0);
      const sorted = [...batches].sort(
        (a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime()
      );
      for (const b of sorted) {
        if (rem <= 0) break;
        const take = Math.min(b.remainingQuantity, rem);
        rem -= take;
        db.updateProductBatch(b.id, {
          remainingQuantity: b.remainingQuantity - take,
          status: b.remainingQuantity - take === 0 ? 'DISPOSED' : b.status,
        });
      }
    }

    // 2. Update Product Stock
    const curStock = product.stock_quantity ?? product.stockQuantity ?? 0;
    const newStock = Math.max(0, curStock - input.quantity);
    const totalWrittenOff = (product.total_written_off_quantity || 0) + input.quantity;

    db.updateProduct(product.id, {
      stock_quantity: newStock,
      stockQuantity: newStock,
      total_written_off_quantity: totalWrittenOff,
      stock_status: newStock <= 0 ? 'OUT_OF_STOCK' : newStock <= 10 ? 'LOW_STOCK' : 'IN_STOCK',
      inStock: newStock > 0,
    });

    // 3. Record StockMovement LOSS
    const movement: StockMovement = {
      id: `sm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      product_id: product.id,
      product_name: product.name_uz || product.nameUz || '',
      type: 'LOSS',
      quantity: input.quantity,
      cost_price: costPrice,
      balance_after: newStock,
      reference_id: input.batchId || `spisanie-${Date.now()}`,
      date: today,
      created_by: input.conductedBy || 'Admin',
      created_at: now,
    };
    db.insertStockMovement(movement);

    // 4. Double-Entry Accounting: Debit EXPENSES (Loss), Credit INVENTORY
    accountingEngine.postTransaction({
      type: 'EXPENSE',
      sourceAccount: 'INVENTORY',
      destinationAccount: 'EXPENSES',
      amount: lossAmount,
      description: `Spisanie (${input.reason}): ${product.name_uz || product.nameUz} - ${input.quantity} dona x ${costPrice.toLocaleString()} so'm`,
      referenceId: input.batchId || movement.id,
      createdBy: input.conductedBy || 'Admin',
      date: today,
    });

    // 5. Audit Log
    db.insertAuditLog({
      action: 'STOCK_WRITE_OFF',
      target_entity: 'product',
      admin_id: input.conductedBy || 'Admin',
      admin_name: input.conductedBy || 'Admin',
      admin_role: 'ADMIN',
      details: `Spisanie: ${product.name_uz || product.nameUz}, ${input.quantity} dona, Zarar: ${lossAmount.toLocaleString()} so'm. Sabab: ${input.reason}`,
    });

    return { success: true, lossAmount };
  }

  /**
   * Supplierga qaytarish (Supplier Return)
   * Deducts stock and reduces supplier debt accordingly.
   */
  public returnBatchToSupplier(input: {
    productId: string;
    batchId?: string;
    quantity: number;
    supplierId?: string;
    conductedBy: string;
    reason?: string;
  }): { success: boolean; creditAmount: number; error?: string } {
    const product = db.getProductById(input.productId);
    if (!product) return { success: false, creditAmount: 0, error: 'Mahsulot topilmadi' };

    const costPrice = product.cost_price ?? product.costPrice ?? 0;
    const creditAmount = input.quantity * costPrice;
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();

    // 1. Deduct from batch
    if (input.batchId) {
      const batch = db.getProductBatches().find((b) => b.id === input.batchId);
      if (batch) {
        const newRem = Math.max(0, batch.remainingQuantity - input.quantity);
        db.updateProductBatch(batch.id, {
          remainingQuantity: newRem,
          status: newRem === 0 ? 'RETURNED' : batch.status,
        });
      }
    }

    // 2. Deduct product stock
    const curStock = product.stock_quantity ?? product.stockQuantity ?? 0;
    const newStock = Math.max(0, curStock - input.quantity);
    db.updateProduct(product.id, {
      stock_quantity: newStock,
      stockQuantity: newStock,
      stock_status: newStock <= 0 ? 'OUT_OF_STOCK' : newStock <= 10 ? 'LOW_STOCK' : 'IN_STOCK',
    });

    // 3. Record StockMovement
    const movement: StockMovement = {
      id: `sm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      product_id: product.id,
      product_name: product.name_uz || product.nameUz || '',
      type: 'ADJUSTMENT',
      quantity: input.quantity,
      cost_price: costPrice,
      balance_after: newStock,
      reference_id: `return-${Date.now()}`,
      date: today,
      created_by: input.conductedBy || 'Admin',
      created_at: now,
    };
    db.insertStockMovement(movement);

    // 4. Adjust Supplier Debt if supplier known
    if (input.supplierId) {
      const supplier = db.getSupplierById(input.supplierId);
      if (supplier) {
        supplier.current_debt = Math.max(0, supplier.current_debt - creditAmount);
        supplier.updated_at = now;
        db.updateSupplier(supplier);
      }
    }

    // 5. Accounting Entry: Debit ACCOUNTS_PAYABLE, Credit INVENTORY
    accountingEngine.postTransaction({
      type: 'SUPPLIER_PAYMENT',
      sourceAccount: 'INVENTORY',
      destinationAccount: 'SUPPLIER_PAYABLES',
      amount: creditAmount,
      description: `Supplierga tovar qaytarildi: ${product.name_uz || product.nameUz} (${input.quantity} dona). Firma qarzi kamaytirildi.`,
      referenceId: movement.id,
      createdBy: input.conductedBy || 'Admin',
      date: today,
    });

    return { success: true, creditAmount };
  }

  /**
   * Categorize all active product batches into 5 Expiry Tiers:
   * 1. ☠️ SROKI O‘TGAN (Expired)
   * 2. 🚨 3 kun qolganda (Emergency)
   * 3. 🔴 7 kun qolganda (Critical)
   * 4. 🟠 14 kun qolganda (Warning)
   * 5. 🟡 30 kun qolganda (Notice)
   * 6. ✅ Yaxshi (>30 days)
   */
  public getExpiryTierGroups(): ExpiryTierGroup[] {
    const allBatches = db.getProductBatches().filter((b) => b.remainingQuantity > 0 && b.status !== 'DISPOSED');
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const groups: Record<
      string,
      {
        tier: ExpiryTierGroup['tier'];
        labelUz: string;
        labelRu: string;
        badgeClass: string;
        batches: ProductBatch[];
      }
    > = {
      EXPIRED: {
        tier: 'EXPIRED',
        labelUz: '☠️ Sroki o‘tgan (Sotuvga bloklangan)',
        labelRu: '☠️ Просрочено (Блокировано)',
        badgeClass: 'bg-red-600 text-white border-red-700',
        batches: [],
      },
      EMERGENCY_3: {
        tier: 'EMERGENCY_3',
        labelUz: '🚨 3 kun qolgan (Tezkor arzonlashtirish)',
        labelRu: '🚨 Осталось 3 дня (Срочная скидка)',
        badgeClass: 'bg-rose-500 text-white border-rose-600',
        batches: [],
      },
      CRITICAL_7: {
        tier: 'CRITICAL_7',
        labelUz: '🔴 7 kun qolgan (Aksiya tavsiya)',
        labelRu: '🔴 Осталось 7 дней',
        badgeClass: 'bg-orange-500 text-white border-orange-600',
        batches: [],
      },
      WARNING_14: {
        tier: 'WARNING_14',
        labelUz: '🟠 14 kun qolgan',
        labelRu: '🟠 Осталось 14 дней',
        badgeClass: 'bg-amber-500 text-white border-amber-600',
        batches: [],
      },
      NOTICE_30: {
        tier: 'NOTICE_30',
        labelUz: '🟡 30 kun qolgan (Nazoratda)',
        labelRu: '🟡 Осталось 30 дней',
        badgeClass: 'bg-yellow-500 text-zinc-950 border-yellow-600',
        batches: [],
      },
      HEALTHY: {
        tier: 'HEALTHY',
        labelUz: '✅ Muddati yaxshi (> 30 kun)',
        labelRu: '✅ Срок в норме (> 30 дней)',
        badgeClass: 'bg-emerald-600 text-white border-emerald-700',
        batches: [],
      },
    };

    allBatches.forEach((batch) => {
      const expDate = new Date(batch.expiryDate);
      expDate.setHours(0, 0, 0, 0);
      const days = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

      if (days < 0) {
        groups.EXPIRED.batches.push(batch);
      } else if (days <= 3) {
        groups.EMERGENCY_3.batches.push(batch);
      } else if (days <= 7) {
        groups.CRITICAL_7.batches.push(batch);
      } else if (days <= 14) {
        groups.WARNING_14.batches.push(batch);
      } else if (days <= 30) {
        groups.NOTICE_30.batches.push(batch);
      } else {
        groups.HEALTHY.batches.push(batch);
      }
    });

    return Object.values(groups).map((g) => {
      const totalQuantity = g.batches.reduce((sum, b) => sum + b.remainingQuantity, 0);
      const totalCostValue = g.batches.reduce((sum, b) => sum + b.remainingQuantity * b.costPrice, 0);
      const totalSaleValue = g.batches.reduce(
        (sum, b) => sum + b.remainingQuantity * (b.salePrice || Math.round(b.costPrice * 1.25)),
        0
      );

      return {
        ...g,
        count: g.batches.length,
        totalQuantity,
        totalCostValue,
        totalSaleValue,
      };
    });
  }

  /**
   * Warehouse Financial Valuation & Analytics
   */
  public getWarehouseFinancialValuation(): WarehouseFinancialValuation {
    const products = db.getProducts();
    const batches = db.getProductBatches().filter((b) => b.remainingQuantity > 0 && b.status !== 'DISPOSED');

    let totalSkuCount = products.length;
    let totalStockUnits = 0;
    let totalValuationAtCost = 0;
    let totalValuationAtSale = 0;

    products.forEach((p) => {
      const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
      const cost = p.cost_price ?? p.costPrice ?? 0;
      const sale = p.price ?? 0;

      totalStockUnits += stock;
      totalValuationAtCost += stock * cost;
      totalValuationAtSale += stock * sale;
    });

    const potentialGrossProfit = Math.max(0, totalValuationAtSale - totalValuationAtCost);
    const grossMarginPercent =
      totalValuationAtSale > 0 ? Math.round((potentialGrossProfit / totalValuationAtSale) * 100) : 0;

    // Calculate risk
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    let expiringCostAtRisk = 0;
    let expiredLossValue = 0;

    batches.forEach((b) => {
      const exp = new Date(b.expiryDate);
      exp.setHours(0, 0, 0, 0);
      const days = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const val = b.remainingQuantity * b.costPrice;

      if (days < 0) {
        expiredLossValue += val;
      } else if (days <= 30) {
        expiringCostAtRisk += val;
      }
    });

    return {
      totalSkuCount,
      totalStockUnits,
      totalValuationAtCost,
      totalValuationAtSale,
      potentialGrossProfit,
      grossMarginPercent,
      expiringCostAtRisk,
      expiredLossValue,
    };
  }

  /**
   * INVENTARIZATSIYA ENGINE
   * Start a new audit session with snapshot of theoretical stock
   */
  public startInventorySession(input: {
    title: string;
    scope: 'ALL' | 'CATEGORY' | 'SUPPLIER' | 'CUSTOM';
    scopeFilter?: InventoryAuditSession['scopeFilter'];
    conductedBy: string;
    branchId?: string;
    branchName?: string;
    notes?: string;
  }): InventoryAuditSession {
    const products = db.getProducts();
    const categories = db.getCategories();
    const resolvedBranch = input.branchId ? db.resolveBranchRef(input.branchId) : undefined;
    const activeBranchId = resolvedBranch?.id || input.branchId;
    const activeBranchName =
      resolvedBranch?.name || input.branchName || (activeBranchId ? db.getBranchById(activeBranchId)?.name : undefined);

    // Filter products based on scope
    let targetProducts = products;
    if (input.scope === 'CATEGORY' && input.scopeFilter?.categoryId) {
      targetProducts = products.filter(
        (p) => p.category_id === input.scopeFilter?.categoryId || p.categoryId === input.scopeFilter?.categoryId
      );
    } else if (input.scope === 'SUPPLIER' && input.scopeFilter?.supplierName) {
      targetProducts = products.filter(
        (p) => p.supplier_name?.toLowerCase() === input.scopeFilter?.supplierName?.toLowerCase()
      );
    } else if (input.scope === 'CUSTOM' && Array.isArray(input.scopeFilter?.productIds)) {
      targetProducts = products.filter((p) => input.scopeFilter?.productIds?.includes(p.id));
    }

    const items: InventoryAuditItem[] = targetProducts.map((p) => {
      const cat = categories.find((c) => c.id === p.category_id || c.id === p.categoryId);
      const branchAvail = activeBranchId ? db.getProductBranchAvailability(activeBranchId, p.id) : undefined;
      const theoreticalQty = activeBranchId
        ? Number(branchAvail?.available_quantity ?? 0)
        : (p.stock_quantity ?? p.stockQuantity ?? 0);
      const branchView = activeBranchId ? db.getProductBranchView(activeBranchId, p.id) : undefined;
      const costPrice = Number(branchView?.branch_cost_price ?? branchView?.cost_price ?? p.cost_price ?? p.costPrice ?? 0);
      const salePrice = Number(branchView?.branch_sale_price ?? branchView?.price ?? p.price ?? 0);

      return {
        productId: p.id,
        productName: p.name_uz || p.nameUz || p.id,
        barcode: p.barcode,
        categoryName: cat ? cat.nameUz || cat.name_uz : 'Kategoriyasiz',
        unit: p.unit || 'dona',
        costPrice,
        salePrice,
        theoreticalQty,
        actualQty: theoreticalQty, // default to theoretical initially, user can modify or scan
        discrepancyQty: 0,
        discrepancyCost: 0,
      };
    });

    const theoreticalTotalQty = items.reduce((sum, it) => sum + it.theoreticalQty, 0);
    const now = new Date();
    const sessionNum = `INV-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${String(
      db.getInventorySessions().length + 1
    ).padStart(2, '0')}`;

    const session: InventoryAuditSession = {
      id: `inv-sess-${Date.now()}`,
      sessionNumber: sessionNum,
      title: input.title || `Inventarizatsiya ${sessionNum}`,
      scope: input.scope,
      scopeFilter: input.scopeFilter,
      status: 'IN_PROGRESS',
      branchId: activeBranchId,
      branchName: activeBranchName,
      startedAt: now.toISOString(),
      conductedBy: input.conductedBy || 'Admin',
      theoreticalTotalQty,
      actualTotalQty: theoreticalTotalQty,
      discrepancyTotalQty: 0,
      shortageTotalCost: 0,
      surplusTotalCost: 0,
      notes: input.notes,
      items,
    };

    db.insertInventorySession(session);
    return session;
  }

  /**
   * Barcode Scan counting in Inventory Session:
   * Adds +1 (or custom qty) to counted item
   */
  public scanItemInInventorySession(
    sessionId: string,
    barcodeOrSku: string,
    deltaQty = 1
  ): { success: boolean; item?: InventoryAuditItem; session?: InventoryAuditSession; error?: string } {
    const session = db.getInventorySessionById(sessionId);
    if (!session) return { success: false, error: 'Inventarizatsiya sessiyasi topilmadi' };
    if (session.status !== 'IN_PROGRESS') return { success: false, error: 'Ushbu sessiya allaqachon yakunlangan' };

    const clean = barcodeOrSku.trim();
    let item = session.items.find(
      (it) => (it.barcode && it.barcode.trim() === clean) || it.productId === clean
    );

    // If not found in session items, check if it's in catalog
    if (!item) {
      const prod = db.getProductByBarcode(clean);
      if (prod) {
        const bAvail = session.branchId ? db.getProductBranchAvailability(session.branchId, prod.id) : undefined;
        const bView = session.branchId ? db.getProductBranchView(session.branchId, prod.id) : undefined;
        const theo = session.branchId
          ? Number(bAvail?.available_quantity ?? 0)
          : (prod.stock_quantity ?? prod.stockQuantity ?? 0);
        const costP = Number(bView?.branch_cost_price ?? bView?.cost_price ?? prod.cost_price ?? prod.costPrice ?? 0);
        const saleP = Number(bView?.branch_sale_price ?? bView?.price ?? prod.price ?? 0);
        item = {
          productId: prod.id,
          productName: prod.name_uz || prod.nameUz || prod.id,
          barcode: prod.barcode,
          categoryName: prod.categorySlug || 'Umumiy',
          unit: prod.unit || 'dona',
          costPrice: costP,
          salePrice: saleP,
          theoreticalQty: theo,
          actualQty: 0,
          discrepancyQty: -theo,
          discrepancyCost: -theo * costP,
        };
        session.items.push(item);
      } else {
        return { success: false, error: `Shtrix-kod "${clean}" bo‘yicha tovar topilmadi!` };
      }
    }

    // Increment actualQty
    item.actualQty += deltaQty;
    item.discrepancyQty = item.actualQty - item.theoreticalQty;
    item.discrepancyCost = item.discrepancyQty * item.costPrice;
    item.countedAt = new Date().toISOString();

    // Recalculate totals
    this.recalculateSessionTotals(session);
    db.updateInventorySession(session);

    return { success: true, item, session };
  }

  /**
   * Update individual item's counted quantity and reason in Inventory Session
   */
  public updateSessionItemCount(
    sessionId: string,
    productId: string,
    actualQty: number,
    reason?: InventoryAuditItem['reason'],
    notes?: string
  ): { success: boolean; session?: InventoryAuditSession; error?: string } {
    const session = db.getInventorySessionById(sessionId);
    if (!session) return { success: false, error: 'Sessiya topilmadi' };
    if (session.status !== 'IN_PROGRESS') return { success: false, error: 'Sessiya yopilgan' };

    const item = session.items.find((it) => it.productId === productId);
    if (!item) return { success: false, error: 'Mahsulot sessiyada topilmadi' };

    item.actualQty = Math.max(0, actualQty);
    item.discrepancyQty = item.actualQty - item.theoreticalQty;
    item.discrepancyCost = item.discrepancyQty * item.costPrice;
    if (reason) item.reason = reason;
    if (notes !== undefined) item.notes = notes;
    item.countedAt = new Date().toISOString();

    this.recalculateSessionTotals(session);
    db.updateInventorySession(session);

    return { success: true, session };
  }

  /**
   * Finalize Inventory Session:
   * 1. Updates real product stock in database to actual counted quantity
   * 2. Writes StockMovement ADJUSTMENT or LOSS for every discrepancy
   * 3. Writes double-entry Accounting Transactions:
   *    - For shortages: Debit EXPENSES (Kamomad), Credit INVENTORY
   *    - For surpluses: Debit INVENTORY, Credit OTHER_INCOME (Ortiqcha)
   * 4. Marks session COMPLETED
   */
  public finalizeInventorySession(
    sessionId: string,
    conductedBy: string
  ): { success: boolean; session?: InventoryAuditSession; error?: string } {
    const session = db.getInventorySessionById(sessionId);
    if (!session) return { success: false, error: 'Sessiya topilmadi' };
    if (session.status !== 'IN_PROGRESS') return { success: false, error: 'Ushbu sessiya allaqachon yakunlangan' };

    this.recalculateSessionTotals(session);
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    // Apply adjustments for each item with discrepancy
    const changedItems = session.items.filter((it) => it.discrepancyQty !== 0);
    if (session.branchId && changedItems.length > 0) {
      db.performBranchStocktake(
        session.branchId,
        changedItems.map((it) => ({
          product_id: it.productId,
          counted_quantity: it.actualQty,
        })),
        { id: conductedBy || session.conductedBy, name: conductedBy || session.conductedBy },
        `Inventarizatsiya #${session.sessionNumber}`
      );
    }

    changedItems.forEach((it) => {
      const product = db.getProductById(it.productId);
      if (product) {
        if (!session.branchId) {
          // Legacy single-store fallback when session has no branchId
          db.updateProduct(product.id, {
            stock_quantity: it.actualQty,
            stockQuantity: it.actualQty,
            stock_status: it.actualQty <= 0 ? 'OUT_OF_STOCK' : it.actualQty <= 10 ? 'LOW_STOCK' : 'IN_STOCK',
            inStock: it.actualQty > 0,
          });
        }

        // Stock Movement Log
        const isShortage = it.discrepancyQty < 0;
        const movement: StockMovement = {
          id: `sm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          product_id: product.id,
          product_name: product.name_uz || product.nameUz || it.productName,
          branch_id: session.branchId,
          type: isShortage ? 'LOSS' : 'ADJUSTMENT',
          quantity: Math.abs(it.discrepancyQty),
          cost_price: it.costPrice,
          balance_after: it.actualQty,
          reference_id: session.id,
          date: today,
          created_by: conductedBy || session.conductedBy,
          created_at: now.toISOString(),
        };
        db.insertStockMovement(movement);
      }
    });

    // Accounting entries for total shortages and surpluses
    if (session.shortageTotalCost > 0) {
      accountingEngine.postTransaction({
        type: 'EXPENSE',
        sourceAccount: 'INVENTORY',
        destinationAccount: 'EXPENSES',
        amount: session.shortageTotalCost,
        description: `Inventarizatsiya kamomadi (#${session.sessionNumber})`,
        referenceId: session.id,
        createdBy: conductedBy || session.conductedBy,
        date: today,
      });
    }

    if (session.surplusTotalCost > 0) {
      accountingEngine.postTransaction({
        type: 'CORRECTION',
        sourceAccount: 'INVENTORY',
        destinationAccount: 'SALES',
        amount: session.surplusTotalCost,
        description: `Inventarizatsiya ortiqcha tovari (#${session.sessionNumber})`,
        referenceId: session.id,
        createdBy: conductedBy || session.conductedBy,
        date: today,
      });
    }

    session.status = 'COMPLETED';
    session.completedAt = now.toISOString();
    db.updateInventorySession(session);

    db.insertAuditLog({
      action: 'INVENTORY_AUDIT_FINALIZED',
      target_entity: 'inventory_session',
      admin_id: conductedBy || session.conductedBy,
      admin_name: conductedBy || session.conductedBy,
      admin_role: 'ADMIN',
      details: `Inventarizatsiya yakunlandi #${session.sessionNumber}. Kamomad: ${session.shortageTotalCost.toLocaleString()} so'm, Ortiqcha: ${session.surplusTotalCost.toLocaleString()} so'm. Farq: ${session.discrepancyTotalQty} dona.`,
    });

    return { success: true, session };
  }

  private recalculateSessionTotals(session: InventoryAuditSession): void {
    let actualTotalQty = 0;
    let shortageTotalCost = 0;
    let surplusTotalCost = 0;

    session.items.forEach((it) => {
      actualTotalQty += it.actualQty;
      if (it.discrepancyQty < 0) {
        shortageTotalCost += Math.abs(it.discrepancyQty) * it.costPrice;
      } else if (it.discrepancyQty > 0) {
        surplusTotalCost += it.discrepancyQty * it.costPrice;
      }
    });

    session.actualTotalQty = actualTotalQty;
    session.discrepancyTotalQty = actualTotalQty - session.theoreticalTotalQty;
    session.shortageTotalCost = shortageTotalCost;
    session.surplusTotalCost = surplusTotalCost;
  }

  /**
   * PRICE LABEL / MINI-PRINTER ENGINE
   * Create a price label print job
   */
  public createPriceLabelPrintJob(input: {
    productId: string;
    copies?: number;
    labelSize?: PrintJob['labelSize'];
    customPrice?: number;
    includeBarcode?: boolean;
    includeQrCode?: boolean;
  }): PrintJob | undefined {
    const product = db.getProductById(input.productId);
    if (!product) return undefined;

    const job: PrintJob = {
      id: `print-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      productName: product.name_uz || product.nameUz || '',
      barcode: product.barcode || `BAR-${Date.now()}`,
      weightVolume: product.weight_volume || product.weightVolume,
      price: product.price,
      customPrice: input.customPrice,
      copies: Math.max(1, input.copies || 1),
      labelSize: input.labelSize || '58x40',
      includeBarcode: input.includeBarcode ?? true,
      includeQrCode: input.includeQrCode ?? false,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };

    db.addPrintJob(job);
    return job;
  }

  /**
   * ESC/POS Byte Command Generator for Mini Thermal Printers (58mm / 80mm)
   * Formats raw command payload ready for Web Bluetooth / USB serial / network print bridges.
   */
  public generateEscPosCommandString(job: PrintJob): string {
    const ESC = '\x1B';
    const GS = '\x1D';

    const effectivePrice = job.customPrice || job.price;
    const priceStr = `${effectivePrice.toLocaleString()} so'm`;
    const weightStr = job.weightVolume ? ` (${job.weightVolume})` : '';

    let commands = '';
    // 1. Initialize printer
    commands += `${ESC}@`;
    // 2. Align Center
    commands += `${ESC}a\x01`;
    // 3. Store Brand Header
    commands += `${ESC}!\x00SAHAR.UZ\n`;
    commands += `--------------------------------\n`;
    // 4. Product Name (Double height)
    commands += `${ESC}!\x10${job.productName}${weightStr}\n\n`;
    // 5. Price (Double width + height bold)
    commands += `${ESC}!\x38${priceStr}\n\n`;
    // 6. Barcode Code128 if requested
    if (job.includeBarcode && job.barcode) {
      commands += `${GS}h\x50`; // height
      commands += `${GS}w\x02`; // width
      commands += `${GS}k\x04${job.barcode}\x00`; // Code39 or Code128
      commands += `\n${job.barcode}\n`;
    }
    // 7. Footer date
    commands += `${ESC}!\x00${new Date().toLocaleDateString('uz-UZ')}\n`;
    commands += `--------------------------------\n`;
    // 8. Feed & Cut
    commands += `\n\n\n${GS}V\x41\x03`;

    return commands;
  }
}

export const inventoryService = new InventoryManagementService();
