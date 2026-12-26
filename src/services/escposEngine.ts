/**
 * SAHAR.UZ Professional ESC/POS Thermal Printing Engine
 * Supports standard thermal POS printers (Xprinter XP-N160II, XP-C260, XP-58IIH, XP-365B, XP-420B, etc.)
 * Paper Widths: 58mm (32 chars/line) & 80mm (48 chars/line)
 */

import { formatTashkentDateTime } from '../utils/tashkentDate';
import { detectBarcodeType } from '../utils/barcodeGenerator';

export interface ReceiptPrintData {
  receiptNumber: string;
  createdAt: string;
  branch: string;
  branchAddress?: string;
  registerId?: string;
  cashierName: string;
  customerName: string;
  items: Array<{
    productName: string;
    quantity: number;
    price: number;
    total: number;
    weightVolume?: string;
  }>;
  totalAmount: number;
  cashbackRedeemed?: number;
  netPaidAmount: number;
  paymentMethod: string;
  cashbackEarned?: number;
  customerPhone?: string;
}

export interface PriceLabelData {
  productId?: string;
  productName: string;
  brand?: string;
  variant?: string;
  price: number;
  oldPrice?: number;
  originalPrice?: number;
  isPromo?: boolean;
  unitPrice?: string;
  unit?: string;
  weightVolume?: string;
  barcode?: string;
  barcodeType?: 'EAN13' | 'CODE128';
  sku?: string;
  categoryName?: string;
  manufacturer?: string;
  storeName?: string;
  storeCode?: string;
  date?: string;
  copies?: number;
}

export class EscPosBuilder {
  private buffer: number[] = [];
  private lineWidth: number;

  constructor(paperWidth: '58mm' | '80mm' = '80mm') {
    this.lineWidth = paperWidth === '58mm' ? 32 : 48;
    this.init();
  }

  public getWidth(): number {
    return this.lineWidth;
  }

  // 1. Initialize printer (XP-365B continuous paper receipt mode & zero margins)
  public init(): this {
    this.buffer.push(0x1b, 0x40); // ESC @ (Hardware init / reset)
    this.buffer.push(0x1b, 0x53); // ESC S (Standard continuous paper receipt mode)
    this.buffer.push(0x1b, 0x32); // ESC 2 (Standard default line spacing 1/6", no unwanted gaps)
    this.buffer.push(0x1d, 0x4c, 0x00, 0x00); // GS L 0 0 (Left margin = 0, prevents right clipping)
    if (this.lineWidth >= 42) {
      this.buffer.push(0x1d, 0x57, 0x40, 0x02); // GS W 576 dots (Full 80mm printable width)
    }
    // Code table selection (PC866 for Cyrillic/Uzbek)
    this.buffer.push(0x1b, 0x74, 0x11); // ESC t 17 (PC866)
    return this;
  }

  // 2. Alignment
  public alignLeft(): this {
    this.buffer.push(0x1b, 0x61, 0x00); // ESC a 0
    return this;
  }

  public alignCenter(): this {
    this.buffer.push(0x1b, 0x61, 0x01); // ESC a 1
    return this;
  }

  public alignRight(): this {
    this.buffer.push(0x1b, 0x61, 0x02); // ESC a 2
    return this;
  }

  // 3. Text formatting
  public bold(enable: boolean = true): this {
    this.buffer.push(0x1b, 0x45, enable ? 0x01 : 0x00); // ESC E n
    return this;
  }

  public underline(enable: boolean = true): this {
    this.buffer.push(0x1b, 0x2d, enable ? 0x01 : 0x00); // ESC - n
    return this;
  }

  public normal(): this {
    this.buffer.push(0x1d, 0x21, 0x00); // GS ! 0
    this.bold(false);
    this.underline(false);
    return this;
  }

  public doubleHeight(): this {
    this.buffer.push(0x1d, 0x21, 0x01); // GS ! 1
    return this;
  }

  public doubleWidth(): this {
    this.buffer.push(0x1d, 0x21, 0x10); // GS ! 16
    return this;
  }

  public doubleSize(): this {
    this.buffer.push(0x1d, 0x21, 0x11); // GS ! 17 (Double width + height)
    return this;
  }

  public largeSize(): this {
    this.buffer.push(0x1d, 0x21, 0x22); // GS ! 34
    return this;
  }

  // 4. Sanitization & text output
  public text(str: string): this {
    const clean = EscPosBuilder.sanitizeText(str);
    for (let i = 0; i < clean.length; i++) {
      const code = clean.charCodeAt(i);
      if (code < 128) {
        this.buffer.push(code);
      } else {
        // Transliterate or encode safe Cyrillic/Latin characters
        this.buffer.push(...EscPosBuilder.encodeChar(clean[i]));
      }
    }
    return this;
  }

  public textLine(str: string = ''): this {
    this.text(str);
    this.newLine();
    return this;
  }

  public newLine(count: number = 1): this {
    for (let i = 0; i < count; i++) {
      this.buffer.push(0x0a); // LF
    }
    return this;
  }

  public divider(char: string = '-'): this {
    const line = char.repeat(this.lineWidth);
    this.textLine(line);
    return this;
  }

  public doubleDivider(): this {
    return this.divider('=');
  }

