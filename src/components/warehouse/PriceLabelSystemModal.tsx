import React, { useState } from 'react';
import {
  Printer,
  Tag,
  QrCode,
  Barcode,
  Layers,
  Check,
  X,
  Copy,
  ChevronLeft,
  ChevronRight,
  Eye,
  Sliders,
  CheckCircle2,
  RefreshCw,
  ArrowRight,
} from 'lucide-react';
import { Product, ProductPackaging } from '../../types';
import { warehouseService } from '../../services/warehouseService';

interface PriceLabelSystemModalProps {
  product: Product;
  selectedPackaging?: ProductPackaging | null;
  initialCopies?: number;
  onClose: () => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export type LabelFormatType =
  | '58x40_standard'
  | '58x60_large'
  | '58x40_promo'
  | '100x40_shelf'
  | 'a4_sheet'
  | '58x40_qr';

export const PriceLabelSystemModal: React.FC<PriceLabelSystemModalProps> = ({
  product,
  selectedPackaging,
  initialCopies = 10,
  onClose,
  showToast,
}) => {
  const [viewStep, setViewStep] = useState<'settings' | 'preview' | 'printing' | 'printed'>('settings');
  const [activeTab, setActiveTab] = useState<'andoza' | 'sozlamalar'>('andoza');
  const [selectedFormat, setSelectedFormat] = useState<LabelFormatType>('58x40_standard');
  const [copies, setCopies] = useState<number>(initialCopies);
  const [selectedPrinter, setSelectedPrinter] = useState<string>('Xprinter XP-420B (USB)');
  const [autoCut, setAutoCut] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);

  const packagings = warehouseService.getDefaultPackagingsForProduct(product);
  const [activePkgId, setActivePkgId] = useState<string>(
    selectedPackaging?.id || packagings[0]?.id || ''
  );

  const currentPkg = packagings.find((p) => p.id === activePkgId) || selectedPackaging || packagings[0];
  const price = currentPkg?.sellingPrice ?? product.price ?? 2000;
  const barcode = currentPkg?.barcode || product.barcode || `47800${product.id.slice(-6)}`;
  const productName = product.name_uz || product.nameUz || 'Snickers Chocolate 50g';
  const weightVolume = product.weight_volume || product.weightVolume || '50 g';

  const labelFormats: Array<{
    id: LabelFormatType;
    title: string;
    size: string;
    icon: string;
    isPromo?: boolean;
  }> = [
    { id: '58x40_standard', title: 'Standart', size: '58×40 mm', icon: 'tag' },
    { id: '58x60_large', title: 'Katta', size: '58×60 mm', icon: 'layers' },
    { id: '58x40_promo', title: 'Aksiya', size: '58×40 mm', icon: 'sale', isPromo: true },
    { id: '100x40_shelf', title: 'Raf yorliq', size: '100×40 mm', icon: 'shelf' },
    { id: 'a4_sheet', title: 'A4 varaq', size: '210×297 mm', icon: 'file' },
    { id: '58x40_qr', title: 'QR yorliq', size: '58×40 mm', icon: 'qr' },
  ];

