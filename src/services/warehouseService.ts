import { db } from './database';
import {
  Product,
  ProductPackaging,
  StockLedgerEntry,
  StockLedgerType,
  InventoryCountItem,
  InboundReceipt,
  InboundReceiptItem,
  Supplier,
  PrintJob,
  PosPrinter,
} from '../types';
import { printingService } from './printingService';
import { authService } from './authService';

export interface WarehouseStats {
  totalProducts: number;
  totalStockUnits: number;
  lowStockCount: number;
  outOfStockCount: number;
  todayReceiptsCount: number;
  todayReceiptsVolume: number;
  todaySalesVolume: number;
  inventoryStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL';
}

export interface BranchWarehouseInventoryRow {
  branch_id: string;
  warehouse_id: string;
  product_id: string;
  product_name: string;
  barcode: string;
  unit: string;
  price: number;
  sale_price: number;
  cost_price: number;
  category_id?: string;
  quantity: number;
  reserved_quantity: number;
  available_quantity: number;
  low_stock_threshold: number;
  stock_cost_value: number;
  status: string;
  branch_status?: string;
  updated_at?: string | null;
}

export interface ReceiveStockPayload {
  productId: string;
  packagingId?: string;
  packageQuantity: number; // e.g. 2 karobka
  unitsPerPackage: number; // e.g. 48 dona
  totalBaseUnits: number; // e.g. 96 dona
  costPricePerPackage?: number; // e.g. 120 000 so'm
  unitCostPrice: number; // e.g. 2 500 so'm
  sellingPrice: number; // e.g. 3 000 so'm
  wholesalePrice?: number;
  supplierName: string;
  supplierId?: string;
  invoiceNumber?: string;
  arrivalDate: string;
  expiryDate?: string;
  branchId?: string;
  notes?: string;
}