  // Two columns justified (Left text .... Right text)
  public row(left: string, right: string): this {
    const cleanLeft = EscPosBuilder.sanitizeText(left);
    const cleanRight = EscPosBuilder.sanitizeText(right);
    const totalSpace = this.lineWidth - cleanLeft.length - cleanRight.length;

    if (totalSpace >= 1) {
      this.textLine(cleanLeft + ' '.repeat(totalSpace) + cleanRight);
    } else {
      // Long line wrapping
      this.textLine(cleanLeft);
      this.alignRight();
      this.textLine(cleanRight);
      this.alignLeft();
    }
    return this;
  }

  // 3-column row (e.g. Qty x Price ... Subtotal)
  public threeColumns(col1: string, col2: string, col3: string): this {
    const w1 = Math.floor(this.lineWidth * 0.45);
    const w2 = Math.floor(this.lineWidth * 0.25);
    const w3 = this.lineWidth - w1 - w2;

    const padRight = (str: string, len: number) => {
      const s = EscPosBuilder.sanitizeText(str);
      return s.length >= len ? s.slice(0, len) : s + ' '.repeat(len - s.length);
    };
    const padLeft = (str: string, len: number) => {
      const s = EscPosBuilder.sanitizeText(str);
      return s.length >= len ? s.slice(0, len) : ' '.repeat(len - s.length) + s;
    };

    this.textLine(padRight(col1, w1) + padRight(col2, w2) + padLeft(col3, w3));
    return this;
  }

  // Barcode Code128 / EAN13
  public barcode(codeStr: string, height: number = 60, width: number = 2): this {
    const safeCode = codeStr.replace(/[^0-9A-Za-z]/g, '') || '47800123456';
    this.alignCenter();
    this.buffer.push(0x1d, 0x68, height); // GS h height
    this.buffer.push(0x1d, 0x77, width); // GS w width (2 = standard)
    this.buffer.push(0x1d, 0x48, 0x02); // GS H 2 (text below barcode)
    this.buffer.push(0x1d, 0x66, 0x00); // GS f 0 (standard font for HRI)

    // Code128 format: GS k 73 len bytes
    this.buffer.push(0x1d, 0x6b, 0x49, safeCode.length);
    for (let i = 0; i < safeCode.length; i++) {
      this.buffer.push(safeCode.charCodeAt(i));
    }
    this.newLine();
    this.alignLeft();
    return this;
  }

  // QR Code
  public qrCode(text: string, size: number = 6): this {
    this.alignCenter();
    const clean = EscPosBuilder.sanitizeText(text);
    const len = clean.length + 3;
    const pL = len % 256;
    const pH = Math.floor(len / 256);

    // Set model
    this.buffer.push(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
    // Set size
    this.buffer.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, size);
    // Set error correction level (L = 48)
    this.buffer.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);
    // Store data
    this.buffer.push(0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30);
    for (let i = 0; i < clean.length; i++) {
      this.buffer.push(clean.charCodeAt(i));
    }
    // Print QR code
    this.buffer.push(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
    this.newLine();
    this.alignLeft();
    return this;
  }

  // Cut paper & feed
  public cut(feedLines: number = 4): this {
    this.newLine(feedLines);
    this.buffer.push(0x1d, 0x56, 0x41, 0x03); // GS V 65 3 (Partial cut with feed)
    return this;
  }

  // Label gap alignment / Form Feed for Xprinter XP-365B / XP-420B
  public formFeed(): this {
    this.buffer.push(0x0c); // FF - Form Feed: advances to next label gap
    return this;
  }

  // Audible Beeper / Cash drawer pulse
  public beep(): this {
    this.buffer.push(0x1b, 0x42, 0x02, 0x02); // ESC B 2 2
    return this;
  }

  public openCashDrawer(): this {
    this.buffer.push(0x1b, 0x70, 0x00, 0x19, 0xfa); // ESC p 0 25 250
    return this;
  }

  // Output raw bytes
  public toUint8Array(): Uint8Array {
    return new Uint8Array(this.buffer);
  }

  public toBase64(): string {
    const bytes = this.toUint8Array();
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    if (typeof btoa !== 'undefined') {
      return btoa(binary);
    }
    return Buffer.from(binary, 'binary').toString('base64');
  }

  // Strip ESC/POS control codes and normalize spaces from untrusted strings
  public static sanitizeText(input: string): string {
    if (!input) return '';
    return input
      .replace(/[\x00-\x09\x0B-\x1F\x7F]/g, ' ')
      .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ') // Non-breaking & unicode spaces to standard ASCII space
      .replace(/[\u2018\u2019\u201C\u201D]/g, "'")
      .trim();
  }

  // UTF-8 / Cyrillic / Uzbek character transliteration/encoding helper for ESC/POS
  public static encodeChar(char: string): number[] {
    const map: Record<string, string> = {
      '\u00A0': ' ',
      '\u202F': ' ',
      'ў': "o'",
      'Ў': "O'",
      'ғ': "g'",
      'Ғ': "G'",
      'қ': 'q',
      'Қ': 'Q',
      'ҳ': 'h',
      'Ҳ': 'H',
      '‘': "'",
      '’': "'",
      '“': '"',
      '”': '"',
      '—': '-',
      '–': '-',
      '…': '...',
      '№': 'No.',
    };
    if (map[char]) {
      return map[char].split('').map((c) => c.charCodeAt(0));
    }
    const code = char.charCodeAt(0);
    return code < 128 ? [code] : [0x20]; // Default to safe space instead of '?' for thermal printers
  }
}

