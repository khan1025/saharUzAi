import { authService } from './authService';
import { Product, StockMovement } from '../types';
import {
  ProductDuplicateCheckInput,
  ProductDuplicateCheckResult,
  checkProductDuplicate,
  tokenizeProduct,
} from '../utils/productDuplicateDetector';
import { db } from './database';

export interface SingleProductImportPayload {
  name: string;
  nameRu?: string;
  barcode?: string;
  sku?: string;
  brand?: string;
  weightVolume?: string;
  categoryId?: string;
  price?: number;
  costPrice?: number;
  quantity: number;
  unit?: string;
  descriptionUz?: string;
  descriptionRu?: string;
  imageUrl?: string;
  selectedCandidateUrl?: string;
  autoApproveImage?: boolean;
}

export interface SingleImportResult {
  success: boolean;
  isDuplicate: boolean;
  product: Product;
  stockMovement?: StockMovement;
  imageAction: 'PRESERVED' | 'FOUND_PENDING' | 'FOUND_AUTO_APPROVED' | 'MISSING' | 'CUSTOM_SET';
  imageCandidates?: Array<{
    imageUrl: string;
    sourceDomain?: string;
    confidence: number;
    title?: string;
  }>;
  message: string;
  error?: string;
}

export interface BatchImportSummary {
  totalProcessed: number;
  existingUpdated: number;
  newProductsCreated: number;
  imagesFoundAndPending: number;
  imagesAutoApproved: number;
  imagesPreserved: number;
  imagesMissing: number;
  errorsCount: number;
  results: Array<{
    input: SingleProductImportPayload;
    result?: SingleImportResult;
    error?: string;
  }>;
}

class ProductImportService {
  private getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const token = authService.getAdminToken();
    if (token) {
      headers['authorization'] = `Bearer ${token}`;
      headers['x-admin-token'] = token;
    }
    return headers;
  }

  /**
   * Fast duplicate check against backend DB
   */
  public async checkDuplicate(input: ProductDuplicateCheckInput): Promise<ProductDuplicateCheckResult> {
    try {
      const res = await fetch('/api/admin/products/check-import-duplicate', {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(input),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          return data.result;
        }
      }
    } catch (err) {
      console.warn('[ProductImportService.checkDuplicate API fallback]', err);
    }

    // Client-side fallback using local db products
    const allProducts = db.getProducts();
    return checkProductDuplicate(input, allProducts);
  }

  /**
   * Import a single product following the strict SAHAR.UZ flow
   */
  public async importSingle(payload: SingleProductImportPayload): Promise<SingleImportResult> {
    const res = await fetch('/api/admin/products/import-single', {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Mahsulotni import qilishda xatolik yuz berdi');
    }

    const data = await res.json();
    if (data.product) {
      db.upsertProduct(data.product);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sahar:products-updated'));
        window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
      }
    }
    return data;
  }

  /**
   * Import multiple products in batch
   */
  public async importBatch(items: SingleProductImportPayload[]): Promise<BatchImportSummary> {
    const res = await fetch('/api/admin/products/import-batch', {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ items }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Ommaviy import qilishda server xatoligi yuz berdi');
    }

    const data: BatchImportSummary = await res.json();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sahar:products-updated'));
      window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
    }
    return data;
  }

  /**
   * Parse arbitrary user input: Text lines, CSV, Tab-separated (Excel paste), or JSON
   */
  public parseInputText(text: string): SingleProductImportPayload[] {
    if (!text || !text.trim()) return [];

    const trimmed = text.trim();

    // Check if JSON array
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((item: any) => ({
            name: String(item.name || item.productName || item.nomi || '').trim(),
            nameRu: item.nameRu || item.name_ru,
            barcode: item.barcode || item.shtrixkod || '',
            sku: item.sku || item.artikul || '',
            brand: item.brand,
            weightVolume: item.weightVolume || item.weight_volume || item.hajm,
            categoryId: item.categoryId || item.category_id,
            price: Number(item.price || item.narxi) || 0,
            costPrice: Number(item.costPrice || item.cost_price || item.tannarx) || 0,
            quantity: Number(item.quantity || item.miqdor || item.qty) || 1,
            unit: item.unit || 'dona',
            imageUrl: item.image || item.imageUrl,
          })).filter((p) => p.name.length > 0);
        }
      } catch {
        // Not valid JSON, continue with line-by-line parser
      }
    }

    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const parsedItems: SingleProductImportPayload[] = [];

    for (const rawLine of lines) {
      const line = rawLine.trim();
      // Skip CSV header rows
      if (/^(nomi|name|product|tovar|mahsulot)/i.test(line)) continue;

      // Detect separator: Tab, Semicolon, Comma, or Dash
      let parts: string[] = [];
      if (line.includes('\t')) {
        parts = line.split('\t').map((p) => p.trim());
      } else if (line.includes(';')) {
        parts = line.split(';').map((p) => p.trim());
      } else if (line.includes(',')) {
        parts = line.split(',').map((p) => p.trim());
      } else if (line.includes(' - ')) {
        parts = line.split(' - ').map((p) => p.trim());
      } else {
        parts = [line];
      }

      let name = '';
      let quantity = 1;
      let price = 0;
      let costPrice = 0;
      let barcode = '';
      let sku = '';

      if (parts.length >= 1) {
        // Look for barcode in parts: usually 8 to 14 digits
        for (let i = 0; i < parts.length; i++) {
          const cleanDigit = parts[i].replace(/\D/g, '');
          if (cleanDigit.length >= 8 && cleanDigit.length <= 14) {
            barcode = cleanDigit;
            parts.splice(i, 1);
            break;
          }
        }
      }

      if (parts.length >= 1) {
        name = parts[0];
      }

      if (parts.length >= 2) {
        // Extract quantity from parts[1] (e.g. "50 dona", "10 kg", "20")
        const qMatch = parts[1].match(/\b\d+[\.,]?\d*\b/);
        if (qMatch) {
          quantity = parseFloat(qMatch[0].replace(',', '.')) || 1;
        }
      }

      if (parts.length >= 3) {
        // Extract price from parts[2] (e.g. "12000 so'm", "15,000")
        const cleanPrice = parts[2].replace(/[^\d]/g, '');
        if (cleanPrice) {
          price = parseInt(cleanPrice, 10);
        }
      }

      if (parts.length >= 4) {
        // Extract cost price if available
        const cleanCost = parts[3].replace(/[^\d]/g, '');
        if (cleanCost) {
          costPrice = parseInt(cleanCost, 10);
        }
      }

      if (name && name.length >= 2) {
        const tokens = tokenizeProduct(name);
        parsedItems.push({
          name: name.trim(),
          barcode: barcode || undefined,
          sku: sku || undefined,
          brand: tokens.brand || undefined,
          weightVolume: tokens.weightVolume?.standardString || undefined,
          quantity: Math.max(1, quantity),
          price: price > 0 ? price : 0,
          costPrice: costPrice > 0 ? costPrice : Math.round(price * 0.75),
          unit: tokens.weightVolume?.unit === 'kg' ? 'kg' : 'dona',
        });
      }
    }

    return parsedItems;
  }
}

export const productImportService = new ProductImportService();
