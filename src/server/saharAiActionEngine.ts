import crypto from 'crypto';
import { db } from '../services/database';
import { getTashkentDateString, getTashkentTimeString } from '../utils/tashkentDate';
import { hasAiPermission, sanitizeAuditMetadata } from './saharAiPermissions';
import { findMatchingProductsNormalized } from './saharAiRagEngine';
import { saharAiLearningEngine } from './saharAiLearningEngine';
import { botService } from '../telegram/botService';
import { backupService } from './backupService';
import { productImageFinderService } from './image-finder/productImageFinderService';
import { autoPrintService } from './autoPrintService';
import { analyzeTestData, executeConfirmedTestDataCleanup } from './testDataCleanupService';
import { revokeAllSessionsForEmployee } from './posEmployeeService';
import {
  AiActionApprovalRecord,
  AiActionExecutionRecord,
  AiActionRequest,
  AiActionType,
  AiPermission,
  UserAuthContext,
} from './saharAiTypes';

const TELEGRAM_BROADCAST_MAX_RECIPIENTS = 5000;

function escapeTelegramHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveBroadcastRecipients(audience: string, testChatId?: string): Array<{ chatId: string; name: string }> {
  if (audience === 'SINGLE_TEST' && testChatId) {
    return [{ chatId: String(testChatId).trim(), name: 'Test chat' }];
  }
  const customers = db.getCustomers();
  const seen = new Set<string>();
  const cutoff30d = Date.now() - 30 * 86400_000;
  const activeCustomerIds = new Set<string>();
  if (audience === 'ACTIVE_30D' || audience === 'INACTIVE_30D') {
    for (const o of db.getOrders()) {
      const ts = new Date(o.created_at || (o as any).createdAt || 0).getTime();
      const cid = String(o.customer_id || (o as any).customerId || '');
      if (cid && ts >= cutoff30d) activeCustomerIds.add(cid);
    }
  }
  const recipients: Array<{ chatId: string; name: string }> = [];
  for (const c of customers) {
    const rawTg = (c as any).telegram_user_id || c.telegramId || (c as any).telegram_id;
    const chatId = rawTg ? String(rawTg).trim() : '';
    if (!chatId || !/^-?\d{5,20}$/.test(chatId) || seen.has(chatId)) continue;
    if (audience === 'VIP') {
      const tier = String((c as any).segment || (c as any).tier || (c as any).loyaltyTier || '').toUpperCase();
      const totalSpent = Number((c as any).total_spent || (c as any).totalSpent || 0);
      if (!tier.includes('VIP') && totalSpent < 500000) continue;
    } else if (audience === 'ACTIVE_30D') {
      if (!activeCustomerIds.has(c.id)) continue;
    } else if (audience === 'INACTIVE_30D') {
      if (activeCustomerIds.has(c.id)) continue;
    }
    seen.add(chatId);
    recipients.push({ chatId, name: c.name || chatId });
    if (recipients.length >= TELEGRAM_BROADCAST_MAX_RECIPIENTS) break;
  }
  return recipients;
}

function findBannerByIdOrTitle(idOrQuery: string) {
  const clean = String(idOrQuery || '').trim();
  if (!clean) return undefined;
  const byId = db.getBannerById(clean);
  if (byId) return byId;
  const lower = clean.toLowerCase();
  return db.getBanners().find((b) => (b.title || '').toLowerCase().includes(lower));
}