/**
 * GENERATE THERMAL POS RECEIPT ESC/POS COMMAND BUFFER
 */
export function buildReceiptEscPos(
  data: ReceiptPrintData,
  paperWidth: '58mm' | '80mm' = '80mm'
): Uint8Array {
  const p = new EscPosBuilder(paperWidth);

  // 1. Compact Header: [Cart] SAHAR.UZ
  p.alignCenter();
  p.doubleSize();
  p.bold(true);
  p.textLine('[CART] SAHAR.UZ');
  p.normal();
  p.bold(true);
  p.textLine('- Sahardan arzon narxlar! -');
  p.bold(false);
  p.divider();

  // 2. Store & Branch Information
  p.alignLeft();
  p.bold(true);
  p.textLine(data.branch || 'SAHAR.UZ');
  p.bold(false);
  if (data.branchAddress && data.branchAddress.trim()) {
    p.textLine(data.branchAddress.trim());
  } else {
    p.textLine('Chirchiq sh., Sahovat ko‘chasi');
    p.textLine('(Pedagogika yotoqx., ro‘parasi)');
  }
  p.divider();

  // 3. Receipt Meta Info (Date, Time, Receipt No, Cashier, Register, Customer)
  p.row('Sana va vaqt:', formatTashkentDateTime(data.createdAt || Date.now(), { showSeconds: true }));
  p.row('Chek raqami:', data.receiptNumber || 'SHR-REC-44638');
  p.row('Kassir:', data.cashierName || 'Kassir');
  if (data.registerId) {
    p.row('Kassa:', data.registerId);
  }
  p.row('Mijoz:', data.customerName || 'Oddiy xaridor');
  if (data.customerPhone) {
    p.row('Telefon:', data.customerPhone);
  }
  p.divider();

  // 4. Service Features: 4 Pillars
  p.alignCenter();
  p.textLine('[ARZON NARXLAR]  [SIFATLI MAHSULOT]');
  p.textLine('[HAR KUNI YANGI]  [QULAY XIZMAT]');
  p.divider();

  // 5. Table Column Header
  p.bold(true);
  if (paperWidth === '80mm') {
    p.threeColumns('No. MAHSULOT', 'SONI x NARX', 'SUMMA');
  } else {
    p.row('MAHSULOT', 'SUMMA');
  }
  p.bold(false);
  p.divider();

  // 6. Line Items
  data.items.forEach((item, idx) => {
    const qtyStr = `${item.quantity} x ${item.price.toLocaleString('uz-UZ')}`;
    const totalStr = `${item.total.toLocaleString('uz-UZ')} so'm`;
    const nameStr = `${idx + 1}. ${item.productName}${item.weightVolume ? ` (${item.weightVolume})` : ''}`;

    if (paperWidth === '80mm') {
      p.row(nameStr, totalStr);
      p.alignLeft();
      p.textLine(`   ${qtyStr}`);
    } else {
      p.textLine(nameStr);
      p.row(`  ${qtyStr}`, totalStr);
    }
  });

  p.divider();

  // 7. Totals & Discounts
  p.row('Jami xarid:', `${data.totalAmount.toLocaleString('uz-UZ')} so'm`);

  if (data.cashbackRedeemed && data.cashbackRedeemed > 0) {
    p.row('Keshbek sarflandi:', `-${data.cashbackRedeemed.toLocaleString('uz-UZ')} so'm`);
  }

  p.doubleDivider();

  // 8. Net Paid Amount (Double height & bold)
  p.bold(true);
  p.doubleHeight();
  p.row(`To'landi (${data.paymentMethod || 'Naqd'}):`, `${data.netPaidAmount.toLocaleString('uz-UZ')} so'm`);
  p.normal();

  // 9. Cashback Earned Highlight
  if (data.cashbackEarned && data.cashbackEarned > 0) {
    p.newLine();
    p.bold(true);
    p.row('Hisoblangan keshbek:', `+${data.cashbackEarned.toLocaleString('uz-UZ')} so'm`);
    p.bold(false);
  }

  p.divider();

  // 10. Customer Thank-You
  p.alignCenter();
  p.bold(true);
  p.textLine('Sizga tashakkur!');
  p.bold(false);
  p.textLine('"Sodiq mijozlarimiz bilan birga"');
  p.textLine('"o\'sishda davom etamiz!"');
  p.newLine();

  // 11. Mini App Promotion
  p.bold(true);
  p.textLine('Sahar.uz mini ilovani oching!');
  p.bold(false);
  p.textLine('Maxsus takliflar va keshbek!');
  p.divider();

  // 12. Telegram Bot & Instagram (STRICTLY Telegram botimiz @SaharUz_bot)
  p.bold(true);
  p.textLine('Telegram botimiz:');
  p.textLine('@SaharUz_bot');
  p.bold(false);
  p.textLine('Buyurtma bering, chegirmalar oling!');

  // Print Scannable QR Code for Telegram Bot
  p.qrCode('https://t.me/SaharUz_bot', 5);

  p.textLine('Instagram: @Sahar_uz_');
  p.textLine('Qo\'llab-quvvatlash: +998 90 123 45 67');
  p.newLine();

  p.bold(true);
  p.textLine('Har kuni siz bilan! (Sahar.uz)');
  p.bold(false);

  // Cut
  p.cut(4);
  return p.toUint8Array();
}

