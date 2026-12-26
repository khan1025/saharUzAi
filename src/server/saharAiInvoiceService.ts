import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../services/database';
import { processImageForOcr } from './ocrImageProcessor';
import { getTashkentDateString } from '../utils/tashkentDate';
import type { InboundReceiptItem, Product, Supplier } from '../types';
import type {
  AiSmartDocumentRecord,
  ChatAttachmentPayload,
  SmartDocumentCategory,
  SmartInvoiceCandidateMatch,
  SmartInvoiceEditHistoryEntry,
  SmartInvoiceLineItem,
  SmartInvoiceRecord,
  UserAuthContext,
} from './saharAiTypes';

const SUPPORTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

const SMART_INVOICE_OCR_PROMPT = `Siz O'zbekistondagi supermarket va omborxona nakladnoylari, hisob-fakturalar (schyot-faktura), TTN va kirim hujjatlarini tahlil qiluvchi professional AI OCR dvigateli siz.

VAZIFA:
Yuborilgan rasm yoki ko'p sahifali PDF hujjatdan barcha sahifalardagi rekvizitlar va tovar qatorlarini aniq JSON formatida ajratib oling.

TALAB QILINADIGAN MAYDONLAR:
1. Hujjat rekvizitlari:
   - invoiceNumber (hujjat raqami, masalan "№25358" yoki "INV-104")
   - invoiceDate ("YYYY-MM-DD" formatda)
   - supplierName (yetkazib beruvchi nomi)
   - supplierInn (INN / STIR, agar ko'rsatilgan bo'lsa)
   - currency (odatda "UZS")
   - discountTotal (hujjat bo'yicha umumiy chegirma summasi, bo'lmasa 0)
   - taxTotal (QQS / soliq summasi, bo'lmasa 0)
   - statedGrandTotal (hujjatda ko'rsatilgan yakuniy summa)
   - detectedPaymentMethod ("PER" | "KAS" | "KLIK" | "QARZ" | "UY" | null)

2. Har bir mahsulot qatori (lines[]):
   - name (mahsulot to'liq nomi, og'irlik/hajm bilan birga masalan "Coca-Cola 1.5L", "Sut 1L")
   - barcode (shtrix-kod, agar ko'rsatilgan bo'lsa)
   - sku (artikul / SKU, agar ko'rsatilgan bo'lsa)
   - quantity (soni / miqdori, raqam)
   - unit ("dona" | "kg" | "gramm" | "litr" | "ml" | "qadoq" | "blok" | "karobka" | "pachka" va h.k.)
   - unitPrice (birlik kirim narxi, raqam)
   - discountPercent (qator chegirmasi %, bo'lmasa 0)
   - discountAmount (qator chegirma summasi, bo'lmasa 0)
   - taxAmount (qator QQS summasi, bo'lmasa 0)
   - lineTotal (qator jami summasi)
   - confidence: har bir maydon uchun 0.0 dan 1.0 gacha ishonch balli:
     { "name": 0.95, "quantity": 0.95, "unitPrice": 0.92, "lineTotal": 0.92, "barcode": 0.90, "overall": 0.93 }

QAT'IY QOIDALAR:
- Ko'p sahifali PDF bo'lsa, BARCHA sahifalardagi qatorlarni birlashtiring, hech bir sahifani tashlab ketmang.
- Xira yoki qiyshiq yozuvlarda taxminiy qiymat o'rniga past confidence (masalan 0.55) qo'ying.
- Qo'shimcha tushuntirish yozmang — FAQAT schema bo'yicha JSON qaytaring.`;