  const handleExecutePrint = () => {
    setIsPrinting(true);
    setTimeout(() => {
      setIsPrinting(false);
      setViewStep('printed');
      showToast?.(`${copies} ta yorliq muvaffaqiyatli chop etildi!`, 'success');
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Header matching Screenshot 7-10 */}
        <div className="px-5 py-3.5 bg-red-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            {viewStep !== 'settings' && (
              <button
                type="button"
                onClick={() => setViewStep(viewStep === 'printed' ? 'printing' : viewStep === 'printing' ? 'preview' : 'settings')}
                className="p-1 -ml-1 rounded-lg hover:bg-white/20"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <div>
              <h2 className="font-extrabold text-sm sm:text-base tracking-tight">
                {viewStep === 'settings'
                  ? 'Narx yorliqlari'
                  : viewStep === 'preview'
                  ? 'Yorliq dizayni (ko‘rinishi)'
                  : viewStep === 'printing'
                  ? 'Chop etish'
                  : 'Chop etilgan yorliqlar'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors"
          >
            <X className="w-5 h-5 text-white" />
          </button>
        </div>

        {/* STEP 1: Settings matching Screenshot 7 */}
        {viewStep === 'settings' && (
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
            {/* Tabs */}
            <div className="p-1 bg-stone-100 dark:bg-stone-800 rounded-2xl flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('andoza')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeTab === 'andoza' ? 'bg-red-600 text-white shadow-xs' : 'text-stone-600 dark:text-stone-300'
                }`}
              >
                Andoza tanlash
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('sozlamalar')}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeTab === 'sozlamalar' ? 'bg-red-600 text-white shadow-xs' : 'text-stone-600 dark:text-stone-300'
                }`}
              >
                Sozlamalar
              </button>
            </div>

            {/* Formats Grid matching Screenshot 7 */}
            <div>
              <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block mb-2">
                Yorliq formati:
              </label>
              <div className="grid grid-cols-3 gap-2">
                {labelFormats.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedFormat(f.id)}
                    className={`p-2.5 rounded-2xl border text-center flex flex-col items-center justify-center transition-all cursor-pointer ${
                      selectedFormat === f.id
                        ? 'border-blue-600 bg-blue-50/50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-200 ring-2 ring-blue-600/30 font-bold'
                        : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:border-stone-400'
                    }`}
                  >
                    {f.isPromo ? (
                      <span className="w-8 h-8 rounded-lg bg-red-600 text-white text-[10px] font-black flex items-center justify-center mb-1">
                        SALE
                      </span>
                    ) : f.id === '58x40_qr' ? (
                      <QrCode className="w-6 h-6 text-stone-700 dark:text-stone-300 mb-1" />
                    ) : (
                      <Tag className="w-6 h-6 text-stone-700 dark:text-stone-300 mb-1" />
                    )}
                    <span className="text-[11px] font-extrabold truncate w-full">{f.title}</span>
                    <span className="text-[9px] text-stone-400 font-mono mt-0.5">{f.size}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Packaging and Copies */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  Qadoq turi
                </label>
                <select
                  value={activePkgId}
                  onChange={(e) => setActivePkgId(e.target.value)}
                  className="w-full h-11 px-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl text-xs font-semibold"
                >
                  {packagings.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.name} ({pkg.unitsPerPackage} {pkg.baseUnit || product.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  Chop etish soni
                </label>
                <div className="flex items-center gap-1 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl p-1 h-11">
                  <button
                    type="button"
                    onClick={() => setCopies(Math.max(1, copies - 1))}
                    className="w-8 h-8 rounded-xl bg-stone-100 dark:bg-stone-700 flex items-center justify-center font-bold text-xs"
                  >
                    -
                  </button>
                  <span className="flex-1 text-center font-black text-sm">{copies}</span>
                  <button
                    type="button"
                    onClick={() => setCopies(copies + 1)}
                    className="w-8 h-8 rounded-xl bg-stone-100 dark:bg-stone-700 flex items-center justify-center font-bold text-xs"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Printer selector */}
            <div>
              <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block mb-1">
                Printer
              </label>
              <select
                value={selectedPrinter}
                onChange={(e) => setSelectedPrinter(e.target.value)}
                className="w-full h-11 px-3.5 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl text-xs font-semibold"
              >
                <option value="Xprinter XP-420B (USB)">Xprinter XP-420B (USB)</option>
                <option value="TSC TE200 (Network)">TSC TE200 (Network / Wi-Fi)</option>
                <option value="Zebra ZD220 (Bluetooth)">Zebra ZD220 (Bluetooth)</option>
                <option value="Brauzer orqali (PDF)">Brauzer orqali standart chop etish</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setViewStep('preview')}
              className="w-full py-3.5 bg-red-600 hover:bg-red-700 active:scale-98 text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 transition-all cursor-pointer mt-2"
            >
              <Eye className="w-4 h-4" />
              <span>Yorliqni ko‘rish</span>
            </button>
          </div>
        )}

        {/* STEP 2: Thermal Preview matching Screenshot 8 */}
        {viewStep === 'preview' && (
          <div className="p-5 flex flex-col items-center justify-center space-y-4">
            {/* Realistic Thermal Label Card */}
            <div className="w-full max-w-[280px] bg-white rounded-2xl p-4 shadow-xl border-2 border-stone-300 text-black flex flex-col items-center justify-between min-h-[300px] relative select-none">
              <div className="text-center w-full border-b border-stone-200 pb-2">
                <div className="flex items-center justify-center gap-1 text-red-600 font-black text-sm tracking-tight">
                  <span className="text-base font-black">Sahar.uz</span>
                </div>
                <span className="text-[9px] text-stone-500 font-medium">Sifatli mahsulot — har doim!</span>
              </div>

              <div className="text-center my-2 w-full">
                <div className="text-xs font-black leading-tight truncate">{productName}</div>
                <div className="text-[10px] text-stone-500 mt-0.5">Mars | Shirinliklar</div>
              </div>

              {/* Huge Bold Price */}
              <div className="text-center my-1">
                <div className="text-2xl font-black tracking-tight">{price.toLocaleString()} so‘m</div>
              </div>

              {/* Barcode & Weight badge */}
              <div className="w-full flex items-end justify-between pt-2">
                <div className="flex flex-col items-start">
                  <div className="flex items-center gap-0.5 h-9">
                    {[3, 1, 4, 2, 3, 5, 2, 4, 1, 3, 2, 4, 3, 2].map((w, i) => (
                      <div key={i} className="bg-black h-full" style={{ width: `${w}px` }} />
                    ))}
                  </div>
                  <span className="font-mono text-[9px] tracking-wider mt-0.5">{barcode}</span>
                </div>

                <div className="px-2 py-1 rounded-md border border-stone-300 font-bold text-[10px]">
                  {weightVolume}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setViewStep('printing')}
              className="w-full py-3.5 bg-red-600 hover:bg-red-700 text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 cursor-pointer"
            >
              <span>Chop etish bosqichiga o‘tish</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STEP 3: Printing Dispatch matching Screenshot 9 */}
        {viewStep === 'printing' && (
          <div className="p-5 space-y-4">
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-200 dark:border-emerald-800 flex items-center gap-3">
              <div className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                <Check className="w-4 h-4 stroke-[3]" />
              </div>
              <div>
                <div className="text-xs sm:text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                  Yorliqlar tayyor!
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {copies} ta yorliq chop etish uchun tayyor.
                </div>
              </div>
            </div>

            {/* Product card */}
            <div className="p-3 bg-stone-50 dark:bg-stone-800 rounded-2xl border border-stone-200 flex items-center gap-3">
              <img
                src={product.image}
                alt=""
                className="w-12 h-12 object-contain bg-white rounded-xl p-1"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-black truncate">{productName}</div>
                <div className="text-[11px] text-stone-500">
                  {currentPkg.name} ({currentPkg.unitsPerPackage} {product.unit}) • {weightVolume}
                </div>
              </div>
            </div>

            {/* Dispatch details */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 bg-stone-50 dark:bg-stone-800 rounded-xl border border-stone-200">
                <span className="text-stone-400 block text-[10px]">Chop etish soni:</span>
                <span className="font-extrabold text-base text-red-600">{copies}</span>
              </div>
              <div className="p-3 bg-stone-50 dark:bg-stone-800 rounded-xl border border-stone-200">
                <span className="text-stone-400 block text-[10px]">Printer:</span>
                <span className="font-bold truncate block">{selectedPrinter.split(' ')[0]}</span>
              </div>
            </div>

            {/* Auto Cut Toggle */}
            <div className="p-3 bg-stone-50 dark:bg-stone-800 rounded-xl border border-stone-200 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold">Avto kesish</div>
                <div className="text-[10px] text-stone-400">Har 1 ta yorliqdan keyin</div>
              </div>
              <button
                type="button"
                onClick={() => setAutoCut(!autoCut)}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                  autoCut ? 'bg-red-600' : 'bg-stone-400'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white transition-transform absolute top-0.5 ${
                    autoCut ? 'right-0.5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              disabled={isPrinting}
              onClick={handleExecutePrint}
              className="w-full py-3.5 bg-red-600 hover:bg-red-700 active:scale-98 disabled:opacity-50 text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 cursor-pointer"
            >
              {isPrinting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Printerga yuborilmoqda...</span>
                </>
              ) : (
                <>
                  <Printer className="w-4 h-4" />
                  <span>Chop etish</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* STEP 4: Printed Labels Roll matching Screenshot 10 */}
        {viewStep === 'printed' && (
          <div className="p-5 space-y-4">
            <div className="text-xs font-bold text-stone-500 uppercase tracking-wider text-center">
              Chop etilgan yorliqlar tasmasi (Thermal Roll)
            </div>

            {/* Continuous roll mockup */}
            <div className="max-h-72 overflow-y-auto space-y-3 p-3 bg-stone-100 dark:bg-stone-850 rounded-2xl border border-stone-200 dark:border-stone-700">
              {Array.from({ length: Math.min(6, copies) }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-xl p-3 shadow-md border border-stone-300 text-black flex items-center justify-between select-none"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-black text-red-600 block">Sahar.uz</span>
                    <span className="text-xs font-black truncate block">{productName}</span>
                    <div className="flex items-center gap-1 mt-0.5">
                      <div className="flex items-center gap-0.5 h-4">
                        {[2, 1, 3, 1, 2, 4, 1, 2].map((w, i) => (
                          <div key={i} className="bg-black h-full" style={{ width: `${w}px` }} />
                        ))}
                      </div>
                      <span className="text-[8px] font-mono">{barcode}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-stone-900 block">{price.toLocaleString()} so‘m</span>
                    <span className="text-[9px] text-stone-500 font-bold">{weightVolume}</span>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 bg-stone-900 hover:bg-black text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer shadow-md"
            >
              <span>Yakunlash</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