/**
 * GENERATE PRICE LABEL ESC/POS COMMAND BUFFER (Korzinka / Havas / Makro Supermarket Standard)
 * Supports 58mm, 80mm, 70x40mm, and 58x40mm formats
 * Layout hierarchy:
 * 1. Top: Store name / SAHAR.UZ logo
 * 2. Product name & brand
 * 3. Middle: Net weight/volume & Unit price (so'm/kg, so'm/L)
 * 4. Center: High-contrast selling price (double-size)
 * 5. Bottom: Crisp barcode + numeric digits + SKU
 */
export function buildPriceLabelEscPos(
  item: PriceLabelData,
  format: 'small' | 'standard' | 'large' | 'compact' | 'detailed' = 'standard',
  paperWidth: '58mm' | '80mm' | '70x40mm' | '58x40mm' | string = '58mm'
): Uint8Array {
  const isWide = paperWidth === '80mm' || paperWidth === '70x40mm';
  const effectivePaper: '58mm' | '80mm' = isWide ? '80mm' : '58mm';
  const p = new EscPosBuilder(effectivePaper);
  const effectiveWidth = p.getWidth();

  p.alignCenter();
  p.bold(true);

  const isPromo = item.isPromo || (item.oldPrice && item.oldPrice > item.price);

  // 1. Top Header
  if (isPromo) {
    p.textLine('★ SAHAR.UZ AKSIYA ★');
  } else {
    p.textLine('SAHAR.UZ SUPERMARKET');
  }
  p.divider();

  // 2. Format-specific content
  if (format === 'compact') {
    // Compact format: Short name, large price, crisp barcode
    p.normal();
    p.bold(true);
    const shortName = item.productName.slice(0, effectiveWidth * 2);
    p.textLine(shortName);

    if (item.weightVolume) {
      p.normal();
      p.textLine(item.weightVolume);
    }

    p.newLine();
    p.doubleSize();
    p.bold(true);
    p.textLine(`${item.price.toLocaleString('uz-UZ')} so'm`);
    p.normal();

    if (item.barcode) {
      p.newLine();
      p.barcode(item.barcode, 36, 2);
    } else if (item.sku) {
      p.textLine(`SKU: ${item.sku}`);
    }
  } else if (format === 'detailed') {
    // Detailed format: Brand + Name + Weight + SKU + Unit Price + Price + Barcode + Info
    if (item.brand) {
      p.bold(true);
      p.textLine(`[ ${item.brand.toUpperCase()} ]`);
    }

    p.normal();
    p.bold(true);
    // Wrap product name cleanly
    p.textLine(item.productName.slice(0, effectiveWidth * 2));

    // Weight/Volume and Unit Price line
    const weightStr = item.weightVolume || '';
    const unitPriceStr = item.unitPrice || '';
    let metaLine = '';
    if (weightStr && unitPriceStr) {
      metaLine = `${weightStr}  |  ${unitPriceStr}`;
    } else if (weightStr) {
      metaLine = `Og'irlik: ${weightStr}`;
    } else if (unitPriceStr) {
      metaLine = `Birlik narxi: ${unitPriceStr}`;
    }

    if (metaLine) {
      p.normal();
      p.textLine(metaLine);
    }

    if (item.sku) {
      p.textLine(`SKU: ${item.sku}`);
    }

    // Selling Price
    p.newLine();
    if (isPromo && item.oldPrice && item.oldPrice > item.price) {
      p.normal();
      p.textLine(`Eski narx: ${item.oldPrice.toLocaleString('uz-UZ')} so'm`);
      p.doubleSize();
      p.bold(true);
      p.textLine(`AKSIYA: ${item.price.toLocaleString('uz-UZ')} so'm`);
    } else {
      p.doubleSize();
      p.bold(true);
      p.textLine(`${item.price.toLocaleString('uz-UZ')} so'm`);
    }
    p.normal();

    // Barcode
    if (item.barcode) {
      p.newLine();
      p.barcode(item.barcode, 46, 2);
    } else if (item.sku) {
      p.textLine(`[Shtrix-kodsiz mahsulot]`);
    }

    if (item.manufacturer) {
      p.textLine(`Ishlab ch.: ${item.manufacturer.slice(0, 24)}`);
    }
  } else {
    // Standard format: Supermarket balanced
    if (item.brand) {
      p.bold(true);
      p.textLine(item.brand.toUpperCase());
    }

    p.normal();
    p.bold(true);
    p.textLine(item.productName.slice(0, effectiveWidth * 2));

    const weightStr = item.weightVolume || '';
    const unitPriceStr = item.unitPrice || '';
    let metaLine = '';
    if (weightStr && unitPriceStr) {
      metaLine = `${weightStr} | ${unitPriceStr}`;
    } else if (weightStr) {
      metaLine = weightStr;
    } else if (unitPriceStr) {
      metaLine = unitPriceStr;
    }

    if (metaLine) {
      p.normal();
      p.textLine(metaLine);
    }

    p.newLine();
    if (isPromo && item.oldPrice && item.oldPrice > item.price) {
      p.normal();
      p.textLine(`Eski: ${item.oldPrice.toLocaleString('uz-UZ')} so'm`);
      p.doubleSize();
      p.bold(true);
      p.textLine(`${item.price.toLocaleString('uz-UZ')} so'm`);
    } else {
      p.doubleSize();
      p.bold(true);
      p.textLine(`${item.price.toLocaleString('uz-UZ')} so'm`);
    }
    p.normal();

    if (item.sku) {
      p.textLine(`SKU: ${item.sku}`);
    }

    if (item.barcode) {
      p.newLine();
      p.barcode(item.barcode, 44, 2);
    }
  }

  p.textLine(`${item.storeCode || 'DO‘KON #01'}   ${item.date || formatTashkentDateTime(new Date(), { dateOnly: true })}`);

  // If label gap paper (70x40mm, 58x40mm), use formFeed; otherwise standard cut
  if (paperWidth === '70x40mm' || paperWidth === '58x40mm') {
    p.formFeed();
  } else {
    p.cut(3);
  }

  return p.toUint8Array();
}

