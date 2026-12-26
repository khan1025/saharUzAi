import React, { useState, useEffect, useMemo } from 'react';
import { Scale, Edit3, X, Check, RotateCcw, AlertCircle, Calculator } from 'lucide-react';
import { Product } from '../../types';
import {
  normalizeKgWeight,
  formatKgWeight,
  calculateKgLineTotal,
  deriveUnitPriceFromManualTotal,
  parseKgWeightInput,
  parsePositiveAmountInput,
} from '../../utils/kgPricing';

export interface KgPriceOverridePayload {
  product: Product;
  quantity: number;
  customUnitPrice: number;
  isManualTotal: boolean;
  manualFinalTotal?: number;
  reason?: string;
}

interface PosKgPriceEditModalProps {
  isOpen: boolean;
  product: Product | null;
  initialQuantity?: number;
  initialUnitPrice?: number;
  initialIsManualTotal?: boolean;
  initialManualFinalTotal?: number;
  initialReason?: string;
  onConfirm: (payload: KgPriceOverridePayload) => void;
  onClose: () => void;
}

const QUICK_WEIGHTS = [0.25, 0.5, 0.75, 1.0, 1.25, 2.0];
const QUICK_REASONS = ['Tarozi yaxlitlash', 'Kunlik bozor narxi', 'Katta hajm / kelishilgan narx'];

