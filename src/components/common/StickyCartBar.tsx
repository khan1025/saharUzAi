import React from 'react';
import { useApp } from '../../context/AppContext';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import { ShoppingBag, ArrowRight, Sparkles } from 'lucide-react';

export const StickyCartBar: React.FC = () => {
  const { cartItemsCount, subtotal, formatMoney, navigate, currentScreen, t } = useApp();
  const { isKeyboardOpen } = useVisualViewport();

  // Hide on checkout, cart, address_manager, order_confirmation, admin_engine, pos, or when keyboard is open
  const hiddenScreens = ['cart', 'checkout', 'address_manager', 'order_confirmation', 'admin_engine', 'courier', 'cashier', 'pos', 'pos_login'];
  if (cartItemsCount === 0 || hiddenScreens.includes(currentScreen) || isKeyboardOpen) {
    return null;
  }

  return (
    <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom,16px)+10px)] left-0 right-0 z-[35] px-3.5 pointer-events-none">
      <div className="max-w-md mx-auto pointer-events-auto">
        <div
          id="sticky-cart-action-bar"
          onClick={() => navigate('cart')}
          className="w-full bg-red-600 hover:bg-red-700 active:scale-[0.99] text-white p-2.5 sm:p-3 rounded-2xl sm:rounded-3xl shadow-xl shadow-red-600/35 flex items-center justify-between transition-all duration-200 border border-red-500/40 cursor-pointer group select-none"
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="relative w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5 text-white" />
              <span className="absolute -top-1 -right-1 bg-white text-red-600 text-[10px] font-black min-w-4 h-4 px-1 rounded-full flex items-center justify-center shadow-xs tabular-nums">
                {cartItemsCount}
              </span>
            </div>
            <div className="text-left min-w-0">
              <div className="text-xs font-semibold text-red-100 truncate tabular-nums">
                {cartItemsCount} ta mahsulot
              </div>
              <div className="text-sm sm:text-base font-extrabold font-heading tracking-tight text-white truncate tabular-nums">
                {formatMoney(subtotal)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate('cart');
            }}
            className="flex items-center gap-1 bg-white text-red-600 hover:bg-red-50 px-3.5 py-2 rounded-xl sm:rounded-2xl font-black text-xs shadow-md transition-all active:scale-95 shrink-0"
          >
            <span>Savatni ko‘rish</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