/**
 * XPRINTER XP-365B NATIVE TSPL LABEL GENERATOR (Exact 58 × 40 mm)
 * Uses native TSPL printer language for perfect die-cut label positioning
 */
export function buildPriceLabelTspl(
  item: PriceLabelData,
  copies: number = 1
): Uint8Array {
  const isPromo = item.isPromo || Boolean(item.oldPrice && item.oldPrice > item.price);
  const storeName = item.storeName || 'SAHAR.UZ SUPERMARKET';
  const prodName = item.productName.slice(0, 32);
  const unitText = item.unit || item.weightVolume || '1 dona';
  const brandText = item.brand ? item.brand.toUpperCase() : '';
  const storeCode = item.storeCode || 'DO‘KON #01';
  const dateStr = item.date || formatTashkentDateTime(new Date(), { dateOnly: true });

  const commands: string[] = [
    'SIZE 58 mm, 40 mm',
    'GAP 2 mm, 0 mm',
    'DIRECTION 1',
    'CLS',
    // 1. Header
    'BOX 14, 12, 60, 30, 2',
    'TEXT 18, 14, "2", 0, 1, 1, "SAHAR"',
    `TEXT 68, 14, "2", 0, 1, 1, "${storeName}"`,
  ];

  if (isPromo) {
    commands.push('TEXT 380, 14, "2", 0, 1, 1, "AKSIYA"');
  }

  commands.push(
    'BAR 14, 34, 436, 2',
    // 2. Product name & unit/brand
    `TEXT 14, 44, "3", 0, 1, 1, "${prodName}"`,
    `TEXT 14, 76, "2", 0, 1, 1, "${unitText}"`
  );

  if (brandText) {
    commands.push(`TEXT 360, 76, "2", 0, 1, 1, "${brandText}"`);
  }

  // 3. Price section
  const priceFormatted = item.price.toLocaleString('uz-UZ').replace(/\u00a0/g, ' ');
  const oldPriceFormatted = item.oldPrice ? item.oldPrice.toLocaleString('uz-UZ').replace(/\u00a0/g, ' ') : '';

  commands.push('BOX 14, 94, 450, 150, 1');
  if (isPromo && item.oldPrice) {
    commands.push(
      `TEXT 24, 102, "2", 0, 1, 1, "${oldPriceFormatted} so'm"`,
      `TEXT 24, 122, "4", 0, 1, 1, "${priceFormatted} so'm"`
    );
  } else {
    commands.push(`TEXT 100, 110, "4", 0, 1, 1, "${priceFormatted} so'm"`);
  }

  // 4. Barcode
  if (item.barcode) {
    const bType = detectBarcodeType(item.barcode) === 'EAN13' ? 'EAN13' : '128';
    commands.push(`BARCODE 70, 162, "${bType}", 46, 1, 0, 2, 2, "${item.barcode}"`);
  } else if (item.sku) {
    commands.push(`TEXT 180, 175, "2", 0, 1, 1, "SKU: ${item.sku}"`);
  }

  // 5. Footer
  commands.push(
    'BAR 14, 270, 436, 1',
    `TEXT 14, 280, "1", 0, 1, 1, "${storeCode}"`,
    `TEXT 360, 280, "1", 0, 1, 1, "${dateStr}"`,
    `PRINT ${Math.max(1, Math.min(100, copies))},1\r\n`
  );

  return new TextEncoder().encode(commands.join('\r\n'));
}

/**
 * GENERATE TEST PRINT ESC/POS COMMAND BUFFER (Strict XP-365B 80mm continuous ESC/POS)
 * Format matches specification:
 * SAHAR.UZ
 * TEST PRINT
 * ------------------------------
 * Mahsulot       Miqdor   Summa
 * Coca Cola         1      12 000
 * Snickers          2      20 000
 * ------------------------------
 * JAMI                    32 000 so'm
 */
export function buildTestPrintEscPos(
  printerName: string = 'Xprinter XP-365B',
  paperWidth: '58mm' | '80mm' = '80mm'
): Uint8Array {
  const p = new EscPosBuilder(paperWidth);

  p.beep();
  p.alignCenter();
  p.doubleSize();
  p.bold(true);
  p.textLine('SAHAR.UZ');
  p.normal();
  p.bold(true);
  p.textLine('TEST PRINT');
  p.bold(false);

  // Exact 30-character divider for consistent alignment across 58mm/80mm
  const divider = '------------------------------';
  p.textLine(divider);

  p.alignLeft();
  // Exact 30-char columns:
  // "Mahsulot       Miqdor   Summa"
  // "Coca Cola         1      12 000"
  // "Snickers          2      20 000"
  p.textLine('Mahsulot       Miqdor   Summa');
  p.textLine('Coca Cola         1      12 000');
  p.textLine('Snickers          2      20 000');
  p.textLine(divider);
  p.bold(true);
  p.textLine("JAMI                    32 000 so'm");
  p.bold(false);

  // Device & communication diagnostic footer
  p.newLine();
  p.alignCenter();
  p.textLine(`[XP-365B Continuous 80mm • ${printerName}]`);
  p.textLine(`Aloqa testi muvaffaqiyatli: ${formatTashkentDateTime(new Date(), { showSeconds: true })}`);

  // Feed 3 lines and clean cut (continuous paper)
  p.cut(3);
  return p.toUint8Array();
}

