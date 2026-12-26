import { ProductDataProvider, ProductProviderLookupResult } from './ProductDataProvider';
import { DataSourceType } from '../types';

export class OpenFoodFactsProvider implements ProductDataProvider {
  public readonly name = 'OpenFoodFactsProvider';
  public readonly sourceType: DataSourceType = 'OPEN_FOOD_FACTS';

  private cache = new Map<string, { data: ProductProviderLookupResult | null; expiresAt: number }>();
  private readonly CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
  private lastRequestTime = 0;
  private readonly MIN_REQUEST_INTERVAL_MS = 250; // Rate limiting throttle

  private async sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private resolveBestImageUrl(product: any, barcode: string): { highRes: string; thumb?: string } | null {
    if (!product) return null;

    let bestUrl =
      product.selected_images?.front?.display?.ru ||
      product.selected_images?.front?.display?.en ||
      product.selected_images?.front?.display?.uz ||
      product.image_front_url ||
      product.image_url;

    if (!bestUrl && product.images) {
      const frontKey = Object.keys(product.images).find((k) => k.startsWith('front_') || k === 'front');
      if (frontKey && product.images[frontKey]?.rev) {
        const code = String(barcode).replace(/\D/g, '');
        if (code.length >= 8) {
          const p1 = code.slice(0, 3);
          const p2 = code.slice(3, 6);
          const p3 = code.slice(6, 9);
          const p4 = code.slice(9);
          bestUrl = `https://images.openfoodfacts.org/images/products/${p1}/${p2}/${p3}/${p4}/front_en.${product.images[frontKey].rev}.full.jpg`;
        }
      }
    }

    if (!bestUrl) return null;

    let highRes = bestUrl;
    if (highRes.includes('.400.jpg')) {
      highRes = highRes.replace('.400.jpg', '.full.jpg');
    }

    return {
      highRes,
      thumb: product.image_front_small_url || product.image_front_thumb_url || bestUrl,
    };
  }

  public async searchByBarcode(barcode: string): Promise<ProductProviderLookupResult | null> {
    const clean = barcode.trim().replace(/\D/g, '');
    if (!clean || clean.length < 6) return null;

    // Check cache
    const cached = this.cache.get(clean);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    // Rate limiting throttle
    const now = Date.now();
    const elapsed = now - this.lastRequestTime;
    if (elapsed < this.MIN_REQUEST_INTERVAL_MS) {
      await this.sleep(this.MIN_REQUEST_INTERVAL_MS - elapsed);
    }
    this.lastRequestTime = Date.now();

    // Exponential backoff retry (up to 2 attempts)
    let lastErr: any = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${clean}.json`, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'SAHAR.UZ-SmartScanner/3.0 (admin@sahar.uz)',
            Accept: 'application/json',
          },
        });

        clearTimeout(timeoutId);

        if (!res.ok) {
          if (res.status === 404) {
            // Not found in OpenFoodFacts, cache negative result briefly
            this.cache.set(clean, { data: null, expiresAt: Date.now() + 60 * 60 * 1000 });
            return null;
          }
          throw new Error(`HTTP ${res.status}`);
        }

        const data = await res.json();
        if (!data || data.status !== 1 || !data.product) {
          this.cache.set(clean, { data: null, expiresAt: Date.now() + 60 * 60 * 1000 });
          return null;
        }

        const p = data.product;
        const title =
          p.product_name_ru ||
          p.product_name_uz ||
          p.product_name ||
          p.product_name_en ||
          p.generic_name ||
          '';

        if (!title) return null;

        const brand = p.brands || p.brand_owner || '';
        const weight = p.quantity || p.product_quantity || '';
        let unit = 'dona';
        if (weight.toLowerCase().includes('kg')) unit = 'kg';
        else if (weight.toLowerCase().includes('l') || weight.toLowerCase().includes('литр')) unit = 'litr';

        const ingredients =
          p.ingredients_text_ru ||
          p.ingredients_text_uz ||
          p.ingredients_text ||
          p.ingredients_text_en ||
          '';

        const allergens = p.allergens_from_ingredients || p.allergens || '';
        const manufacturer = p.manufacturing_places || p.brand_owner || brand;
        const country = p.countries || p.origin || '';

        const nutriments = p.nutriments || {};
        const nutrition = {
          energy: nutriments['energy-kcal_100g']
            ? `${nutriments['energy-kcal_100g']} kcal`
            : nutriments['energy_100g']
            ? `${nutriments['energy_100g']} kJ`
            : undefined,
          proteins: nutriments['proteins_100g'] ? `${nutriments['proteins_100g']} g` : undefined,
          fat: nutriments['fat_100g'] ? `${nutriments['fat_100g']} g` : undefined,
          carbohydrates: nutriments['carbohydrates_100g'] ? `${nutriments['carbohydrates_100g']} g` : undefined,
        };

        const images: ProductProviderLookupResult['images'] = [];
        const resolvedImg = this.resolveBestImageUrl(p, clean);
        if (resolvedImg) {
          images.push({
            url: resolvedImg.highRes,
            highResUrl: resolvedImg.highRes,
            thumbUrl: resolvedImg.thumb,
            title,
          });
        }

        let cat = 'Oziq-ovqat';
        if (p.categories) {
          const cLower = String(p.categories).toLowerCase();
          if (cLower.includes('beverage') || cLower.includes('drink') || cLower.includes('boisson') || cLower.includes('напиток')) {
            cat = 'Ichimliklar';
          } else if (cLower.includes('chocolate') || cLower.includes('candy') || cLower.includes('sweet') || cLower.includes('шоколад')) {
            cat = 'Shirinliklar';
          } else if (cLower.includes('dairy') || cLower.includes('milk') || cLower.includes('молоко')) {
            cat = 'Sut mahsulotlari';
          } else if (cLower.includes('snack') || cLower.includes('chips') || cLower.includes('снек')) {
            cat = 'Snack va Tez Tayyor';
          }
        }

        const result: ProductProviderLookupResult = {
          source: this.sourceType,
          name: title,
          brand,
          category: cat,
          weight,
          unit,
          description: p.generic_name || `${brand ? brand + ' ' : ''}${title}`,
          ingredients,
          allergens,
          manufacturer,
          country,
          nutrition,
          images,
          sourceUrl: `https://world.openfoodfacts.org/product/${clean}`,
          confidence: 'HIGH',
        };

        this.cache.set(clean, { data: result, expiresAt: Date.now() + this.CACHE_TTL_MS });
        return result;
      } catch (err: any) {
        lastErr = err;
        if (attempt === 0) {
          await this.sleep(300 * Math.pow(2, attempt)); // Exponential backoff: 300ms
        }
      }
    }

    console.warn(`[OpenFoodFactsProvider] Lookup failed after retries for ${clean}:`, lastErr?.message || lastErr);
    return null;
  }
}
