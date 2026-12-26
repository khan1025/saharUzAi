import React, { useState } from 'react';
import {
  X,
  Tag,
  Barcode,
  Calendar,
  Layers,
  TrendingUp,
  Package,
  Clock,
  Printer,
  Edit3,
  AlertTriangle,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  Check,
} from 'lucide-react';
import { Product, ProductBatch } from '../../types';
import { db } from '../../services/database';
import { inventoryService } from '../../services/inventoryManagementService';
import { PriceLabelModal } from './PriceLabelModal';
import { haptic } from '../../utils/haptic';

interface ProductDetailCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  onProductUpdated?: (updatedProduct: Product) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ProductDetailCardModal: React.FC<ProductDetailCardModalProps> = ({
  isOpen,
  onClose,
  product,
  onProductUpdated,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<'DETAILS' | 'BATCHES' | 'PRICE_HISTORY' | 'PACKAGING'>('DETAILS');
  const [isPriceLabelOpen, setIsPriceLabelOpen] = useState(false);

  // Packaging & Unit Conversion State (Requirement 2)
  const [purchaseUnit, setPurchaseUnit] = useState<string>(product?.package_type || product?.unit || 'karobka');
  const [saleUnit, setSaleUnit] = useState<string>(product?.sale_unit || product?.unit || 'dona');
  const [unitsPerPackage, setUnitsPerPackage] = useState<number>(
    product?.units_per_package || product?.items_per_package || 12
  );
  const [packageCostPrice, setPackageCostPrice] = useState<number>(() => {
    const cost = product?.cost_price ?? product?.costPrice ?? 0;
    const mult = product?.units_per_package || product?.items_per_package || 1;
    return cost > 0 ? cost * mult : Math.round((product?.price || 0) * 0.75 * mult);
  });
  const [unitSalePrice, setUnitSalePrice] = useState<number>(product?.price || 0);
  const [isSavingPackaging, setIsSavingPackaging] = useState(false);

  // Price Edit State
  const [isEditingPrice, setIsEditingPrice] = useState(false);
  const [newSalePrice, setNewSalePrice] = useState<number | ''>('');
  const [priceReason, setPriceReason] = useState('');

  // Spisanie State
  const [isSpisanieOpen, setIsSpisanieOpen] = useState(false);
  const [spisanieBatchId, setSpisanieBatchId] = useState<string>('');
  const [spisanieQty, setSpisanieQty] = useState<number>(1);
  const [spisanieReason, setSpisanieReason] = useState<'SROK_OTGAN' | 'SHIKASTLANGAN' | 'YOQOTISH'>('SROK_OTGAN');
  const [spisanieNotes, setSpisanieNotes] = useState('');

  if (!isOpen || !product) return null;

  const costPrice = product.cost_price ?? product.costPrice ?? 0;
  const salePrice = product.price ?? 0;
  const marginSum = Math.max(0, salePrice - costPrice);
  const marginPercent = salePrice > 0 ? Math.round((marginSum / salePrice) * 100) : 0;
  const stockQty = product.stock_quantity ?? product.stockQuantity ?? 0;
  const weightVolume = product.weight_volume || product.weightVolume || '—';
  const manufacturer = product.manufacturer || '—';
  const supplierName = product.supplier_name || '—';
  const totalSold = product.total_sold_quantity || 0;
  const totalWrittenOff = product.total_written_off_quantity || 0;
  const barcodeValue = product.barcode || product.sku || '—';

  const batches = db.getProductBatches(product.id);
  const activeBatches = batches.filter((b) => b.remainingQuantity > 0);
  const priceHistory = product.price_history || [];

  const handleSavePrice = () => {
    if (!newSalePrice || Number(newSalePrice) <= 0) {
      showToast('Narx musbat son bo‘lishi kerak', 'error');
      return;
    }
    const updated = db.updateProductPrice(
      product.id,
      Number(newSalePrice),
      'Admin',
      priceReason || 'Do‘kon peshtaxtasi narx yangilanishi'
    );
    if (updated) {
      haptic.notification('success');
      showToast('Yangi narx muvaffaqiyatli saqlandi!', 'success');
      setIsEditingPrice(false);
      setNewSalePrice('');
      setPriceReason('');
      if (onProductUpdated) onProductUpdated(updated);
    }
  };

  const handleExecuteSpisanie = () => {
    if (spisanieQty <= 0) {
      showToast('Miqdor musbat bo‘lishi shart', 'error');
      return;
    }
    if (spisanieQty > stockQty) {
      showToast('Ombordagi qoldiqdan ko‘p miqdorni hisobdan chiqarib bo‘lmaydi', 'error');
      return;
    }

    const res = inventoryService.writeOffExpiredOrDamaged({
      productId: product.id,
      batchId: spisanieBatchId || undefined,
      quantity: spisanieQty,
      reason: spisanieReason,
      conductedBy: 'Admin',
      notes: spisanieNotes,
    });

    if (res.success) {
      haptic.notification('warning');
      showToast(`Spisanie yakunlandi: ${res.lossAmount.toLocaleString()} so'm zarar qayd etildi`, 'info');
      setIsSpisanieOpen(false);
      const refreshed = db.getProductById(product.id);
      if (refreshed && onProductUpdated) onProductUpdated(refreshed);
    } else {
      showToast(res.error || 'Xatolik yuz berdi', 'error');
    }
  };

  // Packaging calculations (Requirement 2)
  const parsedUnitsPerPkg = Math.max(1, Number(unitsPerPackage) || 1);
  const derivedUnitCostPrice = Math.round((Number(packageCostPrice) || 0) / parsedUnitsPerPkg);
  const derivedMarkupPercent = derivedUnitCostPrice > 0
    ? Math.round(((unitSalePrice - derivedUnitCostPrice) / derivedUnitCostPrice) * 100)
    : 0;
  const derivedGrossMarginPercent = unitSalePrice > 0
    ? Math.round(((unitSalePrice - derivedUnitCostPrice) / unitSalePrice) * 100)
    : 0;
  const grossProfitPerUnit = Math.max(0, unitSalePrice - derivedUnitCostPrice);
  const grossProfitPerPackage = grossProfitPerUnit * parsedUnitsPerPkg;

  const handleSavePackaging = () => {
    setIsSavingPackaging(true);
    try {
      const updated = db.updateProduct(product.id, {
        package_type: purchaseUnit,
        unit: saleUnit as any,
        sale_unit: saleUnit,
        units_per_package: parsedUnitsPerPkg,
        items_per_package: parsedUnitsPerPkg,
        cost_price: derivedUnitCostPrice,
        price: unitSalePrice,
      });

      // If price changed, record price history
      if (unitSalePrice !== product.price) {
        db.updateProductPrice(
          product.id,
          unitSalePrice,
          'Admin',
          `Qadoq va birliklar konvertatsiyasi: 1 ${purchaseUnit} = ${parsedUnitsPerPkg} ${saleUnit}`
        );
      }

      if (updated) {
        haptic.notification('success');
        showToast('Qadoq va birlik sozlamalari muvaffaqiyatli saqlandi!', 'success');
        if (onProductUpdated) onProductUpdated(updated);
      }
    } catch (e: any) {
      showToast('Saqlashda xatolik: ' + (e?.message || 'Noma‘lum xato'), 'error');
    } finally {
      setIsSavingPackaging(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fade-in">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col my-auto max-h-[92vh]">
          {/* Header */}
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900/50">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-900 flex items-center justify-center font-bold text-lg">
                📦
              </div>
              <div>
                <h3 className="font-extrabold text-base sm:text-lg text-zinc-900 dark:text-zinc-100 line-clamp-1">
                  {product.name_uz || product.nameUz}
                </h3>
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <span className="font-mono bg-zinc-200 dark:bg-zinc-800 px-1.5 py-0.5 rounded text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                    {barcodeValue}
                  </span>
                  <span>•</span>
                  <span>{weightVolume}</span>
                </div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Tab Navigation */}
          <div className="flex border-b border-zinc-200 dark:border-zinc-800 px-5 bg-white dark:bg-zinc-900 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('DETAILS')}
              className={`py-3 px-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all ${
                activeTab === 'DETAILS'
                  ? 'border-red-600 text-red-600 dark:text-red-500'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300'
              }`}
            >
              Asosiy Ma’lumotlar
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('PACKAGING')}
              className={`py-3 px-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all flex items-center gap-1.5 ${
                activeTab === 'PACKAGING'
                  ? 'border-red-600 text-red-600 dark:text-red-500'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Qadoq & Birliklar</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('BATCHES')}
              className={`py-3 px-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all flex items-center gap-1.5 ${
                activeTab === 'BATCHES'
                  ? 'border-red-600 text-red-600 dark:text-red-500'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300'
              }`}
            >
              <span>Partiyalar (FEFO)</span>
              <span className="px-1.5 py-0.2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[10px] font-mono">
                {activeBatches.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('PRICE_HISTORY')}
              className={`py-3 px-3 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all flex items-center gap-1.5 ${
                activeTab === 'PRICE_HISTORY'
                  ? 'border-red-600 text-red-600 dark:text-red-500'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300'
              }`}
            >
              <span>Narx Tarixi</span>
              <span className="px-1.5 py-0.2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[10px] font-mono">
                {priceHistory.length}
              </span>
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-5 overflow-y-auto space-y-5">
            {activeTab === 'DETAILS' && (
              <>
                {/* 1. Key Metrics 4-Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[11px] font-bold text-zinc-500 block mb-1">
                      Sotish Narxi
                    </span>
                    <span className="text-base sm:text-lg font-black text-zinc-950 dark:text-white">
                      {salePrice.toLocaleString()} so‘m
                    </span>
                  </div>

                  <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-800">
                    <span className="text-[11px] font-bold text-zinc-500 block mb-1">
                      Kelish Narxi (Tannarx)
                    </span>
                    <span className="text-base sm:text-lg font-black text-zinc-700 dark:text-zinc-300">
                      {costPrice.toLocaleString()} so‘m
                    </span>
                  </div>

                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-200 dark:border-emerald-800/40">
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block mb-1">
                      Marja (Foyda)
                    </span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400">
                        {marginSum.toLocaleString()} so‘m
                      </span>
                      <span className="text-[11px] font-bold text-emerald-700">
                        ({marginPercent}%)
                      </span>
                    </div>
                  </div>

                  <div className="p-3 bg-blue-50 dark:bg-blue-950/20 rounded-2xl border border-blue-200 dark:border-blue-800/40">
                    <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 block mb-1">
                      Omborda Qoldiq
                    </span>
                    <span className="text-base sm:text-lg font-black text-blue-600 dark:text-blue-400">
                      {stockQty} {product.unit || 'dona'}
                    </span>
                  </div>
                </div>

                {/* 2. Comprehensive 15-Field Property List */}
                <div className="bg-zinc-50 dark:bg-zinc-800/40 rounded-2xl p-4 border border-zinc-200 dark:border-zinc-800">
                  <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-3">
                    Barcha Mahsulot Parametrlari
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2.5 gap-x-6 text-xs">
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">Mahsulot nomi:</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200">
                        {product.name_uz || product.nameUz}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">Shtrix-kodi:</span>
                      <span className="font-mono font-bold text-zinc-800 dark:text-zinc-200">
                        {barcodeValue}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">Kategoriya:</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200">
                        {product.categorySlug || 'Umumiy'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">Hajmi / Og‘irligi:</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200">
                        {weightVolume}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">O‘lchov birligi:</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200">
                        {product.unit || 'dona'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">Ishlab chiqaruvchi:</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200">
                        {manufacturer}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">Yetkazib beruvchi (Supplier):</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200">
                        {supplierName}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">Jami sotilgan:</span>
                      <span className="font-bold text-emerald-600">
                        {totalSold} {product.unit || 'dona'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">Yaroqsiz chiqarilgan (Spisanie):</span>
                      <span className="font-bold text-red-600">
                        {totalWrittenOff} {product.unit || 'dona'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-200 dark:border-zinc-800">
                      <span className="text-zinc-500">Faol partiyalar soni:</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200">
                        {activeBatches.length} ta
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3. Price Edit Form Modal / Toggle */}
                {isEditingPrice ? (
                  <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                        Sotish Narxini Yangilash
                      </h4>
                      <button
                        type="button"
                        onClick={() => setIsEditingPrice(false)}
                        className="text-xs text-zinc-500"
                      >
                        Bekor qilish
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                          Yangi Narx (so‘m)
                        </label>
                        <input
                          type="number"
                          value={newSalePrice}
                          onChange={(e) =>
                            setNewSalePrice(e.target.value === '' ? '' : Number(e.target.value))
                          }
                          placeholder={`Amaldagi: ${salePrice}`}
                          className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                          O‘zgarish sababi
                        </label>
                        <input
                          type="text"
                          value={priceReason}
                          onChange={(e) => setPriceReason(e.target.value)}
                          placeholder="Bozor narxi oshishi, aksiya..."
                          className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleSavePrice}
                      className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold"
                    >
                      Yangi narxni tasdiqlash & saqlash
                    </button>
                  </div>
                ) : null}

                {/* 4. Spisanie (Loss Write-Off) Drawer */}
                {isSpisanieOpen && (
                  <div className="p-4 bg-red-50 dark:bg-red-950/20 border border-red-300 dark:border-red-800 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-red-600">
                        <AlertTriangle className="w-4 h-4" />
                        <h4 className="text-xs font-bold uppercase tracking-wider">
                          Yaroqsiz Tovar Deb Chiqarish (Spisanie)
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsSpisanieOpen(false)}
                        className="text-xs text-zinc-500"
                      >
                        Bekor qilish
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                          Chiqarish miqdori ({product.unit || 'dona'})
                        </label>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          max={stockQty}
                          value={spisanieQty}
                          onChange={(e) => setSpisanieQty(Math.max(0.001, parseFloat(e.target.value) || 0))}
                          className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                          Chiqarish sababi
                        </label>
                        <select
                          value={spisanieReason}
                          onChange={(e) => setSpisanieReason(e.target.value as any)}
                          className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                        >
                          <option value="SROK_OTGAN">☠️ Yaroqlilik muddati o‘tgan</option>
                          <option value="SHIKASTLANGAN">📦 Qadoq buzilgan / shikastlangan</option>
                          <option value="YOQOTISH">⚠️ Boshqa zararlar / yo‘qotish</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                          Partiya (ixtiyoriy)
                        </label>
                        <select
                          value={spisanieBatchId}
                          onChange={(e) => setSpisanieBatchId(e.target.value)}
                          className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                        >
                          <option value="">Barcha partiyalardan (FEFO)</option>
                          {activeBatches.map((b) => (
                            <option key={b.id} value={b.id}>
                              #{b.batchNumber} ({b.remainingQuantity} {product.unit || 'dona'}, srok: {b.expiryDate})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <span className="text-xs font-bold text-red-700 dark:text-red-400">
                        Zarar summasi: {(spisanieQty * costPrice).toLocaleString()} so‘m (Buxgalteriya
                        zarariga o‘tkaziladi)
                      </span>
                      <button
                        type="button"
                        onClick={handleExecuteSpisanie}
                        className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-extrabold"
                      >
                        Hisobdan chiqarishni tasdiqlash
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Tab 2: Batches */}
            {activeTab === 'BATCHES' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                    Partiyalar Ro‘yxati (FEFO tartibida)
                  </h4>
                  <span className="text-xs text-zinc-400">Eng yaqin srokdan boshlab saralangan</span>
                </div>

                {batches.length === 0 ? (
                  <div className="py-8 text-center text-zinc-400 text-xs">
                    Ushbu mahsulot uchun hali partiyalar kiritilmagan.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {batches.map((batch) => {
                      const now = new Date();
                      now.setHours(0, 0, 0, 0);
                      const exp = new Date(batch.expiryDate);
                      exp.setHours(0, 0, 0, 0);
                      const daysLeft = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
                      const isExpired = daysLeft < 0;

                      return (
                        <div
                          key={batch.id}
                          className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isExpired
                              ? 'bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-900/40'
                              : daysLeft <= 7
                              ? 'bg-orange-50 dark:bg-orange-950/20 border-orange-200 dark:border-orange-900/40'
                              : 'bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-mono font-bold text-xs text-zinc-900 dark:text-zinc-100">
                                #{batch.batchNumber}
                              </span>
                              <span
                                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                                  isExpired
                                    ? 'bg-red-600 text-white'
                                    : daysLeft <= 7
                                    ? 'bg-orange-500 text-white'
                                    : daysLeft <= 30
                                    ? 'bg-yellow-400 text-zinc-950'
                                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                                }`}
                              >
                                {isExpired
                                  ? 'Sroki o‘tgan'
                                  : daysLeft <= 30
                                  ? `${daysLeft} kun qoldi`
                                  : 'Faol'}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-xs text-zinc-500">
                              <span>Kirim: {batch.arrivalDate}</span>
                              <span>•</span>
                              <span>Srok: {batch.expiryDate}</span>
                              <span>•</span>
                              <span>Tannarx: {batch.costPrice.toLocaleString()} so‘m</span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 pt-2 sm:pt-0 border-zinc-200 dark:border-zinc-800">
                            <div className="text-right">
                              <span className="text-[11px] text-zinc-500 block">Qoldiq</span>
                              <span className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100">
                                {batch.remainingQuantity} / {batch.quantity} {product.unit || 'dona'}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setSpisanieBatchId(batch.id);
                                setIsSpisanieOpen(true);
                                setActiveTab('DETAILS');
                              }}
                              className="px-2.5 py-1.5 rounded-xl border border-red-200 dark:border-red-900/50 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 text-[11px] font-bold"
                            >
                              Spisanie
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Price History */}
            {activeTab === 'PRICE_HISTORY' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                    Narx O‘zgarish Tarixi (Audit Log)
                  </h4>
                  <span className="text-xs text-zinc-400">Barcha narx o‘zgarishlari qayd etiladi</span>
                </div>

                {priceHistory.length === 0 ? (
                  <div className="py-8 text-center text-zinc-400 text-xs">
                    Narx tarixi hali bo‘sh. Narx o‘zgartirilganda bu yerda ko‘rinadi.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {priceHistory.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 rounded-2xl flex items-center justify-between"
                      >
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="line-through text-xs text-zinc-400">
                              {item.oldPrice.toLocaleString()} so‘m
                            </span>
                            <span className="text-xs font-bold text-zinc-500">→</span>
                            <span className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                              {item.newPrice.toLocaleString()} so‘m
                            </span>
                          </div>
                          <span className="text-[11px] text-zinc-500">{item.reason}</span>
                        </div>

                        <div className="text-right text-[11px] text-zinc-400 font-mono">
                          <div>{item.changedAt.slice(0, 10)}</div>
                          <div>{item.changedBy}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Packaging & Multiplier Conversion */}
            {activeTab === 'PACKAGING' && (
              <div className="space-y-4">
                <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-2xl">
                  <div className="flex items-start gap-2.5">
                    <Package className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-extrabold text-xs sm:text-sm text-amber-950 dark:text-amber-200">
                        Qadoq, Ko‘paytiruvchi Koeffitsient va Narx Konvertatsiyasi
                      </h4>
                      <p className="text-[11px] sm:text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                        Xarid qilinadigan qadoq (karobka, blok, qop) bilan do‘konda sotiladigan birlikni (dona, kg, g, litr) mustaqil belgilang. Tovar tannarxi, marja va ustama avtomatik hisoblanadi.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Quick Presets */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-500 uppercase tracking-wider mb-1.5">
                    Tezkor Shablonlar (Koeffitsientlar)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { p: 'karobka', s: 'dona', qty: 120, label: '1 Karobka = 120 dona' },
                      { p: 'karobka', s: 'dona', qty: 24, label: '1 Karobka = 24 dona' },
                      { p: 'karobka', s: 'blok', qty: 12, label: '1 Karobka = 12 blok' },
                      { p: 'blok', s: 'dona', qty: 10, label: '1 Blok = 10 dona' },
                      { p: 'qop', s: 'kg', qty: 50, label: '1 Qop = 50 kg' },
                      { p: 'karobka', s: 'kg', qty: 20, label: '1 Karobka = 20 kg' },
                      { p: 'blok', s: 'litr', qty: 6, label: '1 Blok = 6 litr' },
                    ].map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setPurchaseUnit(preset.p);
                          setSaleUnit(preset.s);
                          setUnitsPerPackage(preset.qty);
                        }}
                        className={`px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all ${
                          purchaseUnit === preset.p && saleUnit === preset.s && unitsPerPackage === preset.qty
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Packaging & Unit Configuration Form */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-zinc-50 dark:bg-zinc-800/40 rounded-2xl border border-zinc-200 dark:border-zinc-800">
                  {/* Purchase Unit */}
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 uppercase mb-1">
                      1. Xarid Qadoq Turi
                    </label>
                    <select
                      value={purchaseUnit}
                      onChange={(e) => setPurchaseUnit(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                    >
                      <option value="karobka">Karobka (quti)</option>
                      <option value="blok">Blok</option>
                      <option value="qop">Qop</option>
                      <option value="pachka">Pachka</option>
                      <option value="dona">Dona</option>
                      <option value="kg">Kilogramm (kg)</option>
                      <option value="litr">Litr (L)</option>
                    </select>
                  </div>

                  {/* Multiplier / Count */}
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 uppercase mb-1">
                      2. Qadoqdagi Miqdor
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="1"
                        value={unitsPerPackage}
                        onChange={(e) => setUnitsPerPackage(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full h-10 px-3 pr-8 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                      />
                      <span className="absolute right-3 top-2.5 text-xs text-zinc-400 font-bold">
                        {saleUnit}
                      </span>
                    </div>
                  </div>

                  {/* Sale Unit */}
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 uppercase mb-1">
                      3. Sotuv Birligi (Do‘konda)
                    </label>
                    <select
                      value={saleUnit}
                      onChange={(e) => setSaleUnit(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                    >
                      <option value="dona">Dona</option>
                      <option value="kg">Kilogramm (kg)</option>
                      <option value="g">Gramm (g)</option>
                      <option value="litr">Litr (L)</option>
                      <option value="ml">Millilitr (ml)</option>
                      <option value="pachka">Pachka</option>
                      <option value="blok">Blok</option>
                      <option value="karobka">Karobka</option>
                      <option value="qop">Qop</option>
                    </select>
                  </div>
                </div>

                {/* Price & Cost Form */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-zinc-50 dark:bg-zinc-800/40 rounded-2xl border border-zinc-200 dark:border-zinc-800">
                  {/* 1 Package Cost */}
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 uppercase mb-1">
                      1 {purchaseUnit.toUpperCase()} Xarid Narxi
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        value={packageCostPrice}
                        onChange={(e) => setPackageCostPrice(Number(e.target.value) || 0)}
                        placeholder="masalan: 120000"
                        className="w-full h-10 px-3 pr-12 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                      />
                      <span className="absolute right-2.5 top-2.5 text-[10px] text-zinc-400 font-bold">
                        so‘m
                      </span>
                    </div>
                  </div>

                  {/* Derived Unit Cost */}
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 uppercase mb-1">
                      1 {saleUnit.toUpperCase()} Tannarxi (Avto)
                    </label>
                    <div className="h-10 px-3 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-100/70 dark:bg-zinc-800/70 flex items-center justify-between text-xs font-black text-zinc-900 dark:text-zinc-100">
                      <span>{derivedUnitCostPrice.toLocaleString()} so‘m</span>
                      <span className="text-[10px] text-zinc-400 font-mono">1 {saleUnit}</span>
                    </div>
                  </div>

                  {/* 1 Unit Sale Price */}
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 uppercase mb-1">
                      1 {saleUnit.toUpperCase()} Sotuv Narxi
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min="0"
                        value={unitSalePrice}
                        onChange={(e) => setUnitSalePrice(Number(e.target.value) || 0)}
                        placeholder="masalan: 6000"
                        className="w-full h-10 px-3 pr-12 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-emerald-600 dark:text-emerald-400"
                      />
                      <span className="absolute right-2.5 top-2.5 text-[10px] text-zinc-400 font-bold">
                        so‘m
                      </span>
                    </div>
                  </div>
                </div>

                {/* Profit & Margin Metrics Banner */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/40 rounded-2xl">
                    <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 block mb-0.5">
                      Marja (Margin %)
                    </span>
                    <span className="text-base font-black text-blue-900 dark:text-blue-100">
                      {derivedGrossMarginPercent}%
                    </span>
                    <span className="text-[10px] text-blue-500 block">sotuvdan ulush</span>
                  </div>

                  <div className="p-3 bg-purple-50 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-900/40 rounded-2xl">
                    <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 block mb-0.5">
                      Ustama (Markup %)
                    </span>
                    <span className="text-base font-black text-purple-900 dark:text-purple-100">
                      +{derivedMarkupPercent}%
                    </span>
                    <span className="text-[10px] text-purple-500 block">tannarxdan ustiga</span>
                  </div>

                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 rounded-2xl">
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block mb-0.5">
                      1 {saleUnit} Foydasi
                    </span>
                    <span className="text-base font-black text-emerald-900 dark:text-emerald-100">
                      +{grossProfitPerUnit.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-emerald-500 block">so‘m sof foyda</span>
                  </div>

                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 rounded-2xl">
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block mb-0.5">
                      1 {purchaseUnit} Yalpi Foyda
                    </span>
                    <span className="text-base font-black text-emerald-900 dark:text-emerald-100">
                      +{grossProfitPerPackage.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-emerald-500 block">to‘liq qadoqdan</span>
                  </div>
                </div>

                {/* Save Button */}
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleSavePackaging}
                    disabled={isSavingPackaging}
                    className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-2 disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSavingPackaging ? 'Saqlanmoqda...' : 'Qadoq va Narx Konvertatsiyasini Saqlash'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Modal Footer Actions */}
          <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-zinc-50 dark:bg-zinc-900/50">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPriceLabelOpen(true)}
                className="px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 rounded-xl text-xs font-bold flex items-center gap-1.5 text-zinc-800 dark:text-zinc-200"
              >
                <Printer className="w-4 h-4 text-zinc-500" />
                <span>Narx Yorlig‘i</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsEditingPrice(true);
                  setActiveTab('DETAILS');
                }}
                className="px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 rounded-xl text-xs font-bold flex items-center gap-1.5 text-zinc-800 dark:text-zinc-200"
              >
                <Edit3 className="w-4 h-4 text-zinc-500" />
                <span>Narxni O‘zgartirish</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsSpisanieOpen(true);
                  setActiveTab('DETAILS');
                }}
                className="px-3 py-2 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 hover:bg-red-100 rounded-xl text-xs font-bold flex items-center gap-1.5 text-red-600"
              >
                <AlertTriangle className="w-4 h-4" />
                <span>Spisanie</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 text-zinc-800 dark:text-zinc-200 text-xs font-bold"
            >
              Yopish
            </button>
          </div>
        </div>
      </div>

      {/* Price Label Modal */}
      {isPriceLabelOpen && (
        <PriceLabelModal
          isOpen={isPriceLabelOpen}
          onClose={() => setIsPriceLabelOpen(false)}
          product={product}
          showToast={showToast}
        />
      )}
    </>
  );
};