/**
 * GENERATE XP-365B BLUETOOTH TEST PRINT COMMAND BUFFER (Section 8)
 * Format:
 * SAHAR.UZ
 * PRINTER TEST
 *
 * Printer:
 * XP-365B
 *
 * Bluetooth:
 * CONNECTED
 *
 * ----------------
 * TEST OK
 * ----------------
 */
export function buildBluetoothTestPrintEscPos(
  printerName: string = 'XP-365B',
  paperWidth: '58mm' | '80mm' = '80mm'
): Uint8Array {
  const p = new EscPosBuilder(paperWidth);

  p.beep();
  p.alignCenter();
  p.doubleSize();
  p.bold(true);
  p.textLine('SAHAR.UZ');
  p.textLine('PRINTER TEST');
  p.normal();
  p.newLine();

  p.textLine('Printer:');
  p.bold(true);
  p.textLine(printerName || 'XP-365B');
  p.bold(false);
  p.newLine();

  p.textLine('Bluetooth:');
  p.bold(true);
  p.textLine('CONNECTED');
  p.bold(false);
  p.newLine();

  p.textLine('----------------');
  p.bold(true);
  p.textLine('TEST OK');
  p.bold(false);
  p.textLine('----------------');
  p.newLine();

  p.textLine(`Vaqt: ${formatTashkentDateTime(new Date(), { showSeconds: true })}`);
  p.cut(3);
  return p.toUint8Array();
}

/**
 * GENERATE ONLINE ORDER RECEIPT ESC/POS COMMAND BUFFER (Section 7)
 * Distinct document type for warehouse picking & courier delivery
 */
