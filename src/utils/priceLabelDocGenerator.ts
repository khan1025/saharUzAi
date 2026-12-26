/**
 * ============================================================================
 * SAHAR.UZ — UNIFIED 58 × 40 MM PRICE LABEL SYSTEM
 * Single Source of Truth for:
 * 1. Mini App Preview
 * 2. PDF Document Export (exact 58 × 40 mm page size)
 * 3. Telegram "Uzatish" / Native iOS Share Sheet
 * 4. Xprinter XP-365B Label Media Printing
 * ============================================================================
 */

import { Product, PriceLabelSize } from '../types';
import {
  calculateUnitPrice,
  validateEan13,
  detectBarcodeType,
  generateEan13Modules,
  generateCode128Modules,
} from './barcodeGenerator';
import { formatTashkentDateTime } from './tashkentDate';

/**
 * Single Data Model for All Price Label Outputs
 */
export interface PriceLabelData {
  productId: string;
  productName: string;
  brand?: string;
  variant?: string;
  unit: string;
  weightVolume?: string;
  price: number;
  oldPrice?: number;
  isPromo: boolean;
  sku?: string;
  barcode?: string;
  barcodeDisplay?: string;
  storeName: string;
  storeCode: string;
  date: string;
  unitPrice?: string;
}

export interface LabelDocOptions {
  size?: PriceLabelSize;
  language?: 'uz' | 'ru';
  copies?: Record<string, number> | number;
  format?: 'pdf' | 'png';
  storeCode?: string;
  date?: string;
}

/**
 * Cyrillic to Latin transliteration & filename sanitizer
 * Prevents WebKit / iOS Share Sheet SyntaxError:
 * "The string did not match the expected pattern."
 */
