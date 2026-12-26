import { compositeProductProvider } from './providers/CompositeProductProvider';
import { processPackageOcr } from './geminiOcrService';
import { smartImageStudioService } from './smartImageStudioService';
import {
  SmartProductData,
  OcrPackageResult,
  ImageStudioProcessResult,
  InboundSmartSavePayload,
} from './types';
import { db } from '../../services/database';
import { Product, ProductBatch, InboundReceipt, InventoryMovement } from '../../types';

export class SmartProductScannerService {
  /**
   * Barcode lookup across Local DB, Curated Catalog, and OpenFoodFacts
   */
  public async lookupBarcode(
    barcode: string,
    adminUser?: { id?: string; name?: string }
  ): Promise<SmartProductData> {
    const adminId = adminUser?.id || 'admin';
    const adminName = adminUser?.name || 'Super Admin';
    const cleanBarcode = barcode.trim().replace(/\D/g, '');

    db.recordAuditLog({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      admin_id: adminId,
      admin_name: adminName,
      action: 'BARCODE_SCANNED',
      target_entity: 'product',
      details: `Shtrix-kod skaner qilindi: ${cleanBarcode}`,
      timestamp: new Date().toISOString(),
    });

    const result = await compositeProductProvider.lookupBarcode(barcode);

    if (result && !result.isExistingInDb && result.name?.value) {
      db.recordAuditLog({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        admin_id: adminId,
        admin_name: adminName,
        action: 'PRODUCT_FOUND_EXTERNAL',
        target_entity: 'product',
        details: `Tashqi manbalardan mahsulot topildi: "${result.name.value}" (Manba: ${result.name.source})`,
        timestamp: new Date().toISOString(),
      });
    }

    return result;
  }

  /**
   * Multimodal AI OCR on packaging photo using Gemini 3.8 Flash
   */
  public async processOcrPackage(
    imageBuffer: Buffer,
    mimeType: string = 'image/jpeg',
    adminUser?: { id?: string; name?: string }
  ): Promise<OcrPackageResult> {
    const ocrResult = await processPackageOcr(imageBuffer, mimeType);

    if (ocrResult.success) {
      const adminId = adminUser?.id || 'admin';
      const adminName = adminUser?.name || 'Super Admin';
      db.recordAuditLog({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        admin_id: adminId,
        admin_name: adminName,
        action: 'OCR_COMPLETED',
        target_entity: 'package_ocr',
        details: `Qadoq AI/OCR tahlili yakunlandi: ${ocrResult.productName || 'Nomaʼlum'}, Ishlab chiqarilgan: ${ocrResult.productionDate || '—'}, Yaroqlilik: ${ocrResult.expirationDate || '—'}, LOT: ${ocrResult.lotNumber || '—'}`,
        timestamp: new Date().toISOString(),
      });
    }

    return ocrResult;
  }

  /**
   * Smart Photo Studio: converts raw camera photo into 4K white studio product image
   */
  public async processProductPhoto(
    imageBuffer: Buffer,
    productId?: string,
    adminUser?: { id?: string; name?: string }
  ): Promise<ImageStudioProcessResult> {
    const studioResult = await smartImageStudioService.processProductPhoto(imageBuffer, productId);

    if (studioResult.success) {
      const adminId = adminUser?.id || 'admin';
      const adminName = adminUser?.name || 'Super Admin';
      db.recordAuditLog({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        admin_id: adminId,
        admin_name: adminName,
        action: 'IMAGE_UPLOADED',
        target_entity: 'product_image',
        details: `Smart Photo Studio orqali oq fonli rasm tayyorlandi va saqlandi (${studioResult.webUrl})`,
        timestamp: new Date().toISOString(),
      });
    }

    return studioResult;
  }

