import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Search,
  CheckCircle2,
  AlertTriangle,
  Plus,
  RefreshCw,
  Sparkles,
  Barcode,
  Calendar,
  Layers,
  ArrowRight,
  ImageIcon,
} from 'lucide-react';
import { Product, InboundReceiptItem } from '../../../../types';
import { db } from '../../../../services/database';
import { quickAccessService } from '../../../../services/quickAccessService';
import { getTashkentDateString } from '../../../../utils/tashkentDate';

interface BarcodeInboundTabProps {
  branch: string;
  supplier: string;
  onAddItem: (item: InboundReceiptItem) => void;
  stagedItems: InboundReceiptItem[];
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const BarcodeInboundTab: React.FC<BarcodeInboundTabProps> = ({
  branch,
  supplier,
  onAddItem,
  stagedItems,
  showToast,
}) => {
  const [barcodeInput, setBarcodeInput] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  // Matched Product State
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [isNewProduct, setIsNewProduct] = useState(false);

  // Form Fields
  const [quantity, setQuantity] = useState<number | ''>(10);
  const [costPrice, setCostPrice] = useState<number | ''>('');
  const [salePrice, setSalePrice] = useState<number | ''>('');
  const [expiryDate, setExpiryDate] = useState(
    new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10)
  );
  const [manufactureDate, setManufactureDate] = useState(() =>
    getTashkentDateString()
  );

  // New product fields if not in database
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('cat-kundalik');
  const [newUnit, setNewUnit] = useState('dona');
  const [newMinStock, setNewMinStock] = useState<number>(5);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isRunningRef = useRef<boolean>(false);
  const categories = db.getCategories();

