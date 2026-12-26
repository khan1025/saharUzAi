import { authService } from './authService';
import { db } from './database';
import {
  SmartProductData,
  OcrPackageResult,
  ImageStudioProcessResult,
  InboundSmartSavePayload,
} from '../server/product-scanner/types';
import { Product, ProductBatch } from '../types';

export interface SmartScannerSaveResult {
  success: boolean;
  product: Product;
  batch?: ProductBatch;
  message: string;
  isOfflineQueued?: boolean;
}

class SmartScannerClientService {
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
   * Barcode Lookup across Local DB first, then server-side providers
   */
  public async lookupBarcode(barcode: string): Promise<SmartProductData> {
    const cleanBarcode = barcode.trim().replace(/\D/g, '');

    // Check online status
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      // Offline mode: perform 100% local lookup
      const localMatch = db.findProductAndVariantByBarcode(cleanBarcode);
      const localProduct = localMatch?.product || db.getProducts().find(
        (p) => (p.barcode && p.barcode.trim() === cleanBarcode) || (p.sku && p.sku.trim() === cleanBarcode)
      );

      const isExistingInDb = Boolean(localProduct);
      return {
        barcode: cleanBarcode,
        isExistingInDb,
        existingProductId: localProduct?.id,
        currentStock: localProduct ? (localProduct.stock_quantity ?? (localProduct as any).stockQuantity ?? 0) : 0,
        existingPrice: localProduct?.price,
        existingCostPrice: localProduct?.cost_price || localProduct?.costPrice,
        name: {
          value: localProduct ? (localProduct.name_uz || localProduct.nameUz) : `Mahsulot (${cleanBarcode})`,
          source: 'LOCAL_DATABASE',
          confidence: localProduct ? 'HIGH' : 'UNKNOWN',
        },
        brand: {
          value: localProduct?.brand || '',
          source: 'LOCAL_DATABASE',
          confidence: localProduct?.brand ? 'HIGH' : 'UNKNOWN',
        },
        category: {
          value: (localProduct as any)?.category_name || (localProduct as any)?.categoryName || 'Boshqa',
          source: 'LOCAL_DATABASE',
          confidence: 'MEDIUM',
        },
        weight: {
          value: (localProduct as any)?.weight_volume || '',
          source: 'LOCAL_DATABASE',
          confidence: 'MEDIUM',
        },
        unit: {
          value: (localProduct as any)?.unit || 'dona',
          source: 'LOCAL_DATABASE',
          confidence: 'HIGH',
        },
        description: {
          value: localProduct?.description_uz || '',
          source: 'LOCAL_DATABASE',
          confidence: 'MEDIUM',
        },
        ingredients: {
          value: (localProduct as any)?.ingredients_uz || '',
          source: 'LOCAL_DATABASE',
          confidence: 'LOW',
        },
        allergens: {
          value: (localProduct as any)?.allergens_uz || '',
          source: 'LOCAL_DATABASE',
          confidence: 'LOW',
        },
        manufacturer: {
          value: (localProduct as any)?.manufacturer || '',
          source: 'LOCAL_DATABASE',
          confidence: 'MEDIUM',
        },
        country: {
          value: (localProduct as any)?.country_of_origin || '',
          source: 'LOCAL_DATABASE',
          confidence: 'MEDIUM',
        },
        manufacturingDate: { value: null, source: 'MANUAL', confidence: 'UNKNOWN' },
        expirationDate: { value: null, source: 'MANUAL', confidence: 'UNKNOWN' },
        lotNumber: { value: null, source: 'MANUAL', confidence: 'UNKNOWN' },
        storageConditions: { value: 'Quruq joyda saqlang', source: 'MANUAL', confidence: 'LOW' },
        nutrition: { value: {}, source: 'MANUAL', confidence: 'UNKNOWN' },
        images: localProduct?.image
          ? [
              {
                url: localProduct.image,
                thumbUrl: (localProduct as any).image_thumbnail_url || localProduct.image,
                masterUrl: (localProduct as any).image_master_url || localProduct.image,
                source: 'LOCAL_DATABASE',
                isPrimary: true,
              },
            ]
          : [],
        conflicts: [],
        rawSourcesUsed: ['LOCAL_DATABASE'],
        lookupDurationMs: 5,
      };
    }