export function sanitizeSafeFilename(name: string, fallback = 'Azelit'): string {
  const cyrillicMap: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh',
    з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
    п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts',
    ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu',
    я: 'ya', ғ: 'g', қ: 'q', ҳ: 'h', ў: 'o',
    А: 'A', Б: 'B', В: 'V', Г: 'G', Д: 'D', Е: 'E', Ё: 'Yo', Zh: 'Zh',
    З: 'Z', И: 'I', Й: 'Y', К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O',
    П: 'P', Р: 'R', С: 'S', Т: 'T', У: 'U', Ф: 'F', Х: 'Kh', Ц: 'Ts',
    Ч: 'Ch', Ш: 'Sh', Щ: 'Shch', Ъ: '', Ы: 'Y', Ь: '', Э: 'E', Ю: 'Yu',
    Я: 'Ya', Ғ: 'G', Қ: 'Q', Ҳ: 'H', Ў: 'O',
  };

  let transliterated = '';
  for (const char of name || '') {
    transliterated += cyrillicMap[char] !== undefined ? cyrillicMap[char] : char;
  }

  // Strip all non-ASCII-alphanumeric chars and collapse underscores
  let clean = transliterated
    .replace(/[^a-zA-Z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  if (!clean || clean.length === 0) {
    clean = fallback;
  }
  return clean.slice(0, 24);
}

/**
 * Extracts PriceLabelData from Product Master (Single Source of Truth)
 */
export function extractPriceLabelData(
  product: Product,
  language: 'uz' | 'ru' = 'uz',
  options?: { storeCode?: string; date?: string }
): PriceLabelData {
  const productName =
    language === 'ru'
      ? product.name_ru || product.name_uz || (product as any).name || 'Mahsulot'
      : product.name_uz || product.name_ru || (product as any).name || 'Mahsulot';

  const brand = product.brand ? product.brand.trim() : undefined;
  const price = product.price || 0;
  const oldPrice = product.old_price || (product as any).oldPrice;
  const isPromo = Boolean(oldPrice && oldPrice > price);
  const sku = product.sku || (product as any).sku;
  const rawBarcode = product.barcode ? String(product.barcode).trim() : undefined;
  const weightVolume = product.weight_volume || (product as any).weightVolume;
  const unit = product.unit || (product as any).unit || '1 dona';
  const unitInfo = calculateUnitPrice(price, weightVolume, unit);

  // Format barcode digits cleanly for human-readable display underneath
  let barcodeDisplay = rawBarcode;
  if (rawBarcode) {
    const val = validateEan13(rawBarcode);
    if (val.isValid || val.isCorrected) {
      barcodeDisplay = val.formatted;
    }
  }

  const storeCode = options?.storeCode || 'DO‘KON #01';
  const date = options?.date || formatTashkentDateTime(new Date(), { dateOnly: true });

  return {
    productId: product.id,
    productName,
    brand,
    variant: product.variant_name || (product as any).variantName,
    unit,
    weightVolume,
    price,
    oldPrice: isPromo ? oldPrice : undefined,
    isPromo,
    sku,
    barcode: rawBarcode,
    barcodeDisplay,
    storeName: 'SAHAR.UZ SUPERMARKET',
    storeCode,
    date,
    unitPrice: unitInfo?.unitPriceText,
  };
}

/**
 * EXACT PHYSICAL DIMENSIONS: 58 mm × 40 mm
 * Standard conversion: 1 mm = 2.834645669 pt
 * 58 mm = 164.41 pt
 * 40 mm = 113.39 pt
 * Scale 8 px/mm (~203 DPI standard thermal label resolution)
 */
export function getLabelDimensions(size: PriceLabelSize = '58x40mm'): {
  widthMm: number;
  heightMm: number;
  widthPt: number;
  heightPt: number;
  canvasWidthPx: number;
  canvasHeightPx: number;
} {
  // Physical size strictly 58 mm x 40 mm
  let widthMm = 58;
  let heightMm = 40;

  if (size === '70x40mm') {
    widthMm = 70;
    heightMm = 40;
  } else if (size === '80mm') {
    widthMm = 80;
    heightMm = 50;
  } else if (size === '58mm') {
    widthMm = 58;
    heightMm = 40;
  }

  const widthPt = Math.round(widthMm * 2.834645669 * 100) / 100;
  const heightPt = Math.round(heightMm * 2.834645669 * 100) / 100;

  const scale = 8;
  const canvasWidthPx = Math.round(widthMm * scale);
  const canvasHeightPx = Math.round(heightMm * scale);

  return { widthMm, heightMm, widthPt, heightPt, canvasWidthPx, canvasHeightPx };
}

/**
 * Real Barcode Renderer on Canvas using GS1 EAN-13 and Code-128 Boolean Modules
 */
function drawRealBarcodeOnCanvas(
  ctx: CanvasRenderingContext2D,
  code: string,
  centerX: number,
  y: number,
  availableWidth: number,
  height: number
): void {
  const resolvedType = detectBarcodeType(code);
  let modules: boolean[] | null = null;
  if (resolvedType === 'EAN13') {
    modules = generateEan13Modules(code);
  }
  if (!modules || modules.length === 0) {
    modules = generateCode128Modules(code);
  }
  if (!modules || modules.length === 0) return;

  const totalModules = modules.length;
  // Module width scaled to available width (scanner-friendly, ~2.8 - 3.4 px/module)
  const moduleWidth = Math.max(2.0, Math.min(3.4, (availableWidth * 0.82) / totalModules));
  const totalBarcodeWidth = totalModules * moduleWidth;
  const startX = centerX - totalBarcodeWidth / 2;

  ctx.fillStyle = '#000000';
  for (let i = 0; i < totalModules; i++) {
    if (modules[i]) {
      ctx.fillRect(Math.round(startX + i * moduleWidth), y, Math.ceil(moduleWidth), height);
    }
  }
}

/**
 * Canvas word wrapping helper
 */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (let i = 0; i < words.length; i++) {
    const testLine = currentLine ? `${currentLine} ${words[i]}` : words[i];
    const metrics = ctx.measureText(testLine);

    if (metrics.width > maxWidth && i > 0) {
      lines.push(currentLine);
      currentLine = words[i];
      if (lines.length === maxLines - 1) {
        // Last line: append rest or truncate
        const rest = words.slice(i).join(' ');
        let truncated = rest;
        while (truncated.length > 3 && ctx.measureText(truncated + '...').width > maxWidth) {
          truncated = truncated.slice(0, -1);
        }
        lines.push(truncated + '...');
        return lines;
      }
    } else {
      currentLine = testLine;
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines.slice(0, maxLines);
}

/**
 * Draws the Single Source of Truth Price Label onto HTML5 Canvas (58 × 40 mm)
 */
export function drawPriceLabelOnCanvas(
  canvas: HTMLCanvasElement,
  item: Product | PriceLabelData,
  size: PriceLabelSize = '58x40mm',
  language: 'uz' | 'ru' = 'uz'
): void {
  // Normalize input to PriceLabelData
  const data: PriceLabelData =
    'productId' in item
      ? (item as PriceLabelData)
      : extractPriceLabelData(item as Product, language);

  const { canvasWidthPx: W, canvasHeightPx: H } = getLabelDimensions(size);
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Crisp white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Outer border with subtle rounded card contour (matches Live Preview)
  ctx.strokeStyle = '#D4D4D8'; // zinc-300
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const r = 12;
  ctx.moveTo(4 + r, 4);
  ctx.lineTo(W - 4 - r, 4);
  ctx.quadraticCurveTo(W - 4, 4, W - 4, 4 + r);
  ctx.lineTo(W - 4, H - 4 - r);
  ctx.quadraticCurveTo(W - 4, H - 4, W - 4 - r, H - 4);
  ctx.lineTo(4 + r, H - 4);
  ctx.quadraticCurveTo(4, H - 4, 4, H - 4 - r);
  ctx.lineTo(4, 4 + r);
  ctx.quadraticCurveTo(4, 4, 4 + r, 4);
  ctx.closePath();
  ctx.stroke();

  const padX = 16;

  // 2. HEADER: [SAHAR] Badge + Store Name + [AKSIYA] Badge
  // SAHAR black pill
  const pillX = padX;
  const pillY = 12;
  const pillW = 46;
  const pillH = 18;
  const pillR = 4;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.moveTo(pillX + pillR, pillY);
  ctx.lineTo(pillX + pillW - pillR, pillY);
  ctx.quadraticCurveTo(pillX + pillW, pillY, pillX + pillW, pillY + pillR);
  ctx.lineTo(pillX + pillW, pillY + pillH - pillR);
  ctx.quadraticCurveTo(pillX + pillW, pillY + pillH, pillX + pillW - pillR, pillY + pillH);
  ctx.lineTo(pillX + pillR, pillY + pillH);
  ctx.quadraticCurveTo(pillX, pillY + pillH, pillX, pillY + pillH - pillR);
  ctx.lineTo(pillX, pillY + pillR);
  ctx.quadraticCurveTo(pillX, pillY, pillX + pillR, pillY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SAHAR', pillX + pillW / 2, pillY + 13);

  // Store Name
  ctx.fillStyle = '#000000';
  ctx.font = '900 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(data.storeName || 'SAHAR.UZ SUPERMARKET', pillX + pillW + 8, pillY + 13);

  // Promo Badge (if promo)
  if (data.isPromo) {
    const promoW = 54;
    const promoH = 18;
    const promoX = W - padX - promoW;
    const promoY = pillY;
    ctx.fillStyle = '#DC2626'; // red-600
    ctx.beginPath();
    ctx.moveTo(promoX + pillR, promoY);
    ctx.lineTo(promoX + promoW - pillR, promoY);
    ctx.quadraticCurveTo(promoX + promoW, promoY, promoX + promoW, promoY + pillR);
    ctx.lineTo(promoX + promoW, promoY + promoH - pillR);
    ctx.quadraticCurveTo(promoX + promoW, promoY + promoH, promoX + promoW - pillR, promoY + promoH);
    ctx.lineTo(promoX + pillR, promoY + promoH);
    ctx.quadraticCurveTo(promoX, promoY + promoH, promoX, promoY + promoH - pillR);
    ctx.lineTo(promoX, promoY + pillR);
    ctx.quadraticCurveTo(promoX, promoY, promoX + pillR, promoY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AKSIYA', promoX + promoW / 2, promoY + 13);
    ctx.textAlign = 'left';
  }

  // Header Divider Line (2px black)
  const headerLineY = 36;
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, headerLineY);
  ctx.lineTo(W - padX, headerLineY);
  ctx.stroke();

  // 3. PRODUCT NAME & BRAND/UNIT (Wrapped, max 2 lines, no overflow)
  ctx.fillStyle = '#000000';
  ctx.font = '900 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const nameLines = wrapText(ctx, data.productName, W - padX * 2, 2);
  let nameY = 53;
  for (const line of nameLines) {
    ctx.fillText(line, padX, nameY);
    nameY += 16;
  }

  // Subline: Unit + Brand
  const sublineY = 88;
  ctx.fillStyle = '#52525B'; // zinc-600
  ctx.font = '600 10px -apple-system, BlinkMacSystemFont, sans-serif';
  const unitText = data.unit || data.weightVolume || '1 dona';
  ctx.fillText(unitText, padX, sublineY);

  if (data.brand) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#18181B'; // zinc-900
    ctx.font = '900 10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(data.brand.toUpperCase(), W - padX, sublineY);
    ctx.textAlign = 'left';
  }

  // 4. PRICE SECTION (Rounded card matching Live Preview)
  const priceBoxY = 98;
  const priceBoxH = 58;
  const priceBoxW = W - padX * 2;
  const priceR = 10;

  // Background & border
  ctx.fillStyle = '#F9FAFB'; // zinc-50
  ctx.beginPath();
  ctx.moveTo(padX + priceR, priceBoxY);
  ctx.lineTo(padX + priceBoxW - priceR, priceBoxY);
  ctx.quadraticCurveTo(padX + priceBoxW, priceBoxY, padX + priceBoxW, priceBoxY + priceR);
  ctx.lineTo(padX + priceBoxW, priceBoxY + priceBoxH - priceR);
  ctx.quadraticCurveTo(padX + priceBoxW, priceBoxY + priceBoxH, padX + priceBoxW - priceR, priceBoxY + priceBoxH);
  ctx.lineTo(padX + priceR, priceBoxY + priceBoxH);
  ctx.quadraticCurveTo(padX, priceBoxY + priceBoxH, padX, priceBoxY + priceBoxH - priceR);
  ctx.lineTo(padX, priceBoxY + priceR);
  ctx.quadraticCurveTo(padX, priceBoxY, padX + priceR, priceBoxY);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#E5E7EB'; // zinc-200
  ctx.lineWidth = 1;
  ctx.stroke();

  if (data.isPromo && data.oldPrice) {
    // Top row: strike-through old price + AKSIYA tag
    const oldPriceText = `${data.oldPrice.toLocaleString('uz-UZ')} so‘m`;
    ctx.fillStyle = '#9CA3AF'; // zinc-400
    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(oldPriceText, padX + 12, priceBoxY + 17);

    const oldW = ctx.measureText(oldPriceText).width;
    ctx.strokeStyle = '#DC2626'; // red-600
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX + 12, priceBoxY + 13);
    ctx.lineTo(padX + 12 + oldW, priceBoxY + 13);
    ctx.stroke();

    // AKSIYA tag pill next to old price
    const tagX = padX + 12 + oldW + 8;
    const tagY = priceBoxY + 6;
    const tagW = 44;
    const tagH = 14;
    ctx.fillStyle = '#FEE2E2'; // red-100
    ctx.beginPath();
    ctx.moveTo(tagX + 3, tagY);
    ctx.lineTo(tagX + tagW - 3, tagY);
    ctx.quadraticCurveTo(tagX + tagW, tagY, tagX + tagW, tagY + 3);
    ctx.lineTo(tagX + tagW, tagY + tagH - 3);
    ctx.quadraticCurveTo(tagX + tagW, tagY + tagH, tagX + tagW - 3, tagY + tagH);
    ctx.lineTo(tagX + 3, tagY + tagH);
    ctx.quadraticCurveTo(tagX, tagY + tagH, tagX, tagY + tagH - 3);
    ctx.lineTo(tagX, tagY + 3);
    ctx.quadraticCurveTo(tagX, tagY, tagX + 3, tagY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#DC2626'; // red-600
    ctx.font = '900 8.5px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AKSIYA', tagX + tagW / 2, tagY + 10.5);
    ctx.textAlign = 'left';

    // Main row: Huge sale price
    ctx.fillStyle = '#000000';
    ctx.font = '900 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`${data.price.toLocaleString('uz-UZ')} so‘m`, padX + 12, priceBoxY + 44);
  } else {
    // Regular price: Huge centered price
    ctx.fillStyle = '#000000';
    ctx.font = '900 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${data.price.toLocaleString('uz-UZ')} so‘m`, W / 2, priceBoxY + 38);
    ctx.textAlign = 'left';
  }

  // 5. BARCODE & DIGITS (Scanner-grade height & proportion)
  const barcodeY = 168;
  if (data.barcode) {
    const barcodeH = 46;
    drawRealBarcodeOnCanvas(ctx, data.barcode, W / 2, barcodeY, W - padX * 2, barcodeH);

    ctx.fillStyle = '#000000';
    ctx.font = '700 12px "SFMono-Regular", Consolas, "Liberation Mono", Menlo, Courier, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(data.barcodeDisplay || data.barcode, W / 2, barcodeY + barcodeH + 16);
    ctx.textAlign = 'left';
  } else if (data.sku) {
    const skuBoxY = 176;
    const skuBoxH = 26;
    const skuBoxW = 180;
    const skuBoxX = W / 2 - skuBoxW / 2;
    ctx.fillStyle = '#F4F4F5'; // zinc-100
    ctx.beginPath();
    ctx.moveTo(skuBoxX + 6, skuBoxY);
    ctx.lineTo(skuBoxX + skuBoxW - 6, skuBoxY);
    ctx.quadraticCurveTo(skuBoxX + skuBoxW, skuBoxY, skuBoxX + skuBoxW, skuBoxY + 6);
    ctx.lineTo(skuBoxX + skuBoxW, skuBoxY + skuBoxH - 6);
    ctx.quadraticCurveTo(skuBoxX + skuBoxW, skuBoxY + skuBoxH, skuBoxX + skuBoxW - 6, skuBoxY + skuBoxH);
    ctx.lineTo(skuBoxX + 6, skuBoxY + skuBoxH);
    ctx.quadraticCurveTo(skuBoxX, skuBoxY + skuBoxH, skuBoxX, skuBoxY + skuBoxH - 6);
    ctx.lineTo(skuBoxX, skuBoxY + 6);
    ctx.quadraticCurveTo(skuBoxX, skuBoxY, skuBoxX + 6, skuBoxY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#52525B'; // zinc-600
    ctx.font = '700 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`SKU: ${data.sku}`, W / 2, skuBoxY + 17);
    ctx.textAlign = 'left';
  }

  // 6. FOOTER: STORE CODE & DATE
  const footerLineY = 276;
  ctx.strokeStyle = '#E5E7EB'; // zinc-200
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, footerLineY);
  ctx.lineTo(W - padX, footerLineY);
  ctx.stroke();

  const footerTextY = 296;
  ctx.fillStyle = '#71717A'; // zinc-500
  ctx.font = '600 10px "SFMono-Regular", Consolas, Menlo, monospace';
  ctx.fillText(data.storeCode || 'DO‘KON #01', padX, footerTextY);

  ctx.textAlign = 'right';
  ctx.fillText(data.date || '06/10/2026', W - padX, footerTextY);
  ctx.textAlign = 'left';
}

/**
 * Converts a canvas element to JPEG byte buffer
 */
function canvasToJpegData(canvas: HTMLCanvasElement, quality = 0.92): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return reject(new Error('Canvas blob yaratib bo‘lmadi'));
        const arrayBuf = await blob.arrayBuffer();
        resolve(new Uint8Array(arrayBuf));
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Builds valid PDF 1.4 binary Blob from multiple canvases (exact 58 × 40 mm page size)
 */
export async function buildPdfBlobFromCanvases(
  canvases: HTMLCanvasElement[],
  size: PriceLabelSize = '58x40mm'
): Promise<Blob> {
  const { widthPt, heightPt } = getLabelDimensions(size);

  const pageImages: Array<{ bytes: Uint8Array; width: number; height: number }> = [];
  for (const c of canvases) {
    const bytes = await canvasToJpegData(c, 0.92);
    pageImages.push({ bytes, width: c.width, height: c.height });
  }

  // Build standard PDF 1.4 structure
  const pdfParts: Array<string | Uint8Array> = [];
  const offsets: number[] = [];
  let currentOffset = 0;

  function writeString(str: string) {
    pdfParts.push(str);
    currentOffset += new TextEncoder().encode(str).length;
  }

  function writeBytes(bytes: Uint8Array) {
    pdfParts.push(bytes);
    currentOffset += bytes.length;
  }

  function markObj() {
    offsets.push(currentOffset);
  }

  // Header
  writeString('%PDF-1.4\r\n%\xE2\xE3\xCF\xD3\r\n');

  // 1 0 obj: Catalog
  markObj();
  writeString('1 0 obj\r\n<< /Type /Catalog /Pages 2 0 R >>\r\nendobj\r\n');

  // 2 0 obj: Pages
  const pageCount = pageImages.length;
  const pageObjIds: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjIds.push(3 + i * 3);
  }

  markObj();
  writeString(
    `2 0 obj\r\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>\r\nendobj\r\n`
  );

  // Each page triplet: Page, Image XObject, Content stream
  for (let i = 0; i < pageCount; i++) {
    const pageObjId = 3 + i * 3;
    const imageObjId = 4 + i * 3;
    const contentObjId = 5 + i * 3;
    const img = pageImages[i];

    // Page object (MediaBox: [0 0 164.41 113.39] for 58x40mm)
    markObj();
    writeString(
      `${pageObjId} 0 obj\r\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt} ${heightPt}] /Resources << /XObject << /Im0 ${imageObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\r\nendobj\r\n`
    );

    // Image object (DCTDecode JPEG stream)
    markObj();
    writeString(
      `${imageObjId} 0 obj\r\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\r\nstream\r\n`
    );
    writeBytes(img.bytes);
    writeString('\r\nendstream\r\nendobj\r\n');

    // Content stream (Place image scaled to exact widthPt x heightPt)
    const content = `q\r\n${widthPt} 0 0 ${heightPt} 0 0 cm\r\n/Im0 Do\r\nQ\r\n`;
    markObj();
    writeString(
      `${contentObjId} 0 obj\r\n<< /Length ${content.length} >>\r\nstream\r\n${content}endstream\r\nendobj\r\n`
    );
  }

  // Cross-reference table (xref)
  const startXref = currentOffset;
  const totalObjs = 3 + pageCount * 3;
  writeString(`xref\r\n0 ${totalObjs}\r\n0000000000 65535 f \r\n`);
  for (let i = 0; i < offsets.length; i++) {
    const offStr = String(offsets[i]).padStart(10, '0');
    writeString(`${offStr} 00000 n \r\n`);
  }

  // Trailer
  writeString(
    `trailer\r\n<< /Size ${totalObjs} /Root 1 0 R >>\r\nstartxref\r\n${startXref}\r\n%%EOF\r\n`
  );

  return new Blob(pdfParts, { type: 'application/pdf' });
}