function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function roundQty(n: number): number {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

export function normalizeUnitName(raw?: string): string {
  const u = String(raw || 'dona').trim().toLowerCase();
  if (!u || ['шт', 'pcs', 'pc', 'dona', 'piece', 'дон', 'дона', 'bt', 'butilka', 'banka'].includes(u)) {
    return u === 'banka' || u === 'butilka' ? u : 'dona';
  }
  if (['кг', 'kg', 'kilogramm', 'kilogram'].includes(u)) return 'kg';
  if (['г', 'гр', 'gr', 'gramm', 'gram'].includes(u)) return 'gramm';
  if (['л', 'l', 'litr', 'liter'].includes(u)) return 'litr';
  if (['мл', 'ml', 'millilitr', 'milliliter'].includes(u)) return 'ml';
  if (['упак', 'уп', 'qadoq', 'пачка', 'pachka', 'pack', 'pkg'].includes(u)) return 'qadoq';
  if (['блок', 'blok', 'block'].includes(u)) return 'blok';
  if (['кор', 'коробка', 'karobka', 'box', 'quti'].includes(u)) return 'karobka';
  if (['мешок', 'qop', 'bag'].includes(u)) return 'qop';
  return u;
}

function isPackagingContainerUnit(unit: string): boolean {
  return ['qadoq', 'blok', 'karobka', 'pachka', 'qop', 'quti'].includes(unit);
}

function normalizeText(s?: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[‘’`ʻ']/g, '')
    .replace(/[^a-z0-9а-яё\s.]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts explicit size/volume/weight markers like "1.5l", "500ml", "250g", "1kg"
 * so different package sizes of the same brand NEVER silently merge!
 */
function extractSizeTokens(text: string): string[] {
  const lower = (text || '').toLowerCase().replace(/,/g, '.');
  const matches = lower.match(/\b\d+(?:\.\d+)?\s*(?:kg|кг|g|gr|гр|грамм|l|л|litr|литр|ml|мл|x\d+|dona|шт)\b/gi) || [];
  return matches.map((m) =>
    m
      .replace(/\s+/g, '')
      .replace('кг', 'kg')
      .replace('литр', 'l')
      .replace('litr', 'l')
      .replace('л', 'l')
      .replace('мл', 'ml')
      .replace('грамм', 'g')
      .replace('гр', 'g')
      .replace('gr', 'g')
      .replace('г', 'g')
      .replace('шт', 'dona')
  );
}

function tokenize(text: string): string[] {
  return normalizeText(text)
    .split(' ')
    .filter((t) => t.length >= 2);
}

function computeTokenSimilarity(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersect = 0;
  for (const t of ta) {
    if (tb.has(t)) intersect++;
  }
  const union = new Set([...ta, ...tb]).size;
  return union > 0 ? intersect / union : 0;
}

function matchSupplierFromDb(
  supplierName?: string,
  supplierInn?: string
): {
  status: 'EXACT' | 'SIMILAR' | 'NEW_SUPPLIER';
  matchedSupplierId?: string;
  matchedSupplierName?: string;
  similarSuppliers: Array<{ id: string; name: string; inn?: string; score: number }>;
} {
  const suppliers = db.getSuppliers();
  const cleanInn = (supplierInn || '').trim();
  const cleanName = normalizeText(supplierName);

  if (!cleanName && !cleanInn) {
    return { status: 'NEW_SUPPLIER', similarSuppliers: [] };
  }

  // 1. Exact INN
  if (cleanInn) {
    const byInn = suppliers.find((s) => (s.inn || '').trim() === cleanInn);
    if (byInn) {
      return {
        status: 'EXACT',
        matchedSupplierId: byInn.id,
        matchedSupplierName: byInn.name,
        similarSuppliers: [{ id: byInn.id, name: byInn.name, inn: byInn.inn, score: 1 }],
      };
    }
  }

  // 2. Exact normalized name
  const exactByName = suppliers.find((s) => normalizeText(s.name) === cleanName);
  if (exactByName) {
    return {
      status: 'EXACT',
      matchedSupplierId: exactByName.id,
      matchedSupplierName: exactByName.name,
      similarSuppliers: [{ id: exactByName.id, name: exactByName.name, inn: exactByName.inn, score: 1 }],
    };
  }

  // 3. Fuzzy similarity
  const scored = suppliers
    .map((s) => {
      const nSup = normalizeText(s.name);
      let score = computeTokenSimilarity(cleanName, nSup);
      if (nSup && cleanName && (nSup.includes(cleanName) || cleanName.includes(nSup))) {
        score = Math.max(score, 0.78);
      }
      return { id: s.id, name: s.name, inn: s.inn, score: Math.round(score * 100) / 100 };
    })
    .filter((x) => x.score >= 0.45)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  if (scored.length > 0 && scored[0].score >= 0.85) {
    return {
      status: 'EXACT',
      matchedSupplierId: scored[0].id,
      matchedSupplierName: scored[0].name,
      similarSuppliers: scored,
    };
  }

  if (scored.length > 0) {
    return {
      status: 'SIMILAR',
      similarSuppliers: scored,
    };
  }

  return { status: 'NEW_SUPPLIER', similarSuppliers: [] };
}

function matchProductAgainstCatalog(rawLine: {
  rawName: string;
  barcode?: string;
  sku?: string;
  unit: string;
}): {
  matchStatus: SmartInvoiceLineItem['matchStatus'];
  matchMethod: SmartInvoiceLineItem['matchMethod'];
  matchScore: number;
  matchedProduct?: Product;
  candidateMatches: SmartInvoiceCandidateMatch[];
} {
  const products = db.getProducts().filter((p) => !p.is_deleted);
  const bc = (rawLine.barcode || '').trim();
  const sku = (rawLine.sku || '').trim().toLowerCase();
  const normRaw = normalizeText(rawLine.rawName);
  const rawSizes = extractSizeTokens(rawLine.rawName);

  // Priority 1: Exact Barcode
  if (bc) {
    const exactBc = products.find(
      (p) =>
        (p.barcode || '').trim() === bc ||
        (p.variants || []).some((v) => (v.barcode || '').trim() === bc)
    );
    if (exactBc) {
      return {
        matchStatus: 'EXACT',
        matchMethod: 'BARCODE',
        matchScore: 1,
        matchedProduct: exactBc,
        candidateMatches: [
          {
            productId: exactBc.id,
            name: exactBc.name_uz || exactBc.nameUz || '',
            barcode: exactBc.barcode,
            sku: exactBc.sku,
            unit: exactBc.unit || 'dona',
            currentStock: exactBc.stock_quantity ?? exactBc.stockQuantity ?? 0,
            costPrice: exactBc.cost_price ?? exactBc.costPrice ?? 0,
            salePrice: exactBc.price,
            score: 1,
            reason: 'Barcode aniq mos keldi',
          },
        ],
      };
    }
  }

  // Priority 2: Exact SKU
  if (sku) {
    const exactSku = products.find(
      (p) =>
        (p.sku || '').trim().toLowerCase() === sku ||
        (p.variants || []).some((v) => (v.sku || '').trim().toLowerCase() === sku)
    );
    if (exactSku) {
      return {
        matchStatus: 'EXACT',
        matchMethod: 'SKU',
        matchScore: 0.98,
        matchedProduct: exactSku,
        candidateMatches: [
          {
            productId: exactSku.id,
            name: exactSku.name_uz || exactSku.nameUz || '',
            barcode: exactSku.barcode,
            sku: exactSku.sku,
            unit: exactSku.unit || 'dona',
            currentStock: exactSku.stock_quantity ?? exactSku.stockQuantity ?? 0,
            costPrice: exactSku.cost_price ?? exactSku.costPrice ?? 0,
            salePrice: exactSku.price,
            score: 0.98,
            reason: 'SKU aniq mos keldi',
          },
        ],
      };
    }
  }

  // Priority 3: Exact Normalized Name
  if (normRaw) {
    const exactNameMatches = products.filter((p) => {
      const nUz = normalizeText(p.name_uz || p.nameUz);
      const nRu = normalizeText(p.name_ru || p.nameRu);
      return nUz === normRaw || (nRu && nRu === normRaw);
    });
    if (exactNameMatches.length === 1) {
      const p = exactNameMatches[0];
      return {
        matchStatus: 'EXACT',
        matchMethod: 'EXACT_NAME',
        matchScore: 0.96,
        matchedProduct: p,
        candidateMatches: [
          {
            productId: p.id,
            name: p.name_uz || p.nameUz || '',
            barcode: p.barcode,
            sku: p.sku,
            unit: p.unit || 'dona',
            currentStock: p.stock_quantity ?? p.stockQuantity ?? 0,
            costPrice: p.cost_price ?? p.costPrice ?? 0,
            salePrice: p.price,
            score: 0.96,
            reason: 'Mahsulot nomi aniq mos keldi',
          },
        ],
      };
    }
  }

  // Priority 4-6: Brand + Type + Size/Pack + Unit with strict Size-Conflict Guard
  const candidates: Array<{ product: Product; score: number; reason: string }> = [];
  for (const p of products) {
    const pName = `${p.name_uz || p.nameUz || ''} ${p.brand || ''} ${p.weight_volume || ''}`.trim();
    const pSizes = extractSizeTokens(pName);

    // Prevent merging distinct package sizes (e.g., 500ml vs 1.5L, 1kg vs 2.5kg)
    const sizeConflict =
      rawSizes.length > 0 &&
      pSizes.length > 0 &&
      !rawSizes.some((rs) => pSizes.includes(rs));

    let score = Math.max(
      computeTokenSimilarity(rawLine.rawName, p.name_uz || p.nameUz || ''),
      computeTokenSimilarity(rawLine.rawName, p.name_ru || p.nameRu || ''),
      computeTokenSimilarity(rawLine.rawName, pName)
    );

    const reasons: string[] = [];
    if (p.brand && normRaw.includes(normalizeText(p.brand))) {
      score += 0.1;
      reasons.push('brend');
    }
    if (normalizeUnitName(p.unit) === rawLine.unit) {
      score += 0.05;
      reasons.push('birlik');
    }

    if (sizeConflict) {
      // Severely penalize size mismatch and NEVER allow auto-EXACT!
      score = Math.min(score * 0.55, 0.58);
      reasons.push(`hajm/o‘lcham farqi (${rawSizes.join('/')} ≠ ${pSizes.join('/')})`);
    } else if (rawSizes.length > 0 && pSizes.length > 0 && rawSizes.some((rs) => pSizes.includes(rs))) {
      score += 0.08;
      reasons.push('o‘lcham mos');
    }

    score = Math.min(0.94, Math.round(score * 100) / 100);
    if (score >= 0.42) {
      candidates.push({
        product: p,
        score,
        reason: reasons.length > 0 ? `Moslik (${reasons.join(', ')})` : 'Nomi bo‘yicha o‘xshashlik',
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const topCandidates: SmartInvoiceCandidateMatch[] = candidates.slice(0, 5).map((c) => ({
    productId: c.product.id,
    name: c.product.name_uz || c.product.nameUz || '',
    barcode: c.product.barcode,
    sku: c.product.sku,
    unit: c.product.unit || 'dona',
    currentStock: c.product.stock_quantity ?? c.product.stockQuantity ?? 0,
    costPrice: c.product.cost_price ?? c.product.costPrice ?? 0,
    salePrice: c.product.price,
    score: c.score,
    reason: c.reason,
  }));

  if (topCandidates.length > 0) {
    const first = candidates[0];
    const second = candidates[1];
    const clearMargin = !second || first.score - second.score >= 0.1;

    if (first.score >= 0.85 && clearMargin && !first.reason.includes('farqi')) {
      return {
        matchStatus: 'EXACT',
        matchMethod: 'BRAND_TYPE_SIZE',
        matchScore: first.score,
        matchedProduct: first.product,
        candidateMatches: topCandidates,
      };
    }

    return {
      matchStatus: 'AMBIGUOUS',
      matchMethod: 'BRAND_TYPE_SIZE',
      matchScore: first.score,
      candidateMatches: topCandidates,
    };
  }

  return {
    matchStatus: 'NEW_PRODUCT',
    matchMethod: 'NONE',
    matchScore: 0,
    candidateMatches: [],
  };
}

function validateAndConvertUnit(
  quantity: number,
  invoiceUnit: string,
  matchedProduct?: Product
): {
  convertedBaseQuantity: number;
  convertedBaseUnit: string;
  unitConversionApplied: boolean;
  conversionNote?: string;
  unitErrors: string[];
} {
  const normInvUnit = normalizeUnitName(invoiceUnit);
  const baseUnit = normalizeUnitName(matchedProduct?.unit || normInvUnit);
  const unitErrors: string[] = [];

  if (!matchedProduct || normInvUnit === baseUnit) {
    return {
      convertedBaseQuantity: roundQty(quantity),
      convertedBaseUnit: baseUnit,
      unitConversionApplied: false,
      unitErrors,
    };
  }

  // Metric conversions allowed unconditionally when strictly metric pairs
  if (normInvUnit === 'gramm' && baseUnit === 'kg') {
    return {
      convertedBaseQuantity: roundQty(quantity / 1000),
      convertedBaseUnit: 'kg',
      unitConversionApplied: true,
      conversionNote: `${quantity} gramm -> ${roundQty(quantity / 1000)} kg`,
      unitErrors,
    };
  }
  if (normInvUnit === 'kg' && baseUnit === 'gramm') {
    return {
      convertedBaseQuantity: roundQty(quantity * 1000),
      convertedBaseUnit: 'gramm',
      unitConversionApplied: true,
      conversionNote: `${quantity} kg -> ${roundQty(quantity * 1000)} gramm`,
      unitErrors,
    };
  }
  if (normInvUnit === 'ml' && baseUnit === 'litr') {
    return {
      convertedBaseQuantity: roundQty(quantity / 1000),
      convertedBaseUnit: 'litr',
      unitConversionApplied: true,
      conversionNote: `${quantity} ml -> ${roundQty(quantity / 1000)} litr`,
      unitErrors,
    };
  }
  if (normInvUnit === 'litr' && baseUnit === 'ml') {
    return {
      convertedBaseQuantity: roundQty(quantity * 1000),
      convertedBaseUnit: 'ml',
      unitConversionApplied: true,
      conversionNote: `${quantity} litr -> ${roundQty(quantity * 1000)} ml`,
      unitErrors,
    };
  }

  // Packaging conversions (qadoq / blok / karobka -> dona): STRICTLY require verified DB rule!
  if (isPackagingContainerUnit(normInvUnit) && baseUnit === 'dona') {
    const pkgRule = (matchedProduct.packagings || []).find(
      (pk) => normalizeUnitName(pk.name) === normInvUnit && Number(pk.conversionFactor || pk.unitsPerPackage) > 1
    );
    const verifiedFactor = pkgRule
      ? Number(pkgRule.conversionFactor || pkgRule.unitsPerPackage)
      : matchedProduct.packaging_verified !== false && (matchedProduct.units_per_package || 1) > 1
      ? Number(matchedProduct.units_per_package)
      : 0;

    if (verifiedFactor > 1) {
      const converted = roundQty(quantity * verifiedFactor);
      return {
        convertedBaseQuantity: converted,
        convertedBaseUnit: 'dona',
        unitConversionApplied: true,
        conversionNote: `Tasdiqlangan qadoq qoidasi: 1 ${normInvUnit} = ${verifiedFactor} dona (Jami: ${converted} dona)`,
        unitErrors,
      };
    }

    unitErrors.push(
      `"${normInvUnit}" -> "dona" konversiyasi bazada tasdiqlanmagan (1 ${normInvUnit} ichida nechta dona borligi ko‘rsatilmagan — taxminiy konversiya qilinmadi).`
    );
    return {
      convertedBaseQuantity: roundQty(quantity),
      convertedBaseUnit: normInvUnit,
      unitConversionApplied: false,
      unitErrors,
    };
  }

  unitErrors.push(
    `O‘lchov birligi mos emas: nakladnoyda "${normInvUnit}", bazada esa "${baseUnit}". Qo‘lda tekshiring.`
  );
  return {
    convertedBaseQuantity: roundQty(quantity),
    convertedBaseUnit: baseUnit,
    unitConversionApplied: false,
    unitErrors,
  };
}

function analyzePurchasePriceIntelligence(
  newUnitCost: number,
  matchedProduct?: Product,
  currentSupplierName?: string
): {
  previousCostPrice?: number;
  averageCostPrice?: number;
  costDiffAmount: number;
  costDiffPercent: number;
  priceDirection: SmartInvoiceLineItem['priceDirection'];
  supplierPriceVarianceNote?: string;
  currentSalePrice?: number;
  projectedMarginPercent?: number;
  salePriceWarning?: string;
} {
  if (!matchedProduct) {
    return {
      costDiffAmount: 0,
      costDiffPercent: 0,
      priceDirection: 'FIRST_PURCHASE',
    };
  }

  const prevCost = Number(matchedProduct.last_purchase_cost ?? matchedProduct.cost_price ?? matchedProduct.costPrice ?? 0);
  const avgCost = Number((matchedProduct as any).average_cost ?? (matchedProduct as any).averageCost ?? prevCost ?? 0);
  const salePrice = Number(matchedProduct.price || 0);

  let costDiffAmount = 0;
  let costDiffPercent = 0;
  let priceDirection: SmartInvoiceLineItem['priceDirection'] = 'FIRST_PURCHASE';

  if (prevCost > 0) {
    costDiffAmount = Math.round(newUnitCost - prevCost);
    costDiffPercent = Math.round(((newUnitCost - prevCost) / prevCost) * 1000) / 10;
    if (Math.abs(costDiffPercent) < 0.5) {
      priceDirection = 'UNCHANGED';
    } else if (costDiffAmount > 0) {
      priceDirection = 'INCREASED';
    } else {
      priceDirection = 'DECREASED';
    }
  }

  // Compare with other suppliers from historical inbound_receipts
  let supplierPriceVarianceNote: string | undefined;
  const receipts = db.getInboundReceipts().filter((r) => r.status !== 'REVERSED');
  const otherPrices: Array<{ supplier: string; cost: number; date: string }> = [];
  for (const r of receipts.slice(0, 120)) {
    const item = r.items.find(
      (it) =>
        it.productId === matchedProduct.id ||
        (matchedProduct.barcode && it.barcode && it.barcode.trim() === matchedProduct.barcode.trim())
    );
    if (item && Number(item.costPrice) > 0) {
      const supName = (r.supplier || '').trim();
      if (supName && (!currentSupplierName || supName.toLowerCase() !== currentSupplierName.toLowerCase())) {
        otherPrices.push({ supplier: supName, cost: Number(item.costPrice), date: r.arrivalDate });
      }
    }
  }
  if (otherPrices.length > 0) {
    otherPrices.sort((a, b) => a.cost - b.cost);
    const cheapest = otherPrices[0];
    if (cheapest.cost < newUnitCost * 0.96) {
      supplierPriceVarianceNote = `Boshqa ta’minotchida (${cheapest.supplier}) oxirgi narx arzonroq: ${cheapest.cost.toLocaleString()} so‘m (${cheapest.date}).`;
    } else if (cheapest.cost > newUnitCost * 1.04) {
      supplierPriceVarianceNote = `Hozirgi narx oldingi boshqa ta’minotchiga (${cheapest.supplier}: ${cheapest.cost.toLocaleString()} so‘m) nisbatan foydaliroq.`;
    }
  }

  const projectedMarginPercent =
    salePrice > 0 ? Math.round(((salePrice - newUnitCost) / salePrice) * 1000) / 10 : undefined;

  let salePriceWarning: string | undefined;
  if (salePrice > 0 && newUnitCost >= salePrice) {
    salePriceWarning = `DIQQAT: Yangi tannarx (${newUnitCost.toLocaleString()}) amaldagi sotuv narxidan (${salePrice.toLocaleString()}) yuqori yoki teng! Zarar xavfi.`;
  } else if (projectedMarginPercent !== undefined && projectedMarginPercent < 8) {
    salePriceWarning = `Marja past (${projectedMarginPercent}%). Sotuv narxini qayta ko‘rib chiqish tavsiya etiladi (avtomatik o‘zgartirilmaydi).`;
  } else if (priceDirection === 'INCREASED' && costDiffPercent >= 5) {
    salePriceWarning = `Tannarx +${costDiffPercent}% oshdi (${prevCost.toLocaleString()} -> ${newUnitCost.toLocaleString()}). Sotuv narxi o‘zgarishsiz qoldirildi — tasdiqlash kerak bo‘lsa alohida kiriting.`;
  }

  return {
    previousCostPrice: prevCost > 0 ? prevCost : undefined,
    averageCostPrice: avgCost > 0 ? avgCost : undefined,
    costDiffAmount,
    costDiffPercent,
    priceDirection,
    supplierPriceVarianceNote,
    currentSalePrice: salePrice > 0 ? salePrice : undefined,
    projectedMarginPercent,
    salePriceWarning,
  };
}

function enrichAndValidateInvoiceRecord(record: SmartInvoiceRecord): SmartInvoiceRecord {
  const products = db.getProducts().filter((p) => !p.is_deleted);
  const supMatch = matchSupplierFromDb(record.supplierName, record.supplierInn);

  // Preserve manual supplier selection if admin already picked one
  const effectiveSupplierId =
    record.matchedSupplierId && db.getSupplierById(record.matchedSupplierId)
      ? record.matchedSupplierId
      : supMatch.matchedSupplierId;
  const effectiveSupplierName =
    effectiveSupplierId && db.getSupplierById(effectiveSupplierId)
      ? db.getSupplierById(effectiveSupplierId)!.name
      : supMatch.matchedSupplierName || record.supplierName;

  const seenKeys = new Map<string, number>();
  let totalQty = 0;
  let mathErrorsCount = 0;
  let duplicateLinesCount = 0;
  let lowConfidenceCount = 0;
  let exactMatchCount = 0;
  let ambiguousCount = 0;
  let newProductsCount = 0;
  let priceIncreaseCount = 0;
  let priceDecreaseCount = 0;
  let unitWarningsCount = 0;
  const criticalIssues: string[] = [];
  const warnings: string[] = [];
  let sumLines = 0;

  const updatedLines: SmartInvoiceLineItem[] = record.lines.map((line, idx) => {
    const normUnit = normalizeUnitName(line.unit);
    let matchedProd = line.matchedProductId ? products.find((p) => p.id === line.matchedProductId) : undefined;

    let matchStatus = line.matchStatus;
    let matchMethod = line.matchMethod;
    let matchScore = line.matchScore;
    let candidateMatches = line.candidateMatches;

    if (!line.editedManually && !line.createAsNewProduct) {
      const m = matchProductAgainstCatalog({
        rawName: line.rawName,
        barcode: line.barcode,
        sku: line.sku,
        unit: normUnit,
      });
      matchedProd = m.matchedProduct;
      matchStatus = m.matchStatus;
      matchMethod = m.matchMethod;
      matchScore = m.matchScore;
      candidateMatches = m.candidateMatches;
    } else if (matchedProd) {
      matchStatus = 'EXACT';
    } else if (line.createAsNewProduct) {
      matchStatus = 'NEW_PRODUCT';
    }

    const qty = roundQty(line.quantity);
    const unitPrice = roundMoney(line.unitPrice);
    const discAmt = roundMoney(line.discountAmount || ((line.discountPercent || 0) > 0 ? (qty * unitPrice * (line.discountPercent || 0)) / 100 : 0));
    const taxAmt = roundMoney(line.taxAmount || 0);
    const calcTotal = Math.round(qty * unitPrice - discAmt + taxAmt);
    const statedLineTotal = line.lineTotal > 0 ? Math.round(line.lineTotal) : calcTotal;
    const lineMathMismatch = Math.abs(calcTotal - statedLineTotal) > 100;

    const unitConv = validateAndConvertUnit(qty, normUnit, matchedProd);
    const effectiveCostPerBaseUnit =
      unitConv.convertedBaseQuantity > 0
        ? Math.round(calcTotal / unitConv.convertedBaseQuantity)
        : Math.round(unitPrice);

    const priceIntel = analyzePurchasePriceIntelligence(
      effectiveCostPerBaseUnit,
      matchedProd,
      effectiveSupplierName
    );

    const issues: string[] = [];
    if (qty <= 0) issues.push('Miqdor 0 dan katta bo‘lishi shart');
    if (unitPrice < 0) issues.push('Narx manfiy bo‘lishi mumkin emas');
    if (lineMathMismatch) {
      issues.push(
        `Qator summasi tafovuti: ${qty} × ${unitPrice.toLocaleString()} = ${calcTotal.toLocaleString()}, hujjatda ${statedLineTotal.toLocaleString()}`
      );
      mathErrorsCount++;
    }
    if (unitConv.unitErrors.length > 0) {
      issues.push(...unitConv.unitErrors);
      unitWarningsCount++;
    }

    const dedupeKey = matchedProd ? `prod:${matchedProd.id}` : `name:${normalizeText(line.rawName)}`;
    if (dedupeKey !== 'name:' && seenKeys.has(dedupeKey)) {
      duplicateLinesCount++;
      issues.push(`Ushbu mahsulot hujjatda #${seenKeys.get(dedupeKey)} qatorda takrorlangan`);
    } else if (dedupeKey !== 'name:') {
      seenKeys.set(dedupeKey, idx + 1);
    }

    const lowFields: string[] = [];
    if (line.fieldConfidence.name < 0.8) lowFields.push('nomi');
    if (line.fieldConfidence.quantity < 0.8) lowFields.push('miqdor');
    if (line.fieldConfidence.unitPrice < 0.8) lowFields.push('narx');
    if (line.fieldConfidence.lineTotal < 0.8) lowFields.push('summa');
    if (lowFields.length > 0) {
      lowConfidenceCount++;
      issues.push(`Past OCR ishonchliligi (${lowFields.join(', ')})`);
    }

    if (matchStatus === 'EXACT') exactMatchCount++;
    else if (matchStatus === 'AMBIGUOUS') ambiguousCount++;
    else if (matchStatus === 'NEW_PRODUCT') newProductsCount++;

    if (priceIntel.priceDirection === 'INCREASED') priceIncreaseCount++;
    if (priceIntel.priceDirection === 'DECREASED') priceDecreaseCount++;
    if (priceIntel.salePriceWarning) warnings.push(`${line.rawName}: ${priceIntel.salePriceWarning}`);

    if (!line.skipLine) {
      totalQty = roundQty(totalQty + qty);
      sumLines += statedLineTotal;
    }

    const suggestedSalePrice =
      line.suggestedNewProduct?.price ||
      Math.max(Math.round(effectiveCostPerBaseUnit * 1.25 / 100) * 100, effectiveCostPerBaseUnit + 500);

    return {
      ...line,
      lineNumber: idx + 1,
      unit: normUnit,
      quantity: qty,
      unitPrice,
      discountAmount: discAmt,
      taxAmount: taxAmt,
      lineTotal: statedLineTotal,
      calculatedLineTotal: calcTotal,
      lineMathMismatch,
      lowConfidenceFields: lowFields,
      matchStatus,
      matchMethod,
      matchScore,
      matchedProductId: matchedProd?.id,
      matchedProductName: matchedProd ? matchedProd.name_uz || matchedProd.nameUz : undefined,
      matchedBarcode: matchedProd?.barcode,
      matchedSku: matchedProd?.sku,
      matchedUnit: matchedProd?.unit,
      candidateMatches,
      unitConversionApplied: unitConv.unitConversionApplied,
      convertedBaseQuantity: unitConv.convertedBaseQuantity,
      convertedBaseUnit: unitConv.convertedBaseUnit,
      conversionNote: unitConv.conversionNote,
      unitErrors: unitConv.unitErrors,
      previousCostPrice: priceIntel.previousCostPrice,
      averageCostPrice: priceIntel.averageCostPrice,
      newCostPrice: effectiveCostPerBaseUnit,
      costDiffAmount: priceIntel.costDiffAmount,
      costDiffPercent: priceIntel.costDiffPercent,
      priceDirection: priceIntel.priceDirection,
      supplierPriceVarianceNote: priceIntel.supplierPriceVarianceNote,
      currentSalePrice: priceIntel.currentSalePrice,
      projectedMarginPercent: priceIntel.projectedMarginPercent,
      salePriceWarning: priceIntel.salePriceWarning,
      createAsNewProduct:
        matchStatus === 'NEW_PRODUCT'
          ? line.editedManually
            ? line.createAsNewProduct !== false
            : true
          : Boolean(line.createAsNewProduct),
      suggestedNewProduct:
        matchStatus === 'NEW_PRODUCT' || line.createAsNewProduct
          ? {
              name_uz: line.suggestedNewProduct?.name_uz || line.rawName,
              name_ru: line.suggestedNewProduct?.name_ru || line.rawName,
              price: line.suggestedNewProduct?.price || suggestedSalePrice,
              cost_price: line.suggestedNewProduct?.cost_price || effectiveCostPerBaseUnit,
              unit: line.suggestedNewProduct?.unit || (isPackagingContainerUnit(normUnit) ? 'dona' : normUnit),
              barcode: line.suggestedNewProduct?.barcode || line.barcode,
              sku: line.suggestedNewProduct?.sku || line.sku,
              category_id: line.suggestedNewProduct?.category_id,
            }
          : line.suggestedNewProduct,
      validationIssues: issues,
    };
  });

  const calculatedGrandTotal = Math.max(0, Math.round(sumLines - (record.discountTotal || 0) + (record.taxTotal || 0)));
  const statedGrandTotal = record.statedGrandTotal > 0 ? Math.round(record.statedGrandTotal) : calculatedGrandTotal;
  const grandTotalMismatch = Math.abs(calculatedGrandTotal - statedGrandTotal) > 200;

  if (grandTotalMismatch) {
    criticalIssues.push(
      `Hujjat umumiy summasi farq qiladi: qatorlar yig‘indisi ${calculatedGrandTotal.toLocaleString()} so‘m, nakladnoyda ${statedGrandTotal.toLocaleString()} so‘m.`
    );
  }
  if (ambiguousCount > 0) {
    warnings.push(`${ambiguousCount} ta mahsulot bazada noaniq moslikda — administrator tanlashi kerak.`);
  }
  if (newProductsCount > 0) {
    warnings.push(`${newProductsCount} ta yangi mahsulot topildi — tasdiqlanganda katalogga qo‘shiladi.`);
  }
  if (unitWarningsCount > 0) {
    warnings.push(`${unitWarningsCount} ta qatorda o‘lchov birligi/qadoq konversiyasi tasdiqlanmagan.`);
  }

  // Duplicate document protection (23.13)
  const normInvNum = normalizeText(record.invoiceNumber);
  const normSupName = normalizeText(effectiveSupplierName);
  const normDate = (record.invoiceDate || '').trim();
  const fingerprint = `${normSupName}|${normInvNum}|${normDate}|${statedGrandTotal}`;

  let duplicateCheck: SmartInvoiceRecord['duplicateCheck'] = { isDuplicate: false };
  const existingReceipts = db.getInboundReceipts().filter((r) => r.status !== 'REVERSED');
  const dupReceipt = existingReceipts.find((r) => {
    if (!normInvNum || !r.invoiceNumber) return false;
    const sameInv = normalizeText(r.invoiceNumber) === normInvNum;
    const sameSup =
      (effectiveSupplierId && r.supplierId === effectiveSupplierId) ||
      (normSupName && normalizeText(r.supplier) === normSupName);
    const sameDate = !normDate || !r.arrivalDate || r.arrivalDate.trim() === normDate;
    return sameInv && sameSup && sameDate;
  });

  if (dupReceipt) {
    duplicateCheck = {
      isDuplicate: true,
      duplicateReason: `Ushbu nakladnoy (${dupReceipt.invoiceNumber}) ${dupReceipt.arrivalDate} sanasida ${dupReceipt.receiptNumber} kirim hujjati bilan allaqachon qabul qilingan!`,
      matchingReceiptId: dupReceipt.id,
      matchingReceiptNumber: dupReceipt.receiptNumber,
      matchingDate: dupReceipt.arrivalDate,
    };
  } else {
    const prevInvoices = db
      .getAiSmartInvoices(200)
      .filter((inv) => inv.id !== record.id && inv.status !== 'REJECTED');
    const dupAi = prevInvoices.find(
      (inv) =>
        inv.contentHash === record.contentHash ||
        (normInvNum && inv.documentFingerprint === fingerprint) ||
        (normInvNum &&
          normSupName &&
          normalizeText(inv.invoiceNumber) === normInvNum &&
          normalizeText(inv.supplierName) === normSupName &&
          inv.status === 'APPROVED_AND_RECEIVED')
    );
    if (dupAi) {
      duplicateCheck = {
        isDuplicate: true,
        duplicateReason:
          dupAi.status === 'APPROVED_AND_RECEIVED'
            ? `Takroriy nakladnoy! Avval ${dupAi.approvedAt?.slice(0, 10) || dupAi.uploadedAt.slice(0, 10)} sanasida ${dupAi.goodsReceiptNumber || dupAi.id} orqali kirim qilingan.`
            : `Bu hujjat (${dupAi.fileName}) avvalroq ${dupAi.uploadedAt.slice(0, 16).replace('T', ' ')} da tahlil qilingan (Hash/Fingerprint mos keldi).`,
        matchingInvoiceId: dupAi.id,
        matchingReceiptId: dupAi.goodsReceiptId,
        matchingReceiptNumber: dupAi.goodsReceiptNumber,
        matchingDate: dupAi.invoiceDate,
      };
    }
  }

  let nextStatus = record.status;
  if (nextStatus !== 'APPROVED_AND_RECEIVED' && nextStatus !== 'REJECTED') {
    if (duplicateCheck.isDuplicate && !record.allowDuplicateOverride) {
      nextStatus = 'DUPLICATE_DETECTED';
    } else if (ambiguousCount > 0 || mathErrorsCount > 0 || grandTotalMismatch || unitWarningsCount > 0 || lowConfidenceCount > 0) {
      nextStatus = 'NEEDS_REVIEW';
    } else {
      nextStatus = 'PENDING_APPROVAL';
    }
  }

  return {
    ...record,
    documentFingerprint: fingerprint,
    supplierMatchStatus: effectiveSupplierId ? 'EXACT' : supMatch.status,
    matchedSupplierId: effectiveSupplierId,
    matchedSupplierName: effectiveSupplierName,
    similarSuppliers: supMatch.similarSuppliers,
    createNewSupplier:
      !effectiveSupplierId && record.createNewSupplier !== undefined
        ? record.createNewSupplier
        : !effectiveSupplierId && supMatch.status === 'NEW_SUPPLIER' && Boolean(record.supplierName),
    subtotal: Math.round(sumLines),
    statedGrandTotal,
    calculatedGrandTotal,
    grandTotalMismatch,
    lines: updatedLines,
    validationSummary: {
      totalLines: updatedLines.length,
      totalQuantity: totalQty,
      mathErrorsCount,
      duplicateLinesCount,
      lowConfidenceCount,
      exactMatchCount,
      ambiguousCount,
      newProductsCount,
      priceIncreaseCount,
      priceDecreaseCount,
      unitWarningsCount,
      criticalIssues,
      warnings,
    },
    duplicateCheck,
    status: nextStatus,
  };
}

