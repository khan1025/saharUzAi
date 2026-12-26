import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  Search,
  CheckCircle2,
  AlertTriangle,
  ShoppingCart,
  Plus,
  BarChart2,
  Printer,
  Edit3,
  X,
  Package,
  Layers,
  Sparkles,
  Calendar,
  Save,
  Tag,
  RefreshCw,
  Flashlight,
} from 'lucide-react';
import { Product, ProductBatch, UnitType } from '../../types';
import { db } from '../../services/database';
import { inventoryService, BarcodeLookupResult } from '../../services/inventoryManagementService';
import { PriceLabelModal } from './PriceLabelModal';
import { haptic } from '../../utils/haptic';

interface BarcodeScannerViewProps {
  onAddToCart?: (product: Product) => void;
  onAuditScan?: (barcode: string) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onProductCreated?: (product: Product) => void;
  onClose?: () => void;
}

export const BarcodeScannerView: React.FC<BarcodeScannerViewProps> = ({
  onAddToCart,
  onAuditScan,
  showToast,
  onProductCreated,
  onClose,
}) => {
  const [manualCode, setManualCode] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  // Lookup state
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<BarcodeLookupResult | null>(null);

  // Modals inside scanner
  const [isPriceLabelOpen, setIsPriceLabelOpen] = useState(false);
  const [isEditingPrice, setIsEditingPrice] = useState(false);
  const [quickNewPrice, setQuickNewPrice] = useState<number | ''>('');
  const [isQuickInboundOpen, setIsQuickInboundOpen] = useState(false);
  const [inboundQty, setInboundQty] = useState<number>(10);
  const [inboundCost, setInboundCost] = useState<number | ''>('');
  const [inboundExpiry, setInboundExpiry] = useState('');

  // Unregistered Product Form State
  const [newNameUz, setNewNameUz] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newUnit, setNewUnit] = useState<UnitType>('dona');
  const [newWeightVolume, setNewWeightVolume] = useState('');
  const [newCostPrice, setNewCostPrice] = useState<number | ''>('');
  const [newSalePrice, setNewSalePrice] = useState<number | ''>('');
  const [newSupplier, setNewSupplier] = useState('');
  const [newInitialQty, setNewInitialQty] = useState<number>(1);
  const [newExpiryDate, setNewExpiryDate] = useState('');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isRunningRef = useRef<boolean>(false);
  const categories = db.getCategories();

  useEffect(() => {
    if (isCameraActive) {
      startScanner();
    } else {
      stopScanner();
    }
    return () => {
      stopScanner();
    };
  }, [isCameraActive, facingMode]);

  const startScanner = async () => {
    try {
      setCameraError(null);
      if (scannerRef.current && isRunningRef.current) {
        await scannerRef.current.stop();
        isRunningRef.current = false;
      }

      const containerId = 'barcode-scanner-viewport';
      const containerEl = document.getElementById(containerId);
      if (!containerEl) return;

      const html5QrCode = new Html5Qrcode(containerId);
      scannerRef.current = html5QrCode;

      const config = {
        fps: 15,
        qrbox: { width: 280, height: 200 },
        aspectRatio: 1.33,
      };

      await html5QrCode.start(
        { facingMode },
        config,
        (decodedText: string) => {
          handleCodeDetected(decodedText);
        },
        () => {}
      );
      isRunningRef.current = true;
    } catch (err: any) {
      console.warn('[Barcode Scanner Camera Warning]', err);
      setCameraError('Kameraga ulanib bo‘lmadi yoki ruxsat yo‘q. Kodni qo‘lda kiritishingiz mumkin.');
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

  const handleCodeDetected = (code: string) => {
    if (!code || code === scannedCode) return;
    haptic.impact('medium');
    setScannedCode(code);
    executeLookup(code);
  };

  const executeLookup = (code: string) => {
    const result = inventoryService.lookupBarcode(code);
    setLookupResult(result);
    setScannedCode(code);

    if (result.found && result.product) {
      haptic.notification('success');
      showToast(`Topildi: ${result.product.name_uz || result.product.nameUz}`, 'success');
      setQuickNewPrice(result.product.price);
      setInboundCost(result.product.cost_price || result.product.costPrice || '');
    } else {
      haptic.notification('warning');
      // Pre-fill barcode in new product form
      setNewCostPrice('');
      setNewSalePrice('');
      setNewNameUz('');
      setNewWeightVolume('');
      setNewInitialQty(10);
      setNewExpiryDate(new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10));
    }
  };

  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleCodeDetected(manualCode.trim());
    setManualCode('');
  };

  // Quick Action 1: Add to Cart
  const handleAddToCart = () => {
    if (!lookupResult?.product) return;
    if (lookupResult.isSaleBlocked) {
      showToast('⚠️ Ushbu mahsulotning sroki o‘tgan! Sotuv bloklangan.', 'error');
      return;
    }
    haptic.impact('medium');
    if (onAddToCart) {
      onAddToCart(lookupResult.product);
      showToast(`${lookupResult.product.name_uz || lookupResult.product.nameUz} savatga qo‘shildi`, 'success');
    }
  };

  // Quick Action 2: Quick Inbound Batch
  const handleQuickInbound = () => {
    if (!lookupResult?.product) return;
    if (inboundQty <= 0) {
      showToast('Kirim miqdori 1 dan katta bo‘lishi kerak', 'error');
      return;
    }

    const cost = Number(inboundCost) || lookupResult.product.cost_price || 0;
    const today = new Date().toISOString().slice(0, 10);
    const exp = inboundExpiry || new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);

    const batch = db.addProductBatch({
      batchNumber: `BATCH-${today.replace(/-/g, '')}-${Math.floor(Math.random() * 90 + 10)}`,
      productId: lookupResult.product.id,
      productName: lookupResult.product.name_uz || lookupResult.product.nameUz || '',
      barcode: lookupResult.product.barcode || scannedCode || '',
      quantity: inboundQty,
      remainingQuantity: inboundQty,
      arrivalDate: today,
      expiryDate: exp,
      costPrice: cost,
      salePrice: lookupResult.product.price,
      branch: 'Bosh do‘kon',
      createdBy: 'Kassir / Scanner',
      sourceType: 'barcode',
      status: 'ACTIVE',
    });

    // Update Product Stock
    const currentStock = lookupResult.product.stock_quantity ?? lookupResult.product.stockQuantity ?? 0;
    const newStock = currentStock + inboundQty;
    db.updateProduct(lookupResult.product.id, {
      stock_quantity: newStock,
      stockQuantity: newStock,
      stock_status: 'IN_STOCK',
      inStock: true,
    });

    haptic.notification('success');
    showToast(`Kirim qilindi: +${inboundQty} dona partiya qo‘shildi`, 'success');
    setIsQuickInboundOpen(false);
    // Refresh lookup
    if (scannedCode) executeLookup(scannedCode);
  };

  // Quick Action 3: Count in Audit (+1)
  const handleAuditCount = () => {
    if (!scannedCode) return;
    haptic.impact('light');
    if (onAuditScan) {
      onAuditScan(scannedCode);
      showToast(`Inventarizatsiya hisobiga +1 qo‘shildi: ${scannedCode}`, 'info');
    } else {
      // Find active inventory session
      const sessions = db.getInventorySessions();
      const active = sessions.find((s) => s.status === 'IN_PROGRESS');
      if (active) {
        inventoryService.scanItemInInventorySession(active.id, scannedCode, 1);
        showToast(`Inventarizatsiyada sanaldi (+1): ${lookupResult?.product?.name_uz || scannedCode}`, 'success');
      } else {
        showToast('Hozirda faol inventarizatsiya sessiyasi yo‘q. Inventarizatsiya bo‘limidan yangi sessiya oching.', 'info');
      }
    }
  };

  // Quick Action 4: Save Quick Price
  const handleSaveQuickPrice = () => {
    if (!lookupResult?.product || !quickNewPrice || Number(quickNewPrice) <= 0) {
      showToast('Narx musbat son bo‘lishi kerak', 'error');
      return;
    }

    const updated = db.updateProductPrice(
      lookupResult.product.id,
      Number(quickNewPrice),
      'Kassir / Scanner',
      'Skaner orqali tezkor narx o‘zgarishi'
    );

    if (updated) {
      haptic.notification('success');
      showToast(`Yangi narx saqlandi: ${Number(quickNewPrice).toLocaleString()} so‘m`, 'success');
      setIsEditingPrice(false);
      if (scannedCode) executeLookup(scannedCode);
    }
  };

  // Register New Product when not found
  const handleRegisterNewProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scannedCode) {
      showToast('Shtrix-kod mavjud emas', 'error');
      return;
    }
    if (!newNameUz.trim()) {
      showToast('Mahsulot nomini kiriting', 'error');
      return;
    }
    if (!newCostPrice || Number(newCostPrice) <= 0) {
      showToast('Kelish narxini kiriting', 'error');
      return;
    }
    if (!newSalePrice || Number(newSalePrice) <= 0) {
      showToast('Sotish narxini kiriting', 'error');
      return;
    }

    const res = inventoryService.registerProductWithBarcode({
      nameUz: newNameUz.trim(),
      barcode: scannedCode,
      categoryId: newCategoryId || categories[0]?.id || 'cat-kundalik',
      unit: newUnit,
      weightVolume: newWeightVolume.trim() || undefined,
      costPrice: Number(newCostPrice),
      salePrice: Number(newSalePrice),
      initialQuantity: Number(newInitialQty) || 0,
      supplier: newSupplier.trim() || undefined,
      expiryDate: newExpiryDate || undefined,
      createdBy: 'Admin / Scanner',
    });

    if (res.success && res.product) {
      haptic.notification('success');
      showToast(`🎉 "${res.product.name_uz}" bazaga muvaffaqiyatli saqlandi!`, 'success');
      if (onProductCreated) onProductCreated(res.product);
      executeLookup(scannedCode);
    } else {
      showToast(res.error || 'Saqlashda xatolik', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Camera Viewport & Controls */}
      <div className="relative bg-black rounded-3xl overflow-hidden shadow-xl border border-zinc-200 dark:border-zinc-800">
        <div id="barcode-scanner-viewport" className="w-full min-h-[260px] max-h-[340px] flex items-center justify-center" />

        {/* Viewfinder Overlay */}
        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4">
          <div className="w-64 h-36 border-2 border-red-500/80 rounded-2xl relative">
            <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-red-500 rounded-tl-lg" />
            <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-red-500 rounded-tr-lg" />
            <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-red-500 rounded-bl-lg" />
            <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-red-500 rounded-br-lg" />
            {/* Animated Red Scanning Line */}
            <div className="w-full h-0.5 bg-red-500/90 shadow-[0_0_8px_#ef4444] animate-pulse absolute top-1/2 -translate-y-1/2" />
          </div>
          <p className="text-white/80 text-[11px] font-semibold mt-3 bg-black/50 backdrop-blur-md px-3 py-1 rounded-full">
            Shtrix-kod yoki QR kodni ramka markaziga tuting
          </p>
        </div>

        {/* Camera Top Controls */}
        <div className="absolute top-3 right-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
            className="w-9 h-9 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80 text-xs font-bold"
            title="Kamerani almashtirish"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {cameraError && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 rounded-2xl text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>{cameraError}</span>
        </div>
      )}

      {/* 2. Manual Barcode Entry Form */}
      <form onSubmit={handleManualSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Shtrix-kodni qo‘lda kiriting (masalan: 123456789)..."
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl pl-9 pr-3 py-2.5 text-xs font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2.5 bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 rounded-2xl text-xs font-bold shrink-0 hover:bg-zinc-800 dark:hover:bg-zinc-100"
        >
          Tekshirish
        </button>
      </form>

      {/* 3. CASE A: PRODUCT FOUND IN DATABASE */}
      {lookupResult?.found && lookupResult.product && (
        <div className="p-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-lg space-y-4 animate-fade-in">
          {/* Product Header Badge */}
          <div className="flex items-start justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 pb-3">
            <div>
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mb-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mahsulot Baza Ichida Mavjud
              </span>
              <h3 className="text-lg font-black text-zinc-950 dark:text-white leading-tight">
                {lookupResult.product.name_uz || lookupResult.product.nameUz}
              </h3>
              <p className="font-mono text-xs text-zinc-500 mt-0.5">
                Shtrix-kod: {lookupResult.product.barcode || scannedCode}
              </p>
            </div>

            {/* Srok Status Badge */}
            {lookupResult.earliestExpiryDate && (
              <div
                className={`px-3 py-1.5 rounded-2xl text-xs font-extrabold text-right shrink-0 ${
                  lookupResult.expiryTier === 'EXPIRED'
                    ? 'bg-red-600 text-white'
                    : lookupResult.expiryTier === 'EMERGENCY_3'
                    ? 'bg-rose-500 text-white'
                    : lookupResult.expiryTier === 'CRITICAL_7'
                    ? 'bg-orange-500 text-white'
                    : lookupResult.expiryTier === 'NOTICE_30'
                    ? 'bg-yellow-400 text-zinc-950'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                }`}
              >
                <div className="text-[10px] uppercase font-bold opacity-90">Yaroqlilik</div>
                <div>{lookupResult.earliestExpiryDate}</div>
              </div>
            )}
          </div>

          {/* Core 5 Fields Display Required by Spec */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-500 block mb-0.5">Gramm / Hajm:</span>
              <span className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">
                {lookupResult.product.weight_volume || lookupResult.product.weightVolume || '—'}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-500 block mb-0.5">Sotish narxi:</span>
              <span className="text-sm font-black text-red-600 dark:text-red-400">
                {lookupResult.product.price?.toLocaleString()} so‘m
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-800">
              <span className="text-[10px] font-bold text-zinc-500 block mb-0.5">Kelish narxi:</span>
              <span className="text-sm font-black text-zinc-700 dark:text-zinc-300">
                {(
                  lookupResult.product.cost_price ||
                  lookupResult.product.costPrice ||
                  0
                ).toLocaleString()}{' '}
                so‘m
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/40">
              <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 block mb-0.5">
                Omborda:
              </span>
              <span className="text-sm font-black text-blue-600 dark:text-blue-400">
                {lookupResult.totalStock} {lookupResult.product.unit || 'dona'}
              </span>
            </div>
          </div>

          {/* Partiyalar FEFO Preview */}
          {lookupResult.batches.length > 0 && (
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/40 rounded-2xl border border-zinc-200 dark:border-zinc-800">
              <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider block mb-2">
                Faol Partiyalar ({lookupResult.batches.length} ta)
              </span>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {lookupResult.batches.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between text-xs py-1 border-b border-zinc-200/60 dark:border-zinc-800 last:border-0"
                  >
                    <span className="font-mono text-zinc-600 dark:text-zinc-400">
                      #{b.batchNumber}
                    </span>
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                      Qoldiq: {b.remainingQuantity} dona
                    </span>
                    <span className="text-zinc-500">Srok: {b.expiryDate}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Inline Price Edit Drawer */}
          {isEditingPrice && (
            <div className="p-3.5 bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800 rounded-2xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  Sotish Narxini Yangilash
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditingPrice(false)}
                  className="text-xs text-zinc-500"
                >
                  Yopish
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={quickNewPrice}
                  onChange={(e) =>
                    setQuickNewPrice(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                  placeholder="Yangi narx..."
                />
                <button
                  type="button"
                  onClick={handleSaveQuickPrice}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shrink-0"
                >
                  Saqlash
                </button>
              </div>
            </div>
          )}

          {/* Inline Quick Inbound Drawer */}
          {isQuickInboundOpen && (
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-300 dark:border-emerald-800 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  Tezkor Kirim Qilish (Partiya qo‘shish)
                </span>
                <button
                  type="button"
                  onClick={() => setIsQuickInboundOpen(false)}
                  className="text-xs text-zinc-500"
                >
                  Yopish
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                    Kirim Miqdori ({lookupResult.product.unit || 'dona'})
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.001"
                    value={inboundQty}
                    onChange={(e) => setInboundQty(Math.max(0.001, parseFloat(e.target.value) || 1))}
                    className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                    Kelish Narxi (Tannarx)
                  </label>
                  <input
                    type="number"
                    value={inboundCost}
                    onChange={(e) =>
                      setInboundCost(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                    Yaroqlilik muddati (Srok)
                  </label>
                  <input
                    type="date"
                    value={inboundExpiry}
                    onChange={(e) => setInboundExpiry(e.target.value)}
                    className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={handleQuickInbound}
                className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
              >
                Kirimni Tasdiqlash & Partiya Yaratish
              </button>
            </div>
          )}

          {/* 5 TEZKOR AMALLAR BUTTONS AS REQUIRED BY SPEC */}
          <div className="pt-2 grid grid-cols-2 sm:grid-cols-5 gap-2">
            {/* 1. Savdoga qo‘shish */}
            <button
              type="button"
              onClick={handleAddToCart}
              className="py-2.5 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex flex-col sm:flex-row items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 active:scale-95 transition-all"
            >
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span>Savdoga</span>
            </button>

            {/* 2. Kirim qilish */}
            <button
              type="button"
              onClick={() => setIsQuickInboundOpen(!isQuickInboundOpen)}
              className="py-2.5 px-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>Kirim</span>
            </button>

            {/* 3. Inventarizatsiyada sanash (+1) */}
            <button
              type="button"
              onClick={handleAuditCount}
              className="py-2.5 px-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-colors"
            >
              <BarChart2 className="w-4 h-4 shrink-0 text-blue-600" />
              <span>Sanash (+1)</span>
            </button>

            {/* 4. Narx yorlig‘i chiqarish */}
            <button
              type="button"
              onClick={() => setIsPriceLabelOpen(true)}
              className="py-2.5 px-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-colors"
            >
              <Printer className="w-4 h-4 shrink-0 text-red-600" />
              <span>Yorliq</span>
            </button>

            {/* 5. Narxni o‘zgartirish */}
            <button
              type="button"
              onClick={() => setIsEditingPrice(!isEditingPrice)}
              className="col-span-2 sm:col-span-1 py-2.5 px-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-colors"
            >
              <Edit3 className="w-4 h-4 shrink-0 text-amber-600" />
              <span>Narx</span>
            </button>
          </div>
        </div>
      )}

      {/* 4. CASE B: PRODUCT NOT FOUND IN DATABASE (EXACT REGISTRATION FORM) */}
      {lookupResult && !lookupResult.found && (
        <div className="p-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-lg space-y-4 animate-fade-in">
          <div className="p-3.5 bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800/40 rounded-2xl">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-black text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>⚠️ Bu shtrix-kod bazada topilmadi.</span>
            </div>
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
              Yangi mahsulot sifatida qo‘shasizmi? Quyidagi maydonlarni to‘ldirib saqlang.
            </p>
          </div>

          <form onSubmit={handleRegisterNewProduct} className="space-y-3 text-xs">
            {/* 1. Nomi */}
            <div>
              <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                Mahsulot Nomi *
              </label>
              <input
                type="text"
                required
                placeholder="Masalan: Ramen Goshtli, Coca-Cola 0.5L..."
                value={newNameUz}
                onChange={(e) => setNewNameUz(e.target.value)}
                className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2.5 font-bold text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-red-500"
              />
            </div>

            {/* 2. Shtrix-kod (Pre-filled, disabled/locked) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Shtrix-kod (Skanerlangan)
                </label>
                <input
                  type="text"
                  readOnly
                  value={scannedCode || ''}
                  className="w-full bg-zinc-100 dark:bg-zinc-800/50 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 font-mono font-bold text-zinc-600 dark:text-zinc-300 cursor-not-allowed"
                />
              </div>

              {/* 3. Kategoriya */}
              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Kategoriya
                </label>
                <select
                  value={newCategoryId}
                  onChange={(e) => setNewCategoryId(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-zinc-100 font-medium"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameUz || c.name_uz}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4. Gramm / Hajm & O'lchov */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Gramm / ml / kg (Hajmi)
                </label>
                <input
                  type="text"
                  placeholder="Masalan: 120 g, 0.5 L, 1 kg"
                  value={newWeightVolume}
                  onChange={(e) => setNewWeightVolume(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  O‘lchov birligi
                </label>
                <select
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value as any)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-zinc-100"
                >
                  <option value="dona">Dona</option>
                  <option value="kg">Kilogramm (kg)</option>
                  <option value="blok">Blok</option>
                  <option value="qop">Qop</option>
                  <option value="pachka">Pachka</option>
                  <option value="litr">Litr</option>
                  <option value="gramm">Gramm</option>
                  <option value="qadoq">Qadoq</option>
                </select>
              </div>
            </div>

            {/* 5. Narxlar: Kelish & Sotish */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Kelish Narxi (Tannarx) *
                </label>
                <input
                  type="number"
                  required
                  placeholder="Masalan: 6000"
                  value={newCostPrice}
                  onChange={(e) =>
                    setNewCostPrice(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 font-bold text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Sotish Narxi *
                </label>
                <input
                  type="number"
                  required
                  placeholder="Masalan: 8000"
                  value={newSalePrice}
                  onChange={(e) =>
                    setNewSalePrice(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 font-bold text-red-600 dark:text-red-400"
                />
              </div>
            </div>

            {/* 6. Supplier, Boshlang'ich qoldiq, Yaroqlilik */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Supplier (Firma)
                </label>
                <input
                  type="text"
                  placeholder="Masalan: Savdogar Fayz MCHJ"
                  value={newSupplier}
                  onChange={(e) => setNewSupplier(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Boshlang‘ich Qoldiq
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={newInitialQty}
                  onChange={(e) => setNewInitialQty(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 font-bold text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Yaroqlilik Muddati (Srok)
                </label>
                <input
                  type="date"
                  value={newExpiryDate}
                  onChange={(e) => setNewExpiryDate(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>

            {/* 7. Single Save Button */}
            <button
              type="submit"
              className="w-full py-3 bg-red-600 hover:bg-red-700 text-white rounded-2xl text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 active:scale-95 transition-all mt-2"
            >
              <Save className="w-4 h-4" />
              <span>💾 Mahsulotni Saqlash & Bazaga Kiritish</span>
            </button>
          </form>
        </div>
      )}

      {/* Price Label Modal */}
      {isPriceLabelOpen && lookupResult?.product && (
        <PriceLabelModal
          isOpen={isPriceLabelOpen}
          onClose={() => setIsPriceLabelOpen(false)}
          product={lookupResult.product}
          showToast={showToast}
        />
      )}
    </div>
  );
};