export function buildOrderReceiptEscPos(
  order: any,
  paperWidth: '58mm' | '80mm' = '58mm'
): Uint8Array {
  const p = new EscPosBuilder(paperWidth);

  const orderNum = order.order_number || order.orderNumber || `SHR-${order.id}`;
  const isExpress =
    order.delivery_method === 'express' ||
    order.deliveryMethod === 'express' ||
    order.delivery_method === 'express_30min';
  const isPickup =
    order.delivery_method === 'pickup' ||
    order.deliveryMethod === 'pickup';

  // 1. Header & Slogan
  p.beep();
  p.alignCenter();
  p.doubleSize();
  p.bold(true);
  p.textLine('[CART] SAHAR.UZ');
  p.normal();
  p.bold(true);
  p.textLine('- Sahardan arzon narxlar! -');
  p.bold(false);
  p.divider();

  // 2. Distinct Document Type Banner (Per Section 7: Not fiscal, store order document)
  p.alignCenter();
  p.doubleHeight();
  p.bold(true);
  p.textLine('*** ONLAYN BUYURTMA ***');
  p.normal();
  p.bold(true);
  p.textLine(isExpress ? '>> SUPER EXPRESS (30 MIN) <<' : isPickup ? '>> O\'ZI OLIB KETISH <<' : '>> STANDART YETKAZISH <<');
  p.bold(false);
  p.divider();

  // 3. Order Meta Info
  p.alignLeft();
  p.doubleHeight();
  p.bold(true);
  p.row('Buyurtma №:', `#${orderNum}`);
  p.normal();
  p.bold(false);
  p.row('Qabul vaqti:', formatTashkentDateTime(order.created_at || order.createdAt || Date.now(), { showSeconds: true }));
  p.row('Filial:', order.branch_name || order.branchName || order.origin_branch_name || 'Chirchiq Bosh Do‘kon');
  p.divider();

  // 4. Customer & Delivery Info
  const custName = order.customerName || order.customer?.name || order.contact_name || 'Mijoz';
  const custPhone = order.customerPhone || order.customer?.phone || order.phone || '';
  p.bold(true);
  p.row('Mijoz:', custName);
  if (custPhone) {
    p.row('Telefon:', custPhone);
  }
  p.bold(false);

  if (!isPickup) {
    const addr =
      order.destination_address ||
      order.destinationAddress ||
      order.delivery_address_snapshot?.full_address ||
      order.deliveryAddressSnapshot?.full_address ||
      'Chirchiq shahri';
    p.newLine();
    p.bold(true);
    p.textLine('Yetkazish manzili:');
    p.bold(false);
    p.textLine(addr);

    const snap = order.delivery_address_snapshot || order.deliveryAddressSnapshot;
    if (snap) {
      const details: string[] = [];
      if (snap.entrance) details.push(`Podezd: ${snap.entrance}`);
      if (snap.floor) details.push(`Qavat: ${snap.floor}`);
      if (snap.apartment) details.push(`Xonadon: ${snap.apartment}`);
      if (details.length > 0) {
        p.textLine(details.join(', '));
      }
      if (snap.landmark) {
        p.textLine(`Mo'ljal: ${snap.landmark}`);
      }
    }
  }

  if (order.comment) {
    p.newLine();
    p.bold(true);
    p.textLine(`Izoh: ${order.comment}`);
    p.bold(false);
  }

  p.divider();

  // 5. Order Items Table
  p.bold(true);
  if (paperWidth === '80mm') {
    p.threeColumns('No. MAHSULOT', 'SONI x NARX', 'SUMMA');
  } else {
    p.row('MAHSULOT', 'SUMMA');
  }
  p.bold(false);
  p.divider();

  const items: any[] = Array.isArray(order.items) ? order.items : [];
  items.forEach((item, idx) => {
    const name = item.product_name || item.productName || item.name || `Mahsulot #${idx + 1}`;
    const qty = Number(item.quantity) || 1;
    const price = Number(item.price) || 0;
    const total = Number(item.total) || qty * price;

    const qtyStr = `${qty} x ${price.toLocaleString('uz-UZ')}`;
    const totalStr = `${total.toLocaleString('uz-UZ')} so'm`;
    const nameStr = `${idx + 1}. ${name}`;

    if (paperWidth === '80mm') {
      p.row(nameStr, totalStr);
      p.alignLeft();
      p.textLine(`   ${qtyStr}`);
    } else {
      p.textLine(nameStr);
      p.row(`  ${qtyStr}`, totalStr);
    }
  });

  p.divider();

  // 6. Totals
  const subtotal = Number(order.subtotal) || 0;
  const deliveryFee = Number(order.delivery_fee ?? order.deliveryFee ?? 0);
  const discount = Number(order.discount_amount ?? order.discountAmount ?? 0);
  const total = Number(order.total) || (subtotal + deliveryFee - discount);

  p.row('Mahsulotlar:', `${subtotal.toLocaleString('uz-UZ')} so'm`);
  if (deliveryFee > 0) {
    p.row('Yetkazish xizmati:', `${deliveryFee.toLocaleString('uz-UZ')} so'm`);
  }
  if (discount > 0) {
    p.row('Chegirma / Promo:', `-${discount.toLocaleString('uz-UZ')} so'm`);
  }
  p.doubleDivider();

  // 7. Total Payment Due
  p.bold(true);
  p.doubleHeight();
  const payMethod = order.payment_method || order.paymentMethod || 'Naqd';
  const payLabel =
    payMethod === 'cash_or_card_on_delivery'
      ? 'Kuryerga (Naqd / Karta)'
      : payMethod === 'click'
      ? 'Click orqali to‘langan'
      : payMethod === 'payme'
      ? 'Payme orqali to‘langan'
      : 'Naqd yetkazganda';

  p.row('JAMI TO‘LOV:', `${total.toLocaleString('uz-UZ')} so'm`);
  p.normal();
  p.row('To‘lov usuli:', payLabel);

  p.divider();

  // 8. Barcode / QR for Order Dispatch
  p.alignCenter();
  p.bold(true);
  p.textLine('Kuryer skanerlashi uchun:');
  p.bold(false);
  p.barcode(String(orderNum).replace(/[^0-9A-Za-z]/g, ''), 40, 2);
  p.qrCode(`https://sahar.uz/order/${orderNum}`, 5);

  p.newLine();
  p.bold(true);
  p.textLine('SAHAR.UZ — Sahardan arzon narxlar!');
  p.bold(false);
  p.textLine('Buyurtma muvaffaqiyatli saqlandi');

  p.cut(4);
  return p.toUint8Array();
}

/**
 * Text-based formatted receipt for admin preview and monospace display
 */