class WarehouseService {
  private getHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      ...authService.getAdminAuthHeaders(),
    };
  }

  public async fetchBranchInventory(
    branchId: string,
    opts?: { q?: string; onlyStocked?: boolean }
  ): Promise<{ success: boolean; branchId: string; branchName?: string; items: BranchWarehouseInventoryRow[]; error?: string }> {
    try {
      const qs = new URLSearchParams();
      if (opts?.q) qs.set('q', opts.q);
      if (opts?.onlyStocked) qs.set('onlyStocked', 'true');
      const res = await fetch(
        `/api/admin/branches/${encodeURIComponent(branchId)}/inventory${qs.toString() ? `?${qs.toString()}` : ''}`,
        { credentials: 'include', headers: this.getHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, branchId, items: [], error: data.error || `HTTP ${res.status}` };
      }
      return {
        success: true,
        branchId: data.branchId || branchId,
        branchName: data.branchName,
        items: Array.isArray(data.items) ? data.items : [],
      };
    } catch (err: any) {
      return { success: false, branchId, items: [], error: err?.message || 'Tarmoq xatoligi' };
    }
  }

  public async receiveBranchStockServer(
    branchId: string,
    payload: ReceiveStockPayload
  ): Promise<{ success: boolean; error?: string }> {
    return this.receiveStockToBranchApi(branchId, payload);
  }

  public async receiveStockToBranchApi(
    branchId: string,
    payload: ReceiveStockPayload
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/admin/branches/${encodeURIComponent(branchId)}/inventory/receive`, {
        method: 'POST',
        credentials: 'include',
        headers: this.getHeaders(),
        body: JSON.stringify({
          supplierName: payload.supplierName,
          invoiceNumber: payload.invoiceNumber,
          note: payload.notes,
          items: [
            {
              product_id: payload.productId,
              quantity: payload.totalBaseUnits,
              cost_price: payload.unitCostPrice,
              sale_price: payload.sellingPrice,
            },
          ],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || `HTTP ${res.status}` };
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sahar:products-updated'));
        window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatoligi' };
    }
  }

  public async submitBranchStocktakeServer(
    branchId: string,
    items: InventoryCountItem[],
    note?: string
  ): Promise<{ success: boolean; adjustedCount?: number; error?: string }> {
    return this.submitBranchStocktake(
      branchId,
      items.map((i) => ({
        product_id: i.productId,
        counted_quantity: i.physicalCount,
        note,
      })),
      note
    );
  }

  public async submitBranchStocktake(
    branchId: string,
    items: Array<{ product_id: string; counted_quantity: number; note?: string }>,
    note?: string
  ): Promise<{ success: boolean; adjustedCount?: number; error?: string }> {
    try {
      const res = await fetch(`/api/admin/branches/${encodeURIComponent(branchId)}/stocktake`, {
        method: 'POST',
        credentials: 'include',
        headers: this.getHeaders(),
        body: JSON.stringify({ items, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || `HTTP ${res.status}` };
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sahar:products-updated'));
        window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
      }
      return { success: true, adjustedCount: Number(data.adjustedCount ?? data.adjusted_count ?? items.length) };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatoligi' };
    }
  }

  // 1. KPI & Dashboard Stats
  public getWarehouseStats(branchId?: string, branchItems?: BranchWarehouseInventoryRow[]): WarehouseStats {
    const products = db.getProducts();
    const activeProducts = products.filter((p) => !p.is_deleted && p.status !== 'archived');

    let totalStockUnits = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    if (Array.isArray(branchItems) && branchItems.length > 0) {
      branchItems.forEach((row) => {
        const stock = Number(row.available_quantity ?? row.quantity ?? 0);
        totalStockUnits += Math.max(0, stock);
        const minStock = Number(row.low_stock_threshold ?? 10);
        if (stock <= 0) {
          outOfStockCount++;
        } else if (stock <= minStock) {
          lowStockCount++;
        }
      });
    } else {
      activeProducts.forEach((p) => {
        const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
        totalStockUnits += stock;
        const minStock = p.low_stock_threshold ?? p.lowStockThreshold ?? p.min_stock ?? 10;
        if (stock <= 0) {
          outOfStockCount++;
        } else if (stock <= minStock) {
          lowStockCount++;
        }
      });
    }

    const receipts = db.getInboundReceipts();
    const todayStr = new Date().toISOString().split('T')[0];
    const todayReceipts = receipts.filter((r) => {
      const dateMatch = r.arrivalDate?.startsWith(todayStr) || r.createdAt?.startsWith(todayStr);
      if (!dateMatch) return false;
      if (!branchId) return true;
      return r.branch_id === branchId || r.branch === branchId;
    });

    let todayReceiptsVolume = 0;
    todayReceipts.forEach((r) => {
      todayReceiptsVolume += r.totalItemsCount || r.itemsCount || 0;
    });

    const sales = db.getDailySales(branchId ? { branch: branchId } : undefined);
    const todaySales = sales.filter((s) => s.date === todayStr);
    let todaySalesVolume = 0;
    todaySales.forEach((s) => {
      todaySalesVolume += s.totalAmount || 0;
    });

    return {
      totalProducts: branchItems && branchItems.length > 0 ? branchItems.length : activeProducts.length,
      totalStockUnits,
      lowStockCount,
      outOfStockCount,
      todayReceiptsCount: todayReceipts.length,
      todayReceiptsVolume,
      todaySalesVolume,
      inventoryStatus: lowStockCount > 20 ? 'CRITICAL' : lowStockCount > 5 ? 'WARNING' : 'HEALTHY',
    };
  }

  // 2. Packaging Management
  public getDefaultPackagingsForProduct(product: Product): ProductPackaging[] {
    if (Array.isArray(product.packagings) && product.packagings.length > 0) {
      return product.packagings;
    }

    const baseUnit = product.unit || 'dona';
    const basePrice = product.price || 0;
    const baseCost = product.cost_price || product.costPrice || Math.round(basePrice * 0.75);

    if (baseUnit === 'kg') {
      return [
        {
          id: `pkg-${product.id}-kg`,
          productId: product.id,
          name: 'Kg (asosiy)',
          icon: 'weight',
          baseUnit: 'kg',
          unitsPerPackage: 1,
          conversionFactor: 1,
          sellingPrice: basePrice,
          costPrice: baseCost,
          isBase: true,
          barcode: product.barcode,
        },
        {
          id: `pkg-${product.id}-qop25`,
          productId: product.id,
          name: 'Qop (25 kg)',
          icon: 'archive',
          baseUnit: 'kg',
          unitsPerPackage: 25,
          conversionFactor: 25,
          sellingPrice: Math.round(basePrice * 24.5),
          costPrice: baseCost * 25,
          isBase: false,
        },
        {
          id: `pkg-${product.id}-qop50`,
          productId: product.id,
          name: 'Qop (50 kg)',
          icon: 'archive',
          baseUnit: 'kg',
          unitsPerPackage: 50,
          conversionFactor: 50,
          sellingPrice: Math.round(basePrice * 48),
          costPrice: baseCost * 50,
          isBase: false,
        },
      ];
    }

    // Default Piece/Item Packagings
    return [
      {
        id: `pkg-${product.id}-dona`,
        productId: product.id,
        name: 'Dona (asosiy)',
        icon: 'package',
        baseUnit: 'dona',
        unitsPerPackage: 1,
        conversionFactor: 1,
        sellingPrice: basePrice,
        costPrice: baseCost,
        isBase: true,
        barcode: product.barcode,
      },
      {
        id: `pkg-${product.id}-blok`,
        productId: product.id,
        name: 'Blok (24 dona)',
        icon: 'box',
        baseUnit: 'dona',
        unitsPerPackage: 24,
        conversionFactor: 24,
        sellingPrice: Math.round(basePrice * 23.5),
        costPrice: baseCost * 24,
        isBase: false,
      },
      {
        id: `pkg-${product.id}-karobka`,
        productId: product.id,
        name: 'Karobka (48 dona)',
        icon: 'layers',
        baseUnit: 'dona',
        unitsPerPackage: 48,
        conversionFactor: 48,
        sellingPrice: Math.round(basePrice * 46),
        costPrice: baseCost * 48,
        isBase: false,
      },
      {
        id: `pkg-${product.id}-pallet`,
        productId: product.id,
        name: 'Pallet (192 dona)',
        icon: 'truck',
        baseUnit: 'dona',
        unitsPerPackage: 192,
        conversionFactor: 192,
        sellingPrice: Math.round(basePrice * 180),
        costPrice: baseCost * 192,
        isBase: false,
      },
    ];
  }

  public saveProductPackagings(productId: string, packagings: ProductPackaging[]): Product | null {
    const product = db.getProductById(productId);
    if (!product) return null;

    const updated = db.updateProduct(productId, {
      packagings,
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sahar:products-updated'));
    }

    return updated;
  }

  // 3. Receive Stock (One Master Record Principle)
  public receiveStock(payload: ReceiveStockPayload): {
    success: boolean;
    product?: Product;
    receipt?: InboundReceipt;
    ledgerEntry?: StockLedgerEntry;
    error?: string;
  } {
    const product = db.getProductById(payload.productId);
    if (!product) {
      return { success: false, error: 'Mahsulot topilmadi' };
    }

    const prevStock = product.stock_quantity ?? product.stockQuantity ?? 0;
    const addQuantity = Number(payload.totalBaseUnits);
    if (isNaN(addQuantity) || addQuantity <= 0) {
      return { success: false, error: 'Qabul qilinadigan miqdor 0 dan katta bo‘lishi kerak' };
    }

    const newStock = prevStock + addQuantity;
    const now = new Date().toISOString();
    const receiptNumber = `NK-${Date.now().toString().slice(-6)}`;

    // 1. Update product price and stock
    const productUpdates: Partial<Product> = {
      stock_quantity: newStock,
      stockQuantity: newStock,
      inStock: newStock > 0,
      stock_status: newStock > 10 ? 'IN_STOCK' : 'LOW_STOCK',
      updated_at: now,
    };

    if (payload.unitCostPrice && payload.unitCostPrice > 0) {
      productUpdates.cost_price = payload.unitCostPrice;
      productUpdates.costPrice = payload.unitCostPrice;
      productUpdates.last_purchase_cost = payload.unitCostPrice;
      productUpdates.lastPurchaseCost = payload.unitCostPrice;
      productUpdates.last_purchase_cost_updated_at = now;
      productUpdates.lastPurchaseCostUpdatedAt = now;
      productUpdates.last_purchase_invoice_id = payload.invoiceNumber || receiptNumber;
      productUpdates.lastPurchaseInvoiceId = payload.invoiceNumber || receiptNumber;
    }
    if (payload.sellingPrice && payload.sellingPrice > 0) {
      productUpdates.price = payload.sellingPrice;
    }

    const updatedProduct = db.updateProduct(product.id, productUpdates);

    // 2. Create Stock Ledger Movement
    const ledgerEntry: StockLedgerEntry = {
      id: `mov-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      productId: product.id,
      productName: product.name_uz || product.nameUz || 'Mahsulot',
      barcode: product.barcode,
      type: 'RECEIPT',
      quantityChange: addQuantity,
      previousStock: prevStock,
      newStock,
      packagingName: payload.packagingId || 'Dona',
      packageQuantity: payload.packageQuantity,
      unitsPerPackage: payload.unitsPerPackage,
      costPrice: payload.unitCostPrice,
      sellingPrice: payload.sellingPrice,
      totalAmount: payload.unitCostPrice * addQuantity,
      referenceNumber: payload.invoiceNumber || receiptNumber,
      supplierName: payload.supplierName,
      operatorName: 'Omborchi',
      notes: payload.notes || 'Omborga kirim qilindi',
      createdAt: now,
    };

    db.insertInventoryMovement({
      id: ledgerEntry.id,
      product_id: product.id,
      product_name: ledgerEntry.productName,
      type: 'PURCHASE',
      quantity: addQuantity,
      previous_stock: prevStock,
      new_stock: newStock,
      unit_cost: payload.unitCostPrice,
      total_cost: payload.unitCostPrice * addQuantity,
      supplier_name: payload.supplierName,
      reference_type: 'inbound_receipt',
      reference_id: payload.invoiceNumber || receiptNumber,
      created_by: 'Omborchi',
      created_at: now,
    } as any);

    // 3. Create Inbound Receipt
    const receiptItem: InboundReceiptItem = {
      id: `item-${Date.now()}`,
      productId: product.id,
      productName: product.name_uz || product.nameUz || 'Mahsulot',
      barcode: product.barcode,
      sku: product.sku,
      quantity: addQuantity,
      unit: product.unit,
      costPrice: payload.unitCostPrice,
      salePrice: payload.sellingPrice,
      previousStock: prevStock,
      newStock,
      packageQuantity: payload.packageQuantity,
      unitsPerPackage: payload.unitsPerPackage,
      totalUnits: addQuantity,
      expiryDate: payload.expiryDate,
      arrivalDate: payload.arrivalDate,
    };

    const receipt: InboundReceipt = {
      id: `rec-${Date.now()}`,
      receiptNumber: payload.invoiceNumber || receiptNumber,
      type: 'barcode',
      arrivalDate: payload.arrivalDate,
      branch: payload.branchId || 'Asosiy filial (Chirchiq)',
      supplier: payload.supplierName,
      supplierId: payload.supplierId,
      invoiceNumber: payload.invoiceNumber || receiptNumber,
      totalItemsCount: addQuantity,
      totalCostAmount: payload.unitCostPrice * addQuantity,
      items: [receiptItem],
      status: 'CONFIRMED',
      createdAt: now,
    };

    db.insertInboundReceipt(receipt);

    // Also persist new supplier if not already saved
    if (payload.supplierName && payload.supplierName.trim()) {
      const existingSups = db.getSuppliers();
      const match = existingSups.find(
        (s) => s.name.trim().toLowerCase() === payload.supplierName.trim().toLowerCase()
      );
      if (!match) {
        db.insertSupplier({
          id: `sup-${Date.now()}`,
          name: payload.supplierName.trim(),
          is_active: true,
          initial_debt: 0,
          current_debt: 0,
          total_purchases: payload.unitCostPrice * addQuantity,
          total_paid: 0,
          created_at: now,
          updated_at: now,
        } as any);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sahar:products-updated'));
      window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
    }

    return {
      success: true,
      product: updatedProduct || undefined,
      receipt,
      ledgerEntry,
    };
  }

  // 4. Barcode Master Lookup & Duplicate Protection
  public lookupByBarcode(barcode: string): {
    exists: boolean;
    product?: Product;
    matchedPackaging?: ProductPackaging;
  } {
    const clean = barcode.trim();
    if (!clean) return { exists: false };

    const products = db.getProducts();

    // 1. Direct barcode match
    for (const p of products) {
      if (p.is_deleted) continue;
      if (p.barcode === clean || p.sku === clean) {
        return { exists: true, product: p };
      }
      // Check packaging barcodes
      if (Array.isArray(p.packagings)) {
        const pkgMatch = p.packagings.find((pkg) => pkg.barcode === clean);
        if (pkgMatch) {
          return { exists: true, product: p, matchedPackaging: pkgMatch };
        }
      }
    }

    return { exists: false };
  }

  // 5. Physical Inventory Count (Inventarizatsiya)
  public applyInventoryCountAudit(
    items: InventoryCountItem[],
    adminName: string = 'Ombor boshqaruvchisi',
    _branchId?: string
  ): {
    success: boolean;
    appliedCount: number;
    movements: StockLedgerEntry[];
  } {
    const movements: StockLedgerEntry[] = [];
    const now = new Date().toISOString();
    let appliedCount = 0;

    for (const item of items) {
      const product = db.getProductById(item.productId);
      if (!product) continue;

      const prevStock = product.stock_quantity ?? product.stockQuantity ?? 0;
      const targetStock = item.physicalCount;
      const diff = targetStock - prevStock;

      if (diff === 0) continue;

      // Update product stock
      db.updateProduct(product.id, {
        stock_quantity: targetStock,
        stockQuantity: targetStock,
        inStock: targetStock > 0,
        stock_status: targetStock > 10 ? 'IN_STOCK' : targetStock > 0 ? 'LOW_STOCK' : 'OUT_OF_STOCK',
        updated_at: now,
      });

      const entry: StockLedgerEntry = {
        id: `audit-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        productId: product.id,
        productName: product.name_uz || product.nameUz || 'Mahsulot',
        barcode: product.barcode,
        type: 'INVENTORY_COUNT',
        quantityChange: diff,
        previousStock: prevStock,
        newStock: targetStock,
        costPrice: product.cost_price || product.costPrice,
        sellingPrice: product.price,
        operatorName: adminName,
        notes: `Inventarizatsiya farqi: ${diff > 0 ? `+${diff}` : diff} ${product.unit}`,
        createdAt: now,
      };

      db.insertInventoryMovement({
        id: entry.id,
        product_id: product.id,
        product_name: entry.productName,
        type: 'ADJUSTMENT',
        quantity: Math.abs(diff),
        previous_stock: prevStock,
        new_stock: targetStock,
        unit_cost: product.cost_price || product.costPrice || 0,
        total_cost: (product.cost_price || product.costPrice || 0) * Math.abs(diff),
        reason: entry.notes,
        created_by: adminName,
        created_at: now,
      } as any);

      movements.push(entry);
      appliedCount++;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sahar:products-updated'));
      window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
    }

    return {
      success: true,
      appliedCount,
      movements,
    };
  }

  // 6. Price Label Thermal Printing Generator
  public generateThermalPriceLabelEscPos(
    product: Product,
    packaging: ProductPackaging | null,
    copies: number = 1
  ): string {
    const pName = product.name_uz || product.nameUz || 'Mahsulot';
    const price = packaging?.sellingPrice ?? product.price ?? 0;
    const priceStr = `${price.toLocaleString()} so‘m`;
    const barcode = packaging?.barcode || product.barcode || `47800${product.id.slice(-6)}`;
    const unitStr = packaging?.name || product.unit || 'dona';
    const weightStr = product.weight_volume || product.weightVolume || '';

    // ESC/POS Commands structure
    let escpos = '\x1B\x40'; // Initialize
    escpos += '\x1B\x61\x01'; // Center alignment
    escpos += '\x1B\x21\x10'; // Double height
    escpos += 'SAHAR.UZ\n';
    escpos += '\x1B\x21\x00'; // Normal text
    escpos += 'Sifatli mahsulot - har doim!\n';
    escpos += '--------------------------------\n';
    escpos += '\x1B\x21\x08'; // Emphasized
    escpos += `${pName.slice(0, 32)}\n`;
    if (weightStr) escpos += `${weightStr} | ${unitStr}\n`;
    escpos += '\x1B\x21\x30'; // Double height & width for price
    escpos += `${priceStr}\n`;
    escpos += '\x1B\x21\x00'; // Normal
    escpos += `Shtrix-kod: ${barcode}\n`;
    escpos += '\n\n\x1D\x56\x41\x00'; // Partial cut

    return escpos;
  }
}

export const warehouseService = new WarehouseService();
