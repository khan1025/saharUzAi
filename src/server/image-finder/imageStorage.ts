import fs from 'fs';
import path from 'path';
import dns from 'node:dns';
import sharp from 'sharp';
import { validateImageBuffer } from './imageValidator';
import { DownloadedImageResult } from './types';

// Enforce IPv4 resolution preference in cloud container environments
try {
  if (typeof (dns as any).setDefaultResultOrder === 'function') {
    (dns as any).setDefaultResultOrder('ipv4first');
  }
} catch {
  // safe fallback
}

const DATA_DIR = path.join(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const PRODUCTS_IMAGE_DIR = path.join(UPLOADS_DIR, 'products');

export interface StoredImageDetails extends DownloadedImageResult {
  sha256: string;
}

export interface ImageDownloadAttemptLog {
  productId: string;
  productName?: string;
  imageUrl: string;
  sourceDomain: string;
  attempt: number;
  httpStatus?: number;
  contentType?: string;
  error?: string;
  timestamp: string;
}

/**
 * Validates external URL against Server-Side Request Forgery (SSRF)
 * Rejects private IPs, loopback, link-local, and internal metadata addresses.
 */
export function isSafeExternalImageUrl(urlString: string): { safe: boolean; reason?: string } {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { safe: false, reason: 'Faqat HTTP va HTTPS protokollari qabul qilinadi' };
    }

    const host = parsed.hostname.toLowerCase();

    // Block localhost and standard loopback
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === 'ip6-localhost' ||
      host === 'ip6-loopback'
    ) {
      return { safe: false, reason: 'Mahalliy (localhost) manzillarga ruxsat berilmagan' };
    }

    // Block internal private subnets (IPv4)
    if (
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') || // Link-local and cloud metadata
      host === 'metadata.google.internal' ||
      host === 'metadata'
    ) {
      return { safe: false, reason: 'Maxfiy tarmoq (internal subnet) manzillariga ruxsat berilmagan' };
    }

    // Check 172.16.0.0/12
    const ipMatch = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (ipMatch) {
      const first = parseInt(ipMatch[1], 10);
      const second = parseInt(ipMatch[2], 10);
      if (first === 172 && second >= 16 && second <= 31) {
        return { safe: false, reason: 'Private 172.16.0.0/12 tarmog‘i bloklandi' };
      }
      if (first === 127 || first === 0) {
        return { safe: false, reason: 'Loopback manzili bloklandi' };
      }
    }

    return { safe: true };
  } catch {
    return { safe: false, reason: 'Noto‘g‘ri rasm URL formati' };
  }
}

/**
 * Generates high-probability fallback URLs for known image CDNs (e.g. OpenFoodFacts)
 */
export function expandCandidateImageUrls(originalUrl: string): string[] {
  const urls: string[] = [originalUrl];
  if (originalUrl.startsWith('data:image/')) return urls;

  try {
    const parsed = new URL(originalUrl);

    // OpenFoodFacts URL variant resolution
    if (parsed.hostname.includes('openfoodfacts.org')) {
      // If thumbnail or 400px URL, prioritize .full.jpg
      if (originalUrl.includes('.400.jpg')) {
        urls.unshift(originalUrl.replace('.400.jpg', '.full.jpg'));
        urls.push(originalUrl.replace('.400.jpg', '.jpg'));
      } else if (originalUrl.includes('.200.jpg')) {
        urls.unshift(originalUrl.replace('.200.jpg', '.full.jpg'));
        urls.unshift(originalUrl.replace('.200.jpg', '.400.jpg'));
      } else if (originalUrl.includes('.full.jpg')) {
        urls.push(originalUrl.replace('.full.jpg', '.400.jpg'));
        urls.push(originalUrl.replace('.full.jpg', '.jpg'));
      }
    }

    // Wikipedia / Wikimedia thumbnail resolution: convert /thumb/.../px-name.jpg to original
    if (parsed.hostname.includes('wikimedia.org') || parsed.hostname.includes('wikipedia.org')) {
      if (originalUrl.includes('/thumb/')) {
        const parts = originalUrl.split('/thumb/');
        if (parts[1]) {
          const originalPath = parts[1].substring(0, parts[1].lastIndexOf('/'));
          urls.unshift(`${parts[0]}/${originalPath}`);
        }
      }
    }
  } catch {
    // ignore
  }

  // Deduplicate preserving order
  return Array.from(new Set(urls));
}

