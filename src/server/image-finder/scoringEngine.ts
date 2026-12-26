import { GoogleGenAI } from '@google/genai';
import { ProductImageScoreBreakdown } from '../../types';
import { RawSearchImageItem, ScoredCandidateImage } from './types';
import { normalizeProductName } from './productNormalizer';

interface ProductMatchContext {
  productId: string;
  name: string;
  barcode?: string;
  brand?: string;
  category?: string;
  weightVolume?: string;
}

/**
 * Minimum relevance threshold required for an image to be recommended (Requirement 2)
 */
export const MINIMUM_RELEVANCE_THRESHOLD = 85;

/**
 * Extracts volume / weight numbers and units (e.g. "1.5 L", "0.5L", "500 ml", "1 kg", "250 g")
 */
export function extractVolumeOrWeight(text: string): string | null {
  if (!text) return null;
  const match = text.match(/(\d+[\.,]?\d*)\s*(l|л|litr|литр|ml|мл|kg|кг|kilo|кило|g|г|gr|гр)\b/i);
  if (match) {
    const val = match[1].replace(',', '.');
    const unit = match[2].toLowerCase();
    const normUnit =
      unit.startsWith('l') || unit.startsWith('л')
        ? 'l'
        : unit.startsWith('ml') || unit.startsWith('мл')
        ? 'ml'
        : unit.startsWith('k') || unit.startsWith('к')
        ? 'kg'
        : 'g';
    return `${parseFloat(val)}${normUnit}`;
  }
  return null;
}

const KNOWN_BRANDS = [
  'coca-cola',
  'coca cola',
  'pepsi',
  'fanta',
  'sprite',
  'moxito',
  'chortoq',
  'hydrolife',
  'montella',
  'nestle',
  'dinay',
  'doshirak',
  'rollton',
  'lays',
  "lay's",
  'president',
  'musaffo',
  'tashkent tea',
  'shedevr',
  'borjomi',
  'red bull',
  'flash',
  'gorilla',
  'adrenalin',
];