    const res = await fetch(`/api/admin/scanner/lookup/${encodeURIComponent(cleanBarcode)}`, {
      headers: this.getAuthHeaders(),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Shtrix-kodni qidirishda xatolik yuz berdi');
    }

    const json = await res.json();
    return json.data;
  }

  /**
   * Package Multimodal AI OCR via backend Gemini 3.8 Flash
   */
  public async processOcrPackage(
    imageBase64: string,
    mimeType: string = 'image/jpeg'
  ): Promise<OcrPackageResult> {
    const res = await fetch('/api/admin/scanner/ocr-package', {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ imageBase64, mimeType }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Qadoqni AI tahlil qilishda server xatoligi');
    }

    const json = await res.json();
    return json.ocr;
  }

  /**
   * Process photo into 4K white studio background with WebP optimization
   */
  public async processProductPhoto(
    imageBase64: string,
    productId?: string
  ): Promise<ImageStudioProcessResult> {
    const res = await fetch('/api/admin/scanner/process-photo', {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ imageBase64, productId }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Rasmni qayta ishlashda xatolik yuz berdi');
    }

    const json = await res.json();
    return json.studio;
  }

  /**
   * Atomic Smart Inbound Save (existing stock increment or new product creation)
   */
  public async saveInboundSmart(payload: InboundSmartSavePayload): Promise<SmartScannerSaveResult> {
    // Check if offline
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      // Store in local DB directly so staff can continue working
      const cleanBarcode = payload.barcode.trim().replace(/\D/g, '');
      const cleanName = payload.name.trim();
      const quantity = Math.max(1, Number(payload.quantity) || 1);
      const costPrice = Math.max(0, Number(payload.costPrice) || 0);
      const salePrice = Math.max(0, Number(payload.salePrice) || 0);
      const nowIso = new Date().toISOString();
      const batchNumber = payload.lotNumber?.trim() || `LOT-OFF-${Date.now().toString(36).toUpperCase()}`;

      let targetProduct: Product | undefined;
      if (payload.existingProductId) {
        targetProduct = db.getProductById(payload.existingProductId);
      }
      if (!targetProduct && cleanBarcode) {
        const match = db.findProductAndVariantByBarcode(cleanBarcode);
        targetProduct = match?.product;
      }

      if (targetProduct) {
        const oldStock = targetProduct.stock_quantity ?? (targetProduct as any).stockQuantity ?? 0;
        const newStock = oldStock + quantity;
        db.updateProduct(targetProduct.id, {
          stock_quantity: newStock,
          stockQuantity: newStock,
          price: salePrice > 0 ? salePrice : targetProduct.price,
        });

        const newBatch: any = {
          id: `batch-${Date.now()}`,
          product_id: targetProduct.id,
          productId: targetProduct.id,
          product_name: cleanName,
          productName: cleanName,
          batch_number: batchNumber,
          batchNumber: batchNumber,
          quantity,
          remaining_quantity: quantity,
          remainingQuantity: quantity,
          arrival_date: nowIso.slice(0, 10),
          purchase_price: costPrice,
          selling_price: salePrice,
          expiration_date: payload.expirationDate,
          supplier_name: payload.supplierName || 'Oflayn kirim',
          status: 'ACTIVE',
        };
        db.insertProductBatch(newBatch);

        return {
          success: true,
          product: db.getProductById(targetProduct.id)!,
          batch: newBatch,
          message: `[Oflayn rejim] "${cleanName}" qoldig‘i oshirildi (+${quantity})`,
          isOfflineQueued: true,
        };
      }
    }

    const res = await fetch('/api/admin/scanner/inbound-smart', {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Kirimni saqlashda xatolik yuz berdi');
    }

    return await res.json();
  }
}

export const smartScannerClientService = new SmartScannerClientService();
