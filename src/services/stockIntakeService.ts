import { InboundReceipt, InboundReceiptItem, IntakeDraft, Branch, Supplier, Product, ProductVariant } from '../types';

export interface BarcodeLookupResult {
  found: boolean;
  product?: Product;
  variant?: ProductVariant;
  branchStock: number;
  lastPurchasePrice: number | null;
  priceSource?: string;
  unitConversions: Array<{ unit: string; multiplier: number; label: string; isBase?: boolean }>;
}

export interface IntakeConfirmationPayload {
  type: 'barcode' | 'manual' | 'waybill_ocr';
  arrivalDate: string;
  branch: string;
  warehouse?: string;
  supplier: string;
  supplierId?: string;
  supplierInn?: string;
  invoiceNumber?: string;
  items: InboundReceiptItem[];
  photoUrl?: string;
  paymentStatus: 'PAID' | 'PARTIALLY_PAID' | 'CREDIT';
  paidAmount: number;
  paymentMethod: 'TODAY_CASH' | 'CLICK' | 'BANK_TRANSFER' | 'OLD_CASH' | 'CREDIT' | 'SPLIT';
  paymentSource?: string;
  dueDate?: string;
  notes?: string;
  idempotencyKey?: string;
  splitPayments?: Array<{
    amount: number;
    paymentMethod: any;
    sourceType: any;
    note?: string;
    code?: 'KAS' | 'KLIK' | 'PER' | 'UY' | 'QARZ';
  }>;
}

import { authService } from './authService';