export class ImageStorageService {
  private downloadLogs: ImageDownloadAttemptLog[] = [];

  constructor() {
    this.ensureDirectoryExists(PRODUCTS_IMAGE_DIR);
  }

  private ensureDirectoryExists(dir: string): void {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  public getDownloadLogs(productId?: string): ImageDownloadAttemptLog[] {
    if (productId) {
      return this.downloadLogs.filter((l) => l.productId === productId);
    }
    return [...this.downloadLogs];
  }

  /**
   * Safely downloads external image bytes with SSRF check, browser headers, retries, and variant fallbacks
   */
  public async fetchImageBufferWithRetry(
    productId: string,
    sourceUrl: string,
    productName?: string
  ): Promise<{ buffer: Buffer; domain: string; effectiveUrl: string }> {
    if (sourceUrl.startsWith('data:image/')) {
      const base64Data = sourceUrl.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(base64Data, 'base64');
      return { buffer, domain: 'admin-upload', effectiveUrl: sourceUrl };
    }

    const candidateUrls = expandCandidateImageUrls(sourceUrl);
    let lastError: Error | null = null;

    for (const testUrl of candidateUrls) {
      // 1. SSRF validation
      const ssrfCheck = isSafeExternalImageUrl(testUrl);
      if (!ssrfCheck.safe) {
        console.warn(`[Image Storage SSRF Block] ${testUrl}: ${ssrfCheck.reason}`);
        continue;
      }

      let domain = 'external';
      try {
        domain = new URL(testUrl).hostname;
      } catch {
        // ignore
      }

      // Retry up to 2 times per candidate URL
      for (let attempt = 1; attempt <= 2; attempt++) {
        const controller = new AbortController();
        const timeoutMs = 12000;
        const timeout = setTimeout(() => controller.abort(), timeoutMs);

        try {
          const response = await fetch(testUrl, {
            signal: controller.signal,
            redirect: 'follow',
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 SAHAR.UZ/2.0',
              Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
              'Accept-Language': 'uz,ru,en;q=0.9',
              'Cache-Control': 'no-cache',
            },
          });
          clearTimeout(timeout);

          const cType = (response.headers.get('content-type') || '').toLowerCase();
          const httpStatus = response.status;

          // Reject if not 200 OK
          if (!response.ok) {
            const errText = `HTTP ${httpStatus} (${response.statusText || 'Error'})`;
            this.downloadLogs.unshift({
              productId,
              productName,
              imageUrl: testUrl,
              sourceDomain: domain,
              attempt,
              httpStatus,
              contentType: cType,
              error: errText,
              timestamp: new Date().toISOString(),
            });
            throw new Error(errText);
          }

          // Content-Type validation: reject HTML or text disguised as image
          if (cType.includes('text/html') || cType.includes('application/json')) {
            const errText = `Yaroqsiz Content-Type: ${cType} (HTML/Web sahifa)`;
            this.downloadLogs.unshift({
              productId,
              productName,
              imageUrl: testUrl,
              sourceDomain: domain,
              attempt,
              httpStatus,
              contentType: cType,
              error: errText,
              timestamp: new Date().toISOString(),
            });
            throw new Error(errText);
          }

          const arrayBuf = await response.arrayBuffer();
          const buffer = Buffer.from(arrayBuf);

          if (buffer.length < 500) {
            throw new Error('Fayl hajmi 500 baytdan kichik');
          }

          // Log success
          this.downloadLogs.unshift({
            productId,
            productName,
            imageUrl: testUrl,
            sourceDomain: domain,
            attempt,
            httpStatus: 200,
            contentType: cType,
            timestamp: new Date().toISOString(),
          });

          return { buffer, domain, effectiveUrl: testUrl };
        } catch (err: any) {
          clearTimeout(timeout);
          lastError = err;
          // Slight backoff before next attempt
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 400));
          }
        }
      }
    }

    throw new Error(
      `Rasm yuklab olinmadi: ${lastError?.message || 'Tarmoq yoki server xatosi'}. Boshqa rasmni tanlang.`
    );
  }

  /**
   * Safely downloads, validates, optimizes, and stores a remote or base64 image (Requirement 10 & 11)
   */
  public async storeProductImage(
    productId: string,
    sourceUrl: string,
    imageIndex: number = 0,
    productName?: string
  ): Promise<StoredImageDetails> {
    const safeProductId = productId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const targetDir = path.join(PRODUCTS_IMAGE_DIR, safeProductId);
    this.ensureDirectoryExists(targetDir);

    // 1. Download with SSRF, retry, and headers
    const { buffer: imageBuffer, domain, effectiveUrl } = await this.fetchImageBufferWithRetry(
      productId,
      sourceUrl,
      productName
    );

    // 2. Strict image validation (format, size, magic bytes, security, sha256)
    const validation = await validateImageBuffer(imageBuffer);
    if (!validation.isValid || !validation.width || !validation.height) {
      throw new Error(validation.error || 'Yaroqsiz rasm formati');
    }

    // 3. Generate optimized WebP versions with sharp
    const prefix = imageIndex === 0 ? 'main' : `candidate_${imageIndex}`;
    const mainFileName = `${prefix}.webp`;
    const mediumFileName = `${prefix}_med.webp`;
    const thumbFileName = `${prefix}_thumb.webp`;

    const mainPath = path.join(targetDir, mainFileName);
    const mediumPath = path.join(targetDir, mediumFileName);
    const thumbPath = path.join(targetDir, thumbFileName);

    // Main WebP (max 1200x1200, preserves aspect ratio with crisp rendering)
    await sharp(imageBuffer)
      .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85, effort: 4 })
      .toFile(mainPath);

    // Medium WebP (max 400x400)
    await sharp(imageBuffer)
      .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80, effort: 4 })
      .toFile(mediumPath);

    // Thumbnail WebP (max 160x160)
    await sharp(imageBuffer)
      .resize(160, 160, { fit: 'cover', position: 'center' })
      .webp({ quality: 75, effort: 3 })
      .toFile(thumbPath);

    const stats = fs.statSync(mainPath);

    return {
      productId,
      mainUrl: `/api/uploads/products/${safeProductId}/${mainFileName}?t=${Date.now()}`,
      mediumUrl: `/api/uploads/products/${safeProductId}/${mediumFileName}?t=${Date.now()}`,
      thumbUrl: `/api/uploads/products/${safeProductId}/${thumbFileName}?t=${Date.now()}`,
      storageKey: `products/${safeProductId}/${mainFileName}`,
      sourceUrl: effectiveUrl,
      sourceDomain: domain,
      fileSize: stats.size,
      width: validation.width,
      height: validation.height,
      format: 'webp',
      sha256: validation.sha256 || '',
    };
  }

  /**
   * Stores an image with automatic candidate fallback:
   * If candidate 1 fails download/validation, automatically tries candidate 2, 3, etc.
   */
  public async storeProductImageWithFallback(
    productId: string,
    candidates: Array<{ imageUrl: string; title?: string }>,
    productName?: string
  ): Promise<StoredImageDetails> {
    if (!candidates || candidates.length === 0) {
      throw new Error('Biriktirish uchun nomzod rasmlar mavjud emas');
    }

    let lastError: Error | null = null;
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      if (!candidate.imageUrl) continue;

      try {
        const res = await this.storeProductImage(productId, candidate.imageUrl, 0, productName || candidate.title);
        return res;
      } catch (err: any) {
        lastError = err;
        console.warn(
          `[Image Storage Candidate ${i + 1}/${candidates.length} Failed] ${candidate.imageUrl.slice(0, 80)}:`,
          err.message
        );
        // Continue to next candidate
      }
    }

    throw new Error(
      lastError?.message || 'Topilgan rasmlarning hech birini yuklab bo‘lmadi. Qayta qidirib ko‘ring.'
    );
  }

  /**
   * Checks if an optimized image already exists on disk
   */
  public hasLocalImage(productId: string): boolean {
    const safeProductId = productId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const mainPath = path.join(PRODUCTS_IMAGE_DIR, safeProductId, 'main.webp');
    return fs.existsSync(mainPath);
  }
}

export const imageStorageService = new ImageStorageService();
