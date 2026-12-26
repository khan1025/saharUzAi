import { ProductDataProvider, ProductProviderLookupResult } from './ProductDataProvider';
import { DataSourceType } from '../types';

export class SecondaryProductProvider implements ProductDataProvider {
  public readonly name = 'SecondaryProductProvider';
  public readonly sourceType: DataSourceType = 'SECONDARY_PROVIDER';

  private cache = new Map<string, { data: ProductProviderLookupResult | null; expiresAt: number }>();
  private readonly CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

  public async searchByBarcode(barcode: string): Promise<ProductProviderLookupResult | null> {
    const clean = barcode.trim().replace(/\D/g, '');
    if (!clean) return null;

    const cached = this.cache.get(clean);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    // Secondary fallback heuristics for GS1 prefixes:
    // 478: Uzbekistan
    // 460-469: Russia
    // 481: Belarus
    // 487: Kazakhstan
    // 400-440: Germany
    // 500-509: UK
    // 880: South Korea
    // 690-699: China
    let country = '';
    if (clean.startsWith('478')) {
      country = 'O‘zbekiston';
    } else if (/^46[0-9]/.test(clean)) {
      country = 'Rossiya';
    } else if (clean.startsWith('481')) {
      country = 'Belarus';
    } else if (clean.startsWith('487')) {
      country = 'Qozog‘iston';
    } else if (/^4[0-4][0-9]/.test(clean)) {
      country = 'Germaniya';
    } else if (/^50[0-9]/.test(clean)) {
      country = 'Buyuk Britaniya';
    } else if (clean.startsWith('880')) {
      country = 'Janubiy Koreya';
    }

    if (!country) {
      return null;
    }

    const result: ProductProviderLookupResult = {
      source: this.sourceType,
      name: `Tovar (EAN-${clean.length}: ${clean})`,
      category: 'Boshqa tovarlar',
      country,
      unit: 'dona',
      images: [],
      confidence: 'LOW',
    };

    this.cache.set(clean, { data: result, expiresAt: Date.now() + this.CACHE_TTL_MS });
    return result;
  }
}
