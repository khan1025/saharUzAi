import crypto from 'crypto';
import { db } from '../services/database';
import { getTashkentDateString, getTashkentTimeString } from '../utils/tashkentDate';
import { hasAiPermission, sanitizeAuditMetadata } from './saharAiPermissions';
import { findMatchingProductsNormalized } from './saharAiRagEngine';
import { saharAiLearningEngine } from './saharAiLearningEngine';
import {
  AiActionApprovalRecord,
  AiActionExecutionRecord,
  AiActionRequest,
  AiActionType,
  AiPermission,
  UserAuthContext,
} from './saharAiTypes';

export const ACTION_PERMISSION_MAP: Record<AiActionType, AiPermission> = {
  CREATE_PRODUCT: 'ai.products.create',
  UPDATE_PRODUCT: 'ai.products.update',
  CHANGE_PRICE: 'ai.products.update',
  INVENTORY_INBOUND: 'ai.inventory.adjust',
  INVENTORY_WRITEOFF: 'ai.inventory.adjust',
  CHANGE_ORDER_STATUS: 'ai.orders.update',
  CREATE_PROMO_CODE: 'ai.marketing.use',
  ADJUST_CASHBACK: 'ai.cashback.manage',
  PREPARE_SUPPLIER_PO: 'ai.suppliers.read',
  PREPARE_MARKETING_CAMPAIGN: 'ai.marketing.use',
  BULK_PRICE_UPDATE: 'ai.products.update',
  RESTORE_PRICES: 'ai.products.update',
  RECONCILIATION_CORRECTION: 'ai.system.audit',
  CLOSE_POS_SHIFT: 'ai.system.audit',
  CONFIRM_SHIFT_HANDOVER: 'ai.system.audit',
  CREATE_EXPENSE_FROM_DOC: 'ai.finance.read',
  RECORD_RETURN_DOC: 'ai.orders.update',
};

function stableStringify(obj: any): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return `[${obj.map(stableStringify).join(',')}]`;
  }
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

export function computePayloadHash(actionType: AiActionType, payload: Record<string, any>): string {
  return crypto.createHash('sha256').update(`${actionType}:${stableStringify(payload)}`).digest('hex');
}