export function buildReceiptTextSummary(type: 'order' | 'sale' | 'test', data: any): string {
  const line = '------------------------------------------';
  const dline = '==========================================';

  if (type === 'test') {
    return [
      '           SAHAR.UZ',
      '          TEST PRINT',
      '------------------------------',
      'Mahsulot       Miqdor   Summa',
      'Coca Cola         1      12 000',
      'Snickers          2      20 000',
      '------------------------------',
      "JAMI                    32 000 so'm",
      '------------------------------',
      `Printer:  ${data.printerName || 'Xprinter XP-365B'}`,
      `Holat:    OK - Aloqa muvaffaqiyatli`,
      `Vaqt:     ${new Date().toLocaleString('uz-UZ')}`,
    ].join('\n');
  }

  if (type === 'order') {
    const orderNum = data.order_number || data.orderNumber || data.id;
    const items = Array.isArray(data.items) ? data.items : [];
    const itemLines = items.map((it: any, i: number) => {
      const name = it.product_name || it.productName || it.name || `Tovar #${i + 1}`;
      const qty = it.quantity || 1;
      const price = (it.price || 0).toLocaleString('uz-UZ');
      const total = (it.total || (qty * (it.price || 0))).toLocaleString('uz-UZ');
      return ` ${i + 1}. ${name}\n    ${qty} dona x ${price} = ${total} so'm`;
    });

    return [
      dline,
      '       SAHAR.UZ ONLAYN BUYURTMA CHEKI     ',
      dline,
      `Buyurtma №:   #${orderNum}`,
      `Sana:         ${formatTashkentDateTime(data.created_at || data.createdAt || Date.now())}`,
      `Mijoz:        ${data.customerName || data.customer?.name || 'Mijoz'}`,
      `Telefon:      ${data.customerPhone || data.customer?.phone || data.phone || '-'}`,
      `Manzil:       ${data.destination_address || data.delivery_address_snapshot?.full_address || 'Chirchiq'}`,
      line,
      'MAHSULOTLAR:',
      ...itemLines,
      line,
      `Mahsulotlar:  ${(data.subtotal || 0).toLocaleString('uz-UZ')} so'm`,
      `Yetkazish:    ${(data.delivery_fee || data.deliveryFee || 0).toLocaleString('uz-UZ')} so'm`,
      `Chegirma:     ${(data.discount_amount || data.discountAmount || 0).toLocaleString('uz-UZ')} so'm`,
      dline,
      `JAMI TO'LOV:  ${(data.total || 0).toLocaleString('uz-UZ')} so'm`,
      `To'lov usuli: ${data.payment_method || data.paymentMethod || 'Naqd'}`,
      dline,
    ].join('\n');
  }

  // POS Sale
  const items = Array.isArray(data.items) ? data.items : [];
  const itemLines = items.map((it: any, i: number) => {
    const name = it.productName || it.product_name || `Tovar #${i + 1}`;
    const qty = it.quantity || 1;
    const price = (it.price || 0).toLocaleString('uz-UZ');
    const total = (it.total || (qty * (it.price || 0))).toLocaleString('uz-UZ');
    return ` ${i + 1}. ${name}\n    ${qty} x ${price} = ${total} so'm`;
  });

  return [
    dline,
    '             SAHAR.UZ POS CHEKI           ',
    dline,
    `Chek №:       #${data.receiptNumber || 'POS-001'}`,
    `Sana:         ${formatTashkentDateTime(data.createdAt || Date.now())}`,
    `Kassir:       ${data.cashierName || 'Kassir'}`,
    `Filial:       ${data.branch || 'Bosh Do‘kon'}`,
    line,
    'MAHSULOTLAR:',
    ...itemLines,
    line,
    `Jami summa:   ${(data.totalAmount || 0).toLocaleString('uz-UZ')} so'm`,
    data.cashbackRedeemed ? `Keshbek sarf: -${(data.cashbackRedeemed).toLocaleString('uz-UZ')} so'm` : '',
    dline,
    `TO'LANDI:     ${(data.netPaidAmount || data.totalAmount || 0).toLocaleString('uz-UZ')} so'm`,
    `To'lov usuli: ${data.paymentMethod || 'Naqd'}`,
    data.cashbackEarned ? `Hisoblangan:  +${(data.cashbackEarned).toLocaleString('uz-UZ')} so'm keshbek` : '',
    dline,
  ].filter(Boolean).join('\n');
}

/**
 * Supermarket Unit Price Calculator
 * Calculates price per 1 kg, 1 L, or per piece accurately.
 * Never invents units or weights; only computes if data is legitimately present.
 */
export function calculateUnitPrice(
  price: number,
  weightVolume?: string,
  unit?: string
): {
  unitPriceText: string;
  baseUnit: string;
  unitPriceValue: number;
} | null {
  if (!price || price <= 0) return null;

  const raw = `${weightVolume || ''} ${unit || ''}`.trim().toLowerCase();
  if (!raw) return null;

  // 1. Grams: e.g. "450 g", "450g", "250 gr", "800 gramm"
  const gramMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramm|гр|г)\b/);
  if (gramMatch) {
    const grams = parseFloat(gramMatch[1].replace(',', '.'));
    if (grams > 0 && grams < 100000) {
      const kg = grams / 1000;
      const unitPrice = Math.round(price / kg);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/kg`,
        baseUnit: 'kg',
        unitPriceValue: unitPrice,
      };
    }
  }

  // 2. Kilograms: e.g. "1 kg", "2.5 kg", "1.25 кг"
  const kgMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilogramm|кг)\b/);
  if (kgMatch) {
    const kg = parseFloat(kgMatch[1].replace(',', '.'));
    if (kg > 0) {
      const unitPrice = Math.round(price / kg);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/kg`,
        baseUnit: 'kg',
        unitPriceValue: unitPrice,
      };
    }
  }

  // 3. Milliliters: e.g. "500 ml", "250 ml", "330 мл"
  const mlMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:ml|миллилитр|мл)\b/);
  if (mlMatch) {
    const ml = parseFloat(mlMatch[1].replace(',', '.'));
    if (ml > 0 && ml < 100000) {
      const liters = ml / 1000;
      const unitPrice = Math.round(price / liters);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/L`,
        baseUnit: 'L',
        unitPriceValue: unitPrice,
      };
    }
  }

  // 4. Liters: e.g. "1 L", "1.5 l", "2 litr", "1 л"
  const literMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:l|litr|литр|л)\b/);
  if (literMatch) {
    const liters = parseFloat(literMatch[1].replace(',', '.'));
    if (liters > 0) {
      const unitPrice = Math.round(price / liters);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/L`,
        baseUnit: 'L',
        unitPriceValue: unitPrice,
      };
    }
  }

  // 5. Piece / Pack: e.g. "10 dona", "12 dona", "24 pcs", "10 шт"
  const pcsMatch = raw.match(/(\d+)\s*(?:dona|pcs|sht|шт)\b/);
  if (pcsMatch) {
    const count = parseInt(pcsMatch[1], 10);
    if (count > 1) {
      const unitPrice = Math.round(price / count);
      return {
        unitPriceText: `${unitPrice.toLocaleString('uz-UZ')} so‘m/dona`,
        baseUnit: 'dona',
        unitPriceValue: unitPrice,
      };
    }
  }

  return null;
}
