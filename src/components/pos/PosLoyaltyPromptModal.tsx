import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import QRCode from 'qrcode';
import {
  CreditCard,
  QrCode,
  Search,
  CheckCircle2,
  X,
  ArrowRight,
  Sparkles,
  Award,
  Wallet,
  Coins,
  Camera,
  RefreshCw,
  Flashlight,
  UserPlus,
  UserCheck,
  Send,
  AlertCircle,
  Phone,
  User,
  ShoppingBag,
} from 'lucide-react';
import { Customer } from '../../types';
import { posAudio } from './posAudio';

export interface PosLoyaltyPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  payableAmount: number;
  subtotal: number;
  onContinueWithoutLoyalty: () => void;
  onCustomerIdentified: (customer: Customer, balance: number, tier: string, redeemAmount: number) => void;
}

interface SearchCustomerResult {
  id: string;
  name: string;
  phone: string;
  maskedPhone: string;
  telegramUsername?: string;
  telegramUserId?: string;
  hasTelegram?: boolean;
  qrToken?: string;
  cashbackBalance: number;
  loyaltyTier: 'BRONZE' | 'SILVER' | 'GOLD' | string;
  totalSpent: number;
  ordersCount: number;
  rawCustomer: Customer;
}

export const PosLoyaltyPromptModal: React.FC<PosLoyaltyPromptModalProps> = ({
  isOpen,
  onClose,
  payableAmount,
  subtotal,
  onContinueWithoutLoyalty,
  onCustomerIdentified,
}) => {
  // Navigation Steps:
  // 1. QR_SCANNER (DEFAULT FIRST VIEW!)
  // 2. ALTERNATIVE_SEARCH ("QR KOD YO‘QMI? MIJOZNI QIDIRISH")
  // 3. CUSTOMER_PROFILE (Customer profile & automatic cashback confirmation)
  const [activeStep, setActiveStep] = useState<'QR_SCANNER' | 'ALTERNATIVE_SEARCH' | 'CUSTOMER_PROFILE'>('QR_SCANNER');

  // Camera Scanner State
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [manualCodeInput, setManualCodeInput] = useState('');
  const [isProcessingCode, setIsProcessingCode] = useState(false);

  // Alternative Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchCustomerResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  // Quick Register State
  const [isRegistering, setIsRegistering] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('+998');
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerError, setRegisterError] = useState('');

  // Identified Customer State
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerBalance, setCustomerBalance] = useState<number>(0);
  const [customerTier, setCustomerTier] = useState<string>('SILVER');
  const [customerOrdersCount, setCustomerOrdersCount] = useState<number>(0);
  const [customerTotalSpent, setCustomerTotalSpent] = useState<number>(0);
  const [customerQrDataUrl, setCustomerQrDataUrl] = useState<string>('');
  const [redeemPoints, setRedeemPoints] = useState<number>(0);

  // References
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isScannerRunningRef = useRef<boolean>(false);
  const barcodeBufferRef = useRef<string>('');
  const barcodeTimeoutRef = useRef<any>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Estimated Cashback Rate (Tier based: Bronze 1%, Silver 2%, Gold 3%)
  const tierRatePercent =
    customerTier.toUpperCase() === 'GOLD' ? 3 : customerTier.toUpperCase() === 'BRONZE' ? 1 : 2;
  const estimatedEarn = Math.round(payableAmount * (tierRatePercent / 100));

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setActiveStep('QR_SCANNER');
      setCameraError(null);
      setManualCodeInput('');
      setSearchQuery('');
      setSearchResults([]);
      setSearchError('');
      setIsRegistering(false);
      setNewCustomerName('');
      setNewCustomerPhone('+998');
      setSelectedCustomer(null);
      setCustomerBalance(0);
      setCustomerTier('SILVER');
      setCustomerQrDataUrl('');
      setRedeemPoints(0);
    } else {
      stopCameraScanner();
    }
  }, [isOpen]);

  // -------------------------------------------------------------
  // CAMERA SCANNER LIFECYCLE
  // -------------------------------------------------------------
  const stopCameraScanner = useCallback(async () => {
    if (scannerRef.current && isScannerRunningRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (e) {
        // Safe ignore
      }
      isScannerRunningRef.current = false;
      setIsCameraActive(false);
    }
  }, []);

  const startCameraScanner = useCallback(async () => {
    if (!isOpen || activeStep !== 'QR_SCANNER') return;

    try {
      setCameraError(null);
      setIsCameraActive(true);

      // Clean up previous instance
      if (scannerRef.current && isScannerRunningRef.current) {
        await scannerRef.current.stop();
        isScannerRunningRef.current = false;
      }

      const viewportId = 'pos-loyalty-qr-viewport';
      const container = document.getElementById(viewportId);
      if (!container) return;

      const html5QrCode = new Html5Qrcode(viewportId);
      scannerRef.current = html5QrCode;

      const config = {
        fps: 20,
        qrbox: { width: 240, height: 240 },
        aspectRatio: 1.0,
      };

      await html5QrCode.start(
        { facingMode },
        config,
        (decodedText: string) => {
          handleDecodedQrResult(decodedText);
        },
        () => {
          // ignore frame decode noise
        }
      );

      isScannerRunningRef.current = true;
      setIsCameraActive(true);
    } catch (err: any) {
      console.warn('[POS Loyalty Camera Warning]', err);
      setIsCameraActive(false);
      setCameraError(
        'Kamera ochilmadi yoki ruxsat berilmadi. USB skaner orqali yoki quyida qidiruv orqali davom eting.'
      );
    }
  }, [isOpen, activeStep, facingMode]);

  useEffect(() => {
    if (isOpen && activeStep === 'QR_SCANNER') {
      const timer = setTimeout(() => {
        startCameraScanner();
      }, 150);
      return () => {
        clearTimeout(timer);
        stopCameraScanner();
      };
    } else {
      stopCameraScanner();
    }
  }, [isOpen, activeStep, startCameraScanner, stopCameraScanner]);

  const toggleTorch = async () => {
    if (!scannerRef.current || !isScannerRunningRef.current) return;
    try {
      const nextTorch = !torchOn;
      await scannerRef.current.applyVideoConstraints({
        advanced: [{ torch: nextTorch } as any],
      });
      setTorchOn(nextTorch);
    } catch {
      // safe ignore if device does not support torch
    }
  };

  const switchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  // -------------------------------------------------------------
  // HARDWARE USB / BLUETOOTH SCANNER GLOBAL LISTENER
  // -------------------------------------------------------------
  useEffect(() => {
    if (!isOpen) return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Don't capture if user is intentionally typing into input fields
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      // Fast hardware scanner buffers keystrokes quickly
      if (!isInput && activeStep === 'QR_SCANNER') {
        if (e.key === 'Enter') {
          if (barcodeBufferRef.current.length >= 3) {
            e.preventDefault();
            const scanned = barcodeBufferRef.current.trim();
            barcodeBufferRef.current = '';
            handleDecodedQrResult(scanned);
          }
          return;
        }

        if (e.key.length === 1) {
          barcodeBufferRef.current += e.key;
          if (barcodeTimeoutRef.current) clearTimeout(barcodeTimeoutRef.current);
          barcodeTimeoutRef.current = setTimeout(() => {
            barcodeBufferRef.current = '';
          }, 150);
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isOpen, activeStep, onClose]);

  // -------------------------------------------------------------
  // DECODED QR / BARCODE LOOKUP HANDLER
  // -------------------------------------------------------------
  const handleDecodedQrResult = async (decodedText: string) => {
    if (!decodedText || isProcessingCode) return;
    const clean = decodedText.trim();
    if (!clean) return;

    setIsProcessingCode(true);
    await stopCameraScanner();

    try {
      // First attempt validate-qr endpoint
      const validateRes = await fetch('/api/cashback/validate-qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: clean }),
      });
      const validateData = await validateRes.json();

      if (validateData.success && validateData.customer) {
        posAudio.playScanBeep();
        activateCustomerProfile(
          validateData.customer,
          validateData.cashbackBalance || 0,
          validateData.tier || 'SILVER'
        );
        return;
      }

      // Fallback: lookup by query
      const lookupRes = await fetch(`/api/cashback/lookup?q=${encodeURIComponent(clean)}`);
      const lookupData = await lookupRes.json();

      if (lookupData.success && lookupData.found && lookupData.customer) {
        posAudio.playScanBeep();
        activateCustomerProfile(
          lookupData.customer,
          lookupData.cashbackBalance || 0,
          lookupData.tier || 'SILVER',
          lookupData.totalOrdersCount || 0,
          lookupData.totalSpent || 0
        );
        return;
      }

      // If nothing matched
      posAudio.playError();
      setCameraError(`QR kod topilmadi: ${clean}`);
      // Restart camera after short pause
      setTimeout(() => {
        startCameraScanner();
      }, 1200);
    } catch (err: any) {
      posAudio.playError();
      setCameraError(err.message || 'QR kodni tekshirishda xatolik');
      setTimeout(() => {
        startCameraScanner();
      }, 1200);
    } finally {
      setIsProcessingCode(false);
    }
  };

  // -------------------------------------------------------------
  // CUSTOMER ACTIVATION & QR GENERATION
  // -------------------------------------------------------------
  const activateCustomerProfile = async (
    cust: Customer,
    balance: number,
    tier: string,
    ordersCount?: number,
    totalSpent?: number
  ) => {
    setSelectedCustomer(cust);
    setCustomerBalance(balance);
    setCustomerTier(tier);
    setCustomerOrdersCount(ordersCount || (cust as any).orderCount || (cust as any).ordersCount || 0);
    setCustomerTotalSpent(totalSpent || (cust as any).totalSpent || 0);

    // Default redeem points: if balance > 0, suggest full redeem up to payable
    setRedeemPoints(Math.min(balance, payableAmount));

    // Generate Visual QR Code DataURL for display on Screen 3
    const qrPayload = cust.qr_token || (cust as any).qrToken || cust.id;
    try {
      const dataUrl = await QRCode.toDataURL(qrPayload, {
        margin: 1,
        width: 140,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      setCustomerQrDataUrl(dataUrl);
    } catch {
      setCustomerQrDataUrl('');
    }

    setActiveStep('CUSTOMER_PROFILE');
  };

  // -------------------------------------------------------------
  // SCREEN 2: ALTERNATIVE REAL-TIME SEARCH
  // -------------------------------------------------------------
  const executeCustomerSearch = useCallback(async (queryStr: string) => {
    setIsSearching(true);
    setSearchError('');
    try {
      const res = await fetch(`/api/loyalty/search?q=${encodeURIComponent(queryStr.trim())}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.customers)) {
        setSearchResults(data.customers);
      } else {
        setSearchResults([]);
      }
    } catch (err: any) {
      setSearchError(err.message || 'Qidirishda xatolik yuz berdi');
    } finally {
      setIsSearching(false);
    }
  }, []);

  useEffect(() => {
    if (activeStep === 'ALTERNATIVE_SEARCH') {
      setTimeout(() => searchInputRef.current?.focus(), 100);
      executeCustomerSearch(searchQuery);
    }
  }, [activeStep, searchQuery, executeCustomerSearch]);

  // -------------------------------------------------------------
  // QUICK REGISTRATION AT POS
  // -------------------------------------------------------------
  const handleQuickRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerPhone || newCustomerPhone.replace(/\D/g, '').length < 9) {
      setRegisterError('Iltimos, to‘liq telefon raqamini kiriting');
      return;
    }

    setRegisterLoading(true);
    setRegisterError('');

    try {
      const res = await fetch('/api/cashback/customer/quick-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newCustomerName.trim() || 'Hurmatli mijoz',
          phone: newCustomerPhone.trim(),
          cashierName: 'Kassir',
        }),
      });
      const data = await res.json();

      if (data.success && data.customer) {
        posAudio.playScanBeep();
        activateCustomerProfile(
          data.customer,
          data.welcomeBonus || 5000,
          data.customer.loyaltyTier || 'SILVER'
        );
      } else {
        setRegisterError(data.error || 'Mijozni ro‘yxatdan o‘tkazib bo‘lmadi');
      }
    } catch (err: any) {
      setRegisterError(err.message || 'Server xatosi');
    } finally {
      setRegisterLoading(false);
    }
  };

  // -------------------------------------------------------------
  // SCREEN 3: CONFIRM BONUS & PROCEED TO CHECKOUT
  // -------------------------------------------------------------
  const handleConfirmBonusAndProceed = () => {
    if (!selectedCustomer) return;
    posAudio.playPaymentSuccess();
    onCustomerIdentified(selectedCustomer, customerBalance, customerTier, redeemPoints);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#0f172a] border border-slate-700/80 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150">
        {/* ========================================================= */}
        {/* MODAL HEADER                                              */}
        {/* ========================================================= */}
        <div className="p-3.5 sm:p-4 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 to-red-600 text-white flex items-center justify-center shadow-lg shadow-red-900/20">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                  SAHAR.UZ Loyalty Card
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {activeStep === 'QR_SCANNER'
                    ? '1. QR Skaner'
                    : activeStep === 'ALTERNATIVE_SEARCH'
                    ? '2. Qidiruv'
                    : '3. Keshbek'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Mijozni aniqlash va xarid keshbekini hisoblash
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick Cart Summary Header Bar */}
        <div className="px-4 py-2 bg-slate-900/90 border-b border-slate-800/80 flex items-center justify-between text-xs">
          <div>
            <span className="text-[10px] text-slate-400 block">Joriy to‘lov summasi:</span>
            <span className="text-sm font-bold text-white font-mono">
              {payableAmount.toLocaleString()} so‘m
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-slate-400 flex items-center justify-end gap-1">
              <Sparkles className="w-3 h-3 text-amber-400" /> Keshbek beriladi:
            </span>
            <span className="text-xs font-bold text-emerald-400 font-mono">
              +{estimatedEarn.toLocaleString()} ball ({tierRatePercent}%)
            </span>
          </div>
        </div>

        {/* ========================================================= */}
        {/* STEP 1: QR SCANNER FIRST (MAIN REQUIRED VIEW)             */}
        {/* ========================================================= */}
        {activeStep === 'QR_SCANNER' && (
          <div className="p-4 flex-1 overflow-y-auto space-y-3.5">
            {/* Viewfinder View */}
            <div className="relative rounded-2xl border-2 border-slate-700 bg-black overflow-hidden flex flex-col items-center justify-center min-h-[240px] max-h-[290px] shadow-inner">
              {/* Html5Qrcode video mounting target */}
              <div
                id="pos-loyalty-qr-viewport"
                className="w-full h-full overflow-hidden flex items-center justify-center"
              />

              {/* Laser Line & Corner Guides Overlay */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-48 h-48 sm:w-56 sm:h-56 border-2 border-amber-500/80 rounded-2xl relative shadow-2xl shadow-amber-500/20">
                  {/* Glowing Laser Scan Line */}
                  <div className="absolute left-1 right-1 h-0.5 bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_12px_#ef4444] animate-pulse top-1/2 -translate-y-1/2" />

                  {/* Corner Target Brackets */}
                  <div className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-amber-400 rounded-tl-lg" />
                  <div className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-amber-400 rounded-tr-lg" />
                  <div className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-amber-400 rounded-bl-lg" />
                  <div className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-amber-400 rounded-br-lg" />
                </div>
              </div>

              {/* Camera Action Buttons (Torch & Flip) */}
              <div className="absolute top-3 right-3 flex flex-col gap-2 z-10">
                <button
                  type="button"
                  onClick={toggleTorch}
                  className={`p-2 rounded-xl backdrop-blur-md transition-all cursor-pointer ${
                    torchOn ? 'bg-amber-400 text-slate-950 font-bold' : 'bg-black/60 text-white hover:bg-black/80'
                  }`}
                  title="Fonarik"
                >
                  <Flashlight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={switchCamera}
                  className="p-2 rounded-xl bg-black/60 text-white hover:bg-black/80 backdrop-blur-md transition-all cursor-pointer"
                  title="Kamerani almashtirish"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>

              {/* Status Badge */}
              <div className="absolute bottom-2 left-2 right-2 flex items-center justify-center">
                <div className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md text-[11px] font-medium text-slate-200 border border-slate-700/60 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                  <span>Mijozning shaxsiy QR-kodini skanerlang</span>
                </div>
              </div>

              {/* Camera Error / Permission Banner */}
              {cameraError && (
                <div className="absolute inset-x-3 bottom-3 p-2.5 bg-amber-950/90 border border-amber-500/50 rounded-xl text-xs text-amber-200 flex items-center gap-2 backdrop-blur-md">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-[11px] leading-tight">{cameraError}</span>
                </div>
              )}
            </div>

            {/* Hardware & USB Scanner Indicator Note */}
            <div className="p-2.5 bg-slate-950/70 rounded-xl border border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-slate-300">
                <QrCode className="w-4 h-4 text-amber-400" />
                USB, Bluetooth va telefon kamerasi faol
              </span>
              <span className="text-[10px] text-emerald-400 font-medium">Avtomatik qabul</span>
            </div>

            {/* Manual QR / Card token input fallback */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={manualCodeInput}
                  onChange={(e) => setManualCodeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleDecodedQrResult(manualCodeInput);
                    }
                  }}
                  placeholder="Karta kodi yoki QR tokeni..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-amber-400 font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => handleDecodedQrResult(manualCodeInput)}
                disabled={!manualCodeInput.trim() || isProcessingCode}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 disabled:opacity-40 transition-colors cursor-pointer"
              >
                Kiritish
              </button>
            </div>

            {/* ===================================================== */}
            {/* SCREEN 1 CORE ACTION: "QR KOD YO‘QMI? MIJOZNI QIDIRISH" */}
            {/* ===================================================== */}
            <div className="pt-1 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  stopCameraScanner();
                  setActiveStep('ALTERNATIVE_SEARCH');
                }}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-bold text-xs sm:text-sm shadow-lg shadow-red-950/40 flex items-center justify-center gap-2 transition-all transform active:scale-[0.99] cursor-pointer"
              >
                <Search className="w-4 h-4 text-white" />
                <span>QR KOD YO‘QMI? MIJOZNI QIDIRISH</span>
              </button>

              <button
                type="button"
                onClick={onContinueWithoutLoyalty}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Kartasiz oddiy to‘lov [Esc]</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* STEP 2: ALTERNATIVE REAL-TIME SEARCH (ISMI, TELEGRAM, TEL) */}
        {/* ========================================================= */}
        {activeStep === 'ALTERNATIVE_SEARCH' && (
          <div className="p-4 flex-1 overflow-y-auto space-y-3.5">
            {/* Search Top Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-amber-400" />
                  Mijozni qidirish:
                </label>
                <button
                  type="button"
                  onClick={() => setActiveStep('QR_SCANNER')}
                  className="text-[11px] font-bold text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  QR Skanerga qaytish
                </button>
              </div>

              <div className="relative flex items-center">
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ism, @username, telefon (+998...) yoki ID..."
                  className="w-full bg-slate-950 border-2 border-slate-700 focus:border-amber-400 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden pr-8 font-medium"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 p-1 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-[10px] text-slate-400">
                1. Ism-familiya • 2. Telegram @username • 3. Telefon raqami • 4. Loyalty Card ID
              </p>
            </div>

            {/* Results List */}
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {isSearching ? (
                <div className="py-8 text-center text-xs text-slate-400">Qidirilmoqda...</div>
              ) : searchResults.length > 0 ? (
                searchResults.map((cust) => (
                  <div
                    key={cust.id}
                    onClick={() =>
                      activateCustomerProfile(
                        cust.rawCustomer,
                        cust.cashbackBalance,
                        cust.loyaltyTier,
                        cust.ordersCount,
                        cust.totalSpent
                      )
                    }
                    className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800/90 border border-slate-800 hover:border-amber-500/50 flex items-center justify-between gap-2.5 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500/20 to-red-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold text-xs shrink-0">
                        {cust.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="truncate">
                        <div className="flex items-center gap-1.5 truncate">
                          <h4 className="text-xs font-bold text-white group-hover:text-amber-300 transition-colors truncate">
                            {cust.name}
                          </h4>
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-amber-400/10 text-amber-400 border border-amber-400/20 uppercase">
                            {cust.loyaltyTier}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                          <span className="font-mono">{cust.maskedPhone}</span>
                          {cust.telegramUsername && (
                            <span className="text-sky-400 flex items-center gap-0.5">
                              <Send className="w-2.5 h-2.5" />
                              {cust.telegramUsername}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-xs font-bold text-emerald-400 font-mono block">
                        {cust.cashbackBalance.toLocaleString()} ball
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {cust.ordersCount} ta xarid
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-6 text-center space-y-3">
                  <p className="text-xs text-slate-400">Ushbu so‘rov bo‘yicha mijoz topilmadi</p>
                  {!isRegistering && (
                    <button
                      type="button"
                      onClick={() => setIsRegistering(true)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-md shadow-emerald-950/40"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Yangi mijozni tezkor ro‘yxatga olish</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Quick Register Accordion Form */}
            {isRegistering && (
              <form
                onSubmit={handleQuickRegister}
                className="p-3.5 rounded-xl bg-slate-950/80 border border-emerald-500/40 space-y-2.5 animate-in fade-in"
              >
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-emerald-400" />
                    Yangi mijoz qo‘shish (+5,000 ball xush kelibsiz bonusi)
                  </h5>
                  <button
                    type="button"
                    onClick={() => setIsRegistering(false)}
                    className="text-slate-400 hover:text-white text-xs cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newCustomerName}
                    onChange={(e) => setNewCustomerName(e.target.value)}
                    placeholder="Mijoz ismi va familiyasi"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500"
                    required
                  />
                  <input
                    type="tel"
                    value={newCustomerPhone}
                    onChange={(e) => setNewCustomerPhone(e.target.value)}
                    placeholder="+998901234567"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500 font-mono"
                    required
                  />
                </div>

                {registerError && (
                  <p className="text-[11px] text-red-400">{registerError}</p>
                )}

                <button
                  type="submit"
                  disabled={registerLoading}
                  className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{registerLoading ? 'Saqlanmoqda...' : 'Ro‘yxatdan o‘tkazish va tanlash'}</span>
                </button>
              </form>
            )}

            {/* Bottom Actions */}
            <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setActiveStep('QR_SCANNER')}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 transition-colors"
              >
                ← QR Skaner
              </button>
              <button
                type="button"
                onClick={onContinueWithoutLoyalty}
                className="text-xs text-slate-400 hover:text-white font-medium"
              >
                Kartasiz davom etish →
              </button>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* STEP 3: CUSTOMER PROFILE & AUTOMATIC CASHBACK CALCULATION */}
        {/* ========================================================= */}
        {activeStep === 'CUSTOMER_PROFILE' && selectedCustomer && (
          <div className="p-4 flex-1 overflow-y-auto space-y-3.5">
            {/* Customer Profile Card */}
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 border border-amber-500/40 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 font-bold text-base shrink-0">
                    <UserCheck className="w-6 h-6" />
                  </div>
                  <div className="truncate">
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-sm font-bold text-white truncate">
                        {selectedCustomer.name}
                      </h4>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase">
                        {customerTier} ({tierRatePercent}%)
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                      <span className="font-mono">{selectedCustomer.phone || '-'}</span>
                      {selectedCustomer.username && (
                        <span className="text-sky-400 flex items-center gap-0.5">
                          <Send className="w-3 h-3" />
                          @{selectedCustomer.username.replace(/^@/, '')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* QR Code Preview Thumbnail */}
                {customerQrDataUrl && (
                  <div className="p-1 bg-white rounded-lg shrink-0 shadow-md">
                    <img
                      src={customerQrDataUrl}
                      alt="Customer Loyalty QR"
                      className="w-12 h-12 object-contain"
                    />
                  </div>
                )}
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80">
                <div className="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-400 block">Joriy keshbek balansi:</span>
                  <span className="text-base font-bold text-emerald-400 font-mono">
                    {customerBalance.toLocaleString()} ball
                  </span>
                </div>
                <div className="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-400 block">Jami xaridlar hajmi:</span>
                  <span className="text-xs font-bold text-slate-200 font-mono">
                    {customerTotalSpent.toLocaleString()} so‘m ({customerOrdersCount} ta)
                  </span>
                </div>
              </div>
            </div>

            {/* Automatic Cashback Calculation Preview */}
            <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] text-slate-400 block">Ushbu xariddan bonus:</span>
                <span className="text-sm font-bold text-emerald-400 font-mono">
                  +{estimatedEarn.toLocaleString()} ball ({tierRatePercent}%)
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">Yangi kutilayotgan balans:</span>
                <span className="text-sm font-bold text-white font-mono">
                  {(customerBalance - redeemPoints + estimatedEarn).toLocaleString()} ball
                </span>
              </div>
            </div>

            {/* Redeem Points Section */}
            {customerBalance > 0 ? (
              <div className="p-3.5 bg-slate-950/70 rounded-xl border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-amber-400" />
                    Bonus yechilsinmi?
                  </span>
                  <span className="text-slate-400 text-[11px]">
                    Maksimal:{' '}
                    <b className="text-white">
                      {Math.min(customerBalance, payableAmount).toLocaleString()} ball
                    </b>
                  </span>
                </div>

                {/* Quick Presets */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setRedeemPoints(0)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      redeemPoints === 0
                        ? 'bg-slate-700 text-white ring-2 ring-slate-400'
                        : 'bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    0 (Sarflanmasin)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRedeemPoints(
                        Math.min(
                          Math.round(customerBalance / 2),
                          Math.round(payableAmount / 2)
                        )
                      )
                    }
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      redeemPoints > 0 &&
                      redeemPoints < Math.min(customerBalance, payableAmount)
                        ? 'bg-amber-600 text-white ring-2 ring-amber-400'
                        : 'bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    50% sarflash
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRedeemPoints(Math.min(customerBalance, payableAmount))
                    }
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      redeemPoints === Math.min(customerBalance, payableAmount)
                        ? 'bg-emerald-600 text-white ring-2 ring-emerald-400'
                        : 'bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    To‘liq sarflash
                  </button>
                </div>

                {/* Manual Input */}
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[11px] text-slate-400 shrink-0">Yechiladigan summa:</span>
                  <input
                    type="number"
                    min={0}
                    max={Math.min(customerBalance, payableAmount)}
                    value={redeemPoints || ''}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setRedeemPoints(
                        Math.min(Math.max(0, val), Math.min(customerBalance, payableAmount))
                      );
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-emerald-400 focus:outline-hidden focus:border-emerald-500"
                  />
                  <span className="text-xs text-slate-400">so‘m</span>
                </div>

                {/* Net Final Payable Calculation */}
                <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Yechilgandan keyingi to‘lov:</span>
                  <span className="text-sm font-bold text-white font-mono">
                    {Math.max(0, payableAmount - redeemPoints).toLocaleString()} so‘m
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800 text-xs text-slate-400">
                Ushbu mijozda hozircha sarflash uchun ball mavjud emas. Ushbu xariddan keyin hisobiga{' '}
                <b className="text-emerald-400">+{estimatedEarn.toLocaleString()}</b> ball keshbek yoziladi!
              </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-2 pt-1">
              {/* PRIMARY PROMINENT COMMIT BUTTON: "BONUSNI TASDIQLASH" */}
              <button
                type="button"
                onClick={handleConfirmBonusAndProceed}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm shadow-xl shadow-emerald-950/50 flex items-center justify-center gap-2 transition-all transform active:scale-[0.99] cursor-pointer"
              >
                <CheckCircle2 className="w-5 h-5 text-emerald-200" />
                <span>BONUSNI TASDIQLASH VA TO‘LOV</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveStep('ALTERNATIVE_SEARCH')}
                className="w-full py-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                ← Boshqa mijozni qidirish
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
