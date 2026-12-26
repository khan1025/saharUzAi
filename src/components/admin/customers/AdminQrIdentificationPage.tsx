import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  QrCode,
  Camera,
  Upload,
  Search,
  User,
  Phone,
  Coins,
  ShoppingBag,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Flashlight,
  ExternalLink,
  Plus,
  Minus,
  ArrowRight,
  ShieldCheck,
  History,
  X,
  Sparkles,
  ChevronRight,
  Smartphone,
  Copy,
  Check,
} from 'lucide-react';
import { db } from '../../../services/database';
import { cashbackService } from '../../../services/cashbackService';
import { Customer, CashbackLedgerEntry } from '../../../types';
import { formatTashkentDateTime } from '../../../utils/tashkentDate';

interface AdminQrIdentificationPageProps {
  onNavigateModule?: (module: string) => void;
  showToast?: (message: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const AdminQrIdentificationPage: React.FC<AdminQrIdentificationPageProps> = ({
  onNavigateModule,
  showToast,
}) => {
  const notify = (msg: string, type: 'success' | 'warning' | 'info' | 'error' = 'info') => {
    if (showToast) {
      showToast(msg, type);
    }
  };

  // Identification mode: 'camera' | 'upload' | 'manual'
  const [scanMode, setScanMode] = useState<'camera' | 'upload' | 'manual'>('camera');
  
  // Manual / file input states
  const [manualQuery, setManualQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  // Camera states
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scannerContainerId = 'admin-qr-id-camera-viewport';

  // Identified customer state
  const [identifiedCustomer, setIdentifiedCustomer] = useState<Customer | null>(null);
  const [customerBalance, setCustomerBalance] = useState<number>(0);
  const [customerTier, setCustomerTier] = useState<string>('BRONZE');
  const [customerLedger, setCustomerLedger] = useState<CashbackLedgerEntry[]>([]);
  const [scannedRawToken, setScannedRawToken] = useState<string>('');
  const [recentScans, setRecentScans] = useState<Customer[]>([]);

  // Bonus modal state
  const [isBonusModalOpen, setIsBonusModalOpen] = useState(false);
  const [bonusOperation, setBonusOperation] = useState<'add' | 'deduct'>('add');
  const [bonusAmount, setBonusAmount] = useState<string>('');
  const [bonusNote, setBonusNote] = useState<string>('');
  const [isSubmittingBonus, setIsSubmittingBonus] = useState(false);

  // Copy feedback state
  const [copiedToken, setCopiedToken] = useState(false);

  // Load sample customers for quick test lookup chips
  const [sampleCustomers, setSampleCustomers] = useState<Customer[]>([]);

  useEffect(() => {
    const list = db.getCustomers ? db.getCustomers() : [];
    setSampleCustomers(list.slice(0, 5));
  }, []);

  // Handle camera scanner lifecycle
  useEffect(() => {
    if (scanMode !== 'camera') {
      stopCameraScanner();
      return;
    }

    startCameraScanner();

    return () => {
      stopCameraScanner();
    };
  }, [scanMode, facingMode]);

  const startCameraScanner = async () => {
    setCameraError(null);
    setIsCameraActive(false);

    try {
      if (scannerRef.current) {
        try {
          await scannerRef.current.stop();
        } catch {
          // ignore
        }
      }

      await new Promise((r) => setTimeout(r, 60));
      const el = document.getElementById(scannerContainerId);
      if (!el) return;

      const html5QrCode = new Html5Qrcode(scannerContainerId);
      scannerRef.current = html5QrCode;

      const qrConfig = {
        fps: 15,
        qrbox: { width: 260, height: 260 },
        aspectRatio: 1.0,
      };

      await html5QrCode.start(
        { facingMode: facingMode },
        qrConfig,
        (decodedText) => {
          handleTokenIdentified(decodedText);
        },
        () => {
          // frame scan tick error, ignore
        }
      );

      setIsCameraActive(true);
    } catch (err: any) {
      console.warn('Camera start error:', err);
      setCameraError(
        'Kameraga ulanib bo‘lmadi yoki ruxsat berilmagan. Brauzer sozlamalaridan kamera ruxsatini yoqing yoki quyidagi qo‘lda kiritish / rasm yuklash usulidan foydalaning.'
      );
      setIsCameraActive(false);
    }
  };

  const stopCameraScanner = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch {
        // ignore
      }
      scannerRef.current = null;
    }
    setIsCameraActive(false);
    setTorchOn(false);
  };

  const toggleTorch = async () => {
    if (!scannerRef.current || !isCameraActive) return;
    try {
      const track = (scannerRef.current as any).getRunningTrackCameraCapabilities?.();
      // Try standard torch toggle if supported
      const nextTorch = !torchOn;
      await (scannerRef.current as any).applyVideoConstraints({
        advanced: [{ torch: nextTorch }],
      });
      setTorchOn(nextTorch);
    } catch (e) {
      notify('Qurilma chirog‘i (Flashlight) qo‘llab-quvvatlanmaydi', 'warning');
    }
  };

  const toggleFacingMode = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  // Central customer token processor
  const handleTokenIdentified = (rawInput: string) => {
    if (!rawInput || !rawInput.trim()) return;

    setScannedRawToken(rawInput.trim());

    // 1. Try parsing token via cashbackService
    const parsed = cashbackService.parseQrToken(rawInput.trim());
    const lookupKey = parsed.customerId || rawInput.trim();

    // 2. Lookup customer in DB
    const lookupRes = db.lookupCustomer(lookupKey);

    if (lookupRes.found && lookupRes.customer) {
      const cust = lookupRes.customer;
      setIdentifiedCustomer(cust);
      setCustomerBalance(lookupRes.cashbackBalance || cust.cashbackBalance || cust.cashback_balance || 0);
      setCustomerTier(lookupRes.tier || cust.loyaltyTier || 'BRONZE');

      // Fetch customer ledger history
      const ledger = db.getCashbackLedger ? db.getCashbackLedger(cust.id) : [];
      setCustomerLedger(ledger.slice(0, 8));

      // Append to recent scans
      setRecentScans((prev) => {
        const filtered = prev.filter((c) => c.id !== cust.id);
        return [cust, ...filtered].slice(0, 6);
      });

      notify(`Mijoz topildi: ${cust.name || 'Hurmatli mijoz'}`, 'success');
    } else {
      // Try search by phone or name
      const all = db.getCustomers ? db.getCustomers() : [];
      const cleanDigits = rawInput.replace(/\D/g, '');
      const match = all.find(
        (c) =>
          c.id === rawInput.trim() ||
          (cleanDigits.length >= 7 && (c.phone || '').replace(/\D/g, '').includes(cleanDigits)) ||
          (c.name && c.name.toLowerCase().includes(rawInput.toLowerCase().trim())) ||
          (c.telegram_user_id && c.telegram_user_id === rawInput.trim())
      );

      if (match) {
        setIdentifiedCustomer(match);
        const bal = match.cashbackBalance || match.cashback_balance || 0;
        setCustomerBalance(bal);
        setCustomerTier(match.loyaltyTier || 'BRONZE');

        const ledger = db.getCashbackLedger ? db.getCashbackLedger(match.id) : [];
        setCustomerLedger(ledger.slice(0, 8));

        setRecentScans((prev) => {
          const filtered = prev.filter((c) => c.id !== match.id);
          return [match, ...filtered].slice(0, 6);
        });

        notify(`Mijoz topildi: ${match.name}`, 'success');
      } else {
        notify('Bunday QR kod yoki ma’lumotga ega mijoz topilmadi', 'warning');
      }
    }
  };

  // Handle file QR scan
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const html5QrCode = new Html5Qrcode('qr-temp-file-scanner');
      const decodedText = await html5QrCode.scanFile(file, true);
      html5QrCode.clear();
      handleTokenIdentified(decodedText);
    } catch (err) {
      notify('Rasmdan QR kodni o‘qib bo‘lmadi. Sifatliroq rasm yuklang yoki qo‘lda kiriting.', 'error');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  // Handle manual search
  const handleManualSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!manualQuery.trim()) {
      notify('Iltimos, telefon raqami yoki QR kodni kiriting', 'warning');
      return;
    }
    setIsSearching(true);
    handleTokenIdentified(manualQuery.trim());
    setIsSearching(false);
  };

  // Reset identified customer
  const handleClearSelection = () => {
    setIdentifiedCustomer(null);
    setScannedRawToken('');
    setCustomerLedger([]);
    setManualQuery('');
    if (scanMode === 'camera' && !isCameraActive) {
      startCameraScanner();
    }
  };

  // Bonus adjust action
  const handleSaveBonus = () => {
    if (!identifiedCustomer) return;
    const amount = Number(bonusAmount);
    if (!amount || amount <= 0) {
      notify('Miqdorni to‘g‘ri kiriting (0 dan katta)', 'warning');
      return;
    }

    setIsSubmittingBonus(true);
    try {
      // Add ledger entry and update customer balance via db.addCashbackLedgerEntry
      const noteText = bonusNote.trim() || (bonusOperation === 'add' ? 'Admin tomonidan qo‘shilgan bonus' : 'Admin tomonidan yechilgan bonus');
      
      if (db.addCashbackLedgerEntry) {
        db.addCashbackLedgerEntry({
          customerId: identifiedCustomer.id,
          type: bonusOperation === 'add' ? 'BONUS' : 'SPEND',
          source: 'ADMIN_ADJUSTMENT',
          amount: amount,
          descriptionUz: noteText,
          descriptionRu: noteText,
        });
      }

      const newBal = db.getCashbackBalance ? db.getCashbackBalance(identifiedCustomer.id) : Math.max(0, customerBalance + (bonusOperation === 'add' ? amount : -amount));
      setCustomerBalance(newBal);

      const updatedLedger = db.getCashbackLedger ? db.getCashbackLedger(identifiedCustomer.id) : [];
      setCustomerLedger(updatedLedger.slice(0, 8));

      notify(
        bonusOperation === 'add'
          ? `+${amount.toLocaleString()} so‘m bonus muvaffaqiyatli hisoblandi!`
          : `-${amount.toLocaleString()} so‘m bonus muvaffaqiyatli yechildi!`,
        'success'
      );

      setIsBonusModalOpen(false);
      setBonusAmount('');
      setBonusNote('');
    } catch (err) {
      notify('Bonusni yangilashda xatolik yuz berdi', 'error');
    } finally {
      setIsSubmittingBonus(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
    notify('Nusxa olindi', 'info');
  };

  return (
    <div className="space-y-6">
      {/* Hidden file scanner container for Html5Qrcode.scanFile */}
      <div id="qr-temp-file-scanner" className="hidden" />

      {/* Page Header */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#E51F2B] to-rose-500 flex items-center justify-center text-white shadow-md shadow-red-500/20 shrink-0">
            <QrCode className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 font-heading">
                QR Identifikatsiya (Mijozlar)
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-red-100 text-[#E51F2B]">
                Loyalty & Sodiqlik
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Mijozning QR kodi orqali shaxsini aniqlash, keshbek balansi va xaridlar tarixini ko‘rish
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onNavigateModule && (
            <>
              <button
                type="button"
                onClick={() => onNavigateModule('cashback_pos')}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
                <span>Kassa (POS)</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateModule('customers')}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <User className="w-3.5 h-3.5" />
                <span>Mijozlar bazasi</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Grid: Scanner Input Section + Identified Customer View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Identification Input Modes (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Mode Switcher Tabs */}
          <div className="bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center gap-1">
            <button
              type="button"
              onClick={() => setScanMode('camera')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                scanMode === 'camera'
                  ? 'bg-[#E51F2B] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Kamera</span>
            </button>
            <button
              type="button"
              onClick={() => setScanMode('upload')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                scanMode === 'upload'
                  ? 'bg-[#E51F2B] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Rasm yuklash</span>
            </button>
            <button
              type="button"
              onClick={() => setScanMode('manual')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                scanMode === 'manual'
                  ? 'bg-[#E51F2B] text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Qo‘lda</span>
            </button>
          </div>

          {/* Mode 1: Camera Scanner */}
          {scanMode === 'camera' && (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Kamera orqali jonli skanerlash
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleFacingMode}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer"
                    title="Kamerani almashtirish (Old / Orqa)"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleTorch}
                    className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      torchOn ? 'bg-amber-500 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                    title="Chiroq (Flashlight)"
                  >
                    <Flashlight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Viewport Frame */}
              <div className="relative w-full aspect-square max-w-sm mx-auto bg-slate-900 rounded-2xl overflow-hidden border-2 border-slate-800 flex items-center justify-center">
                <div id={scannerContainerId} className="w-full h-full object-cover" />

                {/* Overlay Scanning Guide */}
                <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
                  <div className="w-48 h-48 border-2 border-dashed border-red-500/80 rounded-2xl relative">
                    <span className="absolute -top-1 -left-1 w-4 h-4 border-t-3 border-l-3 border-[#E51F2B] rounded-tl-lg" />
                    <span className="absolute -top-1 -right-1 w-4 h-4 border-t-3 border-r-3 border-[#E51F2B] rounded-tr-lg" />
                    <span className="absolute -bottom-1 -left-1 w-4 h-4 border-b-3 border-l-3 border-[#E51F2B] rounded-bl-lg" />
                    <span className="absolute -bottom-1 -right-1 w-4 h-4 border-b-3 border-r-3 border-[#E51F2B] rounded-br-lg" />
                    {/* Laser animation */}
                    <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-red-500 to-transparent absolute top-1/2 -translate-y-1/2 animate-pulse" />
                  </div>
                  <span className="mt-3 text-[11px] font-bold text-white/90 bg-black/60 px-3 py-1 rounded-full backdrop-blur-xs">
                    QR kodni ramka ichiga keltiring
                  </span>
                </div>
              </div>

              {cameraError && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">Kamera xatosi</p>
                    <p className="text-[11px] leading-relaxed text-amber-700">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => setScanMode('manual')}
                      className="text-[11px] font-black text-red-600 underline cursor-pointer hover:text-red-700"
                    >
                      Qo‘lda qidirishga o‘tish →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mode 2: Upload QR Image */}
          {scanMode === 'upload' && (
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
              <div className="space-y-1">
                <h3 className="text-xs font-bold text-slate-800">QR kod rasmini yuklash</h3>
                <p className="text-[11px] text-slate-500">
                  Mijozning telefonidan skrinshot yoki QR rasm faylini tanlang
                </p>
              </div>

              <label className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-slate-300 hover:border-red-400 rounded-2xl bg-slate-50 hover:bg-red-50/20 transition-all cursor-pointer text-center">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                  disabled={isUploading}
                />
                <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mb-3">
                  <Upload className="w-6 h-6" />
                </div>
                <span className="text-xs font-bold text-slate-800">
                  {isUploading ? 'Rasm tahlil qilinmoqda...' : 'Rasm faylini tanlang'}
                </span>
                <span className="text-[11px] text-slate-400 mt-1">PNG, JPG, WEBP formatlari</span>
              </label>
            </div>
          )}

          {/* Mode 3: Manual Input Search */}
          {scanMode === 'manual' && (
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
              <div className="space-y-1">
                <h3 className="text-xs font-bold text-slate-800">Qo‘lda qidirish</h3>
                <p className="text-[11px] text-slate-500">
                  QR token (sqr_...), telefon raqami (+998...), ism yoki Telegram ID kiriting
                </p>
              </div>

              <form onSubmit={handleManualSearch} className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={manualQuery}
                    onChange={(e) => setManualQuery(e.target.value)}
                    placeholder="sqr_... yoki +998 90 123 45 67"
                    className="w-full pl-9 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                  />
                  {manualQuery && (
                    <button
                      type="button"
                      onClick={() => setManualQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSearching || !manualQuery.trim()}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#E51F2B] hover:bg-[#c71722] text-white text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{isSearching ? 'Qidirilmoqda...' : 'Mijozni topish'}</span>
                </button>
              </form>

              {/* Sample test customers chips */}
              {sampleCustomers.length > 0 && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Tezkor sinov uchun mavjud mijozlar:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {sampleCustomers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleTokenIdentified(c.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1"
                      >
                        <User className="w-3 h-3 text-slate-500" />
                        <span>{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Recent Identifications in Session */}
          {recentScans.length > 0 && (
            <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-slate-400" />
                  Oxirgi skanerlanganlar
                </span>
                <span className="text-[10px] text-slate-400 font-mono">{recentScans.length} ta</span>
              </div>
              <div className="space-y-1.5">
                {recentScans.map((cust) => (
                  <button
                    key={cust.id}
                    type="button"
                    onClick={() => handleTokenIdentified(cust.id)}
                    className="w-full p-2 rounded-xl hover:bg-slate-50 border border-slate-100 flex items-center justify-between transition-all text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-slate-100 font-black text-slate-700 flex items-center justify-center text-[10px]">
                        {(cust.name || 'M').slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">{cust.name}</p>
                        <p className="text-[10px] text-slate-400 truncate">{cust.phone}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Identified Customer Profile & Loyalty Card (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {identifiedCustomer ? (
            <div className="space-y-4 animate-in fade-in duration-200">
              {/* Main Profile Card */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                {/* Card Banner */}
                <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-[#17233A] p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-xs border border-white/20 flex items-center justify-center text-white text-xl font-black font-heading shadow-inner">
                      {(identifiedCustomer.name || 'M').slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base sm:text-lg font-black text-white font-heading">
                          {identifiedCustomer.name}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          Tasdiqlangan
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 font-mono mt-0.5 flex items-center gap-1.5">
                        <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                        <span>{identifiedCustomer.phone || 'Telefon kiritilmagan'}</span>
                        {identifiedCustomer.telegram_user_id && (
                          <span className="text-[10px] bg-sky-500/20 text-sky-300 px-1.5 py-0.2 rounded font-mono ml-1">
                            TG: {identifiedCustomer.telegram_user_id}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Loyalty Tier Badge */}
                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <div className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-white shadow-sm flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                      <span className="text-xs font-black uppercase tracking-wider">
                        {customerTier} TIER
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 transition-all cursor-pointer"
                      title="Tozalash va boshqa mijozni skanerlash"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Metrics 4-Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 sm:p-5 border-b border-slate-100 bg-slate-50/50">
                  <div className="bg-white p-3.5 rounded-xl border border-slate-200/60 shadow-2xs">
                    <div className="flex items-center gap-1.5 text-amber-600 mb-1">
                      <Coins className="w-4 h-4" />
                      <span className="text-[11px] font-bold text-slate-500">Keshbek balansi</span>
                    </div>
                    <p className="text-base sm:text-lg font-black text-slate-900 font-mono">
                      {customerBalance.toLocaleString()} <span className="text-xs font-bold text-slate-500">so‘m</span>
                    </p>
                  </div>

                  <div className="bg-white p-3.5 rounded-xl border border-slate-200/60 shadow-2xs">
                    <div className="flex items-center gap-1.5 text-blue-600 mb-1">
                      <ShoppingBag className="w-4 h-4" />
                      <span className="text-[11px] font-bold text-slate-500">Jami xaridlar</span>
                    </div>
                    <p className="text-base sm:text-lg font-black text-slate-900 font-mono">
                      {(identifiedCustomer.totalSpent || 0).toLocaleString()}{' '}
                      <span className="text-xs font-bold text-slate-500">so‘m</span>
                    </p>
                  </div>

                  <div className="bg-white p-3.5 rounded-xl border border-slate-200/60 shadow-2xs">
                    <div className="flex items-center gap-1.5 text-purple-600 mb-1">
                      <Clock className="w-4 h-4" />
                      <span className="text-[11px] font-bold text-slate-500">Buyurtmalar</span>
                    </div>
                    <p className="text-base sm:text-lg font-black text-slate-900 font-mono">
                      {identifiedCustomer.orderCount || 1}{' '}
                      <span className="text-xs font-bold text-slate-500">ta</span>
                    </p>
                  </div>

                  <div className="bg-white p-3.5 rounded-xl border border-slate-200/60 shadow-2xs">
                    <div className="flex items-center gap-1.5 text-emerald-600 mb-1">
                      <ShieldCheck className="w-4 h-4" />
                      <span className="text-[11px] font-bold text-slate-500">Mijoz kodi</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-mono font-bold text-slate-700 truncate">
                        {identifiedCustomer.id.slice(0, 10)}...
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(identifiedCustomer.id)}
                        className="p-1 hover:text-slate-900 text-slate-400"
                        title="Nusxalash"
                      >
                        {copiedToken ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Quick Action Buttons */}
                <div className="p-4 sm:p-5 flex flex-wrap items-center gap-2.5 bg-white">
                  {onNavigateModule && (
                    <button
                      type="button"
                      onClick={() => onNavigateModule('cashback_pos')}
                      className="px-4 py-2.5 rounded-xl bg-[#E51F2B] hover:bg-[#c71722] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-2 cursor-pointer"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>Kassa (POS)da ishlatish</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setBonusOperation('add');
                      setIsBonusModalOpen(true);
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Bonus berish</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setBonusOperation('deduct');
                      setIsBonusModalOpen(true);
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>Bonus yechish</span>
                  </button>

                  {onNavigateModule && (
                    <button
                      type="button"
                      onClick={() => onNavigateModule('customers')}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>To‘liq profil</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Recent Cashback Ledger History */}
              <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                    <History className="w-4 h-4 text-[#E51F2B]" />
                    Oxirgi Keshbek va Bonus Tranzaksiyalari
                  </h3>
                  <span className="text-[11px] text-slate-400 font-mono">
                    {customerLedger.length} ta yozuv
                  </span>
                </div>

                {customerLedger.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 bg-slate-50/50 rounded-xl border border-slate-100 space-y-1">
                    <p className="text-xs font-medium">Hozircha bonus operatsiyalari mavjud emas</p>
                    <p className="text-[10px]">Xaridlar amalga oshirilganda bu yerda avtomatik ko‘rinadi</p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {customerLedger.map((item, idx) => {
                      const isEarned = (item.type || '').toUpperCase() === 'EARNED';
                      return (
                        <div
                          key={item.id || idx}
                          className="p-2.5 rounded-xl border border-slate-100 hover:bg-slate-50/60 transition-all flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                isEarned ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {isEarned ? <Plus className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-800 truncate">
                                {item.descriptionUz || item.descriptionRu || (isEarned ? 'Xariddan keshbek' : 'Kassada to‘lov')}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {item.createdAt ? formatTashkentDateTime(item.createdAt) : 'Bugun'}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span
                              className={`font-black font-mono text-xs ${
                                isEarned ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              {isEarned ? '+' : '-'}
                              {(item.amount || 0).toLocaleString()} so‘m
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Empty State when no customer is scanned yet */
            <div className="bg-white rounded-2xl p-8 sm:p-12 border border-slate-200/80 shadow-2xs text-center flex flex-col items-center justify-center space-y-4 min-h-[380px]">
              <div className="w-16 h-16 rounded-3xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400">
                <QrCode className="w-8 h-8" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h3 className="text-sm font-bold text-slate-800 font-heading">
                  Mijoz hali tanilmadi
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Chap tomondagi kamera skaneridan foydalaning, QR rasm yuklang yoki mijozning telefon raqamini kiriting.
                </p>
              </div>
              <div className="pt-2 flex items-center gap-2 text-[11px] text-slate-400">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Markaziy SAHAR.UZ ma’lumotlar bazasi bilan real-vaqt sinxronlash</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bonus Deposit / Deduction Modal */}
      {isBonusModalOpen && identifiedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-100">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
                <Coins className="w-4 h-4 text-amber-500" />
                <span>
                  {bonusOperation === 'add' ? 'Bonus ball hisoblash' : 'Bonus ball yechish'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setIsBonusModalOpen(false)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs space-y-1">
              <p className="font-bold text-slate-800">{identifiedCustomer.name}</p>
              <p className="text-[11px] text-slate-500">
                Joriy keshbek balansi:{' '}
                <strong className="text-slate-900 font-mono font-bold">
                  {customerBalance.toLocaleString()} so‘m
                </strong>
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {bonusOperation === 'add' ? 'Qo‘shiladigan summa (so‘m) *' : 'Yechiladigan summa (so‘m) *'}
                </label>
                <input
                  type="number"
                  min="1"
                  max={bonusOperation === 'deduct' ? customerBalance : undefined}
                  value={bonusAmount}
                  onChange={(e) => setBonusAmount(e.target.value)}
                  placeholder="Masalan: 50000"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Izoh / Sabab
                </label>
                <input
                  type="text"
                  value={bonusNote}
                  onChange={(e) => setBonusNote(e.target.value)}
                  placeholder="Masalan: Maxsus bayram aksiyasi bonusi"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsBonusModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSaveBonus}
                disabled={isSubmittingBonus || !bonusAmount}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50 ${
                  bonusOperation === 'add'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {isSubmittingBonus ? 'Saqlanmoqda...' : 'Tasdiqlash'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