function validateAndNormalizePayload(
  actionType: AiActionType,
  rawPayload: Record<string, any>
): { valid: boolean; normalized?: Record<string, any>; title?: string; summary?: string; impactPreview?: string[]; error?: string } {
  const p = rawPayload || {};

  switch (actionType) {
    case 'CREATE_PRODUCT': {
      const nameUz = String(p.name_uz || p.name || '').trim();
      const price = Number(p.price);
      const costPrice = Number(p.cost_price ?? 0);
      const stockQty = Number(p.stock_quantity ?? 0);
      if (!nameUz) return { valid: false, error: 'Mahsulot nomi (name_uz) kiritilishi shart' };
      if (!isFinite(price) || price <= 0) return { valid: false, error: 'Sotuv narxi 0 dan katta bo‘lishi shart' };
      if (!isFinite(costPrice) || costPrice < 0) return { valid: false, error: 'Tannarx manfiy bo‘lishi mumkin emas' };
      if (!isFinite(stockQty) || stockQty < 0) return { valid: false, error: 'Qoldiq manfiy bo‘lishi mumkin emas' };

      const normalized = {
        name_uz: nameUz,
        name_ru: String(p.name_ru || nameUz).trim(),
        category_id: String(p.category_id || '').trim() || undefined,
        price: Math.round(price),
        cost_price: Math.round(costPrice),
        stock_quantity: stockQty,
        unit: String(p.unit || 'dona').trim(),
        barcode: p.barcode ? String(p.barcode).trim() : undefined,
      };
      return {
        valid: true,
        normalized,
        title: `Yangi mahsulot qo‘shish: ${nameUz}`,
        summary: `Katalogga "${nameUz}" (${normalized.price.toLocaleString()} so‘m / ${normalized.unit}) mahsulotini yaratish`,
        impactPreview: [
          `Nomi: ${normalized.name_uz}`,
          `Narx: ${normalized.price.toLocaleString()} so‘m | Tannarx: ${normalized.cost_price.toLocaleString()} so‘m`,
          `Boshlang‘ich qoldiq: ${normalized.stock_quantity} ${normalized.unit}`,
        ],
      };
    }

    case 'UPDATE_PRODUCT': {
      const productIdOrQuery = String(p.productId || p.query || '').trim();
      if (!productIdOrQuery) return { valid: false, error: 'Mahsulot ID yoki nomi kiritilishi shart' };
      const prod =
        db.getProductById(productIdOrQuery) ||
        db.getProducts().find(
          (it) =>
            (it.name_uz || '').toLowerCase().includes(productIdOrQuery.toLowerCase()) ||
            (it.barcode || '').trim() === productIdOrQuery
        );
      if (!prod) return { valid: false, error: `"${productIdOrQuery}" bo‘yicha mahsulot topilmadi` };

      const updates: Record<string, any> = {};
      if (p.name_uz) updates.name_uz = String(p.name_uz).trim();
      if (p.price !== undefined) {
        const pr = Number(p.price);
        if (!isFinite(pr) || pr <= 0) return { valid: false, error: 'Narx 0 dan katta bo‘lishi kerak' };
        updates.price = Math.round(pr);
      }
      if (p.cost_price !== undefined) {
        const cp = Number(p.cost_price);
        if (!isFinite(cp) || cp < 0) return { valid: false, error: 'Tannarx manfiy bo‘lishi mumkin emas' };
        updates.cost_price = Math.round(cp);
      }
      if (p.stock_quantity !== undefined) {
        const sq = Number(p.stock_quantity);
        if (!isFinite(sq) || sq < 0) return { valid: false, error: 'Qoldiq manfiy bo‘lishi mumkin emas' };
        updates.stock_quantity = sq;
      }
      if (p.is_available !== undefined) updates.is_available = Boolean(p.is_available);
      if (Object.keys(updates).length === 0) {
        return { valid: false, error: 'Kamida bitta yangilanadigan maydon kiritilishi kerak' };
      }

      const normalized = { productId: prod.id, productName: prod.name_uz, updates };
      return {
        valid: true,
        normalized,
        title: `Mahsulotni tahrirlash: ${prod.name_uz}`,
        summary: `"${prod.name_uz}" mahsulot ma’lumotlarini yangilash`,
        impactPreview: Object.entries(updates).map(([k, v]) => `${k}: ${String(v)}`),
      };
    }

    case 'CHANGE_PRICE': {
      const target = String(p.productId || p.query || '').trim();
      const priceType: 'SELLING' | 'COST' =
        String(p.priceType || '').toUpperCase() === 'COST' || p.newCostPrice !== undefined ? 'COST' : 'SELLING';
      if (!target) return { valid: false, error: 'Mahsulot ID yoki nomi kiritilishi shart' };

      const prod =
        db.getProductById(target) ||
        db.getProducts().find(
          (it) =>
            (it.name_uz || '').toLowerCase().includes(target.toLowerCase()) ||
            (it.barcode || '').trim() === target
        ) ||
        findMatchingProductsNormalized(target)[0];
      if (!prod) return { valid: false, error: `"${target}" mahsuloti topilmadi` };

      if (priceType === 'COST') {
        const newCostPrice = Number(p.newCostPrice ?? p.cost_price ?? p.newPrice ?? p.price);
        if (!isFinite(newCostPrice) || newCostPrice <= 0) {
          return { valid: false, error: 'Yangi sotib olish narxi (tannarx) 0 dan katta bo‘lishi shart' };
        }
        const oldCostPrice = Number(prod.cost_price ?? prod.costPrice ?? 0);
        const roundedCost = Math.round(newCostPrice);
        const warnings: string[] = [];
        if (prod.price > 0 && roundedCost > prod.price) {
          warnings.push(
            `DIQQAT: Yangi tannarx (${roundedCost.toLocaleString()}) joriy sotuv narxidan (${prod.price.toLocaleString()}) yuqori!`
          );
        }
        const normalized = {
          productId: prod.id,
          productName: prod.name_uz,
          priceType: 'COST' as const,
          oldCostPrice,
          newCostPrice: roundedCost,
          sellingPrice: prod.price,
          reason: String(p.reason || 'SAHAR AI orqali sotib olish narxi yangilash').trim(),
        };
        return {
          valid: true,
          normalized,
          title: `Sotib olish narxi (Tannarx) o‘zgartirish: ${prod.name_uz}`,
          summary: `${prod.name_uz} tannarxi: ${oldCostPrice.toLocaleString()} so‘m -> ${roundedCost.toLocaleString()} so‘m`,
          impactPreview: [
            `Mahsulot: ${prod.name_uz}`,
            `Eski tannarx: ${oldCostPrice.toLocaleString()} so‘m -> Yangi tannarx: ${roundedCost.toLocaleString()} so‘m`,
            `Joriy sotuv narxi: ${prod.price.toLocaleString()} so‘m`,
            `Sabab: ${normalized.reason}`,
            ...warnings,
          ],
        };
      }

      const newPrice = Number(p.newPrice ?? p.price);
      if (!isFinite(newPrice) || newPrice <= 0) return { valid: false, error: 'Yangi narx 0 dan katta bo‘lishi shart' };

      const cost = prod.cost_price || 0;
      const warnings: string[] = [];
      if (cost > 0 && newPrice < cost) {
        warnings.push(`DIQQAT: Yangi narx (${newPrice.toLocaleString()}) tannarxdan (${cost.toLocaleString()}) past!`);
      }

      const normalized = {
        productId: prod.id,
        productName: prod.name_uz,
        priceType: 'SELLING' as const,
        oldPrice: prod.price,
        newPrice: Math.round(newPrice),
        reason: String(p.reason || 'SAHAR AI orqali narx yangilash').trim(),
      };
      return {
        valid: true,
        normalized,
        title: `Narx o‘zgartirish: ${prod.name_uz}`,
        summary: `${prod.name_uz}: ${prod.price.toLocaleString()} so‘m -> ${normalized.newPrice.toLocaleString()} so‘m`,
        impactPreview: [
          `Mahsulot: ${prod.name_uz}`,
          `Eski narx: ${prod.price.toLocaleString()} so‘m -> Yangi narx: ${normalized.newPrice.toLocaleString()} so‘m`,
          `Sabab: ${normalized.reason}`,
          ...warnings,
        ],
      };
    }

    case 'INVENTORY_INBOUND': {
      const target = String(p.productId || p.productName || p.query || '').trim();
      const qty = Number(p.quantity);
      const costPrice = Number(p.costPrice ?? 0);
      if (!target) return { valid: false, error: 'Mahsulot ko‘rsatilishi shart' };
      if (!isFinite(qty) || qty <= 0) return { valid: false, error: 'Kirim miqdori 0 dan katta bo‘lishi shart' };
      if (!isFinite(costPrice) || costPrice < 0) return { valid: false, error: 'Kelish narxi manfiy bo‘lishi mumkin emas' };

      const prod =
        db.getProductById(target) ||
        db.getProducts().find(
          (it) =>
            (it.name_uz || '').toLowerCase().includes(target.toLowerCase()) ||
            (it.barcode || '').trim() === target
        );
      if (!prod) return { valid: false, error: `Kirim uchun "${target}" mahsuloti topilmadi` };

      const normalized = {
        productId: prod.id,
        productName: prod.name_uz,
        barcode: prod.barcode,
        quantity: qty,
        unit: prod.unit || 'dona',
        costPrice: Math.round(costPrice || prod.cost_price || 0),
        salePrice: Number(p.salePrice || prod.price),
        supplier: String(p.supplier || 'Asosiy yetkazib beruvchi').trim(),
        branch: String(p.branch || 'Bosh do‘kon (Chirchiq)').trim(),
        notes: String(p.notes || 'SAHAR AI kirim nakladnoyi').trim(),
      };
      const curStock = prod.stock_quantity ?? prod.stockQuantity ?? 0;
      return {
        valid: true,
        normalized,
        title: `Ombor kirimi: ${prod.name_uz} (+${qty} ${normalized.unit})`,
        summary: `"${prod.name_uz}" qoldig‘iga +${qty} ${normalized.unit} qo‘shish (${normalized.supplier})`,
        impactPreview: [
          `Hozirgi qoldiq: ${curStock} -> Kirimdan so‘ng: ${curStock + qty} ${normalized.unit}`,
          `Kelish narxi: ${normalized.costPrice.toLocaleString()} so‘m | Jami: ${(normalized.costPrice * qty).toLocaleString()} so‘m`,
          `Ta’minotchi: ${normalized.supplier}`,
        ],
      };
    }

    case 'INVENTORY_WRITEOFF': {
      const target = String(p.productId || p.query || '').trim();
      const qty = Number(p.quantity);
      const reason = String(p.reason || 'EXPIRED').trim().toUpperCase();
      if (!target) return { valid: false, error: 'Mahsulot ID yoki nomi kiritilishi shart' };
      if (!isFinite(qty) || qty <= 0) return { valid: false, error: 'Hisobdan chiqarish miqdori 0 dan katta bo‘lishi kerak' };

      const prod =
        db.getProductById(target) ||
        db.getProducts().find(
          (it) =>
            (it.name_uz || '').toLowerCase().includes(target.toLowerCase()) ||
            (it.barcode || '').trim() === target
        );
      if (!prod) return { valid: false, error: `"${target}" mahsuloti topilmadi` };

      const curStock = prod.stock_quantity ?? prod.stockQuantity ?? 0;
      if (qty > curStock) {
        return { valid: false, error: `Omborda faqat ${curStock} ${prod.unit || 'dona'} mavjud` };
      }

      const normalized = {
        productId: prod.id,
        productName: prod.name_uz,
        quantity: qty,
        unit: prod.unit || 'dona',
        reason,
        notes: String(p.notes || 'SAHAR AI orqali hisobdan chiqarish').trim(),
      };
      return {
        valid: true,
        normalized,
        title: `Hisobdan chiqarish (Write-off): ${prod.name_uz}`,
        summary: `"${prod.name_uz}" dan ${qty} ${normalized.unit} hisobdan chiqarish (${reason})`,
        impactPreview: [
          `Qoldiq o‘zgarishi: ${curStock} -> ${curStock - qty} ${normalized.unit}`,
          `Sabab: ${reason}`,
          `Zarar qiymati (tannarx): ~${((prod.cost_price || prod.price || 0) * qty).toLocaleString()} so‘m`,
        ],
      };
    }

    case 'CHANGE_ORDER_STATUS': {
      const orderQuery = String(p.orderId || p.query || '').replace(/^[#№]/, '').trim();
      const targetStatus = String(p.targetStatus || p.status || '').trim();
      if (!orderQuery || !targetStatus) {
        return { valid: false, error: 'Buyurtma raqami va yangi status kiritilishi shart' };
      }
      const order = db.getOrders().find(
        (o) =>
          o.id.toLowerCase() === orderQuery.toLowerCase() ||
          String(o.orderNumber || o.order_number || '').toLowerCase() === orderQuery.toLowerCase()
      );
      if (!order) return { valid: false, error: `Buyurtma "#${orderQuery}" topilmadi` };

      const normalized = {
        orderId: order.id,
        orderNumber: order.orderNumber || order.order_number || order.id,
        currentStatus: order.status,
        targetStatus,
        comment: String(p.comment || 'SAHAR AI orqali status yangilandi').trim(),
      };
      return {
        valid: true,
        normalized,
        title: `Buyurtma #${normalized.orderNumber} statusini o‘zgartirish`,
        summary: `Buyurtma #${normalized.orderNumber}: "${order.status}" -> "${targetStatus}"`,
        impactPreview: [
          `Buyurtma: #${normalized.orderNumber} (${(order.total || 0).toLocaleString()} so‘m)`,
          `Status: ${order.status} -> ${targetStatus}`,
        ],
      };
    }

    case 'CREATE_PROMO_CODE': {
      const code = String(p.code || `SAHAR${Math.floor(10 + Math.random() * 89)}`)
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
      const discountType = p.discountType === 'PERCENTAGE' ? 'PERCENTAGE' : 'FIXED_AMOUNT';
      const discountValue = Number(p.discountValue ?? 10000);
      const minOrderAmount = Number(p.minOrderAmount ?? 50000);

      if (!code || code.length < 3) return { valid: false, error: 'Promo-kod kamida 3 belgidan iborat bo‘lishi kerak' };
      if (!isFinite(discountValue) || discountValue <= 0) return { valid: false, error: 'Chegirma qiymati 0 dan katta bo‘lishi shart' };
      if (discountType === 'PERCENTAGE' && discountValue > 50) {
        return { valid: false, error: 'Xavfsizlik chegarasi: AI orqali chegirma 50% dan oshmasligi kerak' };
      }
      if (db.getPromoCodeByCode(code)) {
        return { valid: false, error: `"${code}" promo-kodi allaqachon mavjud` };
      }

      const normalized = {
        code,
        titleUz: String(p.titleUz || `${code} maxsus aksiyasi`).trim(),
        discountType,
        discountValue: Math.round(discountValue),
        minOrderAmount: Math.max(0, Math.round(minOrderAmount)),
        usageLimit: Math.max(1, Number(p.usageLimit ?? 200)),
        daysValid: Math.max(1, Number(p.daysValid ?? 14)),
      };
      return {
        valid: true,
        normalized,
        title: `Yangi promo-kod yaratish: ${code}`,
        summary:
          discountType === 'PERCENTAGE'
            ? `${code}: ${normalized.discountValue}% chegirma (min. ${normalized.minOrderAmount.toLocaleString()} so‘m)`
            : `${code}: ${normalized.discountValue.toLocaleString()} so‘m chegirma (min. ${normalized.minOrderAmount.toLocaleString()} so‘m)`,
        impactPreview: [
          `Kod: ${code}`,
          `Chegirma: ${discountType === 'PERCENTAGE' ? `${normalized.discountValue}%` : `${normalized.discountValue.toLocaleString()} so‘m`}`,
          `Minimal xarid: ${normalized.minOrderAmount.toLocaleString()} so‘m | Limit: ${normalized.usageLimit} ta`,
        ],
      };
    }

    case 'ADJUST_CASHBACK': {
      const customerQuery = String(p.customerId || p.query || p.phone || '').trim();
      const amount = Math.round(Number(p.amount));
      const reason = String(p.reason || 'SAHAR AI keshbek bonusi').trim();
      if (!customerQuery) return { valid: false, error: 'Mijoz ID yoki telefoni kiritilishi shart' };
      if (!isFinite(amount) || amount === 0) return { valid: false, error: 'Keshbek summasi 0 bo‘lishi mumkin emas' };
      if (Math.abs(amount) > 1000000) return { valid: false, error: 'Bir martalik AI keshbek limiti 1 000 000 so‘m' };

      const cust =
        db.getCustomerById(customerQuery) ||
        db.getCustomerByPhone(customerQuery) ||
        db.getCustomers().find((c) => (c.name || '').toLowerCase().includes(customerQuery.toLowerCase()));
      if (!cust) return { valid: false, error: `"${customerQuery}" bo‘yicha mijoz topilmadi` };

      const normalized = {
        customerId: cust.id,
        customerName: cust.name,
        customerPhone: cust.phone,
        amount,
        reason,
      };
      const curBal = cust.loyaltyPoints ?? (cust as any).cashback_balance ?? 0;
      return {
        valid: true,
        normalized,
        title: `Keshbek tuzatish: ${cust.name}`,
        summary: `${cust.name} hisobiga ${amount > 0 ? '+' : ''}${amount.toLocaleString()} so‘m keshbek`,
        impactPreview: [
          `Mijoz: ${cust.name} (${cust.phone})`,
          `Joriy balans: ${curBal.toLocaleString()} so‘m -> Yangi: ${Math.max(0, curBal + amount).toLocaleString()} so‘m`,
          `Sabab: ${reason}`,
        ],
      };
    }

    case 'PREPARE_SUPPLIER_PO': {
      const supQuery = String(p.supplierId || p.supplierName || '').trim();
      const rawItems = Array.isArray(p.items) ? p.items : [];
      if (!supQuery) return { valid: false, error: 'Yetkazib beruvchi ko‘rsatilishi shart' };
      if (rawItems.length === 0) return { valid: false, error: 'Kamida 1 ta mahsulot ro‘yxati kiritilishi shart' };

      const sup =
        db.getSupplierById(supQuery) ||
        db.getSuppliers().find((s) => s.name.toLowerCase().includes(supQuery.toLowerCase()));
      if (!sup) return { valid: false, error: `Yetkazib beruvchi "${supQuery}" topilmadi` };

      const items = rawItems.map((it: any) => {
        const prod = it.productId ? db.getProductById(it.productId) : undefined;
        const qty = Math.max(1, Number(it.quantity ?? it.expectedQuantity) || 1);
        const unitCost = Math.max(0, Number(it.unitCostPrice ?? prod?.cost_price ?? 0));
        return {
          productId: prod?.id || String(it.productId || `item-${Date.now()}`),
          productName: prod?.name_uz || String(it.productName || 'Mahsulot'),
          barcode: prod?.barcode || it.barcode,
          expectedQuantity: qty,
          receivedQuantity: 0,
          unitCostPrice: unitCost,
          totalCost: Math.round(qty * unitCost),
          unit: prod?.unit || it.unit || 'dona',
        };
      });

      const totalCost = items.reduce((s, it) => s + it.totalCost, 0);
      const normalized = {
        supplierId: sup.id,
        supplierName: sup.name,
        supplierPhone: sup.phone,
        items,
        totalExpectedAmount: totalCost,
        notes: String(p.notes || 'SAHAR AI zaxira xarid buyurtmasi').trim(),
      };
      return {
        valid: true,
        normalized,
        title: `Xarid buyurtmasi (PO): ${sup.name}`,
        summary: `${sup.name} ga ${items.length} turdagi tovar uchun ${totalCost.toLocaleString()} so‘mlik buyurtma`,
        impactPreview: [
          `Hamkor: ${sup.name}`,
          `Pozitsiyalar: ${items.map((i) => `${i.productName} (${i.expectedQuantity} ${i.unit})`).join(', ')}`,
          `Kutilayotgan summa: ${totalCost.toLocaleString()} so‘m`,
        ],
      };
    }

    case 'PREPARE_MARKETING_CAMPAIGN': {
      const titleUz = String(p.titleUz || p.title || 'SAHAR.UZ Maxsus Aksiya').trim();
      const discountType = p.discountType === 'PERCENTAGE' ? 'PERCENTAGE' : 'FIXED_AMOUNT';
      const discountValue = Number(p.discountValue ?? 10);
      if (!titleUz) return { valid: false, error: 'Aksiya sarlavhasi kiritilishi shart' };
      if (!isFinite(discountValue) || discountValue <= 0) return { valid: false, error: 'Chegirma qiymati musbat bo‘lishi kerak' };
      if (discountType === 'PERCENTAGE' && discountValue > 40) {
        return { valid: false, error: 'Xavfsizlik chegarasi: Aksiya chegirmasi 40% dan oshmasligi kerak' };
      }

      const normalized = {
        titleUz,
        descriptionUz: String(p.descriptionUz || 'SAHAR AI tomonidan tayyorlangan savdo kampaniyasi').trim(),
        discountType,
        discountValue: Math.round(discountValue),
        daysValid: Math.max(1, Number(p.daysValid ?? 7)),
      };
      return {
        valid: true,
        normalized,
        title: `Marketing kampaniyasi: ${titleUz}`,
        summary: `"${titleUz}" aksiyasini faollashtirish (-${discountValue}${discountType === 'PERCENTAGE' ? '%' : ' so‘m'})`,
        impactPreview: [
          `Sarlavha: ${titleUz}`,
          `Chegirma: ${discountValue}${discountType === 'PERCENTAGE' ? '%' : ' so‘m'}`,
          `Muddat: ${normalized.daysValid} kun`,
        ],
      };
    }

    case 'BULK_PRICE_UPDATE':
    case 'RESTORE_PRICES': {
      const rawItems = Array.isArray(p.items) ? p.items : [];
      if (rawItems.length === 0) {
        return { valid: false, error: 'Narxi yangilanadigan kamida 1 ta mahsulot kiritilishi shart' };
      }
      const allowLossOverride = Boolean(p.allowLossOverride);
      const validItems: Array<{
        productId: string;
        productName: string;
        oldSellingPrice: number;
        newSellingPrice: number;
        expectedPriceVersion: number;
        costPrice: number;
      }> = [];
      const warnings: string[] = [];

      for (const it of rawItems) {
        const prod = db.getProductById(String(it.productId || ''));
        if (!prod) {
          return { valid: false, error: `Mahsulot topilmadi: ${it.productId}` };
        }
        const newPrice = Math.round(Number(it.newSellingPrice ?? it.newPrice ?? 0));
        if (!isFinite(newPrice) || newPrice <= 0) {
          return { valid: false, error: `"${prod.name_uz}" uchun yangi narx 0 dan katta bo‘lishi shart` };
        }
        const cost = Number(prod.cost_price ?? prod.costPrice ?? 0);
        if (cost > 0 && newPrice < cost && !allowLossOverride) {
          return {
            valid: false,
            error: `"${prod.name_uz}" yangi narxi (${newPrice.toLocaleString()}) tannarxdan (${cost.toLocaleString()}) past. Tasdiqlash uchun allowLossOverride yoqing.`,
          };
        }
        if (cost > 0 && newPrice < cost) {
          warnings.push(`DIQQAT: ${prod.name_uz} tannarxdan past sotiladi!`);
        }
        const currentVersion = prod.price_version || 1;
        const expectedVersion = Number(it.expectedPriceVersion ?? it.priceVersion ?? currentVersion);
        if (expectedVersion !== currentVersion) {
          return {
            valid: false,
            error: `Narx ziddiyati (Stale Price): "${prod.name_uz}" narxi oldindan o‘zgargan (v${expectedVersion} != v${currentVersion}). Previewni yangilang.`,
          };
        }
        validItems.push({
          productId: prod.id,
          productName: prod.name_uz || prod.nameUz || prod.id,
          oldSellingPrice: prod.price,
          newSellingPrice: newPrice,
          expectedPriceVersion: currentVersion,
          costPrice: cost,
        });
      }

      const isRestore = actionType === 'RESTORE_PRICES';
      const normalized = {
        items: validItems,
        reason: String(p.reason || (isRestore ? 'SAHAR AI narxni tiklash (Rollback)' : 'SAHAR AI Smart Price Manager')).trim(),
        source: isRestore ? 'SAHAR_AI_RESTORE' : String(p.source || 'SAHAR_AI_PRICE_MANAGER'),
        allowLossOverride,
      };
      return {
        valid: true,
        normalized,
        title: isRestore
          ? `Narxlarni tiklash (${validItems.length} ta mahsulot)`
          : `Ommaviy narx yangilash (${validItems.length} ta mahsulot)`,
        summary: `${validItems.length} ta mahsulot narxini yangilash (${normalized.reason})`,
        impactPreview: [
          ...validItems.slice(0, 6).map(
            (i) => `${i.productName}: ${i.oldSellingPrice.toLocaleString()} -> ${i.newSellingPrice.toLocaleString()} so‘m`
          ),
          ...(validItems.length > 6 ? [`...va yana ${validItems.length - 6} ta mahsulot`] : []),
          ...warnings.slice(0, 3),
        ],
      };
    }

    case 'RECONCILIATION_CORRECTION': {
      const kind = String(p.correctionKind || '').trim();
      if (!['FIX_PRODUCT_STOCK', 'RECONCILE_CUSTOMER_LOYALTY', 'SYNC_PAID_ORDER_STATUS'].includes(kind)) {
        return { valid: false, error: 'Noma’lum reconciliation tuzatish turi' };
      }
      const normalized = {
        correctionKind: kind,
        productId: p.productId ? String(p.productId) : undefined,
        productName: p.productName ? String(p.productName) : undefined,
        targetStock: p.targetStock !== undefined ? Math.max(0, Number(p.targetStock) || 0) : undefined,
        customerIds: Array.isArray(p.customerIds) ? p.customerIds.map(String) : undefined,
        orderId: p.orderId ? String(p.orderId) : undefined,
        reason: String(p.reason || 'SAHAR AI Reconciliation tuzatishi').trim(),
      };
      return {
        valid: true,
        normalized,
        title: `Tekshiruv tuzatishi (${kind})`,
        summary: normalized.reason,
        impactPreview: [
          `Tuzatish turi: ${kind}`,
          normalized.productName ? `Mahsulot: ${normalized.productName} -> ${normalized.targetStock}` : '',
          normalized.orderId ? `Buyurtma: ${normalized.orderId} -> PAID` : '',
          normalized.customerIds ? `Mijozlar soni: ${normalized.customerIds.length} ta` : '',
        ].filter(Boolean),
      };
    }

    case 'CLOSE_POS_SHIFT': {
      const shiftId = String(p.shiftId || '').trim();
      const shift = shiftId
        ? db.getPosShifts().find((s) => s.id === shiftId)
        : db.getPosShifts().find((s) => s.status === 'OPEN');
      if (!shift) return { valid: false, error: 'Yopish uchun ochiq kassa smenasi topilmadi' };
      if (shift.status === 'CLOSED') return { valid: false, error: 'Ushbu smena allaqachon yopilgan' };
      const actualCash = p.actualCash !== undefined ? Math.max(0, Number(p.actualCash)) : Number(shift.expected_cash || 0);
      const diff = actualCash - Number(shift.expected_cash || 0);
      const normalized = {
        shiftId: shift.id,
        shiftNumber: shift.shift_number,
        cashierName: shift.cashier_name,
        expectedCash: Number(shift.expected_cash || 0),
        actualCash,
        discrepancyReason: String(p.discrepancyReason || '').trim(),
        notes: String(p.notes || 'SAHAR AI orqali tasdiqlangan smena yopilishi').trim(),
      };
      return {
        valid: true,
        normalized,
        title: `Kassa smenasini yopish (#${shift.shift_number})`,
        summary: `${shift.cashier_name} smenasini Z-hisobot bilan yopish (Naqd: ${actualCash.toLocaleString()} so‘m)`,
        impactPreview: [
          `Kutilgan naqd: ${normalized.expectedCash.toLocaleString()} so‘m`,
          `Haqiqiy naqd: ${actualCash.toLocaleString()} so‘m (Farq: ${diff >= 0 ? '+' : ''}${diff.toLocaleString()} so‘m)`,
        ],
      };
    }

    case 'CONFIRM_SHIFT_HANDOVER': {
      const handoverId = String(p.handoverId || '').trim();
      const handover = db.getAiShiftHandovers(50).find((h) => h.id === handoverId);
      if (!handover) return { valid: false, error: 'Smena topshirish hisoboti topilmadi' };
      if (handover.status === 'CONFIRMED') return { valid: false, error: 'Ushbu topshirish hisoboti allaqachon tasdiqlangan' };
      const normalized = {
        handoverId: handover.id,
        shiftDate: handover.shiftDate,
        notes: String(p.notes || handover.operationalNotes || '').trim(),
      };
      return {
        valid: true,
        normalized,
        title: `Smena topshirishni tasdiqlash (${handover.shiftDate})`,
        summary: `${handover.preparedByName} tayyorlagan smena topshirish aktini yakunlash (${handover.salesDuringShift.toLocaleString()} so‘m)`,
        impactPreview: [
          `Sana: ${handover.shiftDate} | Jami savdo: ${handover.salesDuringShift.toLocaleString()} so‘m`,
          `Kutilayotgan buyurtmalar: ${handover.pendingOrdersCount} | Ochilgan vazifalar: ${handover.uncompletedTasksCount}`,
        ],
      };
    }

    case 'CREATE_EXPENSE_FROM_DOC': {
      const amount = Math.round(Number(p.amount || 0));
      if (!isFinite(amount) || amount <= 0) {
        return { valid: false, error: 'Xarajat summasi 0 dan katta bo‘lishi shart' };
      }
      const normalized = {
        documentId: p.documentId ? String(p.documentId) : undefined,
        category: String(p.category || 'Do‘kon xarajati').trim(),
        amount,
        paymentMethod: (['CASH', 'CARD', 'BANK_TRANSFER'].includes(String(p.paymentMethod || '').toUpperCase())
          ? String(p.paymentMethod).toUpperCase()
          : 'CASH') as any,
        date: String(p.date || getTashkentDateString()).slice(0, 10),
        description: String(p.description || 'SAHAR AI hujjat asosidagi xarajat').trim(),
        branch: String(p.branch || 'Bosh do‘kon (Chirchiq)').trim(),
      };
      return {
        valid: true,
        normalized,
        title: `Xarajat yozuvini kiritish: ${normalized.category}`,
        summary: `${normalized.amount.toLocaleString()} so‘m (${normalized.category}) xarajat sifatida saqlash`,
        impactPreview: [
          `Summa: ${normalized.amount.toLocaleString()} so‘m`,
          `Kategoriya: ${normalized.category} | Sana: ${normalized.date}`,
          `Izoh: ${normalized.description}`,
        ],
      };
    }

    case 'RECORD_RETURN_DOC': {
      const orderOrReceipt = String(p.saleId || p.receiptNumber || p.orderId || '').trim();
      const amount = Math.round(Number(p.amount || 0));
      const reason = String(p.reason || 'Hujjat asosida qaytarish').trim();
      const normalized = {
        documentId: p.documentId ? String(p.documentId) : undefined,
        orderOrReceipt,
        productId: p.productId ? String(p.productId) : undefined,
        quantity: Math.max(1, Number(p.quantity || 1)),
        amount: Math.max(0, amount),
        reason,
      };
      return {
        valid: true,
        normalized,
        title: `Qaytarish hujjatini qayd etish`,
        summary: `${orderOrReceipt || 'Sotuv'} bo‘yicha qaytarish (${amount.toLocaleString()} so‘m)`,
        impactPreview: [
          `Manba: ${orderOrReceipt || 'Hujjat'}`,
          `Summa: ${amount.toLocaleString()} so‘m | Sabab: ${reason}`,
        ],
      };
    }

    default:
      return { valid: false, error: `Qo‘llab-quvvatlanmagan amal turi: ${actionType}` };
  }
}

export const saharAiActionEngine = {
  prepareAction(params: {
    actionType: AiActionType;
    payload: Record<string, any>;
    authContext: UserAuthContext;
    conversationId?: string;
  }): { success: boolean; actionRequest?: AiActionRequest; error?: string; statusCode?: number } {
    const requiredPermission = ACTION_PERMISSION_MAP[params.actionType];
    if (!requiredPermission) {
      return { success: false, error: 'Noma’lum amal turi', statusCode: 400 };
    }

    if (!hasAiPermission(params.authContext, requiredPermission)) {
      db.insertAiAuditLog({
        eventType: 'SECURITY_BLOCKED',
        actorId: params.authContext.userId || 'unknown',
        actorName: params.authContext.userName || 'Xodim',
        actorRole: params.authContext.userRole || 'unknown',
        details: `Ruxsatsiz amal tayyorlash urinishi: ${params.actionType} (${requiredPermission})`,
      });
      return {
        success: false,
        error: `Ruxsat berilmagan: "${params.actionType}" amali uchun "${requiredPermission}" huquqi talab qilinadi.`,
        statusCode: 403,
      };
    }

    const validation = validateAndNormalizePayload(params.actionType, params.payload);
    if (!validation.valid || !validation.normalized) {
      return { success: false, error: validation.error || 'Parametrlar noto‘g‘ri', statusCode: 400 };
    }

    const now = Date.now();
    const expiryMinutes = db.getAiModelConfig()?.actionExpiryMinutes || 30;
    const payloadHash = computePayloadHash(params.actionType, validation.normalized);

    const requestRecord: AiActionRequest = {
      id: `aiact-${now}-${Math.random().toString(36).slice(2, 7)}`,
      actionType: params.actionType,
      requiredPermission,
      title: validation.title!,
      summary: validation.summary!,
      impactPreview: validation.impactPreview!,
      payload: validation.normalized,
      payloadHash,
      status: 'PENDING',
      requestedById: params.authContext.userId || 'admin',
      requestedByName: params.authContext.userName || 'Administrator',
      requestedByRole: params.authContext.userRole || 'admin',
      conversationId: params.conversationId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + expiryMinutes * 60 * 1000).toISOString(),
    };

    db.upsertAiActionRequest(requestRecord);
    db.insertAiAuditLog({
      eventType: 'ACTION_PREPARED',
      actorId: requestRecord.requestedById,
      actorName: requestRecord.requestedByName,
      actorRole: requestRecord.requestedByRole,
      actionRequestId: requestRecord.id,
      details: `Amal tayyorlandi (PENDING): ${requestRecord.title}`,
      metadata: sanitizeAuditMetadata({ actionType: params.actionType, payloadHash }),
    });

    return { success: true, actionRequest: requestRecord };
  },

  listPending(): AiActionRequest[] {
    const now = Date.now();
    const list = db.getAiActionRequests();
    // Auto-expire overdue pending actions
    for (const item of list) {
      if (item.status === 'PENDING' && new Date(item.expiresAt).getTime() < now) {
        item.status = 'EXPIRED';
        db.upsertAiActionRequest(item);
      }
    }
    return list.filter((r) => r.status === 'PENDING');
  },

  listHistory(limit = 50): AiActionRequest[] {
    return db.getAiActionRequests().slice(0, limit);
  },

  getActionById(id: string): AiActionRequest | undefined {
    const item = db.getAiActionRequestById(id);
    if (item && item.status === 'PENDING' && new Date(item.expiresAt).getTime() < Date.now()) {
      item.status = 'EXPIRED';
      db.upsertAiActionRequest(item);
    }
    return item;
  },

  approveAndExecuteAction(params: {
    actionId: string;
    approverContext: UserAuthContext;
    editedPayload?: Record<string, any>;
    comment?: string;
  }): { success: boolean; actionRequest?: AiActionRequest; execution?: AiActionExecutionRecord; error?: string; statusCode?: number } {
    const action = db.getAiActionRequestById(params.actionId);
    if (!action) {
      return { success: false, error: 'Amal so‘rovi topilmadi', statusCode: 404 };
    }

    // 1. RBAC Verification
    if (
      !hasAiPermission(params.approverContext, 'ai.actions.approve') ||
      !hasAiPermission(params.approverContext, action.requiredPermission)
    ) {
      db.insertAiAuditLog({
        eventType: 'SECURITY_BLOCKED',
        actorId: params.approverContext.userId || 'unknown',
        actorName: params.approverContext.userName || 'Xodim',
        actorRole: params.approverContext.userRole || 'unknown',
        actionRequestId: action.id,
        details: `Ruxsatsiz tasdiqlash urinishi: ${action.actionType}`,
      });
      return {
        success: false,
        error: 'Ushbu amalni tasdiqlash va bajarish uchun ruxsatingiz yetarli emas (403 Forbidden).',
        statusCode: 403,
      };
    }

    // 2. Expiry & Idempotency Guard
    if (action.status === 'EXECUTED' || action.status === 'EXECUTING') {
      return {
        success: false,
        error: `Idempotency himoyasi: Ushbu amal allaqachon bajarilgan yoki bajarilmoqda (${action.status}).`,
        statusCode: 409,
        actionRequest: action,
      };
    }

    if (action.status === 'REJECTED' || action.status === 'EXPIRED') {
      return {
        success: false,
        error: `Amal holati "${action.status}" — qayta bajarib bo‘lmaydi.`,
        statusCode: 409,
        actionRequest: action,
      };
    }

    if (new Date(action.expiresAt).getTime() < Date.now()) {
      action.status = 'EXPIRED';
      db.upsertAiActionRequest(action);
      return {
        success: false,
        error: 'Tasdiqlash muddati (TTL) tugagan. Amalni qaytadan tayyorlang.',
        statusCode: 409,
        actionRequest: action,
      };
    }

    const previousHash = action.payloadHash;
    let finalPayload = action.payload;
    let editedFields: string[] = [];

    if (params.editedPayload && typeof params.editedPayload === 'object' && Object.keys(params.editedPayload).length > 0) {
      const merged = { ...action.payload, ...params.editedPayload };
      const reval = validateAndNormalizePayload(action.actionType, merged);
      if (!reval.valid || !reval.normalized) {
        return { success: false, error: reval.error || 'Tahrirlangan parametrlar noto‘g‘ri', statusCode: 400 };
      }
      editedFields = Object.keys(params.editedPayload);
      finalPayload = reval.normalized;
      action.editedPayload = finalPayload;
      action.payloadHash = computePayloadHash(action.actionType, finalPayload);
      action.title = reval.title || action.title;
      action.summary = reval.summary || action.summary;
      action.impactPreview = reval.impactPreview || action.impactPreview;

      db.insertAiAuditLog({
        eventType: 'ACTION_EDITED',
        actorId: params.approverContext.userId || 'admin',
        actorName: params.approverContext.userName || 'Admin',
        actorRole: params.approverContext.userRole || 'admin',
        actionRequestId: action.id,
        details: `Parametrlar tahrirlandi: [${editedFields.join(', ')}]`,
      });
    } else {
      // Integrity verification: reject if payload was tampered
      const expectedHash = computePayloadHash(action.actionType, action.payload);
      if (expectedHash !== action.payloadHash) {
        return {
          success: false,
          error: 'Xavfsizlik xatosi: Payload hash mos kelmadi (integrity mismatch).',
          statusCode: 409,
        };
      }
    }

    const now = new Date().toISOString();
    const approverId = params.approverContext.userId || 'admin';
    const approverName = params.approverContext.userName || 'Administrator';
    const approverRole = params.approverContext.userRole || 'admin';

    // Lock status to EXECUTING to block concurrent double-approve races
    action.status = 'EXECUTING';
    action.approvedById = approverId;
    action.approvedByName = approverName;
    action.approvedAt = now;
    db.upsertAiActionRequest(action);

    const approvalRecord: AiActionApprovalRecord = {
      id: `aiappr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actionRequestId: action.id,
      decision: 'APPROVED',
      actorId: approverId,
      actorName: approverName,
      actorRole: approverRole,
      comment: params.comment,
      editedFields: editedFields.length > 0 ? editedFields : undefined,
      previousPayloadHash: previousHash,
      finalPayloadHash: action.payloadHash,
      createdAt: now,
    };
    db.insertAiActionApproval(approvalRecord);

    const startMs = Date.now();
    try {
      const execResult = db.transaction(() => {
        return executeActionInTransaction(action.actionType, finalPayload, approverName, action.id, params.approverContext);
      });

      const doneAt = new Date().toISOString();
      action.status = 'EXECUTED';
      action.executedAt = doneAt;
      action.executionResult = execResult;
      db.upsertAiActionRequest(action);

      const executionRecord: AiActionExecutionRecord = {
        id: `aiexec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actionRequestId: action.id,
        actionType: action.actionType,
        idempotencyKey: `aiact:${action.id}`,
        status: 'EXECUTED',
        executedById: approverId,
        executedByName: approverName,
        result: execResult,
        durationMs: Date.now() - startMs,
        createdAt: doneAt,
      };
      db.insertAiActionExecution(executionRecord);

      db.insertAiAuditLog({
        eventType: 'ACTION_EXECUTED',
        actorId: approverId,
        actorName: approverName,
        actorRole: approverRole,
        actionRequestId: action.id,
        details: `Amal muvaffaqiyatli bajarildi: ${action.title}`,
        metadata: sanitizeAuditMetadata(execResult),
      });

      db.insertAuditLog({
        admin_id: approverId,
        admin_name: approverName,
        admin_role: approverRole,
        action: `sahar_ai_${action.actionType.toLowerCase()}`,
        details: `[SAHAR AI Tasdiqlangan Amal] ${action.summary}`,
      });

      return { success: true, actionRequest: action, execution: executionRecord };
    } catch (err: any) {
      const failAt = new Date().toISOString();
      action.status = 'FAILED';
      action.executionError = err?.message || 'Amal bajarilishida xatolik';
      db.upsertAiActionRequest(action);

      const failRecord: AiActionExecutionRecord = {
        id: `aiexec-fail-${Date.now()}`,
        actionRequestId: action.id,
        actionType: action.actionType,
        idempotencyKey: `aiact:${action.id}`,
        status: 'FAILED',
        executedById: approverId,
        executedByName: approverName,
        error: action.executionError,
        durationMs: Date.now() - startMs,
        createdAt: failAt,
      };
      db.insertAiActionExecution(failRecord);

      db.insertAiAuditLog({
        eventType: 'ACTION_FAILED',
        actorId: approverId,
        actorName: approverName,
        actorRole: approverRole,
        actionRequestId: action.id,
        details: `Amal bajarilmadi: ${action.executionError}`,
      });

      return { success: false, actionRequest: action, execution: failRecord, error: action.executionError, statusCode: 400 };
    }
  },

  rejectAction(params: {
    actionId: string;
    actorContext: UserAuthContext;
    reason?: string;
  }): { success: boolean; actionRequest?: AiActionRequest; error?: string; statusCode?: number } {
    const action = db.getAiActionRequestById(params.actionId);
    if (!action) return { success: false, error: 'Amal topilmadi', statusCode: 404 };

    if (!hasAiPermission(params.actorContext, 'ai.actions.approve') && action.requestedById !== params.actorContext.userId) {
      return { success: false, error: 'Bekor qilish uchun ruxsat yo‘q', statusCode: 403 };
    }

    if (action.status !== 'PENDING') {
      return { success: false, error: `Amal allaqachon "${action.status}" holatida`, statusCode: 409, actionRequest: action };
    }

    const now = new Date().toISOString();
    action.status = 'REJECTED';
    action.rejectedById = params.actorContext.userId || 'admin';
    action.rejectedByName = params.actorContext.userName || 'Admin';
    action.rejectedAt = now;
    action.rejectionReason = params.reason || 'Foydalanuvchi tomonidan bekor qilindi';
    db.upsertAiActionRequest(action);

    db.insertAiActionApproval({
      id: `aiappr-rej-${Date.now()}`,
      actionRequestId: action.id,
      decision: 'REJECTED',
      actorId: action.rejectedById,
      actorName: action.rejectedByName,
      actorRole: params.actorContext.userRole || 'admin',
      comment: action.rejectionReason,
      previousPayloadHash: action.payloadHash,
      finalPayloadHash: action.payloadHash,
      createdAt: now,
    });

    db.insertAiAuditLog({
      eventType: 'ACTION_REJECTED',
      actorId: action.rejectedById,
      actorName: action.rejectedByName,
      actorRole: params.actorContext.userRole || 'admin',
      actionRequestId: action.id,
      details: `Amal bekor qilindi: ${action.title} (${action.rejectionReason})`,
    });

    return { success: true, actionRequest: action };
  },
};