async function extractInvoiceDataWithGemini(
  attachment: ChatAttachmentPayload
): Promise<{
  parsed: any;
  modelUsed: string;
  pageCount: number;
  contentHash: string;
  fileSizeBytes: number;
}> {
  const mime = (attachment.mimeType || '').toLowerCase().trim();
  if (!SUPPORTED_MIME_TYPES.has(mime)) {
    throw new Error(`Qo‘llab-quvvatlanmaydigan fayl turi: ${mime || 'noma’lum'}. Ruxsat etilgan: JPG, PNG, WEBP, PDF.`);
  }

  const cleanBase64 = String(attachment.base64Data || '').replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Fayl bo‘sh yoki noto‘g‘ri base64 formatda');
  }

  const contentHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const fileSizeBytes = buffer.length;
  let pageCount = 1;

  // Deterministic structured JSON fallback if caller supplied pre-parsed invoice JSON text
  if (attachment.extractedText && attachment.extractedText.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(attachment.extractedText);
      return {
        parsed,
        modelUsed: 'structured_text_parser',
        pageCount: Number(parsed.pageCount || 1),
        contentHash,
        fileSizeBytes,
      };
    } catch {
      // continue to Gemini
    }
  }

  let inlineMime = mime;
  let inlineBase64 = cleanBase64;

  if (mime === 'application/pdf') {
    const pdfText = buffer.toString('latin1');
    const pageMatches = pdfText.match(/\/Type\s*\/Page\b(?!s)/g);
    if (pageMatches && pageMatches.length > 0) {
      pageCount = pageMatches.length;
    }
  } else {
    // Run sharp preprocessing (EXIF auto-rotate, normalize, sharpen, resize)
    const processed = await processImageForOcr(buffer, mime);
    inlineMime = processed.mimeType;
    inlineBase64 = processed.base64Clean;
  }

  const ai = getAiClient();
  if (!ai) {
    throw new Error('AI OCR uchun GEMINI_API_KEY sozlanmagan');
  }

  const config = db.getAiModelConfig();
  const candidateModels = Array.from(
    new Set([config.primaryModel || 'gemini-4-hydrogen', config.fallbackModel || 'gemini-3.1-flash-lite'])
  );

  let lastErr: any = null;
  for (const model of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: inlineMime, data: inlineBase64 } },
              {
                text: `${SMART_INVOICE_OCR_PROMPT}\nFayl nomi: ${attachment.fileName} (Taxminiy sahifalar soni: ${pageCount}).`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              invoiceNumber: { type: Type.STRING },
              invoiceDate: { type: Type.STRING },
              supplierName: { type: Type.STRING },
              supplierInn: { type: Type.STRING },
              currency: { type: Type.STRING },
              discountTotal: { type: Type.NUMBER },
              taxTotal: { type: Type.NUMBER },
              statedGrandTotal: { type: Type.NUMBER },
              detectedPaymentMethod: { type: Type.STRING },
              pageCount: { type: Type.INTEGER },
              lines: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    barcode: { type: Type.STRING },
                    sku: { type: Type.STRING },
                    quantity: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    unitPrice: { type: Type.NUMBER },
                    discountPercent: { type: Type.NUMBER },
                    discountAmount: { type: Type.NUMBER },
                    taxAmount: { type: Type.NUMBER },
                    lineTotal: { type: Type.NUMBER },
                    confidence: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.NUMBER },
                        quantity: { type: Type.NUMBER },
                        unitPrice: { type: Type.NUMBER },
                        lineTotal: { type: Type.NUMBER },
                        barcode: { type: Type.NUMBER },
                        overall: { type: Type.NUMBER },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text || '').trim();
      if (!rawText) throw new Error('Model bo‘sh javob qaytardi');
      const parsed = JSON.parse(rawText);
      return {
        parsed,
        modelUsed: model,
        pageCount: Number(parsed.pageCount || pageCount) || pageCount,
        contentHash,
        fileSizeBytes,
      };
    } catch (err: any) {
      lastErr = err;
    }
  }

  throw new Error(`Nakladnoyni OCR qilishda xatolik: ${lastErr?.message || 'Noma’lum xato'}`);
}

