export type Language = 'uz' | 'ru';

export type UnitType =
  | 'dona' // piece
  | 'gramm' // gram
  | 'kg' // kilogram
  | 'ml' // milliliter
  | 'litr' // liter
  | 'pachka' // pack
  | 'blok' // block
  | 'quti' // box
  | 'karobka' // box/carton
  | 'butilka' // bottle
  | 'banka' // can
  | 'qop' // bag
  | 'paket' // packet
  | 'boglam' // bundle
  | 'onikitalik' // dozen
  | 'metr' // meter
  | 'santimetr' // centimeter
  | 'rulon' // roll
  | 'toplam' // set
  | string;

export type StandardSaleUnit =
  | 'piece'
  | 'gram'
  | 'kilogram'
  | 'milliliter'
  | 'liter'
  | 'pack'
  | 'block'
  | 'box'
  | 'bottle'
  | 'can'
  | 'bag'
  | 'bundle'
  | 'dozen'
  | 'meter'
  | 'centimeter'
  | 'roll'
  | 'set';

export interface ProductPriceHistoryEntry {
  id: string;
  productId: string;
  oldPrice: number;
  newPrice: number;
  costPrice?: number;
  changedBy: string;
  changedAt: string;
  reason?: string;
}

// 1. Category Model
export interface Category {
  id: string;
  name_uz?: string;
  name_ru?: string;
  image?: string;
  icon?: string;
  sort_order?: number;
  is_active?: boolean;
  slug?: string;
  description_uz?: string;
  description_ru?: string;
  created_at?: string;
  updated_at?: string;
  parent_group?: string;

  // Compatibility getters/aliases for existing customer components
  nameUz?: string;
  nameRu?: string;
  order?: number;
  isActive?: boolean;
  descriptionUz?: string;
  descriptionRu?: string;
}

// 2a. Product Variant Model (SKU / Variant Architecture)
export interface ProductVariant {
  id: string;
  sku: string; // e.g. "SKU-VS-020"
  variantName: string; // e.g. "0.5 L", "1.5 L", "140 g — Shashlik", "1 kg"
  barcode: string; // e.g. "4786490485775"
  price: number; // in UZS (Sotuv narxi)
  oldPrice?: number;
  costPrice?: number; // in UZS (Tannarx)
  stockQuantity: number; // Mavjud qoldiq
  minStock?: number;
  image?: string;
  expiryDate?: string;
  manufactureDate?: string;
  isAvailable?: boolean;

  // Measurement & packaging specification
  sale_unit?: string;
  saleUnit?: string;
  quantity_per_variant?: number;
  quantityPerVariant?: number;
  contained_unit?: string;
  containedUnit?: string;
  contained_quantity?: number;
  containedQuantity?: number;
  is_default?: boolean;
  isDefault?: boolean;
  is_weighted?: boolean;
  isWeighted?: boolean;
  allow_fractional_quantity?: boolean;
  allowFractionalQuantity?: boolean;

  // Lay's & Dynamic Product Variant Expansion
  weight?: string; // e.g. "20 g", "50 g", "70 g", "140 g", "225 g", "0.5 L", "1.5 L"
  flavor?: string; // e.g. "Smetana-zelen", "Ko‘k piyoz", "Pishloq", "Shashlik", "Smetana-piyoz", "Rifleniy Losos v slivochnom souse"
  flavorRu?: string; // e.g. "Сметана и зелень", "Зеленый лук", "Сыр", "Шашлык", "Сметана и лук", "Рифленый Лосось в сливочном соусе"
  status?: 'active' | 'out_of_stock' | 'pending';
  lastPurchaseCost?: number;
  lastPurchaseCostUpdatedAt?: string;
  originalProductId?: string; // linkage to historical child product if consolidated
}

// 2b. Flexible Packaging Model (Requirement 5 & 6)
export interface ProductPackaging {
  id: string;
  productId: string;
  name: string; // e.g. "Dona", "Blok", "Karobka", "Pallet", "Qop", "Paket"
  icon?: string; // e.g. "package", "box", "layers", "archive"
  baseUnit: UnitType | string; // e.g. "dona", "kg", "litr"
  unitsPerPackage: number; // e.g. 1, 12, 24, 48, 192, 25, 50
  conversionFactor: number; // multiplier to base unit (e.g. 24 means 1 blok = 24 base units)
  parentPackagingId?: string; // for nested packaging (e.g. 1 pallet = 20 karobka)
  parentPackagingUnits?: number; // 20
  barcode?: string; // specific barcode for this packaging unit (e.g. box barcode)
  sku?: string;
  costPrice?: number; // purchase/cost price for this packaging
  sellingPrice: number; // retail selling price
  wholesalePrice?: number; // optom narx
  isBase?: boolean; // whether this is the base unit (1 dona = 1 dona)
  weightVolume?: string; // e.g. "50g", "25kg", "1.5L"
  createdAt?: string;
  updatedAt?: string;
}

// 2c. Stock Ledger & Inventory Audit Types (Requirement 18 & 20)
export type StockLedgerType =
  | 'RECEIPT'
  | 'SALE'
  | 'RETURN'
  | 'TRANSFER'
  | 'ADJUSTMENT'
  | 'DAMAGE'
  | 'EXPIRY'
  | 'INVENTORY_COUNT';

export interface StockLedgerEntry {
  id: string;
  productId: string;
  productName: string;
  barcode?: string;
  type: StockLedgerType;
  quantityChange: number; // positive for addition, negative for deduction (in base units)
  previousStock: number;
  newStock: number;
  packagingName?: string; // e.g. "Karobka"
  packageQuantity?: number; // e.g. 2
  unitsPerPackage?: number; // e.g. 48
  costPrice?: number;
  sellingPrice?: number;
  totalAmount?: number;
  branchId?: string;
  branchName?: string;
  referenceId?: string; // orderId, receiptId, transferId, auditSessionId
  referenceNumber?: string; // e.g. NK-8921 or ORD-12345
  supplierName?: string;
  operatorId?: string;
  operatorName?: string;
  notes?: string;
  createdAt: string;
}

export interface InventoryCountItem {
  productId: string;
  productName: string;
  barcode: string;
  sku?: string;
  category?: string;
  systemStock: number;
  physicalCount: number;
  difference: number;
  status: 'MATCHED' | 'DISCREPANCY';
  packaging?: string;
  unit: string;
  notes?: string;
  updatedAt?: string;
}

export interface AiProductLookupResult {
  barcode: string;
  name: string;
  brand?: string;
  category?: string;
  categoryId?: string;
  unit: UnitType | string;
  weightVolume?: string;
  description?: string;
  ingredients?: string;
  allergens?: string;
  nutrition?: {
    calories?: number;
    protein?: number;
    fat?: number;
    carbs?: number;
  };
  manufacturer?: string;
  country?: string;
  storageCondition?: string;
  expiryMonths?: number;
  suggestedSellingPrice?: number;
  suggestedCostPrice?: number;
  suggestedPackagings?: Array<{
    name: string;
    unitsPerPackage: number;
    baseUnit: string;
    icon?: string;
  }>;
  imageUrl?: string;
  candidateImages?: string[];
  confidence: {
    productName: number; // 0 - 100
    brand: number;
    category: number;
    weight: number;
    image: number;
    overall: number;
  };
}

// 2. Product Model Lifecycle & Visibility Types (Data Retention Policy)
export type ProductLifecycleStatus = 'ACTIVE' | 'ARCHIVED';
export type CustomerVisibility = 'VISIBLE' | 'HIDDEN';
export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

export interface Product {
  id: string;
  category_id?: string;
  name_uz?: string;
  name_ru?: string;
  description_uz?: string;
  description_ru?: string;
  image: string;
  image_url?: string;
  images?: string[];
  damaged_stock?: number;
  price: number; // in UZS (Sotuv narxi)
  old_price?: number; // in UZS (Eski narx / Chegirma)
  cost_price?: number; // in UZS (Tannarx - Phase 21)
  sku?: string; // e.g. "SKU-SHR-001"
  barcode?: string; // e.g. "4780012345678"
  secondary_barcodes?: string[]; // e.g. alternative or merged barcodes
  qr_code?: string; // QR code identifier or link
  weight_volume?: string; // e.g. "120 g", "0.5 L", "1 kg"
  weightVolume?: string;
  variant_name?: string; // Variant nomi e.g. "20 dona"
  variantName?: string;
  variants?: ProductVariant[]; // Variantlar / SKU ro'yxati
  manufacturer?: string; // Ishlab chiqaruvchi korxona
  total_sold_quantity?: number; // Jami sotilgan miqdori
  total_written_off_quantity?: number; // Yaroqsiz/yo'qotish sifatida chiqarilgan
  price_history?: ProductPriceHistoryEntry[]; // Narx o'zgarish tarixi
  is_sale_blocked?: boolean; // Sroki o'tgan mahsulotni avtomatik bloklash
  cashback_percent?: number; // e.g. 2%
  low_margin_threshold?: number; // e.g. 10%
  price_version?: number; // Optimistic locking
  min_stock_level?: number;
  effective_at?: string; // Price effective date
  supplier_name?: string;
  supplier_code?: string;
  unit: UnitType;
  brand?: string;
  min_stock?: number;
  branch_stock?: Record<string, number>;
  stock_quantity?: number;
  available_quantity?: number;
  reserved_quantity?: number;
  paid_stock_quantity?: number; // Total paid units received in stock
  bonus_stock_quantity?: number; // Total bonus/promotional units received in stock
  low_stock_threshold?: number; // e.g. 10 dona
  track_inventory?: boolean;
  allow_backorder?: boolean;
  stock_status?: StockStatus;
  lifecycle_status?: ProductLifecycleStatus;
  customer_visibility?: CustomerVisibility;
  is_deleted?: boolean;
  is_available?: boolean;
  is_active?: boolean; // Production Rule: Product is never physically deleted. Active = true, Inactive/Archived = false
  status?: 'active' | 'archived' | 'out_of_stock';
  deleted_at?: string | null;
  archived_at?: string | null;
  archived_by?: string | null;
  is_popular?: boolean;
  is_featured?: boolean;
  is_promo?: boolean;
  stock?: number;
  vat_percent?: number;
  vatPercent?: number;
  discount_percent?: number;
  base_unit?: string;
  baseUnit?: string;
  sale_unit?: string;
  saleUnit?: string;
  net_weight?: number;
  netWeight?: number;
  net_weight_unit?: 'g' | 'kg';
  netWeightUnit?: 'g' | 'kg';
  net_volume?: number;
  netVolume?: number;
  net_volume_unit?: 'ml' | 'l';
  netVolumeUnit?: 'ml' | 'l';
  is_weighted?: boolean;
  isWeighted?: boolean;
  allow_fractional_quantity?: boolean;
  allowFractionalQuantity?: boolean;
  weight_volume_display?: string;
  weightVolumeDisplay?: string;
  items_per_package?: number;
  itemsPerPackage?: number;
  needs_review?: boolean;
  needsReview?: boolean;
  package_type?: 'block' | 'box' | 'pack' | 'item' | 'piece' | string;
  packageType?: string;
  units_per_package?: number;
  unitsPerPackage?: number;
  packagings?: ProductPackaging[];
  ingredients?: string;
  allergens?: string;
  nutrition?: {
    calories?: number;
    protein?: number;
    fat?: number;
    carbs?: number;
  };
  country_of_origin?: string;
  storage_conditions?: string;
  expiry_period?: string;
  wholesale_price?: number;
  created_at?: string;
  updated_at?: string;

  // Product Master Memory & Origin (SAHAR.UZ)
  is_master_product?: boolean;
  master_created_at?: string;
  verified_image_url?: string;
  original_image_url?: string;
  data_source?: string;
  data_source_name?: string;
  data_verified?: boolean;
  price_applies_to?: 'package' | 'unit';
  priceAppliesTo?: 'package' | 'unit';
  packaging_verified?: boolean;
  packaging_version?: number;
  packaging_updated_at?: string;

  // Compatibility getters/aliases
  slug?: string;
  nameUz?: string;
  nameRu?: string;
  descriptionUz?: string;
  descriptionRu?: string;
  categoryId?: string;
  categorySlug?: string;
  oldPrice?: number;
  costPrice?: number;
  cashbackPercent?: number;
  inStock?: boolean;
  stockQuantity?: number;
  lowStockThreshold?: number;
  trackInventory?: boolean;
  allowBackorder?: boolean;
  stockStatus?: StockStatus;
  lifecycleStatus?: ProductLifecycleStatus;
  customerVisibility?: CustomerVisibility;
  isDeleted?: boolean;
  isArchived?: boolean;
  name?: string;
  isPopular?: boolean;
  isSpecialOffer?: boolean;
  isFeatured?: boolean;
  badgeUz?: string;
  badgeRu?: string;
  rating?: number;
  reviewsCount?: number;

  // Image Finder & Verification (Phase 24)
  image_verification_status?: 'AUTO_APPROVED' | 'ADMIN_APPROVED' | 'PENDING' | 'REJECTED' | 'MISSING' | 'MANUAL';
  image_confidence?: number;
  image_source_domain?: string;
  image_source_url?: string;
  image_candidate_count?: number;

  // Universal Latin & Cyrillic Canonical Storage (SAHAR.UZ)
  original_name?: string;
  originalName?: string;

  // Last Confirmed Purchase Cost Tracking (SAHAR.UZ Inbound Receipt)
  last_purchase_cost?: number;
  lastPurchaseCost?: number;
  last_purchase_cost_updated_at?: string;
  lastPurchaseCostUpdatedAt?: string;
  last_purchase_invoice_id?: string;
  lastPurchaseInvoiceId?: string;

  // Master Product & Multi-variant architecture (SAHAR.UZ)
  has_variants?: boolean;
  hasVariants?: boolean;
  is_parent_product?: boolean;
  isParentProduct?: boolean;
  is_variant_child?: boolean;
  isVariantChild?: boolean;
  parent_product_id?: string;
  parentProductId?: string;
  available_weights?: string[];
  availableWeights?: string[];
  available_flavors?: string[];
  availableFlavors?: string[];
  min_variant_price?: number;
  minVariantPrice?: number;
  max_variant_price?: number;
  maxVariantPrice?: number;
}

// 2b. Product Image & Finder Models
export type ProductImageType = 'MAIN' | 'GALLERY' | 'THUMBNAIL';
export type ImageVerificationStatus = 'AUTO_APPROVED' | 'ADMIN_APPROVED' | 'PENDING' | 'REJECTED' | 'MISSING' | 'MANUAL';

export type ProductSearchStatus =
  | 'QUEUED'
  | 'SEARCHING'
  | 'FOUND'
  | 'AI_ANALYZING'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'NOT_FOUND';

export type ProductImageSuggestionStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'FAILED'
  | 'EXPIRED';

export interface ProductImageScoreBreakdown {
  brand_match: boolean;
  name_match: boolean;
  volume_match: boolean;
  barcode_match: boolean;
  flavor_match?: boolean;
  packaging_match?: boolean;
  source_reliability?: boolean;
  image_quality?: boolean;
  brand_score?: number;     // 0 - 100
  product_score?: number;   // 0 - 100
  volume_score?: number;    // 0 - 100
  packaging_score?: number; // 0 - 100
  quality_score?: number;   // 0 - 100
  overall_score?: number;   // 0 - 100
  details?: string[];
}

export interface ProductImageSuggestion {
  id: string;
  productId: string;
  searchQuery: string;
  imageUrl: string;
  originalImageUrl: string;
  sourceUrl: string;
  sourceDomain: string;
  width: number;
  height: number;
  fileSize: number;
  relevanceScore: number; // 0 - 100
  brandScore: number;     // 0 - 100
  productScore: number;   // 0 - 100
  volumeScore: number;    // 0 - 100
  packagingScore?: number;// 0 - 100
  qualityScore: number;   // 0 - 100
  status: ProductImageSuggestionStatus;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  imageHash?: string;
  title?: string;
  licenseInfo?: string;
  scoreBreakdown?: ProductImageScoreBreakdown;
}

export interface ImageApprovalAuditLog {
  id: string;
  productId: string;
  productName: string;
  suggestionId: string;
  imageUrl: string;
  sourceDomain: string;
  relevanceScore: number;
  action: 'APPROVED' | 'REJECTED' | 'REPLACED';
  adminId: string;
  adminName: string;
  timestamp: string;
  previousImageUrl?: string;
  reason?: string;
}

export interface ProductImage {
  id: string;
  product_id: string;
  image_url: string; // SAHAR.UZ internal optimized URL (e.g. /api/uploads/products/{id}/main.webp)
  storage_key: string;
  source_url: string;
  source_domain: string;
  image_type: ProductImageType;
  is_primary: boolean;
  confidence_score: number; // 0 - 100
  verification_status: ImageVerificationStatus;
  score_breakdown?: ProductImageScoreBreakdown;
  title?: string;
  width?: number;
  height?: number;
  file_size?: number;
  format?: string;
  license_info?: string;
  created_at: string;
  updated_at: string;
}

export interface CandidateImageSearchResult {
  imageUrl: string;
  sourceUrl: string;
  sourceDomain: string;
  title: string;
  width?: number;
  height?: number;
  confidence: number;
  score_breakdown: ProductImageScoreBreakdown;
  verification_status: ImageVerificationStatus;
  license_info?: string;
}

export interface ProductImageJob {
  jobId: string;
  productId: string;
  productName: string;
  barcode?: string;
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'MISSING';
  foundCandidatesCount: number;
  topConfidence: number;
  assignedImageUrl?: string;
  error?: string;
  startedAt: string;
  completedAt?: string;
}

// 3. Customer Model
export interface Customer {
  id: string;
  telegram_user_id?: string;
  name: string;
  phone: string;
  username?: string;
  language?: Language;
  created_at?: string;
  updated_at?: string;

  // Extended Profile & Settings fields
  firstName?: string;
  lastName?: string;
  middleName?: string; // Otasining ismi / Sharif
  gender?: 'male' | 'female' | 'other' | '';
  email?: string; // Voluntary profile email (NOT required for login/auth)
  birthDate?: string; // Format: YYYY-MM-DD (Kun/Oy/Yil)
  verified_birth_date?: string; // Format: YYYY-MM-DD (tasdiqlangan shaxsiy ma'lumot / KYC)
  birthDateVerified?: boolean; // True if verified
  birthDateVerifiedAt?: string;

  // Birthday Reward Tracking (One claim per year, backend verified)
  birthday_reward_year?: number; // Last year claimed (e.g. 2026)
  birthday_reward_status?: 'none' | 'claimed';
  birthday_reward_claimed_at?: string;

  // Compatibility aliases
  telegramId?: string;
  telegramUsername?: string;
  preferredLanguage?: Language;
  createdAt?: string;
  addresses?: DeliveryAddress[];
  defaultAddressId?: string;
  loyaltyPoints?: number;
  loyalty_points?: number;
  cashback_balance?: number;
  cashbackBalance?: number;
  loyaltyTier?: 'BRONZE' | 'SILVER' | 'GOLD';
  birthday?: string; // Format: YYYY-MM-DD
  referral_code?: string; // e.g. "SAHAR1025"
  referralCode?: string;
  qr_token?: string; // Unique cryptographically secure customer loyalty QR token
  qrToken?: string;
  registration_status?: 'BASIC_REGISTERED' | 'FULLY_REGISTERED';
  registrationStatus?: 'BASIC_REGISTERED' | 'FULLY_REGISTERED';
  is_active?: boolean;
  isActive?: boolean;
  referred_by_customer_id?: string;
  referredByCustomerId?: string;
  referred_at?: string;
  role?: 'user' | 'customer' | 'cashier' | 'courier' | 'admin' | 'super_admin' | 'CUSTOMER' | 'COURIER' | 'ADMIN' | 'SUPER_ADMIN' | 'CASHIER';
  isCourier?: boolean;
  is_courier?: boolean;
  totalSpent?: number;
  orderCount?: number;
}

// Customer Loyalty Account (Database Source of Truth)
export interface CustomerLoyaltyAccount {
  id: string; // cla-{customerId}
  customer_id: string; // UNIQUE constraint per customer
  points_balance: number; // Persistent stored balance
  lifetime_earned: number; // Total points earned ever
  lifetime_redeemed: number; // Total points redeemed ever
  created_at: string;
  updated_at: string;
  version: number; // Optimistic locking & mutation sequence
}

// Loyalty Ledger Transaction Record (Persistent Audit Trail)
export interface LoyaltyTransactionRecord {
  id: string; // ltx-{timestamp}-{random}
  customer_id: string;
  type: 'EARN' | 'REDEEM' | 'REFUND' | 'REVERSAL' | 'ADJUSTMENT' | 'EXPIRE';
  points: number; // Points delta (e.g. +100 or -50)
  balance_after: number; // Authoritative balance after this transaction
  reference_type: 'OFFLINE_SALE' | 'ONLINE_ORDER' | 'PROMO' | 'ADMIN_ADJUSTMENT' | 'REFERRAL' | 'BIRTHDAY' | 'SYSTEM_RECONCILIATION';
  reference_id?: string; // e.g. saleId, orderId, promoId
  description: string;
  description_uz?: string;
  description_ru?: string;
  created_at: string;
  created_by?: string;
  idempotency_key?: string; // UNIQUE constraint key
  metadata?: Record<string, any>;
}

export interface LoyaltyTransaction {
  id: string;
  customerId: string;
  type: 'EARNED' | 'REDEEMED' | 'EXPIRED' | 'BONUS';
  points: number;
  descriptionUz: string;
  descriptionRu: string;
  orderId?: string;
  createdAt: string;
}

export interface ProductViewHistory {
  productId: string;
  viewedAt: string;
  viewCount: number;
}

// 4. Favorite Model
export interface Favorite {
  id: string;
  customer_id: string;
  product_id: string;
  created_at: string;
  price_at_addition?: number;
}

export interface FavoriteDetailed {
  id: string;
  customerId: string;
  productId: string;
  createdAt: string;
  priceAtAddition?: number;
  product: Product;
  hasPriceDropped?: boolean;
  priceDifference?: number;
}

// 5. Cart Model
export interface Cart {
  id: string;
  customer_id: string;
  created_at: string;
  updated_at: string;
}

// 6. CartItem Model
export interface CartItem {
  id?: string;
  cart_id?: string;
  product_id?: string;
  quantity: number;
  price_at_time?: number;
  created_at?: string;
  updated_at?: string;

  // Hydrated for UI
  product: Product;
  productId?: string;
  addedAt?: string;

  // Promotion / Bundle linkage
  bundle_id?: string;
  bundleId?: string;
  bundle_name?: string;
  bundle_price?: number;
  promotion_id?: string;
  promotionId?: string;
  discount_amount?: number;

  // Variant selection
  variant_id?: string;
  variantId?: string;
  variant_name?: string;
  variantName?: string;
  variant?: ProductVariant;
}

// 7. DeliveryAddress Model
export interface DeliveryAddress {
  id: string;
  customer_id?: string;
  telegram_user_id?: string;
  telegramUserId?: string;
  title?: string;
  city: string;
  street: string;
  house: string;
  apartment?: string;
  floor?: string;
  entrance?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  phone: string;
  district?: string;
  is_default?: boolean;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
  creation_source?: 'user_manual' | 'admin_manual' | 'legacy_unknown';
  idempotency_key?: string;
  is_active?: boolean;
  is_deleted?: boolean;
  deleted_at?: string;
  deleted_by?: string;
  cleanup_reason?: string;

  // Route & dispatch metrics
  fullAddress?: string;
  full_address?: string;
  distanceKm?: number;
  route_distance_km?: number;
  durationMinutes?: number;
  route_duration_minutes?: number;
  durationText?: string;
  hubName?: string;
  hub_name?: string;
  accuracy?: number;

  // Compatibility aliases
  address?: string;
  customerId?: string;
  isDefault?: boolean;
}

export type DeliveryMethod = 'standard' | 'express_30min' | 'scheduled' | 'pickup';
export type DeliveryType = 'DELIVERY' | 'PICKUP';

export interface BranchScheduleDay {
  open: string;
  close: string;
  is_closed?: boolean;
  isClosed?: boolean;
}

export interface BranchSchedule {
  monday: BranchScheduleDay;
  tuesday: BranchScheduleDay;
  wednesday: BranchScheduleDay;
  thursday: BranchScheduleDay;
  friday: BranchScheduleDay;
  saturday: BranchScheduleDay;
  sunday: BranchScheduleDay;
  lunch_break?: {
    enabled: boolean;
    start: string;
    end: string;
  };
  lunchBreak?: string | {
    enabled: boolean;
    start: string;
    end: string;
  };
  temporarilyClosed?: boolean;
  temporarily_closed?: boolean;
}

export interface Branch {
  id: string;
  name: string;
  nameUz?: string;
  nameRu?: string;
  code?: string;
  image?: string;
  logo?: string;
  phone: string;
  manager?: string;
  address: string;
  addressUz?: string;
  addressRu?: string;
  region?: string;
  city?: string;
  district?: string;
  street?: string;
  landmark?: string;
  description?: string;
  workingHours?: string;
  working_hours?: string;
  workingHoursUz?: string;
  workingHoursRu?: string;
  schedule?: BranchSchedule;
  has_warehouse?: boolean;
  warehouse_id?: string;
  warehouse_name?: string;
  cash_register_name?: string;
  delivery_enabled?: boolean;
  delivery_base_fee?: number;
  min_order_amount?: number;
  estimated_delivery_minutes?: number;
  assigned_delivery_zones?: string[];
  assigned_courier_ids?: string[];
  status?: 'ACTIVE' | 'INACTIVE' | 'TEMPORARILY_CLOSED' | 'ARCHIVED';
  isActive?: boolean;
  is_active?: boolean;
  is_default_branch?: boolean;
  pickup_enabled?: boolean;
  delivery_radius_km?: number;
  estimated_pickup_minutes?: number;
  // Branch Manager Contact & Governance (Extension Sections 17 & 18)
  manager_name?: string;
  manager_phone?: string;
  public_contact_phone?: string;
  manager_user_id?: string;
  manager_status?: 'ACTIVE' | 'INACTIVE';
  // Aliases for strict schema interoperability
  branch_name?: string;
  branch_code?: string;
  phone_number?: string;
  full_address?: string;
  latitude?: number;
  longitude?: number;
  estimatedReadyMinutes?: number;
  size_sqm?: number;
  opened_at?: string;
  created_at?: string;
  updated_at?: string;
  archived_at?: string;
}

export interface BranchInventory {
  id: string;
  branch_id: string;
  warehouse_id?: string;
  product_id: string;
  quantity: number;
  reserved_quantity: number;
  available_quantity: number;
  low_stock_threshold: number;
  cost_price?: number;
  sale_price?: number;
  status?: 'ACTIVE' | 'INACTIVE' | 'OUT_OF_STOCK';
  updated_at: string;
  updated_by?: string;
}