  // Play audio beep upon scan
  const playBeep = () => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {
      // Audio not permitted or supported
    }
  };

  useEffect(() => {
    if (isCameraActive) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isCameraActive, facingMode]);

  const startCamera = async () => {
    try {
      setCameraError(null);
      if (scannerRef.current && isRunningRef.current) {
        await scannerRef.current.stop();
        isRunningRef.current = false;
      }

      const elementId = 'inbound-barcode-scanner';
      const el = document.getElementById(elementId);
      if (!el) return;

      const html5Qr = new Html5Qrcode(elementId);
      scannerRef.current = html5Qr;

      await html5Qr.start(
        { facingMode },
        { fps: 15, qrbox: { width: 260, height: 160 }, aspectRatio: 1.5 },
        (decodedText) => {
          handleBarcodeDetected(decodedText);
        },
        () => {}
      );
      isRunningRef.current = true;
    } catch (err: any) {
      console.warn('[Camera Scan Error]', err);
      setCameraError('Kamerani yoqib bo‘lmadi. Shtrix-kodni pastdagi maydonga kiriting.');
      setIsCameraActive(false);
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current && isRunningRef.current) {
      try {
        await scannerRef.current.stop();
        isRunningRef.current = false;
      } catch (err) {
        console.warn('[Camera Stop Error]', err);
      }
    }
  };

  const handleBarcodeDetected = (code: string) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;
    playBeep();
    setBarcodeInput(cleanCode);
    lookupBarcode(cleanCode);
    stopCamera();
    setIsCameraActive(false);
  };

  const lookupBarcode = (code: string) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    // Check existing in staged queue
    const alreadyStaged = stagedItems.find((it) => it.barcode === cleanCode);
    if (alreadyStaged) {
      showToast(`Ushbu tovar (${alreadyStaged.productName}) ro‘yxatga allaqachon qo‘shilgan`, 'info');
    }

    const found = db.getProducts().find(
      (p) =>
        (p.barcode && p.barcode.trim() === cleanCode) ||
        (p.sku && p.sku.trim() === cleanCode)
    );

    if (found) {
      setMatchedProduct(found);
      setIsNewProduct(false);
      setCostPrice(found.cost_price || found.costPrice || '');
      setSalePrice(found.price || '');
      setNewUnit(found.unit || 'dona');
      showToast(`Mahsulot topildi: ${found.name_uz || found.nameUz}`, 'success');
    } else {
      setMatchedProduct(null);
      setIsNewProduct(true);
      setNewName('');
      setCostPrice('');
      setSalePrice('');
      showToast('Yangi shtrix-kod! Yangi mahsulot sifatida to‘ldiring', 'info');
    }
  };

  const handleGenerateBarcode = async () => {
    const res = await quickAccessService.generateBarcode();
    if (res.success && res.barcode) {
      setBarcodeInput(res.barcode);
      lookupBarcode(res.barcode);
      showToast(`Yangi EAN-13 generatsiya qilindi: ${res.barcode}`, 'success');
    }
  };

  const handleAddCurrentItem = () => {
    const cleanBarcode = barcodeInput.trim();
    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      showToast('Miqdorni to‘g‘ri kiriting (0 dan katta bo‘lsin)', 'error');
      return;
    }

    const cost = Number(costPrice) || 0;
    const sale = Number(salePrice) || (cost > 0 ? Math.round(cost * 1.25) : 0);

    if (matchedProduct) {
      const item: InboundReceiptItem = {
        id: `staged-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: matchedProduct.id,
        productName: matchedProduct.name_uz || matchedProduct.nameUz || 'Tovar',
        barcode: cleanBarcode || matchedProduct.barcode,
        sku: matchedProduct.sku,
        unit: matchedProduct.unit || 'dona',
        quantity: qty,
        costPrice: cost,
        salePrice: sale,
        expiryDate,
        manufactureDate,
        isNewProduct: false,
      };
      onAddItem(item);
      resetFields();
      showToast(`Ro‘yxatga qo‘shildi: ${item.productName} (${qty} dona)`, 'success');
    } else if (isNewProduct) {
      if (!newName.trim()) {
        showToast('Yangi mahsulot nomini kiritish majburiy!', 'error');
        return;
      }
      const item: InboundReceiptItem = {
        id: `staged-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productName: newName.trim(),
        barcode: cleanBarcode,
        category: newCategory,
        unit: newUnit,
        quantity: qty,
        costPrice: cost,
        salePrice: sale,
        minStock: newMinStock,
        expiryDate,
        manufactureDate,
        isNewProduct: true,
      };
      onAddItem(item);
      resetFields();
      showToast(`Yangi tovar ro‘yxatga qo‘shildi: ${item.productName}`, 'success');
    }
  };

  const resetFields = () => {
    setBarcodeInput('');
    setMatchedProduct(null);
    setIsNewProduct(false);
    setNewName('');
    setCostPrice('');
    setSalePrice('');
  };

  // Dynamic calculations
  const numCost = Number(costPrice) || 0;
  const numSale = Number(salePrice) || 0;
  const marginPercent =
    numCost > 0 && numSale > 0 ? Math.round(((numSale - numCost) / numCost) * 100) : 0;
  const profitSum = numSale - numCost;
  const oldCost = matchedProduct?.cost_price || matchedProduct?.costPrice || 0;
  const isCostIncreased = oldCost > 0 && numCost > oldCost;

  return (
    <div className="space-y-4">
      {/* 1. Camera & Barcode Input Section */}
      <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-black text-stone-800 flex items-center gap-1.5">
            <Barcode className="w-4 h-4 text-blue-600" />
            <span>Mahsulot shtrix-kodini skaner qiling yoki kiriting:</span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsCameraActive(!isCameraActive)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                isCameraActive
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
              }`}
            >
              {isCameraActive ? (
                <>
                  <CameraOff className="w-3.5 h-3.5" />
                  <span>Kamerani o‘chirish</span>
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5" />
                  <span>Kamera orqali skaner</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleGenerateBarcode}
              className="px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="Shtrix-kodi yo‘q tovar uchun EAN-13 generatsiya qilish"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>EAN-13 generatsiya</span>
            </button>
          </div>
        </div>

        {/* Live Camera Viewport */}
        {isCameraActive && (
          <div className="space-y-2 animate-in fade-in duration-200">
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-video max-h-52 flex items-center justify-center border-2 border-blue-500 shadow-inner">
              <div id="inbound-barcode-scanner" className="w-full h-full" />
              <div className="absolute inset-0 border-2 border-dashed border-white/60 pointer-events-none m-6 rounded-xl flex items-center justify-center">
                <span className="bg-black/60 text-white text-[11px] font-bold px-3 py-1 rounded-full backdrop-blur-xs">
                  Shtrix-kodni qizil chiziqqa to‘g‘rilang
                </span>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setFacingMode(facingMode === 'environment' ? 'user' : 'environment')}
                className="px-3 py-1 bg-stone-200 hover:bg-stone-300 text-stone-700 rounded-lg text-xs font-bold cursor-pointer"
              >
                Kamerani almashtirish
              </button>
            </div>
          </div>
        )}

        {cameraError && (
          <div className="p-2 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{cameraError}</span>
          </div>
        )}

        {/* Manual Input Barcode Box */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="Masalan: 4780012345678 (yoki skanerni ulab o‘qing)"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  lookupBarcode(barcodeInput);
                }
              }}
              className="w-full px-3 py-2.5 bg-white border border-stone-300 rounded-xl text-xs font-mono font-bold focus:outline-none focus:border-blue-600 shadow-2xs"
            />
          </div>

          <button
            type="button"
            onClick={() => lookupBarcode(barcodeInput)}
            className="px-4 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Qidirish</span>
          </button>
        </div>
      </div>

      {/* 2. MATCHED PRODUCT CARD (EXISTING IN DATABASE) */}
      {matchedProduct && (
        <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 space-y-3 animate-in fade-in duration-200">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              {matchedProduct.image ? (
                <div className="w-16 h-16 rounded-xl bg-white border border-stone-200 p-1 shrink-0 flex items-center justify-center overflow-hidden shadow-2xs">
                  <img
                    src={matchedProduct.image}
                    alt={matchedProduct.name_uz || matchedProduct.nameUz}
                    className="max-h-full max-w-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=200&auto=format&fit=crop&q=80';
                    }}
                  />
                </div>
              ) : (
                <div className="w-16 h-16 rounded-xl bg-stone-100 border border-dashed border-stone-300 p-1 shrink-0 flex flex-col items-center justify-center text-stone-400">
                  <ImageIcon className="w-6 h-6" />
                  <span className="text-[9px] font-bold mt-0.5">Rasm yo‘q</span>
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-600 text-white text-[10px] font-black rounded-full uppercase tracking-wider">
                    <CheckCircle2 className="w-3 h-3" />
                    Mavjud mahsulot topildi
                  </span>
                  {matchedProduct.image_verification_status === 'ADMIN_APPROVED' ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      ✅ Rasm tasdiqlangan
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                      ⚠️ Rasm tasdiqlanmagan
                    </span>
                  )}
                </div>
                <h4 className="text-sm font-black text-stone-900 mt-1">
                  {matchedProduct.name_uz || matchedProduct.nameUz}
                </h4>
                <div className="text-xs text-stone-500 font-mono mt-0.5">
                  Barcode: {matchedProduct.barcode || barcodeInput} • Birlik: {matchedProduct.unit || 'dona'}
                </div>
              </div>
            </div>

            <div className="text-right bg-white px-3 py-2 rounded-xl border border-emerald-200 shadow-2xs shrink-0">
              <div className="text-[10px] font-bold text-stone-400 uppercase">Ombordagi qoldiq</div>
              <div className="text-sm font-black text-emerald-950">
                {matchedProduct.stock_quantity || 0} {matchedProduct.unit || 'dona'}
              </div>
              <div className="text-[10px] text-stone-500 font-bold">
                Kutilayotgan: {(matchedProduct.stock_quantity || 0) + (Number(quantity) || 0)}
              </div>
            </div>
          </div>

          {/* Pricing Warning if Cost Increased */}
          {isCostIncreased && (
            <div className="bg-amber-50 border border-amber-200 p-2.5 rounded-xl text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                <b>Kelish narxi oshgan!</b> Oldingi tannarx: {oldCost.toLocaleString()} so‘m → Yangi: {numCost.toLocaleString()} so‘m (+{(numCost - oldCost).toLocaleString()} so‘m).
              </span>
            </div>
          )}

          {/* Inbound Details Form */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Kelgan miqdor *
              </label>
              <input
                type="number"
                min="1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value ? Number(e.target.value) : '')}
                placeholder="20"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-black text-stone-900 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Yangi kelish narxi (tannarx so‘mda)
              </label>
              <input
                type="number"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value ? Number(e.target.value) : '')}
                placeholder="8000"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Sotish narxi (so‘mda)
              </label>
              <input
                type="number"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value ? Number(e.target.value) : '')}
                placeholder="10000"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-500"
              />
              {numCost > 0 && numSale > 0 && (
                <div className="text-[10px] font-bold text-emerald-700 mt-1">
                  Marja: {marginPercent}% • Foyda: {profitSum.toLocaleString()} so‘m/dona
                </div>
              )}
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1 flex items-center justify-between">
                <span>Yaroqlilik muddati *</span>
                <span className="text-[9px] text-stone-400 font-normal">FEFO nazorati</span>
              </label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-500"
              />
              <div className="flex items-center gap-1 mt-1">
                <button
                  type="button"
                  onClick={() =>
                    setExpiryDate(new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10))
                  }
                  className="text-[9px] bg-stone-100 hover:bg-stone-200 px-1.5 py-0.5 rounded text-stone-600"
                >
                  +3 oy
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setExpiryDate(new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10))
                  }
                  className="text-[9px] bg-stone-100 hover:bg-stone-200 px-1.5 py-0.5 rounded text-stone-600"
                >
                  +6 oy
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setExpiryDate(new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10))
                  }
                  className="text-[9px] bg-stone-100 hover:bg-stone-200 px-1.5 py-0.5 rounded text-stone-600"
                >
                  +1 yil
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-emerald-200">
            <div className="text-xs text-stone-600">
              Jami summa: <b className="text-stone-900">{((Number(quantity) || 0) * (Number(costPrice) || 0)).toLocaleString()} so‘m</b>
            </div>

            <button
              type="button"
              onClick={handleAddCurrentItem}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm transition-transform active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Qabul qilish ro‘yxatiga qo‘shish</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. NEW PRODUCT FORM (IF BARCODE NOT FOUND) */}
      {isNewProduct && !matchedProduct && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-600 text-white text-[10px] font-black rounded-full uppercase tracking-wider">
              <Sparkles className="w-3 h-3" />
              Yangi mahsulot
            </span>
            <span className="text-xs text-stone-500">
              Shtrix-kod bazada topilmadi. Tafsilotlarini to‘ldiring:
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Mahsulot nomi *
              </label>
              <input
                type="text"
                required
                placeholder="Masalan: Shin Ramen Sho‘rva 120g"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Kategoriya
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_uz || c.nameUz}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                O‘lchov birligi
              </label>
              <select
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
              >
                <option value="dona">Dona</option>
                <option value="kg">Kilogramm (kg)</option>
                <option value="litr">Litr (l)</option>
                <option value="quti">Quti (korobka)</option>
                <option value="blok">Blok</option>
                <option value="pachka">Pachka</option>
                <option value="metr">Metr</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Kelgan miqdor *
              </label>
              <input
                type="number"
                min="1"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value ? Number(e.target.value) : '')}
                placeholder="20"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-black text-stone-900 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Kelish narxi (tannarx)
              </label>
              <input
                type="number"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value ? Number(e.target.value) : '')}
                placeholder="8000"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Sotish narxi
              </label>
              <input
                type="number"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value ? Number(e.target.value) : '')}
                placeholder="10000"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Minimal qoldiq (Reorder alert)
              </label>
              <input
                type="number"
                min="1"
                value={newMinStock}
                onChange={(e) => setNewMinStock(Number(e.target.value) || 5)}
                placeholder="5"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                Yaroqlilik muddati *
              </label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-amber-200">
            <button
              type="button"
              onClick={resetFields}
              className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-xl text-xs font-bold cursor-pointer"
            >
              Bekor qilish
            </button>

            <button
              type="button"
              onClick={handleAddCurrentItem}
              className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Yangi mahsulotni ro‘yxatga qo‘shish</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
