import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, Camera, Flashlight, RefreshCw, Search, Sparkles, AlertCircle, CheckCircle2, QrCode } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../services/database';
import { haptic } from '../../utils/haptic';

interface QRScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess?: (decodedText: string) => void;
}

export const QRScannerModal: React.FC<QRScannerModalProps> = ({
  isOpen,
  onClose,
  onScanSuccess,
}) => {
  const { language, navigate, openProductDetails, showToast } = useApp();
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState<string>('');
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [detectedResult, setDetectedResult] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isRunningRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      setDetectedResult(null);
      setErrorMessage(null);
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
      setIsScanning(true);

      // Clean up previous instance
      if (scannerRef.current && isRunningRef.current) {
        await scannerRef.current.stop();
        isRunningRef.current = false;
      }

      const qrCodeId = 'qr-reader-container';
      const html5QrCode = new Html5Qrcode(qrCodeId);
      scannerRef.current = html5QrCode;

      const config = {
        fps: 15,
        qrbox: { width: 250, height: 250 },
        aspectRatio: 1.0,
      };

      await html5QrCode.start(
        { facingMode: facingMode },
        config,
        (decodedText: string) => {
          handleDecodedResult(decodedText);
        },
        () => {
          // ignore frame decode failures
        }
      );

      isRunningRef.current = true;
      setIsScanning(false);
    } catch (err: any) {
      console.warn('[QR Scanner Init Warning]', err);
      setIsScanning(false);
      setErrorMessage(
        language === 'uz'
          ? 'Kamera ruxsati berilmadi yoki qurilmangizda kamera topilmadi. Quyida kodni qo‘lda kiritishingiz mumkin.'
          : 'Доступ к камере не предоставлен или камера не найдена. Вы можете ввести штрих-код вручную ниже.'
      );
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current && isRunningRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (e) {
        // ignore
      }
      isRunningRef.current = false;
    }
  };

  const handleDecodedResult = (text: string) => {
    haptic.notification('success');
    setDetectedResult(text);
    stopScanner();

    if (onScanSuccess) {
      onScanSuccess(text);
      onClose();
      return;
    }

    // Process scanned text (Barcode, Product SKU, or Referral Link)
    processScannedText(text);
  };

  const processScannedText = (text: string) => {
    const clean = text.trim();

    // 1. Check if it's a Referral Code / Link (e.g. ref_SAHAR1025 or SAHAR1025)
    if (clean.includes('startapp=ref_') || clean.startsWith('ref_') || clean.startsWith('SAHAR')) {
      const codeMatch = clean.match(/(?:ref_|startapp=ref_|^)(SAHAR[A-Z0-9]+)/i);
      const code = codeMatch ? codeMatch[1].toUpperCase() : clean.toUpperCase();

      showToast(
        language === 'uz'
          ? `Referral kodi aniqlandi: ${code} 🎁`
          : `Обнаружен реферальный код: ${code} 🎁`,
        'success'
      );
      onClose();
      navigate('profile');
      return;
    }

    // 2. Check Barcode or SKU in product database
    const products = db.getProducts();
    const matchedProduct = products.find(
      (p) =>
        p.barcode === clean ||
        p.sku === clean ||
        p.id === clean ||
        (p.name_uz && p.name_uz.toLowerCase().includes(clean.toLowerCase()))
    );

    if (matchedProduct) {
      showToast(
        language === 'uz'
          ? `Topildi: ${matchedProduct.nameUz || matchedProduct.nameRu}`
          : `Найдено: ${matchedProduct.nameRu || matchedProduct.nameUz}`,
        'success'
      );
      openProductDetails(matchedProduct);
      onClose();
    } else {
      // 3. Fallback to Search Screen with scanned query
      showToast(
        language === 'uz'
          ? `Shtrix-kod bo‘yicha qidirilmoqda: ${clean}`
          : `Поиск по штрих-коду: ${clean}`,
        'info'
      );
      navigate('search', { searchQuery: clean });
      onClose();
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleDecodedResult(manualCode.trim());
  };

  const toggleTorch = async () => {
    if (!scannerRef.current || !isRunningRef.current) return;
    try {
      // Html5Qrcode torch toggle
      const newTorch = !torchOn;
      await scannerRef.current.applyVideoConstraints({
        advanced: [{ torch: newTorch } as any],
      });
      setTorchOn(newTorch);
      haptic.impact('light');
    } catch {
      showToast(language === 'uz' ? 'Fonarik qo‘llab-quvvatlanmadi' : 'Фонарик не поддерживается', 'info');
    }
  };

  const switchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
    haptic.impact('medium');
  };

  if (!isOpen) return null;

  return (
    <div
      id="qr-scanner-modal"
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col justify-between p-4 animate-in fade-in duration-200"
    >
      {/* Top Header Bar */}
      <div className="flex items-center justify-between text-white pt-2 px-1">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-red-600/80 flex items-center justify-center">
            <QrCode className="w-4 h-4 text-white" />
          </div>
          <div>
            <h2 className="text-sm font-bold font-heading">
              {language === 'uz' ? 'QR & Shtrix-kod skaneri' : 'Сканер QR и штрих-кодов'}
            </h2>
            <p className="text-[10px] text-stone-300">
              {language === 'uz' ? 'Mahsulot yoki taklif kodini skanerlang' : 'Отсканируйте товар или промокод'}
            </p>
          </div>
        </div>

        <button
          type="button"
          id="qr-close-btn"
          onClick={() => {
            haptic.impact('light');
            onClose();
          }}
          className="w-8 h-8 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-200 flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Center Viewfinder / Video Stream */}
      <div className="relative flex-1 flex flex-col items-center justify-center my-4 overflow-hidden rounded-3xl border border-stone-800 bg-stone-950">
        <div id="qr-reader-container" className="w-full max-w-sm overflow-hidden rounded-2xl" />

        {/* Framing Guides */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-64 h-64 border-2 border-red-500/70 rounded-2xl relative shadow-2xl shadow-red-500/20">
            {/* Animated Red Laser Scan Line */}
            <div className="absolute left-0 right-0 h-0.5 bg-red-500 shadow-[0_0_8px_#ef4444] animate-pulse top-1/2 -translate-y-1/2" />

            {/* Corner brackets */}
            <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-red-500 rounded-tl-lg" />
            <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-red-500 rounded-tr-lg" />
            <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-red-500 rounded-bl-lg" />
            <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-red-500 rounded-br-lg" />
          </div>
        </div>

        {/* Camera Control Action Buttons */}
        <div className="absolute top-4 right-4 flex flex-col gap-2 z-10">
          <button
            type="button"
            onClick={toggleTorch}
            className={`p-2.5 rounded-full backdrop-blur-md transition-all cursor-pointer ${
              torchOn ? 'bg-amber-400 text-stone-950' : 'bg-black/60 text-white hover:bg-black/80'
            }`}
            title="Fonarik"
          >
            <Flashlight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={switchCamera}
            className="p-2.5 rounded-full bg-black/60 text-white hover:bg-black/80 backdrop-blur-md transition-all cursor-pointer"
            title="Kamerani almashtirish"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {errorMessage && (
          <div className="absolute bottom-4 left-4 right-4 bg-amber-500/90 text-stone-950 px-3 py-2 rounded-xl text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Bottom Controls: Manual input + Demo triggers */}
      <div className="space-y-3 pb-2">
        {/* Manual Barcode input */}
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder={language === 'uz' ? 'Shtrix-kod yoki SKU kiriting...' : 'Введите штрих-код или SKU...'}
              className="w-full px-3.5 py-2.5 bg-stone-900 border border-stone-700 text-white rounded-xl text-xs placeholder:text-stone-500 focus:outline-none focus:border-red-500"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{language === 'uz' ? 'Qidirish' : 'Искать'}</span>
          </button>
        </form>

        {/* Quick Demo Scanning Simulation Badges for Testing */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          <span className="text-[10px] text-stone-400 shrink-0 font-medium">
            {language === 'uz' ? 'Sinov uchun:' : 'Для теста:'}
          </span>
          <button
            type="button"
            onClick={() => handleDecodedResult('478001000000')}
            className="px-2.5 py-1 bg-stone-800 hover:bg-stone-700 active:scale-95 text-stone-200 text-[10px] rounded-lg border border-stone-700 shrink-0 cursor-pointer"
          >
            🥛 Sut (478001000000)
          </button>
          <button
            type="button"
            onClick={() => handleDecodedResult('478001000037')}
            className="px-2.5 py-1 bg-stone-800 hover:bg-stone-700 active:scale-95 text-stone-200 text-[10px] rounded-lg border border-stone-700 shrink-0 cursor-pointer"
          >
            🍞 Non (478001000037)
          </button>
          <button
            type="button"
            onClick={() => handleDecodedResult('startapp=ref_SAHAR1025')}
            className="px-2.5 py-1 bg-indigo-950/80 hover:bg-indigo-900 active:scale-95 text-indigo-300 text-[10px] rounded-lg border border-indigo-700/60 shrink-0 cursor-pointer"
          >
            🎁 Referral (SAHAR1025)
          </button>
        </div>
      </div>
    </div>
  );
};
