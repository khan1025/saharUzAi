import React, { useState, useEffect, useId } from 'react';
import QRCode from 'qrcode';
import {
  Store,
  MapPin,
  Calendar,
  FileText,
  User,
  Tag,
  Award,
  Leaf,
  Truck,
  Gift,
  Heart,
  Smartphone,
  Send,
  Instagram,
  CheckCircle2,
  Printer,
  Copy,
  Download,
  Share2,
  RefreshCw,
  Sliders,
  Sparkles,
  Phone,
  Clock,
  ExternalLink,
} from 'lucide-react';

export interface ReceiptItem {
  id?: string;
  productName: string;
  quantity: number;
  price: number;
  total: number;
  weightVolume?: string;
}

export interface SaharReceiptData {
  storeName?: string;
  storeAddress?: string;
  date?: string;
  time?: string;
  receiptNumber?: string;
  cashier?: string;
  customer?: string;
  customerPhone?: string;
  paymentMethod?: string;
  items?: ReceiptItem[];
  totalAmount?: number;
  cashbackEarned?: number;
  cashbackRedeemed?: number;
  netPaidAmount?: number;
  telegramBot?: string;
  telegramUrl?: string;
  instagram?: string;
  instagramUrl?: string;
  storePhone?: string;
  workingHours?: string;
}

export interface SaharReceiptDocumentProps {
  data?: SaharReceiptData;
  mode?: 'receipt' | 'bookmark' | 'thermal_bw';
  className?: string;
  showControls?: boolean;
  onPrint?: () => void;
  onClose?: () => void;
}

// Reference Standard Sample Data
export const REFERENCE_RECEIPT_SAMPLE: SaharReceiptData = {
  storeName: "Bosh Do‘kon",
  storeAddress: "Chirchiq shahri, Sahovat ko‘chasi (Pedagogika yotoqxonasi, ro‘parasi)",
  date: "30.09.2026",
  time: "11:15",
  receiptNumber: "SHR-REC-44638",
  cashier: "Oddiy xaridor",
  customer: "Oddiy xaridor (Noma’lum)",
  customerPhone: "+998 90 123 45 67",
  paymentMethod: "Naqd",
  items: [
    {
      id: 'it-1',
      productName: "Coca Cola 1.0L",
      quantity: 1,
      price: 15000,
      total: 15000,
      weightVolume: '1.0L',
    },
    {
      id: 'it-2',
      productName: "Bounty shokolad (katta)",
      quantity: 1,
      price: 10000,
      total: 10000,
      weightVolume: '57g',
    },
  ],
  totalAmount: 25000,
  cashbackEarned: 250,
  cashbackRedeemed: 0,
  netPaidAmount: 25000,
  telegramBot: "@SaharUz_bot",
  telegramUrl: "https://t.me/SaharUz_bot",
  instagram: "@Sahar_uz_",
  instagramUrl: "https://instagram.com/sahar_uz_",
  storePhone: "+998 90 123 45 67",
  workingHours: "08:00 – 22:00 (Har kuni)",
};

/**
 * SaharCartLogo - Exact horizontally aligned Shopping Cart + Sahar.uz Logo
 * As strictly required: The shopping cart icon MUST be placed BEFORE the "Sahar.uz" wordmark horizontally.
 */