export type BranchInventoryTransactionType =
  | 'MIGRATION_SEED'
  | 'RECEIVING'
  | 'RESERVATION'
  | 'DEDUCTION'
  | 'RELEASE'
  | 'ADJUSTMENT'
  | 'TRANSFER_RESERVE'
  | 'TRANSFER_RELEASE'
  | 'TRANSFER_IN'
  | 'TRANSFER_OUT'
  | 'POS_SALE'
  | 'WRITE_OFF'
  | 'REFUND';

export interface BranchInventoryTransaction {
  id: string;
  branch_id: string;
  warehouse_id?: string;
  product_id: string;
  transaction_type: BranchInventoryTransactionType;
  quantity: number;
  previous_quantity?: number;
  new_quantity?: number;
  before_quantity?: number;
  after_quantity?: number;
  previous_reserved?: number;
  new_reserved?: number;
  unit_cost_snapshot?: number;
  transfer_id?: string;
  reference_id?: string;
  idempotency_key?: string;
  administrator_id?: string;
  administrator_name?: string;
  created_by_name?: string;
  note?: string;
  created_at: string;
}

export interface BranchReconciliationItem {
  id: string;
  entity_type:
    | 'order'
    | 'offline_sale'
    | 'inbound_receipt'
    | 'expense'
    | 'product_batch'
    | 'inventory_movement'
    | 'stock_movement'
    | 'accounting_transaction'
    | 'daily_closing'
    | 'pos_shift'
    | 'write_off'
    | 'cashback_ledger';
  entity_id: string;
  summary: string;
  legacy_branch_label?: string;
  amount_or_qty?: number;
  status: 'NEEDS_REVIEW' | 'RESOLVED' | 'DISMISSED';
  resolved_branch_id?: string;
  resolved_warehouse_id?: string;
  resolved_by?: string;
  resolved_at?: string;
  note?: string;
  created_at: string;
}

export interface BranchAuditLog {
  id: string;
  branch_id?: string;
  warehouse_id?: string;
  actor_id?: string;
  actor_name: string;
  actor_role?: string;
  action: string;
  entity_type: string;
  entity_id?: string;
  details: string;
  idempotency_key?: string;
  created_at: string;
}

export interface BranchPublicContact {
  branchId: string;
  branchName: string;
  managerName: string;
  publicContactPhone: string;
  branchPhone: string;
  fullAddress: string;
  workingHours: string;
  latitude?: number;
  longitude?: number;
}

export interface BranchEligibilityOption {
  branch_id: string;
  branch_name: string;
  branch_code?: string;
  full_address: string;
  working_hours: string;
  latitude?: number;
  longitude?: number;
  eligible: boolean;
  reason?: string;
  reason_code?: 'INACTIVE' | 'CLOSED' | 'DELIVERY_DISABLED' | 'PICKUP_DISABLED' | 'OUT_OF_STOCK' | 'OUT_OF_COVERAGE' | 'OK';
  missing_items?: Array<{ product_id: string; product_name: string; requested: number; available: number }>;
  distance_km?: number;
  estimated_minutes?: number;
  delivery_fee?: number;
  min_order_amount?: number;
  pickup_enabled: boolean;
  delivery_enabled: boolean;
  is_default_branch?: boolean;
  manager_name?: string;
  public_contact_phone?: string;
  branch_phone?: string;
}

export interface BranchFinancialSummary {
  branch_id: string;
  branch_name: string;
  branch_code?: string;
  start_date: string;
  end_date: string;
  online_orders_count: number;
  delivery_orders_count: number;
  pickup_orders_count: number;
  completed_orders_count: number;
  cancelled_orders_count: number;
  pos_transactions_count: number;
  online_gross_sales: number;
  pos_gross_sales: number;
  gross_sales: number;
  discounts_total: number;
  refunds_total: number;
  net_sales: number;
  delivery_fees_total: number;
  average_order_value: number;
  cogs_total: number;
  cogs_known_coverage_pct: number;
  gross_profit: number;
  operating_expenses: number;
  net_profit: number;
  payment_breakdown: {
    cash: number;
    card: number;
    online: number;
    cod: number;
    other: number;
  };
  cash_register: {
    opening_balance: number;
    closing_balance: number;
    expected_balance: number;
    discrepancy: number;
    shifts_count: number;
  };
  sold_items_count?: number;
  returns_count?: number;
  top_products?: Array<{ product_id: string; product_name: string; quantity: number; revenue: number; cogs?: number; profit?: number }>;
  inventory_snapshot: {
    total_skus: number;
    in_stock_count: number;
    low_stock_count: number;
    out_of_stock_count: number;
    received_quantity_period: number;
    stock_cost_value?: number;
    stock_retail_value?: number;
  };
}

export interface DailyBranchReport {
  id: string;
  report_date: string; // YYYY-MM-DD (Asia/Tashkent)
  timezone: string;
  branch_id: string;
  branch_name: string;
  branch_code?: string;
  manager_name?: string;
  metrics: BranchFinancialSummary;
  top_products: Array<{ product_id: string; product_name: string; quantity: number; revenue: number }>;
  status: 'GENERATED' | 'FAILED';
  delivery_status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
  retry_count: number;
  last_error?: string | null;
  generated_at: string;
  delivered_at?: string | null;
  updated_at: string;
}

export interface DailyConsolidatedReport {
  id: string;
  report_date: string; // YYYY-MM-DD (Asia/Tashkent)
  timezone: string;
  active_branches_count: number;
  branch_report_ids: string[];
  branch_summaries: Array<{
    branch_id: string;
    branch_name: string;
    branch_code?: string;
    total_sales: number;
    net_sales: number;
    online_orders_count: number;
    pos_transactions_count: number;
    delivery_orders_count: number;
    pickup_orders_count: number;
    cancelled_orders_count: number;
    refunds_total: number;
    gross_profit: number;
    operating_expenses: number;
    net_profit: number;
    low_stock_count: number;
    out_of_stock_count: number;
    status: 'GENERATED' | 'FAILED';
  }>;
  totals: {
    total_sales: number;
    online_sales: number;
    pos_sales: number;
    discounts_total: number;
    refunds_total: number;
    net_sales: number;
    cogs_total: number;
    gross_profit: number;
    operating_expenses: number;
    net_profit: number;
    total_orders: number;
    delivery_orders: number;
    pickup_orders: number;
    pos_transactions: number;
    cancelled_orders: number;
    average_order_value: number;
    payment_breakdown: {
      cash: number;
      card: number;
      online: number;
      cod: number;
      other: number;
    };
    cash_discrepancy_total: number;
    low_stock_total: number;
    out_of_stock_total: number;
  };
  top_branch?: { branch_id: string; branch_name: string; net_sales: number } | null;
  status: 'GENERATED' | 'PARTIAL' | 'FAILED';
  delivery_status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
  retry_count: number;
  last_error?: string | null;
  telegram_message_preview?: string;
  generated_at: string;
  delivered_at?: string | null;
  updated_at: string;
}

export interface DeliveryZone {
  id: string;
  nameUz: string;
  nameRu: string;
  region: string;
  district: string;
  assignedBranchId?: string;
  assignedBranchName?: string;
  estimatedMinutes: number;
  deliveryFee: number;
  minOrderAmount: number;
  expressAvailable: boolean;
  status: 'ACTIVE' | 'LIMITED' | 'INACTIVE';
  created_at?: string;
  updated_at?: string;
}

export type OrderStatus =
  // Canonical State Machine (Strict Lifecycle)
  | 'NEW'
  | 'PENDING'
  | 'ACCEPTED'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY'
  | 'READY_FOR_PICKUP'
  | 'COURIER_OFFERED'
  | 'COURIER_ASSIGNED'
  | 'COURIER_ACCEPTED'
  | 'GOING_TO_STORE'
  | 'AT_STORE'
  | 'PICKED_UP'
  | 'COURIER_STARTED'
  | 'COURIER_PICKED_UP'
  | 'COURIER_ON_THE_WAY'
  | 'IN_TRANSIT'
  | 'DELIVERING'
  | 'ARRIVED_AT_CUSTOMER'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED'
  // Compatibility with existing codebase & Uzbek labels
  | 'Yangi'
  | 'Qabul qilindi'
  | 'Qabul qilingan'
  | 'Tayyorlanmoqda'
  | 'Tayyor'
  | 'Olib ketishga tayyor'
  | 'Mijoz olib ketdi'
  | 'Yetkazib berilmoqda'
  | 'Yetkazildi'
  | 'Bekor qilindi'
  | 'Kuryerga berildi'
  | 'Kuryerga biriktirildi'
  | 'Kuryer qabul qildi'
  | 'Do‘konga kelyapti'
  | 'Do‘konga yetib keldi'
  | 'Kuryer do‘konda'
  | 'Kuryer yetib keldi'
  | 'Kuryerga topshirildi'
  | 'Ombordan olindi'
  | 'Yo‘lga chiqdi'
  | 'Qaytarildi'
  // Canonical statuses as string options
  | 'NEW'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'READY_FOR_COURIER'
  | 'ASSIGNED_TO_COURIER'
  | 'COURIER_ACCEPTED'
  | 'COURIER_GOING_TO_STORE'
  | 'COURIER_ARRIVED_AT_STORE'
  | 'PICKUP_CONFIRMED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'REFUNDED';

export type CanonicalOrderStatus =
  | 'NEW'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'READY_FOR_COURIER'
  | 'ASSIGNED_TO_COURIER'
  | 'COURIER_ACCEPTED'
  | 'COURIER_GOING_TO_STORE'
  | 'COURIER_ARRIVED_AT_STORE'
  | 'PICKUP_CONFIRMED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'EXCEPTION'
  | 'REFUNDED'
  // Legacy aliases
  | 'PICKED_UP'
  | 'ON_THE_WAY'
  | 'DELIVERING'
  | 'COMPLETED';

export function toCanonicalStatus(status?: string): CanonicalOrderStatus {
  if (!status) return 'NEW';
  const s = String(status).trim().toUpperCase();

  // 1. NEW
  if (s === 'YANGI' || s === 'NEW' || s === 'PENDING' || s === 'KUTILMOQDA') {
    return 'NEW';
  }

  // 2. ACCEPTED
  if (
    s === 'QABUL QILINDI' ||
    s === 'QABUL QILINGAN' ||
    s === 'ACCEPTED' ||
    s === 'CONFIRMED' ||
    s === 'ADMIN ACCEPTED' ||
    s === 'OPERATOR ACCEPTED'
  ) {
    return 'ACCEPTED';
  }

  // 3. PREPARING
  if (s === 'TAYYORLANMOQDA' || s === 'PREPARING' || s === 'YIG‘ILMOQDA' || s === 'YIG\'ILMOQDA') {
    return 'PREPARING';
  }

  // 4. READY
  if (
    s === 'TAYYOR' ||
    s === 'READY' ||
    s === 'READY_FOR_PICKUP' ||
    s === 'READY_FOR_COURIER' ||
    s === 'READY_FOR_DELIVERY' ||
    s === 'OLIB KETISHGA TAYYOR'
  ) {
    return 'READY';
  }

  // 5. ASSIGNED TO COURIER
  if (
    s === 'KURYERGA BERILDI' ||
    s === 'KURYERGA BIRIKTIRILDI' ||
    s === 'ASSIGNED_TO_COURIER' ||
    s === 'COURIER_ASSIGNED' ||
    s === 'COURIER_OFFERED'
  ) {
    return 'ASSIGNED_TO_COURIER';
  }

  // 6. COURIER ACCEPTED
  if (s === 'KURYER QABUL QILDI' || s === 'COURIER_ACCEPTED') {
    return 'COURIER_ACCEPTED';
  }

  // 7. COURIER GOING TO STORE
  if (
    s === 'DO‘KONGA KELYAPTI' ||
    s === 'DO\'KONGA KELYAPTI' ||
    s === 'DO‘KONGA KELYAPMAN' ||
    s === 'DO\'KONGA KELYAPMAN' ||
    s === 'GOING_TO_STORE' ||
    s === 'COURIER_GOING_TO_STORE'
  ) {
    return 'COURIER_GOING_TO_STORE';
  }

  // 8. COURIER ARRIVED AT STORE (CRITICAL STEP - NEVER COLLAPSE OR DROP!)
  if (
    s === 'DO‘KONGA YETIB KELDI' ||
    s === 'DO\'KONGA YETIB KELDI' ||
    s === 'DO‘KONGA YETIB KELDIM' ||
    s === 'DO\'KONGA YETIB KELDIM' ||
    s === 'KURYER DO‘KONDA' ||
    s === 'KURYER DO\'KONDA' ||
    s === 'KURYER YETIB KELDI' ||
    s === 'AT_STORE' ||
    s === 'COURIER_ARRIVED_AT_STORE' ||
    s === 'ARRIVED_AT_STORE' ||
    s === 'ARRIVED' ||
    s === 'COURIER_ARRIVED'
  ) {
    return 'COURIER_ARRIVED_AT_STORE';
  }

  // 9. PICKUP CONFIRMED (Order physically handed over to courier)
  if (
    s === 'KURYERGA TOPSHIRILDI' ||
    s === 'BUYURTMA KURYERGA TOPSHIRILDI' ||
    s === 'OMBORDAN OLINDI' ||
    s === 'BUYURTMANI OLDIM' ||
    s === 'BUYURTMA TOPSHIRILDI' ||
    s === 'PICKED_UP' ||
    s === 'PICKUP_CONFIRMED' ||
    s === 'COURIER_PICKED_UP' ||
    s === 'QABUL QILIB OLINDI'
  ) {
    return 'PICKUP_CONFIRMED';
  }

  // 10. OUT FOR DELIVERY (In transit to customer)
  if (
    s === 'YETKAZIB BERILMOQDA' ||
    s === 'YETKAZILMOQDA' ||
    s === 'YO‘LGA CHIQDI' ||
    s === 'YO\'LGA CHIQDI' ||
    s === 'OUT_FOR_DELIVERY' ||
    s === 'ON_THE_WAY' ||
    s === 'COURIER_ON_THE_WAY' ||
    s === 'IN_TRANSIT' ||
    s === 'DELIVERING' ||
    s === 'COURIER_STARTED' ||
    s === 'ARRIVED_AT_CUSTOMER' ||
    s === 'MIJOZ OLDIGA KELDIM'
  ) {
    return 'OUT_FOR_DELIVERY';
  }

  // 11. DELIVERED
  if (
    s === 'YETKAZILDI' ||
    s === 'DELIVERED' ||
    s === 'MIJOZ OLIB KETDI' ||
    s === 'COMPLETED' ||
    s === 'YAKUNLANDI' ||
    s === 'YAKUNLANGAN'
  ) {
    return 'DELIVERED';
  }

  // 12. CANCELLED
  if (s === 'BEKOR QILINDI' || s === 'BEKOR QILINGAN' || s === 'CANCELLED' || s === 'CANCELED') {
    return 'CANCELLED';
  }

  // 13. EXCEPTION
  if (s === 'MUAMMO' || s === 'EXCEPTION' || s === 'MUAMMOLI') {
    return 'EXCEPTION';
  }

  // 14. REFUNDED
  if (s === 'QAYTARILDI' || s === 'PULI QAYTARILDI' || s === 'REFUNDED') {
    return 'REFUNDED';
  }

  return 'NEW';
}

export function toStandardUzbekStatus(canonical: CanonicalOrderStatus): OrderStatus {
  switch (canonical) {
    case 'NEW':
      return 'Yangi';
    case 'ACCEPTED':
      return 'Qabul qilindi';
    case 'PREPARING':
      return 'Tayyorlanmoqda';
    case 'READY':
    case 'READY_FOR_COURIER':
      return 'Tayyor';
    case 'ASSIGNED_TO_COURIER':
      return 'Kuryerga berildi';
    case 'COURIER_ACCEPTED':
      return 'Kuryer qabul qildi';
    case 'COURIER_GOING_TO_STORE':
      return 'Do‘konga kelyapti';
    case 'COURIER_ARRIVED_AT_STORE':
      return 'Kuryer do‘konda';
    case 'PICKUP_CONFIRMED':
    case 'PICKED_UP':
      return 'Kuryerga topshirildi';
    case 'OUT_FOR_DELIVERY':
    case 'ON_THE_WAY':
    case 'DELIVERING':
      return 'Yetkazib berilmoqda';
    case 'DELIVERED':
    case 'COMPLETED':
      return 'Yetkazildi';
    case 'CANCELLED':
      return 'Bekor qilindi';
    case 'EXCEPTION':
      return 'Bekor qilindi'; // safe compatibility fallback
    case 'REFUNDED':
      return 'Qaytarildi';
    default:
      return 'Yangi';
  }
}

export interface OrderStatusDisplay {
  canonical: CanonicalOrderStatus;
  lifecycle: 'pending' | 'accepted' | 'preparing' | 'ready' | 'courier_assigned' | 'on_the_way' | 'delivered' | 'cancelled' | 'exception';
  labelUz: string;
  labelRu: string;
  descriptionUz: string;
  descriptionRu: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  accentColor: string;
}

export function getOrderStatusDisplay(status?: string): OrderStatusDisplay {
  const canon = toCanonicalStatus(status);
  switch (canon) {
    case 'NEW':
      return {
        canonical: 'NEW',
        lifecycle: 'pending',
        labelUz: 'Kutilmoqda',
        labelRu: 'В ожидании',
        descriptionUz: 'Buyurtmangiz yuborildi. Operatorimiz uni ko‘rib chiqishi kutilmoqda.',
        descriptionRu: 'Ваш заказ отправлен. Ожидается рассмотрение оператором.',
        badgeBg: 'bg-amber-500/15 dark:bg-amber-500/20',
        badgeText: 'text-amber-700 dark:text-amber-300',
        badgeBorder: 'border-amber-300/60 dark:border-amber-600/50',
        accentColor: '#f59e0b',
      };
    case 'ACCEPTED':
      return {
        canonical: 'ACCEPTED',
        lifecycle: 'accepted',
        labelUz: 'Qabul qilindi',
        labelRu: 'Принят',
        descriptionUz: 'Buyurtmangiz operator tomonidan qabul qilindi. Tayyorlash boshlanishi kutilmoqda.',
        descriptionRu: 'Ваш заказ принят оператором. Ожидается начало сборки.',
        badgeBg: 'bg-blue-500/15 dark:bg-blue-500/20',
        badgeText: 'text-blue-700 dark:text-blue-300',
        badgeBorder: 'border-blue-300/60 dark:border-blue-600/50',
        accentColor: '#3b82f6',
      };
    case 'PREPARING':
      return {
        canonical: 'PREPARING',
        lifecycle: 'preparing',
        labelUz: 'Tayyorlanmoqda',
        labelRu: 'Собирается',
        descriptionUz: 'Buyurtmangiz tayyorlanmoqda. Mahsulotlar yig‘ilib, tekshirilmoqda.',
        descriptionRu: 'Ваш заказ готовится. Товары собираются и проверяются.',
        badgeBg: 'bg-indigo-500/15 dark:bg-indigo-500/20',
        badgeText: 'text-indigo-700 dark:text-indigo-300',
        badgeBorder: 'border-indigo-300/60 dark:border-indigo-600/50',
        accentColor: '#6366f1',
      };
    case 'READY':
    case 'READY_FOR_COURIER':
      return {
        canonical: 'READY',
        lifecycle: 'ready',
        labelUz: 'Tayyor',
        labelRu: 'Готов',
        descriptionUz: 'Buyurtmangiz tayyor. Kuryerga topshirish kutilmoqda.',
        descriptionRu: 'Ваш заказ готов. Ожидается передача курьеру.',
        badgeBg: 'bg-cyan-500/15 dark:bg-cyan-500/20',
        badgeText: 'text-cyan-700 dark:text-cyan-300',
        badgeBorder: 'border-cyan-300/60 dark:border-cyan-600/50',
        accentColor: '#06b6d4',
      };
    case 'ASSIGNED_TO_COURIER':
    case 'COURIER_ACCEPTED':
    case 'COURIER_GOING_TO_STORE':
    case 'COURIER_ARRIVED_AT_STORE':
      return {
        canonical: 'ASSIGNED_TO_COURIER',
        lifecycle: 'courier_assigned',
        labelUz: 'Kuryer tayinlandi',
        labelRu: 'Курьер назначен',
        descriptionUz: 'Buyurtmangiz uchun kuryer tayinlandi.',
        descriptionRu: 'Для вашего заказа назначен курьер.',
        badgeBg: 'bg-purple-500/15 dark:bg-purple-500/20',
        badgeText: 'text-purple-700 dark:text-purple-300',
        badgeBorder: 'border-purple-300/60 dark:border-purple-600/50',
        accentColor: '#a855f7',
      };
    case 'PICKUP_CONFIRMED':
    case 'PICKED_UP':
    case 'OUT_FOR_DELIVERY':
    case 'ON_THE_WAY':
    case 'DELIVERING':
      return {
        canonical: 'OUT_FOR_DELIVERY',
        lifecycle: 'on_the_way',
        labelUz: 'Kuryer yo‘lda',
        labelRu: 'Курьер в пути',
        descriptionUz: 'Kuryeringiz yo‘lda. Yetib kelish vaqti muntazam yangilanadi.',
        descriptionRu: 'Ваш курьер в пути. Время прибытия регулярно обновляется.',
        badgeBg: 'bg-violet-500/15 dark:bg-violet-500/20',
        badgeText: 'text-violet-700 dark:text-violet-300',
        badgeBorder: 'border-violet-300/60 dark:border-violet-600/50',
        accentColor: '#8b5cf6',
      };
    case 'DELIVERED':
    case 'COMPLETED':
      return {
        canonical: 'DELIVERED',
        lifecycle: 'delivered',
        labelUz: 'Yetkazildi',
        labelRu: 'Доставлен',
        descriptionUz: 'Buyurtmangiz muvaffaqiyatli yetkazildi. SAHAR.UZ’ni tanlaganingiz uchun rahmat!',
        descriptionRu: 'Ваш заказ успешно доставлен. Спасибо, что выбрали SAHAR.UZ!',
        badgeBg: 'bg-emerald-500/15 dark:bg-emerald-500/20',
        badgeText: 'text-emerald-700 dark:text-emerald-300',
        badgeBorder: 'border-emerald-300/60 dark:border-emerald-600/50',
        accentColor: '#10b981',
      };
    case 'CANCELLED':
      return {
        canonical: 'CANCELLED',
        lifecycle: 'cancelled',
        labelUz: 'Bekor qilindi',
        labelRu: 'Отменен',
        descriptionUz: 'Buyurtma bekor qilindi.',
        descriptionRu: 'Заказ отменен.',
        badgeBg: 'bg-rose-500/15 dark:bg-rose-500/20',
        badgeText: 'text-rose-700 dark:text-rose-300',
        badgeBorder: 'border-rose-300/60 dark:border-rose-600/50',
        accentColor: '#f43f5e',
      };
    case 'EXCEPTION':
      return {
        canonical: 'EXCEPTION',
        lifecycle: 'exception',
        labelUz: 'Muammo yuz berdi',
        labelRu: 'Требуется внимание',
        descriptionUz: 'Buyurtmada muammo yuz berdi va operator aralashuvi kerak.',
        descriptionRu: 'Возникла проблема с заказом, требуется вмешательство оператора.',
        badgeBg: 'bg-red-500/15 dark:bg-red-500/20',
        badgeText: 'text-red-700 dark:text-red-300',
        badgeBorder: 'border-red-300/60 dark:border-red-600/50',
        accentColor: '#ef4444',
      };
    default:
      return {
        canonical: 'NEW',
        lifecycle: 'pending',
        labelUz: 'Kutilmoqda',
        labelRu: 'В ожидании',
        descriptionUz: 'Buyurtmangiz yuborildi. Operatorimiz uni ko‘rib chiqishi kutilmoqda.',
        descriptionRu: 'Ваш заказ отправлен. Ожидается рассмотрение оператором.',
        badgeBg: 'bg-amber-500/15 dark:bg-amber-500/20',
        badgeText: 'text-amber-700 dark:text-amber-300',
        badgeBorder: 'border-amber-300/60 dark:border-amber-600/50',
        accentColor: '#f59e0b',
      };
  }
}

/**
 * Check if order is in active lifecycle state (NOT completed or cancelled)
 */
export function isOrderActive(orderOrStatus?: any): boolean {
  if (!orderOrStatus) return false;
  const statusStr = typeof orderOrStatus === 'string' ? orderOrStatus : orderOrStatus.status;
  const canon = toCanonicalStatus(statusStr);
  return canon !== 'DELIVERED' && canon !== 'COMPLETED' && canon !== 'CANCELLED' && canon !== 'REFUNDED';
}

/**
 * Check if order is in Courier's active operational list
 * Statuses: ASSIGNED_TO_COURIER, COURIER_ACCEPTED, COURIER_GOING_TO_STORE,
 * COURIER_ARRIVED_AT_STORE, PICKUP_CONFIRMED, OUT_FOR_DELIVERY
 * Excluded: DELIVERED, CANCELLED, REFUNDED
 */
export function isCourierOrderActive(orderOrStatus?: any): boolean {
  if (!orderOrStatus) return false;
  const statusStr = typeof orderOrStatus === 'string' ? orderOrStatus : orderOrStatus.status;
  const canon = toCanonicalStatus(statusStr);
  return [
    'ASSIGNED_TO_COURIER',
    'COURIER_ACCEPTED',
    'COURIER_GOING_TO_STORE',
    'COURIER_ARRIVED_AT_STORE',
    'PICKUP_CONFIRMED',
    'PICKED_UP',
    'OUT_FOR_DELIVERY',
    'ON_THE_WAY',
    'DELIVERING',
  ].includes(canon);
}

