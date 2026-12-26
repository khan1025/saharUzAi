import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Scan,
  Camera,
  Barcode,
  Search,
  Plus,
  CheckCircle2,
  AlertCircle,
  Package,
  Layers,
  ArrowRight,
  RotateCcw,
  Volume2,
  VolumeX,
  Keyboard,
  Sparkles,
  Zap,
} from 'lucide-react';
import { InboundReceiptItem, Product, ProductVariant } from '../../../types';
import { stockIntakeService, BarcodeLookupResult } from '../../../services/stockIntakeService';
import { AskDuplicateBarcodeModal } from '../modals/AskDuplicateBarcodeModal';
import { InlineProductCreateModal } from '../modals/InlineProductCreateModal';
import { haptic } from '../../../utils/haptic';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

interface ModeBarcodeQuickIntakeProps {
  branch: string;
  warehouse: string;
  supplierId?: string;
  supplierName?: string;
  items: InboundReceiptItem[];
  onAddItem: (item: InboundReceiptItem) => void;
  onUpdateItemQuantity: (index: number, newQty: number) => void;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const ModeBarcodeQuickIntake: React.FC<ModeBarcodeQuickIntakeProps> = ({
  branch,
  warehouse,
  supplierId,
  supplierName,
  items,
  onAddItem,
  onUpdateItemQuantity,
  showToast,
}) => {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [currentLookup, setCurrentLookup] = useState<BarcodeLookupResult | null>(null);

  // Intake Form values for currently scanned product
  const [inputQuantity, setInputQuantity] = useState<number>(1);
  const [selectedUnit, setSelectedUnit] = useState<string>('dona');
  const [unitsPerPackage, setUnitsPerPackage] = useState<number>(1);
  const [costPrice, setCostPrice] = useState<number>(0);
  const [salePrice, setSalePrice] = useState<number>(0);
  const [priceSource, setPriceSource] = useState<string>('manual');
  const [expiryDate, setExpiryDate] = useState<string>('');

  // Ask Duplicate Modal State
  const [duplicateModal, setDuplicateModal] = useState<{
    isOpen: boolean;
    barcode: string;
    productName: string;
    existingIndex: number;
    existingQuantity: number;
    newQuantity: number;
    unit: string;
    pendingItem?: InboundReceiptItem;
  }>({
    isOpen: false,
    barcode: '',
    productName: '',
    existingIndex: -1,
    existingQuantity: 0,
    newQuantity: 1,
    unit: 'dona',
  });

  // Inline Create Modal State
  const [inlineCreateOpen, setInlineCreateOpen] = useState(false);
  const [unfoundBarcode, setUnfoundBarcode] = useState('');

  // Camera Scanner State (Html5Qrcode engine for 100% iOS, Android & Telegram WebApp compatibility)
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const lastScannedTextRef = useRef<string>('');
  const lastScannedTimeRef = useRef<number>(0);

  // Sound feedback
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Input refs for automatic focus cycling
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const quantityInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-focus barcode input on mount
  useEffect(() => {
    barcodeInputRef.current?.focus();
  }, []);

  const playBeep = useCallback((success: boolean = true) => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = success ? 1200 : 350;
      gain.gain.value = 0.15;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + (success ? 0.08 : 0.2));
    } catch {
      // AudioContext not allowed or not supported
    }
  }, [soundEnabled]);

  // Handle Barcode Lookup
  const handlePerformLookup = async (codeToLookup: string) => {
    const clean = codeToLookup.trim();
    if (!clean) return;

    setIsSearching(true);
    try {
      const result = await stockIntakeService.lookupBarcode(clean, branch, supplierId);
      if (result.found && result.product) {
        playBeep(true);
        haptic.notification('success');
        setCurrentLookup(result);

        const prod = result.product;
        const baseUnit = prod.base_unit || prod.unit || 'dona';
        const pkgMultiplier = prod.units_per_package || 12;
        const pkgType = prod.package_type || 'blok';

        setSelectedUnit(baseUnit);
        setUnitsPerPackage(1);

        // Price autofill
        const purchasePrice = result.lastPurchasePrice ?? prod.cost_price ?? prod.costPrice ?? 0;
        setCostPrice(purchasePrice);
        setSalePrice(prod.price || 0);
        setPriceSource(result.priceSource || (purchasePrice > 0 ? 'auto' : 'manual'));
        setInputQuantity(1);

        // Focus next field: Quantity input!
        setTimeout(() => {
          quantityInputRef.current?.focus();
          quantityInputRef.current?.select();
        }, 50);
      } else {
        playBeep(false);
        haptic.notification('warning');
        setCurrentLookup(null);
        setUnfoundBarcode(clean);
        setInlineCreateOpen(true);
        showToast(`Shtrix-kod bazada topilmadi: ${clean}. Yangi mahsulot yarating.`, 'warning');
      }
    } catch (err: any) {
      playBeep(false);
      showToast('Shtrix-kodni qidirishda xatolik', 'error');
    } finally {
      setIsSearching(false);
    }
  };

  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handlePerformLookup(barcodeInput);
    }
  };

  // Add the prepared product to the intake table
  const handleCommitItem = () => {
    if (!currentLookup || !currentLookup.product) return;

    const prod = currentLookup.product;
    const variant = currentLookup.variant;
    const cleanQty = Math.max(0.01, Number(inputQuantity) || 1);
    const cleanCost = Math.max(0, Number(costPrice) || 0);
    const cleanSale = Math.max(0, Number(salePrice) || 0);

    // Calculate total units based on package conversion
    const totalUnits = Math.round(cleanQty * unitsPerPackage * 1000) / 1000;
    const totalPurchaseAmount = Math.round(cleanQty * cleanCost);

    const newItem: InboundReceiptItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: prod.id,
      variantId: variant?.id,
      variantName: variant?.variantName,
      productName: prod.name_uz || prod.nameUz || 'Mahsulot',
      barcode: currentLookup.product.barcode || barcodeInput.trim(),
      quantity: totalUnits, // Base units stored authoritative
      unit: prod.base_unit || prod.unit || 'dona',
      packageQuantity: cleanQty,
      unitsPerPackage,
      unitType: selectedUnit,
      costPrice: cleanCost,
      salePrice: cleanSale > 0 ? cleanSale : undefined,
      totalPurchaseAmount,
      expiryDate: expiryDate || undefined,
      status: 'MATCHED',
    };

    // Check for duplicate barcode in current table
    const existingIndex = items.findIndex((it) => {
      const matchBarcode = it.barcode && newItem.barcode && it.barcode.trim() === newItem.barcode.trim();
      const matchProdId = it.productId && newItem.productId && it.productId === newItem.productId;
      return matchBarcode || matchProdId;
    });

    if (existingIndex >= 0) {
      // Show ASK Modal
      const existing = items[existingIndex];
      setDuplicateModal({
        isOpen: true,
        barcode: newItem.barcode || '',
        productName: newItem.productName,
        existingIndex,
        existingQuantity: existing.quantity,
        newQuantity: newItem.quantity,
        unit: existing.unit || 'dona',
        pendingItem: newItem,
      });
      return;
    }

    // Direct add
    onAddItem(newItem);
    haptic.selection();
    showToast(`${newItem.productName} (${newItem.quantity} ${newItem.unit}) qo‘shildi`, 'success');

    // Reset scanner for next product
    resetScannerState();
  };

  const resetScannerState = () => {
    setCurrentLookup(null);
    setBarcodeInput('');
    setInputQuantity(1);
    setCostPrice(0);
    setSalePrice(0);
    setExpiryDate('');
    setTimeout(() => {
      barcodeInputRef.current?.focus();
    }, 50);
  };

  // Duplicate Modal Responses
  const handleIncrementExisting = () => {
    const { existingIndex, existingQuantity, newQuantity } = duplicateModal;
    if (existingIndex >= 0) {
      const updatedQty = existingQuantity + newQuantity;
      onUpdateItemQuantity(existingIndex, updatedQty);
      showToast(`Miqdor oshirildi: ${updatedQty} ${duplicateModal.unit}`, 'success');
      haptic.notification('success');
    }
    setDuplicateModal((prev) => ({ ...prev, isOpen: false }));
    resetScannerState();
  };

  const handleCreateSeparateRow = () => {
    if (duplicateModal.pendingItem) {
      onAddItem(duplicateModal.pendingItem);
      showToast(`Alohida yangi qator sifatida qo‘shildi`, 'success');
      haptic.selection();
    }
    setDuplicateModal((prev) => ({ ...prev, isOpen: false }));
    resetScannerState();
  };

  // Camera Scanning Support (Html5Qrcode engine)
  const startCameraScanner = async () => {
    setIsCameraActive(true);
    setCameraError(null);

    // Allow DOM element to mount
    setTimeout(async () => {
      try {
        if (html5QrCodeRef.current) {
          try {
            if (html5QrCodeRef.current.isScanning) {
              await html5QrCodeRef.current.stop();
            }
            html5QrCodeRef.current.clear();
          } catch {}
          html5QrCodeRef.current = null;
        }

        const containerEl = document.getElementById('stock-intake-scanner-view');
        if (!containerEl) {
          setCameraError('Skaner oynasi topilmadi');
          return;
        }

        const qr = new Html5Qrcode('stock-intake-scanner-view', {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.QR_CODE,
          ],
          verbose: false,
        });
        html5QrCodeRef.current = qr;

        await qr.start(
          { facingMode: 'environment' },
          {
            fps: 15,
            qrbox: (viewfinderWidth, viewfinderHeight) => ({
              width: Math.min(viewfinderWidth * 0.88, 320),
              height: Math.min(viewfinderHeight * 0.75, 200),
            }),
            aspectRatio: 1.333,
          },
          (decodedText) => {
            const now = Date.now();
            if (decodedText === lastScannedTextRef.current && now - lastScannedTimeRef.current < 2000) {
              return; // debounce duplicate scan
            }
            lastScannedTextRef.current = decodedText;
            lastScannedTimeRef.current = now;

            playBeep(true);
            haptic.notification('success');
            setBarcodeInput(decodedText);
            handlePerformLookup(decodedText);
          },
          () => {
            // frame scanning tick - ignore
          }
        );
      } catch (err: any) {
        console.error('[Html5Qrcode Scanner Error]', err);
        setCameraError(
          err.message || 'Kameraga ulanib bo‘lmadi. Brauzer yoki Telegram sozlamalarida kamera ruxsatini yoqing.'
        );
      }
    }, 150);
  };

  const stopCameraScanner = async () => {
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning) {
          await html5QrCodeRef.current.stop();
        }
        html5QrCodeRef.current.clear();
      } catch (e) {
        console.warn('[Html5Qrcode Stop Notice]', e);
      }
      html5QrCodeRef.current = null;
    }
    setIsCameraActive(false);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (html5QrCodeRef.current) {
        if (html5QrCodeRef.current.isScanning) {
          html5QrCodeRef.current.stop().catch(() => {});
        }
        html5QrCodeRef.current.clear();
        html5QrCodeRef.current = null;
      }
    };
  }, []);

  return (
    <div className="space-y-4">
      {/* 1. Barcode Scanner Bar */}
      <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {/* Barcode Input with Auto-focus */}
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Scan className="w-5 h-5 text-red-600 animate-pulse" />
            </div>
            <input
              ref={barcodeInputRef}
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              onKeyDown={handleBarcodeKeyDown}
              placeholder="Shtrix-kodni skanerlang yoki kiriting (Enter)..."
              className="w-full pl-11 pr-24 py-3 bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 focus:border-red-600 dark:focus:border-red-500 rounded-xl font-mono text-sm font-bold text-slate-900 dark:text-white outline-hidden shadow-inner transition-colors"
            />
            <div className="absolute inset-y-0 right-1.5 flex items-center gap-1">
              <button
                type="button"
                onClick={() => handlePerformLookup(barcodeInput)}
                disabled={isSearching || !barcodeInput.trim()}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs cursor-pointer disabled:opacity-40 transition-all flex items-center gap-1"
              >
                {isSearching ? <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Qidirish</span>
              </button>
            </div>
          </div>

          {/* Action Buttons: Camera + Sound */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={isCameraActive ? stopCameraScanner : startCameraScanner}
              className={`px-3.5 py-3 rounded-xl border font-bold text-xs flex items-center gap-2 cursor-pointer transition-all ${
                isCameraActive
                  ? 'bg-red-600 text-white border-red-600 shadow-md animate-pulse'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>{isCameraActive ? 'Kamerani to‘xtatish' : 'Kamera skaneri'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-400 cursor-pointer"
              title={soundEnabled ? 'Ovozni o‘chirish' : 'Ovozni yoqish'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-600" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Live Camera Viewport (Html5Qrcode scanner) */}
        {isCameraActive && (
          <div className="mt-4 p-3 bg-slate-900 rounded-2xl relative overflow-hidden flex flex-col items-center">
            <div className="relative w-full max-w-sm aspect-4/3 rounded-xl overflow-hidden bg-black flex items-center justify-center">
              <div id="stock-intake-scanner-view" className="w-full h-full" />
              {/* Laser line overlay */}
              <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-red-500 shadow-[0_0_12px_rgba(239,68,68,1)] pointer-events-none animate-pulse" />
              <div className="absolute bottom-2 text-white text-[11px] bg-black/75 px-3 py-1 rounded-full font-mono pointer-events-none z-10 flex items-center gap-1.5 shadow-md">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                <span>Shtrix-kodni qizil chiziqqa to‘g‘rilang</span>
              </div>
            </div>
            {cameraError && (
              <div className="text-red-400 text-xs mt-2.5 p-2 bg-red-950/40 rounded-xl border border-red-900/40 text-center font-medium max-w-sm">
                {cameraError}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Scanned Product Card & Quick Intake Panel */}
      {currentLookup && currentLookup.product && (
        <div className="p-4 bg-emerald-50/60 dark:bg-emerald-950/20 rounded-2xl border-2 border-emerald-500/50 shadow-md animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            {/* Left: Product Info */}
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <div className="w-16 h-16 rounded-xl bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 p-1 flex items-center justify-center shrink-0 shadow-xs">
                {currentLookup.product.image ? (
                  <img
                    src={currentLookup.product.image}
                    alt={currentLookup.product.name_uz}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <Package className="w-8 h-8 text-emerald-600" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white font-bold text-[10px] uppercase">
                    Bazada mavjud
                  </span>
                  <span className="font-mono text-xs text-slate-500 font-bold">
                    {currentLookup.product.barcode}
                  </span>
                  {currentLookup.variant && (
                    <span className="text-[11px] font-bold text-blue-600 bg-blue-100 dark:bg-blue-900/60 px-2 py-0.5 rounded">
                      Variant: {currentLookup.variant.variantName}
                    </span>
                  )}
                </div>
                <h4 className="font-black text-slate-900 dark:text-white text-base mt-0.5 truncate">
                  {currentLookup.product.name_uz || currentLookup.product.nameUz}
                </h4>
                <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 mt-1 flex-wrap">
                  <span>Filial qoldig‘i: <strong className="text-slate-900 dark:text-white">{currentLookup.branchStock} {currentLookup.product.unit || 'dona'}</strong></span>
                  <span>•</span>
                  <span>Amaldagi sotuv narxi: <strong className="text-emerald-600">{Number(currentLookup.product.price).toLocaleString()} so‘m</strong></span>
                </div>
              </div>
            </div>

            {/* Right: Quick Entry Fields */}
            <div className="w-full lg:w-auto flex flex-wrap items-center gap-2.5 bg-white dark:bg-slate-900 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800/80 shrink-0">
              {/* Unit Dropdown */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 uppercase">Birlik</label>
                <select
                  value={selectedUnit}
                  onChange={(e) => {
                    const u = e.target.value;
                    setSelectedUnit(u);
                    const conv = currentLookup.unitConversions.find((c) => c.unit === u);
                    setUnitsPerPackage(conv?.multiplier || 1);
                  }}
                  className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold"
                >
                  {currentLookup.unitConversions.map((conv, idx) => (
                    <option key={idx} value={conv.unit}>
                      {conv.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quantity Input */}
              <div className="w-24">
                <label className="block text-[10px] font-bold text-slate-400 uppercase">Miqdor</label>
                <input
                  ref={quantityInputRef}
                  type="number"
                  min="0.1"
                  step="any"
                  value={inputQuantity}
                  onChange={(e) => setInputQuantity(parseFloat(e.target.value) || 1)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCommitItem();
                    }
                  }}
                  className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-black text-center text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-hidden"
                />
              </div>

              {/* Cost Price */}
              <div className="w-32">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase">
                  <span>Xarid narxi</span>
                  {priceSource === 'branch_supplier' && <span className="text-emerald-500 font-bold">Avto</span>}
                </div>
                <input
                  type="number"
                  min="0"
                  value={costPrice || ''}
                  onChange={(e) => {
                    setCostPrice(Number(e.target.value) || 0);
                    setPriceSource('edited');
                  }}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-bold text-blue-600 dark:text-blue-400 outline-hidden"
                />
              </div>

              {/* Commit Button */}
              <button
                type="button"
                onClick={handleCommitItem}
                className="px-4 py-2 mt-3.5 sm:mt-0 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer transition-all active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>Qo‘shish (Enter)</span>
              </button>
            </div>
          </div>

          {/* Unit calculation preview */}
          {unitsPerPackage > 1 && (
            <div className="mt-2.5 pt-2 border-t border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              <span>
                Qadoq konversiyasi: <strong>{inputQuantity} {selectedUnit}</strong> × {unitsPerPackage} ={' '}
                <strong className="text-emerald-600 font-bold">{inputQuantity * unitsPerPackage} {currentLookup.product.unit || 'dona'}</strong> omborga qo‘shiladi
              </span>
            </div>
          )}
        </div>
      )}

      {/* Duplicate Barcode ASK Modal */}
      <AskDuplicateBarcodeModal
        isOpen={duplicateModal.isOpen}
        barcode={duplicateModal.barcode}
        productName={duplicateModal.productName}
        existingQuantity={duplicateModal.existingQuantity}
        newQuantity={duplicateModal.newQuantity}
        unit={duplicateModal.unit}
        onIncrementExisting={handleIncrementExisting}
        onCreateSeparateRow={handleCreateSeparateRow}
        onCancel={() => setDuplicateModal((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Inline Create Modal */}
      <InlineProductCreateModal
        isOpen={inlineCreateOpen}
        initialBarcode={unfoundBarcode}
        supplierId={supplierId}
        onCreated={(prod) => {
          showToast(`"${prod.name_uz}" katalogga qo‘shildi`, 'success');
          handlePerformLookup(prod.barcode || unfoundBarcode);
        }}
        onClose={() => setInlineCreateOpen(false)}
      />
    </div>
  );
};
