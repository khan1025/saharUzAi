import { db } from '../../services/database';
import { Product, ProductImageSuggestion } from '../../types';
import { compositeImageProvider } from './providers/CompositeImageProvider';
import { scoreCandidateImage, MINIMUM_RELEVANCE_THRESHOLD } from './scoringEngine';
import { normalizeProductName } from './productNormalizer';
import { ScoredCandidateImage } from './types';

export class ProductImageFinderService {
  /**
   * Main entrypoint: finds, validates, scores, and creates PENDING suggestions for admin approval.
   * STRICT REQUIREMENT: NEVER automatically applies image to product without admin confirmation!
   */
  public async findAndProcessProductImages(
    productId: string,
    options: {
      customQuery?: string;
      forceRefresh?: boolean;
    } = {}
  ): Promise<{
    success: boolean;
    product: Product;
    suggestions: ProductImageSuggestion[];
    topConfidence: number;
    hasHighConfidenceMatch: boolean;
    message?: string;
    error?: string;
  }> {
    const product = db.getProductById(productId);
    if (!product) {
      throw new Error(`Mahsulot topilmadi: ${productId}`);
    }

    const effectiveName = options.customQuery || product.name_uz || product.nameUz || (product as any).name || 'Mahsulot';
    const barcode = product.barcode || '';

    console.log(`[ProductImageFinder] Starting professional image search for: "${effectiveName}" (ID: ${productId}, Barcode: ${barcode || 'none'})`);

    // 1. Normalize product name & generate queries
    const normalized = normalizeProductName(effectiveName, barcode, product.brand, product.weight_volume || product.weightVolume);

    // 2. Fetch raw candidates from composite providers
    const rawCandidates = await compositeImageProvider.searchProductImages({
      productId,
      name: effectiveName,
      barcode,
      brand: product.brand || normalized.brand || undefined,
      weightVolume: product.weight_volume || product.weightVolume || normalized.volumeOrWeight || undefined,
      customQuery: options.customQuery,
    });

    if (rawCandidates.length === 0) {
      console.log(`[ProductImageFinder] No external images found for "${effectiveName}". Setting status to MISSING.`);
      db.updateProduct(productId, {
        image_verification_status: 'MISSING',
        image_confidence: 0,
      });

      return {
        success: true,
        product: db.getProductById(productId) || product,
        suggestions: [],
        topConfidence: 0,
        hasHighConfidenceMatch: false,
        message: 'Yuqori aniqlikdagi mos rasm topilmadi. Mahsulot nomini aniqlashtiring yoki rasmni qo‘lda yuklang.',
      };
    }

    // 3. Multi-dimensional AI Scoring (Requirements 2, 3, 14, 15)
    const scoredCandidates: ScoredCandidateImage[] = rawCandidates.map((c) =>
      scoreCandidateImage(c, {
        productId,
        name: effectiveName,
        barcode,
        brand: product.brand || normalized.brand || undefined,
        weightVolume: product.weight_volume || product.weightVolume || normalized.volumeOrWeight || undefined,
      })
    );

    // Sort descending by confidence score
    scoredCandidates.sort((a, b) => b.confidence - a.confidence);

    // Select top 3 to 5 best options (Requirement 8)
    const topOptions = scoredCandidates.slice(0, 5);
    const topCandidate = topOptions[0];
    const topScore = topCandidate ? topCandidate.confidence : 0;
    const hasHighConfidenceMatch = topScore >= MINIMUM_RELEVANCE_THRESHOLD;

    // 4. Save into database as ProductImageSuggestion entities (Requirement 21)
    const savedSuggestions: ProductImageSuggestion[] = [];

    for (let i = 0; i < topOptions.length; i++) {
      const cand = topOptions[i];
      const suggestionId = `sug-${productId}-${i}-${Date.now()}`;

      const suggestion: ProductImageSuggestion = {
        id: suggestionId,
        productId,
        searchQuery: normalized.optimizedQueries[0] || effectiveName,
        imageUrl: cand.imageUrl,
        originalImageUrl: cand.imageUrl,
        sourceUrl: cand.sourceUrl || cand.imageUrl,
        sourceDomain: cand.sourceDomain || 'internet',
        width: cand.width || 1000,
        height: cand.height || 1000,
        fileSize: 0,
        relevanceScore: cand.confidence,
        brandScore: cand.scoreBreakdown.brand_score ?? (cand.scoreBreakdown.brand_match ? 95 : 20),
        productScore: cand.scoreBreakdown.product_score ?? (cand.scoreBreakdown.name_match ? 90 : 30),
        volumeScore: cand.scoreBreakdown.volume_score ?? (cand.scoreBreakdown.volume_match ? 95 : 30),
        packagingScore: cand.scoreBreakdown.packaging_score ?? 80,
        qualityScore: cand.scoreBreakdown.quality_score ?? 85,
        status: cand.confidence >= MINIMUM_RELEVANCE_THRESHOLD ? 'PENDING' : 'REJECTED',
        createdAt: new Date().toISOString(),
        title: cand.title,
        licenseInfo: cand.licenseInfo,
        scoreBreakdown: cand.scoreBreakdown,
      };

      db.insertProductImageSuggestion(suggestion);
      savedSuggestions.push(suggestion);
    }

    // 5. Update Product status: STRICTLY PENDING admin confirmation (NEVER auto-approve / auto-overwrite!)
    if (hasHighConfidenceMatch) {
      db.updateProduct(productId, {
        image_verification_status: 'PENDING',
        image_confidence: topScore,
        image_source_domain: topCandidate.sourceDomain,
        image_candidate_count: savedSuggestions.filter((s) => s.status === 'PENDING').length,
      });
      console.log(`[ProductImageFinder] Found ${savedSuggestions.length} candidates (Top: ${topScore}%). AWAITING ADMIN CONFIRMATION.`);
    } else {
      db.updateProduct(productId, {
        image_verification_status: 'MISSING',
        image_confidence: topScore,
      });
      console.log(`[ProductImageFinder] Top candidate score (${topScore}%) is below 85% threshold. Marked MISSING.`);
    }

    const updatedProduct = db.getProductById(productId) || product;

    return {
      success: true,
      product: updatedProduct,
      suggestions: savedSuggestions,
      topConfidence: topScore,
      hasHighConfidenceMatch,
      message: hasHighConfidenceMatch
        ? `${savedSuggestions.length} ta mos rasm topildi. Admin tasdig‘i kutilmoqda.`
        : 'Yuqori aniqlikdagi mos rasm topilmadi (Minimal 85% talab qilinadi). Mahsulot nomini aniqlashtiring yoki rasmni qo‘lda yuklang.',
    };
  }
}

export const productImageFinderService = new ProductImageFinderService();
