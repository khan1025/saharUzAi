import crypto from 'crypto';
import sharp from 'sharp';
import { ImageValidationOutcome } from './types';

const MIN_FILE_SIZE = 4 * 1024; // 4 KB
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const MIN_DIMENSION = 200; // 200px minimum dimension

export interface ExtendedImageValidationOutcome extends ImageValidationOutcome {
  sha256?: string;
  isHighResolution?: boolean;
}

/**
 * Validates image buffer by magic bytes, size, security scan, decodability, and computes SHA-256 hash.
 */
export async function validateImageBuffer(buffer: Buffer): Promise<ExtendedImageValidationOutcome> {
  if (!buffer || buffer.length === 0) {
    return { isValid: false, error: 'Fayl bo‘sh yoki mavjud emas' };
  }

  if (buffer.length < MIN_FILE_SIZE) {
    return {
      isValid: false,
      error: `Rasm hajmi juda kichik (${Math.round(buffer.length / 1024)} KB). Kamida 4 KB bo‘lishi kerak.`,
    };
  }

  if (buffer.length > MAX_FILE_SIZE) {
    return {
      isValid: false,
      error: `Rasm hajmi juda katta (${Math.round(buffer.length / (1024 * 1024))} MB). Maksimal 10 MB ruxsat etiladi.`,
    };
  }

  // 1. Text/HTML inspection: prevent HTML/SVG injection or web page disguised as image
  const textPrefix = buffer.slice(0, 1024).toString('utf-8').toLowerCase();
  if (
    textPrefix.includes('<!doctype html') ||
    textPrefix.includes('<html') ||
    textPrefix.includes('<head') ||
    textPrefix.includes('<body') ||
    textPrefix.includes('<script') ||
    textPrefix.includes('<?xml')
  ) {
    return { isValid: false, error: 'HTML yoki xavfli matnli fayl rasm sifatida qabul qilinmaydi.' };
  }

  // 2. Decode with Sharp to verify image integrity, format, and dimensions
  try {
    const metadata = await sharp(buffer).metadata();
    if (!metadata.width || !metadata.height || !metadata.format) {
      return { isValid: false, error: 'Rasm o‘lchamlari yoki formatini aniqlab bo‘lmadi.' };
    }

    const allowedFormats = ['jpeg', 'png', 'webp', 'avif', 'jpg', 'heif'];
    if (!allowedFormats.includes(metadata.format.toLowerCase())) {
      return {
        isValid: false,
        error: `Faqat JPEG, PNG yoki WebP formatdagi rasmlar qabul qilinadi (${metadata.format} berildi).`,
      };
    }

    const minLongSide = 250;
    const minShortSide = 80;
    const maxDim = Math.max(metadata.width, metadata.height);
    const minDim = Math.min(metadata.width, metadata.height);

    if (maxDim < minLongSide || minDim < minShortSide || (metadata.width * metadata.height < 30000)) {
      return {
        isValid: false,
        error: `Rasm o‘lchami juda past (${metadata.width}x${metadata.height}). Tovar rasmi kamida ${minLongSide}px bo‘lishi kerak.`,
      };
    }

    // 3. Compute SHA-256 hash for duplicate protection (Requirement 12)
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    return {
      isValid: true,
      mimeType: `image/${metadata.format}`,
      format: metadata.format,
      width: metadata.width,
      height: metadata.height,
      fileSize: buffer.length,
      sha256,
      isHighResolution: metadata.width >= 800 && metadata.height >= 800,
    };
  } catch (err: any) {
    return {
      isValid: false,
      error: `Rasm fayli buzilgan yoki ochib bo‘lmadi: ${err.message || 'Corrupted file'}`,
    };
  }
}
