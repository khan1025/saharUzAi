import React from 'react';
import { PriceLabelData } from './priceLabelDocGenerator';
import { BarcodeDisplay } from './barcodeGenerator';

/**
 * ============================================================================
 * SAHAR.UZ — UNIFIED PRICE LABEL PREVIEW (58 × 40 MM SINGLE SOURCE OF TRUTH)
 * Exact 58:40 aspect ratio visual parity with Canvas, PDF, and Xprinter
 * ============================================================================
 */
interface PriceLabelUnifiedPreviewProps {
  data: PriceLabelData;
  className?: string;
  scale?: number;
}

export const PriceLabelUnifiedPreview: React.FC<PriceLabelUnifiedPreviewProps> = ({
  data,
  className = '',
}) => {
  return (
    <div
      className={`bg-white text-black p-3 rounded-2xl shadow-xl border border-zinc-300 select-none flex flex-col justify-between overflow-hidden aspect-[58/40] w-full max-w-[290px] ${className}`}
      style={{
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      }}
    >
      {/* 1. HEADER: SAHAR.UZ SUPERMARKET + AKSIYA BADGE */}
      <div className="flex items-center justify-between border-b-2 border-black pb-1 text-[9px] font-black tracking-wider uppercase">
        <div className="flex items-center gap-1.5">
          <span className="px-1.5 py-0.5 bg-black text-white rounded font-extrabold text-[8px] tracking-normal">
            SAHAR
          </span>
          <span className="truncate">{data.storeName || 'SAHAR.UZ SUPERMARKET'}</span>
        </div>
        {data.isPromo && (
          <span className="px-1.5 py-0.5 bg-red-600 text-white rounded font-black text-[8px] shrink-0 tracking-normal">
            AKSIYA
          </span>
        )}
      </div>

      {/* 2. PRODUCT NAME & BRAND/UNIT */}
      <div className="space-y-0.5 pt-0.5">
        <div className="font-black text-black leading-tight text-[12px] line-clamp-2">
          {data.productName}
        </div>
        <div className="flex items-center justify-between text-[9px] font-semibold text-zinc-600 pt-0.5">
          <span>{data.unit || data.weightVolume || '1 dona'}</span>
          {data.brand && (
            <span className="font-extrabold uppercase text-zinc-800 tracking-wide text-[9px]">
              {data.brand}
            </span>
          )}
        </div>
      </div>

      {/* 3. PRICE SECTION */}
      <div className="py-1.5 my-0.5 bg-zinc-50 rounded-xl border border-zinc-200 text-center flex flex-col items-center justify-center">
        {data.isPromo && data.oldPrice ? (
          <div className="flex items-center gap-1.5 leading-none mb-0.5">
            <span className="text-[10px] text-zinc-400 line-through font-bold">
              {data.oldPrice.toLocaleString('uz-UZ')} so‘m
            </span>
            <span className="text-[8px] font-black text-red-600 bg-red-100 px-1 py-0.2 rounded">
              AKSIYA
            </span>
          </div>
        ) : null}

        <div className="flex items-baseline justify-center gap-1 font-heading font-black text-black tracking-tight leading-none">
          <span className="text-xl">
            {data.price.toLocaleString('uz-UZ')}
          </span>
          <span className="text-[10px] font-bold uppercase text-zinc-700">so‘m</span>
        </div>
      </div>

      {/* 4. BARCODE & DIGITS */}
      <div className="flex flex-col items-center justify-center pt-0.5">
        {data.barcode ? (
          <BarcodeDisplay
            code={data.barcode}
            type="AUTO"
            height={28}
            fontSize={8}
            className="w-full"
          />
        ) : (
          <div className="py-1 px-2.5 bg-zinc-100 rounded text-[8px] font-mono text-zinc-500 text-center">
            {data.sku ? `SKU: ${data.sku}` : '[SHTRIX-KODSIZ TOVAR]'}
          </div>
        )}
      </div>

      {/* 5. FOOTER: STORE CODE & DATE */}
      <div className="flex items-center justify-between text-[7px] text-zinc-500 pt-1 border-t border-zinc-200 font-mono font-semibold">
        <span>{data.storeCode || 'DO‘KON #01'}</span>
        <span>{data.date || '06/10/2026'}</span>
      </div>
    </div>
  );
};

/**
 * Re-export as CanonicalPriceLabel (Single Source of Truth)
 */
export const CanonicalPriceLabel = PriceLabelUnifiedPreview;
