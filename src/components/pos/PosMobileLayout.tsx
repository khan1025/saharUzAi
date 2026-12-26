import React, { useState } from 'react';
import {
  Search,
  Camera,
  Barcode,
  ShoppingBag,
  RotateCcw,
  Banknote,
  CreditCard,
  Smartphone,
  Split,
  Plus,
  Minus,
  Trash2,
  Lock,
  Receipt,
  User,
  Check,
  ChevronUp,
  ChevronDown,
  X,
  LogOut,
  QrCode,
  Edit3,
} from 'lucide-react';
import { Product, Customer, PosShift } from '../../types';
import { PosCartLineItem } from './PosDesktopLayout';
import { SwipeToDelete } from '../common/SwipeToDelete';
import { isKgProduct, formatKgWeight } from '../../utils/kgPricing';
import { PosKgInlineQtyInput } from './PosKgPriceEditModal';

interface PosMobileLayoutProps {
  products: Product[];
  categories: any[];
  cart: PosCartLineItem[];
  selectedCategory: string;
  onSelectCategory: (catId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onAddToCart: (product: Product, quantity?: number) => void;
  onUpdateCartQty: (productId: string, newQty: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onClearCart: () => void;

  customerPhone: string;
  onCustomerPhoneChange: (phone: string) => void;
  onSearchCustomer: () => void;
  matchedCustomer: Customer | null;
  customerBalance: number;
  customerTier: string;
  useCashback: boolean;
  onToggleUseCashback: () => void;
  onClearCustomer: () => void;

  paymentMethod: 'CASH' | 'CARD' | 'CLICK' | 'PAYME' | 'SPLIT';
  onSelectPaymentMethod: (m: 'CASH' | 'CARD' | 'CLICK' | 'PAYME' | 'SPLIT') => void;
  cashTendered: number | '';
  onCashTenderedChange: (val: number | '') => void;
  splitCash: number | '';
  splitCard: number | '';
  onSplitCashChange: (val: number | '') => void;
  onSplitCardChange: (val: number | '') => void;
  subtotal: number;
  cartDiscount: number;
  cashbackRedeemed: number;
  payableAmount: number;
  changeDue: number;
  isSubmitting: boolean;
  onProcessCheckout: () => void;

  activeShift: PosShift | null;
  cashierName: string;
  branchName: string;
  registerId: string;
  onOpenShiftModal: () => void;
  onCloseShiftModal: () => void;
  onOpenCashMovementModal: () => void;
  onOpenReturnsModal: () => void;
  onOpenWriteOffModal?: () => void;
  onLockScreen: () => void;
  pinProtectionEnabled?: boolean;
  onOpenCameraScanner: () => void;
  onSwitchCashier?: () => void;
  canEditKgPrice?: boolean;
  onOpenKgPriceModal?: (product: Product, existingItem?: PosCartLineItem) => void;
  posActiveTerminals?: Array<{
    configuration_id: string;
    provider_id: string;
    provider_name: string;
    payment_methods: string[];
    terminal_id?: string;
    maturity: string;
  }>;
  selectedCardBrand?: 'UZCARD' | 'HUMO' | 'CARD';
  onSelectCardBrand?: (brand: 'UZCARD' | 'HUMO' | 'CARD') => void;
  pendingTerminalTx?: { transaction_id: string; status: string; amount: number } | null;
  onCheckPendingTerminalStatus?: () => void;
  pendingFiscalTx?: { id: string; status: string } | null;
  onRetryPendingFiscal?: () => void;
}

export const PosMobileLayout: React.FC<PosMobileLayoutProps> = ({
  products,
  categories,
  cart,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onAddToCart,
  onUpdateCartQty,
  onRemoveFromCart,
  onClearCart,

  customerPhone,
  onCustomerPhoneChange,
  onSearchCustomer,
  matchedCustomer,
  customerBalance,
  customerTier,
  useCashback,
  onToggleUseCashback,
  onClearCustomer,

  paymentMethod,
  onSelectPaymentMethod,
  cashTendered,
  onCashTenderedChange,
  subtotal,
  cartDiscount,
  cashbackRedeemed,
  payableAmount,
  changeDue,
  isSubmitting,
  onProcessCheckout,

  activeShift,
  cashierName,
  branchName,
  registerId,
  onOpenShiftModal,
  onCloseShiftModal,
  onOpenCashMovementModal,
  onOpenReturnsModal,
  onOpenWriteOffModal,
  onLockScreen,
  pinProtectionEnabled = true,
  onOpenCameraScanner,
  onSwitchCashier,
  canEditKgPrice = false,
  onOpenKgPriceModal,
  posActiveTerminals = [],
  selectedCardBrand = 'CARD',
  onSelectCardBrand,
  pendingTerminalTx,
  onCheckPendingTerminalStatus,
  pendingFiscalTx,
  onRetryPendingFiscal,
}) => {
  const [isCartSheetOpen, setIsCartSheetOpen] = useState(false);
  const quickBanknotes = [10000, 20000, 50000, 100000, 200000];

  return (
    <div className="flex-1 flex flex-col bg-[#0F172A] text-slate-100 select-none font-sans min-h-screen pb-20">
      {/* Top Mobile Header */}
      <header className="px-3 py-2.5 bg-[#0B1120] border-b border-slate-800 flex items-center justify-between sticky top-0 z-30">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-heading font-black text-sm tracking-tight text-white">SAHAR.UZ</span>
            <span className="bg-red-500/20 text-red-400 text-[9px] font-bold px-1.5 py-0.2 rounded">
              POS
            </span>
          </div>
          <span className="text-[11px] text-slate-400 block truncate">
            {registerId} • {cashierName}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {onSwitchCashier && (
            <button
              type="button"
              onClick={onSwitchCashier}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-red-400 border border-slate-700 cursor-pointer"
              title="Kassirni almashtirish"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}

          {/* Returns & Write-off */}
          <button
            type="button"
            onClick={onOpenReturnsModal}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
            title="Qaytarish"
          >
            <RotateCcw className="w-4 h-4 text-rose-400" />
          </button>
          {onOpenWriteOffModal && (
            <button
              type="button"
              onClick={onOpenWriteOffModal}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
              title="Spisaniye"
            >
              <Trash2 className="w-4 h-4 text-orange-400" />
            </button>
          )}

          {/* Big Camera Scanner Button */}
          <button
            type="button"
            onClick={onOpenCameraScanner}
            className="px-2.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-1 shadow-md shadow-red-600/30 cursor-pointer active:scale-95"
          >
            <Camera className="w-4 h-4" />
            <span className="hidden xs:inline">Skaner</span>
          </button>

          {activeShift ? (
            <button
              type="button"
              onClick={onCloseShiftModal}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
              title="Z-Hisobot"
            >
              <Receipt className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenShiftModal}
              className="p-2 rounded-xl bg-emerald-600 text-white cursor-pointer"
              title="Smena ochish"
            >
              <Banknote className="w-4 h-4" />
            </button>
          )}

          {pinProtectionEnabled && (
            <button
              type="button"
              onClick={onLockScreen}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Search and Category Pills */}
      <div className="p-3 bg-slate-900/90 border-b border-slate-800 space-y-2 sticky top-[57px] z-20 backdrop-blur-md">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tovar qidirish..."
            className="w-full bg-slate-950 border border-slate-700 focus:border-red-500 focus:outline-hidden rounded-xl pl-9 pr-3 py-2 text-xs font-medium text-white caret-white placeholder-[#94A3B8] transition-colors"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onSelectCategory('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
              selectedCategory === 'ALL'
                ? 'bg-red-600 text-white'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            Barchasi
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectCategory(c.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
                selectedCategory === c.id
                  ? 'bg-red-600 text-white'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {c.name_uz || c.name}
            </button>
          ))}
        </div>
      </div>

      {/* Product List */}
      <div className="p-3 space-y-2 pb-36">
        {products.map((p) => {
          const inCart = cart.find((it) => it.product.id === p.id);
          const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
          const isKg = isKgProduct(p);
          return (
            <div
              key={p.id}
              onClick={() => onAddToCart(p)}
              className={`p-3 rounded-2xl border flex items-center justify-between gap-2.5 active:scale-[0.99] transition-all cursor-pointer ${
                inCart
                  ? 'bg-red-500/10 border-red-500/80'
                  : 'bg-slate-900 border-slate-800'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-white truncate">{p.name_uz || p.name}</h4>
                  {isKg && (
                    <span className="px-1 rounded bg-amber-500/20 text-amber-300 font-mono text-[9px] font-bold shrink-0">
                      KG
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono mt-0.5 flex-wrap">
                  <span className="font-bold text-emerald-400">
                    {(inCart && isKg ? inCart.unitPrice : p.price).toLocaleString()} so‘m{isKg ? '/kg' : ''}
                  </span>
                  <span>•</span>
                  <span>
                    Qoldiq: {stock} {p.unit || 'dona'}
                  </span>
                  {inCart && isKg && (
                    <span className="text-amber-300 font-bold">
                      • Jami: {inCart.total.toLocaleString()} so‘m
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                {isKg && canEditKgPrice && onOpenKgPriceModal && (
                  <button
                    type="button"
                    onClick={() => onOpenKgPriceModal(p, inCart)}
                    className="w-8 h-8 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/35 flex items-center justify-center cursor-pointer"
                    title="KG narx / og‘irlikni tahrirlash"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                )}

                {inCart ? (
                  <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        const step = isKg ? 0.1 : 1;
                        onUpdateCartQty(p.id, Math.max(0, Number((inCart.quantity - step).toFixed(3))));
                      }}
                      className="w-7 h-7 rounded-lg bg-slate-700 text-white flex items-center justify-center font-bold text-xs"
                    >
                      -
                    </button>
                    <span className="min-w-8 px-1 text-center font-bold font-mono text-xs text-white">
                      {isKg ? formatKgWeight(inCart.quantity) : inCart.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const step = isKg ? 0.1 : 1;
                        onUpdateCartQty(p.id, Number((inCart.quantity + step).toFixed(3)));
                      }}
                      className="w-7 h-7 rounded-lg bg-red-600 text-white flex items-center justify-center font-bold text-xs"
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onAddToCart(p)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 text-xs font-bold text-white border border-slate-700 shrink-0"
                  >
                    Qo‘shish
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Sticky Bottom Cart Bar */}
      {cart.length > 0 && (
        <div className="fixed bottom-16 inset-x-0 z-40 bg-slate-950 border-t border-slate-800 p-3 shadow-2xl flex items-center justify-between">
          <div
            onClick={() => setIsCartSheetOpen(true)}
            className="flex items-center gap-2 cursor-pointer min-w-0"
          >
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center font-bold text-sm shadow-md">
              {cart.length}
            </div>
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-bold block">Jami summa:</span>
              <span className="text-base font-black text-emerald-400 font-mono">
                {payableAmount.toLocaleString()} so‘m
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsCartSheetOpen(true)}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-black shadow-lg shadow-emerald-600/30 flex items-center gap-1.5 cursor-pointer"
          >
            <span>TO‘LOVGA O‘TISH</span>
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Full-Screen Cart & Checkout Sliding Sheet */}
      {isCartSheetOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col justify-end">
          <div className="w-full bg-slate-900 border-t border-slate-800 rounded-t-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200">
            {/* Sheet Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-red-500" />
                <h3 className="font-bold text-sm text-white">Savatcha ({cart.length} ta tovar)</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCartSheetOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Customer Loyalty Bar */}
            <div className="p-3 bg-slate-950/80 border-b border-slate-800">
              {matchedCustomer ? (
                <div className="p-2 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="truncate">
                      <span className="font-bold text-white block truncate">{matchedCustomer.name}</span>
                      <span className="text-[10px] text-slate-400">
                        Balans: <b className="text-emerald-400">{customerBalance.toLocaleString()}</b> ball
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {customerBalance > 0 && (
                      <button
                        type="button"
                        onClick={onToggleUseCashback}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                          useCashback
                            ? 'bg-amber-400 text-slate-950 border-amber-400'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {useCashback ? 'Ishlatilmoqda' : 'Sarflash'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onClearCustomer}
                      className="p-1 text-slate-400 hover:text-white"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => onCustomerPhoneChange(e.target.value)}
                    placeholder="Mijoz telefoni (+998...)"
                    className="flex-1 bg-slate-900 border border-slate-700 focus:border-red-500 focus:outline-hidden rounded-xl px-2.5 py-1.5 text-xs font-medium text-white caret-white placeholder-[#94A3B8] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={onSearchCustomer}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-bold flex items-center gap-1"
                    title="Loyalty QR"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSearchCustomer}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-800 text-xs font-bold text-white"
                  >
                    Qidirish
                  </button>
                </div>
              )}
            </div>

            {/* Cart Items List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2 max-h-56">
              {cart.map((item) => {
                const isKg = isKgProduct(item.product);
                return (
                <SwipeToDelete
                  key={item.product.id}
                  itemId={item.product.id}
                  scope="pos-mobile-cart"
                  roundedClassName="rounded-xl"
                  deleteLabel="O‘chirish"
                  successMessage={`${item.product.name_uz || item.product.name} olib tashlandi`}
                  onDelete={() => {
                    onRemoveFromCart(item.product.id);
                  }}
                  onUndo={() => {
                    onAddToCart(item.product, item.quantity);
                  }}
                >
                  <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <div className="truncate flex-1 pr-1">
                      <span className="text-white font-bold block truncate">
                        {item.product.name_uz || item.product.name}
                      </span>
                      <span className="text-slate-400 font-mono text-[10px]">
                        {isKg
                          ? `${formatKgWeight(item.quantity)} kg × ${item.unitPrice.toLocaleString()} = ${item.total.toLocaleString()} so‘m`
                          : `${item.quantity} × ${item.unitPrice.toLocaleString()} so‘m`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isKg && canEditKgPrice && onOpenKgPriceModal && (
                        <button
                          type="button"
                          onClick={() => onOpenKgPriceModal(item.product, item)}
                          className="w-6 h-6 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 flex items-center justify-center cursor-pointer"
                          title="KG narx / og‘irlikni tahrirlash"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const step = isKg ? 0.1 : 1;
                          onUpdateCartQty(item.product.id, Math.max(0, Number((item.quantity - step).toFixed(3))));
                        }}
                        className="w-6 h-6 rounded bg-slate-800 text-white flex items-center justify-center font-bold"
                      >
                        -
                      </button>
                      {isKg ? (
                        <PosKgInlineQtyInput
                          quantity={item.quantity}
                          onCommit={(val) => onUpdateCartQty(item.product.id, val)}
                          className="w-16 text-center font-bold font-mono text-[11px] bg-slate-900 border border-slate-700 rounded py-0.5 text-white caret-white focus:outline-hidden focus:border-red-500"
                        />
                      ) : (
                        <span className="w-8 text-center font-bold font-mono">{item.quantity}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const step = isKg ? 0.1 : 1;
                          onUpdateCartQty(item.product.id, Number((item.quantity + step).toFixed(3)));
                        }}
                        className="w-6 h-6 rounded bg-slate-800 text-white flex items-center justify-center font-bold"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveFromCart(item.product.id)}
                        className="w-6 h-6 rounded bg-rose-500/10 text-rose-400 flex items-center justify-center ml-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </SwipeToDelete>
                );
              })}
            </div>

            {/* Payment Options */}
            <div className="p-4 bg-slate-950 border-t border-slate-800 space-y-3">
              <div className="flex justify-between items-baseline text-sm font-bold">
                <span className="text-slate-400">Jami to‘lov:</span>
                <span className="text-xl font-black text-emerald-400 font-mono">
                  {payableAmount.toLocaleString()} so‘m
                </span>
              </div>

              {/* Payment Method Switcher */}
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-900 rounded-xl">
                <button
                  type="button"
                  onClick={() => onSelectPaymentMethod('CASH')}
                  className={`py-2 rounded-lg text-xs font-bold ${
                    paymentMethod === 'CASH' ? 'bg-red-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Naqd
                </button>
                <button
                  type="button"
                  onClick={() => onSelectPaymentMethod('CARD')}
                  className={`py-2 rounded-lg text-xs font-bold ${
                    paymentMethod === 'CARD' ? 'bg-red-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Karta
                </button>
                <button
                  type="button"
                  onClick={() => onSelectPaymentMethod('CLICK')}
                  className={`py-2 rounded-lg text-xs font-bold ${
                    paymentMethod === 'CLICK' ? 'bg-red-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Click
                </button>
                <button
                  type="button"
                  onClick={() => onSelectPaymentMethod('SPLIT')}
                  className={`py-2 rounded-lg text-xs font-bold ${
                    paymentMethod === 'SPLIT' ? 'bg-red-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Aralash
                </button>
              </div>

              {/* Cash Presets */}
              {paymentMethod === 'CASH' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-5 gap-1">
                    {quickBanknotes.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => onCashTenderedChange(b)}
                        className="py-1 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono font-bold"
                      >
                        {(b / 1000).toLocaleString()}k
                      </button>
                    ))}
                  </div>

                  <div className="flex justify-between text-xs font-bold p-2 rounded-xl bg-slate-900">
                    <span className="text-slate-400">Qaytim:</span>
                    <span className="text-emerald-400 font-mono font-black">
                      {changeDue >= 0 ? `${changeDue.toLocaleString()} so‘m` : 'Yetarli emas'}
                    </span>
                  </div>
                </div>
              )}

              {/* Card Brand / Auto Terminal Selector */}
              {paymentMethod === 'CARD' && onSelectCardBrand && (
                <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400 font-bold">Bank terminali turi</span>
                    {posActiveTerminals.length > 0 && (
                      <span className="text-emerald-400 font-mono text-[10px]">
                        {posActiveTerminals[0].provider_name}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['UZCARD', 'HUMO', 'CARD'] as const).map((brand) => (
                      <button
                        key={brand}
                        type="button"
                        onClick={() => onSelectCardBrand(brand)}
                        className={`py-1.5 rounded-lg text-[11px] font-bold border ${
                          selectedCardBrand === brand
                            ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                        }`}
                      >
                        {brand}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {pendingTerminalTx && onCheckPendingTerminalStatus && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-1.5">
                  <div className="text-[11px] font-bold text-amber-300">
                    Terminal javobi kechikdi ({pendingTerminalTx.amount.toLocaleString()} so‘m)
                  </div>
                  <button
                    type="button"
                    onClick={onCheckPendingTerminalStatus}
                    className="w-full py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-black"
                  >
                    Holatni tekshirish (Status Check)
                  </button>
                </div>
              )}

              {pendingFiscalTx && onRetryPendingFiscal && (
                <div className="p-2.5 rounded-xl bg-orange-500/10 border border-orange-500/40 space-y-1.5">
                  <div className="text-[11px] font-bold text-orange-300">
                    To‘lov PAID, fiskal chek navbatda ({pendingFiscalTx.status})
                  </div>
                  <button
                    type="button"
                    onClick={onRetryPendingFiscal}
                    className="w-full py-1.5 rounded-lg bg-orange-500 text-white text-xs font-black"
                  >
                    Fiskal chekni qayta yuborish
                  </button>
                </div>
              )}

              {/* Checkout Button */}
              <button
                type="button"
                onClick={() => {
                  setIsCartSheetOpen(false);
                  onProcessCheckout();
                }}
                disabled={isSubmitting || cart.length === 0}
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-98 text-white font-black text-sm shadow-xl flex items-center justify-center gap-2"
              >
                <Check className="w-5 h-5" />
                <span>TO‘LOVNI QABUL QILISH</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