  /**
   * Atomic Save & Inbound for both existing and new products
   */
  public async saveInboundSmart(payload: InboundSmartSavePayload): Promise<{
    success: boolean;
    product: Product;
    batch?: ProductBatch;
    inboundReceipt?: InboundReceipt;
    message: string;
  }> {
    const cleanBarcode = payload.barcode.trim().replace(/\D/g, '');
    const cleanName = payload.name.trim();

    const adminId = payload.adminId || 'admin';
    const adminName = payload.adminName || 'Super Admin';
    const quantity = Math.max(1, Number(payload.quantity) || 1);
    const costPrice = Math.max(0, Number(payload.costPrice) || 0);
    const salePrice = Math.max(0, Number(payload.salePrice) || 0);

    const nowIso = new Date().toISOString();
    const batchNumber = payload.lotNumber?.trim() || `LOT-${Date.now().toString(36).toUpperCase()}`;

    let targetProduct: Product | undefined;

    // 1. Check existing product by ID or Barcode
    if (payload.existingProductId) {
      targetProduct = db.getProductById(payload.existingProductId);
    }

    if (!targetProduct && cleanBarcode) {
      const match = db.findProductAndVariantByBarcode(cleanBarcode);
      targetProduct = match?.product;
      if (!targetProduct) {
        targetProduct = db.getProducts().find(
          (p) => (p.barcode && p.barcode.trim() === cleanBarcode) || (p.sku && p.sku.trim() === cleanBarcode)
        );
      }
    }

    // A. EXISTING PRODUCT INVENTORY INCREMENT
    if (targetProduct) {
      const oldStock = targetProduct.stock_quantity ?? (targetProduct as any).stockQuantity ?? 0;
      const newStock = oldStock + quantity;

      // Update product stock and optionally selling price & image
      const updates: Partial<Product> = {
        stock_quantity: newStock,
        stockQuantity: newStock,
        updated_at: nowIso,
      };

      if (salePrice > 0) {
        updates.price = salePrice;
      }
      if (costPrice > 0) {
        updates.cost_price = costPrice;
        updates.costPrice = costPrice;
      }

      // Requirement 5: Packaging image reuse.
      // If product already has an established image, do NOT overwrite it unless admin explicitly requested packaging redesign update.
      const hasEstablishedImage = Boolean(targetProduct.image && !targetProduct.image.includes('unsplash.com'));
      if (payload.primaryImageUrl && (!hasEstablishedImage || payload.updatePackagingDesign)) {
        updates.image = payload.primaryImageUrl;
        (updates as any).image_master_url = payload.masterImageUrl || payload.primaryImageUrl;
        (updates as any).image_thumbnail_url = payload.thumbImageUrl || payload.primaryImageUrl;

        if (payload.updatePackagingDesign) {
          db.recordAuditLog({
            id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            admin_id: adminId,
            admin_name: adminName,
            action: 'PRODUCT_IMAGE_UPDATED' as any,
            target_entity: 'product',
            details: `"${cleanName}" mahsulotining yangi qadoq dizayni tasdiqlandi va kartasi yangilandi.`,
            timestamp: nowIso,
          });
        }
      }

      db.updateProduct(targetProduct.id, updates);
      targetProduct = db.getProductById(targetProduct.id)!;

      // Create new Batch for this specific arrival
      const newBatch = {
        id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
        arrivalDate: nowIso.slice(0, 10),
        purchase_price: costPrice,
        purchasePrice: costPrice,
        costPrice: costPrice,
        selling_price: salePrice,
        sellingPrice: salePrice,
        salePrice: salePrice,
        manufacturing_date: payload.manufacturingDate || undefined,
        manufactureDate: payload.manufacturingDate || undefined,
        manufacturingDate: payload.manufacturingDate || undefined,
        expiration_date: payload.expirationDate || undefined,
        expiryDate: payload.expirationDate || new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
        expirationDate: payload.expirationDate || undefined,
        supplier_name: payload.supplierName || 'Asosiy ta’minotchi',
        supplier: payload.supplierName || 'Asosiy ta’minotchi',
        supplierName: payload.supplierName || 'Asosiy ta’minotchi',
        branch: 'Bosh do‘kon',
        sourceType: 'barcode' as const,
        status: 'ACTIVE' as const,
        received_date: nowIso,
        receivedDate: nowIso,
        created_at: nowIso,
        createdAt: nowIso,
      } as unknown as ProductBatch;

      db.insertProductBatch(newBatch);

      // Record Inventory Movement
      db.insertInventoryMovement({
        id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        product_id: targetProduct.id,
        product_name: cleanName,
        type: 'PURCHASE',
        quantity,
        before_quantity: oldStock,
        after_quantity: newStock,
        reason: `Smart Skaner orqali kirim: +${quantity} ${payload.unit || 'dona'} (LOT: ${batchNumber})`,
        reference_type: 'import',
        reference_id: newBatch.id,
        created_by: adminName,
        created_at: nowIso,
      });

      // Record Audit Logs
      db.recordAuditLog({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        admin_id: adminId,
        admin_name: adminName,
        action: 'BATCH_CREATED',
        target_entity: 'product_batch',
        details: `Partiya yaratildi: #${batchNumber} ("${cleanName}", Miqdor: ${quantity})`,
        timestamp: nowIso,
      });

      if (salePrice > 0 && salePrice !== targetProduct.price) {
        db.recordAuditLog({
          id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          admin_id: adminId,
          admin_name: adminName,
          action: 'PRICE_UPDATED',
          target_entity: 'product',
          details: `"${cleanName}" sotish narxi o‘zgartirildi: ${targetProduct.price} -> ${salePrice} so‘m`,
          timestamp: nowIso,
        });
      }

      db.recordAuditLog({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        admin_id: adminId,
        admin_name: adminName,
        action: 'PRODUCT_CONFIRMED',
        target_entity: 'product',
        details: `Admin tomonidan tovar kirimi tasdiqlandi: "${cleanName}" (+${quantity} ${payload.unit || 'dona'})`,
        timestamp: nowIso,
      });

      db.recordAuditLog({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        admin_id: adminId,
        admin_name: adminName,
        action: 'PRODUCT_UPDATED',
        target_entity: 'product',
        details: `"${cleanName}" maʼlumotlari va qoldig‘i yangilandi`,
        timestamp: nowIso,
      });

      db.recordAuditLog({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        admin_id: adminId,
        admin_name: adminName,
        action: 'INVENTORY_ADDED',
        target_entity: 'product',
        details: `"${cleanName}" qoldig‘i oshirildi: ${oldStock} -> ${newStock} (+${quantity})`,
        timestamp: nowIso,
      });

      return {
        success: true,
        product: targetProduct,
        batch: newBatch,
        message: `✅ "${cleanName}" qoldig‘i ${oldStock} dan ${newStock} ga oshirildi (+${quantity})`,
      };
    }

    // B. NEW PRODUCT CREATION
    const newProductId = `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const categoryName = payload.category?.trim() || 'Oziq-ovqat';
    let categorySlug = payload.categorySlug || 'cat-kundalik';

    // Check if category exists or match by name
    const existingCat = db.getCategories().find(
      (c) => (c.name_uz && c.name_uz.toLowerCase() === categoryName.toLowerCase()) ||
             (c.nameUz && c.nameUz.toLowerCase() === categoryName.toLowerCase()) ||
             (c.slug && c.slug === categorySlug)
    );

    if (existingCat) {
      categorySlug = existingCat.slug || existingCat.id;
    }

    const newProduct: Product = {
      id: newProductId,
      name_uz: cleanName,
      nameUz: cleanName,
      name_ru: payload.nameRu || cleanName,
      nameRu: payload.nameRu || cleanName,
      price: salePrice > 0 ? salePrice : 10000,
      cost_price: costPrice,
      costPrice: costPrice,
      category_id: existingCat ? existingCat.id : 'cat-kundalik',
      categorySlug: categorySlug,
      stock_quantity: quantity,
      stockQuantity: quantity,
      min_stock: payload.minStock || 5,
      unit: (payload.unit as any) || 'dona',
      barcode: cleanBarcode,
      sku: `SKU-${cleanBarcode.slice(-6) || Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      brand: payload.brand || 'Boshqa',
      weight_volume: payload.weight || '',
      description_uz: payload.description || `${cleanName} — sifatli va hamyonbop mahsulot.`,
      descriptionUz: payload.description || `${cleanName} — sifatli va hamyonbop mahsulot.`,
      manufacturer: payload.manufacturer || '',
      is_active: true,
      is_available: true,
      image: payload.primaryImageUrl || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=1200&auto=format&fit=crop&q=90',
      created_at: nowIso,
      updated_at: nowIso,
    };

    (newProduct as any).ingredients = payload.ingredients || '';
    (newProduct as any).ingredients_uz = payload.ingredients || '';
    (newProduct as any).ingredientsUz = payload.ingredients || '';
    (newProduct as any).allergens = payload.allergens || '';
    (newProduct as any).allergens_uz = payload.allergens || '';
    (newProduct as any).allergensUz = payload.allergens || '';
    (newProduct as any).country_of_origin = payload.country || '';
    (newProduct as any).countryOfOrigin = payload.country || '';
    (newProduct as any).category_name = categoryName;
    (newProduct as any).image_master_url = payload.masterImageUrl || newProduct.image;
    (newProduct as any).image_thumbnail_url = payload.thumbImageUrl || newProduct.image;
    (newProduct as any).original_image_url = payload.originalImageUrl;
    (newProduct as any).verified_image_url = payload.verifiedImageUrl || payload.primaryImageUrl;
    (newProduct as any).is_master_product = true;
    (newProduct as any).master_created_at = nowIso;
    (newProduct as any).data_source = payload.dataSource || 'LOCAL_DATABASE';
    (newProduct as any).data_source_name = payload.dataSourceName || 'SAHAR Product Master';
    (newProduct as any).data_verified = Boolean(payload.dataVerified);

    db.insertProduct(newProduct);

    // Create Initial Batch
    const initialBatch = {
      id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product_id: newProductId,
      productId: newProductId,
      product_name: cleanName,
      productName: cleanName,
      batch_number: batchNumber,
      batchNumber: batchNumber,
      quantity,
      remaining_quantity: quantity,
      remainingQuantity: quantity,
      arrival_date: nowIso.slice(0, 10),
      arrivalDate: nowIso.slice(0, 10),
      purchase_price: costPrice,
      purchasePrice: costPrice,
      costPrice: costPrice,
      selling_price: salePrice,
      sellingPrice: salePrice,
      salePrice: salePrice,
      manufacturing_date: payload.manufacturingDate || undefined,
      manufactureDate: payload.manufacturingDate || undefined,
      manufacturingDate: payload.manufacturingDate || undefined,
      expiration_date: payload.expirationDate || undefined,
      expiryDate: payload.expirationDate || new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
      expirationDate: payload.expirationDate || undefined,
      supplier_name: payload.supplierName || 'Smart Skaner',
      supplier: payload.supplierName || 'Smart Skaner',
      supplierName: payload.supplierName || 'Smart Skaner',
      branch: 'Bosh do‘kon',
      sourceType: 'barcode' as const,
      status: 'ACTIVE' as const,
      received_date: nowIso,
      receivedDate: nowIso,
      created_at: nowIso,
      createdAt: nowIso,
    } as unknown as ProductBatch;

    db.insertProductBatch(initialBatch);

    // Record Inventory Movement
    db.insertInventoryMovement({
      id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product_id: newProductId,
      product_name: cleanName,
      type: 'PURCHASE',
      quantity,
      before_quantity: 0,
      after_quantity: quantity,
      reason: `Smart Skaner orqali yangi tovar yaratildi: ${quantity} ${payload.unit || 'dona'}`,
      reference_type: 'manual',
      reference_id: initialBatch.id,
      created_by: adminName,
      created_at: nowIso,
    });

    // Record Audit Logs
    db.recordAuditLog({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      admin_id: adminId,
      admin_name: adminName,
      action: 'PRODUCT_CREATED',
      target_entity: 'product',
      details: `Yangi tovar yaratildi: "${cleanName}" (Barcode: ${cleanBarcode}, Qoldiq: ${quantity})`,
      timestamp: nowIso,
    });

    db.recordAuditLog({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      admin_id: adminId,
      admin_name: adminName,
      action: 'BATCH_CREATED',
      target_entity: 'product_batch',
      details: `Yangi tovar uchun boshlang‘ich partiya yaratildi: #${batchNumber} (${quantity} dona)`,
      timestamp: nowIso,
    });

    db.recordAuditLog({
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      admin_id: adminId,
      admin_name: adminName,
      action: 'PRODUCT_CONFIRMED',
      target_entity: 'product',
      details: `Admin tomonidan yangi tovar maʼlumotlari tasdiqlandi va kirim qilindi: "${cleanName}"`,
      timestamp: nowIso,
    });

    return {
      success: true,
      product: newProduct,
      batch: initialBatch,
      message: `✅ Yangi mahsulot "${cleanName}" yaratildi va ${quantity} dona qoldiq bilan saqlandi!`,
    };
  }
}

export const smartProductScannerService = new SmartProductScannerService();