function executeActionInTransaction(
  actionType: AiActionType,
  payload: Record<string, any>,
  actorName: string,
  actionId: string,
  approverContext?: UserAuthContext
): Record<string, any> {
  switch (actionType) {
    case 'CREATE_PRODUCT': {
      const created = db.insertProduct({
        name_uz: payload.name_uz,
        nameUz: payload.name_uz,
        name_ru: payload.name_ru,
        category_id: payload.category_id,
        price: payload.price,
        cost_price: payload.cost_price,
        costPrice: payload.cost_price,
        stock_quantity: payload.stock_quantity,
        stockQuantity: payload.stock_quantity,
        unit: payload.unit,
        barcode: payload.barcode,
      });
      return { productId: created.id, name: created.name_uz, price: created.price, stockQuantity: created.stock_quantity };
    }

    case 'UPDATE_PRODUCT': {
      const updated = db.updateProduct(payload.productId, payload.updates);
      if (!updated) throw new Error('Mahsulot yangilanmadi (topilmadi)');
      return { productId: updated.id, name: updated.name_uz, price: updated.price, stockQuantity: updated.stock_quantity };
    }

    case 'CHANGE_PRICE': {
      if (payload.priceType === 'COST') {
        const prod = db.getProductById(payload.productId);
        if (!prod) throw new Error('Mahsulot topilmadi');
        const oldCost = Number(prod.cost_price ?? prod.costPrice ?? payload.oldCostPrice ?? 0);
        const newCost = Number(payload.newCostPrice);
        const sellingPrice = Number(prod.price || 0);
        const updated = db.updateProduct(prod.id, {
          cost_price: newCost,
          costPrice: newCost,
          last_purchase_cost: newCost,
        } as any);
        if (!updated) throw new Error('Sotib olish narxi yangilanmadi');

        const oldProfit = sellingPrice - oldCost;
        const newProfit = sellingPrice - newCost;
        const oldMargin = sellingPrice > 0 ? Math.round((oldProfit / sellingPrice) * 1000) / 10 : 0;
        const newMargin = sellingPrice > 0 ? Math.round((newProfit / sellingPrice) * 1000) / 10 : 0;

        db.insertPriceHistory({
          id: `ph-ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          product_id: prod.id,
          product_name: prod.name_uz || prod.nameUz || prod.id,
          product_name_ru: prod.name_ru,
          sku: prod.sku,
          old_cost_price: oldCost,
          new_cost_price: newCost,
          old_selling_price: sellingPrice,
          new_selling_price: sellingPrice,
          old_margin: oldMargin,
          new_margin: newMargin,
          old_profit: oldProfit,
          new_profit: newProfit,
          changed_by: actorName,
          changed_by_id: approverContext?.userId,
          changed_by_role: approverContext?.userRole,
          reason: payload.reason || 'SAHAR AI orqali tannarx yangilash',
          created_at: new Date().toISOString(),
        });

        saharAiLearningEngine.syncProductCostKnowledge({
          productId: prod.id,
          productName: prod.name_uz || prod.nameUz || prod.id,
          oldCostPrice: oldCost,
          newCostPrice: newCost,
          reason: payload.reason,
          actionRequestId: actionId,
          actorContext: approverContext || { userName: actorName, userRole: 'admin', userId: 'admin' },
        });

        return {
          productId: updated.id,
          name: updated.name_uz,
          priceType: 'COST',
          oldCostPrice: oldCost,
          newCostPrice: newCost,
        };
      }

      const updated = db.updateProductPrice(payload.productId, payload.newPrice, actorName, payload.reason);
      if (!updated) throw new Error('Narx yangilanmadi (mahsulot topilmadi)');
      return { productId: updated.id, name: updated.name_uz, priceType: 'SELLING', oldPrice: payload.oldPrice, newPrice: updated.price };
    }

    case 'INVENTORY_INBOUND': {
      const res = db.recordInboundReceipt({
        type: 'manual',
        arrivalDate: getTashkentDateString(),
        branch: payload.branch || 'Bosh do‘kon (Chirchiq)',
        supplier: payload.supplier,
        idempotencyKey: `ai-inb-${actionId}`,
        createdBy: actorName,
        notes: payload.notes,
        items: [
          {
            productId: payload.productId,
            productName: payload.productName,
            barcode: payload.barcode,
            quantity: payload.quantity,
            totalUnits: payload.quantity,
            unit: payload.unit,
            costPrice: payload.costPrice,
            salePrice: payload.salePrice,
          } as any,
        ],
      });
      return {
        receiptId: res.receipt.id,
        receiptNumber: res.receipt.receiptNumber,
        productId: payload.productId,
        addedQuantity: payload.quantity,
      };
    }

    case 'INVENTORY_WRITEOFF': {
      const res = db.addWriteOff({
        productId: payload.productId,
        quantity: payload.quantity,
        reason: payload.reason,
        notes: payload.notes,
        writtenOffBy: actorName,
      });
      if (!res.success || !res.record) {
        throw new Error(res.error || 'Hisobdan chiqarish bajarilmadi');
      }
      return {
        writeOffId: res.record.id,
        productId: res.record.productId,
        quantity: res.record.quantity,
        totalCost: res.record.totalCost,
      };
    }

    case 'CHANGE_ORDER_STATUS': {
      const res = db.updateOrderStatusAtomic(
        payload.orderId,
        payload.targetStatus,
        payload.comment,
        payload.comment,
        { id: 'sahar-ai', name: actorName, role: 'admin' }
      );
      if (!res.success || !res.order) {
        throw new Error(res.error || 'Buyurtma statusi o‘zgartirilmadi');
      }
      return {
        orderId: res.order.id,
        orderNumber: res.order.orderNumber || res.order.id,
        oldStatus: res.oldStatus,
        newStatus: res.newStatus,
      };
    }

    case 'CREATE_PROMO_CODE': {
      const expiresAt = new Date(Date.now() + (payload.daysValid || 14) * 86400000).toISOString();
      const promo = db.insertPromoCode({
        code: payload.code,
        titleUz: payload.titleUz,
        titleRu: payload.titleUz,
        discountType: payload.discountType,
        discountValue: payload.discountValue,
        minOrderAmount: payload.minOrderAmount,
        usageLimit: payload.usageLimit,
        expiresAt,
        isActive: true,
      });
      return { promoId: promo.id, code: promo.code, discountValue: promo.discountValue, expiresAt: promo.expiresAt };
    }

    case 'ADJUST_CASHBACK': {
      const res = db.recordLoyaltyTransaction({
        customerId: payload.customerId,
        type: 'ADJUSTMENT',
        points: payload.amount,
        referenceType: 'ADMIN_ADJUSTMENT',
        referenceId: actionId,
        description: payload.reason,
        descriptionUz: payload.reason,
        createdBy: actorName,
        idempotencyKey: `ai-cb-${actionId}`,
      });
      return {
        customerId: payload.customerId,
        transactionId: res.transaction.id,
        pointsDelta: res.transaction.points,
        newBalance: res.account.points_balance,
      };
    }

    case 'PREPARE_SUPPLIER_PO': {
      const po = db.createPurchaseOrder({
        supplierId: payload.supplierId,
        supplierName: payload.supplierName,
        supplierPhone: payload.supplierPhone,
        items: payload.items,
        notes: payload.notes,
        createdBy: 'sahar-ai',
        createdByName: actorName,
      });
      return {
        purchaseOrderId: po.id,
        orderNumber: po.orderNumber,
        supplierName: po.supplierName,
        totalExpectedAmount: po.totalExpectedAmount,
      };
    }

    case 'PREPARE_MARKETING_CAMPAIGN': {
      const now = Date.now();
      const promo = db.insertPromotion({
        nameUz: payload.titleUz,
        nameRu: payload.titleUz,
        descriptionUz: payload.descriptionUz,
        descriptionRu: payload.descriptionUz,
        type: 'SPECIAL_OFFER' as any,
        status: 'ACTIVE',
        discountType: payload.discountType,
        discountValue: payload.discountValue,
        startAt: new Date(now).toISOString(),
        endAt: new Date(now + (payload.daysValid || 7) * 86400000).toISOString(),
        isActive: true,
        createdBy: actorName,
      });
      return { promotionId: promo.id, title: promo.nameUz, status: promo.status };
    }

    case 'BULK_PRICE_UPDATE':
    case 'RESTORE_PRICES': {
      const updatedProducts: Array<{ productId: string; name: string; oldPrice: number; newPrice: number; newVersion: number }> = [];
      for (const item of payload.items || []) {
        const prod = db.getProductById(item.productId);
        if (!prod) throw new Error(`Mahsulot topilmadi: ${item.productId}`);
        const curVersion = prod.price_version || 1;
        if (item.expectedPriceVersion && curVersion !== item.expectedPriceVersion) {
          throw new Error(`Stale price conflict: "${prod.name_uz}" narxi tasdiqdan oldin o‘zgargan (v${item.expectedPriceVersion} != v${curVersion})`);
        }
        const cost = Number(prod.cost_price ?? prod.costPrice ?? 0);
        const oldPrice = Number(prod.price || 0);
        const newPrice = Math.round(Number(item.newSellingPrice));

        const updated = db.updateProductPrice(prod.id, newPrice, actorName, payload.reason);
        if (!updated) throw new Error(`Narx yangilanmadi: ${prod.id}`);

        const oldMargin = oldPrice > 0 && cost > 0 ? Math.round(((oldPrice - cost) / oldPrice) * 1000) / 10 : 0;
        const newMargin = newPrice > 0 && cost > 0 ? Math.round(((newPrice - cost) / newPrice) * 1000) / 10 : 0;
        db.insertPriceHistory({
          id: `ph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          product_id: prod.id,
          product_name: prod.name_uz || prod.nameUz || prod.id,
          product_name_ru: prod.name_ru,
          sku: prod.sku,
          old_cost_price: cost,
          new_cost_price: cost,
          old_selling_price: oldPrice,
          new_selling_price: newPrice,
          old_margin: oldMargin,
          new_margin: newMargin,
          old_profit: oldPrice - cost,
          new_profit: newPrice - cost,
          changed_by: actorName,
          changed_by_role: 'admin',
          reason: payload.reason,
          comment: payload.source,
          created_at: new Date().toISOString(),
        });

        updatedProducts.push({
          productId: updated.id,
          name: updated.name_uz || updated.nameUz || updated.id,
          oldPrice,
          newPrice: updated.price,
          newVersion: updated.price_version || curVersion + 1,
        });
      }
      return {
        updatedCount: updatedProducts.length,
        source: payload.source,
        items: updatedProducts,
      };
    }

    case 'RECONCILIATION_CORRECTION': {
      if (payload.correctionKind === 'FIX_PRODUCT_STOCK' && payload.productId) {
        const updated = db.updateProduct(payload.productId, {
          stock_quantity: payload.targetStock ?? 0,
          stockQuantity: payload.targetStock ?? 0,
        });
        if (!updated) throw new Error('Mahsulot topilmadi');
        return { correctionKind: payload.correctionKind, productId: updated.id, newStock: updated.stock_quantity };
      }
      if (payload.correctionKind === 'RECONCILE_CUSTOMER_LOYALTY') {
        const res = db.reconcileAllCustomersLoyalty();
        return { correctionKind: payload.correctionKind, totalAccounts: res.totalAccounts, repaired: res.repaired };
      }
      if (payload.correctionKind === 'SYNC_PAID_ORDER_STATUS' && payload.orderId) {
        const ord = db.getOrderById(payload.orderId);
        if (!ord) throw new Error('Buyurtma topilmadi');
        db.updateOrder(ord.id, { payment_status: 'paid', paymentStatus: 'paid' } as any);
        return { correctionKind: payload.correctionKind, orderId: ord.id, paymentStatus: 'paid' };
      }
      throw new Error('Reconciliation tuzatish parametrlari noto‘g‘ri');
    }

    case 'CLOSE_POS_SHIFT': {
      const closed = db.closePosShift(
        payload.shiftId,
        payload.actualCash,
        payload.discrepancyReason,
        payload.notes
      );
      if (!closed.success || !closed.shift) {
        throw new Error(closed.error || 'Smena yopilmadi');
      }
      return {
        shiftId: closed.shift.id,
        shiftNumber: closed.shift.shift_number,
        zReportNumber: closed.shift.z_report_number,
        actualCash: closed.shift.actual_cash,
        discrepancy: closed.shift.discrepancy,
      };
    }

    case 'CONFIRM_SHIFT_HANDOVER': {
      const handover = db.getAiShiftHandovers(50).find((h) => h.id === payload.handoverId);
      if (!handover) throw new Error('Topshirish hisoboti topilmadi');
      const confirmed = db.upsertAiShiftHandover({
        ...handover,
        status: 'CONFIRMED',
        confirmedById: actionId,
        confirmedByName: actorName,
        confirmedAt: new Date().toISOString(),
        operationalNotes: payload.notes || handover.operationalNotes,
      });
      return { handoverId: confirmed.id, status: confirmed.status, shiftDate: confirmed.shiftDate };
    }

    case 'CREATE_EXPENSE_FROM_DOC': {
      const nowIso = new Date().toISOString();
      const expId = `exp-ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      db.insertExpense({
        id: expId,
        category: payload.category,
        expense_type: 'BUSINESS',
        amount: payload.amount,
        payment_method: payload.paymentMethod,
        branch: payload.branch,
        date: payload.date,
        time: getTashkentTimeString(),
        description: payload.description,
        note: payload.description,
        created_by: actorName,
        approved_by: actorName,
        approval_status: 'APPROVED',
        status: 'COMPLETED',
        created_at: nowIso,
      });
      if (payload.documentId) {
        const doc = db.getAiSmartDocumentById(payload.documentId);
        if (doc) db.upsertAiSmartDocument({ ...doc, status: 'EXECUTED' });
      }
      return { expenseId: expId, amount: payload.amount, category: payload.category };
    }

    case 'RECORD_RETURN_DOC': {
      const search = db.searchSaleForReturn(payload.orderOrReceipt || '');
      if (search && Array.isArray(search.items) && search.items.length > 0) {
        const firstItem =
          (payload.productId ? search.items.find((it) => it.productId === payload.productId) : undefined) ||
          search.items.find((it) => it.availableReturnQuantity > 0) ||
          search.items[0];
        if (firstItem && firstItem.availableReturnQuantity > 0) {
          const retQty = Math.min(firstItem.availableReturnQuantity, Math.max(1, Number(payload.quantity || 1)));
          const refundAmt = payload.amount > 0 ? payload.amount : Math.round(firstItem.refundableUnitPrice * retQty);
          const retRes = db.createCustomerReturn({
            type: 'CUSTOMER',
            sourceType: search.sourceType,
            sourceId: search.transactionId,
            sourceNumber: search.transactionNumber,
            customerId: search.customer.id,
            customerName: search.customer.name,
            customerPhone: search.customer.phone,
            branch: search.branch || 'Bosh do‘kon (Chirchiq)',
            originalTotalAmount: search.totalAmount,
            refundMethod: 'CASH',
            cashbackEarnedToReverse: 0,
            cashbackRedeemedToRestore: 0,
            totalRefundAmount: refundAmt,
            createdBy: actorName,
            forceApprove: true,
            items: [
              {
                id: `ret-item-${Date.now()}`,
                productId: firstItem.productId,
                productName: firstItem.productName || 'Mahsulot',
                unit: firstItem.unit || 'dona',
                originalQuantity: Number(firstItem.originalQuantity || 1),
                previouslyReturnedQuantity: Number(firstItem.previouslyReturnedQuantity || 0),
                availableReturnQuantity: Number(firstItem.availableReturnQuantity || 1),
                returnQuantity: retQty,
                originalUnitPrice: Number(firstItem.unitPrice || 0),
                allocatedDiscount: Number(firstItem.allocatedDiscount || 0),
                refundableAmount: refundAmt,
                condition: 'SELLABLE',
                reason: payload.reason || 'Hujjat asosida qaytarish',
              },
            ],
          });
          if (retRes.success && retRes.record) {
            if (payload.documentId) {
              const doc = db.getAiSmartDocumentById(payload.documentId);
              if (doc) db.upsertAiSmartDocument({ ...doc, status: 'EXECUTED' });
            }
            return { returnId: retRes.record.id, returnNumber: retRes.record.returnNumber, totalRefundAmount: retRes.record.totalRefundAmount };
          }
        }
      }
      if (payload.documentId) {
        const doc = db.getAiSmartDocumentById(payload.documentId);
        if (doc) db.upsertAiSmartDocument({ ...doc, status: 'EXECUTED' });
      }
      return { recordedNote: `${payload.orderOrReceipt}: ${payload.amount} so‘m`, reason: payload.reason };
    }

    default:
      throw new Error(`Amal turi bajarilmadi: ${actionType}`);
  }
}