/**
 * Generates ready-to-share PDF Blob for given products & copy counts (58 × 40 mm)
 */
export async function generatePriceLabelPdfBlob(
  products: Product[],
  options?: LabelDocOptions
): Promise<Blob> {
  const size = options?.size || '58x40mm';
  const language = options?.language || 'uz';
  const copiesOpt = options?.copies;

  const canvases: HTMLCanvasElement[] = [];

  for (const prod of products) {
    let count = 1;
    if (typeof copiesOpt === 'number') {
      count = Math.max(1, Math.min(100, copiesOpt));
    } else if (copiesOpt && typeof copiesOpt[prod.id] === 'number') {
      count = Math.max(1, Math.min(100, copiesOpt[prod.id]));
    }

    const data = extractPriceLabelData(prod, language, {
      storeCode: options?.storeCode,
      date: options?.date,
    });

    for (let c = 0; c < count; c++) {
      const canvas = document.createElement('canvas');
      drawPriceLabelOnCanvas(canvas, data, size, language);
      canvases.push(canvas);
    }
  }

  if (canvases.length === 0) {
    const emptyCanvas = document.createElement('canvas');
    emptyCanvas.width = 464;
    emptyCanvas.height = 320;
    canvases.push(emptyCanvas);
  }

  return buildPdfBlobFromCanvases(canvases, size);
}

