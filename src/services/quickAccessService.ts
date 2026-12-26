import { db } from './database';
import {
  QuickAccessDashboardStats,
  DailySaleRecord,
  InboundReceipt,
  ProductBatch,
  InboundReceiptItem,
  AdminUser,
  Product,
  Order,
  PurchaseOrder,
  InboundPaymentStatus,
  UniversalPaymentCategory,
  SupplierPaymentSource,
  AccountingPaymentMethod,
  Supplier,
  SupplierProduct,
  SupplierAgent,
  SupplierSupervisor,
  SupplierStatus,
} from '../types';
import { authService } from './authService';
import { telegramService } from './telegramService';
import { normalizeForSearch, matchesProductSearch, toLatin } from '../utils/productNameNormalizer';

export interface WaybillOcrItem {
  id: string;
  productId?: string;
  productName: string;
  barcode?: string;
  sku?: string;
  unit?: string;
  quantity: number;
  costPrice: number;
  unitPrice?: number;
  salePrice: number;
  handwrittenPrice?: number | null;
  priceSource?: 'handwritten' | 'auto_markup_800' | 'manual' | 'existing';
  calculatedInitialSalePrice?: number;
  markupPercent?: number;
  expiryDate: string;
  manufactureDate?: string;
  lotNumber?: string;
  lineTotal?: number;
  originalPrice?: number;
  discountPercent?: number;
  discountAmount?: number;
  finalUnitPrice?: number;
  finalLineTotal?: number;
  packageOcrStatus?: 'CONFIRMED' | 'SCANNED' | 'NOT_FOUND' | 'MANUAL' | 'NEEDS_REVIEW';
  packageImageUrl?: string;
  candidates?: any[];
  previousStock: number;
  newStock: number;
  isMatched: boolean;
  isNewProduct: boolean;
  existingSavedUnitsPerPackage?: number;
  existingPackageType?: string;
  existingBaseUnit?: string;
  unitType?: 'block' | 'box' | 'pack' | 'item' | 'piece' | 'kg' | 'qop' | 'litr' | 'metr' | string;
  packageQuantity?: number;
  unitsPerPackage?: number;
  totalUnits?: number;
  baseUnit?: string;
  priceAppliesTo?: 'package' | 'unit';
  enteredPrice?: number;
  totalPurchaseAmount?: number;
  unitCostPrice?: number;
  confidence?: number; // 0.0 - 1.0 AI OCR confidence score
  matchStatus?: 'automatic' | 'review' | 'manual';
  matchScore?: number; // 0 - 100
  matchPriority?: 1 | 2 | 3 | 4 | 5; // 1: Barcode, 2: SKU, 3: Exact name, 4: Normalized name, 5: Fuzzy match
  productImage?: string;
  imageVerificationStatus?: 'APPROVED' | 'ADMIN_APPROVED' | 'PENDING' | 'MISSING' | 'REJECTED' | string;
  imageConfidence?: number;
  imageCandidateCount?: number;
  brand?: string;
  weightVolume?: string;
  selectedImageUrl?: string;
  selectedImageCandidate?: any;

  // Kiloli / og'irlik mahsulotlari (SAHAR.UZ kg standard)
  boxWeightKg?: number; // e.g. 2.5 kg
  boxesCount?: number; // e.g. 2 karobka
  totalWeightKg?: number; // e.g. 5 kg
  isWeightItem?: boolean;

  // Bonus tracking fields
  isBonus?: boolean;
  paidQuantity?: number;
  bonusQuantity?: number;
  totalQuantity?: number;
  bonusOriginalName?: string;
  bonusNormalizedName?: string;
  bonusMatchingConfidence?: number;
  requiresConfirmation?: boolean;

  // Product Master Memory & Auto-pricing comparison
  lastPurchasePrice?: number | null;
  lastCostPrice?: number | null;
  currentSalePrice?: number | null;
  lastInboundDate?: string | null;
  priceDifference?: number;
  priceDiffPercent?: number;
  invoicePurchasePrice?: number;

  // Input editing state (prevents resets while typing)
  costPriceInput?: string;
  salePriceInput?: string;
  quantityInput?: string;
  listPriceInput?: string;

  // Compound / Chain Discounts (e.g. 8% + 4% + 1%)
  listPrice?: number; // Nakladnoydagi boshlang'ich narx (masalan 85 300)
  discountFormula?: string; // e.g. "8% + 4% + 1%"
  discountPercentages?: number[]; // e.g. [8, 4, 1]
  effectiveDiscountPercent?: number; // e.g. 12.6%
  isDiscountCalculatorOpen?: boolean;
}

export interface WaybillOcrResult {
  success?: boolean;
  supplier: string;
  supplierInn?: string;
  documentDate?: string | null;
  invoiceDate: string;
  invoiceNumber?: string;
  notes?: string;
  items: WaybillOcrItem[];
  totalQuantity?: number;
  grandTotal?: number;
  requiresReview?: boolean;
  errors?: string[];
  modelUsed?: string;
  processingTimeMs?: number;
  total?: number;
  detectedPaymentMethod?: 'KAS' | 'KLIK' | 'PER' | 'UY' | 'QARZ' | null;
  rawPaymentNote?: string;
  paymentConfidence?: number;
  totalWeightKg?: number;
}

export interface QuickStockProduct {
  id: string;
  name: string;
  barcode: string;
  sku?: string;
  stockQuantity: number;
  current_stock?: number;
  available_stock?: number;
  reserved_stock?: number;
  unit: string;
  costPrice: number;
  price: number;
  category: string;
  categoryId?: string;
  stockStatus: 'danger' | 'warning' | 'ok'; // 🔴 <=3, 🟠 <=10, 🟢 >10
  batchesCount: number;
  soonestExpiryDate: string | null;
  image?: string;
}

class QuickAccessService {
  private getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    Object.assign(headers, telegramService.getInitDataHeaders(undefined, true));
    if (typeof window !== 'undefined') {
      const tg = (window as any).Telegram?.WebApp;
      if (tg?.initDataUnsafe?.user?.id) {
        headers['x-telegram-id'] = String(tg.initDataUnsafe.user.id);
      }
    }

    const session = authService.getAdminSession();
    const token = authService.getAdminToken();
    if (token) {
      headers['authorization'] = `Bearer ${token}`;
      headers['x-admin-token'] = token;
    }
    if (session.user?.telegram_id) {
      headers['x-telegram-id'] = String(session.user.telegram_id);
    }

