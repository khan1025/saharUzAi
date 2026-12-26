import React, { useState } from 'react';
import { FileSpreadsheet, X, Check, AlertCircle } from 'lucide-react';
import { InboundReceiptItem } from '../../../types';

interface ClipboardPasteModalProps {
  isOpen: boolean;
  onImport: (items: InboundReceiptItem[]) => void;
  onClose: () => void;
}

export const ClipboardPasteModal: React.FC<ClipboardPasteModalProps> = ({
  isOpen,
  onImport,
  onClose,
}) => {
  const [rawText, setRawText] = useState('');
  const [parsedPreview, setParsedPreview] = useState<InboundReceiptItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleParse = () => {
    setError(null);
    if (!rawText.trim()) {
      setError('Matn bo‘sh');
      return;
    }

    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const results: InboundReceiptItem[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Split by tab (Excel/Sheets) or semicolon/comma
      const parts = line.includes('\t')
        ? line.split('\t')
        : line.includes(';')
        ? line.split(';')
        : line.split(',');

      const cleanParts = parts.map((p) => p.trim());
      if (cleanParts.length === 0) continue;

      // Structure heuristic:
      // Option A: Name, Barcode, Qty, Unit, CostPrice, SalePrice
      // Option B: Barcode, Name, Qty, CostPrice
      // Option C: Name, Qty, CostPrice
      let name = cleanParts[0];
      let barcode = '';
      let qty = 1;
      let unit = 'dona';
      let cost = 0;
      let sale = 0;

      if (/^\d{8,14}$/.test(cleanParts[0]) && cleanParts.length > 1) {
        barcode = cleanParts[0];
        name = cleanParts[1];
        qty = parseFloat(cleanParts[2]?.replace(',', '.')) || 1;
        cost = parseFloat(cleanParts[3]?.replace(/[^\d.]/g, '')) || 0;
        sale = parseFloat(cleanParts[4]?.replace(/[^\d.]/g, '')) || 0;
      } else {
        name = cleanParts[0];
        if (cleanParts.length >= 2 && /^\d{8,14}$/.test(cleanParts[1])) {
          barcode = cleanParts[1];
          qty = parseFloat(cleanParts[2]?.replace(',', '.')) || 1;
          cost = parseFloat(cleanParts[3]?.replace(/[^\d.]/g, '')) || 0;
          sale = parseFloat(cleanParts[4]?.replace(/[^\d.]/g, '')) || 0;
        } else {
          qty = parseFloat(cleanParts[1]?.replace(',', '.')) || 1;
          cost = parseFloat(cleanParts[2]?.replace(/[^\d.]/g, '')) || 0;
          sale = parseFloat(cleanParts[3]?.replace(/[^\d.]/g, '')) || 0;
        }
      }

      if (name) {
        results.push({
          id: `item-clip-${Date.now()}-${i}`,
          productName: name,
          barcode: barcode || undefined,
          quantity: qty,
          unit,
          costPrice: cost,
          salePrice: sale > 0 ? sale : undefined,
          totalPurchaseAmount: Math.round(qty * cost),
        });
      }
    }

    if (results.length === 0) {
      setError('Hech qanday mahsulot qatori aniqlanmadi');
      return;
    }

    setParsedPreview(results);
  };

  const handleConfirmImport = () => {
    onImport(parsedPreview);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-2xl w-full border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600 rounded-xl">
              <FileSpreadsheet className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-sm">Excel / Google Sheets’dan nusxalab qo‘yish</h3>
              <p className="text-[11px] text-slate-400">Jadval qatorlarini Ctrl+V orqali ommaviy joylashtiring</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1 text-xs">
          <div className="text-slate-600 dark:text-slate-300">
            Excel yoki Google Sheets’dan qatorlarni belgilab nusxa oling (Ctrl+C) va quyidagi maydonga joylang (Ctrl+V):
          </div>

          <textarea
            rows={6}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setParsedPreview([]);
            }}
            placeholder={`Coca-Cola 0.5L\t478000123456\t10\t7000\t9000\nFanta 0.5L\t478000654321\t15\t7000\t9000\nSnickers 50g\t\t50\t8000\t10000`}
            className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs focus:ring-2 focus:ring-emerald-500 outline-hidden"
          />

          {error && (
            <div className="p-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/40 rounded-lg text-red-600 dark:text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {parsedPreview.length === 0 ? (
            <button
              type="button"
              onClick={handleParse}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
            >
              Matnni tahlil qilish (Parse)
            </button>
          ) : (
            <div className="space-y-2">
              <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                <span>Aniqlangan mahsulotlar ({parsedPreview.length} ta):</span>
                <button
                  type="button"
                  onClick={() => setParsedPreview([])}
                  className="text-[11px] text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  Qayta tahlil qilish
                </button>
              </div>
              <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                {parsedPreview.map((item, idx) => (
                  <div key={idx} className="p-2 flex items-center justify-between text-[11px]">
                    <div>
                      <strong className="text-slate-900 dark:text-white">{item.productName}</strong>
                      {item.barcode && <span className="ml-2 text-slate-400 font-mono">[{item.barcode}]</span>}
                    </div>
                    <div className="flex items-center gap-3">
                      <span>{item.quantity} {item.unit}</span>
                      <span className="font-bold text-blue-600">{item.costPrice.toLocaleString()} so‘m</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 font-bold text-xs cursor-pointer"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            disabled={parsedPreview.length === 0}
            onClick={handleConfirmImport}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>Kirim jadvaliga qo‘shish ({parsedPreview.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
};