export function isValidStatusTransition(
  currentStatus: string,
  targetStatus: string,
  actorRole?: string
): { valid: boolean; error?: string } {
  const currentCanon = toCanonicalStatus(currentStatus);
  const targetCanon = toCanonicalStatus(targetStatus);

  if (currentCanon === targetCanon) {
    return { valid: true }; // Idempotent
  }

  // Super admin can override any state for recovery except directly into invalid dead ends
  const isSuperAdmin = actorRole === 'super_admin' || actorRole === 'admin';

  // Terminal states cannot be transitioned except through explicit admin retry
  if (currentCanon === 'CANCELLED') {
    if (targetCanon === 'NEW' || targetCanon === 'ACCEPTED') {
      return { valid: true }; // Admin retry allowed
    }
    return {
      valid: false,
      error: 'Bekor qilingan buyurtma statusini to‘g‘ridan-to‘g‘ri o‘zgartirib bo‘lmaydi. Qayta ishga tushirish uchun "Retry" tugmasidan foydalaning.',
    };
  }

  if (currentCanon === 'DELIVERED' || currentCanon === 'COMPLETED') {
    if (targetCanon === 'REFUNDED') {
      return { valid: true }; // Refund allowed
    }
    return {
      valid: false,
      error: 'Yetkazib berilgan buyurtma statusini o‘zgartirib bo‘lmaydi.',
    };
  }

  // Cancellation is permitted from any non-terminal state
  if (targetCanon === 'CANCELLED') {
    return { valid: true };
  }

  // Explicit forbidden shortcuts:
  // Courier arrived at store CANNOT jump directly to DELIVERED without pickup and delivery
  if (currentCanon === 'COURIER_ARRIVED_AT_STORE' && targetCanon === 'DELIVERED') {
    return {
      valid: false,
      error: 'Do‘konga yetib kelgan kuryer buyurtmani qabul qilib olmasdan va yo‘lga chiqmasdan turib "Yetkazildi" holatiga o‘tkaza olmaydi.',
    };
  }

  // Strict state machine transitions (Section 2 & 3)
  const transitions: Record<string, string[]> = {
    NEW: ['ACCEPTED', 'CANCELLED'],
    ACCEPTED: ['PREPARING', 'CANCELLED'],
    PREPARING: ['READY', 'READY_FOR_COURIER', 'CANCELLED'],
    READY: ['ASSIGNED_TO_COURIER', 'COURIER_ACCEPTED', 'COURIER_ARRIVED_AT_STORE', 'DELIVERED', 'CANCELLED'],
    READY_FOR_COURIER: ['ASSIGNED_TO_COURIER', 'COURIER_ACCEPTED', 'COURIER_ARRIVED_AT_STORE', 'DELIVERED', 'CANCELLED'],
    ASSIGNED_TO_COURIER: ['READY', 'COURIER_ACCEPTED', 'COURIER_GOING_TO_STORE', 'COURIER_ARRIVED_AT_STORE', 'CANCELLED'],
    COURIER_ACCEPTED: ['COURIER_GOING_TO_STORE', 'COURIER_ARRIVED_AT_STORE', 'PICKUP_CONFIRMED', 'CANCELLED'],
    COURIER_GOING_TO_STORE: ['COURIER_ARRIVED_AT_STORE', 'PICKUP_CONFIRMED', 'CANCELLED'],
    COURIER_ARRIVED_AT_STORE: ['PICKUP_CONFIRMED', 'CANCELLED'],
    PICKUP_CONFIRMED: ['OUT_FOR_DELIVERY', 'ON_THE_WAY', 'CANCELLED'],
    PICKED_UP: ['OUT_FOR_DELIVERY', 'ON_THE_WAY', 'CANCELLED'],
    OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED', 'EXCEPTION'],
    ON_THE_WAY: ['DELIVERED', 'CANCELLED', 'EXCEPTION'],
    DELIVERING: ['DELIVERED', 'CANCELLED', 'EXCEPTION'],
    EXCEPTION: ['PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'CANCELLED'],
    DELIVERED: ['REFUNDED'],
    COMPLETED: ['REFUNDED'],
    CANCELLED: ['ACCEPTED', 'NEW'],
    REFUNDED: [],
  };

  const allowed = transitions[currentCanon] || [];
  if (allowed.includes(targetCanon) || (isSuperAdmin && targetCanon !== 'DELIVERED')) {
    return { valid: true };
  }

  return {
    valid: false,
    error: `"${currentStatus}" holatidan "${targetStatus}" holatiga to‘g‘ridan-to‘g‘ri o‘tkazib bo‘lmaydi.`,
  };
}

// 8. OrderItem Model (Historical Snapshot Protection)
export interface OrderItem {
  id?: string;
  order_id?: string;
  product_id?: string;
  product_name_snapshot?: string;
  product_name_ru_snapshot?: string;
  unit_snapshot?: UnitType;
  price_snapshot?: number; // Historical selling price at order time
  cost_price_snapshot?: number; // Historical unit cost price at order time (alias)
  unit_cost_snapshot?: number; // Historical unit cost price at order time (Phase 21)
  discount_snapshot?: number; // Promotional discount per unit
  realized_unit_price?: number; // Effective final price paid per unit
  unit_profit_snapshot?: number; // realized_unit_price - unit_cost_snapshot
  quantity: number;
  subtotal?: number; // realized_unit_price * quantity
  total_profit?: number; // unit_profit_snapshot * quantity
  image_snapshot?: string;
  promotion_id?: string;
  promotion_name?: string;
  bundle_id?: string;
  bundle_name?: string;

  // Compatibility UI fields
  productId?: string;
  nameUz?: string;
  nameRu?: string;
  product_name?: string;
  name?: string;
  unit?: UnitType;
  price?: number;
  unitCost?: number;
  unitProfit?: number;
  total?: number;
  totalProfit?: number;
  image?: string;
  bundleId?: string;
  bundleName?: string;
  promotionId?: string;
  promotionName?: string;

  // Variant snapshot
  variant_id?: string;
  variantId?: string;
  variant_name_snapshot?: string;
  variantNameSnapshot?: string;
  variant_name?: string;
  variantName?: string;
}

// 9. OrderStatusHistory Model
export interface OrderStatusHistory {
  id?: string;
  order_id?: string;
  status: OrderStatus;
  comment?: string;
  comment_ru?: string;
  created_at?: string;

  // Actor identification
  actorId?: string;
  actorName?: string;
  actorRole?: string;

  // Compatibility UI fields
  timestamp?: string;
  noteUz?: string;
  noteRu?: string;
}

// 9.2 Order Status Notification Record (Idempotency and Tracking)
export interface OrderStatusNotificationRecord {
  id: string; // e.g. "notif_osh_..."
  order_id: string;
  order_number: string;
  customer_telegram_id: string | number;
  status: string; // e.g. "Tayyor"
  canonical_status: string; // e.g. "READY"
  status_transition_id?: string;
  idempotency_key: string; // UNIQUE: `${order_id}:${canonical_status}`
  sending_status: 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED';
  telegram_message_id?: number;
  attempt_count: number;
  error_details?: string;
  created_at: string;
  sent_at?: string;
  updated_at: string;
}

// 9.5 Order Address Snapshot Model (Immutable point-in-time delivery snapshot)
export interface OrderAddressSnapshot {
  address_id?: string;
  addressId?: string;
  full_address: string;
  fullAddress?: string;
  city: string;
  street: string;
  house: string;
  apartment?: string;
  floor?: string;
  entrance?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  phone?: string;
  contact_name?: string;
  contactName?: string;
  delivery_distance_km?: number;
  road_distance_km?: number;
  duration_minutes?: number;
  duration_text?: string;
  hub_name?: string;
  created_at?: string;
}

// 10. Order Model
export interface Order {
  id: string;
  order_number?: string; // e.g. "SU-89421"
  customer_id?: string;
  address_id?: string;
  delivery_address_snapshot?: OrderAddressSnapshot;
  deliveryAddressSnapshot?: OrderAddressSnapshot;
  delivery_method?: DeliveryMethod;
  delivery_fee?: number;
  subtotal: number;
  total: number;
  payment_method?: 'cash_on_delivery' | 'cash_or_card_on_delivery' | 'click' | 'payme' | 'xazna' | 'paynet' | 'CLICK' | 'PAYME' | 'XAZNA' | 'PAYNET' | 'CASH' | 'CARD' | string;
  payment_status?: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'PARTIALLY_REFUNDED' | 'PARTIALLY_PAID';
  payment_id?: string;
  paid_at?: string;
  payment_confirmed_at?: string;
  payment_confirmed_by?: string;
  comment?: string;
  status: OrderStatus;
  created_at?: string;
  updated_at?: string;
  business_date?: string; // Business date in Asia/Tashkent (YYYY-MM-DD)

  // Hydrated relational data for UI rendering
  customer?: Customer;
  delivery_address?: DeliveryAddress;
  items?: OrderItem[];
  status_history?: OrderStatusHistory[];

  // Reorder Tracking Fields
  reordered_from_order_id?: string;
  reorderedFromOrderId?: string;
  is_reorder?: boolean;
  isReorder?: boolean;

  // Compatibility fields
  telegram_user_id?: string;
  telegramUserId?: string;
  orderNumber?: string;
  customerId?: string;
  customerName?: string;
  customer_name?: string;
  customerPhone?: string;
  customer_phone?: string;
  deliveryFee?: number;
  deliveryMethod?: DeliveryMethod;
  deliveryAddress?: DeliveryAddress;
  address?: DeliveryAddress;
  deliveryTimeSlot?: string;
  deliveryDate?: string;
  deliveryStartTime?: string;
  deliveryEndTime?: string;
  deliverySlotId?: string;
  deliverySlotLabel?: string;
  delayReason?: string;
  estimatedDeliveryTime?: string;
  delivery_date?: string;
  delivery_start_time?: string;
  delivery_end_time?: string;
  delivery_slot_id?: string;
  delivery_slot_label?: string;
  delay_reason?: string;
  estimated_delivery_time?: string;
  paymentMethod?: string;
  paymentStatus?: 'pending' | 'paid';
  statusHistory?: OrderStatusHistory[];
  createdAt?: string;
  telegramNotified?: boolean;
  bonus_discount?: number;
  bonusDiscount?: number;
  cashback_earned?: number;
  cashbackAmount?: number;
  applied_bonus_id?: string;
  appliedBonusId?: string;
  promo_code?: string;
  promoCode?: string;
  discount_amount?: number;
  discountAmount?: number;
  original_total?: number;
  originalTotal?: number;

  // Pickup & Multi-Branch specific fields
  deliveryType?: DeliveryType;
  delivery_type?: DeliveryType;
  fulfillment_type?: DeliveryType;
  branch_assignment_type?: 'AUTO' | 'MANUAL';
  branch_name_snapshot?: string;
  branch_address_snapshot?: string;
  branch_phone_snapshot?: string;
  branch_manager_snapshot?: string;
  branch_stock_reserved?: boolean;
  branch_stock_deducted?: boolean;
  pickupBranchId?: string;
  pickup_branch_id?: string;
  pickupBranchName?: string;
  pickup_branch_name?: string;
  pickupBranchAddress?: string;
  pickup_branch_address?: string;
  pickupReadyAt?: string;
  pickup_ready_at?: string;
  branch_transfer_history?: Array<{
    id: string;
    from_branch_id: string;
    from_branch_name: string;
    to_branch_id: string;
    to_branch_name: string;
    reason?: string;
    transferred_by_id: string;
    transferred_by_name: string;
    transferred_at: string;
  }>;

  // --- Operator & Audit Trail Fields (Requirement 9 & 10) ---
  accepted_by_user_id?: string;
  accepted_by_name?: string;
  accepted_by_role?: string;
  accepted_at?: string;

  // --- Courier Assignment & Lifecycle Fields (Requirement 3 & 7) ---
  courier_id?: string;
  courierId?: string;
  courier_name?: string;
  courierName?: string;
  courier_phone?: string;
  courierPhone?: string;
  courier_telegram_id?: string | number;
  courierTelegramId?: string | number;
  courier_telegram_username?: string;
  courierTelegramUsername?: string;
  assigned_courier_id?: string;
  assigned_courier_name?: string;
  assigned_courier_phone?: string;
  assigned_courier_telegram?: string;
  customerAddress?: string;
  courier_assigned_at?: string;
  courierAssignedAt?: string;
  courier_accepted_at?: string;
  courierAcceptedAt?: string;
  courier_arrived_at?: string;
  courierArrivedAt?: string;
  courier_started_at?: string;
  courierStartedAt?: string;
  status_changed_at?: string;
  statusChangedAt?: string;
  deliveryStatus?: string;
  picked_up_at?: string;
  on_the_way_at?: string;
  delivered_at?: string;
  dispatched_at?: string;
  dispatchedAt?: string;

  // --- Dynamic Distance & Route Fields (Requirement 1 & 5) ---
  delivery_distance_km?: number;
  delivery_duration_minutes?: number;
  delivery_duration_text?: string;
  delivery_latitude?: number;
  delivery_longitude?: number;
  delivery_zone_name?: string;
  road_distance_km?: number;
  roadDistanceKm?: number;
  distanceKm?: number;
  distance_km?: number;
  customer_latitude?: number;
  customer_longitude?: number;
  calculation_source?: 'GPS' | 'Saved Location' | 'Routing API' | string;
  calculation_timestamp?: string;

  // Origin & Destination canonical routing snapshots
  origin_branch_id?: string;
  originBranchId?: string;
  origin_branch_name?: string;
  originBranchName?: string;
  origin_latitude?: number;
  originLatitude?: number;
  origin_longitude?: number;
  originLongitude?: number;
  origin_address?: string;
  originAddress?: string;
  destination_latitude?: number;
  destinationLatitude?: number;
  destination_longitude?: number;
  destinationLongitude?: number;
  destination_address?: string;
  destinationAddress?: string;
  delivery_distance_meters?: number;
  estimated_delivery_minutes?: number;
  route_provider?: string;
  route_calculated_at?: string;
  tracking_status?: 'NOT_STARTED' | 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  accepted_by_courier_id?: string;
  started_at?: string;

  // --- Cashier Order Packing & Preparation Fields ---
  branch_id?: string;
  branchId?: string;
  branch_name?: string;
  branchName?: string;
  prepared_by_user_id?: string;
  prepared_by_name?: string;
  prepared_at?: string;
  ready_at?: string;
  ready_by?: string;
  checklist_items?: Record<string, boolean>;

  // Failure & Retry tracking
  is_failed?: boolean;
  retry_count?: number;
  last_retry_at?: string;
  failure_reason?: string;

  // --- POS & Financial Audit Integration ---
  stock_deducted?: boolean;
  stock_restored?: boolean;
  rejection_reason?: string;
  rejected_by?: string;
  rejected_at?: string;
  refunded_amount?: number;
  refunded_at?: string;
  refunded_by?: string;
  refund_reason?: string;
  refund_history?: OfflineSaleRefundHistoryEntry[];
  sale_id?: string;
  converted_to_sale_at?: string;
}

// 11. Reorder System Models
export type ReorderItemStatus =
  | 'available'
  | 'out_of_stock'
  | 'price_changed'
  | 'stock_limited'
  | 'deleted';

export interface ReorderItemAnalysis {
  variantId?: string;
  variantName?: string;
  productId: string;
  originalName: string;
  originalPrice: number;
  originalQuantity: number;
  currentProduct?: Product;
  currentPrice: number;
  currentStock: number;
  isAvailable: boolean;
  isDeleted: boolean;
  hasPriceChanged: boolean;
  priceDifference: number; // currentPrice - originalPrice
  isDiscounted: boolean;
  adjustedQuantity: number; // Math.min(originalQuantity, currentStock)
  status: ReorderItemStatus;
  selected: boolean;
}

export interface ReorderValidationResponse {
  valid: boolean;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  isEligible: boolean;
  ineligibleReason?: string;
  items: ReorderItemAnalysis[];
  totalOriginalItems: number;
  availableItemsCount: number;
  unavailableItemsCount: number;
  priceChangedCount: number;
  hasExistingCartItems: boolean;
  existingCartItemsCount: number;
  calculatedSubtotal: number;
}

export interface ReorderRequestPayload {
  orderId: string;
  customerId: string;
  selectedProductIds?: string[];
  mode?: 'merge' | 'replace';
  customQuantities?: Record<string, number>;
}

export interface ReorderResult {
  success: boolean;
  addedCount: number;
  totalRequested: number;
  unavailableCount: number;
  priceChangedCount: number;
  cart: CartItem[];
  warnings: string[];
  message: string;
}

export interface FrequentPurchasedProduct {
  productId: string;
  product: Product;
  purchaseCount: number;
  totalQuantity: number;
  lastPurchasedAt: string;
}

export interface ReorderAnalyticsSummary {
  totalReordersCount: number;
  totalReordersRevenue: number;
  reorderSharePercentage: number;
  reorderCustomersCount: number;
  topReorderedProducts: Array<{
    product: Product;
    reorderCount: number;
    totalQuantityReordered: number;
    revenue: number;
  }>;
}

// Delivery Configuration Settings
export type NavigationProvider =
  | 'yandex_maps'
  | 'yandex_navi'
  | 'google_maps'
  | 'twogis'
  | 'waze'
  | 'apple_maps';

export type NavigationAction = 'view_map' | 'navigate';

export interface NavigationLocation {
  latitude?: number;
  longitude?: number;
  addressText?: string;
  title?: string;
  landmark?: string;
  city?: string;
}

export interface NavigationProviderConfig {
  id: NavigationProvider;
  nameUz: string;
  nameRu: string;
  brandColor: string;
  badgeText?: string;
  descriptionUz: string;
  descriptionRu: string;
  isNaviSupported: boolean;
}

export interface DistanceZone {
  id: string;
  nameUz: string;
  nameRu: string;
  minKm: number;
  maxKm: number;
  fee: number;
  isActive: boolean;
}

export interface EtaTier {
  id: string;
  minKm: number;
  maxKm: number;
  minMinutes: number;
  maxMinutes: number;
  labelUz: string;
  labelRu: string;
}

export interface StoreOriginConfig {
  id: string;
  name: string;
  country: string;
  region: string;
  city: string;
  neighborhood: string;
  street: string;
  landmark: string;
  fullAddress: string;
  latitude: number;
  longitude: number;
  isPinVerified: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface DeliveryConfig {
  standardDeliveryFee: number; // 15,000 UZS
  expressDeliveryFee: number; // 25,000 UZS
  freeDeliveryThreshold: number; // 150,000 UZS
  minOrderAmount: number; // 20,000 UZS
  estimatedStandardMinutes: number; // 45
  estimatedExpressMinutes: number; // 30
  defaultNavigationProvider?: NavigationProvider;
  warehouseLatitude?: number;
  warehouseLongitude?: number;
  warehouseAddress?: string;
  storeOrigin?: StoreOriginConfig;

  // Dynamic Distance Tariffs (Requirement 1)
  baseDeliveryFee?: number; // minimal yetkazib berish narxi (masalan 10,000 UZS)
  baseDistanceKm?: number; // minimal narx ichiga kiruvchi masofa (masalan 3 km)
  perKmFee?: number; // 1 km narxi bazaviy masofadan keyin (masalan 1,500 UZS/km)
  maxDeliveryRadiusKm?: number; // maksimal xizmat ko'rsatish radiusi (masalan 35 km)
  surgeMultiplier?: number; // tig'iz payt / ob-havo koeffitsiyenti (default 1.0)
  additionalServiceFee?: number; // qo'shimcha xizmat haqi (masalan 0 UZS)
  useZonePricing?: boolean; // zonal tarif yoqilganligi
  distanceZones?: DistanceZone[]; // masofa zonalari
  etaTiers?: EtaTier[]; // masofa bo'yicha ETA zonalari (0-1km: 15-25 min, 1-3km: 25-40 min, 3-5km: 40-60 min)
}

export interface OrderAuditLog {
  id: string;
  order_id: string;
  user_id: string;
  user_name: string;
  role: AdminUser['role'] | 'customer' | 'system';
  action:
    | 'ORDER_CREATED'
    | 'ORDER_ACCEPTED'
    | 'STATUS_CHANGED'
    | 'COURIER_ASSIGNED'
    | 'COURIER_PICKED_UP'
    | 'COURIER_ON_THE_WAY'
    | 'ORDER_DELIVERED'
    | 'ORDER_CANCELLED'
    | 'OPERATOR_TRANSFERRED'
    | 'DELIVERY_ADDRESS_UPDATED'
    | string;
  old_value?: string;
  new_value?: string;
  metadata?: Record<string, any>;
  created_at: string;
}

export type CourierStatus =
  | 'OFFLINE'
  | 'ONLINE'
  | 'AVAILABLE'
  | 'BUSY'
  | 'ON_THE_WAY_TO_STORE'
  | 'AT_STORE'
  | 'PICKED_UP'
  | 'DELIVERING'
  | 'ARRIVED_AT_CUSTOMER'
  | 'DELIVERED'
  | 'SUSPENDED'
  | 'active'
  | 'busy'
  | 'offline'
  | 'inactive';

export type CourierVerificationStatus =
  | 'PENDING_APPROVAL'
  | 'ACTIVE'
  | 'REJECTED'
  | 'SUSPENDED';

export type VehicleType = 'CAR' | 'MOTORCYCLE' | 'SCOOTER' | 'BICYCLE' | 'OTHER';

export interface CourierVehicle {
  vehicle_type: VehicleType;
  vehicle_brand?: string;
  vehicle_model?: string;
  vehicle_color?: string;
  vehicle_plate_number?: string;
  vehicle_photo?: string;
  additional_information?: string;
}

export interface CourierStatistics {
  today: {
    orders_count: number;
    delivered: number;
    cancelled: number;
    rejected: number;
    total_earnings: number;
    avgDeliveryMinutes: number;
  };
  week: {
    orders_count: number;
    delivered: number;
    cancelled: number;
    total_earnings: number;
    rating: number;
  };
  month: {
    orders_count: number;
    delivered: number;
    cancelled: number;
    total_earnings: number;
    rating: number;
  };
  totalDelivered: number;
  totalRejected: number;
  rating: number;
  totalRatings: number;
}

export interface Courier {
  id: string;
  customerId?: string;
  customer_id?: string;
  telegramId: number | string;
  telegram_user_id?: string;
  telegramUsername?: string;
  telegram_username?: string;
  phoneNumber: string;
  phone?: string;
  fullName: string;
  first_name?: string;
  last_name?: string;
  profile_photo?: string;
  status: CourierStatus;
  verification_status?: CourierVerificationStatus;
  isActive: boolean;
  is_active?: boolean;
  vehicle?: CourierVehicle;
  branch_id?: string;
  branch?: string;
  assigned_branch_ids?: string[];
  currentLatitude?: number;
  currentLongitude?: number;
  latitude?: number;
  longitude?: number;
  lastLocationAt?: string;
  last_location_at?: string;
  last_seen_at?: string;
  last_heartbeat_at?: string;
  active_order_id?: string;
  statistics?: CourierStatistics;
  rating?: number;
  rating_count?: number;
  rejection_count?: number;
  created_at?: string;
  updated_at?: string;
}

export type CanonicalRole =
  | 'CUSTOMER'
  | 'COURIER'
  | 'ADMIN'
  | 'SUPER_ADMIN'
  | 'BRANCH_MANAGER'
  | 'WAREHOUSE_OPERATOR'
  | 'ACCOUNTANT'
  | 'DELIVERY_OPERATOR'
  | 'CASHIER';

export interface CanonicalUser {
  id: string;
  telegramId: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  role: CanonicalRole;
  status: 'ACTIVE' | 'BLOCKED' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
}

export interface CourierProfileData {
  id: string;
  userId: string;
  customerId?: string;
  telegramId: string;
  fullName: string;
  phoneNumber: string;
  phone?: string;
  courierStatus: 'ONLINE' | 'OFFLINE' | 'BUSY';
  status?: CourierStatus;
  verification_status?: CourierVerificationStatus;
  isActive: boolean;
  transportType: string;
  transportModel: string;
  transportNumber: string;
  vehicle?: CourierVehicle;
  rating: number;
  ratingCount?: number;
  totalDeliveries: number;
  completedDeliveries: number;
  cancelledDeliveries: number;
  todayDeliveries?: number;
  rejectionCount?: number;
  activeOrderId?: string;
  currentLatitude?: number;
  currentLongitude?: number;
  lastLocationUpdate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CourierOrderOffer {
  id: string;
  order_id: string;
  courier_id: string;
  courier_name?: string;
  status: 'OFFERED' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED';
  offered_at: string;
  expires_at: string;
  responded_at?: string;
  rejection_reason?: string;
  rejection_comment?: string;
}

export interface CourierAssignment {
  id: string;
  order_id: string;
  courier_id: string;
  courier_name: string;
  assigned_by: string;
  assigned_at: string;
  status: 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | 'REASSIGNED';
  unassigned_at?: string;
  unassigned_reason?: string;
  reassigned_to?: string;
  reassigned_to_name?: string;
}

export interface CourierRejectLog {
  id: string;
  order_id: string;
  courier_id: string;
  courier_name?: string;
  reason: 'Juda uzoq' | 'Hozir bandman' | 'Transport muammosi' | 'Ishni tugatdim' | 'Boshqa sabab' | string;
  comment?: string;
  created_at: string;
}

export interface CourierLocation {
  id: string;
  courier_id: string;
  courierId?: string;
  courier_name?: string;
  courierName?: string;
  order_id?: string;
  orderId?: string;
  latitude: number;
  longitude: number;
  accuracy?: number;
  speed?: number;
  heading?: number;
  timestamp?: string;
  created_at: string;
}

// Admin Permissions for RBAC
export type AdminPermission =
  | 'dashboard.read'
  | 'orders.read'
  | 'orders.update'
  | 'products.read'
  | 'products.create'
  | 'products.update'
  | 'products.delete'
  | 'categories.read'
  | 'categories.create'
  | 'categories.update'
  | 'categories.delete'
  | 'customers.read'
  | 'customers.update'
  | 'delivery.read'
  | 'delivery.update'
  | 'statistics.read'
  | 'admins.read'
  | 'admins.create'
  | 'admins.update'
  | 'admins.delete'
  | 'permissions.manage'
  | 'settings.read'
  | 'settings.update'
  | 'support_phone.update'
  | 'security.manage'
  | 'pricing.read'
  | 'pricing.update'
  | 'cost_price.read'
  | 'cost_price.update'
  | 'profit.read'
  | 'pricing.bulk_update'
  | 'inventory.manage'
  | 'inventory.alerts.read'
  | 'inventory.alerts.manage'
  | 'inventory.alerts.acknowledge'
  | 'orders.manage'
  | 'catalog.manage'
  | 'referrals.read'
  | 'referrals.manage'
  | 'referrals.statistics'
  | 'referrals.settings'
  | 'reviews.read'
  | 'reviews.moderate'
  | 'reviews.delete'
  | 'reviews.reply'
  | 'delivery.slots.read'
  | 'delivery.slots.create'
  | 'delivery.slots.update'
  | 'delivery.slots.delete'
  | 'sales.create'
  | 'sales.read'
  | 'inbound.create'
  | 'inbound.read'
  | 'batches.read'
  | 'cashier.dashboard.view'
  | 'cashier.customer.search'
  | 'cashier.qr.scan'
  | 'cashier.sale.create'
  | 'cashier.cashback.create'
  | 'cashier.sale.history'
  | 'cashier.receipt.print'
  | 'PRODUCT_COST_VIEW'
  | 'finance.read'
  | 'finance.manage'
  | 'finance.expenses.create'
  | 'finance.expenses.read'
  | 'finance.profit.read'
  | 'finance.reports.read'
  | 'finance.audit.read'
  | 'finance.cash.reconcile'
  | 'PRODUCT_COST_EDIT'
  | 'PROFIT_VIEW'
  | 'FINANCE_VIEW'
  | '*';

export interface AuditLogEntry {
  id: string;
  admin_id?: string;
  admin_name?: string;
  admin_role?: string;
  telegram_id?: string;
  action: string;
  target_entity?: string;
  previous_value?: any;
  new_value?: any;
  details: string;
  metadata?: any;
  performed_by?: string;
  ip?: string;
  device?: string;
  session_id?: string;
  timestamp: string;
  created_at?: string;
}

export interface AdminSessionRecord {
  session_token: string;
  admin_id: string;
  username: string;
  role: string;
  telegram_id?: string;
  created_at: string;
  expires_at: string;
  is_valid: boolean;
}

export interface SystemSettingsRecord {
  support_phone: string;
  super_admin_login: string;
  super_admin_password_hash: string;
  super_admin_telegram_id: string;
  super_admin_telegram_username?: string;
  bot_username: string;
  store_name: string;
  slogan: string;
  store_address?: string;
  store_inn?: string;
  delivery_working_hours: string;
  working_hours?: string;
  currency: string;
  currency_symbol?: string;
  custom_webapp_url?: string;
  admin_banner_image?: string;
  admin_banner_quote?: string;
  updated_at?: string;

  // Birthday Reward Configuration
  birthday_bonus_enabled?: boolean;
  birthday_bonus_amount?: number;
  birthday_bonus_type?: 'FIXED_AMOUNT' | 'PERCENTAGE';
  birthday_days_before_to_show?: number;
  birthday_bonus_validity_days?: number;
  birthday_bonus_max_claims_per_year?: number;
  birthday_min_order_amount?: number;

  // Kassa (POS) PIN-code protection configuration
  pos_pin_enabled?: boolean;
  pos_pin_hash?: string;
  pos_pin_length?: 4 | 6;
  pos_pin_updated_at?: string;
  has_pos_pin?: boolean;

  // Fixed SAHAR.UZ Store Origin GPS configuration
  store_origin?: StoreOriginConfig;
}

export interface BirthdayRewardStatus {
  eligible: boolean;
  daysUntilBirthday: number; // 0 if today, positive if upcoming
  birthdayToday: boolean;
  rewardAvailable: boolean; // eligible AND not yet claimed
  rewardClaimed: boolean; // already claimed for this birthday cycle
  bonusAmount: number;
  bonusType: 'FIXED_AMOUNT' | 'PERCENTAGE';
  targetYear: number;
  birthDate?: string;
  verified: boolean;
  windowDaysBefore: number;
  validityDays: number;
  rewardExpiresAt?: string;
  messageUz?: string;
  messageRu?: string;
}

export interface AnalyticsEventRecord {
  id: string;
  type: string;
  user_id?: string;
  telegram_id?: string;
  metadata?: Record<string, any>;
  timestamp: string;
}

// 12. Inventory Management & Alert Models (Phase 19 & 20)
export type InventoryMovementType =
  | 'PURCHASE'
  | 'PURCHASE_RETURN'
  | 'SALE'
  | 'MANUAL_INCREASE'
  | 'MANUAL_DECREASE'
  | 'ADJUSTMENT'
  | 'RETURN'
  | 'DAMAGE'
  | 'CANCELLED_ORDER'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'RESERVATION'
  | 'WRITE_OFF'
  | 'OTHER';

export interface InventoryMovement {
  id: string;
  product_id: string;
  product_name?: string;
  branch_id?: string;
  warehouse_id?: string;
  type: InventoryMovementType;
  quantity: number; // positive for additions, negative for reductions
  before_quantity: number;
  after_quantity: number;
  reason: string;
  reference_type?: 'order' | 'manual' | 'import' | 'cancellation' | 'transfer' | 'reversal' | 'pos_sale' | 'return';
  reference_id?: string;
  unit?: string;
  batch_id?: string;
  batch_number?: string;
  created_by: string;
  created_by_id?: string;
  created_at: string;
}

export type InventoryAlertType = 'LOW_STOCK' | 'OUT_OF_STOCK' | 'RESTOCKED' | 'EXPIRED' | 'EXPIRING_SOON';

export type InventoryAlertStatus = 'ACTIVE' | 'READ' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface InventoryAlert {
  id: string;
  product_id: string;
  product_name: string;
  product_name_ru?: string;
  product_image?: string;
  sku?: string;
  unit?: UnitType;
  type: InventoryAlertType;
  previous_stock: number;
  current_stock: number;
  threshold: number;
  status: InventoryAlertStatus;
  is_read: boolean;
  acknowledged_by?: string;
  acknowledged_by_id?: string;
  acknowledged_at?: string;
  telegram_sent: boolean;
  telegram_error?: string;
  retry_count?: number;
  created_at: string;
  updated_at: string;
  triggered_at?: string;
}

export interface InventoryAlertSettings {
  low_stock_enabled: boolean;
  out_of_stock_enabled: boolean;
  restock_enabled: boolean;
  telegram_enabled: boolean;
  in_app_enabled: boolean;
  default_low_stock_threshold: number;
  admin_recipient_ids: string[];
  cooldown_minutes: number;
  default_threshold?: number;
  repeat_alert_interval_minutes?: number;
  notify_telegram?: boolean;
  notify_sound?: boolean;
}

export interface ProductStockStateRecord {
  productId: string;
  currentState: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  lastAlertSentAt?: string;
  lastAlertId?: string;
}

export interface BusinessAnalyticsSummary {
  kpis: {
    gross_revenue: number;
    product_revenue: number;
    delivery_revenue: number;
    total_cost: number;
    net_profit: number;
    profit_margin_percent: number;
    total_orders: number;
    completed_orders: number;
    cancelled_orders: number;
    return_rate_percent: number;
    average_order_value: number;
    average_profit_per_order: number;
  };
  category_performance: Array<{
    category_id: string;
    category_name: string;
    items_sold: number;
    gross_revenue: number;
    total_cost: number;
    gross_profit: number;
    profit_margin_percent: number;
  }>;
  product_performance: Array<{
    product_id: string;
    product_name: string;
    units_sold: number;
    gross_revenue: number;
    gross_profit: number;
    profit_margin_percent: number;
  }>;
  customer_insights: {
    total_customers: number;
    active_customers: number;
    repeat_customers: number;
    repeat_purchase_rate: number;
    new_customers_in_period: number;
  };
  time_series: Array<{
    date: string;
    orders_count: number;
    revenue: number;
    cost: number;
    profit: number;
    margin_percent: number;
  }>;
}

// 13. Comprehensive Business Analytics Models (Phase 18)
export type AnalyticsPeriod = 'today' | '7d' | '30d' | '3m' | '6m' | '1y' | 'custom';

export interface KPIComparisonValue {
  current: number;
  previous: number;
  percentChange: number | null; // e.g. +15.4 or -8.2
  trend: 'up' | 'down' | 'neutral';
}

export interface BusinessAnalyticsOverview {
  period: AnalyticsPeriod;
  dateFrom: string;
  dateTo: string;
  previousDateFrom: string;
  previousDateTo: string;
  revenue: KPIComparisonValue;
  ordersCount: KPIComparisonValue;
  customersCount: KPIComparisonValue;
  averageCheck: KPIComparisonValue;
  grossProfit: KPIComparisonValue;
  grossMarginPercent: KPIComparisonValue;
  cancelledOrdersCount: number;
  cancelledLossAmount: number;
  deliveredOrdersCount: number;
  activeCustomersCount: number;
  repeatCustomersCount: number;
  repeatCustomerRate: number; // percentage
}

export interface ChartDataPoint {
  label: string;
  date?: string;
  revenue: number;
  orders: number;
  profit?: number;
}

export interface CategoryAnalyticsItem {
  categoryId: string;
  categoryName: string;
  ordersCount: number;
  unitsSold: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  marginPercent: number;
}

export interface ProductAnalyticsItem {
  productId: string;
  productName: string;
  productNameRu?: string;
  image: string;
  categoryName: string;
  unitsSold: number;
  ordersCount: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  marginPercent: number;
  currentStock: number;
}

export interface HourlySalesItem {
  hour: number; // 0 to 23
  hourLabel: string; // "00:00", "01:00", ...
  ordersCount: number;
  revenue: number;
}

export interface DayOfWeekSalesItem {
  dayIndex: number; // 0 = Mon, ..., 6 = Sun
  dayName: string; // "Dushanba", "Seshanba", etc.
  ordersCount: number;
  revenue: number;
  averageOrder: number;
}

export interface CustomerAnalyticsRankItem {
  customerId: string;
  customerName: string;
  phone: string;
  ordersCount: number;
  totalSpent: number;
  averageCheck: number;
  lastOrderDate: string;
  registeredDate: string;
}

export interface ConversionFunnelItem {
  step: string;
  label: string;
  count: number;
  conversionPercent: number;
  dropoffPercent: number;
}

export interface DeliveryPerformanceMetrics {
  totalDeliveries: number;
  completedDeliveries: number;
  failedDeliveries: number;
  averageDeliveryMinutes: number;
  onTimePercent: number;
}

// Super Admin Telegram IDs are NEVER stored or evaluated in frontend code.
// Authoritative SUPER_ADMIN verification is strictly performed on the backend via SUPER_ADMIN_TELEGRAM_ID.
export const SUPER_ADMIN_TELEGRAM_ID = '';
export const SUPER_ADMIN_TELEGRAM_USERNAME = '';

/**
 * Normalizes Telegram usernames:
 * - Strips leading '@'
 * - Lowercases
 * - Trims whitespace
 */
export function normalizeTelegramUsername(username?: string | null): string {
  if (!username) return '';
  return String(username).trim().replace(/^@+/, '').toLowerCase();
}

export function isSuperAdminUsername(_username?: string | null): boolean {
  return false;
}

export function isSuperAdminIdentity(_params: {
  username?: string | null;
  telegramId?: string | number | null;
}): boolean {
  return false;
}

export interface AdminUser {
  id: string;
  username: string;
  name: string;
  phone?: string;
  role:
    | 'super_admin'
    | 'admin'
    | 'branch_manager'
    | 'manager'
    | 'accountant'
    | 'warehouse_operator'
    | 'operator'
    | 'delivery_operator'
    | 'worker'
    | 'courier'
    | 'warehouse'
    | 'warehouse_manager'
    | 'cashier'
    | 'omborchi'
    | 'kassir';
  branch?: string;
  branch_id?: string;
  assigned_branch_ids?: string[];
  is_env_admin?: boolean;
  status?: 'Faol' | 'Nofaol';
  is_active?: boolean;
  telegram_id?: string;
  pin?: string; // 4-6 digit numeric PIN for POS and lock-screen release
  pos_register_id?: string; // e.g. "KASSA-01"
  session_lock_timeout_minutes?: number; // Inactivity auto-lock duration
  permissions?: AdminPermission[];
  created_at?: string;
  last_login?: string;
}

// 12. Price & Cost Management Models (Phase 21)
export type PriceStatus =
  | 'healthy'
  | 'low_margin'
  | 'zero_profit'
  | 'negative_profit'
  | 'unpriced';

export type PriceChangeReason =
  | 'Supplier price increased'
  | 'Supplier price decreased'
  | 'Promotion / Sale'
  | 'Flash sale'
  | 'Market competition adjustment'
  | 'Price correction'
  | 'Periodic revision'
  | 'Currency fluctuation'
  | 'Bulk adjustment'
  | 'Other';

export interface PriceHistoryEntry {
  id: string;
  product_id: string;
  product_name: string;
  product_name_ru?: string;
  sku?: string;
  old_cost_price: number;
  new_cost_price: number;
  old_selling_price: number;
  new_selling_price: number;
  old_margin: number;
  new_margin: number;
  old_profit: number;
  new_profit: number;
  changed_by: string;
  changed_by_id?: string;
  changed_by_role?: string;
  reason: string;
  comment?: string;
  created_at: string;
  effective_at?: string;
}

export interface ProductPricingAnalysis {
  productId: string;
  productNameUz: string;
  productNameRu?: string;
  sku?: string;
  barcode?: string;
  image: string;
  categoryName?: string;
  costPrice: number;
  sellingPrice: number;
  oldPrice?: number;
  unitGrossProfit: number;
  profitMarginPercent: number;
  markupPercent: number;
  status: PriceStatus;
  isAvailable: boolean;
  stockQuantity: number;
  stockCostValue: number;
  stockSellingValue: number;
  stockPotentialProfit: number;
  cashbackPercent: number;
  lowMarginThreshold: number;
  priceVersion: number;
  effectiveAt?: string;
  updatedAt?: string;
}

export interface ProductPricingOverview {
  totalProductsCount: number;
  totalInventoryCost: number;
  totalInventorySellingValue: number;
  potentialGrossProfit: number;
  averageMargin: number;
  healthyCount: number;
  lowMarginCount: number;
  zeroProfitCount: number;
  negativeProfitCount: number;
  unpricedCount: number;
}

export interface ProfitAnalyticsSummary {
  period: 'today' | 'week' | 'month' | 'quarter' | 'year' | 'all';
  totalRevenue: number;
  totalCOGS: number; // Cost of Goods Sold
  totalGrossProfit: number;
  grossMarginPercent: number;
  totalUnitsSold: number;
  ordersCount: number;
  averageOrderProfit: number;
  topProfitableProducts: Array<{
    productId: string;
    productName: string;
    image: string;
    unitsSold: number;
    revenue: number;
    cogs: number;
    grossProfit: number;
    marginPercent: number;
  }>;
  lowMarginProducts: Array<{
    productId: string;
    productName: string;
    image: string;
    costPrice: number;
    sellingPrice: number;
    unitProfit: number;
    marginPercent: number;
  }>;
  negativeProfitProducts: Array<{
    productId: string;
    productName: string;
    image: string;
    costPrice: number;
    sellingPrice: number;
    unitLoss: number;
    marginPercent: number;
  }>;
}

export interface BulkPriceUpdatePayload {
  productIds?: string[];
  categoryId?: string;
  target: 'selling_price' | 'cost_price' | 'both';
  type: 'percentage' | 'fixed_amount' | 'target_margin';
  value: number; // e.g. +10 (for 10%), -5, 2000 (fixed amount), or 25 (for 25% margin)
  rounding: 'none' | '100' | '500' | '1000';
  reason: string;
  comment?: string;
}

// ----------------------------------------------------
// 22. Phase 16: Back-in-Stock & Enhanced Notification Models
// ----------------------------------------------------

export type AppNotificationCategory =
  | 'ALL'
  | 'UNREAD'
  | 'ORDERS'
  | 'PROMOS'
  | 'SYSTEM';

export type AppNotificationType =
  | 'ORDER_UPDATE'
  | 'PRICE_DROP'
  | 'SPECIAL_PROMO'
  | 'SYSTEM'
  | 'NEW_PRODUCT'
  | 'PRODUCT_DISCOUNT'
  | 'FLASH_SALE'
  | 'PERSONALIZED_OFFER'
  | 'CASHBACK_REWARD'
  | 'REFERRAL_UPDATE'
  | 'LOYALTY_LEVEL_UP'
  | 'PRODUCT_BACK_IN_STOCK'
  | 'SPECIAL_BONUS'
  | 'BIRTHDAY_BONUS'
  | 'ADMIN_LOW_STOCK'
  | 'ADMIN_OUT_OF_STOCK';

export interface AppNotification {
  id: string;
  customerId?: string;
  type: AppNotificationType;
  titleUz: string;
  titleRu: string;
  bodyUz: string;
  bodyRu: string;
  messageUz?: string;
  messageRu?: string;
  data?: Record<string, any>;
  deepLink?: string; // e.g. "orders", "bonuses", "product:prod-1"
  read: boolean;
  status?: 'read' | 'unread';
  readAt?: string;
  updatedAt?: string;
  isArchived?: boolean;
  priority?: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
  createdAt: string;
}

export interface ProductRestockSubscription {
  id: string;
  customerId: string;
  productId: string;
  status: 'ACTIVE' | 'NOTIFIED' | 'CANCELLED';
  createdAt: string;
  notifiedAt?: string;
}

export interface NotificationPreference {
  customerId: string;
  ordersEnabled: boolean; // Always true for critical transactional updates
  newProductsEnabled: boolean;
  discountsEnabled: boolean;
  personalizedOffersEnabled: boolean;
  flashSaleEnabled: boolean;
  specialBonusesEnabled: boolean;
  referralCashbackEnabled: boolean;
  telegramEnabled: boolean;
  updatedAt?: string;
}

// ----------------------------------------------------
// 23. Phase 17: Special Bonuses Engine Models
// ----------------------------------------------------

export type BonusType =
  | 'WELCOME_BONUS'
  | 'FIRST_ORDER_BONUS'
  | 'BIRTHDAY_BONUS'
  | 'SPEND_MILESTONE_BONUS'
  | 'SPECIAL_DAY_BONUS'
  | 'MANUAL_BONUS'
  | 'REACTIVATION_BONUS'
  | 'LOYALTY_BONUS'
  | 'CAMPAIGN_BONUS'
  | 'VOUCHER'
  | 'MANUAL_GRANT';

export type BonusDiscountType = 'FIXED_AMOUNT' | 'PERCENTAGE';

export type BonusStatus = 'ACTIVE' | 'USED' | 'EXPIRED' | 'CANCELLED';

export type BonusAudience =
  | 'ALL_ACTIVE'
  | 'NEW_CUSTOMERS'
  | 'REPEAT_CUSTOMERS'
  | 'VIP_CUSTOMERS'
  | 'INACTIVE_CUSTOMERS';

export interface Bonus {
  id: string;
  customerId: string;
  campaignId?: string;
  type: BonusType;
  titleUz: string;
  titleRu: string;
  descriptionUz?: string;
  descriptionRu?: string;
  discountType: BonusDiscountType;
  amount: number; // in UZS for FIXED_AMOUNT or % (e.g. 10 for 10%)
  minOrderAmount: number; // minimum basket subtotal required
  maxDiscountAmount?: number; // max cap for percentage discounts
  status: BonusStatus;
  usageLimit: number; // usually 1
  usedCount: number;
  expiresAt: string; // ISO 8601 string in Asia/Tashkent business semantics
  createdAt: string;
  usedAt?: string;
  usedInOrderId?: string;
  reason?: string;
  issuedByAdminId?: string;
  issuedByAdminName?: string;
}

export interface BonusCampaign {
  id: string;
  nameUz: string;
  nameRu: string;
  type: BonusType;
  discountType: BonusDiscountType;
  amount: number;
  minOrderAmount: number;
  startsAt: string;
  expiresAt: string;
  audience: BonusAudience;
  usageLimit: number;
  isActive: boolean;
  sendTelegram: boolean;
  sendInApp: boolean;
  totalIssued: number;
  totalRedeemed: number;
  createdAt: string;
}

export interface BonusTransaction {
  id: string;
  customerId: string;
  bonusId: string;
  type: 'ISSUED' | 'REDEEMED' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED';
  amount: number;
  currency: 'UZS';
  referenceId?: string; // e.g. orderId
  descriptionUz: string;
  descriptionRu: string;
  createdAt: string;
}

export interface BonusAnalytics {
  totalIssuedCount: number;
  totalRedeemedCount: number;
  totalExpiredCount: number;
  totalCancelledCount: number;
  totalIssuedAmount: number;
  totalRedeemedAmount: number;
  redemptionRatePercent: number;
}

export type ReviewStatus = 'PUBLISHED' | 'HIDDEN' | 'FLAGGED';

export interface ReviewAdminResponse {
  message: string;
  respondedAt: string;
  adminName: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  product_id?: string;
  productName?: string;
  productImage?: string;
  orderId?: string;
  order_id?: string;
  orderNumber?: string;
  customerId: string;
  customer_id?: string;
  customerName: string;
  customerPhone?: string;
  rating: number; // 1 to 5
  comment: string;
  photos?: string[];
  status?: ReviewStatus;
  isVerifiedPurchase?: boolean;
  adminResponse?: ReviewAdminResponse;
  createdAt: string;
  updatedAt?: string;
}

export interface ProductReviewSummary {
  averageRating: number;
  totalReviews: number;
  ratingDistribution: {
    5: number;
    4: number;
    3: number;
    2: number;
    1: number;
  };
}

export type ReviewSortOption = 'newest' | 'highest' | 'lowest' | 'with_photos';

// ==========================================
// DELIVERY TIME SLOTS (Phase 6)
// ==========================================

export interface DeliverySlot {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // e.g. "08:00", "14:00"
  endTime: string; // e.g. "10:00", "16:00"
  labelUz: string; // e.g. "08:00 - 10:00"
  labelRu: string; // e.g. "08:00 - 10:00"
  capacity: number; // Max orders per slot, e.g. 20
  bookedCount: number; // Currently booked count, e.g. 7
  isActive: boolean;
  isAsap?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeliverySlotAvailability {
  slot: DeliverySlot;
  isAvailable: boolean;
  remainingCapacity: number;
  isPast: boolean;
  reason?: string;
}

export type AppMode = 'ADMIN' | 'CUSTOMER';

export type ScreenType =
  | 'home'
  | 'categories'
  | 'catalog'
  | 'product_details'
  | 'search'
  | 'favorites'
  | 'cart'
  | 'checkout'
  | 'address_manager'
  | 'order_confirmation'
  | 'my_orders'
  | 'orders'
  | 'profile'
  | 'referral'
  | 'flash_sales'
  | 'bundles'
  | 'cashier'
  | 'pos'
  | 'pos_login'
  | 'warehouse'
  | 'admin'
  | 'admin_engine'
  | 'courier'
  | 'payment_result';

// ==========================================
// 13. PROMOTIONS & FLASH SALES (Phase 11)
// ==========================================

export type PromotionType =
  | 'FLASH_SALE'
  | 'CATEGORY_DISCOUNT'
  | 'PRODUCT_DISCOUNT'
  | 'BUY_X_GET_Y'
  | 'SPECIAL_OFFER';

export type PromotionStatus =
  | 'UPCOMING'
  | 'ACTIVE'
  | 'EXPIRED'
  | 'PAUSED'
  | 'CANCELLED';

export type DiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';

export interface Promotion {
  id: string;
  nameUz: string;
  nameRu: string;
  descriptionUz?: string;
  descriptionRu?: string;
  type: PromotionType;
  status: PromotionStatus;
  discountType: DiscountType;
  discountValue: number; // e.g. 20 (for 20%) or 15000 (for 15,000 UZS)
  productId?: string;
  productIds?: string[];
  categoryId?: string;
  badgeTextUz?: string;
  badgeTextRu?: string;
  startAt: string; // ISO string
  endAt: string; // ISO string
  usageLimit?: number; // total allowed redemptions
  usageCount: number;
  perCustomerLimit?: number;
  minOrderAmount?: number;
  isActive: boolean;
  bannerImage?: string;
  priority?: number;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  // Hydrated fields for UI
  product?: Product;
  products?: Product[];
  category?: Category;
  viewsCount?: number;
  clicksCount?: number;
  ordersCount?: number;
  totalRevenue?: number;
  totalGrossProfit?: number;
  totalDiscountAmount?: number;
}

export interface PromotionCalculationResult {
  hasPromotion: boolean;
  promotion?: Promotion;
  originalPrice: number;
  discountedPrice: number;
  savingAmount: number;
  discountPercentage: number;
  isFlashSale: boolean;
  timeRemainingSeconds?: number;
  isExpired?: boolean;
}

// ==========================================
// 13B. DYNAMIC PROMOTIONAL BANNERS
// ==========================================

export type BannerTargetType = 'PRODUCT' | 'CATEGORY' | 'URL' | 'NONE';
export type BannerStatus = 'ACTIVE' | 'INACTIVE';

export interface PromotionalBanner {
  id: string;
  title: string;
  subtitle?: string;
  image: string;
  mobile_image?: string;
  button_text?: string;
  target_type: BannerTargetType;
  target_id?: string;
  target_url?: string;
  discount_label?: string;
  start_at?: string; // ISO 8601 UTC
  end_at?: string;   // ISO 8601 UTC
  display_order: number;
  status: BannerStatus;
  branch_ids: string[]; // Empty array means visible in all branches
  created_at: string;   // ISO 8601 UTC
  updated_at: string;   // ISO 8601 UTC
}

// ==========================================
// 14. PRODUCT BUNDLES (Phase 9)
// ==========================================

export type BundleStatus = 'ACTIVE' | 'INACTIVE' | 'EXPIRED';
export type BundlePricingType = 'FIXED_PRICE' | 'PERCENTAGE_DISCOUNT';

export interface ProductBundleItem {
  productId: string;
  quantity: number;
  // Hydrated snapshots
  product?: Product;
  productSnapshot?: Partial<Product>;
  priceSnapshot?: number;
  costPriceSnapshot?: number;
}

export interface ProductBundle {
  id: string;
  nameUz: string;
  nameRu: string;
  slug?: string;
  descriptionUz?: string;
  descriptionRu?: string;
  image: string;
  status: BundleStatus;
  pricingType: BundlePricingType;
  bundlePrice: number; // Final selling price for the bundle
  discountValue?: number; // % or fixed discount
  originalPriceTotal?: number; // Sum of individual product prices
  items: ProductBundleItem[];
  badgeUz?: string;
  badgeRu?: string;
  startAt?: string;
  endAt?: string;
  maxQuantityPerOrder?: number;
  totalSold?: number;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  // Hydrated statistics
  viewsCount?: number;
  ordersCount?: number;
  totalRevenue?: number;
  totalGrossProfit?: number;
}

export interface BundleValidationResult {
  isValid: boolean;
  bundle: ProductBundle;
  originalTotal: number;
  bundlePrice: number;
  totalSavings: number;
  savingsPercentage: number;
  isAllInStock: boolean;
  outOfStockItems: Array<{ productId: string; productName: string; required: number; available: number }>;
  maxAvailableQuantity: number;
}

// ==========================================
// 15. REFERRAL AUDIT & SETTINGS LOG
// ==========================================

export interface ReferralSettingsAuditEntry {
  id: string;
  timestamp: string;
  adminName: string;
  adminId?: string;
  changes: Array<{
    field: string;
    fieldLabelUz: string;
    oldValue: any;
    newValue: any;
  }>;
  notes?: string;
}

// ==========================================
// 12. REFERRAL SYSTEM MODELS (Phase 13)
// ==========================================

export type ReferralStatus =
  | 'PENDING'
  | 'REGISTERED'
  | 'QUALIFIED'
  | 'REWARDED'
  | 'CANCELLED';

export interface Referral {
  id: string;
  referrerCustomerId: string;
  referredCustomerId: string;
  referralCode: string;
  status: ReferralStatus;
  createdAt: string;
  registeredAt?: string;
  qualifiedAt?: string;
  rewardedAt?: string;
  qualifyingOrderId?: string;
  qualifyingOrderAmount?: number;
  referrerRewardAmount: number; // in UZS (Cashback)
  referredRewardAmount: number; // in UZS (Welcome Cashback)
  rewardType: 'CASHBACK';
  referrerRewarded: boolean;
  referredRewarded: boolean;
  idempotencyKey?: string;
  notes?: string;

  // Hydrated relational data for UI rendering
  referrerCustomer?: Partial<Customer>;
  referredCustomer?: Partial<Customer>;
  qualifyingOrder?: Partial<Order>;
}

export interface ReferralSettings {
  isActive: boolean;
  referrerBonusAmount: number; // e.g. 10,000 UZS
  referredBonusAmount: number; // e.g. 10,000 UZS
  minQualifyingOrderAmount: number; // e.g. 50,000 UZS
  rewardType: 'CASHBACK';
  rewardTrigger: 'DELIVERED';
  updatedAt?: string;
  updatedBy?: string;
}

export interface CustomerReferralHistoryItem {
  id: string;
  friendDisplayName: string; // Privacy protected (e.g. "Do'stingiz (Rustam)")
  status: ReferralStatus;
  date: string;
  bonusEarned?: number;
}

export interface CustomerReferralStats {
  referralCode: string;
  shareLink: string;
  shareMessage: string;
  totalInvited: number;
  registeredCount: number;
  qualifiedCount: number;
  rewardedCount: number;
  totalEarnedBonus: number;
  pendingCount: number;
  referrerBonusPerFriend: number;
  referredWelcomeBonus: number;
  minOrderAmount: number;
  history: CustomerReferralHistoryItem[];
}

export interface ReferralFunnelMetrics {
  linkShared: number;
  landingViews: number;
  registrations: number;
  firstOrders: number;
  qualifiedOrders: number;
  rewardsIssued: number;
  conversionShareToRegPercent: number;
  conversionRegToQualPercent: number;
}

export interface AdminReferralAnalytics {
  totalReferrals: number;
  pendingCount: number;
  registeredCount: number;
  qualifiedCount: number;
  rewardedCount: number;
  cancelledCount: number;
  totalBonusesDistributed: number;
  totalReferralRevenue: number;
  netReferralRevenue: number; // totalReferralRevenue - totalBonusesDistributed
  averageReferralOrderValue: number;
  funnel: ReferralFunnelMetrics;
}


export interface ScreenNavigationState {
  screen: ScreenType;
  params?: {
    categoryId?: string;
    productId?: string;
    orderId?: string;
    searchQuery?: string;
    fromScreen?: ScreenType;
  };
}

// Declare Telegram WebApp interface on Window global
declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready: () => void;
        expand: () => void;
        close: () => void;
        headerColor?: string;
        initData?: string;
        initDataUnsafe?: {
          query_id?: string;
          user?: {
            id: number;
            first_name: string;
            last_name?: string;
            username?: string;
            language_code?: string;
            is_premium?: boolean;
          };
          auth_date?: number;
          hash?: string;
          start_param?: string;
        };
        sendData?: (data: string) => void;
        openTelegramLink?: (url: string) => void;
        openLink?: (url: string) => void;
        HapticFeedback?: {
          impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
          notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
          selectionChanged: () => void;
        };
      };
    };
  }
}

