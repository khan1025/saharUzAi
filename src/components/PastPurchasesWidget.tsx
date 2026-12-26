import React, { useState, useEffect } from 'react';
import {
  RotateCcw,
  ShoppingBag,
  ArrowRight,
  Sparkles,
  ChevronRight,
  PackageCheck,
  Clock,
  Plus,
  Check,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Order, ReorderValidationResponse } from '../types';
import { reorderService } from '../services/reorderService';

interface PastPurchasesWidgetProps {
  onOpenReorderModal: (orderId: string) => void;
  compact?: boolean;
  className?: string;
}

export const PastPurchasesWidget: React.FC<PastPurchasesWidgetProps> = ({
  onOpenReorderModal,
  compact = false,
  className = '',
}) => {
  const {
    t,
    formatMoney,
    language,
    customer,
    orders,
    cart,
    showToast,
    refreshCart,
  } = useApp();

  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [quickAdding, setQuickAdding] = useState<boolean>(false);
  const [itemCount, setItemCount] = useState<number>(0);

  useEffect(() => {
    // Find the latest completed/delivered order
    const delivered = orders.find((o) => o.status === 'Yetkazildi');
    if (delivered) {
      setLastOrder(delivered);
      setItemCount(delivered.items?.length || 0);
    } else {
      const fallback = reorderService.getLastDeliveredOrder(customer.id);
      if (fallback) {
        setLastOrder(fallback);
        setItemCount(fallback.items?.length || 0);
      } else {
        setLastOrder(null);
      }
    }
  }, [orders, customer.id]);

  if (!lastOrder || !lastOrder.items || lastOrder.items.length === 0) {
    return null;
  }

  const handleQuickReorderAll = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setQuickAdding(true);
    try {
      const result = await reorderService.executeReorder({
        orderId: lastOrder.id,
        customerId: customer.id,
        mode: 'merge',
      });

      if (result.success) {
        showToast(
          t('reorderSuccessToast', { added: result.addedCount }),
          'success'
        );
        refreshCart();
      } else {
        // If validation needed review, open modal instead
        onOpenReorderModal(lastOrder.id);
      }
    } catch {
      onOpenReorderModal(lastOrder.id);
    } finally {
      setQuickAdding(false);
    }
  };

  const previewItems = lastOrder.items.slice(0, 4);
  const remainingCount = (lastOrder.items.length || 0) - previewItems.length;

  return (
    <div
      className={`bg-linear-to-br from-amber-500/10 via-white to-red-500/10 rounded-2xl border border-amber-200/80 shadow-2xs overflow-hidden ${className}`}
    >
      <div className="p-4 space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-xs font-bold text-stone-900 font-heading">
                  {t('pastPurchasesTitle')}
                </h3>
                <span className="text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded-full">
                  #{lastOrder.order_number || lastOrder.orderNumber || 'SU'}
                </span>
              </div>
              <p className="text-[10px] text-stone-500 font-medium">
                {t('pastPurchasesSubtitle')}
              </p>
            </div>
          </div>

          <button
            onClick={() => onOpenReorderModal(lastOrder.id)}
            className="text-[11px] font-bold text-amber-700 hover:text-amber-800 flex items-center gap-0.5"
          >
            <span>{t('orderDetails')}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Product Items Mini-List */}
        <div className="bg-white/80 rounded-xl p-2.5 border border-amber-100/60 divide-y divide-stone-100 space-y-1.5">
          {previewItems.map((item, idx) => (
            <div
              key={item.id || idx}
              className="flex items-center justify-between text-xs pt-1.5 first:pt-0"
            >
              <div className="flex items-center gap-2 min-w-0 pr-2">
                <span className="w-4 h-4 rounded-md bg-stone-100 text-[10px] font-bold text-stone-600 flex items-center justify-center shrink-0">
                  {item.quantity}×
                </span>
                <span className="font-semibold text-stone-800 truncate text-[11px]">
                  {language === 'uz' ? item.product_name_snapshot || item.nameUz : item.product_name_ru_snapshot || item.nameRu}
                </span>
              </div>
              <span className="text-[11px] font-bold text-stone-900 whitespace-nowrap">
                {formatMoney(item.subtotal || item.total || 0)}
              </span>
            </div>
          ))}

          {remainingCount > 0 && (
            <div className="pt-1.5 text-[10px] text-stone-400 font-semibold text-center">
              + yana {remainingCount} ta mahsulot
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 pt-1">
          <button
            onClick={() => onOpenReorderModal(lastOrder.id)}
            className="flex-1 py-2.5 px-3 bg-stone-900 hover:bg-black active:scale-98 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>{t('reorderRepeatOrder')}</span>
          </button>

          <button
            onClick={handleQuickReorderAll}
            disabled={quickAdding}
            className="py-2.5 px-3 bg-amber-500 hover:bg-amber-600 active:scale-98 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all"
            title={t('reorderQuickAddAll')}
          >
            {quickAdding ? (
              <RotateCcw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShoppingBag className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">{t('reorderQuickAddAll')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
