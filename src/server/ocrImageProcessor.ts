import sharp from 'sharp';

export interface ProcessedOcrImage {
  buffer: Buffer;
  base64Clean: string;
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  originalSizeKb: number;
  processedSizeKb: number;
  format: string;
  isHeic: boolean;
}

/**
 * Server-side high-precision image pre-processing for Waybill / Invoice OCR:
 * - Detects true file format (JPEG, PNG, HEIC/HEIF, WEBP, TIFF)
 * - Converts iPhone HEIC/HEIF to crisp JPEG
 * - Auto-orients EXIF (crucial for mobile camera uploads)
 * - Enhances contrast, removes noise, and sharpens table text/numbers
 * - Resizes overly large sensor photos to optimal OCR resolution (max 2200px)
 */
export async function processImageForOcr(inputBuffer: Buffer, declaredMimeType?: string): Promise<ProcessedOcrImage> {
  const originalSizeKb = Math.round(inputBuffer.length / 1024);

  // Detect image metadata using Sharp
  let imageInstance = sharp(inputBuffer, { failOn: 'none' });
  const metadata = await imageInstance.metadata();
  const format = (metadata.format || '').toLowerCase();
  const isHeic = format === 'heif' || format === 'heic' || declaredMimeType?.includes('heic') || declaredMimeType?.includes('heif');

  // Auto-rotate according to EXIF orientation
  imageInstance = imageInstance.rotate();

  const originalWidth = metadata.width || 1800;
  const originalHeight = metadata.height || 1800;
  const maxDimension = 2200;

  // Scale down if image is excessively large, preserving full aspect ratio
  if (originalWidth > maxDimension || originalHeight > maxDimension) {
    if (originalWidth >= originalHeight) {
      imageInstance = imageInstance.resize({ width: maxDimension, withoutEnlargement: true, fit: 'inside' });
    } else {
      imageInstance = imageInstance.resize({ height: maxDimension, withoutEnlargement: true, fit: 'inside' });
    }
  }

  // Optimize for document readability:
  // 1. Moderate contrast normalization (improves dim lighting or yellow table paper)
  // 2. Subtle unsharp mask sharpening (makes small Cyrillic letters and digits distinct)
  imageInstance = imageInstance
    .normalize()
    .sharpen({
      sigma: 1.0,
      m1: 0.5,
      m2: 2.0,
    });

  // Output as high-clarity JPEG (90% quality ensures no table compression artifacts)
  const outputBuffer = await imageInstance
    .jpeg({
      quality: 90,
      mozjpeg: true,
      chromaSubsampling: '4:4:4', // maximum color fidelity for stamps and ink
    })
    .toBuffer();

  const processedMeta = await sharp(outputBuffer).metadata();
  const processedSizeKb = Math.round(outputBuffer.length / 1024);
  const base64Clean = outputBuffer.toString('base64');
  const dataUrl = `data:image/jpeg;base64,${base64Clean}`;

  return {
    buffer: outputBuffer,
    base64Clean,
    dataUrl,
    mimeType: 'image/jpeg',
    width: processedMeta.width || originalWidth,
    height: processedMeta.height || originalHeight,
    originalSizeKb,
    processedSizeKb,
    format: format || 'jpeg',
    isHeic: Boolean(isHeic),
  };
}