export const SaharCartLogo: React.FC<{
  compact?: boolean;
  monochrome?: boolean;
  className?: string;
}> = ({ compact = false, monochrome = false, className = '' }) => {
  if (monochrome) {
    return (
      <div className={`flex flex-col items-center justify-center text-black py-1 ${className}`}>
        <div className="flex items-center justify-center gap-2 border-2 border-black rounded-2xl px-4 py-1.5">
          <svg className="w-6 h-6 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="8" cy="21" r="1.5" fill="currentColor" />
            <circle cx="19" cy="21" r="1.5" fill="currentColor" />
            <path d="M2.5 2.5h3l2.68 13.39a1.5 1.5 0 0 0 1.48 1.11h9.72a1.5 1.5 0 0 0 1.48-1.2l1.64-8.3H6" />
          </svg>
          <span className="font-heading font-black text-xl tracking-tight uppercase">SAHAR.UZ</span>
        </div>
        <span className="text-[11px] font-bold tracking-wide mt-1 uppercase">— Sahardan arzon narxlar! —</span>
      </div>
    );
  }

  return (
    <div className={`relative flex flex-col items-center justify-center text-center ${className}`}>
      {/* Brand Badge with Gold Dual Inset & Deep Crimson Gradient */}
      <div className="relative overflow-hidden w-full max-w-[340px] px-4 py-2.5 rounded-2xl bg-gradient-to-b from-[#A3080C] via-[#900407] to-[#780306] shadow-md border border-[#F59E0B]/60 ring-1 ring-inset ring-[#FBBF24]/30">
        {/* Subtle radial inner glow */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(251,191,36,0.25),transparent_70%)] pointer-events-none" />

        {/* Dual golden inner border line matching reference */}
        <div className="absolute inset-1 rounded-[12px] border border-[#F59E0B]/50 pointer-events-none" />

        {/* Horizontal Alignment: [Shopping Cart] Sahar.uz */}
        <div className="relative z-10 flex items-center justify-center gap-2.5">
          {/* Golden Yellow Shopping Cart */}
          <div className="shrink-0 text-[#FBBF24] drop-shadow-sm flex items-center justify-center">
            <svg
              className={`${compact ? 'w-6 h-6' : 'w-7 h-7 sm:w-8 sm:h-8'}`}
              viewBox="0 0 32 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              {/* Basket Frame */}
              <path
                d="M3 4H7L10.5 20.5C10.7 21.4 11.5 22 12.4 22H25C25.9 22 26.6 21.4 26.8 20.5L29 9H8"
                stroke="#FBBF24"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Horizontal wire bars */}
              <path d="M9 13H27.5M10 17H26" stroke="#FBBF24" strokeWidth="1.8" strokeLinecap="round" />
              {/* Gold Wheels */}
              <circle cx="13" cy="26" r="2.5" fill="#FBBF24" />
              <circle cx="13" cy="26" r="1" fill="#780306" />
              <circle cx="23.5" cy="26" r="2.5" fill="#FBBF24" />
              <circle cx="23.5" cy="26" r="1" fill="#780306" />
            </svg>
          </div>

          {/* Sahar.uz Wordmark */}
          <span className="font-heading font-black text-2xl sm:text-[26px] tracking-tight text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)]">
            Sahar.uz
          </span>
        </div>

        {/* Subtitle inside Badge: — Sahardan arzon narxlar! — */}
        <div className="relative z-10 text-[11px] sm:text-xs font-semibold text-[#FDE047] tracking-wider mt-0.5 drop-shadow-xs">
          — Sahardan arzon narxlar! —
        </div>
      </div>

      {/* Thin elegant red/gold accent line underneath */}
      <div className="w-48 h-0.5 mt-2 bg-gradient-to-r from-transparent via-[#DC2626] to-transparent opacity-80" />
    </div>
  );
};

/**
 * Zigzag Paper Torn Edge Generator (SVG based)
 */
export const PaperTornEdge: React.FC<{ position?: 'top' | 'bottom'; color?: string }> = ({
  position = 'top',
  color = '#FFFFFF',
}) => {
  return (
    <div className={`w-full overflow-hidden leading-none ${position === 'bottom' ? 'rotate-180' : ''}`}>
      <svg
        className="w-full h-3.5 block"
        viewBox="0 0 400 12"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M0,12 L8,0 L16,12 L24,0 L32,12 L40,0 L48,12 L56,0 L64,12 L72,0 L80,12 L88,0 L96,12 L104,0 L112,12 L120,0 L128,12 L136,0 L144,12 L152,0 L160,12 L168,0 L176,12 L184,0 L192,12 L200,0 L208,12 L216,0 L224,12 L232,0 L240,12 L248,0 L256,12 L264,0 L272,12 L280,0 L288,12 L296,0 L304,12 L312,0 L320,12 L328,0 L336,12 L344,0 L352,12 L360,0 L368,12 L376,0 L384,12 L392,0 L400,12 L400,12 L0,12 Z"
          fill={color}
        />
      </svg>
    </div>
  );
};

/**
 * Watermark Grocery Icons (Apple, Milk bottle, Bread, Cutlet, Chicken leg)
 */