// 12. Promo Code (Promokodlar) System Models
export type PromoCodeDiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT';
export type PromoCodeDisplayStatus = 'ACTIVE' | 'AVAILABLE' | 'EXPIRING_SOON' | 'EXPIRED' | 'USED' | 'DEPLETED' | 'DISABLED';

export interface PromoCode {
  id: string;
  code: string; // e.g. "SAHAR2026"
  titleUz: string;
  titleRu: string;
  descriptionUz?: string;
  descriptionRu?: string;
  discountType: PromoCodeDiscountType;
  discountValue: number; // e.g. 20 (percent) or 20000 (UZS)
  minOrderAmount: number; // e.g. 100000 UZS
  maxDiscountAmount?: number; // max cap in UZS for percentage discounts
  categoryId?: string; // Optional: category restriction
  categoryNameUz?: string;
  productId?: string; // Optional single product
  productIds?: string[]; // Optional: product restriction
  startsAt?: string;
  expiresAt: string; // ISO 8601
  usageLimit: number; // Global usage cap (e.g. 1000)
  usedCount: number;
  perCustomerLimit: number; // Cap per customer (typically 1)
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
  // Compatibility fields
  is_active?: boolean;
  discount_type?: PromoCodeDiscountType;
  discount_value?: number;
  min_order_amount?: number;
  usage_limit?: number;
  used_count?: number;
  title_uz?: string;
  title_ru?: string;
  expires_at?: string;
}

