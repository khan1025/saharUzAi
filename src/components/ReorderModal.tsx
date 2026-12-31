import { reorderKey } from '../utils/storeBasket';
import React, { useState, useEffect } from 'react';
import {
  RotateCcw,
  Check,
  AlertTriangle,
  XCircle,
  TrendingDown,
  TrendingUp,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  CheckCircle2,
  X,
  Sparkles,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  Order,
  ReorderItemAnalysis,
  ReorderValidationResponse,
} from '../types';
import { reorderService } from '../services/reorderService';

interface ReorderModalProps {
  orderId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onReorderSuccess?: (addedCount: number) => void;
}

export const ReorderModal: React.FC<ReorderModalProps> = ({
  orderId,
  isOpen,
  onClose,
  onReorderSuccess,
}) => {
  const {
    t,
    formatMoney,
    language,
    customer,
    cart,
    showToast,
    navigate,
    refreshCart,
  } = useApp();

  const [loading, setLoading] = useState<boolean>(true);
  const [executing, setExecuting] = useState<boolean>(false);
  const [validation, setValidation] = useState<ReorderValidationResponse | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [showCartConflictNotice, setShowCartConflictNotice] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen || !orderId) return;

    let isMounted = true;
    setLoading(true);
    setValidation(null);
    setSelectedIds([]);

    reorderService
      .validateReorder(orderId, customer.id)
      .then((val) => {
        if (!isMounted) return;
        setValidation(val);

        // Preselect available items
        const initialSelected: string[] = [];
        const initialQuantities: Record<string, number> = {};

        val.items.forEach((item) => {
          if (item.isAvailable && item.adjustedQuantity > 0) {
            initialSelected.push(reorderKey(item));
            initialQuantities[reorderKey(item)] = item.adjustedQuantity;
          }
        });

        setSelectedIds(initialSelected);
        setQuantities(initialQuantities);
        setShowCartConflictNotice(cart.length > 0);
        setLoading(false);
      })
      .catch((err) => {
        console.error('[ReorderModal] Error validating reorder', err);
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, orderId, customer.id, cart.length]);

  if (!isOpen || !orderId) return null;

  const toggleItemSelection = (productId: string) => {
    setSelectedIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const selectAll = () => {
    if (!validation) return;
    const allAvailable = validation.items
      .filter((i) => i.isAvailable && i.adjustedQuantity > 0)
      .map(reorderKey);
    setSelectedIds(allAvailable);
  };

  const deselectAll = () => {
    setSelectedIds([]);
  };

  const handleQuantityChange = (productId: string, delta: number, maxStock: number) => {
    setQuantities((prev) => {
      const current = prev[productId] || 1;
      const next = Math.max(1, Math.min(maxStock, current + delta));
      return { ...prev, [productId]: next };
    });
  };

  const handleExecuteReorder = async () => {
    if (!validation || selectedIds.length === 0) return;

    setExecuting(true);
    try {
      const result = await reorderService.executeReorder({
        orderId,
        customerId: customer.id,
        selectedProductIds: selectedIds,
        mode,
        customQuantities: quantities,
      });

      if (result.success) {
        showToast(
          t('reorderSuccessToast', { added: result.addedCount }),
          'success'
        );

        if (result.warnings.length > 0) {
          setTimeout(() => {
            showToast(result.warnings[0], 'info');
          }, 1500);
        }

        refreshCart();
        onClose();
        navigate('cart');
        if (onReorderSuccess) {
          onReorderSuccess(result.addedCount);
        }
      } else {
        showToast(result.message || 'Xatolik yuz berdi', 'warning');
      }
    } catch (err: any) {
      showToast('Xatolik yuz berdi: ' + (err.message || 'Qayta buyurtma qilib bo‘lmadi'), 'warning');
    } finally {
      setExecuting(false);
    }
  };

  // Calculate live selected total
  const calculatedSubtotal = validation?.items.reduce((sum, item) => {
    if (selectedIds.includes(reorderKey(item)) && item.isAvailable) {
      const qty = quantities[reorderKey(item)] || item.adjustedQuantity || 1;
      return sum + item.currentPrice * qty;
    }
    return sum;
  }, 0) || 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden border border-stone-200 animate-in slide-in-from-bottom duration-300"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-100 flex items-center justify-between bg-stone-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center shadow-xs">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900 font-heading">
                {t('reorderModalTitle')}
              </h2>
              <p className="text-xs text-stone-500 font-medium">
                {validation?.orderNumber ? `#${validation.orderNumber} • ` : ''}
                {t('reorderModalSubtitle')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-200/60 hover:bg-stone-200 text-stone-600 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-red-600 animate-spin" />
              <p className="text-xs font-semibold text-stone-600">
                {t('reorderChecking')}
              </p>
            </div>
          ) : !validation || !validation.isEligible ? (
            <div className="py-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                <XCircle className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-stone-900">
                {validation?.ineligibleReason || t('reorderIneligibleActive')}
              </h3>
              <p className="text-xs text-stone-500 max-w-xs mx-auto">
                {t('reorderEmpty')}
              </p>
              <button
                onClick={onClose}
                className="mt-2 px-4 py-2 bg-stone-900 text-white text-xs font-bold rounded-xl"
              >
                {t('close')}
              </button>
            </div>
          ) : (
            <>
              {/* Status Alert Banner */}
              {validation.unavailableItemsCount === 0 && validation.priceChangedCount === 0 ? (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2.5 text-xs text-emerald-800 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{t('reorderAllInStockNote')}</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {validation.unavailableItemsCount > 0 && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-2.5 text-xs text-amber-800 font-medium">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        {t('reorderSomeUnavailableNote', { unavailable: validation.unavailableItemsCount })}
                      </span>
                    </div>
                  )}
                  {validation.priceChangedCount > 0 && (
                    <div className="p-3 bg-sky-50 border border-sky-200 rounded-2xl flex items-center gap-2.5 text-xs text-sky-800 font-medium">
                      <Sparkles className="w-4 h-4 text-sky-600 shrink-0" />
                      <span>
                        {t('reorderPriceChangedNote', { count: validation.priceChangedCount })}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Cart Merging Mode Selector if cart already has items */}
              {showCartConflictNotice && cart.length > 0 && (
                <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-2xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-stone-900">
                      <ShoppingBag className="w-4 h-4 text-red-600" />
                      <span>{t('cartMergePromptTitle')}</span>
                    </div>
                    <span className="text-[10px] font-semibold text-stone-500 bg-white px-2 py-0.5 rounded-full border border-stone-200">
                      {cart.length} {t('itemsWord')}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-600">
                    {t('cartMergePromptDesc')}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setMode('merge')}
                      className={`p-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        mode === 'merge'
                          ? 'bg-red-600 text-white shadow-xs'
                          : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('cartMergeAdd')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('replace')}
                      className={`p-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        mode === 'replace'
                          ? 'bg-stone-900 text-white shadow-xs'
                          : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-100'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('cartMergeReplace')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Items Selection Header */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-bold text-stone-900 uppercase tracking-wider">
                  {t('orderedItems')} ({selectedIds.length}/{validation.availableItemsCount})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAll}
                    className="text-[11px] font-semibold text-red-600 hover:underline"
                  >
                    {t('all')}
                  </button>
                  <span className="text-stone-300">•</span>
                  <button
                    type="button"
                    onClick={deselectAll}
                    className="text-[11px] font-semibold text-stone-400 hover:underline"
                  >
                    {t('clearAll')}
                  </button>
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-2.5 divide-y divide-stone-100">
                {validation.items.map((item) => {
                  const isSelected = selectedIds.includes(reorderKey(item));
                  const isAvailable = item.isAvailable && item.status !== 'out_of_stock' && item.status !== 'deleted';
                  const currentQty = quantities[reorderKey(item)] || item.adjustedQuantity || 1;
                  const itemTotal = item.currentPrice * currentQty;

                  return (
                    <div
                      key={reorderKey(item)}
                      className={`pt-2.5 first:pt-0 flex items-start gap-3 transition-opacity ${
                        !isAvailable ? 'opacity-50' : ''
                      }`}
                    >
                      {/* Checkbox */}
                      <button
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => toggleItemSelection(reorderKey(item))}
                        className={`mt-1 w-5 h-5 rounded-lg flex items-center justify-center border transition-all ${
                          isSelected && isAvailable
                            ? 'bg-red-600 border-red-600 text-white shadow-2xs'
                            : 'bg-stone-50 border-stone-300 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </button>

                      {/* Image Thumbnail */}
                      <div className="w-12 h-12 rounded-xl bg-stone-100 border border-stone-200/70 overflow-hidden shrink-0 relative">
                        {item.currentProduct?.image ? (
                          <img
                            src={item.currentProduct.image}
                            alt={item.originalName}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-stone-300">
                            <ShoppingBag className="w-5 h-5" />
                          </div>
                        )}
                        {item.isDiscounted && (
                          <div className="absolute top-0 right-0 bg-red-600 text-white text-[8px] font-black px-1 rounded-bl-md">
                            %
                          </div>
                        )}
                      </div>

                      {/* Details */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-1">
                          <h4 className="text-xs font-bold text-stone-900 line-clamp-2">
                            {language === 'uz'
                              ? item.currentProduct?.name_uz || item.originalName
                              : item.currentProduct?.name_ru || item.originalName}
                            {item.variantName && <span className="block text-stone-600">{item.variantName}</span>}
                          </h4>
                          <span className="text-xs font-bold text-stone-900 whitespace-nowrap">
                            {formatMoney(itemTotal)}
                          </span>
                        </div>

                        {/* Price Breakdown */}
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px]">
                          <span className="text-stone-700 font-semibold">
                            {formatMoney(item.currentPrice)}
                          </span>

                          {item.hasPriceChanged && (
                            <span className="flex items-center gap-0.5 text-[10px] font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                              {item.priceDifference > 0 ? (
                                <TrendingUp className="w-3 h-3 text-amber-600" />
                              ) : (
                                <TrendingDown className="w-3 h-3 text-emerald-600" />
                              )}
                              <span>
                                {t('oldPriceLabel')}: {formatMoney(item.originalPrice)}
                              </span>
                            </span>
                          )}

                          {item.isDiscounted && (
                            <span className="text-[10px] font-bold text-red-600 bg-red-50 px-1.5 py-0.2 rounded border border-red-200">
                              {t('nowOnDiscount')}
                            </span>
                          )}
                        </div>

                        {/* Warnings / Stock status */}
                        <div className="mt-1">
                          {item.status === 'out_of_stock' && (
                            <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200 inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3" />
                              {t('outOfStockWarning')}
                            </span>
                          )}
                          {item.status === 'deleted' && (
                            <span className="text-[10px] font-bold text-stone-600 bg-stone-100 px-2 py-0.5 rounded-md border border-stone-200 inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3" />
                              {t('productDeleted')}
                            </span>
                          )}
                          {item.status === 'stock_limited' && (
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              {t('stockLimitedWarning')} (max {item.currentStock} {item.currentProduct?.unit || 'dona'})
                            </span>
                          )}
                        </div>

                        {/* Quantity Counter for Available Item */}
                        {isAvailable && isSelected && (
                          <div className="flex items-center justify-between mt-2 pt-1 border-t border-stone-100">
                            <span className="text-[10px] text-stone-500 font-medium">
                              Miqdor ({item.currentProduct?.unit || 'dona'}):
                            </span>
                            <div className="flex items-center gap-1.5 bg-stone-100 p-0.5 rounded-xl border border-stone-200">
                              <button
                                type="button"
                                onClick={() => handleQuantityChange(reorderKey(item), -1, item.currentStock)}
                                className="w-6 h-6 rounded-lg bg-white text-stone-700 hover:bg-stone-50 flex items-center justify-center shadow-2xs font-bold text-xs"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="text-xs font-bold text-stone-900 px-2 min-w-[20px] text-center">
                                {currentQty}
                              </span>
                              <button
                                type="button"
                                disabled={currentQty >= item.currentStock}
                                onClick={() => handleQuantityChange(reorderKey(item), 1, item.currentStock)}
                                className="w-6 h-6 rounded-lg bg-white text-stone-700 hover:bg-stone-50 flex items-center justify-center shadow-2xs font-bold text-xs disabled:opacity-30"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Modal Footer / Sticky Action */}
        {!loading && validation?.isEligible && (
          <div className="p-4 sm:p-5 border-t border-stone-100 bg-stone-50/90 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] text-stone-500 font-medium">
                  {selectedIds.length} {t('itemsWord')}
                </div>
                <div className="text-base font-black text-stone-900 font-heading">
                  {formatMoney(calculatedSubtotal)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2.5 bg-stone-200 hover:bg-stone-300 text-stone-700 text-xs font-bold rounded-xl transition-colors"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || executing}
                  onClick={handleExecuteReorder}
                  className="px-5 py-2.5 bg-red-600 hover:bg-red-700 disabled:bg-stone-300 text-white text-xs font-bold rounded-xl shadow-xs flex items-center gap-2 transition-all active:scale-95"
                >
                  {executing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>{t('reorderAdding')}</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      <span>{t('reorderRepeatOrder')}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
