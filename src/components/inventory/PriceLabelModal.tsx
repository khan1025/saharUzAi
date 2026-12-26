import React, { useState, useRef } from 'react';
import {
  X,
  Printer,
  Copy,
  Check,
  Tag,
  Sliders,
  Sparkles,
  QrCode,
  Barcode,
  Layers,
  FileText,
} from 'lucide-react';
import { Product, PrintJob } from '../../types';
import { inventoryService } from '../../services/inventoryManagementService';
import { haptic } from '../../utils/haptic';

interface PriceLabelModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  onJobCreated?: (job: PrintJob) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const PriceLabelModal: React.FC<PriceLabelModalProps> = ({
  isOpen,
  onClose,
  product,
  onJobCreated,
  showToast,
}) => {
  const [labelSize, setLabelSize] = useState<PrintJob['labelSize']>('58x40');
  const [copies, setCopies] = useState<number>(1);
  const [useCustomPrice, setUseCustomPrice] = useState(false);
  const [customPrice, setCustomPrice] = useState<number | ''>('');
  const [format, setFormat] = useState<'BARCODE' | 'QR'>('BARCODE');
  const [copiedEscPos, setCopiedEscPos] = useState(false);
  const [showEscPosModal, setShowEscPosModal] = useState(false);

  const printAreaRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !product) return null;

  const currentPrice = product.price || 0;
  const effectivePrice = useCustomPrice && customPrice ? Number(customPrice) : currentPrice;
  const barcodeValue = product.barcode || product.sku || `47800${product.id.slice(-6)}`;
  const weightVolume = product.weight_volume || product.weightVolume || '';

  const handlePrintBrowser = () => {
    haptic.impact('medium');
    const job = inventoryService.createPriceLabelPrintJob({
      productId: product.id,
      copies,
      labelSize,
      customPrice: useCustomPrice && customPrice ? Number(customPrice) : undefined,
      includeBarcode: format === 'BARCODE',
      includeQrCode: format === 'QR',
    });

    if (job && onJobCreated) {
      onJobCreated(job);
    }

    // Trigger window.print
    window.print();
    showToast(`Chop etish yuborildi: ${copies} ta yorliq`, 'success');
  };

  const handleCopyEscPos = () => {
    haptic.impact('light');
    const job: PrintJob = {
      id: `preview-job`,
      productId: product.id,
      productName: product.name_uz || product.nameUz || '',
      barcode: barcodeValue,
      weightVolume,
      price: currentPrice,
      customPrice: useCustomPrice && customPrice ? Number(customPrice) : undefined,
      copies,
      labelSize,
      includeBarcode: format === 'BARCODE',
      includeQrCode: format === 'QR',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };

    const cmd = inventoryService.generateEscPosCommandString(job);
    navigator.clipboard.writeText(cmd).then(() => {
      setCopiedEscPos(true);
      showToast('ESC/POS buyruqlari xotiraga nusxalandi (Printer Bridge tayyor)', 'success');
      setTimeout(() => setCopiedEscPos(false), 2500);
    });
  };

  // Helper to render pure vector SVG Barcode stripes
  const renderSvgBarcode = (code: string) => {
    // Generate deterministic bar widths from string chars
    const bars: boolean[] = [true, false, true]; // start guard
    for (let i = 0; i < code.length; i++) {
      const charCode = code.charCodeAt(i);
      bars.push(charCode % 2 === 0, charCode % 3 === 0, charCode % 4 === 0, true, false);
    }
    bars.push(true, false, true, true); // end guard

    return (
      <div className="flex flex-col items-center">
        <svg
          viewBox={`0 0 ${bars.length * 3} 40`}
          className="w-full h-10 max-w-[200px]"
          preserveAspectRatio="none"
        >
          {bars.map((isBar, idx) =>
            isBar ? (
              <rect
                key={idx}
                x={idx * 3}
                y="0"
                width="2.2"
                height="40"
                fill="currentColor"
                className="text-zinc-900 dark:text-zinc-100 print:text-black"
              />
            ) : null
          )}
        </svg>
        <span className="font-mono text-[10px] tracking-widest text-zinc-600 dark:text-zinc-400 print:text-black mt-0.5">
          {code}
        </span>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col my-auto max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-600/10 dark:bg-red-600/20 text-red-600 flex items-center justify-center">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-zinc-900 dark:text-zinc-100">
                Narx Yorlig‘i Chop Etish
              </h3>
              <p className="text-xs text-zinc-500">
                Do‘kon peshtaxtasi va mini termal printer uchun
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* 1. Live Label Preview Card */}
          <div>
            <label className="text-xs font-bold text-zinc-500 uppercase tracking-wider block mb-2">
              Jonli Yorliq Ko‘rinishi (Oldindan Ko‘rish)
            </label>
            <div className="p-6 bg-zinc-100 dark:bg-zinc-950 rounded-2xl flex items-center justify-center">
              {/* Thermal Label Representation */}
              <div
                ref={printAreaRef}
                id="printable-price-label"
                className={`bg-white text-black p-4 rounded-xl shadow-md border border-zinc-300 flex flex-col justify-between items-center text-center transition-all ${
                  labelSize === '58x40'
                    ? 'w-64 h-44'
                    : labelSize === '40x30'
                    ? 'w-56 h-36 p-3'
                    : 'w-64 min-h-48'
                }`}
              >
                {/* Brand Header */}
                <div className="w-full flex items-center justify-between border-b border-zinc-200 pb-1">
                  <span className="font-black text-[11px] tracking-wider text-red-600">
                    SAHAR.UZ
                  </span>
                  <span className="text-[9px] text-zinc-500">Bosh do‘kon</span>
                </div>

                {/* Product Name & Weight */}
                <div className="my-1.5 w-full">
                  <h4 className="font-extrabold text-sm text-zinc-900 leading-snug line-clamp-2">
                    {product.name_uz || product.nameUz}
                  </h4>
                  {weightVolume && (
                    <span className="inline-block text-[11px] font-semibold text-zinc-600 mt-0.5">
                      {weightVolume}
                    </span>
                  )}
                </div>

                {/* Price Display */}
                <div className="my-1">
                  <div className="flex items-baseline justify-center gap-1">
                    <span className="font-black text-2xl tracking-tight text-zinc-950">
                      {effectivePrice.toLocaleString()}
                    </span>
                    <span className="text-xs font-bold text-zinc-700">so‘m</span>
                  </div>
                  {useCustomPrice && (
                    <span className="text-[9px] font-bold text-amber-600 uppercase tracking-wide">
                      Aksiya / Maxsus narx
                    </span>
                  )}
                </div>

                {/* Barcode / QR Visual */}
                <div className="w-full mt-1">
                  {format === 'BARCODE' ? (
                    renderSvgBarcode(barcodeValue)
                  ) : (
                    <div className="flex items-center justify-center gap-2 py-1">
                      <div className="w-10 h-10 border border-zinc-800 flex items-center justify-center p-0.5">
                        <QrCode className="w-8 h-8 text-black" />
                      </div>
                      <span className="font-mono text-[9px] text-zinc-700">{barcodeValue}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Format & Size Controls */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                Yorliq O‘lchami
              </label>
              <select
                value={labelSize}
                onChange={(e) => setLabelSize(e.target.value as any)}
                className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100"
              >
                <option value="58x40">58 × 40 mm (Standart)</option>
                <option value="40x30">40 × 30 mm (Kichik)</option>
                <option value="58mm_thermal">58 mm Termo lenta</option>
                <option value="80mm_thermal">80 mm Termo lenta</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                Kod Formati
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setFormat('BARCODE')}
                  className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 border transition-all ${
                    format === 'BARCODE'
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  <Barcode className="w-3.5 h-3.5" />
                  <span>Shtrix-kod</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('QR')}
                  className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 border transition-all ${
                    format === 'QR'
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>QR Kod</span>
                </button>
              </div>
            </div>
          </div>

          {/* 3. Copies Count */}
          <div className="grid grid-cols-2 gap-3 items-center">
            <div>
              <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                Chop etish soni (nusxalar)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCopies((c) => Math.max(1, c - 1))}
                  className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 font-bold flex items-center justify-center text-base"
                >
                  -
                </button>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={copies}
                  onChange={(e) => setCopies(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-16 text-center bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl py-2 text-sm font-bold text-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => setCopies((c) => c + 1)}
                  className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 font-bold flex items-center justify-center text-base"
                >
                  +
                </button>
              </div>
            </div>

            {/* Quick Copies Pills */}
            <div className="flex gap-1.5 flex-wrap pt-4">
              {[5, 10, 20, 50].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setCopies(num)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                    copies === num
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-black border-transparent'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  {num} ta
                </button>
              ))}
            </div>
          </div>

          {/* 4. Custom Promotional Price Option */}
          <div className="p-3.5 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-2xl space-y-2">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useCustomPrice}
                onChange={(e) => setUseCustomPrice(e.target.checked)}
                className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 border-zinc-300"
              />
              <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                Aksiya / Maxsus narx yorlig‘i chiqarish (Bazaviy narxni o‘zgartirmaydi)
              </span>
            </label>

            {useCustomPrice && (
              <div className="pt-1 flex items-center gap-2">
                <input
                  type="number"
                  placeholder="Masalan: 7000"
                  value={customPrice}
                  onChange={(e) =>
                    setCustomPrice(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                />
                <span className="text-xs font-bold text-zinc-500 whitespace-nowrap">so‘m</span>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 bg-zinc-50 dark:bg-zinc-900/50">
          <button
            type="button"
            onClick={handleCopyEscPos}
            className="px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 text-zinc-700 dark:text-zinc-200 text-xs font-bold flex items-center gap-1.5 transition-colors"
          >
            {copiedEscPos ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            <span>{copiedEscPos ? 'Nusxalandi' : 'ESC/POS Kod'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white text-xs font-bold"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              onClick={handlePrintBrowser}
              className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold flex items-center gap-2 shadow-lg shadow-red-600/30 transition-all active:scale-95"
            >
              <Printer className="w-4 h-4" />
              <span>Chop Etish ({copies} ta)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
