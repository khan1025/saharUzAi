import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Barcode,
  Keyboard,
  Bluetooth,
  Zap,
  Image as ImageIcon,
  CheckCircle2,
  Trash2,
  Plus,
  Minus,
  ArrowRight,
  Scan,
  RefreshCw,
  X,
} from 'lucide-react';
import { Product } from '../../types';
import { db } from '../../services/database';
import { UniversalBarcodeScannerModal } from '../common/UniversalBarcodeScannerModal';

export interface ScannedItemEntry {
  barcode: string;
  product?: Product;
  name: string;
  quantity: number;
  unit: string;
  image?: string;
  timestamp: string;
}

interface UniversalScannerTabProps {
  onScanComplete: (entry: ScannedItemEntry, isBatch: boolean) => void;
  onProceedBatch: (items: ScannedItemEntry[]) => void;
  onClose?: () => void;
}

export const UniversalScannerTab: React.FC<UniversalScannerTabProps> = ({
  onScanComplete,
  onProceedBatch,
  onClose,
}) => {
  const [activeMode, setActiveMode] = useState<'camera' | 'manual' | 'bluetooth'>('camera');
  const [isTorchOn, setIsTorchOn] = useState(false);
  const [isBatchMode, setIsBatchMode] = useState(true);
  const [manualInput, setManualInput] = useState('');
  const [isLiveCameraOpen, setIsLiveCameraOpen] = useState(false);
  const [scannedItems, setScannedItems] = useState<ScannedItemEntry[]>([
    {
      barcode: '4780012345678',
      name: 'Snickers 50g',
      quantity: 20,
      unit: 'dona',
      image: 'https://images.unsplash.com/photo-1582293041079-7814c2f12063?w=300&auto=format&fit=crop&q=80',
      timestamp: '14:32',
    },
    {
      barcode: '4780012345670',
      name: 'Bounty 57g',
      quantity: 15,
      unit: 'dona',
      image: 'https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?w=300&auto=format&fit=crop&q=80',
      timestamp: '14:31',
    },
    {
      barcode: '5449000000996',
      name: 'Coca-Cola 1.5L',
      quantity: 12,
      unit: 'dona',
      image: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=300&auto=format&fit=crop&q=80',
      timestamp: '14:30',
    },
  ]);
  const [lastScannedFeedback, setLastScannedFeedback] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Bluetooth physical scanner listener
  useEffect(() => {
    let buffer = '';
    let lastKeyTime = Date.now();

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing inside text input
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      const now = Date.now();
      if (now - lastKeyTime > 100) {
        buffer = '';
      }
      lastKeyTime = now;

      if (e.key === 'Enter') {
        if (buffer.length >= 4) {
          handleProcessBarcode(buffer.trim());
          buffer = '';
        }
      } else if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isBatchMode]);

  const handleProcessBarcode = (code: string) => {
    const clean = code.trim();
    if (!clean) return;

    // Search product in DB
    const allProducts = db.getProducts();
    const product = allProducts.find(
      (p) => !p.is_deleted && (p.barcode === clean || p.sku === clean)
    );

    const productName = product?.name_uz || product?.nameUz || (clean === '4780012345678' ? 'Snickers 50g' : `Mahsulot (${clean})`);
    const unit = product?.unit || 'dona';
    const image = product?.image || 'https://images.unsplash.com/photo-1582293041079-7814c2f12063?w=300&auto=format&fit=crop&q=80';

    const entry: ScannedItemEntry = {
      barcode: clean,
      product,
      name: productName,
      quantity: 1,
      unit,
      image,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setScannedItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.barcode === clean);
      if (existingIdx >= 0) {
        const copy = [...prev];
        copy[existingIdx].quantity += 1;
        return copy;
      }
      return [entry, ...prev];
    });

    setLastScannedFeedback(`✓ ${productName}`);
    setTimeout(() => setLastScannedFeedback(null), 2500);

    onScanComplete(entry, isBatchMode);
  };

  const updateQuantity = (idx: number, delta: number) => {
    setScannedItems((prev) => {
      const copy = [...prev];
      const newQty = Math.max(1, copy[idx].quantity + delta);
      copy[idx] = { ...copy[idx], quantity: newQty };
      return copy;
    });
  };

  const removeItem = (idx: number) => {
    setScannedItems((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="flex-1 flex flex-col bg-stone-900 text-white min-h-[550px] relative">
      {/* Top Header */}
      <div className="px-4 py-3 flex items-center justify-between border-b border-stone-800 bg-stone-950/80 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <Scan className="w-5 h-5 text-red-500" />
          <h2 className="text-sm sm:text-base font-extrabold tracking-tight">Tezkor skanerlash</h2>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-stone-400 hover:text-white hover:bg-stone-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Mode Tabs */}
      <div className="p-3 bg-stone-900 flex items-center gap-2 border-b border-stone-800">
        <button
          type="button"
          onClick={() => setActiveMode('camera')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeMode === 'camera'
              ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
              : 'bg-stone-800 text-stone-300 hover:bg-stone-750'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Kamera</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMode('manual')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeMode === 'manual'
              ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
              : 'bg-stone-800 text-stone-300 hover:bg-stone-750'
          }`}
        >
          <Keyboard className="w-3.5 h-3.5" />
          <span>Qo‘lda</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMode('bluetooth')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeMode === 'bluetooth'
              ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
              : 'bg-stone-800 text-stone-300 hover:bg-stone-750'
          }`}
        >
          <Bluetooth className="w-3.5 h-3.5" />
          <span>Bluetooth</span>
        </button>
      </div>

      {/* Main Scanner Viewport matching Screenshot 2 */}
      {activeMode === 'camera' && (
        <div className="relative flex-1 flex flex-col items-center justify-center min-h-[260px] bg-black overflow-hidden p-4">
          {/* Torch & Gallery Icons in Corners */}
          <div className="absolute top-4 left-4 z-20">
            <button
              type="button"
              onClick={() => setIsTorchOn(!isTorchOn)}
              className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-all ${
                isTorchOn ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/50' : 'bg-stone-800/80 text-white hover:bg-stone-700'
              }`}
              title="Fonar"
            >
              <Zap className="w-5 h-5 fill-current" />
            </button>
          </div>

          <div className="absolute top-4 right-4 z-20">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-10 h-10 rounded-2xl bg-stone-800/80 text-white hover:bg-stone-700 flex items-center justify-center transition-all"
              title="Galereyadan rasm yuklash"
            >
              <ImageIcon className="w-5 h-5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  // Simulate image scan detection
                  handleProcessBarcode('4780012345678');
                }
              }}
            />
          </div>

          {/* Central Target Viewfinder Box with Laser Animation */}
          <div className="relative w-64 h-48 border-2 border-red-500 rounded-3xl p-2 flex flex-col items-center justify-center bg-stone-950/40 backdrop-blur-2xs shadow-2xl">
            {/* Corner Markers */}
            <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-red-500 rounded-tl-xl" />
            <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-red-500 rounded-tr-xl" />
            <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-red-500 rounded-bl-xl" />
            <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-red-500 rounded-br-xl" />

            {/* Laser scanning bar */}
            <div className="absolute left-3 right-3 h-0.5 bg-red-500 shadow-md shadow-red-500 animate-bounce" />

            {/* Sample Barcode graphic */}
            <div className="w-44 h-24 bg-white rounded-xl p-2 flex flex-col items-center justify-between text-black">
              <span className="text-[10px] font-black tracking-widest text-red-600">SNICKERS</span>
              <div className="w-full flex items-center justify-center gap-1 h-10">
                {[4, 2, 6, 2, 4, 8, 3, 5, 2, 6, 4, 3, 5, 2, 4].map((w, idx) => (
                  <div key={idx} className="bg-black h-full" style={{ width: `${w}px` }} />
                ))}
              </div>
              <span className="text-[10px] font-mono tracking-widest">4 780012 345678</span>
            </div>

            <p className="text-[11px] font-bold text-stone-300 mt-2 text-center">
              Shtrix-kodni ramka ichiga o‘rnating
            </p>
          </div>

          {/* Camera Buttons: Live Camera Scan & Simulation */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setIsLiveCameraOpen(true)}
              className="py-2.5 px-4 rounded-xl bg-linear-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 active:scale-95 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-red-600/30 transition-all cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>📷 Jonli kamerani ochish</span>
            </button>

            <button
              type="button"
              onClick={() => handleProcessBarcode('4780012345678')}
              className="py-2.5 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 active:scale-95 text-stone-300 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border border-stone-700"
            >
              <Scan className="w-3.5 h-3.5" />
              <span>Simulyatsiya (Snickers)</span>
            </button>
          </div>
        </div>
      )}

      {activeMode === 'manual' && (
        <div className="p-4 bg-stone-900 flex flex-col gap-3">
          <label className="text-xs font-bold text-stone-300">
            Shtrix-kod yoki SKU kodini kiriting:
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleProcessBarcode(manualInput);
                  setManualInput('');
                }
              }}
              placeholder="Masalan: 4780012345678"
              className="flex-1 h-12 px-4 bg-stone-800 border border-stone-700 rounded-2xl text-sm font-mono text-white focus:border-red-500 focus:outline-hidden"
            />
            <button
              type="button"
              onClick={() => {
                handleProcessBarcode(manualInput);
                setManualInput('');
              }}
              className="px-5 bg-red-600 hover:bg-red-700 text-white rounded-2xl font-bold text-xs shadow-md"
            >
              Qidirish
            </button>
          </div>
          {/* Quick preset buttons */}
          <div className="flex flex-wrap gap-1.5 pt-2">
            {[
              { code: '4780012345678', name: 'Snickers 50g' },
              { code: '5449000000996', name: 'Coca-Cola 1.5L' },
              { code: '4780012345670', name: 'Bounty 57g' },
              { code: '4780012345673', name: 'Kartoshka (kg)' },
            ].map((p) => (
              <button
                key={p.code}
                type="button"
                onClick={() => handleProcessBarcode(p.code)}
                className="px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-[11px] text-stone-300 font-semibold"
              >
                + {p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeMode === 'bluetooth' && (
        <div className="p-6 bg-stone-900 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/20 text-blue-400 flex items-center justify-center mx-auto">
            <Bluetooth className="w-6 h-6 animate-pulse" />
          </div>
          <h3 className="text-sm font-bold text-white">Bluetooth / USB Skaner tayyor</h3>
          <p className="text-xs text-stone-400 max-w-xs mx-auto">
            Fizik skaneringizni yoqing va shtrix-kodni o‘qing. Tizim avtomatik ro‘yxatga qo‘shadi.
          </p>
        </div>
      )}

      {/* Continuous Batch Scanning Toggle & Drawer matching Screenshot 2 */}
      <div className="p-3 bg-stone-950 border-t border-stone-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-stone-200">Ketma-ket skanerlash</span>
          <span className="text-[10px] text-stone-400">(Continuous)</span>
        </div>
        <button
          type="button"
          onClick={() => setIsBatchMode(!isBatchMode)}
          className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${
            isBatchMode ? 'bg-red-600' : 'bg-stone-700'
          }`}
        >
          <div
            className={`w-5 h-5 rounded-full bg-white transition-transform absolute top-0.5 ${
              isBatchMode ? 'right-0.5' : 'left-0.5'
            }`}
          />
        </button>
      </div>

      {/* Scanned Items List */}
      <div className="bg-stone-950 px-4 py-3 border-t border-stone-800 max-h-52 overflow-y-auto space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-stone-400">
          <span>Skanerlangan mahsulotlar ({scannedItems.length})</span>
          {lastScannedFeedback && (
            <span className="text-emerald-400 text-[11px] animate-fade-in font-bold">
              {lastScannedFeedback}
            </span>
          )}
        </div>

        {scannedItems.map((item, idx) => (
          <div
            key={idx}
            className="p-2.5 bg-stone-900 rounded-2xl border border-stone-800 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={item.image}
                alt=""
                className="w-10 h-10 rounded-xl object-cover bg-stone-800 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{item.name}</div>
                <div className="text-[10px] font-mono text-stone-400">{item.barcode}</div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1 bg-stone-800 rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => updateQuantity(idx, -1)}
                  className="w-6 h-6 rounded-lg text-stone-300 hover:bg-stone-700 flex items-center justify-center font-bold"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="text-xs font-extrabold text-emerald-400 px-1.5 min-w-[28px] text-center">
                  +{item.quantity}
                </span>
                <button
                  type="button"
                  onClick={() => updateQuantity(idx, 1)}
                  className="w-6 h-6 rounded-lg text-stone-300 hover:bg-stone-700 flex items-center justify-center font-bold"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => removeItem(idx)}
                className="p-1.5 text-stone-500 hover:text-rose-400 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Proceed Button */}
      {scannedItems.length > 0 && (
        <div className="p-3 bg-stone-950 border-t border-stone-800">
          <button
            type="button"
            onClick={() => onProceedBatch(scannedItems)}
            className="w-full py-3 bg-red-600 hover:bg-red-700 active:scale-98 text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 transition-all cursor-pointer"
          >
            <span>Qabul qilishni davom ettirish ({scannedItems.length} xil)</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live Camera Scanner Modal */}
      {isLiveCameraOpen && (
        <UniversalBarcodeScannerModal
          isOpen={isLiveCameraOpen}
          onClose={() => setIsLiveCameraOpen(false)}
          title="Tezkor skanerlash"
          subtitle="Mahsulot shtrix-kodini kamera markaziga to‘g‘rilang"
          mode="inbound"
          onScanSuccess={(barcode) => {
            setIsLiveCameraOpen(false);
            handleProcessBarcode(barcode);
          }}
        />
      )}
    </div>
  );
};