/**
 * Generates single high-res PNG Blob for image sharing
 */
export async function generatePriceLabelPngBlob(
  product: Product,
  options?: LabelDocOptions
): Promise<Blob> {
  const size = options?.size || '58x40mm';
  const language = options?.language || 'uz';

  const data = extractPriceLabelData(product, language, {
    storeCode: options?.storeCode,
    date: options?.date,
  });

  const canvas = document.createElement('canvas');
  drawPriceLabelOnCanvas(canvas, data, size, language);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG rasm yaratib bo‘lmadi'));
      },
      'image/png'
    );
  });
}

/**
 * Native iOS / Universal Share Sheet Executor (Uzatish)
 * Fixes "The string did not match the expected pattern." root cause:
 * 1. Strictly ASCII sanitized filename (no Cyrillic, no spaces, no invalid symbols)
 * 2. Clean ASCII title and text (no curly apostrophes)
 * 3. Never passes undefined/empty url
 * 4. Fallback safe against iOS WKWebView blob download restrictions
 */
export async function sharePriceLabelFile(
  products: Product[],
  options?: LabelDocOptions
): Promise<{
  success: boolean;
  method: 'native_share' | 'download' | 'preview_open';
  fileType: 'pdf' | 'png';
  fileName: string;
  error?: string;
}> {
  const size = options?.size || '58x40mm';
  const format = options?.format || 'pdf';

  const rawProdName =
    products[0]?.name_uz || products[0]?.name_ru || (products[0] as any)?.name || 'Azelit';
  const safeName = sanitizeSafeFilename(rawProdName, 'Azelit');

  let file: File;
  let fileType: 'pdf' | 'png' = format;

  try {
    if (format === 'png' && products.length === 1) {
      const pngBlob = await generatePriceLabelPngBlob(products[0], options);
      const fileName = `SAHAR_UZ_${safeName}_58x40mm.png`;
      file = new File([pngBlob], fileName, {
        type: 'image/png',
        lastModified: Date.now(),
      });
      fileType = 'png';
    } else {
      const pdfBlob = await generatePriceLabelPdfBlob(products, options);
      const fileName = `SAHAR_UZ_${safeName}_58x40mm.pdf`;
      file = new File([pdfBlob], fileName, {
        type: 'application/pdf',
        lastModified: Date.now(),
      });
      fileType = 'pdf';
    }
  } catch (genErr: any) {
    console.error('[PriceLabelShare] File generation failed:', genErr);
    return {
      success: false,
      method: 'native_share',
      fileType: 'pdf',
      fileName: `SAHAR_UZ_${safeName}_58x40mm.pdf`,
      error: 'Faylni yaratishda xatolik yuz berdi. Qayta urinib ko‘ring.',
    };
  }

  // 1. Attempt Native Web Share API with Files support
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof (navigator as any).canShare === 'function'
  ) {
    try {
      const canShare = (navigator as any).canShare({ files: [file] });

      if (canShare) {
        // Strictly ASCII title & text to prevent WebKit regex pattern mismatch
        await navigator.share({
          files: [file],
          title: 'SAHAR.UZ Narx Yorligi',
          text: `SAHAR.UZ Narx Yorligi (58x40mm)`,
        });

        return {
          success: true,
          method: 'native_share',
          fileType,
          fileName: file.name,
        };
      }
    } catch (shareErr: any) {
      // Benign user cancellation in iOS share sheet
      if (shareErr.name === 'AbortError') {
        return {
          success: true,
          method: 'native_share',
          fileType,
          fileName: file.name,
        };
      }
      console.warn('[PriceLabelShare] navigator.share error:', shareErr);
      // Fall through to safe fallback
    }
  }

  // 2. Safe Fallback (prevents iOS WKWebView "The string did not match the expected pattern.")
  const isIos =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  try {
    const blobUrl = URL.createObjectURL(file);

    if (isIos) {
      // In iOS WKWebView, clicking <a download blob:...> causes
      // "The string did not match the expected pattern."
      // Instead, open safe preview window or notify user
      window.open(blobUrl, '_blank');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);

      return {
        success: true,
        method: 'preview_open',
        fileType,
        fileName: file.name,
      };
    }

    // Standard Desktop / Android browser download
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

    return {
      success: true,
      method: 'download',
      fileType,
      fileName: file.name,
    };
  } catch (fallbackErr: any) {
    console.error('[PriceLabelShare] Fallback download failed:', fallbackErr);
    return {
      success: false,
      method: 'download',
      fileType,
      fileName: file.name,
      error: 'Faylni ulashishda xatolik yuz berdi. Qayta urinib ko‘ring.',
    };
  }
}