export const PosKgPriceEditModal: React.FC<PosKgPriceEditModalProps> = ({
  isOpen,
  product,
  initialQuantity = 1,
  initialUnitPrice,
  initialIsManualTotal = false,
  initialManualFinalTotal,
  initialReason = '',
  onConfirm,
  onClose,
}) => {
  const [mode, setMode] = useState<'UNIT_PRICE' | 'MANUAL_TOTAL'>('UNIT_PRICE');
  const [weightInput, setWeightInput] = useState<string>('1.000');
  const [priceInput, setPriceInput] = useState<string>('');
  const [manualTotalInput, setManualTotalInput] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    if (!isOpen || !product) return;
    const catalogPrice = Math.max(0, Math.round(Number(product.price) || 0));
    const initQty = initialQuantity > 0 ? normalizeKgWeight(initialQuantity) : 1;
    const initPrice =
      initialUnitPrice && initialUnitPrice > 0 ? Math.round(initialUnitPrice) : catalogPrice;
    const initCalc = calculateKgLineTotal(initQty, initPrice);

    setMode(initialIsManualTotal ? 'MANUAL_TOTAL' : 'UNIT_PRICE');
    setWeightInput(formatKgWeight(initQty));
    setPriceInput(String(initPrice));
    setManualTotalInput(
      initialIsManualTotal && initialManualFinalTotal && initialManualFinalTotal > 0
        ? String(Math.round(initialManualFinalTotal))
        : String(initCalc)
    );
    setReason(initialReason || '');
    setErrorMsg('');
  }, [
    isOpen,
    product,
    initialQuantity,
    initialUnitPrice,
    initialIsManualTotal,
    initialManualFinalTotal,
    initialReason,
  ]);

  const catalogPrice = product ? Math.max(0, Math.round(Number(product.price) || 0)) : 0;
  const availableStock = product ? Number(product.stock_quantity ?? product.stockQuantity ?? 0) : 0;
  const tracksInventory = product
    ? product.track_inventory !== false && !product.allow_backorder
    : false;

  const weightParse = useMemo(() => parseKgWeightInput(weightInput), [weightInput]);
  const parsedWeight = weightParse.valid ? weightParse.value : 0;

  const unitPriceParse = useMemo(
    () => parsePositiveAmountInput(priceInput, '1 kg narxi'),
    [priceInput]
  );
  const parsedUnitPrice = unitPriceParse.valid ? unitPriceParse.value : 0;

  const manualTotalParse = useMemo(
    () => parsePositiveAmountInput(manualTotalInput, 'Yakuniy summa'),
    [manualTotalInput]
  );
  const parsedManualTotal = manualTotalParse.valid ? manualTotalParse.value : 0;

  const calculatedTotal = useMemo(
    () => calculateKgLineTotal(parsedWeight, parsedUnitPrice || catalogPrice),
    [parsedWeight, parsedUnitPrice, catalogPrice]
  );

  const effectiveFinalTotal =
    mode === 'MANUAL_TOTAL' ? parsedManualTotal : calculatedTotal;

  const derivedRatePerKg = useMemo(
    () =>
      mode === 'MANUAL_TOTAL'
        ? deriveUnitPriceFromManualTotal(parsedWeight, parsedManualTotal)
        : parsedUnitPrice,
    [mode, parsedWeight, parsedManualTotal, parsedUnitPrice]
  );

  if (!isOpen || !product) return null;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const checkedWeight = parseKgWeightInput(weightInput);
    if (!checkedWeight.valid) {
      setErrorMsg(
        checkedWeight.error ||
          'Og‘irlik 0 dan katta to‘g‘ri kasr son bo‘lishi kerak (masalan: 0.630 yoki 1.250 kg).'
      );
      return;
    }

    if (tracksInventory && checkedWeight.value > availableStock + 0.0001) {
      setErrorMsg(
        `Omborda yetarli qoldiq mavjud emas (mavjud: ${availableStock} kg, kiritilgan: ${formatKgWeight(checkedWeight.value)} kg).`
      );
      return;
    }

    if (mode === 'UNIT_PRICE') {
      const checkedPrice = parsePositiveAmountInput(priceInput, '1 kg narxi');
      if (!checkedPrice.valid) {
        setErrorMsg(checkedPrice.error || '1 kg narx 0 dan katta bo‘lishi kerak.');
        return;
      }

      const finalCalc = calculateKgLineTotal(checkedWeight.value, checkedPrice.value);
      if (finalCalc <= 0) {
        setErrorMsg('Hisoblangan summa 0 dan katta bo‘lishi kerak.');
        return;
      }

      onConfirm({
        product,
        quantity: checkedWeight.value,
        customUnitPrice: checkedPrice.value,
        isManualTotal: false,
        reason: reason.trim() || undefined,
      });
      return;
    }

    const checkedManualTotal = parsePositiveAmountInput(manualTotalInput, 'Yakuniy summa');
    if (!checkedManualTotal.valid) {
      setErrorMsg(checkedManualTotal.error || 'Yakuniy summa 0 dan katta bo‘lishi kerak.');
      return;
    }

    const effectiveUnitPrice = parsedUnitPrice > 0 ? parsedUnitPrice : catalogPrice;
    if (effectiveUnitPrice <= 0) {
      setErrorMsg('1 kg narx 0 dan katta bo‘lishi kerak.');
      return;
    }

    onConfirm({
      product,
      quantity: checkedWeight.value,
      customUnitPrice: effectiveUnitPrice,
      isManualTotal: true,
      manualFinalTotal: checkedManualTotal.value,
      reason: reason.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 font-sans select-none"
      onClick={onClose}
    >
      <form
        noValidate
        onSubmit={handleConfirm}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#0B1120] border border-slate-700/90 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Modal Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0 mt-0.5">
              <Edit3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-sm font-black text-white truncate">
                  {product.name_uz || product.name}
                </h3>
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/30 text-amber-300 font-mono text-[10px] font-bold">
                  KG
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                Amaldagi narx: <b className="text-emerald-400">{catalogPrice.toLocaleString()} so‘m/kg</b>
                {' • '}Qoldiq: <b className="text-slate-200">{availableStock} kg</b>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-900 rounded-2xl border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('UNIT_PRICE');
                setErrorMsg('');
              }}
              className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'UNIT_PRICE'
                  ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>1 kg narxi bo‘yicha</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('MANUAL_TOTAL');
                if (!manualTotalInput || Number(manualTotalInput) <= 0) {
                  setManualTotalInput(String(calculatedTotal || catalogPrice));
                }
                setErrorMsg('');
              }}
              className={`py-2 px-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'MANUAL_TOTAL'
                  ? 'bg-red-600 text-white shadow-md shadow-red-600/20'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Yakuniy summani kiritish</span>
            </button>
          </div>

          {/* Weight (Decimal KG) Input */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center justify-between">
              <span>Tarozidagi og‘irlik (kg)</span>
              <span className="font-mono text-[10px] text-slate-400">Kasr son: 0.250, 1.250, 2.375</span>
            </label>
            <div className="relative">
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                value={weightInput}
                onChange={(e) => {
                  setWeightInput(e.target.value);
                  setErrorMsg('');
                }}
                onBlur={() => {
                  const res = parseKgWeightInput(weightInput);
                  if (res.valid) {
                    setWeightInput(res.normalized);
                  }
                }}
                placeholder="0.630"
                className="pos-dark-input w-full bg-slate-950 border border-slate-700 focus:border-red-500 rounded-xl px-3.5 py-2.5 pr-12 text-base font-mono font-black text-white focus:text-white caret-white placeholder-[#94A3B8] select-text selection:bg-blue-600 selection:text-white focus:outline-hidden"
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-[#CBD5E1]">
                kg
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {QUICK_WEIGHTS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    setWeightInput(formatKgWeight(w));
                    setErrorMsg('');
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-mono font-bold text-amber-300 cursor-pointer transition-colors"
                >
                  {formatKgWeight(w)} kg
                </button>
              ))}
            </div>
          </div>

          {mode === 'UNIT_PRICE' ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Yangi 1 kg narxi (so‘m/kg)
                </label>
                {parsedUnitPrice !== catalogPrice && (
                  <button
                    type="button"
                    onClick={() => setPriceInput(String(catalogPrice))}
                    className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Asl narx ({catalogPrice.toLocaleString()})</span>
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  value={priceInput}
                  onChange={(e) => {
                    setPriceInput(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder={String(catalogPrice)}
                  autoFocus
                  className="pos-dark-input w-full bg-slate-950 border-2 border-red-500/70 focus:border-red-400 rounded-xl px-3.5 py-2.5 pr-16 text-base font-mono font-black text-white focus:text-white caret-white placeholder-[#94A3B8] select-text selection:bg-blue-600 selection:text-white focus:outline-hidden"
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-[#CBD5E1]">
                  so‘m/kg
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center justify-between">
                <span>Tarozidagi yakuniy summa (so‘m)</span>
                <span className="font-mono text-[10px] text-slate-400">
                  Hisoblangan: {calculatedTotal.toLocaleString()} so‘m
                </span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  value={manualTotalInput}
                  onChange={(e) => {
                    setManualTotalInput(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder={String(calculatedTotal)}
                  autoFocus
                  className="pos-dark-input w-full bg-slate-950 border-2 border-emerald-500/70 focus:border-emerald-400 rounded-xl px-3.5 py-2.5 pr-14 text-base font-mono font-black text-white focus:text-white caret-white placeholder-[#94A3B8] select-text selection:bg-blue-600 selection:text-white focus:outline-hidden"
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-[#CBD5E1]">
                  so‘m
                </span>
              </div>
            </div>
          )}

          {/* Live Calculation Breakdown Box */}
          <div className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span>Hisoblangan summa:</span>
              <span className="font-mono text-slate-200">
                {formatKgWeight(parsedWeight)} kg × {(parsedUnitPrice || catalogPrice).toLocaleString()} ={' '}
                <b>{calculatedTotal.toLocaleString()} so‘m</b>
              </span>
            </div>
            {mode === 'MANUAL_TOTAL' && (
              <div className="flex items-center justify-between text-amber-300">
                <span>Hisoblangan 1 kg stavkasi:</span>
                <span className="font-mono font-bold">≈ {derivedRatePerKg.toLocaleString()} so‘m/kg</span>
              </div>
            )}
            <div className="flex items-baseline justify-between pt-2 border-t border-slate-800">
              <span className="font-black uppercase text-white text-xs">Yakuniy summa:</span>
              <span className="text-xl font-black font-mono text-emerald-400">
                {effectiveFinalTotal.toLocaleString()} <span className="text-xs text-slate-400">so‘m</span>
              </span>
            </div>
          </div>

          {/* Optional Reason Input */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
              Narx o‘zgartirish sababi (ixtiyoriy)
            </label>
            <input
              type="text"
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Masalan: Tarozi yaxlitlash, kunlik narx..."
              className="pos-dark-input w-full bg-slate-950 border border-slate-800 focus:border-slate-600 rounded-xl px-3 py-2 text-xs text-white focus:text-white caret-white placeholder-[#94A3B8] select-text selection:bg-blue-600 selection:text-white focus:outline-hidden"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] text-slate-300 cursor-pointer"
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Ushbu o‘zgarish faqat joriy savdo cheki uchun amal qiladi. Mahsulotning asosiy katalog narxi o‘zgarmaydi va o‘zgarish audit jurnaliga yoziladi.
          </p>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer transition-colors"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            className="py-2.5 rounded-xl bg-red-600 hover:bg-red-500 active:scale-[0.98] text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-red-600/25 cursor-pointer transition-all"
          >
            <Check className="w-4 h-4" />
            <span>Tasdiqlash</span>
          </button>
        </div>
      </form>
    </div>
  );
};

interface PosKgInlineQtyInputProps {
  quantity: number;
  onCommit: (newKg: number) => void;
  className: string;
}

/**
 * Controlled inline KG weight input for cart rows (desktop/tablet/mobile).
 * Accepts arbitrary decimal & comma weights (e.g. 0.63, 0,630, 0.825, 1.375)
 * without triggering native HTML5 stepMismatch popups or deleting the row mid-typing.
 */
export const PosKgInlineQtyInput: React.FC<PosKgInlineQtyInputProps> = ({
  quantity,
  onCommit,
  className,
}) => {
  const [draft, setDraft] = useState<string>(() => formatKgWeight(quantity));
  const [focused, setFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatKgWeight(quantity));
    }
  }, [quantity, focused]);

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const nextVal = e.target.value;
        setDraft(nextVal);
        const res = parseKgWeightInput(nextVal);
        if (res.valid) {
          onCommit(res.value);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const res = parseKgWeightInput(draft);
        if (res.valid) {
          onCommit(res.value);
          setDraft(res.normalized);
        } else {
          setDraft(formatKgWeight(quantity));
        }
      }}
      className={`pos-dark-input ${className}`}
      aria-label="Og‘irlik (kg)"
    />
  );
};