    return headers;
  }

  // 1. Dashboard Live Stats
  public async getStats(
    query?: string | { date?: string; period?: string; startDate?: string; endDate?: string }
  ): Promise<QuickAccessDashboardStats> {
    try {
      const params = new URLSearchParams();
      if (typeof query === 'string') {
        if (/^\d{4}-\d{2}-\d{2}$/.test(query.trim())) {
          params.set('date', query.trim());
        } else {
          params.set('period', query.trim());
        }
      } else if (query && typeof query === 'object') {
        if (query.date) params.set('date', query.date);
        if (query.period) params.set('period', query.period);
        if (query.startDate) params.set('startDate', query.startDate);
        if (query.endDate) params.set('endDate', query.endDate);
      }
      const qs = params.toString();
      const url = qs ? `/api/admin/quick-access/stats?${qs}` : '/api/admin/quick-access/stats';
      const res = await fetch(url, {
        credentials: 'include',
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.stats) {
          return data.stats;
        }
      }
    } catch {
      // fallback
    }
    return db.getQuickAccessStats(query);
  }

  // 2. Daily Sales
  public async getDailySales(filters?: {
    date?: string;
    startDate?: string;
    endDate?: string;
    branch?: string;
    cashier?: string;
    shift?: string;
    status?: string;
  }): Promise<DailySaleRecord[]> {
    try {
      const queryParams = new URLSearchParams();
      if (filters?.date) queryParams.set('date', filters.date);
      if (filters?.startDate) queryParams.set('startDate', filters.startDate);
      if (filters?.endDate) queryParams.set('endDate', filters.endDate);
      if (filters?.branch && filters.branch !== 'ALL') queryParams.set('branch', filters.branch);
      if (filters?.cashier && filters.cashier !== 'ALL') queryParams.set('cashier', filters.cashier);
      if (filters?.shift && filters.shift !== 'ALL') queryParams.set('shift', filters.shift);
      if (filters?.status && filters.status !== 'ALL') queryParams.set('status', filters.status);

      const url = `/api/admin/quick-access/daily-sales${queryParams.toString() ? `?${queryParams.toString()}` : ''}`;
      const res = await fetch(url, {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.sales)) {
          return data.sales;
        }
      }
    } catch {
      // fallback
    }
    return db.getDailySales(filters);
  }

  public async getBranchesAndStaff(): Promise<{
    branches: { id: string; name: string; address: string; phone: string; is_active: boolean }[];
    employees: { id: string; name: string; role: string; branch: string; phone: string; is_active: boolean }[];
  }> {
    try {
      const res = await fetch('/api/admin/quick-access/daily-sales/branches-and-staff', {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          return { branches: data.branches || [], employees: data.employees || [] };
        }
      }
    } catch {
      // fallback
    }
    return {
      branches: db.getBranches().map((b) => ({
        id: b.id,
        name: b.name,
        address: b.address,
        phone: b.phone || '',
        is_active: Boolean(b.is_active ?? true),
      })),
      employees: db.getEmployees(),
    };
  }

  public async getDailySalesAnalytics(): Promise<any> {
    try {
      const res = await fetch('/api/admin/quick-access/daily-sales/analytics', {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.analytics) {
          return data.analytics;
        }
      }
    } catch {
      // fallback
    }
    return db.getDailySalesAnalytics();
  }

  public async addDailySale(saleData: {
    date: string;
    branch?: string;
    shift?: string;
    cashierName?: string;
    cashAmount: number;
    cardAmount: number;
    electronicAmount: number;
    otherAmount: number;
    openingCash?: number;
    actualCash?: number;
    expenses?: any[];
    returns?: any[];
    items?: any[];
    discountsTotal?: number;
    discountsCount?: number;
    discountReason?: string;
    discountApprovedBy?: string;
    discrepancyReason?: string;
    notes?: string;
    isClosed?: boolean;
    force?: boolean;
  }): Promise<{ success: boolean; sale?: DailySaleRecord; warning?: string; message?: string }> {
    try {
      const res = await fetch('/api/admin/quick-access/daily-sales', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(saleData),
      });
      const data = await res.json();
      if (data.success && data.sale) {
        return { success: true, sale: data.sale };
      }
      if (res.status === 409 && data.warning === 'duplicate_date') {
        return { success: false, warning: 'duplicate_date', message: data.message };
      }
      return { success: false, message: data.error || 'Xatolik yuz berdi' };
    } catch {
      const sale = db.addDailySale(saleData);
      return { success: true, sale };
    }
  }

  public async updateDailySale(
    id: string,
    updates: Partial<DailySaleRecord>
  ): Promise<{ success: boolean; sale?: DailySaleRecord; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/daily-sales/${id}`, {
        method: 'PUT',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (data.success && data.sale) {
        return { success: true, sale: data.sale };
      }
      return { success: false, error: data.error };
    } catch {
      const res = db.updateDailySale(id, updates);
      return res;
    }
  }

  public async closeShift(
    id: string,
    actualCash: number,
    discrepancyReason?: string
  ): Promise<{ success: boolean; sale?: DailySaleRecord; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/daily-sales/${id}/close-shift`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ actualCash, discrepancyReason }),
      });
      const data = await res.json();
      if (data.success && data.sale) {
        return { success: true, sale: data.sale };
      }
      return { success: false, error: data.error };
    } catch {
      return db.closeDailySaleShift(id, actualCash, 'Admin', discrepancyReason);
    }
  }

  public async reopenShift(id: string): Promise<{ success: boolean; sale?: DailySaleRecord; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/daily-sales/${id}/reopen-shift`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
      });
      const data = await res.json();
      if (data.success && data.sale) {
        return { success: true, sale: data.sale };
      }
      return { success: false, error: data.error };
    } catch {
      return db.reopenDailySaleShift(id, 'Super Admin');
    }
  }

  public async deleteDailySale(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/daily-sales/${id}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        return { success: true };
      }
      return { success: false, error: data.error };
    } catch {
      return db.deleteDailySale(id);
    }
  }

  // 3. Tovar Kirimi (Inbound)
  public async recordInbound(data: {
    type: 'barcode' | 'manual' | 'waybill_ocr';
    arrivalDate: string;
    branch: string;
    supplier?: string;
    supplierId?: string;
    supplierInn?: string;
    invoiceNumber?: string;
    items: InboundReceiptItem[];
    photoUrl?: string;
    idempotencyKey?: string;
    paymentStatus?: InboundPaymentStatus;
    paidAmount?: number;
    paymentMethod?: UniversalPaymentCategory;
    paymentSource?: SupplierPaymentSource;
    dueDate?: string;
    notes?: string;
    splitPayments?: {
      amount: number;
      paymentMethod: AccountingPaymentMethod;
      sourceType: SupplierPaymentSource;
      note?: string;
    }[];
  }): Promise<{ success: boolean; receipt?: InboundReceipt; batches?: ProductBatch[]; updatedProducts?: Product[]; error?: string }> {
    try {
      const res = await fetch('/api/admin/quick-access/inbound', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(data),
      });

      const resData = await res.json().catch(() => ({}));

      if (res.ok && resData.success) {
        // Authoritative server persistence confirmed: sync returned data
        if (Array.isArray(resData.updatedProducts) && resData.updatedProducts.length > 0) {
          db.syncProducts(resData.updatedProducts);
        }
        if (resData.receipt) {
          db.syncInboundReceipt(resData.receipt, resData.batches);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:products-updated'));
          window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
          window.dispatchEvent(new CustomEvent('sahar:inbound-receipts-updated', { detail: { receipt: resData.receipt } }));
        }
        return {
          success: true,
          receipt: resData.receipt,
          batches: resData.batches,
          updatedProducts: resData.updatedProducts,
        };
      }

      // Explicit error from backend - NEVER return false success
      const errorMsg = resData.error || `Server xatoligi (${res.status}): Kirim bazaga saqlanmadi`;
      return { success: false, error: errorMsg };
    } catch (networkErr: any) {
      console.error('[quickAccessService.recordInbound Error]', networkErr);
      return {
        success: false,
        error: `Server bilan aloqa uzildi: ${networkErr?.message || 'Tarmoq xatoligi'}. Mahsulotlar bazaga saqlanmadi, iltimos qayta urinib ko‘ring.`,
      };
    }
  }

  // 3b. Kirimni Bekor Qilish (Reversal - Requirement 32)
  public async reverseInboundReceipt(
    receiptId: string,
    reason: string
  ): Promise<{ success: boolean; receipt?: InboundReceipt; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/inbound/${receiptId}/reversal`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (data.receipt) {
          db.syncInboundReceipt(data.receipt);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:products-updated'));
          window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
        }
        return { success: true, receipt: data.receipt };
      }
      return { success: false, error: data.error || `Bekor qilishda server xatoligi (${res.status})` };
    } catch (err: any) {
      console.error('[quickAccessService.reverseInboundReceipt Error]', err);
      return { success: false, error: `Server bilan aloqa uzildi: ${err?.message || 'Tarmoq xatoligi'}` };
    }
  }

  // 3c. Kirim va Nakladnoyni Tahrirlash (Edit / Correction with Audit Log - Section 8)
  public async editInboundReceipt(
    receiptId: string,
    updates: any,
    reason: string
  ): Promise<{ success: boolean; receipt?: InboundReceipt; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/inbound/${receiptId}`, {
        method: 'PUT',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ ...updates, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        if (data.receipt) {
          db.syncInboundReceipt(data.receipt);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:products-updated'));
          window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
          window.dispatchEvent(new CustomEvent('sahar:daily-cash-updated'));
        }
        return { success: true, receipt: data.receipt };
      }
      return { success: false, error: data.error || `Tahrirlashda server xatoligi (${res.status})` };
    } catch (err: any) {
      console.error('[quickAccessService.editInboundReceipt Error]', err);
      // Fallback to local DB
      try {
        const local = db.editInboundReceipt(receiptId, updates, 'Admin', reason);
        return { success: true, receipt: local.receipt };
      } catch (dbErr: any) {
        return { success: false, error: dbErr.message || 'Tahrirlashda xatolik yuz berdi' };
      }
    }
  }

  // 4. Inbound Receipts History
  public async getInboundReceipts(): Promise<InboundReceipt[]> {
    try {
      const res = await fetch('/api/admin/quick-access/inbound-receipts', {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.receipts)) {
          // Authoritative sync into local db for consistent offline and cross-component views
          db.syncInboundReceipts(data.receipts);
          return data.receipts;
        }
      }
    } catch {
      // fallback
    }
    return db.getInboundReceipts();
  }

  // 4b. Suppliers: List & Filtering
  public async getSuppliers(filter?: {
    status?: SupplierStatus | 'ALL';
    search?: string;
    includeTest?: boolean;
  }): Promise<Supplier[]> {
    try {
      const params = new URLSearchParams();
      if (filter?.status) params.set('status', filter.status);
      if (filter?.search) params.set('search', filter.search);
      if (filter?.includeTest) params.set('includeTest', 'true');

      const url = `/api/admin/quick-access/suppliers${params.toString() ? '?' + params.toString() : ''}`;
      const res = await fetch(url, {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.suppliers)) {
          return data.suppliers;
        }
      }
    } catch {
      // fallback to client db
    }
    return db.getSuppliers(filter);
  }

  public async getSupplierById(id: string): Promise<Supplier | undefined> {
    try {
      const res = await fetch(`/api/admin/quick-access/suppliers/${encodeURIComponent(id)}`, {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.supplier) {
          return data.supplier;
        }
      }
    } catch {}
    return db.getSupplierById(id);
  }

  public async saveSupplier(sup: Partial<Supplier>): Promise<{ success: boolean; supplier?: Supplier; error?: string }> {
    try {
      const res = await fetch('/api/admin/quick-access/suppliers', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(sup),
      });
      const data = await res.json();
      if (data.success) return { success: true, supplier: data.supplier };
      return { success: false, error: data.error };
    } catch (err: any) {
      if (sup.id) {
        const existing = db.getSupplierById(sup.id);
        if (existing) {
          const upd = db.updateSupplier({ ...existing, ...sup });
          return { success: true, supplier: upd };
        }
      }
      const created = db.insertSupplier(sup as any);
      return { success: true, supplier: created };
    }
  }

  public async updateSupplier(id: string, updates: Partial<Supplier>): Promise<{ success: boolean; supplier?: Supplier; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/suppliers/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (data.success) return { success: true, supplier: data.supplier };
      return { success: false, error: data.error };
    } catch {
      const existing = db.getSupplierById(id);
      if (existing) {
        const upd = db.updateSupplier({ ...existing, ...updates });
        return { success: true, supplier: upd };
      }
      return { success: false, error: 'Yetkazib beruvchi topilmadi' };
    }
  }

  public async deleteSupplier(id: string, force: boolean = false): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/suppliers/${encodeURIComponent(id)}?force=${force}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders(),
      });
      return await res.json();
    } catch {
      return db.deleteSupplier(id, force);
    }
  }

  // Supplier Catalog Isolated Products
  public async getProductsForSupplier(supplierId: string, search?: string): Promise<Product[]> {
    try {
      const url = `/api/admin/quick-access/suppliers/${encodeURIComponent(supplierId)}/products${search ? `?search=${encodeURIComponent(search)}` : ''}`;
      const res = await fetch(url, {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.products)) {
          return data.products;
        }
      }
    } catch {}
    let list = db.getProductsForSupplier(supplierId);
    if (search) {
      const q = search.toLowerCase().trim();
      list = list.filter((p) => p.name.toLowerCase().includes(q) || (p.barcode && p.barcode.includes(q)));
    }
    return list;
  }

  public async linkProductToSupplier(
    supplierId: string,
    payload: {
      productId?: string;
      agreedCost?: number;
      supplierSku?: string;
      packagingType?: string;
      unitsPerPackage?: number;
      notes?: string;
      isNewProduct?: boolean;
      newProductData?: {
        name: string;
        price: number;
        costPrice?: number;
        categoryId?: string;
        unit?: string;
        barcode?: string;
        brand?: string;
        image?: string;
      };
    }
  ): Promise<{ success: boolean; link?: SupplierProduct; product?: Product; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/suppliers/${encodeURIComponent(supplierId)}/products`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      return await res.json();
    } catch (err: any) {
      if (payload.productId) {
        const link = db.linkProductToSupplier(supplierId, payload.productId, payload);
        return { success: true, link, product: db.getProductById(payload.productId) };
      }
      return { success: false, error: err.message || 'Xatolik yuz berdi' };
    }
  }

  public async unlinkProductFromSupplier(supplierId: string, productId: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/admin/quick-access/suppliers/${encodeURIComponent(supplierId)}/products/${encodeURIComponent(productId)}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders(),
      });
      const data = await res.json();
      return !!data.success;
    } catch {
      return db.unlinkProductFromSupplier(supplierId, productId);
    }
  }

  // Supplier Agents
  public async saveSupplierAgent(
    supplierId: string,
    agent: Partial<SupplierAgent>
  ): Promise<{ success: boolean; agent?: SupplierAgent; supplier?: Supplier; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/suppliers/${encodeURIComponent(supplierId)}/agents`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(agent),
      });
      return await res.json();
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  public async deleteSupplierAgent(
    supplierId: string,
    agentId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/admin/quick-access/suppliers/${encodeURIComponent(supplierId)}/agents/${encodeURIComponent(agentId)}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders(),
      });
      return await res.json();
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  // Supplier Audit & Cleanup
  public async getSupplierAudit(): Promise<{
    success: boolean;
    summary: {
      total_suppliers: number;
      active_real_suppliers: number;
      test_suppliers: number;
      archived_suppliers: number;
    };
    test_suppliers_audit: Array<{
      id: string;
      name: string;
      status: string;
      is_test: boolean;
      receipt_count: number;
      product_count: number;
      can_delete: boolean;
      recommendation: string;
    }>;
  }> {
    try {
      const res = await fetch('/api/admin/quick-access/suppliers/audit', {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        return await res.json();
      }
    } catch {}
    return {
      success: true,
      summary: { total_suppliers: 0, active_real_suppliers: 0, test_suppliers: 0, archived_suppliers: 0 },
      test_suppliers_audit: [],
    };
  }

  public async cleanTestSuppliers(): Promise<{ success: boolean; archivedCount: number; deletedCount: number; message: string }> {
    try {
      const res = await fetch('/api/admin/quick-access/suppliers/clean-test', {
        method: 'POST',
        headers: this.getAuthHeaders(),
      });
      return await res.json();
    } catch (err: any) {
      return { success: false, archivedCount: 0, deletedCount: 0, message: err.message };
    }
  }

  // 4c. Stock Transfer between branches
  public async transferStock(data: {
    productId: string;
    fromBranch: string;
    toBranch: string;
    quantity: number;
    reason?: string;
  }) {
    try {
      const res = await fetch('/api/admin/quick-access/stock-transfer', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(data),
      });
      const resData = await res.json();
      if (resData.success) return { success: true, transfer: resData.transfer };
      return { success: false, error: resData.error };
    } catch {
      return db.transferStockBetweenBranches({ ...data, transferredBy: 'Admin' });
    }
  }

  // 4d. Stock Adjustment (Inventarizatsiya)
  public async adjustStock(productId: string, newStock: number, reason: string) {
    try {
      const res = await fetch('/api/admin/quick-access/stock-adjustment', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ productId, newStock, reason }),
      });
      const resData = await res.json();
      if (resData.success) return { success: true, product: resData.product };
      return { success: false, error: resData.error };
    } catch {
      return db.setProductStock(productId, newStock, reason, { id: 'adm-current', name: 'Admin' });
    }
  }

  // 4e. Reorder Recommendations
  public async getReorderRecommendations() {
    try {
      const res = await fetch('/api/admin/quick-access/reorder-recommendations', {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.recommendations)) {
          return data.recommendations;
        }
      }
    } catch {
      // fallback
    }
    return db.getReorderRecommendations();
  }

  // 4f. Generate Barcode (EAN-13)
  public async generateBarcode(): Promise<{ success: boolean; barcode: string }> {
    try {
      const res = await fetch('/api/admin/quick-access/generate-barcode', {
        method: 'POST',
        headers: this.getAuthHeaders(),
      });
      const data = await res.json();
      if (data.success && data.barcode) {
        return { success: true, barcode: data.barcode };
      }
    } catch {
      // fallback
    }
    return { success: true, barcode: db.generateEan13Barcode() };
  }

  // 5. Product Batches
  public async getBatches(productId?: string): Promise<ProductBatch[]> {
    try {
      const url = productId
        ? `/api/admin/quick-access/batches?productId=${encodeURIComponent(productId)}`
        : '/api/admin/quick-access/batches';
      const res = await fetch(url, {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.batches)) {
          return data.batches;
        }
      }
    } catch {
      // fallback
    }
    return db.getProductBatches(productId);
  }

  // 6. Nakladnoy OCR recognition
  public async processWaybillOcr(
    payload: {
      imageBase64?: string;
      pages?: { imageBase64: string; mimeType?: string; fileName?: string }[];
      mimeType?: string;
      rawText?: string;
      fileName?: string;
      isDemo?: boolean;
      requestId?: string;
    },
    signal?: AbortSignal
  ): Promise<WaybillOcrResult> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, 45000); // 45 seconds safety timeout

    // Chain caller's abort signal if provided
    if (signal) {
      signal.addEventListener('abort', () => controller.abort());
    }

    try {
      const res = await fetch('/api/admin/quick-access/waybill-ocr', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.items)) {
          return {
            success: true,
            supplier: data.supplier || 'Yetkazib beruvchi',
            supplierInn: data.supplierInn || '',
            documentDate: data.documentDate || data.invoiceDate || new Date().toISOString().slice(0, 10),
            invoiceDate: data.invoiceDate || data.documentDate || new Date().toISOString().slice(0, 10),
            invoiceNumber: data.invoiceNumber || '',
            notes: data.notes || '',
            items: data.items || [],
            totalQuantity: data.totalQuantity,
            grandTotal: data.grandTotal ?? data.total,
            requiresReview: Boolean(data.requiresReview),
            errors: data.errors || [],
            modelUsed: data.modelUsed,
            processingTimeMs: data.processingTimeMs,
            total: data.total ?? data.grandTotal,
          };
        } else {
          throw new Error(data.error || 'Nakladnoydan tovarlar jadvali aniqlanmadi. Iltimos, jadval to‘liq ko‘ringan faylni tekshiring.');
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Server xatosi (${res.status}): AI OCR xizmati bilan bog‘lanib bo‘lmadi.`);
      }
    } catch (err: any) {
      clearTimeout(timeoutId);

      if (err.name === 'AbortError') {
        throw new Error('Nakladnoyni tahlil qilish vaqti tugadi yoki bekor qilindi. Iltimos, qayta urinib ko‘ring.');
      }

      // ONLY if user explicitly triggered demo test mode, allow client-side demo fallback
      if (payload.isDemo) {
        const allProducts = db.getProducts();
        const demoItems = [
          { productName: 'Ramen', quantity: 20, costPrice: 8000, salePrice: 10500, barcode: '4780012345678', expiryDate: '2026-12-15' },
          { productName: 'Mayonez', quantity: 15, costPrice: 14000, salePrice: 18000, barcode: '4780098765432', expiryDate: '2026-11-20' },
          { productName: 'Rolton', quantity: 30, costPrice: 3500, salePrice: 5000, barcode: '4780055544332', expiryDate: '2027-03-01' },
        ];

        const mapped = demoItems.map((item, idx) => {
          const match = allProducts.find((p) => p.barcode === item.barcode || (p.name_uz || '').toLowerCase().includes(item.productName.toLowerCase()));
          const curStock = match?.stock_quantity || 0;
          return {
            id: `item-${idx}`,
            productId: match?.id,
            productName: match ? (match.name_uz || match.nameUz || item.productName) : item.productName,
            barcode: item.barcode,
            quantity: item.quantity,
            costPrice: item.costPrice,
            salePrice: item.salePrice,
            expiryDate: item.expiryDate,
            previousStock: curStock,
            newStock: curStock + item.quantity,
            isMatched: Boolean(match),
            isNewProduct: !match,
          };
        });

        return {
          supplier: 'Samarqand Oziq-Ovqat Savdo MCHJ',
          invoiceDate: new Date().toISOString().slice(0, 10),
          invoiceNumber: `NK-${Math.floor(10000 + Math.random() * 90000)}`,
          items: mapped,
        };
      }

      // STRICT USER REQUIREMENT: Real upload must throw a clear user-facing error and NEVER show fake items
      throw new Error(err.message || 'Nakladnoyni tahlil qilishda xatolik yuz berdi. Iltimos, qayta urinib ko‘ring.');
    }
  }

  // 7. Products Stock List with Quick Indicators
  public async getProductsStock(filter?: {
    search?: string;
    category?: string;
    stockStatus?: string;
  }): Promise<QuickStockProduct[]> {
    try {
      const params = new URLSearchParams();
      if (filter?.search) params.append('search', filter.search);
      if (filter?.category && filter.category !== 'all') params.append('category', filter.category);
      if (filter?.stockStatus && filter.stockStatus !== 'all') params.append('stockStatus', filter.stockStatus);

      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/admin/quick-access/products-stock${qs}`, {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.products)) {
          return data.products;
        }
      }
    } catch {
      // fallback
    }

    const products = db.getProducts(true).filter((p) => p.is_active !== false && p.status !== 'archived' && p.lifecycle_status !== 'ARCHIVED');
    const batches = db.getProductBatches();
    const categories = db.getCategories();
    const catMap = new Map(categories.map((c) => [c.id, c.name_uz || (c as any).nameUz || (c as any).name || c.id]));

    // Deduplicate products by id
    const seenIds = new Set<string>();
    const uniqueProducts = products.filter((p) => {
      if (!p.id || seenIds.has(p.id)) return false;
      seenIds.add(p.id);
      return true;
    });

    let items = uniqueProducts.map((p) => {
      const qty = p.stock_quantity ?? (p as any).stockQuantity ?? 0;
      const prodBatches = batches.filter((b) => b.productId === p.id);
      let stockStatus: 'danger' | 'warning' | 'ok' = 'ok';
      if (qty <= 3) {
        stockStatus = 'danger';
      } else if (qty <= 10) {
        stockStatus = 'warning';
      }

      const catName = (p.category_id && catMap.get(p.category_id)) || (p as any).category || 'Umumiy';

      return {
        id: p.id,
        name: p.name_uz || (p as any).nameUz || (p as any).name || 'Nomsiz tovar',
        barcode: p.barcode || 'Mavjud emas',
        sku: (p as any).sku || p.barcode || p.id,
        stockQuantity: qty,
        current_stock: qty,
        available_stock: qty,
        reserved_stock: 0,
        unit: p.unit || 'dona',
        costPrice: p.cost_price || (p as any).costPrice || 0,
        price: p.price || 0,
        category: catName,
        categoryId: p.category_id || '',
        stockStatus,
        batchesCount: prodBatches.length,
        soonestExpiryDate: prodBatches[0]?.expiryDate || null,
        image: p.image || db.getDefaultProductImageForCategory(p.category_id),
      };
    });

    if (filter?.search) {
      const q = filter.search.toLowerCase().trim();
      items = items.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          (p.sku && p.sku.toLowerCase().includes(q))
      );
    }
    if (filter?.category && filter.category !== 'all') {
      items = items.filter((p) => p.categoryId === filter.category || p.category === filter.category);
    }
    if (filter?.stockStatus && filter.stockStatus !== 'all') {
      items = items.filter((p) => p.stockStatus === filter.stockStatus);
    }

    return items;
  }

  // 8. Add Admin
  public async addAdmin(adminData: {
    telegram_id?: string;
    name: string;
    phone?: string;
    role: string;
    branch?: string;
    permissions?: string[];
  }): Promise<{ success: boolean; admin?: AdminUser; error?: string }> {
    try {
      const res = await fetch('/api/admin/quick-access/admins', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(adminData),
      });
      const data = await res.json();
      if (data.success && data.admin) {
        return { success: true, admin: data.admin };
      }
      return { success: false, error: data.error };
    } catch {
      const newAdmin = db.insertAdmin({
        id: `adm-${Date.now()}`,
        name: adminData.name,
        telegram_id: adminData.telegram_id,
        username: adminData.telegram_id ? `tg_${adminData.telegram_id}` : undefined,
        phone: adminData.phone,
        role: adminData.role as any,
        branch: adminData.branch || 'Bosh do‘kon',
        permissions: (adminData.permissions as any) || ['orders.view', 'catalog.view'],
        is_active: true,
      });
      return { success: true, admin: newAdmin };
    }
  }

  // 9. Check Duplicate (Requirement 24)
  public async checkDuplicate(barcode?: string, sku?: string, name?: string) {
    try {
      const res = await fetch('/api/admin/quick-access/check-duplicate', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ barcode, sku, name }),
      });
      const data = await res.json();
      if (data.success) return data;
    } catch {
      // fallback
    }
    return db.checkProductDuplicate(barcode, sku, name);
  }

  // 10. Supplier Inbound History & Analytics Report (Requirement 11)
  public async getSupplierReport(idOrName: string) {
    try {
      const res = await fetch(`/api/admin/quick-access/supplier-report/${encodeURIComponent(idOrName)}`, {
        headers: this.getAuthHeaders(),
      });
      const data = await res.json();
      if (data.success && data.report) return data.report;
    } catch {
      // fallback
    }
    return db.getSupplierReport(idOrName);
  }

  // 11. Authoritative Admin Orders API (Live Database Source of Truth)
  public async getOrders(filters?: {
    status?: string;
    branchId?: string;
    search?: string;
    dateRange?: string;
    sort?: string;
  }): Promise<{ success: boolean; orders: Order[]; error?: string }> {
    try {
      const params = new URLSearchParams();
      if (filters?.status && filters.status !== 'all' && filters.status !== 'Barchasi') {
        params.set('status', filters.status);
      }
      if (filters?.branchId && filters.branchId !== 'all') {
        params.set('branchId', filters.branchId);
      }
      if (filters?.search && filters.search.trim()) {
        params.set('q', filters.search.trim());
      }
      if (filters?.dateRange && filters.dateRange !== 'all') {
        params.set('dateRange', filters.dateRange);
      }
      if (filters?.sort && filters.sort !== 'date_desc') {
        params.set('sort', filters.sort);
      }

      const queryString = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/admin/orders${queryString}`, {
        credentials: 'include',
        headers: this.getAuthHeaders(),
      });

      if (!res.ok) {
        // Fallback to /api/orders with admin headers
        const fallbackRes = await fetch(`/api/orders${queryString}`, {
          credentials: 'include',
          headers: this.getAuthHeaders(),
        });
        if (fallbackRes.ok) {
          const fbData = await fallbackRes.json();
          if (fbData.success && Array.isArray(fbData.orders)) {
            fbData.orders.forEach((o: Order) => db.upsertOrder(o));
            const sorted = [...fbData.orders].sort(
              (a, b) => new Date(b.created_at || (b as any).createdAt || 0).getTime() - new Date(a.created_at || (a as any).createdAt || 0).getTime()
            );
            return { success: true, orders: sorted };
          }
        }
        throw new Error(`HTTP ${res.status}: Buyurtmalarni yuklab bo‘lmadi`);
      }

      const data = await res.json();
      if (data.success && Array.isArray(data.orders)) {
        // Sync into local DB cache
        data.orders.forEach((o: Order) => db.upsertOrder(o));
        const sorted = [...data.orders].sort(
          (a, b) => new Date(b.created_at || (b as any).createdAt || 0).getTime() - new Date(a.created_at || (a as any).createdAt || 0).getTime()
        );
        return { success: true, orders: sorted };
      }
      return { success: false, orders: db.getOrders(), error: data.error };
    } catch (err: any) {
      console.warn('[QuickAccessService.getOrders] API warning, falling back to local database cache:', err);
      const localOrders = db.getOrders();
      const sorted = [...localOrders].sort(
        (a, b) => new Date(b.created_at || (b as any).createdAt || 0).getTime() - new Date(a.created_at || (a as any).createdAt || 0).getTime()
      );
      return { success: true, orders: sorted, error: err.message };
    }
  }

  // --- Purchase Orders (Ta'minotchi buyurtmalari) Suite ---
  async getPurchaseOrders(status?: string): Promise<{ success: boolean; purchaseOrders: PurchaseOrder[]; error?: string }> {
    try {
      const q = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
      const res = await fetch(`/api/purchase-orders${q}`, {
        headers: this.getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.purchaseOrders)) {
          return { success: true, purchaseOrders: data.purchaseOrders };
        }
      }
      return { success: true, purchaseOrders: db.getPurchaseOrders(status) };
    } catch (err: any) {
      return { success: true, purchaseOrders: db.getPurchaseOrders(status) };
    }
  }

  async createPurchaseOrder(payload: any): Promise<{ success: boolean; purchaseOrder?: PurchaseOrder; error?: string }> {
    try {
      const res = await fetch('/api/purchase-orders', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.purchaseOrder) {
          return { success: true, purchaseOrder: data.purchaseOrder };
        }
      }
      const localPO = db.createPurchaseOrder(payload);
      return { success: true, purchaseOrder: localPO };
    } catch (err: any) {
      const localPO = db.createPurchaseOrder(payload);
      return { success: true, purchaseOrder: localPO };
    }
  }

  async receivePurchaseOrder(
    id: string,
    branch?: string
  ): Promise<{ success: boolean; purchaseOrder?: PurchaseOrder; receipt?: InboundReceipt; error?: string }> {
    try {
      const res = await fetch(`/api/purchase-orders/${id}/receive`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ branch }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          return { success: true, purchaseOrder: data.purchaseOrder, receipt: data.receipt };
        }
        return { success: false, error: data.error };
      }
      return db.receivePurchaseOrder(id, branch);
    } catch (err: any) {
      return db.receivePurchaseOrder(id, branch);
    }
  }

  async updatePurchaseOrderStatus(
    id: string,
    status: any,
    notes?: string
  ): Promise<{ success: boolean; purchaseOrder?: PurchaseOrder; error?: string }> {
    try {
      const res = await fetch(`/api/purchase-orders/${id}/status`, {
        method: 'PATCH',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ status, notes }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          return { success: true, purchaseOrder: data.purchaseOrder };
        }
      }
      return db.updatePurchaseOrderStatus(id, status, notes);
    } catch (err: any) {
      return db.updatePurchaseOrderStatus(id, status, notes);
    }
  }

  /**
   * Product Master Matching Engine (Priorities 1 to 5)
   * Solishtirish ustuvorligi:
   * 1. Aniq shtrix-kod
   * 2. Ishlab chiqaruvchi artikuli yoki SKU
   * 3. Brend va ishlab chiqaruvchi
   * 4. Mahsulot nomi (aniq va normalizatsiyalangan)
   * 5. Gramm/hajm va fuzzy o'xshashlik
   */
  public findSuggestedMatches(
    name: string,
    barcode?: string,
    sku?: string,
    brand?: string,
    weightVolume?: string
  ): Array<{
    product: Product;
    score: number;
    reason: string;
    priority: 1 | 2 | 3 | 4 | 5;
    matchType: 'barcode' | 'sku' | 'exact_name' | 'normalized_name' | 'brand_weight' | 'fuzzy';
  }> {
    const allProducts = db.getProducts().filter((p) => p.is_deleted !== true && p.status !== 'archived');
    const cleanBc = (barcode || '').trim().replace(/[^0-9A-Za-z]/g, '');
    const cleanSku = (sku || '').trim().toLowerCase();
    const cleanName = (name || '').trim().toLowerCase();

    const normalize = (s: string) =>
      (s || '')
        .toLowerCase()
        .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()'"«»]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const normQuery = normalize(cleanName);
    const results: Array<{
      product: Product;
      score: number;
      reason: string;
      priority: 1 | 2 | 3 | 4 | 5;
      matchType: 'barcode' | 'sku' | 'exact_name' | 'normalized_name' | 'brand_weight' | 'fuzzy';
    }> = [];

    const seenIds = new Set<string>();

    // 1. Priority 1: Exact Barcode Match
    if (cleanBc) {
      const bcMatch = allProducts.find((p) => p.barcode && p.barcode.trim().replace(/[^0-9A-Za-z]/g, '') === cleanBc);
      if (bcMatch && !seenIds.has(bcMatch.id)) {
        seenIds.add(bcMatch.id);
        results.push({
          product: bcMatch,
          score: 100,
          reason: `Aniq shtrix-kod mos keldi: ${cleanBc}`,
          priority: 1,
          matchType: 'barcode',
        });
      }
    }

    // 2. Priority 2: Exact SKU Match
    if (cleanSku) {
      const skuMatch = allProducts.find((p) => p.sku && p.sku.trim().toLowerCase() === cleanSku);
      if (skuMatch && !seenIds.has(skuMatch.id)) {
        seenIds.add(skuMatch.id);
        results.push({
          product: skuMatch,
          score: 98,
          reason: `SKU / Artikul mos keldi: ${skuMatch.sku}`,
          priority: 2,
          matchType: 'sku',
        });
      }
    }

    // 3. Priority 3: Exact Name Match
    if (normQuery.length >= 2) {
      for (const p of allProducts) {
        if (seenIds.has(p.id)) continue;
        const pUz = (p.name_uz || p.nameUz || '').trim().toLowerCase();
        const pRu = (p.name_ru || p.nameRu || '').trim().toLowerCase();
        if (pUz === cleanName || pRu === cleanName) {
          seenIds.add(p.id);
          results.push({
            product: p,
            score: 96,
            reason: `Mahsulot nomi to‘liq mos keldi`,
            priority: 3,
            matchType: 'exact_name',
          });
        }
      }
    }

    // 4. Priority 4: Normalized & Cross-Alphabet Name Match (Latin <-> Cyrillic)
    if (normQuery.length >= 2) {
      const normLatinQuery = normalizeForSearch(cleanName);
      for (const p of allProducts) {
        if (seenIds.has(p.id)) continue;
        const pUzNorm = normalize(p.name_uz || p.nameUz || '');
        const pRuNorm = normalize(p.name_ru || p.nameRu || '');
        const pLatinSearch = normalizeForSearch(p.name_uz || p.nameUz || '');

        if (pUzNorm === normQuery || pRuNorm === normQuery || (normLatinQuery && pLatinSearch === normLatinQuery)) {
          seenIds.add(p.id);
          results.push({
            product: p,
            score: 92,
            reason: `Normalizatsiyalangan nom mos keldi`,
            priority: 4,
            matchType: 'normalized_name',
          });
        } else if (matchesProductSearch(p, cleanName)) {
          seenIds.add(p.id);
          results.push({
            product: p,
            score: 90,
            reason: `Universal lotin-kirill mosligi topildi`,
            priority: 4,
            matchType: 'normalized_name',
          });
        }
      }
    }

    // 5. Priority 5: Brand + Weight/Volume & Token Fuzzy
    const queryTokens = new Set(normQuery.split(' ').filter((w) => w.length > 1));
    for (const p of allProducts) {
      if (seenIds.has(p.id)) continue;
      const pName = normalize(p.name_uz || p.nameUz || '');
      const pTokens = new Set(pName.split(' ').filter((w) => w.length > 1));
      if (pTokens.size === 0) continue;

      let intersection = 0;
      for (const t of queryTokens) {
        if (pTokens.has(t)) intersection++;
      }
      const similarity = (2 * intersection) / (queryTokens.size + pTokens.size);

      // Brand check
      const pBrand = normalize(p.brand || '');
      const qBrand = normalize(brand || '');
      const brandMatches = qBrand && pBrand && (qBrand.includes(pBrand) || pBrand.includes(qBrand));

      // Weight check
      const pWeight = normalize(p.weight_volume || (p as any).weightVolume || '');
      const qWeight = normalize(weightVolume || '');
      const weightMatches = qWeight && pWeight && (qWeight === pWeight);

      let score = Math.round(similarity * 88);
      if (brandMatches) score = Math.min(89, score + 10);
      if (weightMatches) score = Math.min(89, score + 10);

      if (score >= 60) {
        seenIds.add(p.id);
        results.push({
          product: p,
          score,
          reason: brandMatches && weightMatches
            ? `Brend (${p.brand}) va hajm (${p.weight_volume}) bo‘yicha o‘xshash`
            : `O‘xshash mahsulot (${score}% muvofiqlik)`,
          priority: 5,
          matchType: brandMatches ? 'brand_weight' : 'fuzzy',
        });
      }
    }

    return results.sort((a, b) => b.score - a.score).slice(0, 10);
  }

  // =========================================================================
  // MULTI-BRANCH INVENTORY, TRANSFERS, COMPARISON & RECONCILIATION
  // =========================================================================

  public async getBranchInventory(branchId: string, opts?: { q?: string; onlyStocked?: boolean }) {
    const params = new URLSearchParams();
    if (opts?.q) params.set('q', opts.q);
    if (opts?.onlyStocked) params.set('onlyStocked', 'true');
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`/api/admin/branches/${encodeURIComponent(branchId)}/inventory${qs}`, {
      credentials: 'include',
      headers: this.getAuthHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Ombor ma’lumotlarini yuklab bo‘lmadi');
    return data;
  }

  public async performBranchStocktake(
    branchId: string,
    items: Array<{ product_id: string; counted_quantity: number; note?: string }>,
    note?: string
  ) {
    const res = await fetch(`/api/admin/branches/${encodeURIComponent(branchId)}/stocktake`, {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeadersWithContent(),
      body: JSON.stringify({ items, note }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Inventarizatsiyani saqlashda xatolik');
    return data;
  }

  private getHeadersWithContent() {
    return {
      'Content-Type': 'application/json',
      ...this.getAuthHeaders(),
    };
  }

  public async getTransfers(filter?: { branchId?: string; direction?: string; status?: string }) {
    const params = new URLSearchParams();
    if (filter?.branchId) params.set('branchId', filter.branchId);
    if (filter?.direction) params.set('direction', filter.direction);
    if (filter?.status) params.set('status', filter.status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await fetch(`/api/admin/transfers${qs}`, {
      credentials: 'include',
      headers: this.getAuthHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Transferlarni yuklab bo‘lmadi');
    return data.transfers || [];
  }

  public async createTransfer(payload: {
    from_branch_id: string;
    to_branch_id: string;
    items: Array<{ product_id: string; requested_qty: number; unit_cost?: number; note?: string }>;
    reason?: string;
    notes?: string;
    auto_submit?: boolean;
    idempotency_key?: string;
  }) {
    const res = await fetch('/api/admin/transfers', {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeadersWithContent(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Transfer yaratishda xatolik');
    return data.transfer;
  }

  public async submitTransfer(transferId: string) {
    const res = await fetch(`/api/admin/transfers/${encodeURIComponent(transferId)}/submit`, {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeadersWithContent(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Transferni tasdiqlashda xatolik');
    return data.transfer;
  }

  public async dispatchTransfer(
    transferId: string,
    items?: Array<{ product_id: string; shipped_qty: number }>
  ) {
    const res = await fetch(`/api/admin/transfers/${encodeURIComponent(transferId)}/dispatch`, {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeadersWithContent(),
      body: JSON.stringify(items ? { items } : {}),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Transferni jo‘natishda xatolik');
    return data.transfer;
  }

  public async receiveTransfer(
    transferId: string,
    items: Array<{ product_id: string; received_qty: number; note?: string }>,
    idempotencyKey?: string
  ) {
    const res = await fetch(`/api/admin/transfers/${encodeURIComponent(transferId)}/receive`, {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeadersWithContent(),
      body: JSON.stringify({
        items,
        idempotency_key: idempotencyKey || `recv:${transferId}:${Date.now()}`,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Transferni qabul qilishda xatolik');
    return data.transfer;
  }

  public async rejectTransfer(transferId: string, reason: string) {
    const res = await fetch(`/api/admin/transfers/${encodeURIComponent(transferId)}/reject`, {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeadersWithContent(),
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Transferni rad etishda xatolik');
    return data.transfer;
  }

  public async cancelTransfer(transferId: string, reason: string) {
    const res = await fetch(`/api/admin/transfers/${encodeURIComponent(transferId)}/cancel`, {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeadersWithContent(),
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Transferni bekor qilishda xatolik');
    return data.transfer;
  }

  public async getMultiBranchComparison(opts?: {
    range?: string;
    startDate?: string;
    endDate?: string;
    includeInactive?: boolean;
  }) {
    const params = new URLSearchParams();
    if (opts?.range) params.set('range', opts.range);
    if (opts?.startDate) params.set('startDate', opts.startDate);
    if (opts?.endDate) params.set('endDate', opts.endDate);
    if (opts?.includeInactive) params.set('includeInactive', 'true');
    const res = await fetch(`/api/admin/multi-branch/comparison?${params.toString()}`, {
      credentials: 'include',
      headers: this.getAuthHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Taqqoslash ma’lumotlarini yuklab bo‘lmadi');
    return data.comparison;
  }

  public async getReconciliationItems(status?: 'NEEDS_REVIEW' | 'RESOLVED' | 'DISMISSED') {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await fetch(`/api/admin/reconciliation${qs}`, {
      credentials: 'include',
      headers: this.getAuthHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Muvofiqlashtirish yozuvlarini yuklab bo‘lmadi');
    return data.items || [];
  }

  public async resolveReconciliationItem(id: string, branchId: string, note?: string) {
    const res = await fetch(`/api/admin/reconciliation/${encodeURIComponent(id)}/resolve`, {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeadersWithContent(),
      body: JSON.stringify({ branchId, note }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Biriktirishda xatolik');
    return data.item;
  }

  public async dismissReconciliationItem(id: string, reason?: string) {
    const res = await fetch(`/api/admin/reconciliation/${encodeURIComponent(id)}/dismiss`, {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeadersWithContent(),
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Rad etishda xatolik');
    return data.item;
  }

  public async getBranchAuditLogs(branchId?: string, limit: number = 100) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (branchId) params.set('branchId', branchId);
    const res = await fetch(`/api/admin/branch-audit-logs?${params.toString()}`, {
      credentials: 'include',
      headers: this.getAuthHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.error || 'Audit loglarni yuklab bo‘lmadi');
    return data.logs || [];
  }
}

export const quickAccessService = new QuickAccessService();
