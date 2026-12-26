import { ProductDataProvider, ProductProviderLookupResult } from './ProductDataProvider';
import { CuratedProductDataProvider } from './CuratedProductDataProvider';
import { OpenFoodFactsProvider } from './OpenFoodFactsProvider';
import { OfficialManufacturerProvider } from './OfficialManufacturerProvider';
import { SecondaryProductProvider } from './SecondaryProductProvider';
import { SmartProductData, FieldProvenance, FieldConflict, DataSourceType } from '../types';
import { db } from '../../../services/database';

interface CacheEntry {
  data: SmartProductData;
  expiresAt: number;
}

export class CompositeProductProvider {
  private providers: ProductDataProvider[];
  private cache = new Map<string, CacheEntry>();
  private readonly CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

  constructor() {
    this.providers = [
      new OfficialManufacturerProvider(),
      new OpenFoodFactsProvider(),
      new CuratedProductDataProvider(),
      new SecondaryProductProvider(),
    ];
  }

  public async lookupBarcode(barcode: string): Promise<SmartProductData> {
    const startTime = Date.now();
    const cleanBarcode = barcode.trim().replace(/\D/g, '');

    // 1. Check local database FIRST
    const localMatch = db.findProductAndVariantByBarcode(cleanBarcode);
    const localProduct = localMatch?.product || db.getProducts().find(
      (p) => (p.barcode && p.barcode.trim() === cleanBarcode) || (p.sku && p.sku.trim() === cleanBarcode)
    );

    const isExistingInDb = Boolean(localProduct);
    const existingProductId = localProduct?.id;
    const currentStock = localProduct ? (localProduct.stock_quantity ?? (localProduct as any).stockQuantity ?? 0) : 0;
    const existingPrice = localProduct?.price;
    const existingCostPrice = localProduct?.cost_price || localProduct?.costPrice;

    // 2. Check Cache if not directly in local DB
    const cached = this.cache.get(cleanBarcode);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.data,
        isExistingInDb,
        existingProductId,
        currentStock,
        existingPrice,
        existingCostPrice,
        lookupDurationMs: Date.now() - startTime,
      };
    }

    // 3. Query Providers sequentially / in parallel
    const results: ProductProviderLookupResult[] = [];

    // If local product exists, wrap it as a local database source
    if (localProduct) {
      results.push({
        source: 'LOCAL_DATABASE',
        name: localProduct.name_uz || (localProduct as any).nameUz,
        brand: localProduct.brand,
        category: (localProduct as any).categoryName || (localProduct as any).category_name || (localProduct as any).category || '',
        weight: (localProduct as any).weight_volume || (localProduct as any).weightVolume,
        unit: (localProduct as any).unit || 'dona',
        description: localProduct.description_uz || (localProduct as any).descriptionUz,
        manufacturer: (localProduct as any).manufacturer,
        country: (localProduct as any).country_of_origin || (localProduct as any).countryOfOrigin || '',
        images: localProduct.image
          ? [
              {
                url: localProduct.image,
                highResUrl: (localProduct as any).image_master_url || localProduct.image,
                thumbUrl: (localProduct as any).image_thumbnail_url || localProduct.image,
                title: localProduct.name_uz || (localProduct as any).nameUz,
              },
            ]
          : [],
        confidence: 'HIGH',
      });
    }

    // Call external providers
    for (const provider of this.providers) {
      try {
        const res = await provider.searchByBarcode(cleanBarcode);
        if (res && res.name) {
          results.push(res);
        }
      } catch (err) {
        console.warn(`[ProductScanner] Provider ${provider.name} failed:`, err);
      }
    }

    // 4. Merge results with provenance & conflict detection
    const primary = results[0];
    const secondary = results[1];

    const conflicts: FieldConflict[] = [];

    function makeProvenance<T>(
      getter: (r: ProductProviderLookupResult) => T | undefined,
      fallback: T,
      fieldName: string,
      fieldLabel: string
    ): FieldProvenance<T> {
      let valA: T | undefined;
      let srcA: DataSourceType = 'MANUAL';
      let confA: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN' = 'UNKNOWN';

      for (const r of results) {
        const candidate = getter(r);
        if (candidate !== undefined && candidate !== null && candidate !== '') {
          valA = candidate;
          srcA = r.source;
          confA = r.confidence;
          break;
        }
      }

      // Check conflict if secondary has different non-empty value
      if (results.length >= 2) {
        const valB = getter(results[1]);
        if (
          valA !== undefined &&
          valB !== undefined &&
          valB !== null &&
          String(valA).trim().toLowerCase() !== String(valB).trim().toLowerCase()
        ) {
          conflicts.push({
            field: fieldName,
            fieldLabel,
            sourceA: { source: results[0].source, value: valA, confidence: results[0].confidence },
            sourceB: { source: results[1].source, value: valB, confidence: results[1].confidence },
            recommendedValue: valA,
          });
        }
      }

      return {
        value: valA !== undefined ? valA : fallback,
        source: srcA,
        confidence: valA !== undefined ? confA : 'UNKNOWN',
        requiresReview: confA !== 'HIGH' || !valA,
      };
    }

    const name = makeProvenance((r) => r.name, cleanBarcode ? `Mahsulot (${cleanBarcode})` : '', 'name', 'Mahsulot nomi');
    const brand = makeProvenance((r) => r.brand, '', 'brand', 'Brend');
    const category = makeProvenance((r) => r.category, 'Boshqa tovarlar', 'category', 'Kategoriya');
    const weight = makeProvenance((r) => r.weight, '', 'weight', 'Vazni / Hajmi');
    const unit = makeProvenance((r) => r.unit, 'dona', 'unit', 'Birlik');
    const description = makeProvenance((r) => r.description, '', 'description', 'Tavsif');
    const ingredients = makeProvenance((r) => r.ingredients, '', 'ingredients', 'Tarkibi');
    const allergens = makeProvenance((r) => r.allergens, '', 'allergens', 'Allergenlar');
    const manufacturer = makeProvenance((r) => r.manufacturer, '', 'manufacturer', 'Ishlab chiqaruvchi');
    const country = makeProvenance((r) => r.country, '', 'country', 'Mamlakat');
    const storageConditions = makeProvenance((r) => r.storageConditions, 'Quruq va salqin joyda saqlang', 'storageConditions', 'Saqlash shartlari');

    // Aggregate unique images
    const images: SmartProductData['images'] = [];
    const seenUrls = new Set<string>();

    for (const r of results) {
      for (const img of r.images) {
        if (!seenUrls.has(img.url)) {
          seenUrls.add(img.url);
          images.push({
            url: img.url,
            thumbUrl: img.thumbUrl,
            masterUrl: img.highResUrl,
            source: r.source,
            isPrimary: images.length === 0,
            title: img.title || name.value,
          });
        }
      }
    }

    // STRICT RULE: Dates and LOT number are NEVER inferred from a barcode!
    const manufacturingDate: FieldProvenance<string | null> = {
      value: null,
      source: 'MANUAL',
      confidence: 'UNKNOWN',
      requiresReview: true,
    };

    const expirationDate: FieldProvenance<string | null> = {
      value: null,
      source: 'MANUAL',
      confidence: 'UNKNOWN',
      requiresReview: true,
    };

    const lotNumber: FieldProvenance<string | null> = {
      value: null,
      source: 'MANUAL',
      confidence: 'UNKNOWN',
      requiresReview: true,
    };

    const nutritionData = primary?.nutrition || {
      energy: undefined,
      proteins: undefined,
      fat: undefined,
      carbohydrates: undefined,
    };

    const nutrition: FieldProvenance<typeof nutritionData> = {
      value: nutritionData,
      source: primary ? primary.source : 'MANUAL',
      confidence: primary?.nutrition?.energy ? 'HIGH' : 'UNKNOWN',
    };

    const smartData: SmartProductData = {
      barcode: cleanBarcode,
      isExistingInDb,
      existingProductId,
      currentStock,
      existingPrice,
      existingCostPrice,
      name,
      brand,
      category,
      weight,
      unit,
      description,
      ingredients,
      allergens,
      manufacturer,
      country,
      manufacturingDate,
      expirationDate,
      lotNumber,
      storageConditions,
      nutrition,
      images,
      conflicts,
      rawSourcesUsed: results.map((r) => r.source),
      lookupDurationMs: Date.now() - startTime,
    };

    // Cache the result if we got any data
    if (results.length > 0) {
      this.cache.set(cleanBarcode, {
        data: smartData,
        expiresAt: Date.now() + this.CACHE_TTL_MS,
      });
    }

    return smartData;
  }
}

export const compositeProductProvider = new CompositeProductProvider();
