import { ProductDataProvider, ProductProviderLookupResult } from './ProductDataProvider';
import { DataSourceType } from '../types';

export class OpenFoodFactsDataProvider implements ProductDataProvider {
  public readonly name = 'OpenFoodFacts';
  public readonly sourceType: DataSourceType = 'OPEN_FOOD_FACTS';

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

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);

      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${clean}.json`, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'SAHAR.UZ-SmartScanner/3.0 (xabdijabbar@gmail.com; +998943363999)',
          Accept: 'application/json',
        },
      });

      clearTimeout(timeoutId);

      if (!res.ok) return null;

      const data = await res.json();
      if (!data || data.status !== 1 || !data.product) {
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
        proteins: nutriments.proteins_100g ? `${nutriments.proteins_100g} g` : undefined,
        fat: nutriments.fat_100g ? `${nutriments.fat_100g} g` : undefined,
        carbohydrates: nutriments.carbohydrates_100g ? `${nutriments.carbohydrates_100g} g` : undefined,
      };

      const images: Array<{ url: string; highResUrl?: string; thumbUrl?: string; title?: string }> = [];
      const resolved = this.resolveBestImageUrl(p, clean);
      if (resolved) {
        images.push({
          url: resolved.highRes,
          highResUrl: resolved.highRes,
          thumbUrl: resolved.thumb,
          title,
        });
      }

      return {
        source: this.sourceType,
        name: title,
        brand,
        category: p.categories?.split(',')?.[0]?.trim() || 'Oziq-ovqat',
        weight,
        unit,
        description: p.generic_name_ru || p.generic_name || `${brand} ${title} ${weight}`.trim(),
        ingredients,
        allergens,
        manufacturer,
        country,
        nutrition,
        storageConditions: p.conservation_conditions || '',
        images,
        sourceUrl: `https://world.openfoodfacts.org/product/${clean}`,
        confidence: 'HIGH',
      };
    } catch {
      return null;
    }
  }
}
