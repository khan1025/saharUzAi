import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Scan,
  X,
  Search,
  AlertTriangle,
} from 'lucide-react';
import { InventoryCountItem } from '../../types';
import { warehouseService } from '../../services/warehouseService';
import { db } from '../../services/database';

interface BranchInventoryInputRow {
  product_id: string;
  product_name?: string;
  barcode?: string;
  unit?: string;
  quantity?: number;
  available_quantity?: number;
}

interface InventoryCountModalProps {
  branchId?: string;
  branchName?: string;
  branchInventory?: BranchInventoryInputRow[];
  onClose: () => void;
  onCompleted?: () => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const InventoryCountModal: React.FC<InventoryCountModalProps> = ({
  branchId,
  branchName,
  branchInventory,
  onClose,
  onCompleted,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<'jarayon' | 'natija'>('jarayon');
  const [isScanning, setIsScanning] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resolvedBranchId = useMemo(() => {
    const resolved = branchId ? db.resolveBranchRef(branchId) : undefined;
    return resolved?.id || branchId || db.getDefaultBranchId();
  }, [branchId]);

  const resolvedBranchName = useMemo(() => {
    if (branchName) return branchName;
    const b = db.getBranchById(resolvedBranchId);
    return b?.name || resolvedBranchId;
  }, [branchName, resolvedBranchId]);

  const [countItems, setCountItems] = useState<InventoryCountItem[]>(() => {
    if (Array.isArray(branchInventory) && branchInventory.length > 0) {
      return branchInventory.map((row) => {
        const qty = Number(row.quantity ?? row.available_quantity ?? 0);
        return {
          productId: row.product_id,
          productName: row.product_name || row.product_id,
          barcode: row.barcode || '',
          systemStock: qty,
          physicalCount: qty,
          difference: 0,
          status: 'MATCHED',
          unit: row.unit || 'dona',
        };
      });
    }

    const activeProducts = db
      .getProducts()
      .filter((p) => !p.is_deleted && p.status !== 'archived');
    return activeProducts.map((p) => {
      const view = db.getProductBranchView(resolvedBranchId, p.id);
      const sysQty = Number(view?.branch_quantity ?? view?.stock_quantity ?? p.stock_quantity ?? 0);
      return {
        productId: p.id,
        productName: p.name_uz || p.nameUz || p.name || 'Mahsulot',
        barcode: p.barcode || p.sku || '',
        systemStock: sysQty,
        physicalCount: sysQty,
        difference: 0,
        status: 'MATCHED',
        unit: p.unit || 'dona',
      };
    });
  });

  const totalScannedCount = countItems.length;
  const matchedCount = countItems.filter((i) => Math.abs(i.difference) < 0.0001).length;
  const discrepancyCount = countItems.filter((i) => Math.abs(i.difference) >= 0.0001).length;

  const visibleItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return countItems
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (activeTab === 'natija' && Math.abs(item.difference) < 0.0001) return false;
        if (!q) return true;
        return (
          item.productName.toLowerCase().includes(q) ||
          (item.barcode || '').toLowerCase().includes(q)
        );
      });
  }, [countItems, activeTab, searchTerm]);

  const handleBarcodeSubmit = (code: string) => {
    const clean = code.trim();
    if (!clean) return;

    const existingIdx = countItems.findIndex((i) => i.barcode === clean || i.productId === clean);
    if (existingIdx >= 0) {
      setCountItems((prev) => {
        const copy = [...prev];
        const item = copy[existingIdx];
        const newCount = Number((item.physicalCount + 1).toFixed(3));
        const diff = Number((newCount - item.systemStock).toFixed(3));
        copy[existingIdx] = {
          ...item,
          physicalCount: newCount,
          difference: diff,
          status: Math.abs(diff) < 0.0001 ? 'MATCHED' : 'DISCREPANCY',
        };
        return copy;
      });
      showToast?.(`${clean} sanoqga +1 qo‘shildi`, 'info');
    } else {
      const p = db.getProducts().find((prod) => !prod.is_deleted && (prod.barcode === clean || prod.sku === clean));
      if (!p) {
        showToast?.(`Shtrix-kod "${clean}" markaziy katalogda topilmadi`, 'warning');
        setBarcodeInput('');
        return;
      }
      const view = db.getProductBranchView(resolvedBranchId, p.id);
      const sysStock = Number(view?.branch_quantity ?? view?.stock_quantity ?? p.stock_quantity ?? 0);
      const diff = Number((1 - sysStock).toFixed(3));
      const newItem: InventoryCountItem = {
        productId: p.id,
        productName: p.name_uz || p.nameUz || 'Mahsulot',
        barcode: p.barcode || clean,
        systemStock: sysStock,
        physicalCount: 1,
        difference: diff,
        status: Math.abs(diff) < 0.0001 ? 'MATCHED' : 'DISCREPANCY',
        unit: p.unit || 'dona',
      };
      setCountItems((prev) => [newItem, ...prev]);
      showToast?.(`Mahsulot ro‘yxatga qo‘shildi: ${newItem.productName}`, 'success');
    }
    setBarcodeInput('');
  };

  const setPhysicalCountDirect = (idx: number, rawVal: number) => {
    setCountItems((prev) => {
      const copy = [...prev];
      const item = copy[idx];
      if (!item) return prev;
      const newCount = Number(Math.max(0, Number.isFinite(rawVal) ? rawVal : 0).toFixed(3));
      const diff = Number((newCount - item.systemStock).toFixed(3));
      copy[idx] = {
        ...item,
        physicalCount: newCount,
        difference: diff,
        status: Math.abs(diff) < 0.0001 ? 'MATCHED' : 'DISCREPANCY',
      };
      return copy;
    });
  };

  const updatePhysicalCount = (idx: number, delta: number) => {
    const current = countItems[idx]?.physicalCount ?? 0;
    setPhysicalCountDirect(idx, current + delta);
  };

  const handleFinishInventory = async () => {
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const changedItems = countItems.filter((i) => Math.abs(i.difference) >= 0.0001);
      const serverRes = await warehouseService.submitBranchStocktakeServer(
        resolvedBranchId,
        changedItems.length > 0 ? changedItems : countItems.slice(0, 1),
        `Ombor inventarizatsiyasi (${resolvedBranchName})`
      );
      if (!serverRes.success) {
        setErrorMsg(serverRes.error || 'Inventarizatsiyani saqlashda xatolik yuz berdi');
        setIsSubmitting(false);
        return;
      }

      // Sync local cache
      try {
        warehouseService.applyInventoryCountAudit(
          changedItems,
          'Ombor boshqaruvchisi',
          resolvedBranchId
        );
      } catch {
        // local sync fallback non-fatal when server already persisted
      }

      showToast?.(
        `Inventarizatsiya yakunlandi! ${serverRes.adjustedCount ?? changedItems.length} ta tovar qoldig‘i yangilandi.`,
        'success'
      );
      onCompleted?.();
      onClose();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Inventarizatsiyani yakunlashda xatolik');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-red-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scan className="w-5 h-5" />
            <div>
              <h2 className="font-extrabold text-sm sm:text-base tracking-tight">Inventarizatsiya</h2>
              <p className="text-[11px] text-red-100 font-medium">
                {resolvedBranchName} • Real qoldiqni solishtirish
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

        {/* 3 Real Metric cards */}
        <div className="p-4 grid grid-cols-3 gap-2 bg-stone-50 dark:bg-stone-850 border-b border-stone-200 dark:border-stone-800">
          <div className="p-2.5 bg-white dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 text-center">
            <span className="text-[10px] text-stone-400 font-bold block truncate">Pozitsiyalar</span>
            <span className="text-base font-black tabular-nums text-stone-900 dark:text-stone-100">
              {totalScannedCount}
            </span>
          </div>

          <div className="p-2.5 bg-white dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 text-center">
            <span className="text-[10px] text-emerald-600 font-bold block truncate">Mos keldi</span>
            <span className="text-base font-black tabular-nums text-emerald-600">{matchedCount}</span>
          </div>

          <div className="p-2.5 bg-white dark:bg-stone-800 rounded-2xl border border-stone-200 dark:border-stone-700 text-center">
            <span className="text-[10px] text-rose-600 font-bold block truncate">Farq bor</span>
            <span className="text-base font-black tabular-nums text-rose-600">{discrepancyCount}</span>
          </div>
        </div>

        {errorMsg && (
          <div className="mx-4 mt-3 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-2xl text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Fast Scanner & Search trigger */}
        <div className="px-4 pt-3 space-y-2">
          <div className="p-3 bg-red-50/70 dark:bg-red-950/30 rounded-2xl border border-red-200 dark:border-red-900/40 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scan className="w-5 h-5 text-red-600" />
              <div>
                <div className="text-xs font-extrabold text-stone-900 dark:text-stone-100">
                  Shtrix-kod orqali sanoq
                </div>
                <div className="text-[11px] text-stone-500">Shtrix-kodlarni ketma-ket skanerlang</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsScanning(!isScanning)}
              className="py-1.5 px-3 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-all"
            >
              {isScanning ? 'Yopish' : 'Skaner'}
            </button>
          </div>

          {isScanning && (
            <div className="flex gap-2 animate-fade-in">
              <input
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleBarcodeSubmit(barcodeInput)}
                placeholder="Shtrix-kodni kiriting yoki skanerlang..."
                className="flex-1 h-10 px-3 bg-stone-100 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl text-xs font-mono"
                autoFocus
              />
              <button
                type="button"
                onClick={() => handleBarcodeSubmit(barcodeInput)}
                className="px-3 bg-stone-900 text-white rounded-xl text-xs font-bold"
              >
                +
              </button>
            </div>
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Mahsulot nomi yoki shtrix-kod bo‘yicha qidirish..."
              className="w-full h-9 pl-8 pr-3 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs"
            />
          </div>
        </div>

        {/* Tabs: Jarayon / Natija */}
        <div className="px-4 pt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('jarayon')}
            className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'jarayon'
                ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
            }`}
          >
            Barchasi ({countItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('natija')}
            className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'natija'
                ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
            }`}
          >
            Faqat farqlar ({discrepancyCount})
          </button>
        </div>

        {/* Scanned Items list */}
        <div className="p-4 overflow-y-auto space-y-2 flex-1">
          {visibleItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-stone-500">
              {activeTab === 'natija'
                ? 'Farq aniqlangan mahsulotlar mavjud emas.'
                : 'Ushbu filialda ko‘rsatish uchun mahsulot topilmadi.'}
            </div>
          ) : (
            visibleItems.map(({ item, idx }) => {
              const isMatched = Math.abs(item.difference) < 0.0001;
              return (
                <div
                  key={item.productId}
                  className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/90 dark:border-stone-750 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-stone-900 dark:text-stone-100 truncate">
                      {item.productName}
                    </div>
                    <div className="text-[10px] font-mono text-stone-400 tabular-nums">
                      Tizimda: {item.systemStock} {item.unit} • {item.barcode || '—'}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1 bg-white dark:bg-stone-700 rounded-xl p-0.5 border border-stone-200 dark:border-stone-600">
                      <button
                        type="button"
                        onClick={() => updatePhysicalCount(idx, -1)}
                        className="w-6 h-6 rounded-lg text-stone-600 dark:text-stone-200 hover:bg-stone-100 font-bold"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={0}
                        step={item.unit === 'kg' ? '0.1' : '1'}
                        value={item.physicalCount}
                        onChange={(e) => setPhysicalCountDirect(idx, Number(e.target.value))}
                        className="w-12 text-center text-xs font-black tabular-nums bg-transparent focus:outline-hidden"
                      />
                      <button
                        type="button"
                        onClick={() => updatePhysicalCount(idx, 1)}
                        className="w-6 h-6 rounded-lg text-stone-600 dark:text-stone-200 hover:bg-stone-100 font-bold"
                      >
                        +
                      </button>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-lg text-xs font-black tabular-nums ${
                        isMatched
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {isMatched
                        ? '✓'
                        : `${item.difference > 0 ? `+${item.difference}` : item.difference} ${item.unit}`}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-stone-50 dark:bg-stone-800/80 border-t border-stone-200 dark:border-stone-700 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 text-stone-800 dark:text-stone-200 rounded-2xl font-bold text-xs transition-colors"
          >
            Yopish
          </button>
          <button
            type="button"
            disabled={isSubmitting || countItems.length === 0}
            onClick={handleFinishInventory}
            className="flex-2 py-3 bg-red-600 hover:bg-red-700 active:scale-98 disabled:opacity-50 text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 transition-all cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isSubmitting ? 'Saqlanmoqda...' : 'Inventarizatsiyani yakunlash'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