async function dispatchTelegramBroadcastAsync(params: {
  actionId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  text: string;
  imageUrl?: string;
  recipients: Array<{ chatId: string; name: string }>;
}): Promise<void> {
  const safeText = escapeTelegramHtml(params.text);
  let sent = 0;
  let failed = 0;
  const errors: string[] = [];
  const isPreview = !botService.getBotToken?.() && !process.env.TELEGRAM_BOT_TOKEN;

  for (const r of params.recipients) {
    try {
      const res = params.imageUrl
        ? await botService.sendPhoto({
            chat_id: r.chatId,
            photo: params.imageUrl,
            caption: safeText.slice(0, 1020),
            parse_mode: 'HTML',
          })
        : await botService.sendMessage({
            chat_id: r.chatId,
            text: safeText,
            parse_mode: 'HTML',
          });
      if (res.ok) {
        sent++;
      } else {
        failed++;
        if (errors.length < 5 && res.description) errors.push(`${r.chatId}: ${res.description}`);
      }
    } catch (err: any) {
      failed++;
      if (errors.length < 5) errors.push(`${r.chatId}: ${err?.message || 'Send error'}`);
    }
    if (params.recipients.length > 1) {
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
  }

  const action = db.getAiActionRequestById(params.actionId);
  if (action) {
    action.executionResult = {
      ...(action.executionResult || {}),
      deliveryStatus: failed === 0 ? 'COMPLETED' : sent > 0 ? 'PARTIAL' : 'FAILED',
      sent,
      failed,
      total: params.recipients.length,
      previewMode: isPreview,
      sampleErrors: errors.length > 0 ? errors : undefined,
      deliveryCompletedAt: new Date().toISOString(),
    };
    db.upsertAiActionRequest(action);
  }

  db.insertAiAuditLog({
    eventType: 'ACTION_EXECUTED',
    actorId: params.actorId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    actionRequestId: params.actionId,
    details: `Telegram xabarnoma yetkazildi: ${sent}/${params.recipients.length} ta muvaffaqiyatli, ${failed} ta xato${isPreview ? ' (Preview rejimi)' : ''}`,
    metadata: sanitizeAuditMetadata({ sent, failed, total: params.recipients.length, previewMode: isPreview }),
  });
}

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
  CREATE_BANNER: 'ai.marketing.use',
  UPDATE_BANNER: 'ai.marketing.use',
  DELETE_BANNER: 'ai.marketing.use',
  CREATE_FLASH_SALE: 'ai.marketing.use',
  SEND_TELEGRAM_BROADCAST: 'ai.marketing.use',
  CREATE_BUNDLE: 'ai.marketing.use',
  CREATE_CATEGORY: 'ai.products.create',
  UPDATE_CATEGORY: 'ai.products.update',
  TOGGLE_PRODUCT_AVAILABILITY: 'ai.products.update',
  ASSIGN_COURIER: 'ai.orders.update',
  UPDATE_DELIVERY_CONFIG: 'ai.system.audit',
  MODERATE_REVIEW: 'ai.marketing.use',
  CONFIGURE_DAILY_BRIEFING: 'ai.system.audit',
  PAY_SUPPLIER_DEBT: 'ai.finance.read',
  FIND_PRODUCT_IMAGE_SUGGESTIONS: 'ai.products.update',
  UPDATE_CASHBACK_SETTINGS: 'ai.marketing.use',
  UPDATE_REFERRAL_SETTINGS: 'ai.marketing.use',
  CREATE_SYSTEM_BACKUP: 'ai.system.audit',
  SEND_DIRECT_TELEGRAM_MESSAGE: 'ai.marketing.use',
  UPDATE_STORE_SETTINGS: 'ai.system.audit',
  TRIGGER_PRINT_JOB: 'ai.system.audit',
  UPDATE_STAFF_STATUS: 'ai.system.audit',
  CLEANUP_TEST_DATA: 'ai.system.audit',
  SAVE_BUSINESS_RULE: 'ai.knowledge.manage',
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
      if (p.description_uz !== undefined) {
        updates.description_uz = String(p.description_uz).trim().slice(0, 1200);
        updates.descriptionUz = updates.description_uz;
      }
      if (p.description_ru !== undefined) {
        updates.description_ru = String(p.description_ru).trim().slice(0, 1200);
        updates.descriptionRu = updates.description_ru;
      }
      if (p.brand !== undefined) updates.brand = String(p.brand).trim().slice(0, 80);
      if (p.unit !== undefined) updates.unit = String(p.unit).trim().slice(0, 20);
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

    case 'CREATE_BANNER': {
      const title = String(p.title || p.titleUz || '').trim();
      if (!title || title.length < 2) {
        return { valid: false, error: 'Banner sarlavhasi (kamida 2 belgi) kiritilishi shart' };
      }
      const rawImage = String(p.image || '').trim();
      const safeImage =
        rawImage && (/^(https?:\/\/|\/assets\/|\/uploads\/)/i.test(rawImage) ? rawImage : '');
      const rawTargetType = String(p.target_type || p.targetType || 'NONE').toUpperCase();
      const target_type =
        rawTargetType === 'PRODUCT' || rawTargetType === 'CATEGORY' || rawTargetType === 'URL'
          ? rawTargetType
          : 'NONE';
      const rawTargetUrl = String(p.target_url || p.targetUrl || '').trim();
      const safeTargetUrl =
        target_type === 'URL' && /^(https?:\/\/|\/)/i.test(rawTargetUrl) ? rawTargetUrl : undefined;
      const status = String(p.status || 'INACTIVE').toUpperCase() === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE';

      const normalized = {
        title: title.slice(0, 120),
        subtitle: p.subtitle ? String(p.subtitle).trim().slice(0, 220) : undefined,
        image: safeImage || '/assets/banner-placeholder.png',
        button_text: p.button_text ? String(p.button_text).trim().slice(0, 40) : 'Ko‘rish',
        discount_label: p.discount_label ? String(p.discount_label).trim().slice(0, 40) : undefined,
        target_type,
        target_id: p.target_id ? String(p.target_id).trim() : undefined,
        target_url: safeTargetUrl,
        status,
        branch_ids: Array.isArray(p.branch_ids) ? p.branch_ids.map(String).filter(Boolean) : [],
      };
      return {
        valid: true,
        normalized,
        title: `Yangi reklama banneri yaratish: ${normalized.title}`,
        summary: `${normalized.title}${normalized.discount_label ? ` (${normalized.discount_label})` : ''} — holati: ${normalized.status === 'ACTIVE' ? 'Faol' : 'Qoralama (O‘chiq)'}`,
        impactPreview: [
          `Sarlavha: ${normalized.title}`,
          ...(normalized.subtitle ? [`Tavsif: ${normalized.subtitle}`] : []),
          `Holat: ${normalized.status === 'ACTIVE' ? 'Bosh sahifada darhol ko‘rinadi' : 'Qoralama (admin tasdiqlab yoqadi)'}`,
          `Tugma: ${normalized.button_text} | Havola turi: ${normalized.target_type}`,
        ],
      };
    }

    case 'UPDATE_BANNER': {
      const target = String(p.bannerId || p.query || p.title || '').trim();
      if (!target) return { valid: false, error: 'Banner ID yoki sarlavhasi kiritilishi shart' };
      const existing = findBannerByIdOrTitle(target);
      if (!existing) return { valid: false, error: `"${target}" bo‘yicha banner topilmadi` };

      const updates: Record<string, any> = {};
      if (p.newTitle || p.title && p.bannerId) {
        const nt = String(p.newTitle || p.title).trim().slice(0, 120);
        if (nt.length >= 2) updates.title = nt;
      }
      if (p.subtitle !== undefined) updates.subtitle = String(p.subtitle).trim().slice(0, 220);
      if (p.image !== undefined) {
        const rawImage = String(p.image || '').trim();
        if (rawImage && !/^(https?:\/\/|\/assets\/|\/uploads\/)/i.test(rawImage)) {
          return { valid: false, error: 'Rasm manzili xavfsiz formatda (https://, /assets/ yoki /uploads/) bo‘lishi kerak' };
        }
        if (rawImage) updates.image = rawImage;
      }
      if (p.button_text !== undefined) updates.button_text = String(p.button_text).trim().slice(0, 40);
      if (p.discount_label !== undefined) updates.discount_label = String(p.discount_label).trim().slice(0, 40);
      if (p.target_type !== undefined) {
        const tt = String(p.target_type).toUpperCase();
        if (['PRODUCT', 'CATEGORY', 'URL', 'NONE'].includes(tt)) updates.target_type = tt;
      }
      if (p.target_id !== undefined) updates.target_id = String(p.target_id).trim();
      if (p.target_url !== undefined) {
        const tu = String(p.target_url || '').trim();
        if (!tu || /^(https?:\/\/|\/)/i.test(tu)) updates.target_url = tu || undefined;
      }
      if (p.status !== undefined) {
        const st = String(p.status).toUpperCase();
        if (st === 'ACTIVE' || st === 'INACTIVE') updates.status = st;
        else return { valid: false, error: 'Holat faqat ACTIVE yoki INACTIVE bo‘lishi mumkin' };
      }
      if (Object.keys(updates).length === 0) {
        return { valid: false, error: 'Kamida bitta o‘zgartiriladigan banner maydoni kiritilishi shart' };
      }

      const normalized = { bannerId: existing.id, bannerTitle: existing.title, updates };
      return {
        valid: true,
        normalized,
        title: `Bannerni yangilash: ${existing.title}`,
        summary: `"${existing.title}" banneri holati/parametrlarini tahrirlash`,
        impactPreview: [
          `Banner ID: ${existing.id}`,
          `Eski holat: ${existing.status === 'ACTIVE' ? 'Faol' : 'O‘chiq'}`,
          ...Object.entries(updates).map(([k, v]) => `${k}: ${String(v)}`),
        ],
      };
    }

    case 'DELETE_BANNER': {
      const target = String(p.bannerId || p.query || p.title || '').trim();
      if (!target) return { valid: false, error: 'O‘chiriladigan banner ID yoki nomi kiritilishi shart' };
      const existing = findBannerByIdOrTitle(target);
      if (!existing) return { valid: false, error: `"${target}" bo‘yicha banner topilmadi` };

      const normalized = { bannerId: existing.id, bannerTitle: existing.title };
      return {
        valid: true,
        normalized,
        title: `Bannerni o‘chirish: ${existing.title}`,
        summary: `"${existing.title}" (${existing.id}) bannerini bosh sahifadan butunlay o‘chirish`,
        impactPreview: [
          `Banner: ${existing.title}`,
          `Joriy holat: ${existing.status === 'ACTIVE' ? 'Faol' : 'Qoralama (O‘chiq)'}`,
          `DIQQAT: O‘chirilgandan so‘ng tiklab bo‘lmaydi.`,
        ],
      };
    }

    case 'CREATE_FLASH_SALE': {
      const nameUz = String(p.nameUz || p.title || p.name || '').trim();
      if (!nameUz || nameUz.length < 2) {
        return { valid: false, error: 'Flash Sale nomi kiritilishi shart' };
      }
      const discountType = String(p.discountType || 'PERCENTAGE').toUpperCase() === 'FIXED_AMOUNT' ? 'FIXED_AMOUNT' : 'PERCENTAGE';
      const discountValue = Number(p.discountValue ?? 15);
      if (!isFinite(discountValue) || discountValue <= 0) {
        return { valid: false, error: 'Chegirma qiymati 0 dan katta bo‘lishi shart' };
      }
      if (discountType === 'PERCENTAGE' && discountValue > 50) {
        return { valid: false, error: 'Xavfsizlik chegarasi: Flash Sale chegirmasi 50% dan oshmasligi kerak' };
      }
      const durationHours = Math.min(720, Math.max(1, Math.round(Number(p.durationHours ?? 24))));
      let productIds: string[] = Array.isArray(p.productIds) ? p.productIds.map(String).filter(Boolean) : [];
      const matchedNames: string[] = [];
      if (p.productQuery && productIds.length === 0) {
        const q = String(p.productQuery).trim().toLowerCase();
        const found = db.getProducts(true).filter(
          (it) =>
            !it.is_deleted &&
            ((it.name_uz || '').toLowerCase().includes(q) || (it.barcode || '').trim() === q || it.id === p.productQuery)
        );
        productIds = found.slice(0, 25).map((it) => it.id);
        found.slice(0, 5).forEach((it) => matchedNames.push(it.name_uz || it.id));
      }
      const startAt = new Date().toISOString();
      const endAt = new Date(Date.now() + durationHours * 3600_000).toISOString();
      const normalized = {
        nameUz: nameUz.slice(0, 120),
        descriptionUz: String(p.descriptionUz || `SAHAR AI orqali yaratilgan Flash Sale (${durationHours} soat)`).trim().slice(0, 300),
        discountType,
        discountValue: Math.round(discountValue),
        durationHours,
        startAt,
        endAt,
        badgeTextUz: String(p.badgeTextUz || `⚡ -${Math.round(discountValue)}${discountType === 'PERCENTAGE' ? '%' : ' so‘m'}`).slice(0, 40),
        productIds,
        minOrderAmount: Math.max(0, Math.round(Number(p.minOrderAmount ?? 0))),
        usageLimit: Math.max(1, Math.round(Number(p.usageLimit ?? 100))),
        isActive: p.isActive !== false,
      };
      return {
        valid: true,
        normalized,
        title: `Flash Sale yaratish: ${normalized.nameUz}`,
        summary: `${normalized.nameUz} — -${normalized.discountValue}${discountType === 'PERCENTAGE' ? '%' : ' so‘m'}, ${durationHours} soat`,
        impactPreview: [
          `Aksiya: ${normalized.nameUz} (${normalized.badgeTextUz})`,
          `Muddat: ${durationHours} soat (${startAt.slice(0, 16).replace('T', ' ')} -> ${endAt.slice(0, 16).replace('T', ' ')})`,
          `Mahsulotlar soni: ${productIds.length > 0 ? `${productIds.length} ta${matchedNames.length ? ` (${matchedNames.join(', ')})` : ''}` : 'Barcha tovarlar / admin keyin tanlaydi'}`,
          `Holat: ${normalized.isActive ? 'Tasdiqlangach darhol faol' : 'Qoralama'}`,
        ],
      };
    }

    case 'SEND_TELEGRAM_BROADCAST': {
      const text = String(p.text || p.message || '').trim();
      if (text.length < 5) return { valid: false, error: 'Xabar matni kamida 5 ta belgidan iborat bo‘lishi kerak' };
      if (text.length > 3500) return { valid: false, error: 'Xabar matni 3500 belgidan oshmasligi kerak' };
      const rawImg = String(p.imageUrl || p.image || '').trim();
      const imageUrl = rawImg && /^https?:\/\//i.test(rawImg) ? rawImg : undefined;
      if (rawImg && !imageUrl) {
        return { valid: false, error: 'Telegram rasm havolasi faqat https:// yoki http:// bo‘lishi kerak' };
      }
      const rawAudience = String(p.audience || 'ALL').toUpperCase();
      const audience =
        rawAudience === 'VIP' || rawAudience === 'ACTIVE_30D' || rawAudience === 'INACTIVE_30D' || rawAudience === 'SINGLE_TEST'
          ? rawAudience
          : 'ALL';
      const testChatId = p.testChatId ? String(p.testChatId).trim() : undefined;
      if (audience === 'SINGLE_TEST' && (!testChatId || !/^-?\d{5,20}$/.test(testChatId))) {
        return { valid: false, error: 'Test yuborish uchun to‘g‘ri Telegram chat ID kiriting' };
      }
      const recipients = resolveBroadcastRecipients(audience, testChatId);
      if (recipients.length === 0) {
        return { valid: false, error: `Tanlangan auditoriyada (${audience}) Telegram ulangan mijozlar topilmadi.` };
      }
      const audienceLabel =
        audience === 'VIP'
          ? 'VIP mijozlar'
          : audience === 'ACTIVE_30D'
            ? 'Oxirgi 30 kunda faol mijozlar'
            : audience === 'INACTIVE_30D'
              ? '30+ kun xarid qilmagan mijozlar (Win-back)'
              : audience === 'SINGLE_TEST'
                ? `Test chat (${testChatId})`
                : 'Barcha Telegram mijozlar';

      const normalized = {
        text,
        imageUrl,
        audience,
        testChatId,
        recipientCount: recipients.length,
      };
      return {
        valid: true,
        normalized,
        title: `Telegram xabarnoma: ${audienceLabel} (${recipients.length} ta)`,
        summary: `"${text.slice(0, 70)}${text.length > 70 ? '...' : ''}" — ${recipients.length} ta mijozga yuborish`,
        impactPreview: [
          `Auditoriya: ${audienceLabel} (${recipients.length} ta qabul qiluvchi)`,
          ...(imageUrl ? [`Rasm: ${imageUrl}`] : []),
          `Matn ko‘rinishi: ${text.slice(0, 220)}${text.length > 220 ? '...' : ''}`,
          `DIQQAT: Tasdiqlangandan so‘ng @saharUz_bot orqali real xabar yuborish boshlanadi.`,
        ],
      };
    }

    case 'CREATE_BUNDLE': {
      const nameUz = String(p.nameUz || p.title || p.name || '').trim();
      if (!nameUz || nameUz.length < 2) return { valid: false, error: 'Kombo nomi kiritilishi shart' };
      const rawItems = Array.isArray(p.items) ? p.items : [];
      if (rawItems.length < 2) return { valid: false, error: 'Kombo uchun kamida 2 ta mahsulot kiritilishi shart' };

      const allProducts = db.getProducts(true).filter((it) => !it.is_deleted);
      const resolvedItems: Array<{ productId: string; productName: string; quantity: number; unitPrice: number }> = [];
      let originalTotal = 0;

      for (const raw of rawItems.slice(0, 15)) {
        const query = String(raw.productId || raw.query || raw.name || '').trim();
        const qty = Math.max(1, Math.round(Number(raw.quantity || 1)));
        if (!query) continue;
        const prod =
          db.getProductById(query) ||
          allProducts.find(
            (it) =>
              (it.name_uz || '').toLowerCase().includes(query.toLowerCase()) ||
              (it.name_ru || '').toLowerCase().includes(query.toLowerCase()) ||
              (it.barcode || '').trim() === query
          ) ||
          findMatchingProductsNormalized(query)[0];
        if (!prod) return { valid: false, error: `Kombo uchun "${query}" mahsuloti topilmadi` };
        const price = Math.round(Number(prod.price || 0));
        originalTotal += price * qty;
        resolvedItems.push({
          productId: prod.id,
          productName: prod.name_uz || prod.nameUz || prod.id,
          quantity: qty,
          unitPrice: price,
        });
      }
      if (resolvedItems.length < 2) return { valid: false, error: 'Kombo uchun kamida 2 ta haqiqiy mahsulot topilishi kerak' };

      const discountPercent = p.discountPercent !== undefined ? Math.min(50, Math.max(0, Number(p.discountPercent))) : 0;
      const explicitBundlePrice = p.bundlePrice !== undefined ? Math.round(Number(p.bundlePrice)) : 0;
      const pricingType = discountPercent > 0 && explicitBundlePrice <= 0 ? 'PERCENTAGE_DISCOUNT' : 'FIXED_PRICE';
      const bundlePrice =
        explicitBundlePrice > 0
          ? explicitBundlePrice
          : discountPercent > 0
            ? Math.round(originalTotal * (1 - discountPercent / 100))
            : originalTotal;
      if (bundlePrice <= 0) return { valid: false, error: 'Kombo narxi 0 dan katta bo‘lishi shart' };

      const discountValue = pricingType === 'PERCENTAGE_DISCOUNT' ? Math.round(discountPercent) : Math.max(0, originalTotal - bundlePrice);
      const normalized = {
        nameUz: nameUz.slice(0, 120),
        descriptionUz: String(p.descriptionUz || resolvedItems.map((i) => `${i.productName} x${i.quantity}`).join(' + ')).slice(0, 260),
        pricingType,
        bundlePrice,
        originalPriceTotal: originalTotal,
        discountValue,
        badgeUz: String(p.badgeUz || (pricingType === 'PERCENTAGE_DISCOUNT' ? `🎁 -${discountValue}% kombo` : '🎁 Maxsus kombo')).slice(0, 40),
        items: resolvedItems,
        status: String(p.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      };
      return {
        valid: true,
        normalized,
        title: `Yangi kombo yaratish: ${normalized.nameUz}`,
        summary: `${resolvedItems.length} ta mahsulot — ${bundlePrice.toLocaleString()} so‘m (asl narxi ${originalTotal.toLocaleString()} so‘m)`,
        impactPreview: [
          `Kombo: ${normalized.nameUz} (${normalized.badgeUz})`,
          `Tarkibi: ${resolvedItems.map((i) => `${i.productName} x${i.quantity}`).join(', ')}`,
          `Narx: ${bundlePrice.toLocaleString()} so‘m | Tejash: ${Math.max(0, originalTotal - bundlePrice).toLocaleString()} so‘m`,
        ],
      };
    }

    case 'CREATE_CATEGORY': {
      const nameUz = String(p.name_uz || p.nameUz || p.name || '').trim();
      if (nameUz.length < 2) return { valid: false, error: 'Kategoriya nomi kamida 2 ta belgidan iborat bo‘lishi shart' };
      const normalized = {
        name_uz: nameUz.slice(0, 80),
        name_ru: String(p.name_ru || p.nameRu || nameUz).trim().slice(0, 80),
        icon: String(p.icon || '📦').trim().slice(0, 8),
        description_uz: p.description_uz ? String(p.description_uz).trim().slice(0, 200) : undefined,
        is_active: p.is_active !== false,
      };
      return {
        valid: true,
        normalized,
        title: `Yangi kategoriya yaratish: ${normalized.icon} ${normalized.name_uz}`,
        summary: `Katalogga "${normalized.name_uz}" bo‘limini qo‘shish`,
        impactPreview: [
          `Nomi (UZ): ${normalized.name_uz} | (RU): ${normalized.name_ru}`,
          `Holat: ${normalized.is_active ? 'Faol' : 'Yashirin'}`,
        ],
      };
    }

    case 'UPDATE_CATEGORY': {
      const target = String(p.categoryId || p.query || '').trim();
      if (!target) return { valid: false, error: 'Kategoriya ID yoki nomi kiritilishi shart' };
      const cat =
        db.getCategoryById(target) ||
        db.getCategories(true).find(
          (c) =>
            (c.name_uz || c.nameUz || '').toLowerCase().includes(target.toLowerCase()) ||
            (c.name_ru || c.nameRu || '').toLowerCase().includes(target.toLowerCase())
        );
      if (!cat) return { valid: false, error: `"${target}" kategoriyasi topilmadi` };
      const updates: Record<string, any> = {};
      if (p.newNameUz || p.name_uz) {
        const nu = String(p.newNameUz || p.name_uz).trim().slice(0, 80);
        if (nu.length >= 2) {
          updates.name_uz = nu;
          updates.nameUz = nu;
        }
      }
      if (p.newNameRu || p.name_ru) {
        const nr = String(p.newNameRu || p.name_ru).trim().slice(0, 80);
        if (nr.length >= 2) {
          updates.name_ru = nr;
          updates.nameRu = nr;
        }
      }
      if (p.icon) updates.icon = String(p.icon).trim().slice(0, 8);
      if (p.is_active !== undefined) {
        updates.is_active = Boolean(p.is_active);
        updates.isActive = Boolean(p.is_active);
      }
      if (Object.keys(updates).length === 0) return { valid: false, error: 'Yangilanadigan maydon ko‘rsatilmagan' };
      const normalized = { categoryId: cat.id, categoryName: cat.name_uz || cat.nameUz || cat.id, updates };
      return {
        valid: true,
        normalized,
        title: `Kategoriyani tahrirlash: ${normalized.categoryName}`,
        summary: `"${normalized.categoryName}" bo‘limi parametrlarini yangilash`,
        impactPreview: Object.entries(updates).map(([k, v]) => `${k}: ${String(v)}`),
      };
    }

    case 'TOGGLE_PRODUCT_AVAILABILITY': {
      const target = String(p.productId || p.query || '').trim();
      if (!target) return { valid: false, error: 'Mahsulot ID yoki nomi kiritilishi shart' };
      const prod =
        db.getProductById(target) ||
        db.getProducts(true).find(
          (it) =>
            !it.is_deleted &&
            ((it.name_uz || '').toLowerCase().includes(target.toLowerCase()) || (it.barcode || '').trim() === target)
        ) ||
        findMatchingProductsNormalized(target)[0];
      if (!prod) return { valid: false, error: `"${target}" mahsuloti topilmadi` };
      const isAvailable = Boolean(p.isAvailable ?? p.is_available);
      const normalized = {
        productId: prod.id,
        productName: prod.name_uz || prod.nameUz || prod.id,
        oldAvailable: prod.is_available !== false,
        isAvailable,
        reason: String(p.reason || (isAvailable ? 'Sotuvga qaytarildi' : 'Vaqtincha yashirildi')).trim(),
      };
      return {
        valid: true,
        normalized,
        title: `${isAvailable ? 'Mahsulotni sotuvga chiqarish' : 'Mahsulotni yashirish'}: ${normalized.productName}`,
        summary: `"${normalized.productName}" — ${isAvailable ? 'Faol (ko‘rinadigan)' : 'Yashirin (sotuvdan olingan)'}`,
        impactPreview: [
          `Mahsulot: ${normalized.productName}`,
          `Eski holat: ${normalized.oldAvailable ? 'Sotuvda' : 'Yashirin'} -> Yangi: ${isAvailable ? 'Sotuvda' : 'Yashirin'}`,
          `Sabab: ${normalized.reason}`,
        ],
      };
    }

    case 'ASSIGN_COURIER': {
      const orderTarget = String(p.orderId || p.orderNumber || '').trim();
      const courierTarget = String(p.courierId || p.courierName || p.courierQuery || '').trim();
      if (!orderTarget) return { valid: false, error: 'Buyurtma ID yoki raqami kiritilishi shart' };
      if (!courierTarget) return { valid: false, error: 'Kuryer ID yoki ismi kiritilishi shart' };
      const order =
        db.getOrderById(orderTarget) ||
        db.getOrders().find((o) => String(o.order_number || o.id).toLowerCase().includes(orderTarget.toLowerCase()));
      if (!order) return { valid: false, error: `"${orderTarget}" buyurtmasi topilmadi` };
      const courier =
        db.getCourierById(courierTarget) ||
        db.getCouriers().find((c) => {
          const n = String((c as any).fullName || (c as any).name || (c as any).username || '').toLowerCase();
          return n.includes(courierTarget.toLowerCase()) || String((c as any).phoneNumber || '').includes(courierTarget);
        });
      if (!courier) return { valid: false, error: `"${courierTarget}" kuryeri topilmadi` };
      const cName = String((courier as any).fullName || (courier as any).name || (courier as any).username || courier.id);
      const normalized = {
        orderId: order.id,
        orderNumber: order.order_number || order.id,
        courierId: courier.id,
        courierName: cName,
      };
      return {
        valid: true,
        normalized,
        title: `Kuryer biriktirish: #${normalized.orderNumber} -> ${cName}`,
        summary: `#${normalized.orderNumber} buyurtmasini "${cName}" kuryeriga topshirish`,
        impactPreview: [
          `Buyurtma: #${normalized.orderNumber} (joriy holat: ${order.status})`,
          `Kuryer: ${cName}`,
          `Eslatma: Buyurtma statusi "Kuryerga berildi" ga yangilanadi.`,
        ],
      };
    }

    case 'UPDATE_DELIVERY_CONFIG': {
      const current = db.getDeliveryConfig();
      const updates: Record<string, number> = {};
      const numFields: Array<[string, string, number, number]> = [
        ['standardDeliveryFee', 'Standart yetkazib berish narxi', 0, 500000],
        ['expressDeliveryFee', 'Tezkor yetkazib berish narxi', 0, 500000],
        ['freeDeliveryThreshold', 'Bepul yetkazib berish chegarasi', 0, 5000000],
        ['minOrderAmount', 'Minimal buyurtma summasi', 0, 2000000],
        ['perKmFee', '1 km uchun tarif', 0, 100000],
        ['baseDeliveryFee', 'Bazaviy tarif', 0, 500000],
        ['maxDeliveryRadiusKm', 'Maks. yetkazib berish radiusi (km)', 1, 200],
      ];
      const preview: string[] = [];
      for (const [key, label, min, max] of numFields) {
        if (p[key] !== undefined && p[key] !== null && p[key] !== '') {
          const val = Math.round(Number(p[key]));
          if (!isFinite(val) || val < min || val > max) {
            return { valid: false, error: `${label} (${min}–${max}) oralig‘ida bo‘lishi kerak` };
          }
          updates[key] = val;
          preview.push(`${label}: ${Number((current as any)[key] ?? 0).toLocaleString()} -> ${val.toLocaleString()}`);
        }
      }
      if (Object.keys(updates).length === 0) {
        return { valid: false, error: 'Kamida bitta yetkazib berish sozlamasini kiriting' };
      }
      const normalized = { updates };
      return {
        valid: true,
        normalized,
        title: 'Yetkazib berish sozlamalarini yangilash',
        summary: preview.join(' | '),
        impactPreview: preview,
      };
    }

    case 'MODERATE_REVIEW': {
      const reviewId = String(p.reviewId || '').trim();
      if (!reviewId) return { valid: false, error: 'Sharh ID (reviewId) kiritilishi shart' };
      const rev = db.getReviewById(reviewId);
      if (!rev) return { valid: false, error: `"${reviewId}" ID li sharh topilmadi` };
      const rawStatus = p.status ? String(p.status).toUpperCase() : undefined;
      const status =
        rawStatus && ['PUBLISHED', 'HIDDEN', 'FLAGGED'].includes(rawStatus) ? rawStatus : undefined;
      const replyMessage = p.replyMessage ? String(p.replyMessage).trim().slice(0, 1000) : undefined;
      if (!status && !replyMessage) {
        return { valid: false, error: 'Status (PUBLISHED/HIDDEN/FLAGGED) yoki javob matnini kiriting' };
      }
      const normalized = {
        reviewId: rev.id,
        productName: rev.productName || 'Mahsulot',
        customerName: rev.customerName || 'Mijoz',
        rating: rev.rating,
        status,
        replyMessage,
      };
      return {
        valid: true,
        normalized,
        title: `Sharhni boshqarish: ${normalized.customerName} (${normalized.rating}⭐)`,
        summary: `${normalized.productName}${status ? ` — holat: ${status}` : ''}${replyMessage ? ' — javob yozish' : ''}`,
        impactPreview: [
          `Sharh: "${String(rev.comment || '').slice(0, 140)}"`,
          ...(status ? [`Yangi holat: ${rev.status} -> ${status}`] : []),
          ...(replyMessage ? [`Javob matni: "${replyMessage}"`] : []),
        ],
      };
    }

    case 'CONFIGURE_DAILY_BRIEFING': {
      const patch: Record<string, any> = {};
      if (p.enabled !== undefined) patch.enabled = Boolean(p.enabled);
      if (p.sendTelegram !== undefined) patch.sendTelegram = Boolean(p.sendTelegram);
      if (p.scheduleTimeHHMM) {
        const tm = String(p.scheduleTimeHHMM).trim();
        if (!/^\d{2}:\d{2}$/.test(tm)) {
          return { valid: false, error: 'Vaqt HH:MM formatida bo‘lishi kerak (masalan 09:00)' };
        }
        patch.scheduleTimeHHMM = tm;
      }
      if (Object.keys(patch).length === 0) {
        return { valid: false, error: 'Kamida bitta sozlama (enabled, sendTelegram, scheduleTimeHHMM) kiriting' };
      }
      const current = db.getAiBriefingConfig();
      const normalized = { patch };
      return {
        valid: true,
        normalized,
        title: 'Avtomatik Telegram brifing sozlamasi',
        summary: `Har kuni ${patch.scheduleTimeHHMM || current.scheduleTimeHHMM || '09:00'} da — ${(patch.enabled ?? current.enabled) ? 'Yoqilgan' : 'O‘chiq'}`,
        impactPreview: [
          `Holat: ${(patch.enabled ?? current.enabled) ? 'Faol' : 'O‘chiq'}`,
          `Telegramga yuborish: ${(patch.sendTelegram ?? current.sendTelegram) ? 'Ha' : 'Yo‘q'}`,
          `Vaqt (Toshkent): ${patch.scheduleTimeHHMM || current.scheduleTimeHHMM || '09:00'}`,
        ],
      };
    }

    case 'PAY_SUPPLIER_DEBT': {
      const target = String(p.supplierId || p.supplierName || p.query || '').trim();
      const amount = Math.round(Number(p.amount));
      if (!target) return { valid: false, error: 'Ta’minotchi ID yoki nomi kiritilishi shart' };
      if (!isFinite(amount) || amount <= 0) return { valid: false, error: 'To‘lov summasi 0 dan katta bo‘lishi shart' };

      const suppliers = db.getSuppliers();
      const supplier = suppliers.find(
        (s) =>
          s.id === target ||
          String(s.name || '').toLowerCase().includes(target.toLowerCase()) ||
          String((s as any).company || '').toLowerCase().includes(target.toLowerCase())
      );
      if (!supplier) return { valid: false, error: `"${target}" ta’minotchisi topilmadi` };
      const currentDebt = Math.round(Number(supplier.current_debt || 0));
      if (currentDebt <= 0) return { valid: false, error: `"${supplier.name}" ta’minotchisida hozircha qarz yo‘q.` };
      if (amount > currentDebt) {
        return { valid: false, error: `To‘lov summasi (${amount.toLocaleString()} so‘m) joriy qarzdan (${currentDebt.toLocaleString()} so‘m) oshmasligi kerak` };
      }
      const rawSrc = String(p.sourceType || 'TODAY_CASH').toUpperCase();
      const allowedSrc = ['TODAY_CASH', 'TODAY_SALES', 'BANK_TRANSFER', 'CLICK', 'HUMO', 'UZCARD', 'TERMINAL', 'OTHER'];
      const sourceType = allowedSrc.includes(rawSrc) ? rawSrc : 'TODAY_CASH';
      const normalized = {
        supplierId: supplier.id,
        supplierName: supplier.name,
        amount,
        sourceType,
        currentDebt,
        remainingAfter: currentDebt - amount,
        note: String(p.note || 'SAHAR AI orqali ta’minotchi qarzi to‘lovi').trim().slice(0, 240),
      };
      return {
        valid: true,
        normalized,
        title: `Ta’minotchi qarzini to‘lash: ${supplier.name}`,
        summary: `${amount.toLocaleString()} so‘m (${sourceType}) — qolgan qarz: ${normalized.remainingAfter.toLocaleString()} so‘m`,
        impactPreview: [
          `Ta’minotchi: ${supplier.name}`,
          `Joriy qarz: ${currentDebt.toLocaleString()} so‘m -> To‘lov: ${amount.toLocaleString()} so‘m`,
          `To‘lovdan keyingi qarz: ${normalized.remainingAfter.toLocaleString()} so‘m`,
          `Manba: ${sourceType} | Izoh: ${normalized.note}`,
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

    case 'FIND_PRODUCT_IMAGE_SUGGESTIONS': {
      const productQuery = String(p.productId || p.productName || p.barcode || '').trim();
      const customQuery = p.customQuery ? String(p.customQuery).trim() : undefined;
      if (!productQuery) return { valid: false, error: 'Mahsulot ID, nomi yoki shtrix-kodi ko‘rsatilishi shart' };
      const prod =
        db.getProductById(productQuery) ||
        db.getProducts(false).find((item) => item.barcode === productQuery) ||
        findMatchingProductsNormalized(productQuery)[0];
      if (!prod) return { valid: false, error: `"${productQuery}" bo‘yicha mahsulot topilmadi` };

      const normalized = {
        productId: prod.id,
        productName: prod.name_uz || prod.nameUz || productQuery,
        barcode: prod.barcode || '',
        customQuery,
      };
      return {
        valid: true,
        normalized,
        title: `Rasm qidirish: ${normalized.productName}`,
        summary: `"${normalized.productName}" uchun bepul rasm takliflari qidiriladi (tasdiqlash navbatiga tushadi)`,
        impactPreview: [
          `Mahsulot: ${normalized.productName}`,
          ...(normalized.barcode ? [`Shtrix-kod: ${normalized.barcode}`] : []),
          ...(customQuery ? [`Qidiruv so‘rovi: ${customQuery}`] : []),
          'Topilgan rasmlar avtomatik qo‘yilmaydi — "Rasm tasdiqlash" bo‘limiga taklif sifatida tushadi',
        ],
      };
    }

    case 'UPDATE_CASHBACK_SETTINGS': {
      const current = db.getCashbackSettings();
      const patch: Record<string, any> = {};
      if (p.isEnabled !== undefined) patch.isEnabled = Boolean(p.isEnabled);
      for (const k of ['defaultEarnPercent', 'goldEarnPercent', 'silverEarnPercent', 'bronzeEarnPercent', 'maxRedeemPercentPerOrder']) {
        if (p[k] !== undefined) {
          const val = Number(p[k]);
          if (!isFinite(val) || val < 0 || val > 100) {
            return { valid: false, error: `${k} 0 dan 100 gacha bo‘lishi kerak` };
          }
          patch[k] = val;
        }
      }
      for (const k of ['minRedeemPoints', 'minPurchaseAmountForEarn', 'expirationDays']) {
        if (p[k] !== undefined) {
          const val = Math.max(0, Math.round(Number(p[k])));
          if (!isFinite(val)) return { valid: false, error: `${k} noto‘g‘ri son` };
          patch[k] = val;
        }
      }
      if (Object.keys(patch).length === 0) {
        return { valid: false, error: 'O‘zgartiriladigan kamida bitta keshbek parametri kiritilishi shart' };
      }
      const impact = Object.entries(patch).map(([k, v]) => `${k}: ${String((current as any)[k])} → ${String(v)}`);
      return {
        valid: true,
        normalized: patch,
        title: 'Cashback sozlamalarini yangilash',
        summary: `Cashback tizimining ${Object.keys(patch).length} ta parametri yangilanadi`,
        impactPreview: impact,
      };
    }

    case 'UPDATE_REFERRAL_SETTINGS': {
      const current = db.getReferralSettings();
      const patch: Record<string, any> = {};
      if (p.isActive !== undefined) patch.isActive = Boolean(p.isActive);
      for (const k of ['referrerBonusAmount', 'referredBonusAmount', 'minQualifyingOrderAmount']) {
        if (p[k] !== undefined) {
          const val = Math.round(Number(p[k]));
          if (!isFinite(val) || val < 0 || val > 1000000) {
            return { valid: false, error: `${k} 0 dan 1 000 000 so‘mgacha bo‘lishi kerak` };
          }
          patch[k] = val;
        }
      }
      if (Object.keys(patch).length === 0) {
        return { valid: false, error: 'O‘zgartiriladigan kamida bitta referal parametri kiritilishi shart' };
      }
      const impact = Object.entries(patch).map(([k, v]) => `${k}: ${String((current as any)[k])} → ${String(v)}`);
      return {
        valid: true,
        normalized: patch,
        title: 'Referal sozlamalarini yangilash',
        summary: `Referal dasturining ${Object.keys(patch).length} ta parametri yangilanadi`,
        impactPreview: impact,
      };
    }

    case 'CREATE_SYSTEM_BACKUP': {
      const typeRaw = String(p.type || 'MANUAL').toUpperCase();
      const backupType = typeRaw === 'DAILY' || typeRaw === 'WEEKLY' ? typeRaw : 'MANUAL';
      const note = String(p.note || 'SAHAR AI orqali qo‘lda zaxira nusxa').trim();
      const existing = backupService.getBackupsList();
      const lastBackup = existing[0]?.createdAt || 'hali olinmagan';
      return {
        valid: true,
        normalized: { type: backupType, note },
        title: `Tizim zaxira nusxasi (${backupType})`,
        summary: `Ma’lumotlar bazasining to‘liq zaxira nusxasi yaratiladi`,
        impactPreview: [
          `Tur: ${backupType}`,
          `Oxirgi nusxa: ${lastBackup}`,
          `Mavjud nusxalar soni: ${existing.length} ta`,
          `Izoh: ${note}`,
        ],
      };
    }

    case 'SEND_DIRECT_TELEGRAM_MESSAGE': {
      const targetQuery = String(p.customerId || p.customerName || p.phone || p.chatId || '').trim();
      const text = String(p.text || p.message || '').trim();
      if (!targetQuery) return { valid: false, error: 'Mijoz ID, ismi, telefoni yoki Telegram chat ID kiritilishi shart' };
      if (!text || text.length < 2) return { valid: false, error: 'Xabar matni bo‘sh bo‘lishi mumkin emas' };
      if (text.length > 2000) return { valid: false, error: 'Xabar matni 2000 belgidan oshmasligi kerak' };

      const customers = db.getCustomers();
      const customer =
        db.getCustomerById(targetQuery) ||
        db.getCustomerByPhone(targetQuery) ||
        customers.find((c: any) => String(c.telegram_id || c.telegramId || '') === targetQuery) ||
        customers.find((c: any) => String(c.name || '').toLowerCase().includes(targetQuery.toLowerCase()));

      const directChatId = String(
        p.chatId || (customer as any)?.telegram_id || (customer as any)?.telegramId || (/^\d{6,15}$/.test(targetQuery) ? targetQuery : '')
      ).trim();

      if (!directChatId) {
        return {
          valid: false,
          error: customer
            ? `"${customer.name}" mijozining Telegram ID si topilmadi (botga ulanmagan).`
            : `"${targetQuery}" bo‘yicha Telegram ID ga ega mijoz topilmadi.`,
        };
      }

      const recipientName = customer?.name || `Chat ${directChatId}`;
      const normalized = {
        customerId: customer?.id,
        customerName: recipientName,
        chatId: directChatId,
        text,
      };
      return {
        valid: true,
        normalized,
        title: `Shaxsiy Telegram xabar: ${recipientName}`,
        summary: `"${recipientName}" ga shaxsiy Telegram xabar yuboriladi`,
        impactPreview: [
          `Qabul qiluvchi: ${recipientName} (ID: ${directChatId})`,
          `Matn: ${text.slice(0, 140)}${text.length > 140 ? '…' : ''}`,
        ],
      };
    }

    case 'UPDATE_STORE_SETTINGS': {
      const current = db.getSystemSettings();
      const patch: Record<string, any> = {};
      const allowedStrings = ['store_name', 'slogan', 'support_phone', 'store_address', 'delivery_working_hours', 'working_hours'];
      for (const k of allowedStrings) {
        if (p[k] !== undefined && p[k] !== null) {
          patch[k] = String(p[k]).trim().slice(0, 200);
        }
      }
      if (p.store_closed_for_maintenance !== undefined) {
        patch.store_closed_for_maintenance = Boolean(p.store_closed_for_maintenance);
      }
      if (Object.keys(patch).length === 0) {
        return { valid: false, error: 'O‘zgartiriladigan kamida bitta xavfsiz do‘kon sozlamasi (store_name, slogan, support_phone, store_address, delivery_working_hours, working_hours, store_closed_for_maintenance) kiritilishi shart' };
      }
      return {
        valid: true,
        normalized: patch,
        title: 'Do‘kon asosiy sozlamalarini yangilash',
        summary: `Do‘konning ${Object.keys(patch).length} ta asosiy sozlamasi yangilanadi`,
        impactPreview: Object.entries(patch).map(([k, v]) => `${k}: ${String((current as any)?.[k] ?? '—')} → ${String(v)}`),
      };
    }

    case 'TRIGGER_PRINT_JOB': {
      const jobTypeRaw = String(p.jobType || 'TEST_PRINT').toUpperCase();
      const jobType =
        jobTypeRaw === 'ONLINE_ORDER' || jobTypeRaw === 'POS_SALE' ? jobTypeRaw : 'TEST_PRINT';
      const targetId = String(p.orderId || p.saleId || p.targetId || '').trim();
      const printerName = p.printerName ? String(p.printerName).trim() : undefined;
      if ((jobType === 'ONLINE_ORDER' || jobType === 'POS_SALE') && !targetId) {
        return { valid: false, error: 'Chop etish uchun buyurtma yoki chek ID kiritilishi shart' };
      }
      return {
        valid: true,
        normalized: { jobType, targetId: targetId || undefined, printerName },
        title: `Chop etish buyrug‘i: ${jobType}`,
        summary:
          jobType === 'TEST_PRINT'
            ? `Printerni tekshirish uchun test cheki chiqariladi`
            : `${jobType === 'ONLINE_ORDER' ? 'Buyurtma' : 'POS cheki'} #${targetId} printerga yuboriladi`,
        impactPreview: [
          `Vazifa turi: ${jobType}`,
          ...(targetId ? [`ID: ${targetId}`] : []),
          ...(printerName ? [`Printer: ${printerName}`] : []),
        ],
      };
    }

    case 'UPDATE_STAFF_STATUS': {
      const staffType = String(p.staffType || '').toUpperCase() === 'COURIER' ? 'COURIER' : 'POS_EMPLOYEE';
      const staffQuery = String(p.staffId || p.name || p.phone || '').trim();
      const targetStatus = String(p.targetStatus || '').toUpperCase().trim();
      if (!staffQuery) return { valid: false, error: 'Xodim yoki kuryer ID, ismi yoki telefoni kiritilishi shart' };

      if (staffType === 'COURIER') {
        const allowed = ['ONLINE', 'AVAILABLE', 'OFFLINE', 'SUSPENDED'];
        if (!allowed.includes(targetStatus)) {
          return { valid: false, error: `Kuryer holati faqat: ${allowed.join(', ')}` };
        }
        const courier =
          db.getCourierById(staffQuery) ||
          db.getCouriers().find((c) => String(c.fullName || '').toLowerCase().includes(staffQuery.toLowerCase()) || String(c.phone || '').includes(staffQuery));
        if (!courier) return { valid: false, error: `"${staffQuery}" bo‘yicha kuryer topilmadi` };
        return {
          valid: true,
          normalized: {
            staffType: 'COURIER',
            staffId: courier.id,
            staffName: courier.fullName,
            oldStatus: courier.status,
            targetStatus,
          },
          title: `Kuryer holatini o‘zgartirish: ${courier.fullName}`,
          summary: `${courier.fullName}: ${courier.status} → ${targetStatus}`,
          impactPreview: [`Kuryer: ${courier.fullName}`, `Holat: ${courier.status} → ${targetStatus}`],
        };
      }

      const allowedEmp = ['ACTIVE', 'INACTIVE', 'BLOCKED'];
      if (!allowedEmp.includes(targetStatus)) {
        return { valid: false, error: `Xodim holati faqat: ${allowedEmp.join(', ')}` };
      }
      const emp = db.getPosEmployees().find(
        (e) =>
          e.employee_id === staffQuery ||
          String(e.full_name || '').toLowerCase().includes(staffQuery.toLowerCase()) ||
          String(e.phone_number || '').includes(staffQuery)
      );
      if (!emp) return { valid: false, error: `"${staffQuery}" bo‘yicha POS xodim topilmadi` };
      return {
        valid: true,
        normalized: {
          staffType: 'POS_EMPLOYEE',
          staffId: emp.employee_id,
          staffName: emp.full_name,
          oldStatus: emp.status,
          targetStatus,
        },
        title: `Xodim holatini o‘zgartirish: ${emp.full_name}`,
        summary: `${emp.full_name}: ${emp.status} → ${targetStatus}`,
        impactPreview: [
          `Xodim: ${emp.full_name} (${emp.role})`,
          `Holat: ${emp.status} → ${targetStatus}`,
          ...(targetStatus !== 'ACTIVE' ? ['Barcha faol POS sessiyalari yopiladi'] : []),
        ],
      };
    }

    case 'CLEANUP_TEST_DATA': {
      const analysis = analyzeTestData();
      const total =
        (analysis.testOrderIds?.size || 0) +
        (analysis.testOfflineSaleIds?.size || 0) +
        (analysis.testCustomerIds?.size || 0) +
        (analysis.testCourierIds?.size || 0) +
        (analysis.testSupportTicketIds?.size || 0);
      if (total === 0) {
        return { valid: false, error: 'Tozalanadigan test ma’lumotlari topilmadi — baza toza.' };
      }
      return {
        valid: true,
        normalized: {
          testOrders: analysis.testOrderIds.size,
          testOfflineSales: analysis.testOfflineSaleIds.size,
          testCustomers: analysis.testCustomerIds.size,
          testCouriers: analysis.testCourierIds.size,
          testTickets: analysis.testSupportTicketIds.size,
          totalCandidates: total,
        },
        title: `Test ma’lumotlarini tozalash (${total} ta yozuv)`,
        summary: `Avval to‘liq backup olinadi, so‘ng ${total} ta test yozuv xavfsiz o‘chiriladi`,
        impactPreview: [
          `Test buyurtmalar: ${analysis.testOrderIds.size} ta`,
          `Test POS savdolar: ${analysis.testOfflineSaleIds.size} ta`,
          `Test mijozlar: ${analysis.testCustomerIds.size} ta`,
          `Test kuryerlar: ${analysis.testCourierIds.size} ta`,
          'O‘chirishdan oldin avtomatik to‘liq backup yaratiladi',
        ],
      };
    }

    case 'SAVE_BUSINESS_RULE': {
      const title = String(p.title || '').trim().slice(0, 120);
      const content = String(p.content || p.rule || '').trim().slice(0, 1500);
      const category = String(p.category || 'BUSINESS_POLICY').trim();
      if (!title || title.length < 3) return { valid: false, error: 'Qoida sarlavhasi kamida 3 belgi bo‘lishi kerak' };
      if (!content || content.length < 5) return { valid: false, error: 'Qoida matni kamida 5 belgi bo‘lishi kerak' };
      return {
        valid: true,
        normalized: { title, content, category },
        title: `Doimiy qoida saqlash: ${title}`,
        summary: `AI xotirasiga yangi biznes qoidasi qo‘shiladi`,
        impactPreview: [
          `Sarlavha: ${title}`,
          `Toifa: ${category}`,
          `Qoida: ${content.slice(0, 140)}${content.length > 140 ? '…' : ''}`,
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

      if (action.actionType === 'SEND_TELEGRAM_BROADCAST') {
        const recipients = resolveBroadcastRecipients(finalPayload.audience, finalPayload.testChatId);
        void dispatchTelegramBroadcastAsync({
          actionId: action.id,
          actorId: approverId,
          actorName: approverName,
          actorRole: approverRole,
          text: finalPayload.text,
          imageUrl: finalPayload.imageUrl,
          recipients,
        });
      }

      if (action.actionType === 'FIND_PRODUCT_IMAGE_SUGGESTIONS') {
        void productImageFinderService
          .findAndProcessProductImages(finalPayload.productId, {
            customQuery: finalPayload.customQuery || undefined,
            forceRefresh: true,
          })
          .then((res) => {
            db.insertAiAuditLog({
              eventType: 'ACTION_EXECUTED',
              actorId: approverId,
              actorName: approverName,
              actorRole: approverRole,
              actionRequestId: action.id,
              details: `Rasm qidirish yakunlandi (${finalPayload.productName}): ${res.suggestions.length} ta taklif topildi.`,
            });
          })
          .catch((err) => {
            db.insertAiAuditLog({
              eventType: 'ACTION_FAILED',
              actorId: approverId,
              actorName: approverName,
              actorRole: approverRole,
              actionRequestId: action.id,
              details: `Rasm qidirish xatosi (${finalPayload.productName}): ${err?.message || String(err)}`,
            });
          });
      }

      if (action.actionType === 'SEND_DIRECT_TELEGRAM_MESSAGE') {
        void dispatchTelegramBroadcastAsync({
          actionId: action.id,
          actorId: approverId,
          actorName: approverName,
          actorRole: approverRole,
          text: finalPayload.text,
          recipients: [{ chatId: finalPayload.chatId, name: finalPayload.customerName || finalPayload.chatId }],
        });
      }

      if (action.actionType === 'TRIGGER_PRINT_JOB') {
        void (async () => {
          try {
            if (finalPayload.jobType === 'ONLINE_ORDER') {
              const order = db.getOrderById(finalPayload.targetId);
              if (order) await autoPrintService.triggerOnlineOrderPrint(order, { force: true, requestedBy: approverName });
            } else if (finalPayload.jobType === 'POS_SALE') {
              const sale = (db.getOfflineSales?.() || []).find((s: any) => s.id === finalPayload.targetId || s.receiptNumber === finalPayload.targetId);
              if (sale) await autoPrintService.triggerPosSalePrint(sale, { force: true });
            } else {
              autoPrintService.triggerTestPrint(finalPayload.printerName);
            }
          } catch (err: any) {
            db.insertAiAuditLog({
              eventType: 'ACTION_FAILED',
              actorId: approverId,
              actorName: approverName,
              actorRole: approverRole,
              actionRequestId: action.id,
              details: `Print xatosi: ${err?.message || String(err)}`,
            });
          }
        })();
      }

      if (action.actionType === 'CLEANUP_TEST_DATA') {
        void executeConfirmedTestDataCleanup({ actor: approverName })
          .then((res) => {
            db.insertAiAuditLog({
              eventType: 'ACTION_EXECUTED',
              actorId: approverId,
              actorName: approverName,
              actorRole: approverRole,
              actionRequestId: action.id,
              details: `Test ma’lumotlari tozalandi. Backup: ${res.backupPath}`,
            });
          })
          .catch((err: any) => {
            db.insertAiAuditLog({
              eventType: 'ACTION_FAILED',
              actorId: approverId,
              actorName: approverName,
              actorRole: approverRole,
              actionRequestId: action.id,
              details: `Cleanup xatosi: ${err?.message || String(err)}`,
            });
          });
      }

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

    case 'CREATE_BANNER': {
      const created = db.insertBanner({
        title: payload.title,
        subtitle: payload.subtitle,
        image: payload.image,
        button_text: payload.button_text,
        discount_label: payload.discount_label,
        target_type: payload.target_type,
        target_id: payload.target_id,
        target_url: payload.target_url,
        display_order: db.getBanners().length,
        status: payload.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
        branch_ids: Array.isArray(payload.branch_ids) ? payload.branch_ids : [],
      });
      return {
        bannerId: created.id,
        title: created.title,
        status: created.status,
        target_type: created.target_type,
      };
    }

    case 'UPDATE_BANNER': {
      const updated = db.updateBanner(payload.bannerId, payload.updates);
      if (!updated) throw new Error('Banner topilmadi yoki yangilanmadi');
      return {
        bannerId: updated.id,
        title: updated.title,
        status: updated.status,
        updatedFields: Object.keys(payload.updates || {}),
      };
    }

    case 'DELETE_BANNER': {
      const deleted = db.deleteBanner(payload.bannerId);
      if (!deleted) throw new Error('Banner topilmadi yoki allaqachon o‘chirilgan');
      return {
        bannerId: deleted.id,
        title: deleted.title,
        deleted: true,
      };
    }

    case 'CREATE_FLASH_SALE': {
      const promo = db.insertPromotion({
        nameUz: payload.nameUz,
        nameRu: payload.nameUz,
        descriptionUz: payload.descriptionUz,
        descriptionRu: payload.descriptionUz,
        type: 'FLASH_SALE',
        status: payload.isActive ? 'ACTIVE' : 'PAUSED',
        discountType: payload.discountType,
        discountValue: payload.discountValue,
        productIds: payload.productIds || [],
        badgeTextUz: payload.badgeTextUz,
        badgeTextRu: payload.badgeTextUz,
        startAt: payload.startAt,
        endAt: payload.endAt,
        usageLimit: payload.usageLimit || 100,
        minOrderAmount: payload.minOrderAmount || 0,
        isActive: Boolean(payload.isActive),
        createdBy: `${actorName} (SAHAR AI)`,
      });
      return {
        promotionId: promo.id,
        nameUz: promo.nameUz,
        discountValue: promo.discountValue,
        discountType: promo.discountType,
        endAt: promo.endAt,
        isActive: promo.isActive,
      };
    }

    case 'SEND_TELEGRAM_BROADCAST': {
      const recipients = resolveBroadcastRecipients(payload.audience, payload.testChatId);
      return {
        deliveryStatus: 'DISPATCHING',
        audience: payload.audience,
        total: recipients.length,
        queuedAt: new Date().toISOString(),
      };
    }

    case 'CREATE_BUNDLE': {
      const bundle = db.insertProductBundle({
        nameUz: payload.nameUz,
        nameRu: payload.nameUz,
        descriptionUz: payload.descriptionUz,
        descriptionRu: payload.descriptionUz,
        pricingType: payload.pricingType,
        bundlePrice: payload.bundlePrice,
        originalPriceTotal: payload.originalPriceTotal,
        discountValue: payload.discountValue,
        badgeUz: payload.badgeUz,
        badgeRu: payload.badgeUz,
        status: payload.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
        items: (payload.items || []).map((it: any) => ({
          productId: it.productId,
          quantity: it.quantity,
          priceSnapshot: it.unitPrice,
        })),
        createdBy: `${actorName} (SAHAR AI)`,
      });
      return { bundleId: bundle.id, nameUz: bundle.nameUz, bundlePrice: bundle.bundlePrice, status: bundle.status };
    }

    case 'CREATE_CATEGORY': {
      const cat = db.insertCategory(payload);
      return { categoryId: cat.id, name_uz: cat.name_uz, icon: cat.icon };
    }

    case 'UPDATE_CATEGORY': {
      const updated = db.updateCategory(payload.categoryId, payload.updates);
      if (!updated) throw new Error('Kategoriya topilmadi');
      return { categoryId: updated.id, name_uz: updated.name_uz, is_active: updated.is_active };
    }

    case 'TOGGLE_PRODUCT_AVAILABILITY': {
      const updated = db.updateProduct(payload.productId, {
        is_available: payload.isAvailable,
        in_stock: payload.isAvailable,
      } as any);
      if (!updated) throw new Error('Mahsulot topilmadi');
      return { productId: updated.id, name: updated.name_uz, is_available: updated.is_available };
    }

    case 'ASSIGN_COURIER': {
      const res = db.assignCourierToOrder(payload.orderId, payload.courierId, {
        id: approverContext?.userId || 'sahar-ai',
        name: actorName,
        role: approverContext?.userRole || 'admin',
      });
      if (!res.success) throw new Error(res.error || 'Kuryer biriktirilmadi');
      return { orderId: payload.orderId, courierId: payload.courierId, courierName: payload.courierName, status: res.order?.status };
    }

    case 'UPDATE_DELIVERY_CONFIG': {
      const updated = db.updateDeliveryConfig(payload.updates);
      return {
        standardDeliveryFee: updated.standardDeliveryFee,
        expressDeliveryFee: updated.expressDeliveryFee,
        freeDeliveryThreshold: updated.freeDeliveryThreshold,
        minOrderAmount: updated.minOrderAmount,
      };
    }

    case 'MODERATE_REVIEW': {
      const patch: Record<string, any> = {};
      if (payload.status) patch.status = payload.status;
      if (payload.replyMessage) {
        patch.adminResponse = {
          message: payload.replyMessage,
          respondedAt: new Date().toISOString(),
          adminName: actorName,
        };
      }
      const updated = db.updateReview(payload.reviewId, patch);
      if (!updated) throw new Error('Sharh topilmadi');
      return { reviewId: updated.id, status: updated.status, responded: Boolean(payload.replyMessage) };
    }

    case 'CONFIGURE_DAILY_BRIEFING': {
      const updated = db.updateAiBriefingConfig(payload.patch, actorName);
      return {
        enabled: updated.enabled,
        sendTelegram: updated.sendTelegram,
        scheduleTimeHHMM: updated.scheduleTimeHHMM,
      };
    }

    case 'PAY_SUPPLIER_DEBT': {
      const res = db.paySupplierDebt({
        supplierId: payload.supplierId,
        amount: payload.amount,
        sourceType: payload.sourceType as any,
        note: payload.note,
        cashier: actorName,
      });
      return {
        paymentId: res.payment.id,
        supplierName: res.supplier.name,
        paidAmount: payload.amount,
        remainingDebt: res.supplier.current_debt,
      };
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

    case 'FIND_PRODUCT_IMAGE_SUGGESTIONS': {
      return {
        productId: payload.productId,
        productName: payload.productName,
        status: 'SEARCH_QUEUED',
        message: 'Rasm qidirish fonda boshlandi. Topilgan variantlar "Rasm tasdiqlash" bo‘limida ko‘rinadi.',
      };
    }

    case 'UPDATE_CASHBACK_SETTINGS': {
      const updated = db.updateCashbackSettings(payload, actorName);
      return {
        isEnabled: updated.isEnabled,
        defaultEarnPercent: updated.defaultEarnPercent,
        goldEarnPercent: updated.goldEarnPercent,
        silverEarnPercent: updated.silverEarnPercent,
        bronzeEarnPercent: updated.bronzeEarnPercent,
        maxRedeemPercentPerOrder: updated.maxRedeemPercentPerOrder,
        minRedeemPoints: updated.minRedeemPoints,
        expirationDays: updated.expirationDays,
      };
    }

    case 'UPDATE_REFERRAL_SETTINGS': {
      const updated = db.updateReferralSettings(payload, actorName, 'SAHAR AI orqali yangilandi');
      return {
        isActive: updated.isActive,
        referrerBonusAmount: updated.referrerBonusAmount,
        referredBonusAmount: updated.referredBonusAmount,
        minQualifyingOrderAmount: updated.minQualifyingOrderAmount,
      };
    }

    case 'CREATE_SYSTEM_BACKUP': {
      const created = backupService.createBackup(payload.type || 'MANUAL');
      if (!created) {
        throw new Error('Zaxira nusxa yaratishda xatolik yuz berdi');
      }
      return {
        backupId: created.filename,
        filename: created.filename,
        sizeBytes: created.sizeBytes,
        type: created.type,
        timestamp: created.createdAt,
      };
    }

    case 'SEND_DIRECT_TELEGRAM_MESSAGE': {
      return {
        customerName: payload.customerName,
        chatId: payload.chatId,
        status: botService.getBotToken() ? 'SENDING' : 'PREVIEW_MODE',
        message: botService.getBotToken()
          ? `"${payload.customerName}" ga xabar yuborilmoqda.`
          : 'Telegram bot token sozlanmagan (preview rejimida qayd etildi).',
      };
    }

    case 'UPDATE_STORE_SETTINGS': {
      const updated = db.updateSystemSettings(payload);
      return {
        store_name: updated.store_name,
        slogan: updated.slogan,
        support_phone: updated.support_phone,
        store_address: updated.store_address,
        delivery_working_hours: updated.delivery_working_hours,
        working_hours: (updated as any).working_hours,
        store_closed_for_maintenance: (updated as any).store_closed_for_maintenance,
      };
    }

    case 'TRIGGER_PRINT_JOB': {
      return {
        jobType: payload.jobType,
        targetId: payload.targetId,
        status: 'QUEUED',
        message: 'Chop etish vazifasi printer navbatiga yuborildi.',
      };
    }

    case 'UPDATE_STAFF_STATUS': {
      if (payload.staffType === 'COURIER') {
        const ok = db.updateCourierStatus(payload.staffId, payload.targetStatus as any);
        if (!ok) throw new Error('Kuryer holatini yangilab bo‘lmadi');
        return { staffType: 'COURIER', staffName: payload.staffName, newStatus: payload.targetStatus };
      }
      const emp = db.getPosEmployees().find((e) => e.employee_id === payload.staffId);
      if (!emp) throw new Error('POS xodim topilmadi');
      emp.status = payload.targetStatus;
      emp.updated_at = new Date().toISOString();
      db.upsertPosEmployee(emp);
      if (payload.targetStatus !== 'ACTIVE') {
        revokeAllSessionsForEmployee(emp.employee_id, `status_changed_to_${payload.targetStatus}`);
      }
      return { staffType: 'POS_EMPLOYEE', staffName: payload.staffName, newStatus: payload.targetStatus };
    }

    case 'CLEANUP_TEST_DATA': {
      return {
        totalCandidates: payload.totalCandidates,
        status: 'CLEANUP_STARTED',
        message: 'Avtomatik backup olinib, test ma’lumotlarini tozalash fonda boshlandi.',
      };
    }

    case 'SAVE_BUSINESS_RULE': {
      const now = new Date().toISOString();
      const id = `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const saved = db.upsertAiKnowledgeItem({
        id,
        knowledgeKey: `admin_rule_${id}`,
        title: payload.title,
        content: payload.content,
        category: payload.category || 'BUSINESS_POLICY',
        memoryLayer: 'POLICY',
        tags: ['admin-rule', 'sahar-ai'],
        entityType: 'POLICY',
        confidenceScore: 1,
        importanceScore: 0.95,
        verificationStatus: 'VERIFIED',
        version: 1,
        isPermanent: true,
        validFrom: now,
        validUntil: null,
        isActive: true,
        archived: false,
        isSystem: false,
        visibilityScope: 'ADMIN',
        sourceType: 'ADMIN_CHAT',
        createdById: 'sahar-ai',
        createdByName: actorName,
        createdByRole: 'admin',
        updatedById: 'sahar-ai',
        updatedByName: actorName,
        usageCount: 0,
        createdAt: now,
        updatedAt: now,
      } as any);
      return { id: saved.id, title: saved.title, category: saved.category };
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