export const saharAiInvoiceService = {
  async processAttachments(
    files: ChatAttachmentPayload[],
    authContext: UserAuthContext,
    conversationId?: string,
    branch?: string
  ): Promise<SmartInvoiceRecord[]> {
    const results: SmartInvoiceRecord[] = [];
    const today = getTashkentDateString();

    for (const file of files) {
      const startMs = Date.now();
      const extracted = await extractInvoiceDataWithGemini(file);
      const p = extracted.parsed || {};
      const rawLines: any[] = Array.isArray(p.lines) ? p.lines : Array.isArray(p.items) ? p.items : [];

      const mappedLines: SmartInvoiceLineItem[] = rawLines.map((rl, idx) => {
        const conf = rl.confidence || {};
        const overall = typeof conf === 'number' ? conf : Number(conf.overall ?? 0.9);
        const nameConf = Number(conf.name ?? overall);
        const qtyConf = Number(conf.quantity ?? overall);
        const priceConf = Number(conf.unitPrice ?? overall);
        const totalConf = Number(conf.lineTotal ?? overall);

        return {
          lineNumber: idx + 1,
          rawName: String(rl.name || rl.rawName || `Mahsulot #${idx + 1}`).trim(),
          barcode: rl.barcode ? String(rl.barcode).trim() : undefined,
          sku: rl.sku ? String(rl.sku).trim() : undefined,
          quantity: Number(rl.quantity || 0),
          unit: normalizeUnitName(rl.unit),
          unitPrice: Number(rl.unitPrice || 0),
          discountPercent: Number(rl.discountPercent || 0),
          discountAmount: Number(rl.discountAmount || 0),
          taxAmount: Number(rl.taxAmount || 0),
          lineTotal: Number(rl.lineTotal || 0),
          calculatedLineTotal: 0,
          lineMathMismatch: false,
          fieldConfidence: {
            name: nameConf,
            quantity: qtyConf,
            unitPrice: priceConf,
            lineTotal: totalConf,
            barcode: Number(conf.barcode ?? overall),
            overall,
          },
          lowConfidenceFields: [],
          matchStatus: 'NEW_PRODUCT',
          matchMethod: 'NONE',
          matchScore: 0,
          candidateMatches: [],
          unitConversionApplied: false,
          convertedBaseQuantity: Number(rl.quantity || 0),
          convertedBaseUnit: normalizeUnitName(rl.unit),
          unitErrors: [],
          newCostPrice: Number(rl.unitPrice || 0),
          costDiffAmount: 0,
          costDiffPercent: 0,
          priceDirection: 'FIRST_PURCHASE',
          createAsNewProduct: false,
          validationIssues: [],
        };
      });

      const avgConfidence =
        mappedLines.length > 0
          ? Math.round(
              (mappedLines.reduce((s, l) => s + l.fieldConfidence.overall, 0) / mappedLines.length) * 100
            ) / 100
          : 0.7;

      const draft: SmartInvoiceRecord = {
        id: `aiinv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        conversationId,
        fileName: file.fileName || 'nakladnoy',
        mimeType: file.mimeType,
        fileSizeBytes: extracted.fileSizeBytes,
        pageCount: extracted.pageCount,
        contentHash: extracted.contentHash,
        documentFingerprint: '',
        ocrModel: extracted.modelUsed,
        processingTimeMs: Date.now() - startMs,
        ocrConfidence: avgConfidence,
        invoiceNumber: p.invoiceNumber ? String(p.invoiceNumber).trim() : undefined,
        invoiceDate: p.invoiceDate ? String(p.invoiceDate).trim().slice(0, 10) : today,
        supplierName: p.supplierName || p.supplier ? String(p.supplierName || p.supplier).trim() : undefined,
        supplierInn: p.supplierInn ? String(p.supplierInn).trim() : undefined,
        supplierMatchStatus: 'NEW_SUPPLIER',
        similarSuppliers: [],
        currency: String(p.currency || 'UZS'),
        subtotal: 0,
        discountTotal: Number(p.discountTotal || 0),
        taxTotal: Number(p.taxTotal || 0),
        statedGrandTotal: Number(p.statedGrandTotal || p.grandTotal || 0),
        calculatedGrandTotal: 0,
        grandTotalMismatch: false,
        detectedPaymentMethod: p.detectedPaymentMethod ? String(p.detectedPaymentMethod) : undefined,
        lines: mappedLines,
        validationSummary: {
          totalLines: mappedLines.length,
          totalQuantity: 0,
          mathErrorsCount: 0,
          duplicateLinesCount: 0,
          lowConfidenceCount: 0,
          exactMatchCount: 0,
          ambiguousCount: 0,
          newProductsCount: 0,
          priceIncreaseCount: 0,
          priceDecreaseCount: 0,
          unitWarningsCount: 0,
          criticalIssues: [],
          warnings: [],
        },
        duplicateCheck: { isDuplicate: false },
        branch: branch || authContext.branch || 'Bosh do‘kon (Chirchiq)',
        status: 'ANALYZED',
        uploadedById: authContext.userId || 'admin',
        uploadedByName: authContext.userName || 'Administrator',
        uploadedByRole: authContext.userRole || 'admin',
        uploadedAt: new Date().toISOString(),
        editedFieldsHistory: [],
      };

      const enriched = enrichAndValidateInvoiceRecord(draft);
      db.upsertAiSmartInvoice(enriched);

      db.insertAiAuditLog({
        eventType: 'TOOL_EXECUTED',
        actorId: authContext.userId || 'admin',
        actorName: authContext.userName || 'Administrator',
        actorRole: authContext.userRole || 'admin',
        toolName: 'smart_invoice_ocr',
        details: `Nakladnoy o‘qildi: ${enriched.fileName} (${enriched.lines.length} qator, jami ${enriched.calculatedGrandTotal.toLocaleString()} so‘m, holat: ${enriched.status})`,
        metadata: {
          invoiceId: enriched.id,
          invoiceNumber: enriched.invoiceNumber,
          duplicate: enriched.duplicateCheck.isDuplicate,
        },
      });

      results.push(enriched);
    }

    return results;
  },

  updateDraft(
    invoiceId: string,
    patch: {
      invoiceNumber?: string;
      invoiceDate?: string;
      supplierName?: string;
      matchedSupplierId?: string;
      createNewSupplier?: boolean;
      allowDuplicateOverride?: boolean;
      notes?: string;
      lines?: Array<{
        lineNumber: number;
        rawName?: string;
        quantity?: number;
        unitPrice?: number;
        matchedProductId?: string;
        createAsNewProduct?: boolean;
        approvedSalePrice?: number;
        applyApprovedSalePrice?: boolean;
        skipLine?: boolean;
        suggestedNewProduct?: SmartInvoiceLineItem['suggestedNewProduct'];
      }>;
    },
    actor: UserAuthContext
  ): { success: boolean; invoice?: SmartInvoiceRecord; error?: string; statusCode?: number } {
    const existing = db.getAiSmartInvoiceById(invoiceId);
    if (!existing) return { success: false, statusCode: 404, error: 'Nakladnoy topilmadi' };
    if (existing.status === 'APPROVED_AND_RECEIVED') {
      return { success: false, statusCode: 409, error: 'Allaqachon kirim qilingan nakladnoyni tahrirlab bo‘lmaydi' };
    }

    const now = new Date().toISOString();
    const actorLabel = actor.userName || actor.userId || 'Administrator';
    const history: SmartInvoiceEditHistoryEntry[] = [...(existing.editedFieldsHistory || [])];

    const recordChange = (field: string, oldValue: any, newValue: any, lineNumber?: number) => {
      if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
        history.push({ lineNumber, field, oldValue, newValue, editedBy: actorLabel, editedAt: now });
      }
    };

    const next: SmartInvoiceRecord = {
      ...existing,
      ...(patch.invoiceNumber !== undefined ? { invoiceNumber: patch.invoiceNumber } : {}),
      ...(patch.invoiceDate !== undefined ? { invoiceDate: patch.invoiceDate } : {}),
      ...(patch.supplierName !== undefined ? { supplierName: patch.supplierName } : {}),
      ...(patch.matchedSupplierId !== undefined ? { matchedSupplierId: patch.matchedSupplierId } : {}),
      ...(patch.createNewSupplier !== undefined ? { createNewSupplier: patch.createNewSupplier } : {}),
      ...(patch.allowDuplicateOverride !== undefined ? { allowDuplicateOverride: patch.allowDuplicateOverride } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
    };

    if (patch.invoiceNumber !== undefined) recordChange('invoiceNumber', existing.invoiceNumber, patch.invoiceNumber);
    if (patch.matchedSupplierId !== undefined) recordChange('matchedSupplierId', existing.matchedSupplierId, patch.matchedSupplierId);
    if (patch.allowDuplicateOverride !== undefined) recordChange('allowDuplicateOverride', existing.allowDuplicateOverride, patch.allowDuplicateOverride);

    if (Array.isArray(patch.lines)) {
      const lineMap = new Map(patch.lines.map((l) => [l.lineNumber, l]));
      next.lines = existing.lines.map((orig) => {
        const upd = lineMap.get(orig.lineNumber);
        if (!upd) return orig;

        const merged: SmartInvoiceLineItem = { ...orig, editedManually: true };
        if (upd.rawName !== undefined) {
          recordChange('rawName', orig.rawName, upd.rawName, orig.lineNumber);
          merged.rawName = upd.rawName;
        }
        if (upd.quantity !== undefined) {
          recordChange('quantity', orig.quantity, upd.quantity, orig.lineNumber);
          merged.quantity = Number(upd.quantity);
          merged.lineTotal = Math.round(merged.quantity * merged.unitPrice);
        }
        if (upd.unitPrice !== undefined) {
          recordChange('unitPrice', orig.unitPrice, upd.unitPrice, orig.lineNumber);
          merged.unitPrice = Number(upd.unitPrice);
          merged.lineTotal = Math.round(merged.quantity * merged.unitPrice);
        }
        if (upd.matchedProductId !== undefined) {
          recordChange('matchedProductId', orig.matchedProductId, upd.matchedProductId, orig.lineNumber);
          merged.matchedProductId = upd.matchedProductId || undefined;
          if (upd.matchedProductId) {
            merged.createAsNewProduct = false;
            merged.matchStatus = 'EXACT';
            merged.matchMethod = 'MANUAL';
          }
        }
        if (upd.createAsNewProduct !== undefined) {
          recordChange('createAsNewProduct', orig.createAsNewProduct, upd.createAsNewProduct, orig.lineNumber);
          merged.createAsNewProduct = upd.createAsNewProduct;
          if (upd.createAsNewProduct) {
            merged.matchedProductId = undefined;
            merged.matchStatus = 'NEW_PRODUCT';
          }
        }
        if (upd.suggestedNewProduct) {
          merged.suggestedNewProduct = { ...orig.suggestedNewProduct, ...upd.suggestedNewProduct } as any;
        }
        if (upd.approvedSalePrice !== undefined) {
          recordChange('approvedSalePrice', orig.approvedSalePrice, upd.approvedSalePrice, orig.lineNumber);
          merged.approvedSalePrice = Number(upd.approvedSalePrice);
        }
        if (upd.applyApprovedSalePrice !== undefined) {
          merged.applyApprovedSalePrice = Boolean(upd.applyApprovedSalePrice);
        }
        if (upd.skipLine !== undefined) {
          merged.skipLine = Boolean(upd.skipLine);
        }
        return merged;
      });
    }

    next.editedFieldsHistory = history;
    const revalidated = enrichAndValidateInvoiceRecord(next);
    db.upsertAiSmartInvoice(revalidated);
    return { success: true, invoice: revalidated };
  },

  confirmAndReceive(
    invoiceId: string,
    actor: UserAuthContext,
    options?: { allowDuplicateOverride?: boolean; notes?: string }
  ): { success: boolean; invoice?: SmartInvoiceRecord; error?: string; statusCode?: number } {
    const existing = db.getAiSmartInvoiceById(invoiceId);
    if (!existing) return { success: false, statusCode: 404, error: 'Nakladnoy topilmadi' };
    if (existing.status === 'APPROVED_AND_RECEIVED') {
      return {
        success: false,
        statusCode: 409,
        error: `Bu nakladnoy allaqachon tasdiqlangan va ${existing.goodsReceiptNumber} orqali kirim qilingan (idempotent himoya).`,
        invoice: existing,
      };
    }
    if (existing.status === 'REJECTED') {
      return { success: false, statusCode: 409, error: 'Rad etilgan nakladnoyni kirim qilib bo‘lmaydi' };
    }

    const withOverride =
      options?.allowDuplicateOverride !== undefined
        ? enrichAndValidateInvoiceRecord({ ...existing, allowDuplicateOverride: options.allowDuplicateOverride })
        : enrichAndValidateInvoiceRecord(existing);

    if (withOverride.duplicateCheck.isDuplicate && !withOverride.allowDuplicateOverride) {
      return {
        success: false,
        statusCode: 409,
        error: `Takroriy nakladnoy aniqlandi: ${withOverride.duplicateCheck.duplicateReason}. Tasdiqlashdan oldin tekshiring.`,
        invoice: withOverride,
      };
    }

    const activeLines = withOverride.lines.filter((l) => !l.skipLine);
    if (activeLines.length === 0) {
      return { success: false, statusCode: 400, error: 'Kirim qilish uchun kamida 1 ta faol mahsulot qatori kerak' };
    }

    const unresolved = activeLines.filter((l) => l.matchStatus === 'AMBIGUOUS' && !l.matchedProductId && !l.createAsNewProduct);
    if (unresolved.length > 0) {
      return {
        success: false,
        statusCode: 400,
        error: `${unresolved.length} ta mahsulotda noaniq moslik mavjud (${unresolved.map((u) => u.rawName).join(', ')}). Avval mos mahsulotni tanlang yoki yangi mahsulot sifatida belgilang.`,
        invoice: withOverride,
      };
    }

    const unverifiedConv = activeLines.filter((l) => l.unitErrors.length > 0 && l.matchedProductId);
    if (unverifiedConv.length > 0) {
      return {
        success: false,
        statusCode: 400,
        error: `Qator #${unverifiedConv[0].lineNumber} (${unverifiedConv[0].rawName}): ${unverifiedConv[0].unitErrors[0]}`,
        invoice: withOverride,
      };
    }

    const actorName = actor.userName || actor.userId || 'Administrator';
    const arrivalDate = withOverride.invoiceDate || getTashkentDateString();

    try {
      const txResult = db.transaction(() => {
        let supplierId = withOverride.matchedSupplierId;
        let supplierName = withOverride.matchedSupplierName || withOverride.supplierName;
        let createdSupplierId: string | undefined;

        // 1. Create approved new supplier only on approval (23.8)
        if (!supplierId && withOverride.createNewSupplier && supplierName) {
          const dupSup = db.getSuppliers().find((s) => normalizeText(s.name) === normalizeText(supplierName));
          if (dupSup) {
            supplierId = dupSup.id;
            supplierName = dupSup.name;
          } else {
            const nowIso = new Date().toISOString();
            const newSup: Supplier = db.insertSupplier({
              id: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              name: supplierName,
              inn: withOverride.supplierInn,
              phone: '',
              category: 'AI Nakladnoy orqali',
              initial_debt: 0,
              current_debt: 0,
              total_purchases: 0,
              total_paid: 0,
              status: 'ACTIVE',
              is_active: true,
              agents: [],
              supervisors: [],
              created_at: nowIso,
              updated_at: nowIso,
            });
            supplierId = newSup.id;
            supplierName = newSup.name;
            createdSupplierId = newSup.id;
          }
        }

        // 2. Create approved new products (23.10) — checking against duplicates first
        let createdProductsCount = 0;
        const receiptItems: InboundReceiptItem[] = [];
        const allProducts = db.getProducts().filter((p) => !p.is_deleted);

        for (const line of activeLines) {
          let productId = line.matchedProductId;
          let prodName = line.matchedProductName || line.rawName;
          let barcode = line.matchedBarcode || line.barcode;

          if (!productId && line.createAsNewProduct) {
            const spec = line.suggestedNewProduct || {
              name_uz: line.rawName,
              price: Math.max(Math.round(line.newCostPrice * 1.25), line.newCostPrice + 500),
              cost_price: line.newCostPrice,
              unit: line.convertedBaseUnit || 'dona',
              barcode: line.barcode,
              sku: line.sku,
            };

            // Prevent duplicate creation by barcode, SKU, or normalized name
            const existingDup = allProducts.find(
              (p) =>
                (spec.barcode && p.barcode && p.barcode.trim() === spec.barcode.trim()) ||
                (spec.sku && p.sku && p.sku.trim().toLowerCase() === spec.sku.trim().toLowerCase()) ||
                normalizeText(p.name_uz || p.nameUz) === normalizeText(spec.name_uz)
            );

            if (existingDup) {
              productId = existingDup.id;
              prodName = existingDup.name_uz || existingDup.nameUz || spec.name_uz;
              barcode = existingDup.barcode;
            } else {
              const created = db.insertProduct({
                name_uz: spec.name_uz,
                name_ru: spec.name_ru || spec.name_uz,
                price: spec.price,
                cost_price: spec.cost_price,
                stock_quantity: 0, // recordInboundReceipt increments atomically once
                unit: spec.unit || 'dona',
                barcode: spec.barcode,
                sku: spec.sku,
                category_id: spec.category_id,
                is_active: true,
                is_available: true,
                track_inventory: true,
              });
              allProducts.push(created);
              productId = created.id;
              prodName = created.name_uz || spec.name_uz;
              barcode = created.barcode;
              createdProductsCount++;
            }
          }

          receiptItems.push({
            productId,
            productName: prodName,
            barcode,
            sku: line.matchedSku || line.sku,
            quantity: line.convertedBaseQuantity,
            unit: line.convertedBaseUnit,
            costPrice: line.newCostPrice,
            salePrice: line.applyApprovedSalePrice && line.approvedSalePrice ? line.approvedSalePrice : line.currentSalePrice,
            lineTotal: line.calculatedLineTotal,
            discountPercent: line.discountPercent,
            discountAmount: line.discountAmount,
            isNewProduct: line.createAsNewProduct,
          });
        }

        // 3. Authoritative SAHAR.UZ Goods Receipt execution
        const receiptOut = db.recordInboundReceipt({
          type: 'waybill_ocr',
          arrivalDate,
          branch: withOverride.branch,
          supplier: supplierName,
          supplierId,
          supplierInn: withOverride.supplierInn,
          invoiceNumber: withOverride.invoiceNumber,
          items: receiptItems,
          idempotencyKey: `ai-smart-inv-${withOverride.id}`,
          createdBy: actorName,
          notes: options?.notes || withOverride.notes || `SAHAR AI Smart Invoice (${withOverride.fileName})`,
        });

        // 4. Optional explicitly approved retail price updates ONLY (never automatic!)
        for (const line of activeLines) {
          if (line.applyApprovedSalePrice && line.approvedSalePrice && line.approvedSalePrice > 0 && line.matchedProductId) {
            const p = db.getProductById(line.matchedProductId);
            if (p && p.price !== line.approvedSalePrice) {
              const oldPrice = p.price;
              const newPrice = Math.round(line.approvedSalePrice);
              db.updateProduct(p.id, { price: newPrice });
              db.insertAuditLog({
                admin_id: actor.userId || 'admin',
                admin_name: actorName,
                action: 'AI_INVOICE_APPROVED_SALE_PRICE',
                target_entity: `product:${p.id}`,
                previous_value: oldPrice,
                new_value: newPrice,
                details: `${p.name_uz}: sotuv narxi admin tasdig‘i bilan ${oldPrice.toLocaleString()} -> ${newPrice.toLocaleString()} so‘m ga yangilandi`,
              });
            }
          }
        }

        return {
          receipt: receiptOut.receipt,
          createdProductsCount,
          createdSupplierId,
          totalUnitsAdded: receiptItems.reduce((s, x) => s + x.quantity, 0),
          totalCostUzs: receiptItems.reduce((s, x) => s + (x.lineTotal || x.quantity * x.costPrice), 0),
        };
      });

      const finalized: SmartInvoiceRecord = {
        ...withOverride,
        status: 'APPROVED_AND_RECEIVED',
        goodsReceiptId: txResult.receipt.id,
        goodsReceiptNumber: txResult.receipt.receiptNumber,
        approvedById: actor.userId || 'admin',
        approvedByName: actorName,
        approvedAt: new Date().toISOString(),
        receiptResultSummary: {
          receiptId: txResult.receipt.id,
          receiptNumber: txResult.receipt.receiptNumber,
          createdProductsCount: txResult.createdProductsCount,
          createdSupplierId: txResult.createdSupplierId,
          totalCostUzs: txResult.totalCostUzs,
          totalUnitsAdded: txResult.totalUnitsAdded,
        },
      };

      db.upsertAiSmartInvoice(finalized);
      db.insertAiAuditLog({
        eventType: 'ACTION_EXECUTED',
        actorId: actor.userId || 'admin',
        actorName,
        actorRole: actor.userRole || 'admin',
        toolName: 'confirm_smart_invoice_receipt',
        details: `Smart Invoice kirim tasdiqlandi: ${finalized.goodsReceiptNumber} (${finalized.fileName}, ${txResult.totalUnitsAdded} birlik, ${txResult.totalCostUzs.toLocaleString()} so‘m, yangi tovar: ${txResult.createdProductsCount})`,
        metadata: {
          invoiceId: finalized.id,
          receiptId: finalized.goodsReceiptId,
          receiptNumber: finalized.goodsReceiptNumber,
          editsCount: finalized.editedFieldsHistory.length,
        },
      });

      return { success: true, invoice: finalized };
    } catch (err: any) {
      return {
        success: false,
        statusCode: 400,
        error: err?.message || 'Kirimni bajarishda tranzaksiya xatosi yuz berdi',
      };
    }
  },

  rejectInvoice(
    invoiceId: string,
    actor: UserAuthContext,
    reason?: string
  ): { success: boolean; invoice?: SmartInvoiceRecord; error?: string; statusCode?: number } {
    const existing = db.getAiSmartInvoiceById(invoiceId);
    if (!existing) return { success: false, statusCode: 404, error: 'Nakladnoy topilmadi' };
    if (existing.status === 'APPROVED_AND_RECEIVED') {
      return { success: false, statusCode: 409, error: 'Allaqachon kirim qilingan nakladnoyni bekor qilib bo‘lmaydi' };
    }

    const updated: SmartInvoiceRecord = {
      ...existing,
      status: 'REJECTED',
      rejectedById: actor.userId || 'admin',
      rejectedByName: actor.userName || 'Administrator',
      rejectedAt: new Date().toISOString(),
      rejectionReason: reason || 'Administrator tomonidan rad etildi',
    };
    db.upsertAiSmartInvoice(updated);

    db.insertAiAuditLog({
      eventType: 'ACTION_REJECTED',
      actorId: actor.userId || 'admin',
      actorName: actor.userName || 'Administrator',
      actorRole: actor.userRole || 'admin',
      toolName: 'reject_smart_invoice',
      details: `Smart Invoice rad etildi: ${updated.fileName} (${updated.rejectionReason})`,
      metadata: { invoiceId: updated.id },
    });

    return { success: true, invoice: updated };
  },

  async processSmartDocuments(
    files: ChatAttachmentPayload[],
    authContext: UserAuthContext,
    categoryHint?: SmartDocumentCategory,
    conversationId?: string,
    branch?: string
  ): Promise<{ documents: AiSmartDocumentRecord[]; invoices: SmartInvoiceRecord[] }> {
    const documents: AiSmartDocumentRecord[] = [];
    const invoices: SmartInvoiceRecord[] = [];
    const today = getTashkentDateString();

    for (const file of files) {
      const mime = (file.mimeType || '').toLowerCase().trim();
      const cleanB64 = String(file.base64Data || '').replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(cleanB64, 'base64');
      if (buffer.length === 0) continue;
      const contentHash = crypto.createHash('sha256').update(buffer).digest('hex');

      // Try deterministic structured text extraction or Gemini classification
      let extracted: Record<string, any> = {};
      let detectedCategory: SmartDocumentCategory = categoryHint || 'SUPPLIER_INVOICE';
      let modelUsed = 'structured_text_parser';

      if (file.extractedText && file.extractedText.trim().startsWith('{')) {
        try {
          extracted = JSON.parse(file.extractedText);
          if (extracted.category && !categoryHint) {
            detectedCategory = String(extracted.category).toUpperCase() as SmartDocumentCategory;
          }
        } catch {
          extracted = {};
        }
      } else if (!categoryHint) {
        const fn = (file.fileName || '').toLowerCase();
        if (/(kvitansiya|tolov|to['‘`]?lov|chek|receipt|payment)/i.test(fn)) detectedCategory = 'PAYMENT_RECEIPT';
        else if (/(xarajat|rasxod|expense|ijara|kommunal|elektr)/i.test(fn)) detectedCategory = 'EXPENSE_DOCUMENT';
        else if (/(shartnoma|dogovor|contract)/i.test(fn)) detectedCategory = 'CONTRACT';
        else if (/(inventar|reviziya|inventory_list|qoldiq)/i.test(fn)) detectedCategory = 'INVENTORY_LIST';
        else if (/(qaytar|vozvrat|return)/i.test(fn)) detectedCategory = 'RETURN_DOCUMENT';
        else if (/(moliya|hisobot|balans|financial|report)/i.test(fn)) detectedCategory = 'FINANCIAL_REPORT';
        else detectedCategory = 'SUPPLIER_INVOICE';
      }

      if (Object.keys(extracted).length === 0 && SUPPORTED_MIME_TYPES.has(mime)) {
        const ai = getAiClient();
        if (ai) {
          try {
            let inlineMime = mime;
            let inlineBase64 = cleanB64;
            if (mime !== 'application/pdf') {
              const proc = await processImageForOcr(buffer, mime);
              inlineMime = proc.mimeType;
              inlineBase64 = proc.base64Clean;
            }
            const cfg = db.getAiModelConfig();
            const model = cfg.primaryModel || 'gemini-4-hydrogen';
            const resp = await ai.models.generateContent({
              model,
              contents: [
                {
                  role: 'user',
                  parts: [
                    { inlineData: { mimeType: inlineMime, data: inlineBase64 } },
                    {
                      text: `Siz SAHAR.UZ hujjat tahlilchisisiz. Hujjat turini (SUPPLIER_INVOICE, PAYMENT_RECEIPT, EXPENSE_DOCUMENT, CONTRACT, INVENTORY_LIST, RETURN_DOCUMENT, FINANCIAL_REPORT) va asosiy rekvizitlarni JSON formatida ajrating: { category, documentNumber, documentDate, counterpartyName, totalAmount, currency, summary, orderOrReceiptRef, expenseCategory, lines: [] }.`,
                    },
                  ],
                },
              ],
              config: { responseMimeType: 'application/json' },
            });
            const raw = (resp.text || '').trim();
            if (raw) {
              extracted = JSON.parse(raw);
              modelUsed = model;
              if (!categoryHint && extracted.category) {
                detectedCategory = String(extracted.category).toUpperCase() as SmartDocumentCategory;
              }
            }
          } catch {
            // Fall through to SUPPLIER_INVOICE pipeline or structured metadata
          }
        }
      }

      if (detectedCategory === 'SUPPLIER_INVOICE') {
        const invList = await saharAiInvoiceService.processAttachments([file], authContext, conversationId, branch);
        for (const inv of invList) {
          invoices.push(inv);
          const docRec: AiSmartDocumentRecord = {
            id: `aidoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            category: 'SUPPLIER_INVOICE',
            fileName: inv.fileName,
            mimeType: inv.mimeType,
            fileSizeBytes: inv.fileSizeBytes,
            contentHash: inv.contentHash,
            ocrModel: inv.ocrModel,
            ocrConfidence: inv.ocrConfidence,
            documentNumber: inv.invoiceNumber,
            documentDate: inv.invoiceDate,
            counterpartyName: inv.matchedSupplierName || inv.supplierName,
            totalAmount: inv.calculatedGrandTotal,
            currency: inv.currency,
            extractedFields: { linesCount: inv.lines.length, supplierMatchStatus: inv.supplierMatchStatus },
            matchedRecords: inv.matchedSupplierId
              ? [{ domain: 'SUPPLIERS', id: inv.matchedSupplierId, label: inv.matchedSupplierName || '' }]
              : [],
            discrepancies: inv.validationSummary.criticalIssues,
            validationIssues: inv.validationSummary.warnings,
            status: 'ANALYZED',
            uploadedById: authContext.userId || 'admin',
            uploadedByName: authContext.userName || 'Administrator',
            uploadedAt: new Date().toISOString(),
          };
          db.upsertAiSmartDocument(docRec);
          documents.push(docRec);
        }
        continue;
      }

      const totalAmount = Number(extracted.totalAmount || extracted.amount || 0);
      const counterpartyName = extracted.counterpartyName ? String(extracted.counterpartyName) : undefined;
      const docNumber = extracted.documentNumber ? String(extracted.documentNumber) : undefined;
      const docDate = extracted.documentDate ? String(extracted.documentDate).slice(0, 10) : today;
      const matchedRecords: AiSmartDocumentRecord['matchedRecords'] = [];
      const discrepancies: string[] = [];
      const validationIssues: string[] = [];

      if (counterpartyName) {
        const sup = db.getSuppliers().find((s) => normalizeText(s.name).includes(normalizeText(counterpartyName)));
        if (sup) matchedRecords.push({ domain: 'SUPPLIERS', id: sup.id, label: sup.name });
      }
      if (extracted.orderOrReceiptRef) {
        const ref = String(extracted.orderOrReceiptRef).toLowerCase();
        const ord = db.getOrders().find((o) => String(o.orderNumber || o.id).toLowerCase() === ref);
        if (ord) matchedRecords.push({ domain: 'ORDERS', id: ord.id, label: `#${ord.orderNumber || ord.id}` });
      }

      let recommendedActionType: AiSmartDocumentRecord['recommendedActionType'];
      let recommendedActionPayload: Record<string, any> | undefined;

      if (detectedCategory === 'EXPENSE_DOCUMENT' || detectedCategory === 'PAYMENT_RECEIPT') {
        if (totalAmount > 0) {
          recommendedActionType = 'CREATE_EXPENSE_FROM_DOC';
          recommendedActionPayload = {
            category: extracted.expenseCategory || (detectedCategory === 'PAYMENT_RECEIPT' ? 'To‘lov kvitansiyasi' : 'Do‘kon xarajati'),
            amount: totalAmount,
            paymentMethod: extracted.paymentMethod || 'BANK_TRANSFER',
            date: docDate,
            description: `${counterpartyName || file.fileName} (${docNumber || docDate})`,
            branch: branch || authContext.branch || 'Bosh do‘kon (Chirchiq)',
          };
        } else {
          validationIssues.push('Hujjat summasi aniqlanmadi');
        }
      } else if (detectedCategory === 'RETURN_DOCUMENT') {
        recommendedActionType = 'RECORD_RETURN_DOC';
        recommendedActionPayload = {
          orderOrReceipt: extracted.orderOrReceiptRef || docNumber || '',
          amount: totalAmount,
          reason: extracted.summary || 'Hujjat asosida qaytarish',
        };
      }

      const docId = `aidoc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (recommendedActionPayload) recommendedActionPayload.documentId = docId;

      const docRecord: AiSmartDocumentRecord = {
        id: docId,
        category: detectedCategory,
        fileName: file.fileName,
        mimeType: file.mimeType,
        fileSizeBytes: buffer.length,
        contentHash,
        ocrModel: modelUsed,
        ocrConfidence: Number(extracted.confidence ?? 0.9),
        documentNumber: docNumber,
        documentDate: docDate,
        counterpartyName,
        totalAmount,
        currency: String(extracted.currency || 'UZS'),
        extractedFields: extracted,
        matchedRecords,
        discrepancies,
        validationIssues,
        recommendedActionType,
        recommendedActionPayload,
        status: recommendedActionType ? 'PENDING_APPROVAL' : 'ANALYZED',
        uploadedById: authContext.userId || 'admin',
        uploadedByName: authContext.userName || 'Administrator',
        uploadedAt: new Date().toISOString(),
      };
      db.upsertAiSmartDocument(docRecord);
      documents.push(docRecord);
    }

    return { documents, invoices };
  },
};
