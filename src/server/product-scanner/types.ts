export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN';

export type DataSourceType =
  | 'LOCAL_DATABASE'
  | 'OPEN_FOOD_FACTS'
  | 'OFFICIAL_MANUFACTURER'
  | 'SECONDARY_PROVIDER'
  | 'CURATED_CATALOG'
  | 'PACKAGE_OCR'
  | 'MANUAL'
  | 'GS1_LOOKUP';

export interface FieldProvenance<T> {
  value: T;
  source: DataSourceType;
  confidence: ConfidenceLevel;
  sourceUrl?: string;
  lastCheckedAt?: string;
  requiresReview?: boolean;
}

export interface NutritionData {
  energy?: string; // e.g. "492 kcal / 2058 kJ"
  proteins?: string; // e.g. "3.8 g"
  fat?: string; // e.g. "26 g"
  carbohydrates?: string; // e.g. "59 g"
  sugar?: string;
  salt?: string;
}

export interface FieldConflict {
  field: string;
  fieldLabel: string;
  sourceA: { source: DataSourceType; value: any; confidence: ConfidenceLevel };
  sourceB: { source: DataSourceType; value: any; confidence: ConfidenceLevel };
  recommendedValue: any;
}

export interface SmartProductData {
  barcode: string;
  isExistingInDb: boolean;
  existingProductId?: string;
  currentStock: number;
  existingPrice?: number;
  existingCostPrice?: number;

  name: FieldProvenance<string>;
  brand: FieldProvenance<string>;
  category: FieldProvenance<string>;
  weight: FieldProvenance<string>;
  unit: FieldProvenance<string>; // 'dona' | 'kg' | 'litr' | 'g' | 'ml'
  description: FieldProvenance<string>;
  ingredients: FieldProvenance<string>;
  allergens: FieldProvenance<string>;
  manufacturer: FieldProvenance<string>;
  country: FieldProvenance<string>;

  // CRITICAL RULE: Dates & LOT are NEVER hallucinated from barcode alone
  manufacturingDate: FieldProvenance<string | null>;
  expirationDate: FieldProvenance<string | null>;
  lotNumber: FieldProvenance<string | null>;
  storageConditions: FieldProvenance<string>;
  nutrition: FieldProvenance<NutritionData>;

  images: Array<{
    url: string;
    thumbUrl?: string;
    masterUrl?: string;
    source: DataSourceType;
    isPrimary?: boolean;
    isStudioProcessed?: boolean;
    title?: string;
  }>;

  conflicts: FieldConflict[];
  rawSourcesUsed: DataSourceType[];
  lookupDurationMs: number;
}

export interface OcrPackageResult {
  success: boolean;
  productName?: string;
  brand?: string;
  weightVolume?: string;
  ingredients?: string;
  allergens?: string;
  manufacturer?: string;
  countryOfOrigin?: string;
  productionDate?: string | null;
  expirationDate?: string | null;
  lotNumber?: string | null;
  storageConditions?: string;
  nutrition?: NutritionData;
  calculatedExpiryFromShelfLife?: boolean;
  confidenceMap: Record<string, ConfidenceLevel>;
  dateValidationError?: string;
  warningNotes?: string[];
  rawText?: string;
}

export interface ImageStudioProcessResult {
  success: boolean;
  masterUrl: string; // 4K / ultra-high resolution WebP
  webUrl: string; // 1200x1200px WebP
  thumbnailUrl: string; // 400x400px WebP
  originalUrl: string;
  width: number;
  height: number;
  fileSizeBytes: number;
  format: string;
  sha256: string;
  qualityScore: number;
  message?: string;
}

export interface InboundSmartSavePayload {
  barcode: string;
  name: string;
  nameRu?: string;
  brand?: string;
  category?: string;
  categorySlug?: string;
  weight?: string;
  unit?: string;
  description?: string;
  ingredients?: string;
  allergens?: string;
  manufacturer?: string;
  country?: string;

  manufacturingDate?: string | null;
  expirationDate?: string | null;
  lotNumber?: string | null;
  storageConditions?: string;
  nutrition?: NutritionData;

  quantity: number;
  costPrice: number;
  salePrice: number;
  minStock?: number;

  primaryImageUrl?: string;
  masterImageUrl?: string;
  thumbImageUrl?: string;
  originalImageUrl?: string;
  verifiedImageUrl?: string;
  updatePackagingDesign?: boolean;
  dataSource?: DataSourceType;
  dataSourceName?: string;
  dataVerified?: boolean;

  isNewProduct: boolean;
  existingProductId?: string;
  supplierName?: string;
  branch?: string;
  notes?: string;

  adminId?: string;
  adminName?: string;
}