export interface CustomerPromoCodeUsage {
  id: string;
  promoCodeId: string;
  promoCode: string;
  customerId: string;
  orderId?: string;
  discountAmount: number;
  usedAt: string;
}

export interface CustomerSavedPromoCode {
  id: string;
  customerId: string;
  promoCodeId: string;
  promoCode: string;
  savedAt: string;
}

export interface PromoCodeValidationResult {
  valid: boolean;
  code?: string;
  promoCode?: PromoCode;
  discountAmount?: number;
  finalTotal?: number;
  error?: string;
  errorUz?: string;
  errorRu?: string;
  messageUz?: string;
  messageRu?: string;
  reason?: 'NOT_FOUND' | 'INACTIVE' | 'EXPIRED' | 'DEPLETED' | 'CUSTOMER_LIMIT_REACHED' | 'MIN_ORDER_NOT_MET' | 'CATEGORY_MISMATCH';
}

export interface SupportTicket {
  id: string;
  name: string;
  phone: string;
  subject: string;
  message: string;
  status: 'Yangi' | 'Ko‘rib chiqilmoqda' | 'Hal qilindi';
  created_at: string;
  telegram_user_id?: string;
  notes?: string;
}

// ==========================================
// ADMIN QUICK ACCESS & POS INVENTORY MODELS
// ==========================================

export interface DailySaleProductItem {
  productId: string;
  productName: string;
  barcode?: string;
  quantity: number;
  salePrice: number;
  costPrice?: number;
  totalPrice: number;
}

export interface CashExpenseItem {
  id: string;
  saleId?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  branch: string;
  shift?: string;
  amount: number;
  category: 'TOVAR_TOLOV' | 'SUPPLIER_TOLOV' | 'XODIM_MAOSH' | 'MAYDA_XARAJAT' | 'TRANSPORT' | 'KOMMUNAL' | 'BOSHQA' | string;
  categoryLabel: string;
  note?: string;
  createdBy: string;
  createdAt: string;
}

export interface SaleReturnItem {
  id: string;
  saleId?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  branch: string;
  shift?: string;
  amount: number;
  reason: string;
  paymentMethod: 'CASH' | 'CARD' | 'ELECTRONIC' | 'OTHER';
  orderReceiptNo?: string;
  responsibleStaff: string;
  note?: string;
  createdAt: string;
}

export interface DailySaleAuditLog {
  id: string;
  saleId?: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'CLOSE_SHIFT' | 'REOPEN_SHIFT';
  userName: string;
  userRole: string;
  details: string;
  timestamp: string;
}

export interface DailySaleRecord {
  id: string;
  date: string; // YYYY-MM-DD
  business_date?: string; // Business date in Asia/Tashkent (YYYY-MM-DD)
  branch: string;
  branch_id?: string;
  warehouse_id?: string;
  shift?: '1-smena' | '2-smena' | '3-smena' | 'KUNLIK' | string;
  cashierName?: string;

  // Sales Breakdown
  cashAmount: number;
  cardAmount: number; // Terminal
  electronicAmount: number; // Click, Payme, Uzum, etc.
  otherAmount: number;
  qrAmount?: number; // QR tushumi
  grossTotalAmount?: number;
  totalAmount: number; // Backward-compatible, equals grossTotalAmount
  netTotalAmount?: number; // Sof savdo = totalAmount - returnsTotal

  // Cash Session & Reconciliation
  openingCash?: number; // Boshlang'ich kassa
  cashExpensesTotal?: number; // Kassadan chiqarilgan pul
  returnsTotal?: number; // Qaytarishlar summasi
  discountsTotal?: number; // Chegirmalar summasi
  discountsCount?: number; // Chegirmalar soni
  discountReason?: string;
  discountApprovedBy?: string;
  expectedCash?: number; // Kutilayotgan kassa
  actualCash?: number; // Kun oxiridagi haqiqiy kassa
  cashDiscrepancy?: number; // actualCash - expectedCash
  discrepancyType?: 'BALANCED' | 'SHORTAGE' | 'OVERAGE';
  discrepancyReason?: string;

  // Customer & Order Metrics
  orderCount?: number;
  averageCheck?: number;
  customerCount?: number;
  returningCustomerCount?: number;

  // Sub-items
  items?: DailySaleProductItem[];
  expenses?: CashExpenseItem[];
  returns?: SaleReturnItem[];
  auditLogs?: DailySaleAuditLog[];

  // Shift Lock / State
  status?: 'OPEN' | 'CLOSED' | 'VERIFIED';
  isClosed?: boolean;
  closedAt?: string;
  closedBy?: string;

  note?: string;
  createdBy?: string;
  updatedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductBatch {
  id: string;
  batchNumber: string; // e.g. BATCH-20260908-001
  lotNumber?: string; // LOT / Partiya raqami
  productId: string;
  productName: string;
  barcode?: string;
  quantity: number;
  remainingQuantity: number;
  arrivalDate: string; // YYYY-MM-DD
  manufactureDate?: string; // Ishlab chiqarilgan sana YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  costPrice: number;
  salePrice?: number;
  branch: string;
  branch_id?: string;
  warehouse_id?: string;
  supplier?: string;
  supplierId?: string;
  purchaseId?: string;
  sourceType: 'barcode' | 'manual' | 'waybill_ocr' | 'transfer';
  receiptId?: string;
  invoiceNumber?: string; // Nakladnoy / Kirim hujjati raqami
  invoicePhotoUrl?: string;
  status?: 'ACTIVE' | 'EXPIRING' | 'EXPIRED' | 'SOLD_OUT' | 'DEPLETED' | 'RETURNED' | 'DAMAGED' | 'DISPOSED';
  notes?: string;
  createdBy?: string;
  createdAt: string;

  // Unit and package conversion architecture
  packageQuantity?: number;
  unitsPerPackage?: number;
  totalUnits?: number;
  unitType?: 'block' | 'box' | 'pack' | 'item' | 'piece' | string;
  baseUnit?: string;
  purchasePrice?: number;
  purchasePriceUnit?: 'package' | 'unit' | string;
  totalPurchaseAmount?: number;
  originalPrice?: number;
  discountPercent?: number;
  discountAmount?: number;
  discountFormula?: string;
}

export interface InventoryAuditItem {
  productId: string;
  productName: string;
  barcode?: string;
  categoryName?: string;
  unit: string;
  costPrice: number;
  salePrice: number;
  theoreticalQty: number; // Ombordagi nazariy qoldiq
  actualQty: number; // Haqiqiy sanalgan qoldiq
  discrepancyQty: number; // actual - theoretical (manfiy bo'lsa kamomad, musbat bo'lsa ortiqcha)
  discrepancyCost: number; // discrepancyQty * costPrice
  reason?: 'KAMOMAD' | 'SHIKASTLANGAN' | 'SROK_OTGAN' | 'NOTOGRI_HISOB' | 'BOSHQA';
  notes?: string;
  countedAt?: string;
}

export interface InventoryAuditSession {
  id: string;
  sessionNumber: string; // INV-20260909-01
  title: string;
  scope: 'ALL' | 'CATEGORY' | 'SUPPLIER' | 'CUSTOM';
  scopeFilter?: {
    categoryId?: string;
    categoryName?: string;
    supplierName?: string;
    productIds?: string[];
  };
  status: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  startedAt: string;
  completedAt?: string;
  conductedBy: string;
  theoreticalTotalQty: number;
  actualTotalQty: number;
  discrepancyTotalQty: number;
  shortageTotalCost: number; // Kamomad summasi (so'm)
  surplusTotalCost: number; // Ortiqcha summasi (so'm)
  notes?: string;
  branchId?: string;
  branchName?: string;
  items: InventoryAuditItem[];
}

export interface PrintJob {
  id: string;
  productId: string;
  productName: string;
  barcode: string;
  weightVolume?: string;
  price: number;
  customPrice?: number;
  copies: number;
  labelSize: '58x40' | '40x30' | '58mm_thermal' | '80mm_thermal';
  includeBarcode: boolean;
  includeQrCode: boolean;
  status: 'PENDING' | 'PRINTED' | 'SENT_TO_BRIDGE';
  createdAt: string;
}

export interface InboundReceiptItem {
  id?: string;
  productId?: string;
  variantId?: string;
  variantName?: string;
  productName: string;
  barcode?: string;
  sku?: string;
  quantity: number;
  unit?: string;
  costPrice: number;
  salePrice?: number;
  lineTotal?: number;
  expiryDate?: string;
  manufactureDate?: string;
  lotNumber?: string;
  batchNumber?: string;
  arrivalDate?: string;
  category?: string;
  brand?: string;
  weightVolume?: string;
  productImage?: string;
  packageImageUrl?: string;
  packageOcrStatus?: 'CONFIRMED' | 'SCANNED' | 'NOT_FOUND' | 'MANUAL' | 'NEEDS_REVIEW';
  discountAmount?: number;
  discount_amount?: number;
  discountPercent?: number;
  discount_percent?: number;
  originalPrice?: number;
  original_price?: number;
  discountFormula?: string;
  discount_formula?: string;
  candidates?: any[];
  minStock?: number;
  isNewProduct?: boolean;
  previousStock?: number;
  newStock?: number;
  isMatched?: boolean;
  status?: 'MATCHED' | 'NEEDS_REVIEW' | 'NEW';
  matchStatus?: 'automatic' | 'review' | 'manual';
  matchScore?: number; // 0 - 100
  matchPriority?: 1 | 2 | 3 | 4 | 5; // 1: Barcode, 2: SKU, 3: Exact name, 4: Normalized name, 5: Fuzzy match
  confidence?: number;
  notes?: string;

  // Package & unit conversion architecture
  packageQuantity?: number; // e.g. 10 blok
  unitsPerPackage?: number; // e.g. 12 dona
  totalUnits?: number; // e.g. 120 dona
  unitType?: 'block' | 'box' | 'pack' | 'item' | 'piece' | 'kg' | string;
  baseUnit?: string;
  priceAppliesTo?: 'package' | 'unit'; // Whether invoice price was entered per package or per single unit
  purchasePrice?: number; // Raw invoice price
  purchasePriceUnit?: 'package' | 'unit' | string;
  totalPurchaseAmount?: number; // Total amount in so'm

  // Kiloli / og'irlik mahsulotlari (SAHAR.UZ kg standard)
  boxWeightKg?: number; // e.g. 2.5 kg
  boxesCount?: number; // e.g. 2 karobka
  totalWeightKg?: number; // e.g. 5 kg (boxesCount * boxWeightKg)
  isWeightItem?: boolean;

