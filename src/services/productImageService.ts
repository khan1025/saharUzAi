import { authService } from './authService';
import { Product, ProductImage, ProductImageJob, ProductImageSuggestion, ImageApprovalAuditLog } from '../types';

class ProductImageService {
  private getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const token = authService.getAdminToken();
    if (token) {
      headers['authorization'] = `Bearer ${token}`;
      headers['x-admin-token'] = token;
    }
    return headers;
  }

  /**
   * Searches internet candidate images for a given product (NEVER auto-assigns to product)
   */
  public async searchCandidates(
    productId: string,
    customQuery?: string,
    forceRefresh: boolean = false
  ): Promise<{
    success: boolean;
    product: Product;
    candidates: ProductImage[];
    suggestions?: ProductImageSuggestion[];
    topConfidence: number;
    hasHighConfidenceMatch?: boolean;
    autoApproved?: boolean;
    message?: string;
    error?: string;
  }> {
    const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/find-images`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ customQuery, forceRefresh }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Rasmlar qidirishda xatolik yuz berdi');
    }

    return res.json();
  }

  /**
   * Retrieves candidate images and suggestions already stored for a product
   */
  public async getCandidates(productId: string): Promise<{
    success: boolean;
    product: Product;
    candidates: ProductImage[];
    suggestions?: ProductImageSuggestion[];
  }> {
    const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/image-candidates`, {
      headers: this.getAuthHeaders(),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Rasmlarni yuklab bo‘lmadi');
    }

    return res.json();
  }

  /**
   * Admin confirms / approves a candidate image or suggestion (Requirement 6 & 10)
   */
  public async approveImage(
    productId: string,
    params: {
      suggestionId?: string;
      imageId?: string;
      imageUrl?: string;
      candidates?: Array<{ imageUrl: string; title?: string }>;
      overwriteExisting?: boolean;
    }
  ): Promise<{ success: boolean; product: Product; isDuplicate?: boolean }> {
    const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/approve-image`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Rasmni tasdiqlashda xatolik yuz berdi');
    }

    return res.json();
  }

  /**
   * Legacy select-image wrapper
   */
  public async selectImage(
    productId: string,
    imageId: string,
    suggestionId?: string
  ): Promise<{ success: boolean; product: Product }> {
    return this.approveImage(productId, { imageId, suggestionId });
  }

  /**
   * Admin manually uploads an image file from device (Requirement 5)
   */
  public async uploadManualImage(
    productId: string,
    fileBase64: string,
    title?: string
  ): Promise<{ success: boolean; product: Product; image: ProductImage }> {
    const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/upload-image`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ fileBase64, title }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Rasmni yuklashda xatolik yuz berdi');
    }

    return res.json();
  }

  /**
   * Rejects a candidate image or suggestion (Requirement 6 & 7)
   */
  public async rejectImage(
    productId: string,
    target: { imageId?: string; suggestionId?: string; reason?: string } | string
  ): Promise<{ success: boolean; product: Product }> {
    const payload = typeof target === 'string' ? { imageId: target } : target;
    const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/reject-image`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Rasmni rad etishda xatolik yuz berdi');
    }

    return res.json();
  }

  /**
   * Retrieves all products and suggestions waiting for image confirmation
   */
  public async getPendingConfirmations(): Promise<{
    success: boolean;
    pending: { product: Product; candidates: ProductImage[] }[];
    pendingSuggestionsCount: number;
    pendingSuggestions: ProductImageSuggestion[];
  }> {
    const res = await fetch('/api/admin/products/pending-images', {
      headers: this.getAuthHeaders(),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Tasdiqlash kutilayotgan rasmlarni olib bo‘lmadi');
    }

    return res.json();
  }

  /**
   * Retrieves audit logs for image approvals and rejections (Requirement 27)
   */
  public async getAuditLogs(productId?: string): Promise<{
    success: boolean;
    auditLogs: ImageApprovalAuditLog[];
  }> {
    const query = productId ? `?productId=${encodeURIComponent(productId)}` : '';
    const res = await fetch(`/api/admin/image-suggestions/audit-logs${query}`, {
      headers: this.getAuthHeaders(),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Audit loglarini yuklab bo‘lmadi');
    }

    return res.json();
  }

  /**
   * Triggers asynchronous background image search for multiple products (Requirement 17: Batch Image Search)
   */
  public async triggerBatchFinding(productIds: string[]): Promise<{
    success: boolean;
    jobs: ProductImageJob[];
    message: string;
  }> {
    const res = await fetch('/api/admin/products/batch-find-images', {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ productIds }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Batch qidiruvni boshlab bo‘lmadi');
    }

    return res.json();
  }

  /**
   * Searches candidates for live item by query, barcode and brand
   */
  public async searchImagesByQuery(params: {
    name: string;
    barcode?: string;
    brand?: string;
    weightVolume?: string;
    customQuery?: string;
    productId?: string;
    forceRefresh?: boolean;
  }): Promise<{
    success: boolean;
    candidates: ProductImage[] | any[];
    suggestions?: ProductImageSuggestion[];
    topConfidence: number;
    hasHighConfidenceMatch?: boolean;
    product?: Product;
    message?: string;
    error?: string;
  }> {
    const res = await fetch('/api/admin/images/search-candidates', {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Rasmlar qidirishda xatolik');
    }

    return res.json();
  }

  /**
   * Downloads, validates, and optimizes a candidate image
   */
  public async downloadAndOptimize(params: {
    imageUrl: string;
    title?: string;
    productId?: string;
    candidates?: Array<{ imageUrl: string; title?: string }>;
  }): Promise<{
    success: boolean;
    imageUrl: string;
    storedImage?: any;
    error?: string;
  }> {
    const res = await fetch('/api/admin/images/download-and-optimize', {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(params),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Rasmni yuklashda xatolik');
    }

    return res.json();
  }
}

export const productImageService = new ProductImageService();
