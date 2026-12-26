import { ImageVerificationStatus, ProductImageScoreBreakdown } from '../../types';

export interface RawSearchImageItem {
  imageUrl: string;
  sourceUrl: string;
  sourceDomain: string;
  title: string;
  width?: number;
  height?: number;
  barcodeMatched?: boolean;
  brandMatched?: boolean;
  volumeMatched?: boolean;
  flavorMatched?: boolean;
  licenseInfo?: string;
}

export interface ImageSearchQuery {
  productId: string;
  name: string;
  barcode?: string;
  brand?: string;
  category?: string;
  weightVolume?: string;
  customQuery?: string;
}

export interface ImageSearchProvider {
  name: string;
  searchProductImages(query: ImageSearchQuery): Promise<RawSearchImageItem[]>;
}

export interface ScoredCandidateImage extends RawSearchImageItem {
  confidence: number; // 0 - 100
  scoreBreakdown: ProductImageScoreBreakdown;
  verificationStatus: ImageVerificationStatus;
}

export interface DownloadedImageResult {
  productId: string;
  mainUrl: string;
  mediumUrl: string;
  thumbUrl: string;
  storageKey: string;
  sourceUrl: string;
  sourceDomain: string;
  fileSize: number;
  width: number;
  height: number;
  format: string;
}

export interface ImageValidationOutcome {
  isValid: boolean;
  mimeType?: string;
  format?: string;
  width?: number;
  height?: number;
  fileSize?: number;
  error?: string;
}