export const GroceryWatermarkPattern: React.FC<{ monochrome?: boolean }> = ({ monochrome = false }) => {
  const strokeColor = monochrome ? 'rgba(0,0,0,0.1)' : 'rgba(239, 68, 68, 0.16)';
  return (
    <div className="flex items-center justify-between px-3 py-1 opacity-70 select-none">
      {/* Apple */}
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="1.5">
        <path d="M12 4c.5-1.5 2-2 3-2 0 1.5-.5 2.5-2 3" />
        <path d="M12 6c-3 0-5 2-5 6 0 5 4 8 5 8s5-3 5-8c0-4-2-6-5-6z" />
      </svg>
      {/* Milk Bottle */}
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="1.5">
        <path d="M9 2h6v3H9zM8 8a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3v11a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2z" />
        <path d="M8 13h8" />
      </svg>
      {/* Bread Loaf */}
      <svg className="w-6 h-5" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="1.5">
        <path d="M3 13c0-4.5 4-7 9-7s9 2.5 9 7-3 5-9 5-9-.5-9-5z" />
        <path d="M8 10v4M12 9v5M16 10v4" />
      </svg>
      {/* Cutlet / Steak */}
      <svg className="w-6 h-5" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="1.5">
        <path d="M18 10a5 5 0 0 0-8-4 5 5 0 0 0-5 6c0 4 3 6 7 6s6-3 6-8z" />
        <circle cx="10" cy="11" r="1.5" />
      </svg>
      {/* Chicken Leg */}
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke={strokeColor} strokeWidth="1.5">
        <path d="M15 5a4 4 0 0 0-5 3c-.5 2 0 4 1 5l-5 5a2 2 0 1 0 2 2l5-5c1 1 3 1.5 5 1a4 4 0 0 0 3-5l-1-1z" />
      </svg>
    </div>
  );
};

/**
 * SAHAR RECEIPT DOCUMENT COMPONENT
 */