  // Bonus tracking architecture (Bonus is quantity added to base product)
  isBonus?: boolean;
  paidQuantity?: number; // e.g. 10
  bonusQuantity?: number; // e.g. 2
  totalQuantity?: number; // e.g. 12
  bonusOriginalName?: string;
  bonusNormalizedName?: string;
  bonusMatchingConfidence?: number;
  requiresConfirmation?: boolean;
}

export type UniversalPaymentCategory =
  | 'TODAY_CASH'      // 💵 Naqd — BUGUNGI PUL (cash_impact = true)
  | 'OLD_CASH'        // 💵 Naqd — ESKI PUL (cash_impact = false)
  | 'CLICK'           // 💳 CLICK (cash_impact = false)
  | 'HUMO'            // 💳 HUMO (cash_impact = false)
  | 'UZCARD'          // 💳 UZCARD (cash_impact = false)
  | 'QR_TERMINAL'     // 📱 QR-kod terminal tushumlari / to'lovlari (cash_impact = false)
  | 'BANK_TRANSFER'   // 🏦 BANK HISOB RAQAMIDAN / PERECHISLENIYA (cash_impact = false)
  | 'CREDIT';         // 📒 QARZ

export type InboundPaymentStatus = 'PAID' | 'PARTIALLY_PAID' | 'CREDIT';

export interface BreadReceiptRecord {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  breadType: string; // e.g. "Oddiy Patir Non", "Bulka Non"
  supplier: string; // e.g. "Samarqand Non Markazi"
  supplierId?: string;
  quantity: number; // e.g. 100 dona
  unitCostPrice: number; // e.g. 4000
  totalAmount: number; // quantity * unitCostPrice
  paymentStatus: InboundPaymentStatus;
  paymentMethod: UniversalPaymentCategory;
  paidAmount: number;
  remainingDebt: number;
  cashImpact: boolean; // true ONLY if paymentMethod === 'TODAY_CASH'
  note?: string;
  createdBy: string;
  createdAt: string;
}

export interface InboundReceipt {
  id: string;
  receiptNumber: string; // e.g. REC-20260908-01
  type: 'barcode' | 'manual' | 'waybill_ocr';
  arrivalDate: string;
  branch: string;
  branch_id?: string;
  warehouse_id?: string;
  supplier?: string;
  supplierId?: string;
  supplierInn?: string;
  invoiceNumber?: string;
  totalItemsCount: number;
  totalCostAmount: number;
  totalAmount?: number;
  itemsCount?: number;
  totalWeightKg?: number; // Jami og'irlik (kg)
  items: InboundReceiptItem[];
  photoUrl?: string;
  status: 'CONFIRMED' | 'DRAFT' | 'REVERSED';
  paymentStatus?: InboundPaymentStatus;
  paidAmount?: number;
  remainingDebt?: number;
  paymentMethod?: UniversalPaymentCategory;
  paymentSource?: SupplierPaymentSource;
  dueDate?: string;
  detectedPaymentCode?: 'KAS' | 'KLIK' | 'PER' | 'UY' | 'QARZ' | null;
  rawPaymentNote?: string;
  paymentConfidence?: number;
  kasAmount?: number; // KAS - bugungi kassa naqd pul
  klikAmount?: number; // KLIK - click to'lovi
  perAmount?: number; // PER - perechisleniya bank o'tkazmasi
  uyAmount?: number; // UY - oldingi naqd pul qoldig'i
  qarzAmount?: number; // QARZ - yetkazib beruvchiga qarz
  splitPayments?: {
    amount: number;
    paymentMethod: AccountingPaymentMethod;
    sourceType: SupplierPaymentSource;
    note?: string;
    code?: 'KAS' | 'KLIK' | 'PER' | 'UY' | 'QARZ';
  }[];
  reversalReason?: string;
  reversedBy?: string;
  reversedAt?: string;
  updatedAt?: string;
  updatedBy?: string;
  editReason?: string;
  editHistory?: {
    editedAt: string;
    editedBy: string;
    reason: string;
    oldValues: any;
    newValues: any;
  }[];
  idempotencyKey?: string;
  notes?: string;
  createdBy?: string;
  createdAt: string;
}

export interface IntakeDraft {
  id: string;
  name: string;
  mode: 'ocr' | 'manual' | 'barcode' | 'ai';
  branch: string;
  warehouse: string;
  supplierId?: string;
  supplierName?: string;
  supplierInn?: string;
  invoiceNumber?: string;
  invoiceDate: string;
  notes?: string;
  items: InboundReceiptItem[];
  paymentMethod?: UniversalPaymentCategory | 'SPLIT';
  paidAmount?: number;
  splitPayments?: Array<{
    amount: number;
    paymentMethod: any;
    sourceType: any;
    note?: string;
    code?: 'KAS' | 'KLIK' | 'PER' | 'UY' | 'QARZ';
  }>;
  uploadedPages?: Array<{
    id: string;
    fileName: string;
    fileSizeKb: number;
    mimeType: string;
    dataUrl?: string;
  }>;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type BranchStockTransferStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'IN_TRANSIT'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'REJECTED'
  | 'CANCELLED';

export interface BranchStockTransferItem {
  product_id: string;
  product_name: string;
  barcode?: string;
  unit?: string;
  requested_qty: number;
  shipped_qty?: number;
  received_qty?: number;
  unit_cost?: number;
  note?: string;
}

export interface BranchStockTransfer {
  id: string;
  transferNumber: string; // e.g. TR-20260909-001
  from_branch_id: string;
  from_branch_name: string;
  from_warehouse_id: string;
  to_branch_id: string;
  to_branch_name: string;
  to_warehouse_id: string;
  status: BranchStockTransferStatus;
  items: BranchStockTransferItem[];
  reason?: string;
  notes?: string;
  created_by_id?: string;
  created_by_name?: string;
  submitted_at?: string;
  submitted_by?: string;
  dispatched_at?: string;
  dispatched_by?: string;
  received_at?: string;
  received_by?: string;
  rejected_at?: string;
  rejected_by?: string;
  rejection_reason?: string;
  cancelled_at?: string;
  cancelled_by?: string;
  cancellation_reason?: string;
  idempotency_key?: string;
  receive_idempotency_keys?: string[];
  updated_at?: string;
  // Compatibility single-item fields
  productId: string;
  productName: string;
  barcode?: string;
  fromBranch: string;
  toBranch: string;
  quantity: number;
  transferredBy: string;
  createdAt: string;
}

export interface ReorderRecommendationItem {
  productId: string;
  productName: string;
  barcode?: string;
  category?: string;
  currentStock: number;
  minStock: number;
  dailyAverageSales: number;
  weeklySales: number;
  monthlySales: number;
  daysUntilStockout: number;
  recommendedOrderQuantity: number;
  lastCostPrice: number;
  supplier?: string;
  status: 'CRITICAL' | 'WARNING' | 'HEALTHY';
}

export interface BarcodeGenerateResult {
  barcode: string;
  format: 'EAN-13' | 'CODE-128';
  valid: boolean;
}

export interface WaybillParsedItem {
  id: string;
  productName: string;
  barcode?: string;
  quantity: number;
  costPrice: number;
  salePrice?: number;
  expiryDate?: string;
  matchedProductId?: string;
  matchedProductName?: string;
  confidence?: number;
  isNew?: boolean;
}

export interface QuickAccessDashboardStats {
  targetDate?: string;
  business_date?: string;
  period?: string;
  totalRefundsAmount?: number;
  totalReturnedItemsCount?: number;
  todaySalesTotal: number;
  todayOrdersCount: number;
  todayCustomersCount: number;
  todayNewCustomersCount?: number;
  todaySoldItemsCount: number;
  todayItemsSoldCount?: number;
  averageCheck: number;
  onlineSalesTotal: number;
  inStoreSalesTotal: number;
  todayProfitAmount?: number | null;
  costPriceAvailable?: boolean;
  previousSalesTotal?: number;
  salesChangePercent?: number | null;
  previousOrdersCount?: number;
  ordersChangePercent?: number | null;
  previousCustomersCount?: number;
  customersChangePercent?: number | null;
  previousProfitAmount?: number | null;
  profitChangePercent?: number | null;
  previousSoldItemsCount?: number;
  soldItemsChangePercent?: number | null;
  previousAverageCheck?: number;
  averageCheckChangePercent?: number | null;
  orderStatusCounts?: {
    pending: number;
    accepted?: number;
    preparing: number;
    ready?: number;
    delivery: number;
    completed: number;
    cancelled: number;
  };
  branchSales?: Array<{
    id: string;
    name: string;
    address: string;
    totalSales: number;
    ordersCount: number;
    changePercent: number | null;
    status: 'active' | 'busy' | 'closed';
  }>;
  dailySalesPoints?: Array<{
    date: string;
    dayLabel: string;
    sales: number;
    orders: number;
    customers: number;
  }>;
  lowStockCount?: number;
  outOfStockCount?: number;
  expiringSoonCount?: number;
  newOrdersCount?: number;
  pendingOrdersCount?: number;
  actionRequiredOrdersCount?: number;
  acceptedOrdersCount?: number;
  preparingOrdersCount?: number;
  deliveringOrdersCount?: number;
  completedOrdersCount?: number;
  cancelledOrdersCount?: number;
  todayOrderStatusCounts?: {
    new: number;
    accepted: number;
    preparing: number;
    ready?: number;
    delivery: number;
    completed: number;
    cancelled: number;
  };
  totalProductsCount?: number;
  totalCustomersCount?: number;
  totalAdminsCount?: number;
  todayOnlineOrdersCount?: number;
  totalOrdersCount?: number;
  totalAlertsCount?: number;
  topSellingProducts: Array<{
    id: string;
    name: string;
    soldCount: number;
    revenue: number;
    productId?: string;
    productName?: string;
    quantity?: number;
  }>;
  leastSellingProducts: Array<{
    id: string;
    name: string;
    soldCount: number;
    stock: number;
    productId?: string;
    productName?: string;
    stockRemaining?: number;
  }>;
  alerts: {
    lowStockCount: number;
    lowStockItems: Array<{ id: string; name: string; stock: number; barcode?: string }>;
    expiringSoonCount: number;
    expiringItems: Array<{ id: string; name: string; expiryDate: string; daysLeft: number; batchNumber: string; remainingQuantity: number }>;
    expiredCount: number;
    pendingOrdersCount: number;
    newOrdersCount: number;
  };
}

// ==========================================
// 💰 SAHAR.UZ PROFESSIONAL ACCOUNTING MODELS
// ==========================================

export type AccountingAccountType =
  | 'CASH'
  | 'BANK'
  | 'CLICK'
  | 'TERMINAL'
  | 'OTHER_DIGITAL'
  | 'QR_ONLINE'
  | 'SUPPLIER_PAYABLES'
  | 'CUSTOMER_RECEIVABLES'
  | 'EXPENSES'
  | 'SALES'
  | 'PURCHASES'
  | 'INVENTORY';

export type SupplierPaymentSource =
  | 'TODAY_SALES'      // 🟢 Bugungi savdo
  | 'YESTERDAY_SALES'  // 🔵 Kechagi savdo
  | 'PAST_SALES'       // 🟡 Oldingi kunlar savdosi
  | 'OLD_DEBT'         // 🔴 Eski qarz / eski summa
  | 'OTHER'            // ⚪ Boshqa
  | 'TODAY_CASH'       // 💵 Naqd — BUGUNGI PUL (cash_impact = true)
  | 'OLD_CASH'         // 💵 Naqd — ESKI PUL (cash_impact = false)
  | 'PREVIOUS_CASH'
  | 'CLICK'            // 💳 CLICK (cash_impact = false)
  | 'HUMO'             // 💳 HUMO orqali firmaga to‘lov (cash_impact = false)
  | 'UZCARD'           // 💳 Uzcard orqali firmaga to‘lov (cash_impact = false)
  | 'QR_TERMINAL'      // 📱 QR-kod orqali firmaga to‘lov (cash_impact = false)
  | 'BANK_TRANSFER'    // 🏦 BANK HISOB RAQAMIDAN / PERECHISLENIYA (cash_impact = false)
  | 'TERMINAL';

export type AccountingPaymentMethod =
  | 'CASH'
  | 'CLICK'
  | 'HUMO'
  | 'UZCARD'
  | 'QR'
  | 'QR_TERMINAL'
  | 'TERMINAL'
  | 'BANK'
  | 'OTHER';

export type SupplierStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export interface SupplierAgent {
  id: string;
  supplier_id?: string;
  name: string;
  phone: string;
  role?: string;
  telegram?: string;
  territory?: string;
  visit_days: string[]; // e.g. ['Dushanba', 'Payshanba']
  visit_time?: string; // e.g. '10:00 - 12:00'
  assigned_branches?: string[];
  notes?: string;
  is_active: boolean;
  created_at?: string;
}

export interface SupplierSupervisor {
  id: string;
  supplier_id?: string;
  name: string;
  phone: string;
  email?: string;
  secondary_contact?: string;
  responsible_agents?: string[];
  notes?: string;
  created_at?: string;
}

export interface SupplierProduct {
  id: string;
  supplier_id: string;
  product_id: string;
  supplier_sku?: string;
  agreed_cost_price?: number;
  last_purchased_cost?: number;
  last_inbound_date?: string;
  packaging_type?: string;
  units_per_package?: number;
  is_active: boolean;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  name: string;
  brand_name?: string;
  logo_url?: string;
  legal_name?: string;
  inn?: string; // STIR
  phone?: string;
  secondary_phone?: string;
  address?: string;
  region?: string;
  contact_person?: string;
  category?: string;
  notes?: string;
  initial_debt: number; // Eski qarz
  current_debt: number; // Amaldagi jami qarz
  total_purchases: number; // Jami tovar kirimi summasi
  total_paid: number; // Jami to'langan summa
  balance?: number; // Eski mablag‘ qoldig‘i (firmaga oldindan berilgan va ishlatilmagan pul)
  status?: SupplierStatus;
  is_active: boolean;
  is_test?: boolean;
  email?: string;
  bank_name?: string;
  bank_account?: string;
  mfo?: string;
  advance_balance?: number;
  overdue_debt?: number;
  rating?: SupplierRating;
  documents?: SupplierDocument[];
  agents?: SupplierAgent[];
  supervisors?: SupplierSupervisor[];
  product_count?: number;
  created_at: string;
  updated_at: string;
}

export interface SupplierRating {
  delivery_speed: number; // 1-5
  quality: number; // 1-5
  pricing: number; // 1-5
  fulfillment: number; // 1-5
  compliance: number; // 1-5
  overall: number; // calculated average 1-5
  notes?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface SupplierDocument {
  id: string;
  supplier_id: string;
  title: string;
  type: 'INVOICE' | 'CONTRACT' | 'PAYMENT_RECEIPT' | 'RECONCILIATION_ACT' | 'WAYBILL' | 'OTHER';
  file_url: string;
  file_name: string;
  file_size?: number;
  file_format?: string;
  reference_id?: string; // e.g. receiptId, paymentId
  notes?: string;
  uploaded_by: string;
  uploaded_at: string;
}

export interface SupplierAdvance {
  id: string;
  supplier_id: string;
  supplier_name: string;
  amount: number;
  remaining_amount: number;
  payment_method: AccountingPaymentMethod;
  source_type: SupplierPaymentSource;
  date: string;
  notes?: string;
  status: 'ACTIVE' | 'FULLY_ALLOCATED' | 'REVERSED';
  allocations?: AdvanceAllocation[];
  created_by: string;
  created_at: string;
}

export interface AdvanceAllocation {
  id: string;
  advance_id: string;
  receipt_id: string;
  receipt_number?: string;
  amount: number;
  allocated_at: string;
  allocated_by: string;
  notes?: string;
}

export interface SupplierAdjustment {
  id: string;
  supplier_id: string;
  supplier_name: string;
  type: 'DEBIT_INCREASE' | 'CREDIT_DECREASE'; // DEBIT_INCREASE = qarzdorlikni oshirish, CREDIT_DECREASE = qarzdorlikni kamaytirish (chegirma, kompensatsiya)
  amount: number;
  date: string;
  reason: string;
  notes?: string;
  receipt_id?: string;
  created_by: string;
  created_at: string;
}

export interface SupplierAuditLogEntry {
  id: string;
  supplier_id: string;
  supplier_name: string;
  action: 'SUPPLIER_CREATED' | 'SUPPLIER_UPDATED' | 'SUPPLIER_ARCHIVED' | 'PURCHASE_CONFIRMED' | 'PURCHASE_CANCELLED' | 'PAYMENT_CREATED' | 'PAYMENT_REVERSED' | 'ADVANCE_CREATED' | 'ADVANCE_ALLOCATED' | 'ADJUSTMENT_CREATED' | 'DOCUMENT_UPLOADED';
  user_name: string;
  details: string;
  old_value?: string;
  new_value?: string;
  created_at: string;
}

export interface SupplierPriceHistoryItem {
  productId: string;
  productName: string;
  barcode?: string;
  unit?: string;
  supplierId: string;
  supplierName: string;
  receiptId: string;
  receiptNumber?: string;
  purchaseDate: string;
  costPrice: number;
  quantity: number;
  totalCost: number;
}

export interface SupplierPayment {
  id: string;
  supplier_id: string;
  supplier_name: string;
  amount: number;
  payment_method: AccountingPaymentMethod;
  source_type: SupplierPaymentSource;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  inbound_receipt_id?: string;
  cash_impact?: boolean;
  note?: string;
  created_by?: string;
  transaction_id?: string;
  created_at: string;
}

export type PurchaseOrderStatus = 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';

export interface PurchaseOrderItem {
  productId: string;
  productName: string;
  barcode?: string;
  expectedQuantity: number;
  receivedQuantity?: number;
  unitCostPrice: number;
  totalCost: number;
  unit?: string;
}

export interface PurchaseOrder {
  id: string;
  orderNumber: string;
  supplierId: string;
  supplierName: string;
  supplierPhone?: string;
  status: PurchaseOrderStatus;
  items: PurchaseOrderItem[];
  totalExpectedAmount: number;
  totalActualAmount?: number;
  expectedDeliveryDate?: string;
  receivedAt?: string;
  receiptId?: string;
  notes?: string;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerDebtHistoryItem {
  id: string;
  type: 'DEBT_INCREASE' | 'PAYMENT';
  amount: number;
  payment_method?: AccountingPaymentMethod;
  date: string;
  time?: string;
  note?: string;
  order_id?: string;
  created_by?: string;
}

export interface CustomerReceivable {
  id: string;
  customer_id: string;
  customer_name: string;
  phone?: string;
  total_debt: number;
  last_debt_date?: string;
  last_payment_date?: string;
  history: CustomerDebtHistoryItem[];
  created_at: string;
  updated_at: string;
}

export type ExpenseType = 'BUSINESS' | 'FAMILY' | 'PERSONAL' | 'OWNER_WITHDRAWAL' | 'OWNER_DEPOSIT';

export interface ExpenseCategory {
  id: string;
  name: string;
  type?: 'BUSINESS' | 'FAMILY' | 'PERSONAL' | 'OWNER';
  icon?: string;
  description?: string;
  active?: boolean;
  is_system?: boolean;
  sort_order?: number;
}

export interface Expense {
  id: string;
  category: string;
  category_id?: string;
  expense_type?: ExpenseType;
  amount: number;
  payment_method: AccountingPaymentMethod;
  account_type?: string;
  branch?: string;
  branch_id?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  note?: string;
  description?: string;
  reason?: string;
  created_by?: string;
  approved_by?: string;
  receipt_photo?: string;
  attachment?: string;
  is_bread?: boolean; // Non alohida ajratilgan
  transaction_id?: string;
  responsible_person?: string;
  cash_register?: string;
  approval_status?: 'APPROVED' | 'PENDING' | 'REJECTED' | 'CANCELLED' | 'DRAFT';
  supplier_id?: string;
  supplier_name?: string;
  status?: 'COMPLETED' | 'PENDING' | 'REVERSED';
  reversed_by?: string;
  reversal_reason?: string;
  reversal_date?: string;
  audit_trail?: Array<{
    action: string;
    timestamp: string;
    user: string;
    reason?: string;
    before?: any;
    after?: any;
  }>;
  created_at: string;
  updated_at?: string;
}

// ==========================================
// 📤 SAHAR.UZ TOVAR CHIQIMI (STOCK OUT)
// ==========================================
export type StockOutReason =
  | 'PERSONAL_CONSUMPTION' // 🏠 Shaxsiy iste’mol (Rahbar / xodim uyiga olib ketgan)
  | 'BUSINESS_USE'         // 🏪 Biznes ehtiyoji (Do‘kon, tozalik, choyxona)
  | 'GIFT_PROMO'           // 🎁 Sovg‘a / reklama / aksiya
  | 'SPOILED'              // ❌ Buzilgan mahsulot
  | 'EXPIRED'              // ⏰ Muddati o‘tgan
  | 'OPERATIONAL'          // 🔧 Ish jarayonida foydalanilgan
  | 'SAMPLE'               // 📦 Namuna
  | 'OTHER';               // 🔄 Boshqa

export interface StockOutRecord {
  id: string;
  branch: string;
  warehouse_id?: string;
  product_id: string;
  product_name: string;
  barcode?: string;
  quantity: number; // Decimal (masalan: 3 kg, 2.5 kg, 2 dona)
  unit: string;
  cost_price: number; // Tannarx
  total_cost: number; // quantity * cost_price
  sale_price?: number;
  reason: StockOutReason;
  reason_label: string;
  issued_to?: string; // Kim olib ketdi (masalan: Khumoyunbek)
  created_by: string; // Kim chiqardi
  approved_by?: string; // Kim tasdiqladi
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  notes?: string;
  attachment?: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED' | 'CANCELLED';
  created_at: string;
  updated_at?: string;
}

export type AccountingTransactionType =
  | 'SALE'
  | 'DAILY_SALE'
  | 'PURCHASE'
  | 'SUPPLIER_PAYMENT'
  | 'CUSTOMER_PAYMENT'
  | 'CUSTOMER_DEBT'
  | 'EXPENSE'
  | 'BUSINESS_EXPENSE'
  | 'PERSONAL_EXPENSE'
  | 'FAMILY_EXPENSE'
  | 'OWNER_WITHDRAWAL'
  | 'OWNER_DEPOSIT'
  | 'INCOME'
  | 'REFUND'
  | 'CASH_IN'
  | 'CASH_OUT'
  | 'TRANSFER'
  | 'ADJUSTMENT'
  | 'CASH_ADJUSTMENT'
  | 'CORRECTION'
  | 'REVERSAL';

export interface AccountingTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss
  type: AccountingTransactionType;
  transaction_type?: AccountingTransactionType;
  category_id?: string;
  category_name?: string;
  branch_id?: string;
  branch?: string;
  amount: number;
  source_account: AccountingAccountType;
  destination_account: AccountingAccountType;
  debit_account?: string;
  credit_account?: string;
  account_type?: string;
  details?: any;
  description: string;
  reference_id?: string;
  reference_type?: string;
  payment_method?: AccountingPaymentMethod;
  created_by: string;
  approved_by?: string;
  is_reversal?: boolean;
  reverses_transaction_id?: string;
  reversal_reason?: string;
  status?: 'COMPLETED' | 'PENDING' | 'REVERSED';
  notes?: string;
  attachment?: string;
  created_at: string;
  updated_at?: string;
}

export interface FinancialTransactionSummary {
  id: string;
  date: string;
  type: AccountingTransactionType;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  branch: string;
  createdBy: string;
  approvedBy?: string;
  referenceId?: string;
  referenceType?: string;
  status: 'COMPLETED' | 'PENDING' | 'REVERSED';
  notes?: string;
  attachment?: string;
  isReversal?: boolean;
  reversesTransactionId?: string;
  createdAt: string;
}

export interface PurchaseItem {
  product_id?: string;
  product_name: string;
  barcode?: string;
  quantity: number;
  unit?: string;
  cost_price: number;
  sale_price?: number;
  selling_price?: number;
  total?: number;
  expiry_date?: string;
}

export interface Purchase {
  id: string;
  invoice_number?: string;
  supplier_id?: string;
  supplier_name: string;
  date: string; // YYYY-MM-DD
  total_amount: number;
  paid_amount: number;
  payment_method?: AccountingPaymentMethod | 'DEBT' | 'PARTIAL';
  payment_status?: string;
  is_paid: boolean;
  items: PurchaseItem[];
  receipt_photo?: string;
  note?: string;
  created_by?: string;
  created_at: string;
}

export type StockMovementType =
  | 'PURCHASE_IN'
  | 'SALE_OUT'
  | 'RETURN_IN'
  | 'ADJUSTMENT'
  | 'DAMAGE_LOSS'
  | 'TRANSFER'
  | 'LOSS';

export interface StockMovement {
  id: string;
  product_id: string;
  product_name: string;
  branch_id?: string;
  warehouse_id?: string;
  type: StockMovementType;
  quantity: number; // Musbat yoki manfiy
  cost_price: number;
  balance_after: number;
  reference_id?: string;
  date: string;
  created_by?: string;
  created_at: string;
}

export interface CashAccountRecord {
  id: string;
  name: string;
  type: AccountingAccountType;
  balance: number;
  updated_at: string;
}

export interface DailyClosing {
  id: string;
  date: string; // YYYY-MM-DD
  status: 'OPEN' | 'CLOSED';
  total_sales: number;
  cash_sales: number;
  click_sales: number;
  humo_sales?: number;
  uzcard_sales?: number;
  qr_sales?: number;
  terminal_sales: number;
  debt_sales: number;
  total_purchases: number;
  supplier_payments_today_sales: number;
  supplier_payments_past_sales: number;
  supplier_payments_old_debt: number;
  supplier_payments_click: number;
  supplier_payments_humo?: number;
  supplier_payments_uzcard?: number;
  supplier_payments_bank?: number;
  supplier_payments_cash: number;
  supplier_payments_total: number;
  expenses_bread: number;
  expenses_bread_cash?: number;
  expenses_bread_old_cash?: number;
  expenses_other: number;
  expenses_cash?: number;
  expenses_click?: number;
  expenses_humo?: number;
  expenses_uzcard?: number;
  expenses_bank?: number;
  expenses_family_total?: number;
  expenses_total: number;
  starting_cash: number;
  expected_cash: number;
  actual_cash: number;
  cash_difference: number;
  cash_drawer?: {
    opening?: number;
    startingCash?: number;
    expected?: number;
    expectedCash?: number;
    actual?: number;
    actual_cash?: number;
    difference?: number;
    theoretical_cash?: number;
    [key: string]: any;
  };
  cash_diff_reason?: 'ERROR' | 'DEFICIT' | 'EXTRA_EXPENSE' | 'OTHER';
  cash_diff_note?: string;
  click_balance: number;
  terminal_balance: number;
  customer_receivables_total: number;
  supplier_payables_total: number;
  cost_of_goods_sold: number;
  gross_profit: number;
  net_profit: number;
  closed_at?: string;
  closed_by?: string;
  reopened_at?: string;
  reopened_by?: string;
  created_at: string;
  updated_at: string;

