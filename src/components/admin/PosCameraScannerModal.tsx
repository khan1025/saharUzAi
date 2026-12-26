import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  X,
  Camera,
  Flashlight,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  QrCode,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { Customer } from '../../types';
import { db } from '../../services/database';
import { cashbackService } from '../../services/cashbackService';
import { haptic } from '../../utils/haptic';

interface PosCameraScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCustomerFound: (customer: Customer, balance: number, tier: string, rawToken: string) => void;
  notify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const PosCameraScannerModal: React.FC<PosCameraScannerModalProps> = ({
  isOpen,
  onClose,
  onCustomerFound,
  notify,
}) => {
  const [isStarting, setIsStarting] = useState<boolean>(true);
  const [isValidating, setIsValidating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [scannedPreview, setScannedPreview] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isRunningRef = useRef<boolean>(false);

  // Lifecycle
  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      setErrorMessage(null);
      setIsValidating(false);
      setScannedPreview(null);
      setIsStarting(true);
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
      setIsStarting(true);
      setIsValidating(false);

      // Clean up previous instance if running
      if (scannerRef.current && isRunningRef.current) {
        try {
          await scannerRef.current.stop();
        } catch {
          // ignore
        }
        isRunningRef.current = false;
      }

      const viewportId = 'pos-cashier-qr-scanner-viewport';
      // Ensure element exists in DOM
      await new Promise((r) => setTimeout(r, 50));
      const el = document.getElementById(viewportId);
      if (!el) {
        setIsStarting(false);
        return;
      }

      const html5QrCode = new Html5Qrcode(viewportId);
      scannerRef.current = html5QrCode;

      const config = {
        fps: 15,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
          const edge = Math.floor(minEdge * 0.75);
          return {
            width: Math.max(200, Math.min(edge, 320)),
            height: Math.max(200, Math.min(edge, 320)),
          };
        },
        aspectRatio: 1.0,
      };

      await html5QrCode.start(
        { facingMode: facingMode },
        config,
        (decodedText: string) => {
          handleDecodedToken(decodedText);
        },
        () => {
          // Frame decode pass (silent)
        }
      );

      isRunningRef.current = true;
      setIsStarting(false);
    } catch (err: any) {
      console.warn('[POS QR Scanner Camera Error]', err);
      setIsStarting(false);
      setErrorMessage(
        'Kamera ochilmadi yoki ruxsat berilmadi. Iltimos brauzer sozlamalaridan kamera ruxsatini yoqing yoki mijoz telefon raqami orqali qidiring.'
      );
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current && isRunningRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (e) {
        console.warn('Error stopping scanner:', e);
      }
      isRunningRef.current = false;
    }
  };

  const handleDecodedToken = async (token: string) => {
    if (isValidating) return; // Prevent double execution

    haptic.notification('success');
    setScannedPreview(token);
    setIsValidating(true);
    await stopScanner();

    try {
      // 1. Call real backend QR validation API endpoint
      let validatedCustomer: Customer | null = null;
      let cashbackBalance = 0;
      let tier = 'BRONZE';

      try {
        const response = await fetch('/api/cashback/validate-qr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: token.trim() }),
        });

        const data = await response.json();
        if (data.success && data.valid && data.customer) {
          validatedCustomer = data.customer;
          cashbackBalance = data.cashbackBalance ?? 0;
          tier = data.tier ?? 'BRONZE';
          db.insertOrUpdateCustomer(validatedCustomer);
        } else {
          throw new Error(data.error || 'QR kod tasdiqlanmadi');
        }
      } catch (networkOrApiError: any) {
        // Fallback: validate via client-side cashbackService if server request failed or offline
        const localCheck = cashbackService.validateQrToken(token.trim());
        if (localCheck.valid && localCheck.customer) {
          validatedCustomer = localCheck.customer;
          cashbackBalance = localCheck.cashbackBalance ?? 0;
          tier = localCheck.tier ?? 'BRONZE';
          db.insertOrUpdateCustomer(validatedCustomer);
        } else {
          throw new Error(localCheck.error || networkOrApiError.message || 'Mijoz topilmadi');
        }
      }

      if (validatedCustomer) {
        haptic.notification('success');
        if (notify) {
          notify(`Mijoz tasdiqlandi: ${validatedCustomer.name} (${cashbackBalance.toLocaleString('uz-UZ')} so‘m)`, 'success');
        }
        onCustomerFound(validatedCustomer, cashbackBalance, tier, token.trim());
        onClose();
      } else {
        throw new Error('Mijoz ma‘lumotlari topilmadi');
      }
    } catch (err: any) {
      haptic.notification('error');
      const errText = err.message || 'QR kod haqiqiy emas yoki mijoz topilmadi';
      setErrorMessage(errText);
      if (notify) notify(errText, 'error');
      setIsValidating(false);
      setScannedPreview(null);
    }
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

  const handleRetryScan = () => {
    setErrorMessage(null);
    setScannedPreview(null);
    setIsValidating(false);
    startScanner();
  };

  if (!isOpen) return null;

  return (
    <div
      id="pos-camera-scanner-modal"
      className="fixed inset-0 z-50 bg-stone-950/85 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 animate-in fade-in duration-200"
    >
      {/* Top Header */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between text-white pt-1">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-emerald-600 flex items-center justify-center text-white shadow-md">
            <Camera className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black font-heading text-white">
              Kassa QR Skaneri
            </h2>
            <p className="text-[11px] text-stone-300">
              Mijoz keshbek kartasi yoki Telegram QR kodini skanerlang
            </p>
          </div>
        </div>

        <button
          type="button"
          id="close-pos-scanner-btn"
          onClick={() => {
            haptic.impact('light');
            onClose();
          }}
          className="w-9 h-9 rounded-2xl bg-stone-800 hover:bg-stone-700 active:scale-95 text-stone-300 hover:text-white flex items-center justify-center transition-all cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Viewfinder Video Stream Container */}
      <div className="max-w-md w-full mx-auto flex-1 flex flex-col items-center justify-center my-3 sm:my-4 relative">
        <div className="w-full relative rounded-3xl overflow-hidden border border-stone-800 bg-black aspect-square max-h-[380px] shadow-2xl flex items-center justify-center">
          {/* HTML5 QR Code Mount Node */}
          <div id="pos-cashier-qr-scanner-viewport" className="w-full h-full object-cover" />

          {/* Starting / Loading Overlay */}
          {isStarting && (
            <div className="absolute inset-0 bg-stone-950 flex flex-col items-center justify-center gap-3 text-stone-300 z-10">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
              <p className="text-xs font-semibold">Kamera faollashtirilmoqda...</p>
            </div>
          )}

          {/* Validating with Backend API Overlay */}
          {isValidating && (
            <div className="absolute inset-0 bg-stone-950/90 backdrop-blur-xs flex flex-col items-center justify-center gap-3 text-white z-20">
              <div className="w-12 h-12 rounded-full bg-emerald-600/20 text-emerald-400 flex items-center justify-center animate-pulse">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <p className="text-xs sm:text-sm font-black font-heading text-emerald-400">
                Backend QR Tekshiruvi...
              </p>
              <p className="text-[11px] text-stone-400 text-center max-w-[240px] truncate">
                {scannedPreview}
              </p>
            </div>
          )}

          {/* Aiming Reticle / Laser guides (when not error and not validating) */}
          {!errorMessage && !isValidating && !isStarting && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-56 h-56 sm:w-64 sm:h-64 border-2 border-emerald-400/80 rounded-2xl relative shadow-[0_0_25px_rgba(16,185,129,0.25)]">
                {/* Real-time laser line */}
                <div className="absolute left-1 right-1 h-0.5 bg-emerald-400 shadow-[0_0_10px_#10b981] animate-pulse top-1/2 -translate-y-1/2" />

                {/* Corner brackets */}
                <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl" />
                <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl" />
                <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl" />
                <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-emerald-400 rounded-br-xl" />
              </div>
            </div>
          )}

          {/* Top Controls: Torch & Camera Switch */}
          {!isStarting && (
            <div className="absolute top-3 right-3 flex items-center gap-2 z-10">
              <button
                type="button"
                onClick={toggleTorch}
                className={`p-2.5 rounded-2xl backdrop-blur-md transition-all cursor-pointer ${
                  torchOn ? 'bg-amber-400 text-stone-950 font-bold' : 'bg-black/60 text-white hover:bg-black/80'
                }`}
                title="Fonarik"
              >
                <Flashlight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={switchCamera}
                className="p-2.5 rounded-2xl bg-black/60 text-white hover:bg-black/80 backdrop-blur-md transition-all cursor-pointer"
                title="Kamerani o‘zgartirish (Old/Orqa)"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Camera Permission / Error Banner */}
          {errorMessage && (
            <div className="absolute inset-0 bg-stone-950/95 p-5 flex flex-col items-center justify-center text-center gap-3 z-30">
              <div className="w-10 h-10 rounded-2xl bg-red-500/20 text-red-400 flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-xs text-stone-200 font-medium leading-relaxed max-w-xs">
                {errorMessage}
              </p>
              <button
                type="button"
                onClick={handleRetryScan}
                className="mt-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Qayta urinish</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Info Bar */}
      <div className="max-w-md w-full mx-auto text-center space-y-2 pb-1">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-stone-900 border border-stone-800 text-stone-400 text-[11px]">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
          <span>QR kodni ekranning o‘rtasidagi yashil ramkaga to‘g‘rilang</span>
        </div>
      </div>
    </div>
  );
};
