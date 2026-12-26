import React, { useState, useMemo } from 'react';
import {
  Package,
  Sparkles,
  Plus,
  Minus,
  X,
  Printer,
  AlertTriangle,
} from 'lucide-react';
import { Product, Supplier } from '../../types';
import { warehouseService, ReceiveStockPayload } from '../../services/warehouseService';
import { db } from '../../services/database';

interface ReceivingPricingModalProps {
  product: Product;
  branchId?: string;
  isSuperAdmin?: boolean;
  onReceiveSuccess: (payload: ReceiveStockPayload) => void;
  onClose: () => void;
}

export const ReceivingPricingModal: React.FC<ReceivingPricingModalProps> = ({
  product,
  branchId,
  isSuperAdmin = true,
  onReceiveSuccess,
  onClose,
}) => {
  const packagings = useMemo(
    () => warehouseService.getDefaultPackagingsForProduct(product),
    [product]
  );

  const availableBranches = useMemo(() => {
    return db.getBranches(false);
  }, []);

  const isBranchLocked = !isSuperAdmin && Boolean(branchId);

  const [selectedBranchId, setSelectedBranchId] = useState<string>(() => {
    const resolved = branchId ? db.resolveBranchRef(branchId) : undefined;
    if (resolved) return resolved.id;
    const defId = db.getDefaultBranchId();
    return defId || availableBranches[0]?.id || '';
  });

  const branchProductView = useMemo(() => {
    if (!selectedBranchId) return null;
    return db.getProductBranchView(selectedBranchId, product.id);
  }, [selectedBranchId, product.id]);

  const currentBranchStock =
    branchProductView?.branch_available ??
    branchProductView?.available_quantity ??
    branchProductView?.branch_quantity ??
    product.available_quantity ??
    product.stock_quantity ??
    product.stockQuantity ??
    0;

  const [activeTab, setActiveTab] = useState<'kirim' | 'narxlar' | 'filial' | 'qoshimcha'>('kirim');
  const [selectedPkgId, setSelectedPkgId] = useState<string>(
    packagings.find((p) => p.unitsPerPackage === 48)?.id ||
      packagings.find((p) => !p.isBase)?.id ||
      packagings[0]?.id ||
      'dona'
  );

  const selectedPkg = useMemo(
    () => packagings.find((p) => p.id === selectedPkgId) || packagings[0],
    [packagings, selectedPkgId]
  );

  const [packageQuantity, setPackageQuantity] = useState<number>(2);
  const unitsPerPackage = selectedPkg?.unitsPerPackage || 1;
  const totalBaseUnits = packageQuantity * unitsPerPackage;

  // Cost and Selling prices (prefer branch-specific cost/sale prices)
  const [packageCostPrice, setPackageCostPrice] = useState<number>(() => {
    if (selectedPkg?.costPrice && selectedPkg.costPrice > 0) return selectedPkg.costPrice;
    const baseCost =
      branchProductView?.cost_price ??
      product.last_purchase_cost ??
      (product as any).lastPurchaseCost ??
      product.cost_price ??
      (product as any).costPrice;
    if (baseCost && baseCost > 0) {
      return Math.round(baseCost * unitsPerPackage);
    }
    return 0;
  });

  const unitCostPrice = unitsPerPackage > 0 ? Math.round(packageCostPrice / unitsPerPackage) : 0;

  const [unitSellingPrice, setUnitSellingPrice] = useState<number>(
    branchProductView?.price ?? product.price ?? 0
  );

  // Supplier & Invoice details
  const [suppliers] = useState<Supplier[]>(() => db.getSuppliers());
  const [selectedSupplierName, setSelectedSupplierName] = useState<string>(
    suppliers[0]?.name || ''
  );
  const [invoiceNumber, setInvoiceNumber] = useState<string>(
    `NK-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [arrivalDate, setArrivalDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [expiryDate, setExpiryDate] = useState<string>(
    new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString().split('T')[0]
  );
  const [notes, setNotes] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedBranchObj = useMemo(
    () => availableBranches.find((b) => b.id === selectedBranchId),
    [availableBranches, selectedBranchId]
  );

  // AI Price Suggestion logic
  const handleAiPriceSuggestion = () => {
    const suggested = Math.ceil((unitCostPrice * 1.3) / 100) * 100;
    setUnitSellingPrice(suggested);
  };

  const handleConfirmReceive = async () => {
    if (packageQuantity <= 0 || totalBaseUnits <= 0) {
      setErrorMsg('Qabul qilinadigan miqdor 0 dan katta bo‘lishi kerak');
      return;
    }
    setErrorMsg(null);
    setIsSubmitting(true);

    const payload: ReceiveStockPayload = {
      productId: product.id,
      packagingId: selectedPkg?.name || 'Dona',
      packageQuantity,
      unitsPerPackage,
      totalBaseUnits,
      costPricePerPackage: packageCostPrice,
      unitCostPrice,
      sellingPrice: unitSellingPrice,
      supplierName: selectedSupplierName || 'Yetkazib beruvchi',
      invoiceNumber,
      arrivalDate,
      expiryDate,
      branchId: selectedBranchId,
      notes: notes.trim() || `Qabul (${selectedBranchObj?.name || selectedBranchId}): ${packageQuantity} ${selectedPkg?.name || 'qadoq'} (${totalBaseUnits} ${product.unit})`,
    };

    const serverRes = await warehouseService.receiveBranchStockServer(selectedBranchId, payload);
    if (!serverRes.success) {
      setIsSubmitting(false);
      setErrorMsg(serverRes.error || 'Omborga qabul qilishda xatolik yuz berdi');
      return;
    }

    // Also update local client DB cache immediately
    warehouseService.receiveStock(payload);
    setIsSubmitting(false);
    onReceiveSuccess(payload);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-red-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5" />
            <div>
              <h2 className="font-extrabold text-sm sm:text-base tracking-tight">Kirim ma‘lumotlari</h2>
              <p className="text-[11px] text-red-100 font-medium">
                {selectedBranchObj?.name || 'Filial ombori'} • Qabul va narxlash
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors"
          >
            <X className="w-5 h-5 text-white" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 pt-2 pb-1 bg-stone-100 dark:bg-stone-850 flex items-center gap-1.5 border-b border-stone-200 dark:border-stone-800">
          {(['kirim', 'narxlar', 'filial', 'qoshimcha'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer ${
                activeTab === tab
                  ? 'bg-white dark:bg-stone-700 text-red-600 dark:text-red-400 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              {tab === 'kirim'
                ? 'Kirim'
                : tab === 'narxlar'
                ? 'Narxlar'
                : tab === 'filial'
                ? 'Filial'
                : 'Qo‘shimcha'}
            </button>
          ))}
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {errorMsg && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-2xl text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Product Banner */}
          <div className="p-3 bg-stone-50 dark:bg-stone-800/80 rounded-2xl border border-stone-200 dark:border-stone-700 flex items-center gap-3">
            {product.image ? (
              <img
                src={product.image}
                alt=""
                className="w-12 h-12 rounded-xl object-contain bg-white p-1 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-white dark:bg-stone-700 flex items-center justify-center text-stone-400 shrink-0">
                <Package className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-black text-stone-900 dark:text-stone-100 truncate">
                {product.name_uz || product.nameUz}
              </div>
              <div className="text-[11px] text-stone-400 truncate tabular-nums">
                Shtrix-kod: {product.barcode || '—'} • Filial qoldig‘i:{' '}
                <strong className="text-emerald-600">
                  {currentBranchStock} {product.unit}
                </strong>
              </div>
            </div>
          </div>

          {activeTab === 'kirim' && (
            <div className="space-y-4 animate-fade-in">
              {/* Packaging unit selection */}
              <div>
                <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block mb-1.5">
                  Qadoqlash turi:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {packagings.map((pkg) => (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => {
                        setSelectedPkgId(pkg.id);
                        setPackageCostPrice(
                          pkg.costPrice || Math.round((unitSellingPrice || 2000) * pkg.unitsPerPackage * 0.65)
                        );
                      }}
                      className={`p-2.5 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                        selectedPkgId === pkg.id
                          ? 'border-red-600 bg-red-50/60 dark:bg-red-950/40 text-red-900 dark:text-red-200 ring-2 ring-red-600/30'
                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:border-stone-400'
                      }`}
                    >
                      <span className="text-xs font-black truncate">{pkg.name}</span>
                      <span className="text-[10px] text-stone-400 mt-1 font-semibold tabular-nums">
                        1 = {pkg.unitsPerPackage} {pkg.baseUnit || product.unit}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Quantity Counter & Conversion Math */}
              <div className="p-4 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200 dark:border-stone-700 space-y-2">
                <label className="text-xs font-extrabold text-stone-800 dark:text-stone-200 block">
                  Qabul miqdori <span className="text-red-600">*</span>
                </label>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-600 rounded-2xl p-1 shadow-2xs">
                    <button
                      type="button"
                      onClick={() => setPackageQuantity(Math.max(1, packageQuantity - 1))}
                      className="w-10 h-10 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-700 flex items-center justify-center font-bold text-stone-700 dark:text-stone-200 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-12 text-center text-lg font-black tabular-nums text-stone-900 dark:text-stone-100">
                      {packageQuantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPackageQuantity(packageQuantity + 1)}
                      className="w-10 h-10 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-700 flex items-center justify-center font-bold text-stone-700 dark:text-stone-200 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <span className="text-sm font-extrabold text-stone-700 dark:text-stone-300 truncate">
                    {selectedPkg?.name || 'qadoq'}
                  </span>

                  <div className="ml-auto text-right">
                    <span className="text-xs font-semibold text-stone-400 block">Jami hajm:</span>
                    <span className="text-base font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                      = {totalBaseUnits} {product.unit || 'dona'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Kelish narxi (tannarx) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                      Kelish narxi (tannarx) <span className="text-red-600">*</span>
                    </label>
                    {packageCostPrice > 0 && (
                      <span className="text-[10px] text-emerald-600 font-bold">
                        Oxirgi tannarx
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      value={packageCostPrice || ''}
                      onChange={(e) => setPackageCostPrice(Number(e.target.value))}
                      className="w-full h-11 px-3.5 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl text-sm font-black tabular-nums text-stone-900 dark:text-stone-100 focus:border-red-500"
                    />
                    <span className="absolute right-3 top-3 text-xs text-stone-400 font-semibold">
                      so‘m/{selectedPkg?.name || 'qadoq'}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-500 mt-1 font-medium tabular-nums">
                    1 {product.unit} = <strong className="text-red-600">{unitCostPrice.toLocaleString()} so‘m</strong>
                  </div>
                </div>

                {/* Sotish narxi */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                      Sotish narxi <span className="text-red-600">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleAiPriceSuggestion}
                      className="text-[11px] font-bold text-purple-600 hover:text-purple-700 flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 text-purple-600" />
                      <span>AI taklifi</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      value={unitSellingPrice || ''}
                      onChange={(e) => setUnitSellingPrice(Number(e.target.value))}
                      className="w-full h-11 px-3.5 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl text-sm font-black tabular-nums text-stone-900 dark:text-stone-100 focus:border-red-500"
                    />
                    <span className="absolute right-3 top-3 text-xs text-stone-400 font-semibold">
                      so‘m/{product.unit}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-600 mt-1 font-bold tabular-nums">
                    Foyda marjasi: +{unitSellingPrice - unitCostPrice > 0 ? (unitSellingPrice - unitCostPrice).toLocaleString() : 0} so‘m
                  </div>
                </div>
              </div>

              {/* Yetkazib beruvchi va Nakladnoy */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    Yetkazib beruvchi
                  </label>
                  <select
                    value={selectedSupplierName}
                    onChange={(e) => setSelectedSupplierName(e.target.value)}
                    className="w-full h-11 px-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl text-xs font-semibold text-stone-800 dark:text-stone-200"
                  >
                    <option value="">Yetkazib beruvchini tanlang...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    Nakladnoy / Faktura №
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="w-full h-11 px-3.5 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl text-xs font-mono font-bold"
                  />
                </div>
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-stone-500 block mb-1">Kirim sanasi</label>
                  <input
                    type="date"
                    value={arrivalDate}
                    onChange={(e) => setArrivalDate(e.target.value)}
                    className="w-full h-10 px-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-stone-500 block mb-1">Yaroqlilik muddati</label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full h-10 px-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs font-semibold"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'narxlar' && (
            <div className="space-y-3 animate-fade-in text-xs">
              <div className="p-3 bg-stone-50 dark:bg-stone-800 rounded-2xl space-y-2 border border-stone-200 dark:border-stone-700">
                <div className="font-bold text-stone-800 dark:text-stone-200">Qadoqlar bo‘yicha narxlar:</div>
                {packagings.map((pkg) => (
                  <div key={pkg.id} className="flex items-center justify-between py-1 border-b border-stone-200 dark:border-stone-700 last:border-b-0">
                    <span>{pkg.name} ({pkg.unitsPerPackage} {product.unit})</span>
                    <span className="font-mono font-bold tabular-nums text-red-600">{pkg.sellingPrice?.toLocaleString()} so‘m</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'filial' && (
            <div className="space-y-3 animate-fade-in text-xs">
              <label className="font-bold text-stone-700 dark:text-stone-300 block">Qabul qiluvchi filial / ombor:</label>
              <select
                value={selectedBranchId}
                disabled={isBranchLocked}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full h-11 px-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl text-xs font-semibold disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {availableBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code || b.id})
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTab === 'qoshimcha' && (
            <div className="space-y-3 animate-fade-in text-xs">
              <label className="font-bold text-stone-700 dark:text-stone-300 block">Qo‘shimcha izoh yoki partiya belgisi:</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Masalan: 1-partiya, sifati a’lo, sertifikat mavjud"
                className="w-full h-20 p-3 bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-2xl text-xs"
              />
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-stone-50 dark:bg-stone-800/80 border-t border-stone-200 dark:border-stone-700 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 text-stone-800 dark:text-stone-200 rounded-2xl font-bold text-xs transition-colors"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            disabled={isSubmitting || packageQuantity <= 0}
            onClick={handleConfirmReceive}
            className="flex-2 py-3 bg-red-600 hover:bg-red-700 active:scale-98 disabled:opacity-50 text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isSubmitting ? 'Saqlanmoqda...' : 'Omborga qabul qilish'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
