import { GoogleGenAI } from '@google/genai';
import { processImageForOcr } from './ocrImageProcessor';
import {
  normalizePaymentMark,
  extractWeightFromProductName,
  extractPackagingPattern,
  isPackagedBeverage,
  SaharStandardPaymentCode,
} from '../utils/saharWeightAndPricing';

export interface RawOcrItem {
  name: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  totalPrice: number;
  originalPrice?: number;
  discountPercent?: number;
  discountAmount?: number;
  discountFormula?: string;
  barcode?: string;
  confidence?: number;
  handwrittenPrice?: number | null;
  detectedWeightKg?: number | null;
  unitsPerPackage?: number;
  unitType?: string;
  baseUnit?: string;
}

export interface StructuredOcrResponse {
  success: boolean;
  documentDate: string | null;
  supplier: string | null;
  supplierInn?: string | null;
  invoiceNumber?: string | null;
  items: RawOcrItem[];
  totalQuantity: number;
  grandTotal: number;
  detectedPaymentMethod?: SaharStandardPaymentCode | null;
  rawPaymentNote?: string | null;
  paymentConfidence?: number;
  requiresReview: boolean;
  errors: string[];
  modelUsed: string;
  processingTimeMs: number;
  retryCount: number;
}

const OCR_SYSTEM_PROMPT = `Siz O'zbekistondagi do'kon va omborxona nakladnoylari, tovar-transport yuk xatlari (TTN), schyot-fakturalar, kassa va tovar cheklarini professional darajada tahlil qiluvchi AI OCR tizimisiz.

VAZIFA:
Suratdagi hujjatdan barcha tovarlar ro'yxatini, soni, narxlari, yakuniy summalarini hamda HUJJAT OXIRIDAGI / "Приняil:" JOYIDAGI TO'LOV BELGISINI aniq ajratib oling.
Rus tilidagi nakladnoylar, kirill alifbosi, o'zbekcha va ruscha mahsulot nomlari, qo'lda yozilgan izohlar hamda jadvallarni to'liq o'qing.

JADVAL USTUNLARI (quyidagilarni o'zaro adashtirmasdan ajrating):
- № : Qator raqami
- Наименование : Mahsulotning to'liq nomi (masalan: "Padushka choko 2kg classic", "Qarsildo Toshkent 2.5kg", "SNIKERS (3kg)")
- Блок / Упаковка / Ед. изм. : Qadoq yoki o'lchov birligi ("dona", "blok", "kg", "karobka", "pachka", "banka", "litr")
- Кол-во : Miqdor (faqat raqam, masalan: 1, 48, 12, 10.5)
- Цена : Birlik xarid narxi (so'mda, masalan: 80000, 3300)
- Сумма : Ushbu qatorning jami xarid summasi (Кол-во * Цена, masalan: 80000, 158400)
- Скидка / Chegirma : Agar nakladnoyda chegirma foizi yoki summasi aniq ko'rsatilgan bo'lsa (masalan: 5%, 8%+4%+1%), "discountPercent": 5 yoki "discountFormula": "8% + 4% + 1%", "discountAmount": summa qilib oling. Agar chegirma ko'rsatilmagan bo'lsa, chegirma yozmang yoki 0 bering (o'zingizdan asossiz chegirma to'qimang!).
- RUCHKADA YOZILGAN SOTILISH NARXI (handwrittenPrice):
  Qator oxirida yoki yonida ruchka bilan (qo'lda) yozilgan sotilish narxi bo'lsa, uni "handwrittenPrice": 4000 qilib oling. Agar ruchka bilan yozilmagan bo'lsa, null bering.

HUJJAT REKVIZITLARI:
- Sana (documentDate): "YYYY-MM-DD" formatida (masalan: 23.10.2026 bo'lsa -> "2026-10-23")
- Hujjat raqami (invoiceNumber): masalan "№25358"
- Yetkazib beruvchi (supplier): Korxona, MCHJ, distribyutor yoki brend nomi (masalan: "BRANDO shirinliklari")
- Umumiy miqdor (totalQuantity): Jami tovarlar soni yig'indisi
- Yakuniy summa (grandTotal): Nakladnoyning yakuniy jami summasi (masalan: 827000)

TO'LOV VA QABUL QILISH BELGISI (detectedPaymentMethod & rawPaymentNote):
Hujjatning pastki qismida, jadval ostida yoki "Принял:", "Оплачено:", "To'lov:", "Подпись:" yonida ruchka bilan yoki pechatda yozilgan qisqartmani o'qing:
- "пер", "PER", "перечисление", "банк" -> detectedPaymentMethod: "PER", rawPaymentNote: "пер"
- "кас", "KAS", "наличные", "накт", "naqd" -> detectedPaymentMethod: "KAS", rawPaymentNote: "кас"
- "клик", "KLIK", "click", "payme" -> detectedPaymentMethod: "KLIK", rawPaymentNote: "клик"
- "карз", "qarz", "долг", "QARZ" -> detectedPaymentMethod: "QARZ", rawPaymentNote: "карз"
- "уй", "UY", "uy", "eski pul", "старые" -> detectedPaymentMethod: "UY", rawPaymentNote: "уй"
paymentConfidence: ushbu yozuvni aniqlash ishonchliligi (0.0 dan 1.0 gacha, masalan 0.95).

QAT'IY QOIDALAR:
1. Bitta mahsulotning nomi, miqdori, narxi va summasi aynan bitta obyektda bo'lsin.
2. Har bir qatorda tekshiring: totalPrice = quantity * unitPrice.
3. Tovar nomida og'irlik ko'rsatilgan bo'lsa (masalan: 2.5kg, 3kg, 3,5 kg), uni ham o'z holicha saqlang.
4. Agar biror qiymat aniq ko'rinmasa yoki yo'q bo'lsa, uni null qoldiring yoki bo'sh qator bering, o'zingizdan to'qimang.
5. Javobni FAQAT toza JSON formatida qaytaring, hech qanday markdown belgilari yoki izoh yozmang.

KUTILAYOTGAN JSON STRUKTURASI:
{
  "documentDate": "YYYY-MM-DD",
  "supplier": "Yetkazib beruvchi nomi yoki null",
  "supplierInn": "INN yoki null",
  "invoiceNumber": "Nakladnoy raqami yoki null",
  "items": [
    {
      "name": "Qarsildo Toshkent 2.5kg",
      "quantity": 1,
      "unit": "karobka",
      "unitPrice": 80000,
      "totalPrice": 80000,
      "handwrittenPrice": null,
      "barcode": "",
      "confidence": 0.98
    }
  ],
  "totalQuantity": 10,
  "grandTotal": 827000,
  "detectedPaymentMethod": "PER",
  "rawPaymentNote": "пер",
  "paymentConfidence": 0.96
}`;

