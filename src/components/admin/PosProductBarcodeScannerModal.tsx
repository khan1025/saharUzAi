import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  X,
  Camera,
  Flashlight,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ScanBarcode,
  Layers,
  ArrowRight,
  Package,
  Search,
  Volume2,
  VolumeX,
  RotateCcw,
} from 'lucide-react';
import { Product } from '../../types';
import { db } from '../../services/database';
import { haptic } from '../../utils/haptic';

interface PosProductBarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProductScanned: (
    product: Product,
    quantityDelta?: number
  ) => { success: boolean; reason?: string; currentCartQty?: number };
  cartItems?: Array<{ product: Product; quantity: number; unitPrice: number; total: number }>;
  notify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

interface LastScannedInfo {
  product: Product;
  quantityInCart: number;
  barcode: string;
  timestamp: number;
}

export const PosProductBarcodeScannerModal: React.FC<PosProductBarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onProductScanned,
  cartItems = [],
  notify,
}) => {
  const [isStarting, setIsStarting] = useState<boolean>(true);
  const [isValidating, setIsValidating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notFoundBarcode, setNotFoundBarcode] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [continuousMode, setContinuousMode] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [manualInput, setManualInput] = useState<string>('');
  const [showManualInput, setShowManualInput] = useState<boolean>(false);
  const [lastScanned, setLastScanned] = useState<LastScannedInfo | null>(null);
  const [recentScansCount, setRecentScansCount] = useState<number>(0);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isRunningRef = useRef<boolean>(false);
  const lastScannedTimeRef = useRef<number>(0);
  const lastScannedBarcodeRef = useRef<string>('');
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Sound generator for cashier beep
  const playBeep = (isSuccess: boolean = true) => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (isSuccess) {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1400, ctx.currentTime);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.09);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(280, ctx.currentTime);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
      }
    } catch {
      // Audio autoplay policy fallback
    }
  };

  // Lifecycle
  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      setErrorMessage(null);
      setNotFoundBarcode(null);
      setIsValidating(false);
      setIsStarting(true);
      setRecentScansCount(0);
      setLastScanned(null);
      return;
    }

    startScanner();

    return () => {
      stopScanner();
    };
  }, [isOpen, facingMode]);

  const startScanner = async () => {
    try {
      setErrorMessage(null);
      setNotFoundBarcode(null);
      setIsStarting(true);
      setIsValidating(false);

      if (scannerRef.current && isRunningRef.current) {
        try {
          await scannerRef.current.stop();
        } catch {
          // ignore
        }
        isRunningRef.current = false;
      }

      const viewportId = 'pos-product-barcode-scanner-viewport';
      await new Promise((r) => setTimeout(r, 60));
      const el = document.getElementById(viewportId);
      if (!el) {
        setIsStarting(false);
        return;
      }

      // Initialize scanner with barcode + QR formats
      const html5QrCode = new Html5Qrcode(viewportId, {
        formatsToSupport: [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.EAN_8,
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.UPC_A,
          Html5QrcodeSupportedFormats.UPC_E,
          Html5QrcodeSupportedFormats.QR_CODE,
          Html5QrcodeSupportedFormats.ITF,
        ],
        verbose: false,
      });
      scannerRef.current = html5QrCode;

      const config = {
        fps: 20,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          // Optimal horizontal barcode proportion (rectangle box)
          const width = Math.floor(Math.min(viewfinderWidth * 0.88, 340));
          const height = Math.floor(Math.max(140, Math.min(viewfinderHeight * 0.45, 190)));
          return { width, height };
        },
        aspectRatio: 1.0,
      };

      await html5QrCode.start(
        { facingMode: facingMode },
        config,
        (decodedText: string) => {
          handleDecodedBarcode(decodedText);
        },
        () => {
          // Silent frame scanning pass
        }
      );

      isRunningRef.current = true;
      setIsStarting(false);
    } catch (err: any) {
      console.warn('[POS Barcode Camera Error]', err);
      setIsStarting(false);
      setErrorMessage(
        'Kameradan foydalanish uchun kamera ruxsatini yoqing. Agar brauzer ruxsat so‘rasa "Ruxsat berish" tugmasini bosing yoki quyida shtrix-kodni qo‘lda kiriting.'
      );
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current && isRunningRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (e) {
        console.warn('Error stopping barcode scanner:', e);
      }
      isRunningRef.current = false;
    }
  };

  const handleDecodedBarcode = async (rawCode: string) => {
    const cleanCode = (rawCode || '').trim();
    if (!cleanCode) return;

    // Duplicate scan protection: ignore identical barcode within 1.3s, or any barcode within 0.7s
    const now = Date.now();
    if (cleanCode === lastScannedBarcodeRef.current && now - lastScannedTimeRef.current < 1300) {
      return;
    }
    if (now - lastScannedTimeRef.current < 700) {
      return;
    }
    if (isValidating) return;

    lastScannedBarcodeRef.current = cleanCode;
    lastScannedTimeRef.current = now;

    setIsValidating(true);
    setErrorMessage(null);
    setNotFoundBarcode(null);

    try {
      // 1. Query Real Backend API for barcode lookup
      let foundProduct: Product | null = null;
      let matchedStock = 0;
      let matchedPrice = 0;

      try {
        const res = await fetch(`/api/products/by-barcode/${encodeURIComponent(cleanCode)}`);
        const data = await res.json();
        if (data && data.success && data.found && data.product) {
          foundProduct = data.product;
          matchedStock = Number(data.stock ?? foundProduct.stock_quantity ?? foundProduct.stockQuantity ?? 0);
          matchedPrice = Number(data.price ?? foundProduct.price ?? 0);
        } else if (data && data.found === false) {
          // Explicitly not found from backend
          foundProduct = null;
        }
      } catch (apiErr) {
        console.warn('[POS Barcode Network/API Fallback]', apiErr);
      }

      // 2. Offline / Local fallback if backend fetch had network issue
      if (!foundProduct) {
        const localMatch = db.findProductAndVariantByBarcode(cleanCode);
        if (localMatch && localMatch.product) {
          foundProduct = localMatch.product;
          matchedStock = Number(
            foundProduct.stock_quantity ?? foundProduct.stockQuantity ?? 0
          );
          matchedPrice = localMatch.variant?.price || foundProduct.price || 0;
        }
      }

      // 3. If Product Not Found
      if (!foundProduct) {
        playBeep(false);
        haptic.notification('error');
        setNotFoundBarcode(cleanCode);
        setErrorMessage(`Shtrix-kod: ${cleanCode}\nMahsulot topilmadi.`);
        setIsValidating(false);
        return;
      }

      // 4. Inventory / Qoldiq verification
      if (matchedStock <= 0) {
        playBeep(false);
        haptic.notification('warning');
        setErrorMessage(
          `❌ Mahsulot qoldiqda mavjud emas: ${
            foundProduct.name_uz || foundProduct.nameUz
          } (Qoldiq: 0 dona)`
        );
        setIsValidating(false);
        return;
      }

      // 5. Add to Cart / Increment Quantity
      const result = onProductScanned(foundProduct, 1);
      if (!result.success) {
        playBeep(false);
        haptic.notification('warning');
        setErrorMessage(result.reason || 'Mahsulotni savatga qo‘shib bo‘lmadi');
        setIsValidating(false);
        return;
      }

      // Success feedback
      playBeep(true);
      haptic.notification('success');

      const cartQty = result.currentCartQty || 1;
      setLastScanned({
        product: foundProduct,
        quantityInCart: cartQty,
        barcode: cleanCode,
        timestamp: Date.now(),
      });
      setRecentScansCount((prev) => prev + 1);

      if (notify) {
        notify(
          `✅ ${foundProduct.name_uz || foundProduct.nameUz} qo‘shildi (${matchedPrice.toLocaleString()} so‘m) — Savatda: ${cartQty} dona`,
          'success'
        );
      }

      // If continuous mode is disabled, close modal after 1st successful scan
      if (!continuousMode) {
        await stopScanner();
        onClose();
        return;
      }

      // Otherwise remain open for continuous scanning!
      setTimeout(() => {
        setIsValidating(false);
      }, 500);
    } catch (err: any) {
      playBeep(false);
      haptic.notification('error');
      setErrorMessage(err.message || 'Shtrix-kodni tekshirishda xatolik yuz berdi');
      setIsValidating(false);
    }
  };

  const handleManualSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!manualInput.trim()) return;
    const code = manualInput.trim();
    setManualInput('');
    handleDecodedBarcode(code);
  };

  const toggleTorch = async () => {
    if (!scannerRef.current || !isRunningRef.current) return;
    try {
      const nextState = !torchOn;
      await scannerRef.current.applyVideoConstraints({
        advanced: [{ torch: nextState } as any],
      });
      setTorchOn(nextState);
      haptic.impact('light');
    } catch {
      if (notify) notify('Qurilmada fonarik (torch) qo‘llab-quvvatlanmaydi', 'info');
    }
  };

  const switchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
    haptic.impact('medium');
  };

  const handleResetError = () => {
    setErrorMessage(null);
    setNotFoundBarcode(null);
    setIsValidating(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div
        id="pos-barcode-scanner-modal-card"
        className="bg-stone-900 border border-stone-800 text-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="p-4 bg-stone-950/80 border-b border-stone-800/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-red-500/20 text-red-400 border border-red-500/30 flex items-center justify-center font-bold">
              <ScanBarcode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-black text-sm text-white flex items-center gap-1.5">
                <span>Mahsulot Shtrix-kod Skaneri</span>
                {recentScansCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono border border-emerald-500/30">
                    +{recentScansCount}
                  </span>
                )}
              </h3>
              <p className="text-[10px] text-stone-400">
                Kamera orqali shtrix-kod yoki QR kodni skanerlang
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              title={soundEnabled ? 'Ovozni o‘chirish' : 'Ovozni yoqish'}
              className={`p-2 rounded-xl border transition-all ${
                soundEnabled
                  ? 'bg-stone-800/80 text-stone-300 border-stone-700'
                  : 'bg-stone-900 text-stone-600 border-stone-800'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Yopish"
              className="p-2 bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white rounded-xl transition-all border border-stone-700/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewport Area */}
        <div className="relative bg-black flex-1 min-h-[260px] sm:min-h-[300px] flex items-center justify-center overflow-hidden">
          {/* html5-qrcode target mount */}
          <div
            id="pos-product-barcode-scanner-viewport"
            className="w-full h-full min-h-[260px] sm:min-h-[300px] flex items-center justify-center [&_video]:object-cover [&_video]:w-full [&_video]:h-full"
          />

          {/* Loading Indicator */}
          {isStarting && (
            <div className="absolute inset-0 bg-stone-950 flex flex-col items-center justify-center gap-3 z-10">
              <RefreshCw className="w-8 h-8 text-red-500 animate-spin" />
              <p className="text-xs font-bold text-stone-300">Kamera ishga tushirilmoqda...</p>
              <p className="text-[11px] text-stone-500">Iltimos, kamera ruxsatini tasdiqlang</p>
            </div>
          )}

          {/* Validating Spinner Overlay */}
          {isValidating && (
            <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex flex-col items-center justify-center gap-2 z-20">
              <div className="w-12 h-12 rounded-2xl bg-red-600/90 text-white flex items-center justify-center shadow-lg animate-pulse">
                <ScanBarcode className="w-6 h-6 animate-bounce" />
              </div>
              <p className="text-xs font-black text-white tracking-wide">
                Database&apos;dan qidirilmoqda...
              </p>
            </div>
          )}

          {/* Viewfinder Target Frame Overlay */}
          {!isStarting && !errorMessage && (
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4 z-10">
              <div className="relative w-full max-w-[320px] h-[150px] sm:h-[160px] rounded-2xl border-2 border-red-500/80 bg-red-500/5 shadow-[0_0_20px_rgba(239,68,68,0.2)] flex items-center justify-center">
                {/* Corner Markers */}
                <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-red-500 rounded-tl-lg" />
                <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-red-500 rounded-tr-lg" />
                <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-red-500 rounded-bl-lg" />
                <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-red-500 rounded-br-lg" />

                {/* Laser scan line animation */}
                <div className="absolute left-3 right-3 h-0.5 bg-red-500 shadow-[0_0_10px_#ef4444] animate-[pulse_1.5s_ease-in-out_infinite]" />

                <div className="text-center px-4">
                  <div className="text-[11px] font-black uppercase tracking-widest text-red-300 drop-shadow-md">
                    Shtrix-kod / Barcode
                  </div>
                </div>
              </div>

              <div className="mt-3 px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md border border-white/10 text-center">
                <p className="text-[11px] font-semibold text-stone-200">
                  Shtrix-kodni ramka ichiga joylashtiring
                </p>
              </div>
            </div>
          )}

          {/* Camera Controls Floating Overlay */}
          {!isStarting && !errorMessage && (
            <div className="absolute top-3 right-3 flex flex-col gap-2 z-20">
              <button
                type="button"
                onClick={toggleTorch}
                title="Fonarikni yoqish / o‘chirish"
                className={`p-2.5 rounded-xl backdrop-blur-md border transition-all ${
                  torchOn
                    ? 'bg-amber-400 text-stone-950 border-amber-300 shadow-lg'
                    : 'bg-black/60 text-white border-white/20 hover:bg-black/80'
                }`}
              >
                <Flashlight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={switchCamera}
                title="Kamerani almashtirish (Old / Orqa)"
                className="p-2.5 rounded-xl bg-black/60 hover:bg-black/80 text-white border border-white/20 backdrop-blur-md transition-all"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Error / Not Found Overlay */}
          {errorMessage && (
            <div className="absolute inset-0 bg-stone-950/95 backdrop-blur-md p-5 flex flex-col items-center justify-center text-center gap-3 z-30">
              <div className="w-12 h-12 rounded-2xl bg-red-500/20 border border-red-500/30 text-red-400 flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="max-w-xs space-y-1">
                <h4 className="font-heading font-black text-sm text-white">
                  {notFoundBarcode ? 'Mahsulot topilmadi' : 'Kamera xatosi'}
                </h4>
                <p className="text-xs text-stone-300 whitespace-pre-line leading-relaxed">
                  {errorMessage}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleResetError}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold transition-all shadow-sm"
                >
                  Qayta skanerlash
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleResetError();
                    setShowManualInput(true);
                  }}
                  className="px-3.5 py-2 bg-stone-800 hover:bg-stone-700 text-stone-300 rounded-xl text-xs font-semibold transition-all border border-stone-700"
                >
                  Qo‘lda kiritish
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Continuous Scanning & Last Scanned Banner */}
        <div className="p-3.5 bg-stone-950 border-t border-stone-800/80 space-y-3 shrink-0">
          {/* Last Scanned Product Card */}
          {lastScanned ? (
            <div className="p-3 bg-stone-900/90 border border-emerald-500/30 rounded-2xl flex items-center justify-between gap-3 animate-in fade-in duration-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-black text-white truncate">
                    {lastScanned.product.name_uz || lastScanned.product.nameUz}
                  </div>
                  <div className="text-[11px] text-emerald-400 font-bold flex items-center gap-2 mt-0.5">
                    <span>{(lastScanned.product.price || 0).toLocaleString()} so‘m</span>
                    <span className="text-stone-400">•</span>
                    <span className="text-stone-300">
                      Savatda: <strong className="text-white">{lastScanned.quantityInCart} dona</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-mono font-bold">
                  +{1}
                </span>
              </div>
            </div>
          ) : (
            <div className="p-2.5 bg-stone-900/60 rounded-xl border border-stone-800 text-center">
              <p className="text-[11px] text-stone-400">
                Shtrix-kod aniqlanganda mahsulot avtomatik savatga qo‘shiladi
              </p>
            </div>
          )}

          {/* Controls bar: Continuous Toggle & Manual barcode */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-stone-300 font-medium">
              <input
                type="checkbox"
                checked={continuousMode}
                onChange={(e) => setContinuousMode(e.target.checked)}
                className="rounded text-red-600 focus:ring-red-500 bg-stone-800 border-stone-700"
              />
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-stone-400" />
                Ketma-ket skanerlash
              </span>
            </label>

            <button
              type="button"
              onClick={() => setShowManualInput(!showManualInput)}
              className="text-[11px] text-red-400 hover:text-red-300 font-bold underline cursor-pointer"
            >
              {showManualInput ? 'Qo‘lda kiritishni yashirish' : 'Shtrix-kodni yozish'}
            </button>
          </div>

          {/* Manual Input Fallback Form */}
          {showManualInput && (
            <form onSubmit={handleManualSubmit} className="flex gap-2 pt-1">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Masalan: 4780030391274"
                  className="w-full pl-8.5 pr-3 py-2 bg-stone-900 border border-stone-700 rounded-xl text-xs text-white placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer"
              >
                Qidirish
              </button>
            </form>
          )}

          {/* Bottom Action: Back to POS / Finish Scanning */}
          <div className="pt-1 flex items-center justify-between gap-3">
            <div className="text-[11px] text-stone-400">
              Savatdagi mahsulotlar:{' '}
              <strong className="text-white">
                {cartItems.reduce((sum, item) => sum + item.quantity, 0)} dona
              </strong>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-stone-100 text-stone-950 font-bold rounded-xl text-xs transition-all flex items-center gap-1.5 shadow-sm"
            >
              <span>POS oynasiga qaytish</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