export const SaharReceiptDocument: React.FC<SaharReceiptDocumentProps> = ({
  data = REFERENCE_RECEIPT_SAMPLE,
  mode = 'receipt',
  className = '',
  showControls = true,
  onPrint,
  onClose,
}) => {
  const [activeMode, setActiveMode] = useState<'receipt' | 'bookmark' | 'thermal_bw'>(mode);
  const [telegramQr, setTelegramQr] = useState<string>('');
  const [instagramQr, setInstagramQr] = useState<string>('');
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  // Fallback defaults merging with provided data
  const receipt = {
    ...REFERENCE_RECEIPT_SAMPLE,
    ...data,
    items: data?.items && data.items.length > 0 ? data.items : REFERENCE_RECEIPT_SAMPLE.items,
  };

  // Generate real scannable QR Codes
  useEffect(() => {
    let isMounted = true;

    QRCode.toDataURL(receipt.telegramUrl || 'https://t.me/SaharUz_bot', {
      width: 140,
      margin: 1,
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (isMounted) setTelegramQr(url);
      })
      .catch((err) => console.error('Telegram QR error:', err));

    QRCode.toDataURL(receipt.instagramUrl || 'https://instagram.com/sahar_uz_', {
      width: 140,
      margin: 1,
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (isMounted) setInstagramQr(url);
      })
      .catch((err) => console.error('Instagram QR error:', err));

    return () => {
      isMounted = false;
    };
  }, [receipt.telegramUrl, receipt.instagramUrl]);

  // Handle Browser Native Print (Thermal 80mm format)
  const handleNativePrint = () => {
    if (onPrint) {
      onPrint();
      return;
    }
    window.print();
  };

  // Copy receipt text to clipboard
  const handleCopyText = () => {
    const textLines = [
      `SAHAR.UZ — Sahardan arzon narxlar!`,
      `Chek №: ${receipt.receiptNumber}`,
      `Sana: ${receipt.date} ${receipt.time}`,
      `Filial: ${receipt.storeName}`,
      `Manzil: ${receipt.storeAddress}`,
      `Kassir: ${receipt.cashier}`,
      `Mijoz: ${receipt.customer}`,
      `--------------------------------`,
      ...(receipt.items || []).map(
        (it, i) => `${i + 1}. ${it.productName} - ${it.quantity} x ${it.price.toLocaleString('uz-UZ')} = ${it.total.toLocaleString('uz-UZ')} so'm`
      ),
      `--------------------------------`,
      `Jami to'lov: ${receipt.totalAmount?.toLocaleString('uz-UZ')} so'm`,
      `To'lov usuli: ${receipt.paymentMethod}`,
      `Hisoblangan keshbek: +${receipt.cashbackEarned?.toLocaleString('uz-UZ')} so'm`,
      `Telegram botimiz: @SaharUz_bot`,
      `Har kuni siz bilan! ❤️`,
    ];

    navigator.clipboard.writeText(textLines.join('\n')).then(() => {
      setCopiedReceipt(true);
      setTimeout(() => setCopiedReceipt(false), 2500);
    });
  };

  const isBw = activeMode === 'thermal_bw';

  return (
    <div className={`relative flex flex-col items-center ${className}`}>
      {/* 1. TOP CONTROL TOOLBAR (Only shown when showControls is true) */}
      {showControls && (
        <div className="print:hidden w-full max-w-md bg-stone-900/90 backdrop-blur-md text-white p-2.5 rounded-2xl mb-4 shadow-xl border border-stone-800 flex items-center justify-between gap-2">
          {/* View Mode Switcher */}
          <div className="flex items-center bg-stone-800 rounded-xl p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveMode('receipt')}
              className={`px-2.5 py-1.5 rounded-lg transition-all ${
                activeMode === 'receipt' ? 'bg-red-600 text-white shadow-xs font-bold' : 'text-stone-300 hover:text-white'
              }`}
            >
              POS Chek
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('bookmark')}
              className={`px-2.5 py-1.5 rounded-lg transition-all ${
                activeMode === 'bookmark' ? 'bg-red-600 text-white shadow-xs font-bold' : 'text-stone-300 hover:text-white'
              }`}
            >
              Xatcho‘p
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('thermal_bw')}
              className={`px-2.5 py-1.5 rounded-lg transition-all ${
                activeMode === 'thermal_bw' ? 'bg-stone-950 text-white shadow-xs font-bold border border-stone-700' : 'text-stone-300 hover:text-white'
              }`}
            >
              80mm Termo
            </button>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              title="Chek matnini nusxalash"
              onClick={handleCopyText}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition-all"
            >
              {copiedReceipt ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>
            <button
              type="button"
              title="80mm Termo Printerda Chop etish"
              onClick={handleNativePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-md shadow-red-600/30 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Chop etish</span>
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-2 py-1.5 text-xs text-stone-400 hover:text-white"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. MAIN RECEIPT CONTAINER (80mm width: ~380px screen representation, 72-76mm print area) */}
      <div
        id="sahar-pos-receipt-print-area"
        className={`w-full max-w-[390px] mx-auto select-none transition-all duration-200 print:max-w-none print:w-[76mm] print:m-0 print:p-0 print:shadow-none ${
          isBw ? 'font-mono' : 'font-sans'
        }`}
      >
        {activeMode === 'bookmark' ? (
          /* ========================================================= */
          /* BOOKMARK / VOUCHER VIEW (Right side of reference image)    */
          /* ========================================================= */
          <div className="relative bg-white shadow-2xl rounded-2xl overflow-hidden border border-stone-200/90 text-stone-900">
            {/* Top Jagged Paper Edge */}
            <PaperTornEdge position="top" color="#FFFFFF" />

            <div className="px-5 pt-3 pb-6 space-y-4">
              {/* Header Logo */}
              <SaharCartLogo />

              {/* Slogan with brush stroke underline */}
              <div className="text-center pt-1 pb-1">
                <h4 className="font-heading font-black text-lg italic text-stone-900 tracking-tight">
                  Sizga yaqin,<br />har doim yoningizda!
                </h4>
                <div className="w-36 h-1 mx-auto mt-1.5 rounded-full bg-red-600" />
              </div>

              {/* 4 Feature Pill Cards */}
              <div className="space-y-2.5">
                {/* 1. Arzon narxlar */}
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-r from-red-50/80 to-rose-50/40 border border-red-100">
                  <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Tag className="w-5 h-5 fill-current" />
                  </div>
                  <div>
                    <div className="font-heading font-black text-sm text-stone-900">Arzon narxlar</div>
                    <div className="text-xs text-stone-500 font-medium">Har doim qulay narxlar.</div>
                  </div>
                </div>

                {/* 2. Sifatli mahsulot */}
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-r from-red-50/80 to-rose-50/40 border border-red-100">
                  <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Award className="w-5 h-5 fill-current" />
                  </div>
                  <div>
                    <div className="font-heading font-black text-sm text-stone-900">Sifatli mahsulot</div>
                    <div className="text-xs text-stone-500 font-medium">Ishonchli va sifatli.</div>
                  </div>
                </div>

                {/* 3. Har kuni yangi */}
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-r from-red-50/80 to-rose-50/40 border border-red-100">
                  <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Leaf className="w-5 h-5 fill-current" />
                  </div>
                  <div>
                    <div className="font-heading font-black text-sm text-stone-900">Har kuni yangi</div>
                    <div className="text-xs text-stone-500 font-medium">Yangi mahsulotlar.</div>
                  </div>
                </div>

                {/* 4. Qulay xizmat */}
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-gradient-to-r from-red-50/80 to-rose-50/40 border border-red-100">
                  <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Truck className="w-5 h-5 fill-current" />
                  </div>
                  <div>
                    <div className="font-heading font-black text-sm text-stone-900">Qulay xizmat</div>
                    <div className="text-xs text-stone-500 font-medium">Tez va ishonchli.</div>
                  </div>
                </div>
              </div>

              {/* Quote Section */}
              <div className="text-center pt-2 pb-1 border-t border-dashed border-stone-200">
                <p className="text-xs italic font-semibold text-stone-700">
                  “Sizning ishonchingiz — bizning muhim ustuvorligimiz!”
                </p>
                <div className="flex items-center justify-center gap-1.5 mt-1.5">
                  <div className="w-6 h-0.5 bg-red-300" />
                  <Heart className="w-3.5 h-3.5 text-red-600 fill-current" />
                  <div className="w-6 h-0.5 bg-red-300" />
                </div>
              </div>

              {/* Store Contacts & Location */}
              <div className="space-y-2 text-xs text-stone-700 bg-stone-50 p-3.5 rounded-2xl border border-stone-200/80">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="font-semibold leading-tight">
                    {receipt.storeAddress}
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-red-600 shrink-0" />
                  <span className="font-bold font-mono">{receipt.storePhone}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-red-600 shrink-0" />
                  <span className="font-semibold">{receipt.workingHours}</span>
                </div>
              </div>

              {/* Bottom Fresh Produce Illustration Banner */}
              <div className="relative rounded-2xl overflow-hidden bg-gradient-to-t from-red-800 to-red-600 p-4 text-center text-white shadow-md">
                <div className="relative z-10 space-y-1">
                  <div className="font-serif italic font-black text-2xl tracking-tight text-white drop-shadow-sm">
                    Sahar.uz
                  </div>
                  <div className="text-xs font-semibold text-amber-200">
                    Sizga yaqin, har doim yoningizda! ❤️
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Jagged Paper Edge */}
            <PaperTornEdge position="bottom" color="#FFFFFF" />
          </div>
        ) : (
          /* ========================================================= */
          /* MAIN POS THERMAL RECEIPT VIEW (Matching 1:1 Reference)   */
          /* ========================================================= */
          <div
            className={`relative bg-white shadow-2xl rounded-2xl overflow-hidden border border-stone-200/90 text-stone-900 transition-all ${
              isBw ? 'filter grayscale contrast-125' : ''
            }`}
          >
            {/* Top Jagged Paper Edge */}
            <PaperTornEdge position="top" color="#FFFFFF" />

            <div className="px-4 sm:px-5 pt-2 pb-5 space-y-3.5">
              {/* 1. BRANDING HEADER: Shopping cart icon BEFORE Sahar.uz */}
              <SaharCartLogo monochrome={isBw} />

              {/* 2. STORE INFORMATION BLOCK: Clean Two-Column Layout */}
              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 pb-2 border-b border-stone-200">
                {/* Left Column: Bosh Do'kon & Address */}
                <div className="space-y-1 pr-1.5 border-r border-stone-200/80">
                  <div className="flex items-center gap-1.5 font-heading font-black text-xs text-stone-900">
                    <Store className={`w-3.5 h-3.5 ${isBw ? 'text-black' : 'text-red-600'} shrink-0`} />
                    <span>{receipt.storeName}</span>
                  </div>
                  <div className="flex items-start gap-1 text-[10px] text-stone-600 leading-tight">
                    <MapPin className={`w-3 h-3 ${isBw ? 'text-black' : 'text-red-600'} shrink-0 mt-0.5`} />
                    <span className="font-medium">{receipt.storeAddress}</span>
                  </div>
                </div>

                {/* Right Column: Date, Time, Receipt #, Cashier */}
                <div className="space-y-1 pl-1 text-[10px] text-stone-700">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3 h-3 text-stone-500 shrink-0" />
                    <span className="font-mono font-semibold">
                      {receipt.date} {receipt.time}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <FileText className="w-3 h-3 text-stone-500 shrink-0" />
                    <span className="font-mono font-bold text-stone-900 truncate">
                      Chek №: {receipt.receiptNumber}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <User className="w-3 h-3 text-stone-500 shrink-0" />
                    <span className="truncate">
                      Kassir: <strong className="text-stone-900">{receipt.cashier}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. SAHAR.UZ SERVICE FEATURES (4 Compact Icons in a Row) */}
              <div className="grid grid-cols-4 gap-1 text-center py-1 border-b border-stone-200">
                {/* 1. Arzon narxlar */}
                <div className="flex flex-col items-center">
                  <div
                    className={`w-7 h-7 rounded-xl ${
                      isBw ? 'bg-stone-200 text-black' : 'bg-red-600 text-white'
                    } flex items-center justify-center mb-1 shadow-xs`}
                  >
                    <Tag className="w-3.5 h-3.5 fill-current" />
                  </div>
                  <span className="text-[8px] font-black tracking-tight text-stone-800 uppercase leading-none">
                    ARZON<br />NARXLAR
                  </span>
                </div>

                {/* 2. Sifatli mahsulot */}
                <div className="flex flex-col items-center">
                  <div
                    className={`w-7 h-7 rounded-xl ${
                      isBw ? 'bg-stone-200 text-black' : 'bg-red-600 text-white'
                    } flex items-center justify-center mb-1 shadow-xs`}
                  >
                    <Award className="w-3.5 h-3.5 fill-current" />
                  </div>
                  <span className="text-[8px] font-black tracking-tight text-stone-800 uppercase leading-none">
                    SIFATLI<br />MAHSULOT
                  </span>
                </div>

                {/* 3. Har kuni yangi */}
                <div className="flex flex-col items-center">
                  <div
                    className={`w-7 h-7 rounded-xl ${
                      isBw ? 'bg-stone-200 text-black' : 'bg-red-600 text-white'
                    } flex items-center justify-center mb-1 shadow-xs`}
                  >
                    <Leaf className="w-3.5 h-3.5 fill-current" />
                  </div>
                  <span className="text-[8px] font-black tracking-tight text-stone-800 uppercase leading-none">
                    HAR KUNI<br />YANGI
                  </span>
                </div>

                {/* 4. Qulay xizmat */}
                <div className="flex flex-col items-center">
                  <div
                    className={`w-7 h-7 rounded-xl ${
                      isBw ? 'bg-stone-200 text-black' : 'bg-red-600 text-white'
                    } flex items-center justify-center mb-1 shadow-xs`}
                  >
                    <Truck className="w-3.5 h-3.5 fill-current" />
                  </div>
                  <span className="text-[8px] font-black tracking-tight text-stone-800 uppercase leading-none">
                    QULAY<br />XIZMAT
                  </span>
                </div>
              </div>

              {/* 4. RECEIPT PRODUCT TABLE */}
              <div className="space-y-1">
                {/* Table Header: Crimson background with white text */}
                <div
                  className={`grid grid-cols-12 gap-1 px-2 py-1.5 rounded-lg ${
                    isBw ? 'bg-black text-white' : 'bg-[#A3080C] text-white'
                  } text-[10px] font-bold uppercase tracking-wider`}
                >
                  <div className="col-span-1 text-center">№</div>
                  <div className="col-span-5 text-left">Mahsulot nomi</div>
                  <div className="col-span-2 text-center">Soni</div>
                  <div className="col-span-2 text-right">Narxi</div>
                  <div className="col-span-2 text-right">Summa</div>
                </div>

                {/* Product Table Rows */}
                <div className="divide-y divide-stone-150 text-[11px] font-medium text-stone-800">
                  {(receipt.items || []).map((it, idx) => (
                    <div key={it.id || idx} className="grid grid-cols-12 gap-1 px-2 py-2 items-center hover:bg-stone-50">
                      <div className="col-span-1 text-center font-mono text-stone-500 font-bold">{idx + 1}</div>
                      <div className="col-span-5 text-left font-bold text-stone-900 truncate">
                        {it.productName}
                      </div>
                      <div className="col-span-2 text-center font-mono">{it.quantity}</div>
                      <div className="col-span-2 text-right font-mono text-stone-600 text-[10px]">
                        {it.price.toLocaleString('uz-UZ')}
                      </div>
                      <div className="col-span-2 text-right font-mono font-black text-stone-900">
                        {it.total.toLocaleString('uz-UZ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 5. PAYMENT SUMMARY */}
              <div className="space-y-1.5 pt-2 border-t border-stone-200 text-xs">
                {/* Jami to'lov */}
                <div className="flex items-center justify-between">
                  <span className="font-heading font-black text-stone-900 text-sm">Jami to‘lov:</span>
                  <span
                    className={`font-heading font-black text-base ${
                      isBw ? 'text-black' : 'text-red-600'
                    } font-mono`}
                  >
                    {receipt.totalAmount?.toLocaleString('uz-UZ')} so‘m
                  </span>
                </div>

                {/* To'lov usuli */}
                <div className="flex items-center justify-between text-stone-700 text-xs">
                  <span className="font-bold">To‘lov usuli:</span>
                  <span className="font-bold text-stone-900">{receipt.paymentMethod}</span>
                </div>

                {/* Mijoz */}
                <div className="flex items-center justify-between text-stone-700 text-xs">
                  <span className="font-bold">Mijoz:</span>
                  <span className="font-semibold text-stone-900 truncate max-w-[200px]">
                    {receipt.customer}
                  </span>
                </div>

                {/* Cashback Highlight Box */}
                <div
                  className={`flex items-center justify-between p-2.5 rounded-xl ${
                    isBw
                      ? 'bg-stone-100 border border-stone-300 text-black'
                      : 'bg-red-50/80 border border-red-200/80 text-red-700'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-heading font-black text-xs">
                    <Gift className={`w-4 h-4 ${isBw ? 'text-black' : 'text-red-600'} shrink-0`} />
                    <span>Hisoblangan keshbek:</span>
                  </div>
                  <span
                    className={`font-heading font-black text-sm ${
                      isBw ? 'text-black' : 'text-red-600'
                    } font-mono`}
                  >
                    +{receipt.cashbackEarned?.toLocaleString('uz-UZ')} so‘m
                  </span>
                </div>
              </div>

              {/* 6. CUSTOMER THANK-YOU */}
              <div className="text-center pt-1 pb-1">
                <div className="flex items-center justify-center gap-1 text-xs font-black text-stone-900">
                  <Heart className={`w-3.5 h-3.5 ${isBw ? 'text-black' : 'text-red-600'} fill-current`} />
                  <span>Sizga tashakkur!</span>
                </div>
                <p className="text-[10px] text-stone-600 font-medium italic mt-0.5">
                  “Sodiq mijozlarimiz bilan birga o‘sishda davom etamiz!”
                </p>
              </div>

              {/* 7. MINI APP PROMOTION BANNER */}
              <div
                className={`relative rounded-2xl overflow-hidden p-3 ${
                  isBw
                    ? 'bg-stone-900 text-white'
                    : 'bg-gradient-to-r from-[#A3080C] via-[#B91C1C] to-[#C81E1E] text-white shadow-md'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="font-heading font-black text-sm tracking-tight text-white leading-tight">
                      Sahar.uz
                    </div>
                    <div className="font-heading font-bold text-xs text-amber-200 leading-tight">
                      mini ilovani oching!
                    </div>
                    <div className="text-[9px] text-white/90 leading-tight max-w-[170px]">
                      Maxsus takliflar, keshbek va yangi mahsulotlar uchun!
                    </div>
                    <div className="pt-1">
                      <a
                        href="https://t.me/SaharUz_bot"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-red-700 text-[10px] font-black uppercase shadow-xs hover:bg-amber-100 transition-all"
                      >
                        <Smartphone className="w-3 h-3" />
                        <span>Hozir oching!</span>
                      </a>
                    </div>
                  </div>

                  {/* Smartphone + Fresh Groceries Mockup Graphic */}
                  <div className="relative shrink-0 w-24 h-24 flex items-center justify-center">
                    {/* Phone frame */}
                    <div className="w-14 h-22 rounded-xl bg-stone-950 border-2 border-stone-800 p-0.5 shadow-lg flex flex-col items-center justify-center relative overflow-hidden">
                      <div className="w-3 h-0.5 bg-stone-700 rounded-full mb-1" />
                      <div className="w-full flex-1 bg-gradient-to-b from-amber-50 to-orange-100 rounded-lg flex flex-col items-center justify-center p-1 text-center">
                        <svg className="w-4 h-4 text-red-600 mb-0.5" viewBox="0 0 24 24" fill="currentColor">
                          <circle cx="9" cy="21" r="1.5" />
                          <circle cx="20" cy="21" r="1.5" />
                          <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" fill="none" stroke="currentColor" strokeWidth="2" />
                        </svg>
                        <span className="text-[7px] font-black text-stone-900 leading-tight">Sahar.uz</span>
                        <span className="text-[5.5px] font-bold text-red-600">mini ilova</span>
                      </div>
                    </div>

                    {/* Fresh Produce Overlay */}
                    <div className="absolute -bottom-1 -right-1 text-lg select-none drop-shadow-md">
                      🥬🍅🥖
                    </div>
                  </div>
                </div>
              </div>

              {/* 8. TELEGRAM BOT & INSTAGRAM SIDE-BY-SIDE QR CODES */}
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-stone-200">
                {/* Left: Telegram Bot (EXACTLY Telegram botimiz @SaharUz_bot) */}
                <div className="flex flex-col items-center text-center p-2 rounded-xl bg-stone-50 border border-stone-200/80">
                  <div className="w-20 h-20 p-1 bg-white rounded-lg border border-stone-200 shadow-2xs mb-1.5 flex items-center justify-center">
                    {telegramQr ? (
                      <img src={telegramQr} alt="Telegram Bot QR" className="w-full h-full object-contain" />
                    ) : (
                      <div className="w-full h-full bg-stone-100 animate-pulse rounded" />
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-black text-stone-900">
                    <Send className={`w-3 h-3 ${isBw ? 'text-black' : 'text-sky-500'} shrink-0`} />
                    <span>Telegram botimiz</span>
                  </div>
                  <a
                    href="https://t.me/SaharUz_bot"
                    target="_blank"
                    rel="noreferrer"
                    className={`text-[10px] font-black font-mono ${
                      isBw ? 'text-black underline' : 'text-red-600'
                    } hover:underline`}
                  >
                    {receipt.telegramBot}
                  </a>
                  <span className="text-[8px] text-stone-500 font-medium mt-0.5 leading-tight">
                    Buyurtma bering,<br />chegirmalar oling!
                  </span>
                </div>

                {/* Right: Instagram (@Sahar_uz_) */}
                <div className="flex flex-col items-center text-center p-2 rounded-xl bg-stone-50 border border-stone-200/80">
                  <div className="w-20 h-20 p-1 bg-white rounded-lg border border-stone-200 shadow-2xs mb-1.5 flex items-center justify-center">
                    {instagramQr ? (
                      <img src={instagramQr} alt="Instagram QR" className="w-full h-full object-contain" />
                    ) : (
                      <div className="w-full h-full bg-stone-100 animate-pulse rounded" />
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-black text-stone-900">
                    <Instagram className={`w-3 h-3 ${isBw ? 'text-black' : 'text-rose-600'} shrink-0`} />
                    <span>Instagram</span>
                  </div>
                  <a
                    href="https://instagram.com/sahar_uz_"
                    target="_blank"
                    rel="noreferrer"
                    className={`text-[10px] font-black font-mono ${
                      isBw ? 'text-black underline' : 'text-red-600'
                    } hover:underline`}
                  >
                    {receipt.instagram}
                  </a>
                  <span className="text-[8px] text-stone-500 font-medium mt-0.5 leading-tight">
                    Yangiliklar va<br />aksiyalar!
                  </span>
                </div>
              </div>

              {/* 9. WATERMARK GROCERY ICONS PATTERN */}
              <div className="pt-1">
                <GroceryWatermarkPattern monochrome={isBw} />
              </div>

              {/* 10. FOOTER: Har kuni siz bilan! ❤️ */}
              <div className="text-center pt-0 pb-1">
                <div
                  className={`font-serif italic font-black text-sm ${
                    isBw ? 'text-black' : 'text-red-600'
                  }`}
                >
                  Har kuni siz bilan! ❤️
                </div>
              </div>
            </div>

            {/* Bottom Jagged Paper Edge */}
            <PaperTornEdge position="bottom" color="#FFFFFF" />
          </div>
        )}
      </div>

      {/* 3. THERMAL PRINTER PRINT STYLESHEET */}
      <style>{`
        @media print {
          @page {
            size: 80mm auto;
            margin: 0;
          }
          body {
            background: #fff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          /* Hide all surrounding app chrome */
          nav, header, footer, aside, .print\\:hidden {
            display: none !important;
          }
          #sahar-pos-receipt-print-area {
            width: 76mm !important;
            max-width: 76mm !important;
            margin: 0 auto !important;
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
          }
        }
      `}</style>
    </div>
  );
};