class StockIntakeService {
  private getHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      ...authService.getAdminAuthHeaders(),
    };
  }

  private resolveConcreteBranch(branch?: string): string {
    const cleaned = String(branch || '').trim();
    if (!cleaned || cleaned.toUpperCase() === 'ALL') {
      const session = authService.getAdminSession();
      return (session.user as any)?.branch || (session.user as any)?.branch_id || 'Bosh do‘kon (Chirchiq)';
    }
    return cleaned;
  }

  public async lookupBarcode(
    barcode: string,
    branch?: string,
    supplierId?: string
  ): Promise<BarcodeLookupResult> {
    try {
      const concreteBranch = this.resolveConcreteBranch(branch);
      const q = new URLSearchParams({
        barcode: barcode.trim(),
        branch: concreteBranch,
      });
      if (supplierId) q.append('supplierId', supplierId);

      const res = await fetch(`/api/admin/stock-intake/lookup?${q.toString()}`, {
        credentials: 'include',
        headers: this.getHeaders(),
      });
      if (!res.ok) {
        throw new Error(`Lookup failed (${res.status})`);
      }
      const data = await res.json();
      return {
        found: !!data.found,
        product: data.product,
        variant: data.variant,
        branchStock: data.branchStock ?? 0,
        lastPurchasePrice: data.lastPurchasePrice ?? null,
        priceSource: data.priceSource,
        unitConversions: data.unitConversions || [],
      };
    } catch (err: any) {
      console.warn('[StockIntakeService] Barcode lookup error:', err);
      return {
        found: false,
        branchStock: 0,
        lastPurchasePrice: null,
        unitConversions: [],
      };
    }
  }

  public async getBranches(): Promise<Branch[]> {
    try {
      const res = await fetch('/api/admin/branches', {
        credentials: 'include',
        headers: this.getHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.branches) && json.branches.length > 0) {
          return json.branches;
        }
      }
    } catch (e) {
      console.warn('[StockIntakeService] Error fetching branches:', e);
    }
    // Fallback guaranteed branches
    return [
      {
        id: 'br-main',
        name: 'Bosh do‘kon (Chirchiq)',
        code: 'CHIR-01',
        phone: '+998943363999',
        address: 'Chirchiq shahar, A.Temur ko‘chasi 72-uy',
        status: 'ACTIVE',
        is_active: true,
      },
      {
        id: 'br-humo',
        name: 'HUMO MARKET (Chirchiq)',
        code: 'CHIR-02',
        phone: '+998943363999',
        address: 'Chirchiq sh., Institut yotoqxona ro‘parasi',
        status: 'ACTIVE',
        is_active: true,
      },
      {
        id: 'br-ped',
        name: 'Ped institut (Xo‘jalik & Gigiyena)',
        code: 'CHIR-03',
        phone: '+998943363999',
        address: 'Chirchiq sh., Universitet stadioni yoni',
        status: 'ACTIVE',
        is_active: true,
      },
    ];
  }

  public async getSuppliers(): Promise<Supplier[]> {
    try {
      const res = await fetch('/api/admin/quick-access/suppliers', {
        credentials: 'include',
        headers: this.getHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.suppliers)) {
          return json.suppliers;
        }
      }
    } catch (e) {
      console.warn('[StockIntakeService] Error fetching suppliers:', e);
    }
    return [];
  }

  public async getSupplierCatalog(supplierId: string): Promise<any[]> {
    try {
      const res = await fetch(`/api/admin/stock-intake/suppliers/${encodeURIComponent(supplierId)}/catalog`, {
        credentials: 'include',
        headers: this.getHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        return json.catalog || [];
      }
    } catch (e) {
      console.warn('[StockIntakeService] Error fetching supplier catalog:', e);
    }
    return [];
  }

  public async getPriceHistory(
    productId: string,
    branch: string,
    supplierId?: string
  ): Promise<{ lastCostPrice: number | null; lastArrivalDate?: string; supplierName?: string; priceSource?: string }> {
    try {
      const concreteBranch = this.resolveConcreteBranch(branch);
      const q = new URLSearchParams({ branch: concreteBranch });
      if (supplierId) q.append('supplierId', supplierId);
      const res = await fetch(`/api/admin/stock-intake/price-history/${encodeURIComponent(productId)}?${q.toString()}`, {
        credentials: 'include',
        headers: this.getHeaders(),
      });
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      console.warn('[StockIntakeService] Error fetching price history:', e);
    }
    return { lastCostPrice: null, priceSource: 'none' };
  }

  public async getDrafts(): Promise<IntakeDraft[]> {
    try {
      const res = await fetch('/api/admin/stock-intake/drafts', {
        credentials: 'include',
        headers: this.getHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        return json.drafts || [];
      }
    } catch (e) {
      console.warn('[StockIntakeService] Error fetching drafts:', e);
    }
    return [];
  }

  public async saveDraft(draft: Partial<IntakeDraft>): Promise<IntakeDraft> {
    const safeDraft: Partial<IntakeDraft> = {
      ...draft,
      branch: this.resolveConcreteBranch(draft.branch),
    };
    const res = await fetch('/api/admin/stock-intake/drafts', {
      method: 'POST',
      credentials: 'include',
      headers: this.getHeaders(),
      body: JSON.stringify(safeDraft),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Qoralamani saqlashda xatolik yuz berdi');
    }
    return json.draft;
  }

  public async deleteDraft(draftId: string): Promise<boolean> {
    const res = await fetch(`/api/admin/stock-intake/drafts/${encodeURIComponent(draftId)}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    });
    const json = await res.json();
    return !!json.success;
  }

  public async inlineCreateProduct(payload: {
    name_uz: string;
    barcode?: string;
    category_id?: string;
    brand?: string;
    price: number;
    cost_price: number;
    unit?: string;
    units_per_package?: number;
    package_type?: string;
    volume_or_weight?: string;
    image?: string;
    supplier_id?: string;
  }): Promise<{ product: Product; isNew: boolean }> {
    const res = await fetch('/api/admin/stock-intake/inline-product', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Yangi mahsulot yaratishda xatolik');
    }
    return { product: json.product, isNew: json.isNew };
  }

  public async confirmIntake(payload: IntakeConfirmationPayload): Promise<{
    receipt: InboundReceipt;
    batches?: any[];
    updatedProducts?: any[];
  }> {
    const res = await fetch('/api/admin/quick-access/inbound', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Tovar kirimini tasdiqlashda xatolik yuz berdi');
    }
    return {
      receipt: json.receipt,
      batches: json.batches,
      updatedProducts: json.updatedProducts,
    };
  }

  public async getReceipts(): Promise<InboundReceipt[]> {
    const res = await fetch('/api/admin/quick-access/inbound-receipts', {
      headers: this.getHeaders(),
    });
    if (!res.ok) throw new Error('Kirimlar ro‘yxatini yuklashda xatolik');
    const json = await res.json();
    return json.receipts || [];
  }

  public async reverseReceipt(receiptId: string, reason: string): Promise<boolean> {
    const res = await fetch(`/api/admin/stock-intake/receipts/${encodeURIComponent(receiptId)}/reversal`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ reason }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Kirimni bekor qilishda xatolik');
    }
    return true;
  }
}

export const stockIntakeService = new StockIntakeService();
