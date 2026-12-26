import { SmartProductData, DataSourceType } from '../types';

export interface ProductProviderLookupResult {
  source: DataSourceType;
  name?: string;
  brand?: string;
  category?: string;
  weight?: string;
  unit?: string;
  description?: string;
  ingredients?: string;
  allergens?: string;
  manufacturer?: string;
  country?: string;
  nutrition?: {
    energy?: string;
    proteins?: string;
    fat?: string;
    carbohydrates?: string;
  };
  storageConditions?: string;
  images: Array<{
    url: string;
    thumbUrl?: string;
    highResUrl?: string;
    title?: string;
  }>;
  sourceUrl?: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface ProductDataProvider {
  readonly name: string;
  readonly sourceType: DataSourceType;
  searchByBarcode(barcode: string): Promise<ProductProviderLookupResult | null>;
}