  // Compatibility aliases
  startingCash?: number;
  cashSales?: number;
  cardSales?: number;
  totalExpenses?: number;
  cashInflow?: number;
  expectedCash?: number;
  actualCash?: number;
  discrepancy?: number;
  cashier?: string;
  branch?: string;
  closedAt?: string;
  notes?: string;
}

export interface CashRegisterItem {
  productId: string;
  productName: string;
  barcode?: string;
  quantity: number;
  salePrice?: number;
  unitPrice?: number;
  totalPrice?: number;
  totalAmount?: number;
}

export interface CashRegisterExpenseItem {
  id: string;
  category: string;
  amount: number;
  recipient?: string;
  note?: string;
  notes?: string;
  paymentMethod?: string;
}

export interface CashRegisterSupplierPaymentItem {
  id: string;
  supplierId: string;
  supplierName: string;
  amount: number;
  sourceType?: string;
  paymentMethod?: string;
  note?: string;
}

export interface CashRegisterAuditEntry {
  action: string;
  user: string;
  timestamp: string;
  details?: string;
}

export interface CashRegisterReport {
  id: string;
  business_date: string; // YYYY-MM-DD
  branch: string;
  branch_id?: string;
  warehouse_id?: string;
  shift?: string;
  opening_balance: number;
  cash_sales: number;
  card_sales: number;
  uzcard_sales?: number;
  humo_sales?: number;
  online_sales?: number;
  click_sales?: number;
  payme_sales?: number;
  qr_sales?: number;
  other_sales: number;
  total_sales: number;
  cash_income: number;
  cash_expenses: number;
  supplier_payments: number;
  bread_payments?: number;
  expected_cash_balance: number;
  actual_cash_balance: number;
  cash_difference: number;
  discrepancy_reason?: string;
  status: 'OPEN' | 'CLOSED' | 'RECONCILED' | 'CANCELLED';
  notes?: string;
  items?: CashRegisterItem[];
  expenses?: CashRegisterExpenseItem[];
  supplier_payment_details?: CashRegisterSupplierPaymentItem[];
  created_by: string;
  created_at: string;
  updated_at: string;
  closed_at?: string;
  closed_by?: string;
  reopened_at?: string;
  reopened_by?: string;
  audit_trail?: CashRegisterAuditEntry[];
  idempotency_key?: string;
}

export type PosShiftStatus = 'OPEN' | 'CLOSED' | 'RECONCILED';

export interface PosCashMovement {
  id: string;
  shift_id: string;
  type: 'CASH_IN' | 'CASH_OUT' | 'EXPENSE' | 'COLLECTION';
  amount: number;
  reason: string;
  performed_by: string;
  created_at: string;
}

export interface PosShift {
  id: string;
  shift_number: number;
  business_date: string; // YYYY-MM-DD
  branch: string;
  branch_id?: string;
  warehouse_id?: string;
  register_id: string; // e.g. "KASSA-01"
  cashier_id: string;
  cashier_name: string;
  opened_at: string;
  closed_at?: string;
  status: PosShiftStatus;
  opening_cash: number;
  // Live calculated sums
  cash_sales: number;
  card_sales: number;
  click_sales: number;
  payme_sales: number;
  total_sales: number;
  total_transactions: number;
  total_refunds: number;
  refunds_amount: number;
  cash_in: number;
  cash_out: number;
  // Reconciliation at closing
  expected_cash: number;
  actual_cash?: number;
  discrepancy?: number; // actual_cash - expected_cash (positive: ortiqcha, negative: kamomad)
  discrepancy_reason?: string;
  z_report_number?: string;
  movements?: PosCashMovement[];
  notes?: string;
  // Channel-separated live tallies (prepaid Click/Payme NEVER enter physical cash drawer)
  offline_sales_total?: number;
  online_sales_total?: number;
  online_transactions?: number;
  online_cash_sales?: number;
  online_card_sales?: number;
  online_click_sales?: number;
  online_payme_sales?: number;
}

export interface CashTransactionRecord {
  id: string;
  report_id?: string;
  business_date: string;
  time?: string;
  type: 'INCOME' | 'EXPENSE' | 'CASH_INCOME' | 'CASH_EXPENSE' | 'SUPPLIER_PAYMENT';
  category: string;
  amount: number;
  payment_method: string;
  money_source?: string;
  source?: string;
  recipient_or_source?: string;
  recipient_or_payer?: string;
  notes?: string;
  branch?: string;
  created_by: string;
  created_at: string;
}

export interface DailyReportSummary {
  date: string;
  sales: {
    total: number;
    cash: number;
    click: number;
    humo?: number;
    uzcard?: number;
    qr?: number;
    terminal: number;
    debt: number;
  };
  purchases: {
    total: number;
    count: number;
  };
  supplier_payments: {
    total: number;
    today_sales: number;
    past_sales: number;
    old_debt: number;
    click: number;
    humo?: number;
    uzcard?: number;
    bank?: number;
    cash: number;
  };
  expenses: {
    total: number;
    bread: number;
    electricity: number;
    transport: number;
    family?: number;
    other: number;
    by_payment_method?: {
      cash: number;
      click: number;
      humo: number;
      uzcard: number;
      bank: number;
      other: number;
    };
    breakdown: Array<{ category: string; amount: number }>;
  };
  cash: {
    starting: number;
    expected: number;
    actual: number;
    difference: number;
    reason?: string;
    note?: string;
  };
  accounts: {
    click_balance: number;
    terminal_balance: number;
    customer_debt_total: number;
    supplier_debt_total: number;
  };
  profit: {
    sales: number;
    cost_of_goods: number;
    gross_profit: number;
    expenses: number;
    net_profit: number;
  };
  is_closed: boolean;
  closed_at?: string;
  closed_by?: string;
}

export interface AccountingTestResult {
  id: string;
  name: string;
  testName?: string;
  passed: boolean;
  expected: string;
  actual: string;
  details: string;
}

// ==========================================
// UNIFIED ONLINE + OFFLINE CASHBACK ARCHITECTURE
// ==========================================

export type CashbackTransactionType =
  | 'EARN'
  | 'SPEND'
  | 'REFUND'
  | 'EXPIRE'
  | 'ADJUSTMENT'
  | 'BONUS';

export type CashbackSourceType =
  | 'ONLINE_ORDER'
  | 'OFFLINE_POS'
  | 'REFERRAL'
  | 'ADMIN_ADJUSTMENT'
  | 'BIRTHDAY'
  | 'PROMO';

export interface CashbackLedgerEntry {
  id: string;
  customerId: string;
  type: CashbackTransactionType;
  source: CashbackSourceType;
  amount: number; // positive number in UZS (1 point = 1 UZS)
  balanceBefore: number;
  balanceAfter: number;
  orderId?: string; // Online order id or offline sale id
  receiptNumber?: string; // e.g. SHR-REC-10045
  branch?: string; // e.g. "Bosh do‘kon"
  branch_id?: string;
  cashierId?: string;
  cashierName?: string;
  descriptionUz: string;
  descriptionRu: string;
  createdAt: string;
  business_date?: string; // Business date in Asia/Tashkent (YYYY-MM-DD)
  metadata?: Record<string, any>;
}

export interface OfflineSaleItem {
  productId: string;
  productName: string;
  sku?: string;
  barcode?: string;
  quantity: number;
  refundedQuantity?: number;
  price: number;
  total: number;
  costPrice?: number;
  cost_price_snapshot?: number;
  unit?: string;
  measurement_unit?: string;
  originalUnitPrice?: number;
  customUnitPrice?: number;
  calculatedTotal?: number;
  manualFinalTotal?: number;
  finalApprovedTotal?: number;
  isManualTotal?: boolean;
  isPriceModified?: boolean;
  priceModifiedBy?: string;
  priceModifiedByName?: string;
  priceModifiedAt?: string;
  priceChangeReason?: string;
  cashbackPercent?: number;
  earnedCashback?: number;
}

export interface OfflineSaleRefundItem {
  productId: string;
  productName?: string;
  quantity: number;
  unitPrice?: number;
  condition: 'SELLABLE' | 'DAMAGED' | 'EXPIRED';
  reason?: string;
}

export interface OfflineSaleRefundHistoryEntry {
  id: string;
  refundedAt: string;
  refundedBy: string;
  reason: string;
  refundAmount: number;
  items: OfflineSaleRefundItem[];
}

export interface InventoryWriteOffRecord {
  id: string;
  productId: string;
  productName: string;
  barcode?: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalCost: number;
  reason: 'EXPIRED' | 'DAMAGED' | 'PACKAGE_DEFECT' | 'QUALITY_ISSUE' | 'OTHER' | string;
  notes?: string;
  writtenOffBy: string;
  branch: string;
  branch_id?: string;
  warehouse_id?: string;
  createdAt: string;
}

export interface OfflineSaleRecord {
  id: string;
  receiptNumber: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  cashierId: string;
  cashierName: string;
  employee_id?: string;
  session_id?: string;
  employee_name_snapshot?: string;
  branch: string;
  branch_id?: string;
  warehouse_id?: string;
  branch_name_snapshot?: string;
  branch_address_snapshot?: string;
  register_id?: string;
  shift?: string;
  items: OfflineSaleItem[];
  totalAmount: number;
  discountAmount: number;
  cashbackRedeemed: number;
  netPaidAmount?: number;
  paidAmount?: number;
  cashbackEarned: number;
  paymentMethod: 'CASH' | 'CARD' | 'CLICK' | 'PAYME' | 'SPLIT' | 'QR' | 'QR_TERMINAL' | 'TERMINAL';
  splitDetails?: {
    cashAmount?: number;
    cardAmount?: number;
    electronicAmount?: number;
    qrAmount?: number;
  };
  status: 'COMPLETED' | 'REFUNDED' | 'PARTIALLY_REFUNDED' | 'CANCELLED';
  refundedAmount?: number;
  refundReason?: string;
  refundedAt?: string;
  refundedBy?: string;
  refundHistory?: OfflineSaleRefundHistoryEntry[];
  createdAt?: string;
  created_at?: string;
  device_created_at?: string; // Client device timestamp when transaction completed
  synced_at?: string; // Server sync timestamp
  server_created_at?: string;
  business_date?: string; // Business date in Asia/Tashkent (YYYY-MM-DD)
  note?: string;
  idempotencyKey?: string;
  channel?: 'OFFLINE' | 'ONLINE';
  orderId?: string;
}

export interface CashbackSettings {
  isEnabled: boolean;
  defaultEarnPercent: number; // 2%
  goldEarnPercent: number; // 3%
  silverEarnPercent: number; // 2%
  bronzeEarnPercent: number; // 1%
  maxRedeemPercentPerOrder: number; // e.g. 100%
  minRedeemPoints: number; // e.g. 1000
  minPurchaseAmountForEarn: number; // e.g. 0
  pointsPerUzs: number; // 1
  expirationDays: number; // 0 = never
  updatedAt: string;
  updatedBy: string;
}

export interface CustomerLookupResult {
  found: boolean;
  customer?: Customer;
  cashbackBalance: number;
  tier: 'BRONZE' | 'SILVER' | 'GOLD';
  tierMultiplier: number;
  recentLedger: CashbackLedgerEntry[];
  totalOrdersCount: number;
  totalSpent: number;
  suggestedMaxRedeem: number;
  registrationStatus?: 'BASIC_REGISTERED' | 'FULLY_REGISTERED';
}

export type PosPrinterConnectionType = 'lan' | 'bridge' | 'usb' | 'bluetooth' | 'native_bridge';
export type PosPrinterType = 'receipt' | 'label' | 'both' | 'kitchen';
export type PosPaperWidth = '58mm' | '80mm';
export type PosPaperType = 'continuous' | 'label';

export type PrinterErrorCode =
  | 'BLUETOOTH_UNAVAILABLE'
  | 'PRINTER_NOT_CONNECTED'
  | 'PRINTER_BRIDGE_UNAVAILABLE'
  | 'PRINTER_BUSY'
  | 'UNSUPPORTED_TRANSPORT'
  | 'NO_DATA_SENT'
  | 'SERVICE_UNAVAILABLE'
  | 'UNKNOWN_ERROR';

export interface ReceiptShareTokenData {
  receiptId: string;
  receiptNumber: string;
  date: string;
  time: string;
  storeName: string;
  branch: string;
  cashierName: string;
  customer: {
    name: string;
    phone?: string;
  };
  items: Array<{
    productName: string;
    quantity: number;
    price: number;
    discount?: number;
    cashback?: number;
    total: number;
  }>;
  totalAmount: number;
  discountTotal?: number;
  cashbackRedeemed?: number;
  cashbackEarned?: number;
  netPaidAmount: number;
  paymentMethod: string;
  barcode: string;
  shareUrl?: string;
  status: string;
}

export interface ReceiptShareTokenRecord {
  token: string;
  receiptId: string;
  receiptNumber: string;
  sourceType: 'pos_sale' | 'online_order' | 'custom_receipt';
  receiptData: ReceiptShareTokenData;
  createdAt: string;
  expiresAt: string;
}

export interface PosPrinter {
  id: string;
  name: string;
  model: string;
  type: PosPrinterType;
  connectionType: PosPrinterConnectionType;
  ip?: string;
  port?: number;
  bridgeUrl?: string;
  paperWidth: PosPaperWidth;
  paperType?: PosPaperType;
  isDefault: boolean;
  status: 'online' | 'offline' | 'checking';
  lastPingAt?: string;
  lastPingLatencyMs?: number;
  lastChecked?: string;
  lastError?: string;
  lastErrorCode?: PrinterErrorCode;
  createdAt: string;
  updatedAt: string;
}

export type PosPrintJobStatus = 'PENDING' | 'PRINTING' | 'PRINTED' | 'FAILED';

export interface PosPrintJob {
  id: string;
  receiptId?: string;
  entityType: 'receipt' | 'price_label' | 'test' | 'custom';
  entityId?: string;
  printerId: string;
  printerName: string;
  paperWidth: PosPaperWidth;
  copies: number;
  status: PosPrintJobStatus;
  requestedBy: string;
  requestedByRole?: string;
  idempotencyKey?: string;
  errorMessage?: string;
  retryCount: number;
  payloadSummary?: string;
  rawPayloadBase64?: string;
  createdAt: string;
  printedAt?: string;
}

export type PriceLabelFormat = 'standard' | 'compact' | 'detailed' | 'small' | 'large';
export type PriceLabelSize = '58mm' | '80mm' | '70x40mm' | '58x40mm';

export interface PriceLabelPrintOptions {
  productIds: string[];
  copies: number;
  labelFormat: PriceLabelFormat;
  printerId?: string;
  paperWidth?: PosPaperWidth | PriceLabelSize | string;
  productCopies?: Record<string, number>;
  selectedLanguage?: 'uz' | 'ru';
}

export interface PrintPriceLabelsResponse {
  success: boolean;
  totalLabels?: number;
  labelsPrinted?: number;
  printerName?: string;
  error?: string;
  jobId?: string;
}

export interface PrintSettings {
  autoPrintOnCheckout: boolean;
  autoPrintOnlineOrders?: boolean;
  autoPrintPosSales?: boolean;
  defaultReceiptPrinterId?: string;
  defaultLabelPrinterId?: string;
  defaultPaperWidth: PosPaperWidth;
  printCopies: number;
  localBridgePort: number;
  localBridgeEnabled: boolean;
  printerModel?: string;
  printAgentAuthToken?: string;
  macPrinterName?: string;
}

export type AutoPrintJobStatus =
  | 'pending'
  | 'processing'
  | 'submitted'
  | 'completed'
  | 'retry_wait'
  | 'failed';

export type AutoPrintDocumentType = 'online_order' | 'pos_receipt' | 'price_label' | 'test';

export interface AutoPrintJob {
  job_id: string;
  order_id?: string;
  sale_id?: string;
  branch_id: string;
  document_type: AutoPrintDocumentType;
  printer_id: string;
  printer_name?: string;
  status: AutoPrintJobStatus;
  attempts: number;
  max_attempts: number;
  created_at: string;
  started_at?: string;
  completed_at?: string;
  last_error?: string;
  idempotency_key: string;
  paper_width: PosPaperWidth;
  receipt_data: any;
  receipt_text?: string;
  raw_escpos_base64?: string;
  physical_verified?: boolean;
}

export interface PrintAgentStatus {
  agent_id: string;
  name: string;
  branch_id: string;
  status: 'online' | 'offline' | 'sleeping';
  platform: 'darwin' | 'win32' | 'linux';
  hostname: string;
  last_ping_at: string;
  last_job_id?: string;
  last_error?: string;
  paired_printer?: string;
  cups_printer_name?: string;
  connected_via?: 'bluetooth_cups' | 'serial' | 'bridge' | 'lan';
  version: string;
  queue_length?: number;
}

// ==========================================
// --- Production Payment Gateway Models ---
// ==========================================

export type PaymentProviderType = 'CLICK' | 'PAYME' | 'XAZNA' | 'PAYNET' | 'MANUAL';

export type PaymentStatus = 
  | 'PENDING' 
  | 'PROCESSING' 
  | 'PAID' 
  | 'FAILED' 
  | 'CANCELLED' 
  | 'REFUNDED' 
  | 'EXPIRED';

export interface PaymentRecord {
  id: string; // pay-xxx
  order_id: string;
  customer_id?: string;
  provider: PaymentProviderType;
  amount: number; // in UZS
  currency: 'UZS';
  status: PaymentStatus;
  provider_transaction_id?: string;
  provider_payment_id?: string;
  external_reference?: string;
  idempotency_key: string;
  redirect_url?: string;
  created_at: string;
  updated_at: string;
  paid_at?: string;
  failed_at?: string;
  cancelled_at?: string;
  metadata?: Record<string, any>;
  failure_reason?: string;
  cashback_credited?: boolean;
}

export interface PaymentSettings {
  env: 'test' | 'production';
  payment_enabled?: boolean;
  click_enabled: boolean;
  click_merchant_id?: string;
  click_service_id?: string;
  click_secret_key?: string;
  payme_enabled: boolean;
  payme_merchant_id?: string;
  payme_key?: string;
  xazna_enabled: boolean;
  xazna_merchant_id?: string;
  xazna_username?: string;
  xazna_password?: string;
  paynet_enabled: boolean;
  paynet_merchant_id?: string;
  paynet_secret?: string;
  payment_timeout_minutes: number;
}

// ============================================================================
// 41. BUSINESS GROWTH INTELLIGENCE & DAILY PERFORMANCE COACH (O‘SISH MARKAZI)
// ============================================================================

export type GrowthRecommendationPriority = 'HIGH' | 'MEDIUM' | 'LOW';
export type GrowthRecommendationStatus =
  | 'NEW'
  | 'VIEWED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'DISMISSED'
  | 'EXPIRED';

export type GrowthPaceStatus =
  | 'AHEAD' // 🟢 Rejadan oldinda
  | 'SLIGHTLY_BEHIND' // 🟠 Rejadan biroz ortda
  | 'NEEDS_ACCELERATION'; // 🔴 Maqsadga yetish uchun tezlikni oshirish kerak

export type GrowthAreaType =
  | 'REVENUE' // Savdoni oshirish
  | 'AVERAGE_CHECK' // O‘rtacha chekni oshirish
  | 'CUSTOMERS' // Xaridor sonini oshirish
  | 'PRODUCT_PLACEMENT' // Mahsulot joylashuvi
  | 'BESTSELLERS' // Bestseller mahsulotlar
  | 'HIGH_MARGIN' // Yuqori marjali mahsulotlar
  | 'SLOW_MOVING' // Sekin sotilayotgan mahsulotlar
  | 'INVENTORY' // Ombor & kam qoldiq
  | 'EXPENSES' // Xarajatlarni kamaytirish
  | 'CASHBACK' // Cashback & sodiqlik
  | 'PROMOTIONS' // Aksiyalar & chegirmalar
  | 'RETENTION' // Qayta xarid
  | 'HOURLY_PACE'; // Soatlik tezlik

export interface GrowthActionLink {
  label: string;
  module: string; // e.g. 'inventory', 'pos', 'products', 'daily_expenses', 'daily_cash'
  tab?: string;
  filter?: string;
}

export interface GrowthRecommendationEvidence {
  metric: string;
  yesterdayValue?: string | number;
  todayValue?: string | number;
  baselineValue?: string | number;
  difference?: string | number;
  differencePercent?: number;
  unit?: string;
}

export interface GrowthRecommendation {
  id: string;
  date: string; // YYYY-MM-DD (Asia/Tashkent)
  title: string;
  problem: string;
  reason: string;
  action: string;
  expectedImpactMin: number; // in UZS
  expectedImpactMax: number; // in UZS
  confidencePercent: number; // 0 - 100
  confidenceLevel: 'High' | 'Medium' | 'Low';
  priority: GrowthRecommendationPriority;
  area: GrowthAreaType;
  status: GrowthRecommendationStatus;
  evidence: GrowthRecommendationEvidence[];
  actionLink?: GrowthActionLink;
  fingerprint?: string;
  impactDescription?: string;
  relatedProducts?: Array<{
    id: string;
    name: string;
    price: number;
    stock: number;
    unitsSold?: number;
    marginPercent?: number;
  }>;
  createdAt: string;
  completedAt?: string;
  dismissedAt?: string;
  dismissReason?: string;
  beforeMetricValue?: number;
  afterMetricValue?: number;
  actualImpactObserved?: number;
}

export interface HourlyTargetBreakdown {
  rangeLabel: string; // e.g. '09:00 - 12:00'
  startHour: number;
  endHour: number;
  expectedSharePercent: number;
  expectedCumulativeRevenue: number;
  expectedPeriodRevenue: number;
  actualPeriodRevenue: number;
  actualCumulativeRevenue: number;
  paceStatus: GrowthPaceStatus;
}

export interface DailyGrowthTargetRecord {
  date: string; // YYYY-MM-DD (Asia/Tashkent)
  recommendedTarget: number; // AI / Algorithm recommended in UZS
  targetRevenue: number; // Effective target (Admin manual if set, else recommended)
  isManualOverride: boolean;
  manualTargetSetBy?: string;
  manualTargetSetAt?: string;
  targetCustomerCount: number;
  targetAverageCheck: number;
  focusProductNames: string[];
  mainActionTheme: string;
  estimatedRiskNote: string;
  updatedAt: string;
}

export interface GrowthHealthScoreBreakdown {
  overallScore: number; // 0 - 100
  salesGrowthScore: number; // weight 25%
  customerGrowthScore: number; // weight 20%
  averageCheckScore: number; // weight 20%
  profitMarginScore: number; // weight 20%
  inventoryHealthScore: number; // weight 15%
  grade: 'EXCELLENT' | 'GOOD' | 'NEEDS_ATTENTION' | 'CRITICAL';
  summary: string;
}

export interface AnomalyDetectionAlert {
  id: string;
  type: 'WARNING' | 'CRITICAL' | 'OPPORTUNITY';
  title: string;
  description: string;
  metric: string;
  deviationPercent: number;
  detectedAt: string;
}

export interface DailyPerformanceSummary {
  date: string;
  yesterdayRevenue: number;
  yesterdayCustomerCount: number;
  yesterdayAverageCheck: number;
  todayTarget: number;
  recommendedTarget: number;
  isManualOverride: boolean;
  targetSourceDescription?: string;
  currentRevenue: number;
  progressPercent: number;
  remainingAmount: number;
  paceStatus: GrowthPaceStatus;
  paceMessage: string;
  currentCustomerCount: number;
  currentAverageCheck: number;
  currentTransactions: number;
  currentProfit: number;
  currentExpenses: number;
  hourlyTargets: HourlyTargetBreakdown[];
  remainingHours: number;
  requiredHourlyRate: number;
  isDayClosed: boolean;
  dayClosedResult?: {
    actualRevenue: number;
    difference: number;
    achievementPercent: number;
    success: boolean;
    threeWins: string[];
    threeTomorrowTips: string[];
    tomorrowRecommendedTarget: number;
  };
}

export interface GrowthHistoryPoint {
  date: string;
  targetRevenue: number;
  actualRevenue: number;
  achievementPercent: number;
  customerCount: number;
  averageCheck: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
}

// ============================================================================
// 42. JARVIS PERSONAL AI ASSISTANT TYPES (FULL BUSINESS CONTROL & VOICE)
// ============================================================================

export type JarvisChannel = 'web_jarvis' | 'telegram' | 'iphone_siri' | 'action_button';

export interface JarvisActionExecution {
  tool: string;
  success: boolean;
  summary: string;
  data?: any;
  requiresConfirmation?: boolean;
  confirmationToken?: string;
  auditLogId?: string;
}

export interface JarvisChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  channel?: JarvisChannel;
  audioUrl?: string;
  audioDurationMs?: number;
  transcriptionConfidence?: number;
  actionsExecuted?: JarvisActionExecution[];
  isPendingConfirmation?: boolean;
}

export interface JarvisCommandResult {
  success: boolean;
  reply: string;
  spokenReply?: string;
  actions: JarvisActionExecution[];
  intent: string;
  channel: JarvisChannel;
  model: string;
  executionTimeMs: number;
  requiresConfirmation?: boolean;
  confirmationDetails?: {
    token: string;
    action: string;
    description: string;
    dangerous: boolean;
  };
}

// ==========================================
// --- RETURNS MANAGEMENT SYSTEM (RMS) ---
// ==========================================

export type ProductReturnCondition =
  | 'SELLABLE'
  | 'DAMAGED'
  | 'EXPIRED'
  | 'QUARANTINE'
  | 'DISPOSAL';

export type CustomerReturnWorkflowStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'REFUND_PENDING'
  | 'REFUND_PROCESSING'
  | 'PARTIALLY_COMPLETED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED_RECONCILIATION';

export type SupplierReturnWorkflowStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'PREPARING'
  | 'SHIPPED'
  | 'RECEIVED_BY_SUPPLIER'
  | 'SETTLEMENT_PENDING'
  | 'PARTIALLY_SETTLED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type ReturnInventoryStatus = 'PENDING' | 'PROCESSED' | 'FAILED';

export type CustomerRefundStatus = 'PENDING' | 'PROCESSING' | 'REFUNDED' | 'FAILED' | 'RECONCILED';

export type SupplierSettlementStatus = 'PENDING' | 'PARTIALLY_SETTLED' | 'SETTLED' | 'FAILED';

export type SupplierSettlementMethod =
  | 'DEBT_ADJUSTMENT'
  | 'CASH_REFUND'
  | 'ACCOUNT_CREDIT'
  | 'FUTURE_INVOICE_OFFSET'
  | 'EXCHANGE';

export interface CustomerReturnItem {
  id: string;
  productId: string;
  productName: string;
  barcode?: string;
  unit: string;
  originalQuantity: number;
  previouslyReturnedQuantity: number;
  availableReturnQuantity: number;
  returnQuantity: number;
  originalUnitPrice: number;
  allocatedDiscount: number;
  refundableAmount: number;
  condition: ProductReturnCondition;
  reason: string;
  reasonCode?: string;
  notes?: string;
}

export interface CustomerReturnRecord {
  id: string;
  returnNumber: string; // e.g. RET-CUST-202611-0001
  type: 'CUSTOMER';
  sourceType: 'OFFLINE_SALE' | 'ONLINE_ORDER';
  sourceId: string;
  sourceNumber: string; // receipt number or order number
  customerId: string;
  customerName: string;
  customerPhone?: string;
  branch: string;
  warehouse?: string;
  cashierId?: string;
  cashierName?: string;
  items: CustomerReturnItem[];
  totalRefundAmount: number;
  originalTotalAmount: number;
  originalPaymentMethod?: string;
  refundMethod: 'CASH' | 'CARD' | 'CLICK' | 'PAYME' | 'CASHBACK' | 'SPLIT' | 'ORIGINAL';
  splitRefundDetails?: {
    cashAmount?: number;
    cardAmount?: number;
    electronicAmount?: number;
    cashbackAmount?: number;
  };
  workflowStatus: CustomerReturnWorkflowStatus;
  inventoryStatus: ReturnInventoryStatus;
  financialStatus: CustomerRefundStatus;
  cashbackEarnedToReverse: number;
  cashbackRedeemedToRestore: number;
  approval?: {
    required: boolean;
    approvedBy?: string;
    approvedAt?: string;
    rejectedBy?: string;
    rejectedAt?: string;
    rejectionReason?: string;
  };
  notes?: string;
  attachments?: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierReturnItem {
  id: string;
  inboundItemId?: string;
  productId: string;
  productName: string;
  barcode?: string;
  unit: string;
  batchId?: string;
  originalQuantity: number;
  previouslyReturnedQuantity: number;
  availableReturnQuantity: number;
  returnQuantity: number;
  unitPurchasePrice: number;
  totalReturnValue: number;
  condition: 'DAMAGED' | 'EXPIRED' | 'DEFECTIVE' | 'EXCESS' | 'QUALITY_ISSUE' | 'OTHER';
  reason: string;
  reasonCode?: string;
  notes?: string;
}

export interface SupplierReturnRecord {
  id: string;
  returnNumber: string; // e.g. RET-SUP-202611-0001
  type: 'SUPPLIER';
  supplierId: string;
  supplierName: string;
  supplierInn?: string;
  inboundReceiptId: string;
  inboundReceiptNumber: string;
  invoiceNumber?: string;
  branch: string;
  warehouse?: string;
  items: SupplierReturnItem[];
  totalReturnValue: number;
  settlementMethod: SupplierSettlementMethod;
  workflowStatus: SupplierReturnWorkflowStatus;
  inventoryStatus: ReturnInventoryStatus;
  financialStatus: SupplierSettlementStatus;
  settlementDetails?: {
    adjustedDebtAmount?: number;
    cashReceivedAmount?: number;
    creditAccountAmount?: number;
    offsetInvoiceId?: string;
    settledAt?: string;
    settledBy?: string;
    paymentReference?: string;
  };
  approval?: {
    required: boolean;
    approvedBy?: string;
    approvedAt?: string;
    rejectedBy?: string;
    rejectedAt?: string;
    rejectionReason?: string;
  };
  notes?: string;
  attachments?: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReturnReasonDef {
  id: string;
  code: string;
  category: 'CUSTOMER' | 'SUPPLIER' | 'BOTH';
  nameUz: string;
  nameRu: string;
  requiresApproval: boolean;
  requiresAttachment: boolean;
  defaultCondition: ProductReturnCondition;
  isActive: boolean;
}

export interface ReturnsKPIData {
  totalReturns: number;
  customerReturnsCount: number;
  supplierReturnsCount: number;
  totalCustomerRefundsValue: number;
  totalSupplierReturnsValue: number;
  pendingApprovalsCount: number;
  damagedGoodsValue: number;
  returnRatePercent: number;
  outstandingSupplierCredits: number;
  todayReturnsCount: number;
  todayRefundsValue: number;
}

// ============================================================================
// UNIFIED POS & CASH REGISTER VIEWS (OFFLINE + ONLINE + RETURNS + RECEIPTS)
// ============================================================================

export type PosChannelType = 'OFFLINE' | 'ONLINE';

export interface UnifiedSaleView {
  id: string;
  channel: PosChannelType;
  documentNumber: string; // receiptNumber or order_number
  orderId?: string;
  saleId?: string;
  businessDate: string; // YYYY-MM-DD in Asia/Tashkent
  createdAt: string;
  branch: string;
  cashierId?: string;
  cashierName: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  paymentMethod: string;
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'PARTIALLY_REFUNDED' | 'PARTIALLY_PAID';
  saleStatus: string; // Canonical or Uzbek status
  grossAmount: number;
  discountAmount: number;
  cashbackRedeemed: number;
  cashbackEarned: number;
  refundedAmount: number;
  netRealizedAmount: number; // Realized paid revenue net of refunds (0 if unpaid/cancelled)
  itemsCount: number;
  items: Array<{
    productId: string;
    productName: string;
    quantity: number;
    refundedQuantity?: number;
    price: number;
    total: number;
    unit?: string;
    barcode?: string;
  }>;
  deliveryType?: 'DELIVERY' | 'PICKUP' | 'IN_STORE';
  notes?: string;
}

export interface PosReceiptView {
  id: string;
  type: 'OFFLINE_SALE' | 'ONLINE_ORDER' | 'RETURN';
  receiptNumber: string;
  referenceId: string;
  businessDate: string;
  createdAt: string;
  branch: string;
  branch_id?: string;
  cashierName: string;
  customerName: string;
  customerPhone?: string;
  paymentMethod: string;
  paymentStatus: string;
  subtotal: number;
  discountAmount: number;
  cashbackRedeemed: number;
  cashbackEarned: number;
  netAmount: number;
  refundedAmount?: number;
  items: Array<{
    productId: string;
    productName: string;
    quantity: number;
    price: number;
    total: number;
    unit?: string;
  }>;
  reason?: string;
}

export interface PosDashboardReport {
  businessDate: string;
  startDate: string;
  endDate: string;
  branch: string;
  offline: {
    revenue: number;
    transactionsCount: number;
    refundsAmount: number;
    cashbackEarned: number;
    cashbackRedeemed: number;
  };
  online: {
    realizedRevenue: number;
    realizedOrdersCount: number;
    totalOrdersCount: number;
    newOrdersCount: number;
    pendingOrdersCount: number;
    deliveredOrdersCount: number;
    cancelledOrdersCount: number;
    unpaidPendingAmount: number;
    refundsAmount: number;
  };
  totals: {
    realizedRevenue: number;
    totalTransactions: number;
    cashAmount: number;
    cardAmount: number;
    clickAmount: number;
    paymeAmount: number;
    otherAmount: number;
    refundedAmount: number;
    averageCheck: number;
    soldItemsCount: number;
  };
  activeShift: PosShift | null;
}

// =========================================================================
// PROFESSIONAL EMPLOYEE-BASED POS AUTHENTICATION, SESSIONS & AUDIT LOGS
// =========================================================================

export type PosEmployeeRole = 'CASHIER' | 'SENIOR_CASHIER' | 'MANAGER' | 'SUPER_ADMIN';

export type PosEmployeeStatus = 'ACTIVE' | 'INACTIVE' | 'BLOCKED';

export interface PosEmployeePermissions {
  can_sell: boolean;
  can_refund: boolean;
  can_cancel_sale: boolean;
  can_apply_discount: boolean;
  can_edit_kg_price?: boolean;
  can_view_reports: boolean;
  can_manage_shifts: boolean;
  can_manage_employees: boolean;
  can_view_all_branches: boolean;
  can_reprint_receipt: boolean;
}

export interface PosEmployee {
  employee_id: string;
  first_name?: string;
  last_name?: string;
  full_name: string;
  phone_number: string;
  position: string;
  role: PosEmployeeRole;
  branch_id: string;
  branch_name?: string;
  assigned_branch_ids?: string[];
  assigned_registers: string[];
  assigned_register_ids?: string[];
  pin_hash: string;
  status: PosEmployeeStatus;
  permissions: PosEmployeePermissions;
  avatar?: string;
  failed_pin_attempts?: number;
  pin_locked_until?: string | null;
  created_at: string;
  updated_at: string;
  last_login_at?: string | null;
  created_by?: string;
}

export type PosEmployeePublic = Omit<PosEmployee, 'pin_hash'> & {
  has_pin: boolean;
  is_pin_temporarily_locked?: boolean;
  today_sales_count?: number;
  today_revenue?: number;
  active_session_status?: PosSessionStatus | null;
};

export type PosSessionStatus = 'ACTIVE' | 'LOCKED' | 'EXPIRED' | 'ENDED';

export interface PosEmployeeSession {
  session_id: string;
  session_token_hash: string;
  employee_id: string;
  employee_name_snapshot: string;
  employee_role: PosEmployeeRole;
  employee_position?: string;
  branch_id: string;
  branch_name_snapshot: string;
  branch_address_snapshot?: string;
  register_id: string;
  started_at: string;
  last_activity_at: string;
  locked_at?: string | null;
  ended_at?: string | null;
  session_status: PosSessionStatus;
  lock_reason?: string | null;
  device_info?: string;
}

export type PosAuditAction =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'SESSION_LOCKED'
  | 'SESSION_UNLOCKED'
  | 'SESSION_BRANCH_REVOKED'
  | 'LOGOUT'
  | 'SALE_CREATED'
  | 'SALE_CANCELLED'
  | 'REFUND_CREATED'
  | 'KG_PRICE_EDITED'
  | 'EMPLOYEE_CREATED'
  | 'EMPLOYEE_UPDATED'
  | 'EMPLOYEE_BLOCKED'
  | 'PIN_CHANGED'
  | 'PERMISSION_CHANGED';

export interface PosAuditLogEntry {
  id: string;
  actor_employee_id: string;
  actor_name?: string;
  actor_role?: string;
  branch_id: string;
  branch_name?: string;
  action: PosAuditAction;
  target_id?: string;
  timestamp: string;
  metadata?: Record<string, any>;
}

// =========================================================================
// FILIALLAR CONTROL CENTER & COMPLETE BRANCH ANALYTICS (SECTIONS A-H)
// =========================================================================

export type BranchControlCenterDatePreset =
  | 'today'
  | 'yesterday'
  | '7days'
  | 'month'
  | 'last_month'
  | 'custom';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface BranchesOverviewKpis {
  total_branches: number;
  active_branches: number;
  temporarily_closed_branches: number;
  inactive_or_archived_branches: number;
  today_total_sales: number;
  today_total_orders: number;
  period_total_sales: number;
  period_total_orders: number;
  total_pos_transactions: number;
  total_online_orders: number;
  total_inventory_receiving_value: number;
}

export interface BranchOverviewListItem {
  branch_id: string;
  name: string;
  code: string;
  full_address: string;
  status: 'ACTIVE' | 'INACTIVE' | 'TEMPORARILY_CLOSED' | 'ARCHIVED';
  is_active: boolean;
  is_default_branch?: boolean;
  manager_name: string;
  manager_contact_number: string;
  today_sales: number;
  today_order_count: number;
  period_sales: number;
  period_order_count: number;
  pos_sales: number;
  pos_transactions_count: number;
  online_sales: number;
  online_orders_count: number;
  low_stock_warning_count: number;
  out_of_stock_count: number;
  pending_orders: number;
  inventory_receiving_value: number;
  employees_count: number;
  working_hours: string;
  branch: Branch;
}

export interface BranchesOverviewResponse {
  success: boolean;
  isSuperAdmin: boolean;
  period: {
    preset: string;
    startDate: string;
    endDate: string;
    todayDate: string;
    timezone: 'Asia/Tashkent';
  };
  kpis: BranchesOverviewKpis;
  branches: BranchOverviewListItem[];
}

export interface BranchEmployeeDirectoryItem {
  id: string;
  source: 'ADMIN' | 'POS' | 'COURIER';
  name: string;
  phone: string;
  role: string;
  role_category: 'BRANCH_MANAGER' | 'CASHIER' | 'WAREHOUSE_MANAGER' | 'DELIVERY_OPERATOR' | 'OTHER';
  position: string;
  status: string;
  permissions: string[];
  pos_transactions_count: number;
  pos_sales_total: number;
  refunds_count: number;
  last_active_at?: string | null;
}

export interface BranchDetailedAnalyticsResponse {
  success: boolean;
  branch: Branch;
  period: {
    preset: string;
    startDate: string;
    endDate: string;
    todayDate: string;
    timezone: 'Asia/Tashkent';
  };
  overview: {
    total_sales: number;
    net_sales: number;
    total_orders: number;
    average_order_value: number;
    online_sales: number;
    offline_pos_sales: number;
    total_customers: number;
    new_customers: number;
    gross_profit: number;
    gross_profit_reliable: boolean;
    cogs_known_coverage_pct: number;
    net_profit: number;
    net_profit_reliable: boolean;
    expenses_records_count: number;
  };
  orders: {
    total_orders: number;
    completed_orders: number;
    pending_orders: number;
    cancelled_orders: number;
    pickup_orders: number;
    delivery_orders: number;
    status_breakdown: Record<string, number>;
    items: Array<{
      id: string;
      order_number: string;
      customer_name: string;
      customer_phone: string;
      fulfillment_type: 'DELIVERY' | 'PICKUP';
      status: string;
      canonical_status: string;
      payment_method: string;
      payment_status: string;
      total: number;
      created_at: string;
    }>;
    pagination: PaginationMeta;
  };
  pos_cash_register: {
    cash_transactions: { count: number; amount: number };
    card_transactions: { count: number; amount: number };
    online_payment_transactions: { count: number; amount: number };
    other_transactions: { count: number; amount: number };
    total_pos_transactions: number;
    total_pos_amount: number;
    opening_cash_balance: number;
    closing_cash_balance: number;
    expected_cash_balance: number;
    cash_differences: number;
    refunds_count: number;
    refunds_amount: number;
    cashier_activity: Array<{
      cashier_id: string;
      cashier_name: string;
      transactions_count: number;
      sales_amount: number;
      refunds_count: number;
      refunds_amount: number;
    }>;
    transactions: Array<{
      id: string;
      receipt_number: string;
      cashier_id: string;
      cashier_name: string;
      customer_name: string;
      payment_method: string;
      status: string;
      total_amount: number;
      discount_amount: number;
      net_paid_amount: number;
      refunded_amount: number;
      created_at: string;
    }>;
    transactions_pagination: PaginationMeta;
    shifts: Array<{
      id: string;
      shift_number: number;
      register_id: string;
      cashier_name: string;
      status: string;
      opening_cash: number;
      expected_cash: number;
      actual_cash: number | null;
      discrepancy: number;
      total_sales: number;
      total_transactions: number;
      refunds_amount: number;
      opened_at: string;
      closed_at?: string | null;
    }>;
    shifts_pagination: PaginationMeta;
  };
  inventory: {
    total_skus: number;
    in_stock_count: number;
    total_stock_cost_value: number;
    total_stock_retail_value: number;
    stock_value_reliable: boolean;
    stock_cost_coverage_pct: number;
    incoming_goods_qty: number;
    incoming_goods_value: number;
    outgoing_goods_qty: number;
    low_stock_count: number;
    out_of_stock_count: number;
    adjustments_count: number;
    receiving_records_count: number;
    items: Array<{
      product_id: string;
      product_name: string;
      barcode?: string;
      unit: string;
      quantity: number;
      reserved_quantity: number;
      available_quantity: number;
      low_stock_threshold: number;
      cost_price: number;
      sale_price: number;
      stock_cost_value: number;
      status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'INACTIVE';
      updated_at?: string | null;
    }>;
    items_pagination: PaginationMeta;
    low_stock_products: Array<{
      product_id: string;
      product_name: string;
      available_quantity: number;
      low_stock_threshold: number;
      unit: string;
    }>;
    out_of_stock_products: Array<{
      product_id: string;
      product_name: string;
      available_quantity: number;
      unit: string;
    }>;
    adjustments: BranchInventoryTransaction[];
    adjustments_pagination: PaginationMeta;
    receiving_records: Array<{
      id: string;
      receipt_number: string;
      supplier: string;
      invoice_number?: string;
      arrival_date: string;
      total_items_count: number;
      total_cost_amount: number;
      status: string;
      created_by?: string;
    }>;
    receiving_pagination: PaginationMeta;
    movements: BranchInventoryTransaction[];
    movements_pagination: PaginationMeta;
  };
  customers: {
    total_branch_customers: number;
    new_customers: number;
    returning_customers: number;
    purchase_frequency: number;
    total_purchases: number;
    average_customer_purchase_value: number;
    items: Array<{
      customer_id: string;
      name: string;
      phone: string;
      username?: string;
      is_new_in_period: boolean;
      branch_orders_count: number;
      branch_pos_count: number;
      branch_total_visits: number;
      branch_total_spent: number;
      branch_average_purchase: number;
      branch_last_purchase_at: string | null;
      global_total_spent: number;
      global_orders_count: number;
      branches_visited: string[];
      cashback_balance: number;
    }>;
    pagination: PaginationMeta;
  };
  employees: {
    branch_managers: BranchEmployeeDirectoryItem[];
    cashiers: BranchEmployeeDirectoryItem[];
    warehouse_managers: BranchEmployeeDirectoryItem[];
    delivery_operators: BranchEmployeeDirectoryItem[];
    total_employees_count: number;
    employee_activity: BranchEmployeeDirectoryItem[];
    individual_pos_transactions: Array<{
      id: string;
      receipt_number: string;
      employee_id: string;
      employee_name: string;
      payment_method: string;
      net_paid_amount: number;
      refunded_amount: number;
      status: string;
      created_at: string;
    }>;
    individual_pos_pagination: PaginationMeta;
  };
  finance: {
    gross_sales: number;
    discounts: number;
    refunds: number;
    net_sales: number;
    cost_of_goods_sold: number;
    cogs_known_coverage_pct: number;
    gross_profit: number;
    gross_profit_reliable: boolean;
    operating_expenses: number;
    expenses_records_count: number;
    net_profit: number;
    net_profit_reliable: boolean;
    payment_breakdown: {
      cash: number;
      card: number;
      online: number;
      cod: number;
      other: number;
    };
    expenses_list: Array<{
      id: string;
      category: string;
      amount: number;
      payment_method: string;
      date: string;
      note?: string;
      created_by?: string;
    }>;
    expenses_pagination: PaginationMeta;
  };
  reports: {
    daily: Array<{
      date: string;
      online_orders: number;
      pos_transactions: number;
      gross_sales: number;
      net_sales: number;
      cogs: number;
      gross_profit: number;
      expenses: number;
      net_profit: number;
    }>;
    weekly: Array<{
      week_label: string;
      start_date: string;
      end_date: string;
      online_orders: number;
      pos_transactions: number;
      net_sales: number;
      gross_profit: number;
      expenses: number;
      net_profit: number;
    }>;
    monthly: Array<{
      month: string;
      online_orders: number;
      pos_transactions: number;
      net_sales: number;
      gross_profit: number;
      expenses: number;
      net_profit: number;
    }>;
    custom_summary: {
      start_date: string;
      end_date: string;
      online_orders: number;
      pos_transactions: number;
      net_sales: number;
      cogs: number;
      gross_profit: number;
      operating_expenses: number;
      net_profit: number;
    };
    inventory_movement_summary: Array<{
      transaction_type: string;
      count: number;
      total_quantity: number;
      total_value: number;
    }>;
    cash_register_summary: Array<{
      register_id: string;
      shifts_count: number;
      opening_cash: number;
      total_sales: number;
      expected_cash: number;
      actual_cash: number;
      discrepancy: number;
    }>;
    employee_activity_summary: Array<{
      employee_id: string;
      name: string;
      role: string;
      transactions_count: number;
      sales_amount: number;
      refunds_count: number;
    }>;
  };
}

// =========================================================================
// SAHAR.UZ ENTERPRISE RETAIL CHAIN HQ CONTROL CENTER TYPES
// =========================================================================

export type HqDateRangePreset =
  | 'today'
  | 'yesterday'
  | '7days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface HqPeriodMeta {
  preset: string;
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
  daysCount: number;
  todayDate: string;
  timezone: 'Asia/Tashkent';
}

export interface HqGlobalKpis {
  total_branches: number;
  active_branches: number;
  closed_branches: number;
  total_sales: number;
  net_sales: number;
  total_orders: number;
  pos_transactions: number;
  online_orders: number;
  active_customers: number;
  new_customers: number;
  inventory_receiving_value: number;
  inventory_value: number;
  inventory_value_reliable: boolean;
  inventory_cost_coverage_pct: number;
  gross_profit: number;
  gross_profit_reliable: boolean;
  cogs_total: number;
  cogs_coverage_pct: number;
  operating_expenses: number;
  net_profit: number;
  net_profit_reliable: boolean;
}

export interface HqGlobalOverviewResponse {
  success: boolean;
  period: HqPeriodMeta;
  kpis: HqGlobalKpis;
  deltas: {
    total_sales_pct: number | null;
    net_sales_pct: number | null;
    total_orders_pct: number | null;
    active_customers_pct: number | null;
    net_profit_pct: number | null;
  };
  branches: Array<{
    branch_id: string;
    branch_name: string;
    branch_code: string;
    status: string;
    total_sales: number;
    net_sales: number;
    total_orders: number;
    online_orders: number;
    pos_transactions: number;
    active_customers: number;
    new_customers: number;
    inventory_value: number;
    gross_profit: number;
    gross_profit_reliable: boolean;
    net_profit: number;
    net_profit_reliable: boolean;
    low_stock_count: number;
    out_of_stock_count: number;
  }>;
}

export interface HqBranchComparisonItem {
  branch_id: string;
  branch_name: string;
  branch_code: string;
  status: string;
  sales: {
    gross_sales: number;
    discounts: number;
    refunds: number;
    net_sales: number;
    sales_growth_pct: number | null;
    daily_average_sales: number;
  };
  orders: {
    total_orders: number;
    completed_orders: number;
    cancelled_orders: number;
    pending_orders: number;
    pickup_orders: number;
    delivery_orders: number;
  };
  pos: {
    total_pos_transactions: number;
    cash_sales: number;
    card_sales: number;
    other_payment_sales: number;
    refunds: number;
    cash_discrepancies: number;
  };
  customers: {
    new_customers: number;
    returning_customers: number;
    active_customers: number;
    purchase_frequency: number;
    average_purchase_value: number;
    customer_retention_pct: number | null;
    retention_available: boolean;
  };
  inventory: {
    stock_value: number;
    stock_value_reliable: boolean;
    incoming_goods_qty: number;
    incoming_goods_value: number;
    outgoing_goods_qty: number;
    inventory_turnover: number | null;
    turnover_available: boolean;
    low_stock_items: number;
    out_of_stock_items: number;
    slow_moving_products: number;
    inventory_adjustments: number;
  };
  finance: {
    cost_of_goods_sold: number;
    cogs_coverage_pct: number;
    gross_profit: number;
    gross_profit_reliable: boolean;
    operating_expenses: number;
    net_profit: number;
    net_profit_reliable: boolean;
    profit_margin_pct: number | null;
  };
  rank_by_net_sales: number;
  rank_by_net_profit: number;
}

export interface HqBranchComparisonResponse {
  success: boolean;
  period: HqPeriodMeta;
  available_branches: Array<{ branch_id: string; branch_name: string; branch_code: string; status: string }>;
  selected_branch_ids: string[];
  branches: HqBranchComparisonItem[];
  chart_series: Array<{
    date: string;
    by_branch: Record<string, { net_sales: number; orders: number; net_profit: number }>;
  }>;
}

export type HqRankingDimensionKey =
  | 'sales_target_achievement'
  | 'net_profit_margin'
  | 'order_completion_rate'
  | 'average_order_value'
  | 'customer_retention'
  | 'inventory_turnover'
  | 'stock_availability'
  | 'refund_cancellation_rate'
  | 'customer_complaints';

export interface BranchRankingConfig {
  id: string;
  weights: Record<HqRankingDimensionKey, number>;
  thresholds: {
    target_profit_margin_pct: number;
    target_completion_rate_pct: number;
    target_aov_uzs: number;
    target_customer_retention_pct: number;
    target_inventory_turnover: number;
    target_stock_availability_pct: number;
    max_refund_cancel_rate_pct: number;
    max_complaint_rate_pct: number;
  };
  normalization: {
    account_for_operating_days: boolean;
    account_for_branch_size: boolean;
    account_for_branch_age: boolean;
    account_for_operating_hours: boolean;
    minimum_data_completeness_pct: number;
  };
  updated_at: string;
  updated_by?: string;
}

export interface HqRankingDimensionResult {
  key: HqRankingDimensionKey;
  label_uz: string;
  status: 'scored' | 'unavailable';
  raw_value: number | null;
  unit: string;
  normalized_score: number | null; // 0..100 or null when unavailable
  weight: number;
  effective_weight: number;
  weighted_contribution: number | null;
  reason: string;
}

export interface HqBranchRankingItem {
  rank: number | null;
  previous_rank: number | null;
  rank_change: number | null;
  branch_id: string;
  branch_name: string;
  branch_code: string;
  status: string;
  overall_score: number | null;
  previous_score: number | null;
  score_change: number | null;
  data_completeness_pct: number;
  eligible_for_ranking: boolean;
  normalization_context: {
    operating_days: number;
    operating_hours_per_day: number;
    branch_age_days: number | null;
    branch_size_sqm: number | null;
    normalized_daily_sales: number;
    sales_per_sqm: number | null;
  };
  dimensions: HqRankingDimensionResult[];
  rank_change_reasons: string[];
}

export interface HqBranchRankingResponse {
  success: boolean;
  period: HqPeriodMeta;
  config: BranchRankingConfig;
  rankings: HqBranchRankingItem[];
}

export interface BranchTargetRecord {
  id: string;
  branch_id: string;
  period_key: string; // e.g. '2026-12' for monthly
  monthly_sales_target: number;
  daily_sales_target: number;
  monthly_orders_target: number;
  new_customers_target: number;
  aov_target: number;
  gross_profit_target: number;
  inventory_turnover_target: number;
  completion_rate_target: number;
  warning_threshold_pct: number; // e.g. 75 means warn if achievement pace < 75%
  updated_at: string;
  updated_by?: string;
}

export interface HqTargetMetricProgress {
  key: string;
  label_uz: string;
  target: number | null;
  actual: number | null;
  achievement_pct: number | null;
  remaining: number | null;
  status: 'ON_TRACK' | 'WARNING' | 'BEHIND' | 'EXCEEDED' | 'NOT_SET' | 'UNAVAILABLE';
  forecast_value: number | null;
  forecast_available: boolean;
  forecast_note: string;
}

export interface HqBranchTargetProgressItem {
  branch_id: string;
  branch_name: string;
  branch_code: string;
  period_key: string;
  target_record: BranchTargetRecord | null;
  elapsed_days: number;
  total_days_in_month: number;
  metrics: HqTargetMetricProgress[];
  overall_achievement_pct: number | null;
}

export interface HqBranchTargetsResponse {
  success: boolean;
  period_key: string;
  today_date: string;
  can_edit: boolean;
  branches: HqBranchTargetProgressItem[];
}

export type HqTrendComparisonMode =
  | 'today_vs_yesterday'
  | 'this_week_vs_prev_week'
  | 'this_month_vs_prev_month'
  | 'period_vs_prev_period';

export interface HqTrendBucketPoint {
  bucket_key: string;
  label: string;
  sales: number;
  prev_sales: number;
  orders: number;
  prev_orders: number;
  customers: number;
  gross_profit: number;
  net_profit: number;
  inventory_turnover_units: number;
  by_branch: Record<string, { sales: number; orders: number; net_profit: number }>;
}

export interface HqBranchTrendsResponse {
  success: boolean;
  comparison_mode: HqTrendComparisonMode;
  granularity: 'daily' | 'weekly' | 'monthly';
  period: HqPeriodMeta;
  summary: {
    current_sales: number;
    previous_sales: number;
    sales_delta_pct: number | null;
    current_orders: number;
    previous_orders: number;
    orders_delta_pct: number | null;
    current_customers: number;
    previous_customers: number;
    customers_delta_pct: number | null;
    current_net_profit: number;
    previous_net_profit: number;
    net_profit_reliable: boolean;
    inventory_turnover_qty: number;
  };
  branches: Array<{
    branch_id: string;
    branch_name: string;
    current_sales: number;
    previous_sales: number;
    sales_delta_pct: number | null;
    current_orders: number;
    previous_orders: number;
    orders_delta_pct: number | null;
    current_net_profit: number;
    net_profit_reliable: boolean;
  }>;
  buckets: HqTrendBucketPoint[];
}

export interface HqInventoryTransferSuggestion {
  suggestion_id: string;
  product_id: string;
  product_name: string;
  unit: string;
  from_branch_id: string;
  from_branch_name: string;
  from_available_qty: number;
  from_reserved_qty: number;
  from_min_threshold: number;
  to_branch_id: string;
  to_branch_name: string;
  to_available_qty: number;
  to_reserved_qty: number;
  to_min_threshold: number;
  to_daily_velocity: number;
  to_expected_demand_14d: number | null;
  recommended_qty: number;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  reason: string;
  advisory_only: true;
}

export interface HqCentralInventoryProductRow {
  product_id: string;
  product_name: string;
  barcode: string;
  unit: string;
  total_quantity: number;
  total_available: number;
  total_reserved: number;
  total_stock_cost_value: number;
  low_stock_branches_count: number;
  out_of_stock_branches_count: number;
  slow_moving_branches_count: number;
  overstocked_branches_count: number;
  branch_stocks: Array<{
    branch_id: string;
    branch_name: string;
    quantity: number;
    reserved_quantity: number;
    available_quantity: number;
    low_stock_threshold: number;
    sold_30d: number;
    daily_velocity: number;
    days_of_cover: number | null;
    status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'OVERSTOCKED' | 'SLOW_MOVING';
  }>;
}

export interface HqCentralizedInventoryResponse {
  success: boolean;
  summary: {
    total_skus: number;
    total_units: number;
    total_stock_value: number;
    low_stock_positions_count: number;
    out_of_stock_positions_count: number;
    slow_moving_positions_count: number;
    overstocked_positions_count: number;
    active_transfers_count: number;
    incoming_receipts_period_value: number;
  };
  products: HqCentralInventoryProductRow[];
  active_transfers: BranchStockTransfer[];
  transfer_suggestions: HqInventoryTransferSuggestion[];
}

export type HqAlertCategory = 'SALES' | 'INVENTORY' | 'ORDERS' | 'FINANCE' | 'OPERATIONS';

export interface HqAlertRuleConfig {
  id: string;
  category: HqAlertCategory;
  rule_key: string;
  title_uz: string;
  description_uz: string;
  enabled: boolean;
  threshold_value: number;
  unit: string;
  cooldown_minutes: number;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  notify_telegram: boolean;
  updated_at: string;
}

export interface HqSmartAlertItem {
  id: string;
  dedup_signature: string;
  category: HqAlertCategory;
  rule_key: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  branch_id: string;
  branch_name: string;
  title: string;
  message: string;
  supporting_details: Record<string, string | number | boolean | null>;
  status: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';
  telegram_dispatched: boolean;
  occurrence_count: number;
  first_detected_at: string;
  last_detected_at: string;
  acknowledged_at?: string | null;
  acknowledged_by?: string | null;
}

export interface HqAlertsResponse {
  success: boolean;
  rules: HqAlertRuleConfig[];
  alerts: HqSmartAlertItem[];
  counts: {
    active: number;
    critical: number;
    high: number;
    medium: number;
  };
}

export interface HqAiInsightItem {
  id: string;
  category: 'SALES' | 'FINANCE' | 'INVENTORY' | 'CUSTOMERS' | 'OPERATIONS';
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  finding: string;
  branch_id: string;
  branch_name: string;
  reporting_period: string;
  supporting_metrics: Array<{ label: string; value: string }>;
  confidence_and_limitations: string;
  suggested_action: string;
  advisory_only: true;
}

export interface HqAiAnalysisResponse {
  success: boolean;
  advisory_only: true;
  period: HqPeriodMeta;
  question?: string;
  executive_summary: string;
  insights: HqAiInsightItem[];
  model_used: string;
  generated_at: string;
}

export type HqManagementReportType =
  | 'daily_consolidated'
  | 'branch_performance'
  | 'weekly'
  | 'monthly'
  | 'branch_comparison'
  | 'inventory_movement'
  | 'financial_performance'
  | 'employee_activity'
  | 'kpi_achievement';

export interface HqManagementReportResponse {
  success: boolean;
  report_type: HqManagementReportType;
  title: string;
  period: HqPeriodMeta;
  summary_lines: string[];
  columns: Array<{ key: string; header: string; align?: 'left' | 'right' }>;
  rows: Array<Record<string, string | number | null>>;
  generated_at: string;
}

// ========================================================
// ENTERPRISE PHASE 2-5: WAREHOUSES, REGISTERS, HARDWARE & PAYMENT TERMINALS
// ========================================================

export interface BranchWarehouse {
  id: string;
  branch_id: string;
  branch_name?: string;
  name: string;
  code: string;
  address?: string;
  is_primary: boolean;
  is_active?: boolean;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  created_at: string;
  updated_at: string;
}

export interface CashRegister {
  id: string;
  branch_id: string;
  branch_name?: string;
  warehouse_id?: string;
  name: string;
  code: string;
  status: 'ACTIVE' | 'INACTIVE' | 'MAINTENANCE';
  is_default?: boolean;
  is_active?: boolean;
  terminal_device_id?: string;
  printer_device_id?: string;
  assigned_cashier_ids: string[];
  hardware_device_ids: string[];
  active_shift_id?: string | null;
  created_at: string;
  updated_at: string;
}

export type HardwareDeviceCategory =
  | 'RECEIPT_PRINTER'
  | 'LABEL_PRINTER'
  | 'BARCODE_SCANNER'
  | 'WEIGHING_SCALE'
  | 'FISCAL_REGISTER'
  | 'BANK_PAYMENT_TERMINAL'
  | 'CASH_DRAWER'
  | 'CUSTOMER_DISPLAY'
  | 'RFID_READER';

export type HardwareTransportType =
  | 'USB'
  | 'USB_HID'
  | 'COM_RS232'
  | 'TCP_IP_LAN'
  | 'WIFI'
  | 'BLE';

export type HardwareIntegrationMaturity =
  | 'LOCAL_AGENT_READY'
  | 'LAN_DIRECT_READY'
  | 'ADAPTER_INTERFACE_ONLY';

export interface HardwareDevice {
  id: string;
  branch_id: string;
  register_id?: string | null;
  name: string;
  category: HardwareDeviceCategory;
  transport: HardwareTransportType;
  vendor?: string;
  model?: string;
  adapter_id: string;
  integration_maturity: HardwareIntegrationMaturity;
  address?: string; // IP, COM port, USB path, or BLE MAC (never credentials)
  port?: number;
  baud_rate?: number;
  status: 'ONLINE' | 'OFFLINE' | 'ERROR' | 'UNVERIFIED';
  last_seen_at?: string | null;
  last_error?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
  created_at: string;
  updated_at: string;
}

export type HardwareCommandStatus = 'QUEUED' | 'DISPATCHED' | 'ACKED' | 'FAILED' | 'RETRYING';

export interface HardwareCommandJob {
  id: string;
  branch_id: string;
  register_id?: string | null;
  device_id: string;
  category: HardwareDeviceCategory;
  command_type: string;
  payload: Record<string, any>;
  status: HardwareCommandStatus;
  attempts: number;
  max_attempts: number;
  idempotency_key?: string;
  last_error?: string | null;
  created_by?: string;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
}

export type PaymentTerminalProviderId =
  | 'SQB_UZCARD'
  | 'SQB_HUMO'
  | 'STANDARD_ECR'
  | 'SIMULATED_ECR_TEST';

export type PaymentTerminalTransactionStatus =
  | 'PENDING'
  | 'AUTHORIZED'
  | 'PAID'
  | 'PAID_NO_FISCAL'
  | 'TIMEOUT_UNKNOWN'
  | 'RECONCILED'
  | 'CANCELLED'
  | 'FAILED';

export interface PaymentTerminalTransaction {
  id: string;
  branch_id: string;
  register_id: string;
  device_id: string;
  provider_id: PaymentTerminalProviderId;
  sale_id?: string;
  order_id?: string;
  shift_id?: string;
  amount: number;
  currency: 'UZS';
  idempotency_key: string;
  status: PaymentTerminalTransactionStatus;
  external_rrn?: string;
  approval_code?: string;
  masked_pan_last4?: string; // Strict PCI rule: ONLY last4 permitted, NEVER full PAN/CVV/Track2
  fiscal_receipt_id?: string | null;
  fiscal_status?: 'NOT_REQUIRED' | 'PENDING' | 'ISSUED' | 'FAILED';
  status_check_attempts: number;
  last_status_check_at?: string | null;
  error_code?: string | null;
  error_message?: string | null;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface DatabaseMigrationRecord {
  id: string;
  version: string;
  name: string;
  status: 'APPLIED' | 'ROLLED_BACK' | 'DRY_RUN';
  dry_run?: boolean;
  backup_path?: string | null;
  summary: Record<string, number | string | boolean>;
  applied_by?: string;
  applied_at: string;
  started_at?: string;
  completed_at?: string;
}

export interface EnterpriseMigrationCollectionCoverageItem {
  collection: string;
  classification: 'BRANCH_OPERATIONAL' | 'BRANCH_INFRASTRUCTURE' | 'STAFF_ACCESS' | 'GLOBAL_CATALOG';
  total: number;
  resolved_branch: number;
  needs_review: number;
  note?: string;
}

export interface EnterpriseMigrationDryRunReport {
  version: string;
  executed_at: string;
  dry_run: boolean;
  records_scanned: number;
  total_database_records_accounted?: number;
  warehouses_to_create: number;
  registers_to_create: number;
  branch_inventory_to_backfill_warehouse: number;
  ambiguous_records_requiring_review: number;
  branch_id_distribution: Record<string, number>;
  collection_coverage?: EnterpriseMigrationCollectionCoverageItem[];
  warnings: string[];
  will_mutate: boolean;
  backup_path?: string;
}

export * from './integrationCenter';
