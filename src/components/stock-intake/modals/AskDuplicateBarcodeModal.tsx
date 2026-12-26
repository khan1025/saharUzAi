import React from 'react';
import { AlertCircle, Plus, CopyPlus, X } from 'lucide-react';

interface AskDuplicateBarcodeModalProps {
  isOpen: boolean;
  barcode: string;
  productName: string;
  existingQuantity: number;
  newQuantity?: number;
  unit?: string;
  onIncrementExisting: () => void;
  onCreateSeparateRow: () => void;
  onCancel: () => void;
}

export const AskDuplicateBarcodeModal: React.FC<AskDuplicateBarcodeModalProps> = ({
  isOpen,
  barcode,
  productName,
  existingQuantity,
  newQuantity = 1,
  unit = 'dona',
  onIncrementExisting,
  onCreateSeparateRow,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Header */}
        <div className="p-4 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-100 dark:border-amber-900/40 flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-600 dark:text-amber-400 shrink-0">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="flex-1">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              Takroriy shtrix-kod aniqlandi!
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Ushbu mahsulot joriy kirim jadvalida allaqachon mavjud.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Product Info */}
        <div className="p-4 space-y-2 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
            {productName}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
            <span>Shtrix-kod: <strong className="text-slate-700 dark:text-slate-300">{barcode}</strong></span>
            <span>Jadvaldagi miqdor: <strong className="text-amber-600 dark:text-amber-400">{existingQuantity} {unit}</strong></span>
          </div>
        </div>

        {/* Action Choices */}
        <div className="p-4 space-y-2.5">
          {/* Option 1: Increment */}
          <button
            type="button"
            onClick={onIncrementExisting}
            autoFocus
            className="w-full p-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 flex items-center justify-between text-left transition-all cursor-pointer group"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-black text-sm shadow-xs group-hover:scale-105 transition-transform">
                <Plus className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold">Mavjud qator miqdorini oshirish</div>
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  {existingQuantity} + {newQuantity} = <strong>{existingQuantity + newQuantity} {unit}</strong>
                </div>
              </div>
            </div>
            <span className="text-[11px] font-bold bg-white dark:bg-slate-800 px-2 py-1 rounded-md shadow-xs border border-emerald-200 dark:border-emerald-700">
              Enter ↵
            </span>
          </button>

          {/* Option 2: Separate Row */}
          <button
            type="button"
            onClick={onCreateSeparateRow}
            className="w-full p-3 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 border border-blue-200 dark:border-blue-800/60 text-blue-800 dark:text-blue-200 flex items-center justify-between text-left transition-all cursor-pointer group"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-black text-sm shadow-xs group-hover:scale-105 transition-transform">
                <CopyPlus className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold">Alohida yangi qator yaratish</div>
                <div className="text-[11px] text-blue-600 dark:text-blue-400">
                  Boshqa narx, partiya yoki birlik bilan alohida qator
                </div>
              </div>
            </div>
          </button>

          {/* Option 3: Cancel */}
          <button
            type="button"
            onClick={onCancel}
            className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer text-center"
          >
            Bekor qilish (Esc)
          </button>
        </div>
      </div>
    </div>
  );
};
