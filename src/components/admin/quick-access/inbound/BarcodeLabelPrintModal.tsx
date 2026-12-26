import React from 'react';
import { X, Printer } from 'lucide-react';

interface BarcodeLabelPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: Array<{
    productName: string;
    barcode: string;
    price: number;
    quantity?: number;
    unit?: string;
  }>;
}

export const BarcodeLabelPrintModal: React.FC<BarcodeLabelPrintModalProps> = ({
  isOpen,
  onClose,
  items,
}) => {
  if (!isOpen || items.length === 0) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl p-6 max-w-2xl w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-stone-200">
          <div>
            <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
              <Printer className="w-5 h-5 text-blue-600" />
              <span>Shtrix-kod va Narx Yorliqlarini Chop Etish</span>
            </h3>
            <p className="text-xs text-stone-500">
              Jami {items.length} xil tovar uchun etiketkalar tayyorlandi
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-600 rounded-xl hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Print Preview Area */}
        <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 print:grid-cols-3 print:gap-2">
            {items.map((item, idx) => (
              <div
                key={idx}
                className="bg-white p-3 rounded-xl border-2 border-stone-800 flex flex-col items-center justify-between text-center space-y-1.5 shadow-xs"
              >
                <div className="text-[10px] font-black uppercase text-stone-400 tracking-wider">
                  SAHAR.UZ SUPERMARKET
                </div>
                <div className="text-xs font-bold text-stone-900 line-clamp-2 leading-tight">
                  {item.productName}
                </div>
                <div className="text-sm font-black text-blue-700">
                  {item.price.toLocaleString('uz-UZ')} so‘m
                </div>

                {/* Barcode visual representation */}
                <div className="w-full bg-stone-100 p-1 rounded-md border border-stone-300 flex flex-col items-center">
                  <div className="font-mono text-xs tracking-widest font-black text-stone-800">
                    {item.barcode || '4780000000000'}
                  </div>
                  {/* CSS simulated barcode stripes */}
                  <div className="h-6 w-full flex items-center justify-center gap-[2px] mt-0.5 overflow-hidden">
                    {Array.from({ length: 28 }).map((_, bIdx) => (
                      <div
                        key={bIdx}
                        className={`h-full bg-stone-900 ${
                          bIdx % 4 === 0
                            ? 'w-1'
                            : bIdx % 3 === 0
                            ? 'w-[2px]'
                            : 'w-[1px]'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="text-[9px] text-stone-400">
                  Birlik: {item.unit || 'dona'}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
          >
            Yopish
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer shadow-md transition-transform active:scale-95"
          >
            <Printer className="w-4 h-4" />
            <span>Chop etish (Print)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