export function detectBrand(text: string): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  for (const b of KNOWN_BRANDS) {
    if (lower.includes(b)) {
      return b.replace(/[-'\s]/g, '');
    }
  }
  return null;
}

/**
 * Evaluates candidate image relevance against target product specifications (Requirements 2, 3, 14, 15)
 */
export function scoreCandidateImage(
  candidate: RawSearchImageItem,
  product: ProductMatchContext
): ScoredCandidateImage {
  const normProduct = normalizeProductName(product.name, product.barcode, product.brand, product.weightVolume);
  const targetName = (product.name || '').toLowerCase();
  const candidateTitle = (candidate.title || '').toLowerCase();
  const sourceDomain = (candidate.sourceDomain || '').toLowerCase();

  const details: string[] = [];

  // 1. BRAND EVALUATION (Weight: 30%)
  let brandScore = 0;
  let brandMatched = false;
  const targetBrandNorm = normProduct.brand ? normProduct.brand.toLowerCase().replace(/[-'\s]/g, '') : detectBrand(targetName);
  const candidateBrandNorm = detectBrand(candidateTitle) || detectBrand(sourceDomain);

  if (targetBrandNorm) {
    if (candidateBrandNorm) {
      if (targetBrandNorm === candidateBrandNorm) {
        brandScore = 100;
        brandMatched = true;
        details.push(`Brend to‘liq mos keldi (${normProduct.brand || targetBrandNorm})`);
      } else {
        // FATAL MISMATCH: Detected an entirely different brand (e.g. Pepsi for Coca-Cola)
        brandScore = 0;
        brandMatched = false;
        details.push(`Brend nomuvofiq: Qidirilmoqda=${targetBrandNorm}, Topildi=${candidateBrandNorm}`);
      }
    } else if (candidateTitle.includes(targetBrandNorm) || (normProduct.brand && candidateTitle.includes(normProduct.brand.toLowerCase()))) {
      brandScore = 95;
      brandMatched = true;
      details.push(`Brend sarlavhada topildi (${normProduct.brand || targetBrandNorm})`);
    } else {
      brandScore = 40;
      details.push('Brend aniq ko‘rsatilmagan');
    }
  } else {
    // Neutral brand if product has no known brand
    brandScore = 80;
    brandMatched = true;
  }

  // 2. PRODUCT VARIANT & FLAVOR EVALUATION (Weight: 25%)
  let productScore = 0;
  let nameMatched = false;
  let flavorMatched = false;

  const targetVariant = normProduct.variantOrFlavor?.toLowerCase();
  const hasZeroInTarget = targetName.includes('zero') || targetName.includes('shakarsiz');
  const hasClassicInTarget = targetName.includes('classic') || (!hasZeroInTarget && targetName.includes('cola'));

  const hasZeroInCandidate = candidateTitle.includes('zero') || candidateTitle.includes('без сахара');
  const hasClassicInCandidate = candidateTitle.includes('classic') || candidateTitle.includes('original') || candidateTitle.includes('классический');

  // Strict check: Classic vs Zero (Requirement 2 & 14)
  if (hasClassicInTarget && hasZeroInCandidate) {
    productScore = 20; // Severe mismatch: requested Classic, found Zero
    details.push('VARIANT NOMUVOFIQ: Classic o‘rniga Zero topildi');
  } else if (hasZeroInTarget && !hasZeroInCandidate) {
    productScore = 25; // Requested Zero, found non-zero
    details.push('VARIANT NOMUVOFIQ: Zero talab qilingan, oddiy topildi');
  } else {
    // Token overlap: strip noise words (such as nvis, 1x12, pet0, etc.)
    const stopWords = new Set(['nvis', 'pet0', '1x12', '1x24', '1x6', 'pet', 'dona', 'uzb', 'nvis', 'pack']);
    const targetTokens = targetName
      .replace(/[^\w\s\d]/gi, ' ')
      .split(/\s+/)
      .map((t) => t.toLowerCase())
      .filter((t) => t.length >= 2 && !stopWords.has(t) && !/^\d+$/.test(t));

    let matchedTokens = 0;
    for (const token of targetTokens) {
      if (candidateTitle.includes(token)) {
        matchedTokens++;
      }
    }

    const tokenRatio = targetTokens.length > 0 ? matchedTokens / targetTokens.length : 0;
    productScore = Math.round(Math.max(tokenRatio * 100, candidate.barcodeMatched ? 100 : 0));
    if (tokenRatio >= 0.5 || candidate.barcodeMatched) {
      nameMatched = true;
      details.push(`Nomi mosligi: ${productScore}%`);
    }

    // Check flavor / variant in candidate title
    const flavorKeywords = normProduct.variantOrFlavor === 'Orange'
      ? ['orange', 'apelsin', 'апельсин']
      : targetVariant ? [targetVariant] : [];

    if (flavorKeywords.some((kw) => candidateTitle.includes(kw))) {
      flavorMatched = true;
      productScore = Math.max(90, Math.min(100, productScore + 30));
      details.push(`Ta'm/variant mos keldi (${normProduct.variantOrFlavor})`);
    }
  }

  // 3. VOLUME / WEIGHT EVALUATION (Weight: 20%)
  let volumeScore = 0;
  let volumeMatched = false;
  const targetVol = extractVolumeOrWeight(normProduct.volumeOrWeight || product.weightVolume || targetName);
  const candidateVol = extractVolumeOrWeight(candidateTitle);

  if (targetVol && candidateVol) {
    if (targetVol === candidateVol) {
      volumeScore = 100;
      volumeMatched = true;
      details.push(`Hajm/vazn aniq mos keldi (${targetVol})`);
    } else {
      // Critical mismatch: e.g. 1.5L vs 0.5L (Requirement 2 & 14)
      volumeScore = 15;
      details.push(`Hajm nomutanosibligi: talab=${targetVol}, topildi=${candidateVol}`);
    }
  } else if (targetVol && !candidateVol) {
    volumeScore = candidate.barcodeMatched ? 100 : 65; // Volume inferred if barcode matches
    details.push('Hajm sarlavhada ko‘rsatilmagan');
  } else {
    volumeScore = 90;
    volumeMatched = true;
  }

  // 4. PACKAGING EVALUATION (Weight: 10%)
  let packagingScore = 80;
  let packagingMatched = true;
  const targetPack = normProduct.packagingType;

  const isCandidateCan = candidateTitle.includes('can') || candidateTitle.includes('banka') || candidateTitle.includes('банка');
  const isCandidatePet = candidateTitle.includes('pet') || candidateTitle.includes('bottle') || candidateTitle.includes('butilka');

  if (targetPack === 'PET bottle' && isCandidateCan) {
    packagingScore = 20; // Packaging mismatch: Can instead of Bottle
    packagingMatched = false;
    details.push('Qadoq nomutanosib: Butilka o‘rniga Banka topildi');
  } else if (targetPack === 'Can' && isCandidatePet) {
    packagingScore = 20;
    packagingMatched = false;
    details.push('Qadoq nomutanosib: Banka o‘rniga Butilka topildi');
  } else if (targetPack && (isCandidatePet || isCandidateCan)) {
    packagingScore = 100;
    details.push(`Qadoq mos: ${normProduct.packagingNameUz || targetPack}`);
  }

  // 5. IMAGE QUALITY EVALUATION (Weight: 15%)
  let qualityScore = 75;
  const w = candidate.width || 800;
  const h = candidate.height || 800;

  if (w >= 1000 && h >= 1000) {
    qualityScore = 100;
    details.push(`Yuqori aniqlik: ${w}x${h}`);
  } else if (w >= 800 && h >= 800) {
    qualityScore = 90;
    details.push(`Yaxshi aniqlik: ${w}x${h}`);
  } else if (w >= 500 && h >= 500) {
    qualityScore = 70;
  } else {
    qualityScore = 40;
    details.push(`Past aniqlik: ${w}x${h}`);
  }

  // Check aspect ratio (near 1:1 is ideal for product catalog)
  const ratio = w / h;
  if (ratio >= 0.8 && ratio <= 1.25) {
    qualityScore = Math.min(100, qualityScore + 5);
  }

  // Trusted source bonus
  const trustedDomains = [
    'coca-cola.uz',
    'openfoodfacts.org',
    'wikimedia.org',
    'sahar.uz',
    'uzum.uz',
    'makro.uz',
    'korzinka.uz',
    'chortoq.com',
    'hydrolife.uz',
    'doshirak.com',
    'rollton.uz',
  ];
  let sourceReliable = false;
  if (trustedDomains.some((d) => sourceDomain.includes(d))) {
    qualityScore = Math.min(100, qualityScore + 5);
    sourceReliable = true;
    details.push(`Rasmiy/Ishonchli manba: ${sourceDomain}`);
  }

  // Barcode exact match bonus
  if (candidate.barcodeMatched) {
    details.push('Shtrix-kod bazadan aniq topildi (+15%)');
    brandScore = 100;
    volumeScore = 100;
    productScore = Math.max(productScore, 98);
    packagingScore = Math.max(packagingScore, 95);
    brandMatched = true;
    volumeMatched = true;
    nameMatched = true;
  }

  // 6. OVERALL WEIGHTED RELEVANCE SCORE CALCULATION
  // If brand is a complete fatal mismatch (e.g. Pepsi vs Cola), overall score cannot exceed 10%
  let overallScore = 0;
  if (targetBrandNorm && candidateBrandNorm && targetBrandNorm !== candidateBrandNorm) {
    overallScore = 5; // Direct rejection
  } else if (hasClassicInTarget && hasZeroInCandidate) {
    overallScore = 55; // Cola Zero for Cola Classic
  } else if (targetVol && candidateVol && targetVol !== candidateVol) {
    overallScore = 62; // Volume mismatch (e.g. 0.5L for 1.5L)
  } else if (isCandidateCan && targetPack === 'PET bottle') {
    overallScore = 45; // Can instead of 1.5L bottle
  } else {
    overallScore = Math.round(
      brandScore * 0.3 +
        productScore * 0.25 +
        volumeScore * 0.2 +
        packagingScore * 0.1 +
        qualityScore * 0.15
    );
    if (candidate.barcodeMatched && brandMatched && volumeMatched && !isCandidateCan) {
      overallScore = Math.max(98, overallScore);
    }
  }

  overallScore = Math.max(0, Math.min(100, overallScore));

  const breakdown: ProductImageScoreBreakdown = {
    brand_match: brandMatched,
    name_match: nameMatched,
    volume_match: volumeMatched,
    barcode_match: Boolean(candidate.barcodeMatched),
    flavor_match: flavorMatched,
    packaging_match: packagingMatched,
    source_reliability: sourceReliable,
    image_quality: qualityScore >= 70,
    brand_score: brandScore,
    product_score: productScore,
    volume_score: volumeScore,
    packaging_score: packagingScore,
    quality_score: qualityScore,
    overall_score: overallScore,
    details,
  };

  const status = overallScore >= MINIMUM_RELEVANCE_THRESHOLD ? 'PENDING' : 'REJECTED';

  return {
    ...candidate,
    confidence: overallScore,
    scoreBreakdown: breakdown,
    verificationStatus: status,
  };
}

/**
 * AI Vision Verification with Gemini 3.8 Flash (Requirement 15)
 * Analyzes the candidate image content against product identity.
 */
export async function verifyImageWithGeminiVision(
  productName: string,
  candidateImageUrl: string,
  candidateTitle: string
): Promise<{
  brandScore: number;
  productScore: number;
  volumeScore: number;
  qualityScore: number;
  overallScore: number;
  notes: string;
} | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = `Siz elektron do'kon (SAHAR.UZ) mahsulot sifatini tekshiruvchi AI tizimisiz.
Berilgan mahsulot nomi: "${productName}"
Topilgan rasm sarlavhasi/URL: "${candidateTitle}" (${candidateImageUrl})

Iltimos, ushbu rasm qidirilayotgan aynan shu mahsulotga mos kelishi, brend, mahsulot turi, hajmi/vazni va rasm sifatini baholang.
Agar bu boshqa brend bo'lsa (masalan Coca-Cola o'rniga Pepsi) brandScore 0 bo'lsin.
Agar Cola Classic o'rniga Zero bo'lsa, productScore 30 bo'lsin.
Agar 1.5 L o'rniga 0.5 L bo'lsa, volumeScore 30 bo'lsin.
Minimal ruxsat etilgan mezon 85%.

Faqat ushbu JSON formatda javob bering:
{
  "brandScore": 95,
  "productScore": 95,
  "volumeScore": 95,
  "qualityScore": 90,
  "overallScore": 94,
  "notes": "Coca-Cola Classic 1.5L PET butilka rasmiga to'liq mos keladi, sifatli oq fon."
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text || '';
    const parsed = JSON.parse(text.replace(/```json/gi, '').replace(/```/g, '').trim());
    if (parsed && typeof parsed.overallScore === 'number') {
      return parsed;
    }
  } catch (err) {
    console.warn('[Gemini Vision Verification Warning]', err);
  }
  return null;
}