/**
 * Executes resilient OCR extraction using Google Gemini with:
 * - Multi-model fallback cascade (gemini-3.1-flash-lite -> gemini-3.8-flash -> gemini-flash-latest)
 * - Exponential backoff retry on temporary spikes (503 / 429)
 * - Clean JSON extraction
 * - Mathematical cross-verification
 */
export async function executeWaybillOcr(
  imageBuffer: Buffer,
  mimeType: string,
  requestId: string
): Promise<StructuredOcrResponse> {
  const startTime = Date.now();
  let retryCount = 0;

  if (!process.env.GEMINI_API_KEY) {
    throw new Error('AI OCR sozlanmagan: GEMINI_API_KEY tizimda mavjud emas.');
  }

  // Pre-process image with Sharp (rotate EXIF, sharpen, contrast, convert HEIC if needed)
  const processed = await processImageForOcr(imageBuffer, mimeType);

  console.log(`[OCR_IMAGE_PREPARED] Request: ${requestId} | Original: ${processed.originalSizeKb}KB | Processed: ${processed.processedSizeKb}KB | Dimensions: ${processed.width}x${processed.height} | HEIC: ${processed.isHeic}`);

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const imagePart = {
    inlineData: {
      mimeType: processed.mimeType,
      data: processed.base64Clean,
    },
  };

  const textPart = { text: OCR_SYSTEM_PROMPT };

  // Preferred cascade: flash-lite has maximum quota & latency < 1s, followed by flash 3.8 and latest
  const candidateModels = [
    'gemini-3.1-flash-lite',
    'gemini-3.8-flash',
    'gemini-flash-latest',
  ];

  let lastError: any = null;
  let parsedJson: any = null;
  let successfulModel = '';

  for (const modelName of candidateModels) {
    const maxAttemptsForModel = 2;
    for (let attempt = 1; attempt <= maxAttemptsForModel; attempt++) {
      try {
        console.log(`[OCR_ATTEMPT] Request: ${requestId} | Model: ${modelName} | Attempt: ${attempt}`);
        const callStart = Date.now();

        const response = await ai.models.generateContent({
          model: modelName,
          contents: { parts: [imagePart, textPart] },
          config: {
            responseMimeType: 'application/json',
          },
        });

        const duration = Date.now() - callStart;
        const responseText = response.text?.trim() || '';

        if (!responseText) {
          throw new Error('Modeldan bo‘sh javob qaytdi.');
        }

        // Clean any code fences
        const cleanJsonStr = responseText
          .replace(/```(?:json)?/gi, '')
          .replace(/```/g, '')
          .trim();

        const firstBrace = cleanJsonStr.indexOf('{');
        const lastBrace = cleanJsonStr.lastIndexOf('}');
        if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
          throw new Error('Javobda JSON formati topilmadi.');
        }

        const validSubstring = cleanJsonStr.substring(firstBrace, lastBrace + 1);
        parsedJson = JSON.parse(validSubstring);

        if (parsedJson && (Array.isArray(parsedJson.items) || Array.isArray(parsedJson.products))) {
          successfulModel = modelName;
          console.log(`[OCR_SUCCESS] Request: ${requestId} | Model: ${modelName} in ${duration}ms | Items: ${(parsedJson.items || parsedJson.products).length}`);
          break;
        } else {
          throw new Error('JSON formatida items ro‘yxati topilmadi.');
        }
      } catch (err: any) {
        lastError = err;
        const errMsg = err?.message || String(err);
        const status = err?.status || err?.code || (errMsg.includes('503') ? 503 : (errMsg.includes('429') ? 429 : 500));
        console.warn(`[OCR_WARNING] Request: ${requestId} | Model: ${modelName} Attempt ${attempt} failed: ${status} - ${errMsg.slice(0, 160)}`);

        // Check if temporary demand spike or rate limit
        if (status === 503 || status === 429 || errMsg.includes('high demand') || errMsg.includes('UNAVAILABLE') || errMsg.includes('RESOURCE_EXHAUSTED')) {
          retryCount++;
          if (attempt < maxAttemptsForModel) {
            // Short backoff before next attempt
            await new Promise((r) => setTimeout(r, 600 * attempt));
            continue;
          }
        }
        // If other error or exhausted attempts, break to next model in cascade
        break;
      }
    }

    if (parsedJson) {
      break;
    }
  }

  // If all models failed, evaluate exact cause
  if (!parsedJson) {
    const errorDetails = lastError?.message || 'Noma’lum xatolik';
    console.error(`[OCR_FAILURE] All models failed for request: ${requestId}. Error: ${errorDetails}`);

    if (errorDetails.includes('503') || errorDetails.includes('high demand') || errorDetails.includes('UNAVAILABLE')) {
      throw new Error('AI serverlarida vaqtinchalik yuqori yuklama (503). Iltimos, bir ozdan so‘ng qayta urinib ko‘ring.');
    }
    if (errorDetails.includes('429') || errorDetails.includes('RESOURCE_EXHAUSTED') || errorDetails.includes('quota')) {
      throw new Error('AI xizmati limiti tugagan (429). Iltimos, bir necha daqiqadan so‘ng qayta urinib ko‘ring.');
    }
    if (errorDetails.includes('API_KEY') || errorDetails.includes('UNAUTHENTICATED')) {
      throw new Error('AI xizmati autentifikatsiyasi xato (API kalit tekshirilishi kerak).');
    }
    throw new Error(`Nakladnoyni tahlil qilishda xatolik yuz berdi: ${errorDetails.slice(0, 180)}`);
  }

  // Normalize parsed items
  const rawItemList: any[] = Array.isArray(parsedJson.items) ? parsedJson.items : (parsedJson.products || []);
  const normalizedItems: RawOcrItem[] = [];
  const errors: string[] = [];

  for (let i = 0; i < rawItemList.length; i++) {
    const it = rawItemList[i];
    if (!it) continue;
    const name = String(it.name || it.productName || it.наименование || '').trim();
    if (!name) continue;

    const quantity = typeof it.quantity === 'number'
      ? it.quantity
      : parseFloat(String(it.quantity || it.кол_во || it.soni || 1).replace(',', '.')) || 1;

    const unitPrice = typeof it.unitPrice === 'number'
      ? it.unitPrice
      : (typeof it.price === 'number'
          ? it.price
          : parseFloat(String(it.unitPrice || it.price || it.цена || it.narxi || 0).replace(/[^0-9.]/g, '')) || 0);

    let totalPrice = typeof it.totalPrice === 'number'
      ? it.totalPrice
      : (typeof it.sum === 'number'
          ? it.sum
          : parseFloat(String(it.totalPrice || it.sum || it.сумма || it.jami || 0).replace(/[^0-9.]/g, '')) || 0);

    // Mathematical check
    const calculatedLineTotal = Math.round(quantity * unitPrice);
    if (!totalPrice && calculatedLineTotal > 0) {
      totalPrice = calculatedLineTotal;
    } else if (totalPrice > 0 && calculatedLineTotal > 0 && Math.abs(totalPrice - calculatedLineTotal) > 10) {
      errors.push(`Qator #${i + 1} (${name}): narx (${unitPrice}) * miqdor (${quantity}) = ${calculatedLineTotal}, lekin nakladnoyda ${totalPrice} ko‘rsatilgan.`);
    }

    const rawHw = it.handwrittenPrice || it.handwritten_price || it.ruchkada_narx || it.ручкой;
    const parsedHw = typeof rawHw === 'number' ? rawHw : parseFloat(String(rawHw || '').replace(/[^0-9.]/g, ''));
    const handwrittenPrice = parsedHw && parsedHw > 0 ? parsedHw : null;
    const detectedWeightKg = extractWeightFromProductName(name);
    const packagingInfo = extractPackagingPattern(name, it.unit || it.блок || it.ед_изм);

    let assignedUnit = it.unit || it.блок || (detectedWeightKg ? 'kg' : 'dona');
    if (packagingInfo?.isPackagedProduct) {
      assignedUnit = packagingInfo.packageType === 'box' ? 'karobka' : (packagingInfo.packageType === 'pack' ? 'pachka' : 'blok');
    }

    // Discount parsing (only if explicitly present in invoice)
    const rawDiscPct = it.discountPercent || it.discount_percent || it.скидка_процент || it.скидка;
    const parsedDiscPct = typeof rawDiscPct === 'number' ? rawDiscPct : parseFloat(String(rawDiscPct || '').replace(/[^0-9.]/g, ''));
    const discountPercent = !isNaN(parsedDiscPct) && parsedDiscPct > 0 ? parsedDiscPct : 0;

    const rawDiscAmt = it.discountAmount || it.discount_amount || it.скидка_сумма;
    const parsedDiscAmt = typeof rawDiscAmt === 'number' ? rawDiscAmt : parseFloat(String(rawDiscAmt || '').replace(/[^0-9.]/g, ''));
    const discountAmount = !isNaN(parsedDiscAmt) && parsedDiscAmt > 0 ? parsedDiscAmt : 0;

    const rawFormula = it.discountFormula || it.discount_formula || it.формула_скидки;
    const discountFormula = typeof rawFormula === 'string' && rawFormula.trim() ? rawFormula.trim() : undefined;

    const originalPrice = it.originalPrice || it.listPrice || (discountPercent > 0 && unitPrice ? Math.round(unitPrice / (1 - discountPercent / 100)) : undefined);

    normalizedItems.push({
      name,
      quantity,
      unit: assignedUnit,
      unitPrice,
      totalPrice,
      originalPrice,
      discountPercent,
      discountAmount,
      discountFormula,
      handwrittenPrice: handwrittenPrice && handwrittenPrice > 0 ? Math.round(handwrittenPrice) : null,
      barcode: it.barcode || '',
      confidence: typeof it.confidence === 'number' ? it.confidence : 0.95,
      detectedWeightKg: detectedWeightKg || null,
      unitsPerPackage: packagingInfo?.unitsPerPackage,
      unitType: packagingInfo?.packageType || (detectedWeightKg ? 'kg' : 'item'),
      baseUnit: packagingInfo?.baseUnit || (detectedWeightKg ? 'kg' : 'dona'),
    });
  }

  if (normalizedItems.length === 0) {
    throw new Error('Hujjatdan nakladnoy jadvali yoki tovarlar ro‘yxati ajratib olinmadi. Iltimos, jadval aniq ko‘ringan rasm yuklang.');
  }

  // Calculate sum of quantities and sum of prices
  const sumQuantities = normalizedItems.reduce((acc, it) => acc + (it.quantity || 0), 0);
  const sumTotals = normalizedItems.reduce((acc, it) => acc + (it.totalPrice || 0), 0);

  const parsedTotalQty = typeof parsedJson.totalQuantity === 'number' ? parsedJson.totalQuantity : sumQuantities;
  const parsedGrandTotal = typeof parsedJson.grandTotal === 'number' ? parsedJson.grandTotal : (typeof parsedJson.total === 'number' ? parsedJson.total : sumTotals);

  if (Math.abs(sumQuantities - parsedTotalQty) > 0.01) {
    errors.push(`Jami miqdor mos kelmadi: Qatorlar yig'indisi ${sumQuantities}, hujjatdagi jami ${parsedTotalQty}.`);
  }
  if (Math.abs(sumTotals - parsedGrandTotal) > 100) {
    errors.push(`Yakuniy summa mos kelmadi: Qatorlar summasi ${sumTotals} so'm, hujjatdagi jami ${parsedGrandTotal} so'm.`);
  }

  // Payment note and method normalization
  const rawPaymentNote = parsedJson.rawPaymentNote || parsedJson.paymentNote || parsedJson.payment_mark || parsedJson.принял || null;
  const detectedPaymentMethod =
    normalizePaymentMark(parsedJson.detectedPaymentMethod) ||
    normalizePaymentMark(rawPaymentNote);
  const paymentConfidence = typeof parsedJson.paymentConfidence === 'number'
    ? parsedJson.paymentConfidence
    : (detectedPaymentMethod ? 0.95 : 0);

  const requiresReview = errors.length > 0;
  const totalDuration = Date.now() - startTime;

  return {
    success: true,
    documentDate: parsedJson.documentDate || parsedJson.invoiceDate || null,
    supplier: parsedJson.supplier || null,
    supplierInn: parsedJson.supplierInn || null,
    invoiceNumber: parsedJson.invoiceNumber || null,
    items: normalizedItems,
    totalQuantity: parsedTotalQty,
    grandTotal: parsedGrandTotal,
    detectedPaymentMethod,
    rawPaymentNote,
    paymentConfidence,
    requiresReview,
    errors,
    modelUsed: successfulModel,
    processingTimeMs: totalDuration,
    retryCount,
  };
}
