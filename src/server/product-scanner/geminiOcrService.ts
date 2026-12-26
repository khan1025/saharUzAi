import { GoogleGenAI } from '@google/genai';
import { OcrPackageResult, ConfidenceLevel, NutritionData } from './types';

function parseDateStringToIso(dateStr: string): string | null {
  if (!dateStr || dateStr.trim().toLowerCase() === 'unknown' || dateStr.trim().toLowerCase() === 'null') {
    return null;
  }
  const clean = dateStr.trim();

  // Match DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = clean.match(/^(\d{1,2})[./\-](\d{1,2})[./\-](\d{2,4})$/);
  if (dmyMatch) {
    let day = dmyMatch[1].padStart(2, '0');
    let month = dmyMatch[2].padStart(2, '0');
    let year = dmyMatch[3];
    if (year.length === 2) {
      year = `20${year}`;
    }
    return `${year}-${month}-${day}`;
  }

  // Match YYYY-MM-DD
  const ymdMatch = clean.match(/^(\d{4})[./\-](\d{1,2})[./\-](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, '0');
    const day = ymdMatch[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return clean;
}

function normalizeDisplayDate(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const iso = parseDateStringToIso(dateStr);
  if (!iso || !iso.includes('-')) return dateStr;
  const parts = iso.split('-');
  if (parts.length === 3) {
    return `${parts[2]}.${parts[1]}.${parts[0]}`; // DD.MM.YYYY
  }
  return dateStr;
}

export async function processPackageOcr(
  imageBuffer: Buffer,
  mimeType: string = 'image/jpeg'
): Promise<OcrPackageResult> {
  const base64Image = imageBuffer.toString('base64');

  const systemInstruction = `Siz SAHAR.UZ do'koni uchun oziq-ovqat va tovar qadoqlarini o'quvchi professional OCR/Vision tahlilchisisiz.

MUHIM XAVFSIZLIK VA ANIQLIK QOIDALARI:
1. HECH QACHON O'YLAB TOPMANG (NO HALLUCINATION). Agar qadoqda sana (ishlab chiqarilgan, yaroqlilik) yoki LOT/partiya raqami ko'rinmasa, aniq "null" deb qaytaring. Taxmin qilib sana yozish QAT'IYAN TAQIQLANADI!
2. Ishlab chiqarilgan sana (production_date) va yaroqlilik sanasi (expiration_date)ni DD.MM.YYYY formatida qaytaring.
3. Agar "Yaroqlilik muddati 12 oy" deb yozilgan bo'lsa va ishlab chiqarilgan sana ko'rinsa, yaroqlilik sanasini hisoblab bering va calculated_expiry_from_shelf_life: true qiling.
4. Yaroqlilik sanasi ishlab chiqarilgan sanadan oldin bo'lishi mumkin emas!
5. Barcha maydonlar uchun ishonchlilik (confidence) darajasini belgilang: HIGH, MEDIUM, LOW, UNKNOWN.

Javobni FAQAT toza JSON formatida quyidagi tuzilmada qaytaring:
{
  "product_name": string | null,
  "brand": string | null,
  "weight_volume": string | null,
  "ingredients": string | null,
  "allergens": string | null,
  "manufacturer": string | null,
  "country_of_origin": string | null,
  "production_date": string | null,
  "expiration_date": string | null,
  "lot_number": string | null,
  "storage_conditions": string | null,
  "nutrition": {
    "energy": string | null,
    "proteins": string | null,
    "fat": string | null,
    "carbohydrates": string | null
  },
  "calculated_expiry_from_shelf_life": boolean,
  "confidence_map": {
    "product_name": "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN",
    "production_date": "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN",
    "expiration_date": "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN",
    "lot_number": "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN",
    "ingredients": "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN"
  }
}`;

  if (!process.env.GEMINI_API_KEY) {
    return {
      success: false,
      confidenceMap: {},
      warningNotes: ['GEMINI_API_KEY sozlanmagan. AI OCR vaqtincha mavjud emas.'],
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const modelCandidates = ['gemini-3.8-flash', 'gemini-flash-latest'];
    let responseText = '';
    let lastError: any = null;

    for (const candidateModel of modelCandidates) {
      try {
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: base64Image,
                  },
                },
                {
                  text: 'Qadoqdagi barcha matn va sanalarni tahlil qiling. Hech qanday maʼlumotni oʻylab topmang.',
                },
              ],
            },
          ],
          config: {
            systemInstruction,
            temperature: 0.1, // Low temperature for high factual accuracy
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingBudget: 0 },
          },
        });

        responseText = response.text || '';
        if (responseText.trim()) break;
      } catch (mErr) {
        lastError = mErr;
      }
    }

    if (!responseText.trim()) {
      throw lastError || new Error('Barcha AI OCR modellari javob bermadi');
    }

    let parsed: any;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      const match = responseText.match(/\{[\s\S]*\}/);
      if (match) {
        parsed = JSON.parse(match[0]);
      } else {
        throw new Error('AI OCR javobini JSON formatida o‘qib bo‘lmadi');
      }
    }

    const prodDate = normalizeDisplayDate(parsed.production_date);
    const expDate = normalizeDisplayDate(parsed.expiration_date);
    const lotNumber = parsed.lot_number ? String(parsed.lot_number).trim() : null;

    // Strict Date Validation
    let dateValidationError: string | undefined = undefined;
    if (prodDate && expDate) {
      const pIso = parseDateStringToIso(prodDate);
      const eIso = parseDateStringToIso(expDate);
      if (pIso && eIso && eIso < pIso) {
        dateValidationError = `Xatolik: Yaroqlilik sanasi (${expDate}) ishlab chiqarilgan sanadan (${prodDate}) oldin bo‘lishi mumkin emas!`;
      }
    }

    const confidenceMap: Record<string, ConfidenceLevel> = {
      product_name: parsed.confidence_map?.product_name || (parsed.product_name ? 'HIGH' : 'UNKNOWN'),
      production_date: parsed.confidence_map?.production_date || (prodDate ? 'HIGH' : 'UNKNOWN'),
      expiration_date: parsed.confidence_map?.expiration_date || (expDate ? 'HIGH' : 'UNKNOWN'),
      lot_number: parsed.confidence_map?.lot_number || (lotNumber ? 'HIGH' : 'UNKNOWN'),
      ingredients: parsed.confidence_map?.ingredients || (parsed.ingredients ? 'HIGH' : 'UNKNOWN'),
    };

    return {
      success: true,
      productName: parsed.product_name || undefined,
      brand: parsed.brand || undefined,
      weightVolume: parsed.weight_volume || undefined,
      ingredients: parsed.ingredients || undefined,
      allergens: parsed.allergens || undefined,
      manufacturer: parsed.manufacturer || undefined,
      countryOfOrigin: parsed.country_of_origin || undefined,
      productionDate: prodDate,
      expirationDate: expDate,
      lotNumber,
      storageConditions: parsed.storage_conditions || undefined,
      nutrition: parsed.nutrition as NutritionData | undefined,
      calculatedExpiryFromShelfLife: Boolean(parsed.calculated_expiry_from_shelf_life),
      confidenceMap,
      dateValidationError,
      rawText: responseText,
    };
  } catch (err: any) {
    console.error('[Gemini OCR Error]', err);
    return {
      success: false,
      confidenceMap: {},
      warningNotes: [`Qadoqni o‘qishda xatolik: ${err.message}`],
    };
  }
}
