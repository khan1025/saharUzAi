import React, { useState } from 'react';
import {
  Search,
  Barcode,
  RotateCcw,
  Banknote,
  CreditCard,
  Smartphone,
  Split,
  Plus,
  Minus,
  Trash2,
  Lock,
  Volume2,
  VolumeX,
  Receipt,
  User,
  Check,
  Camera,
  Package,
  LogOut,
  QrCode,
  Edit3,
} from 'lucide-react';
import { Product, Customer, PosShift } from '../../types';
import { PosCartLineItem } from './PosDesktopLayout';
import { SwipeToDelete } from '../common/SwipeToDelete';
import { isKgProduct, formatKgWeight } from '../../utils/kgPricing';
import { PosKgInlineQtyInput } from './PosKgPriceEditModal';

interface PosTabletLayoutProps {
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
}

export const PosTabletLayout: React.FC<PosTabletLayoutProps> = ({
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
  splitCash,
  splitCard,
  onSplitCashChange,
  onSplitCardChange,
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
}) => {
  const quickBanknotes = [10000, 20000, 50000, 100000, 200000];

  return (
    <div className="flex-1 flex flex-col bg-[#0F172A] text-slate-100 overflow-hidden select-none font-sans min-h-screen">
      {/* Tablet Header */}
      <header className="px-4 py-2.5 bg-[#0B1120] border-b border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <span className="font-heading font-black text-base tracking-tight text-white">SAHAR.UZ</span>
          <span className="bg-red-500/20 text-red-400 border border-red-500/30 text-[9px] font-bold px-1.5 py-0.5 rounded uppercase">
            TABLET POS
          </span>
          <span className="text-xs text-slate-400 ml-1">
            {registerId} • {cashierName}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {onSwitchCashier && (
            <button
              type="button"
              onClick={onSwitchCashier}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-400 border border-slate-700 text-xs font-semibold cursor-pointer flex items-center gap-1"
              title="Kassirni almashtirish"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kassir</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCameraScanner}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenReturnsModal}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
            title="Qaytarish"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          {onOpenWriteOffModal && (
            <button
              type="button"
              onClick={onOpenWriteOffModal}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
              title="Spisaniye"
            >
              <Trash2 className="w-4 h-4 text-orange-400" />
            </button>
          )}
          {activeShift ? (
            <button
              type="button"
              onClick={onCloseShiftModal}
              className="px-3 py-1.5 rounded-xl bg-red-600/90 text-white text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Z-Hisobot</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenShiftModal}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5"
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Smena ochish</span>
            </button>
          )}
          {pinProtectionEnabled && (
            <button
              type="button"
              onClick={onLockScreen}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* 50/50 Split Content */}
      <div className="flex-1 grid grid-cols-2 overflow-hidden">
        {/* Left Side: Catalog Matrix */}
        <div className="flex flex-col border-r border-slate-800 bg-[#0F172A] overflow-hidden">
          {/* Search bar */}
          <div className="p-3 bg-slate-900 border-b border-slate-800 space-y-2">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Tovar qidirish..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-hidden focus:border-red-500"
              />
            </div>

            {/* Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => onSelectCategory('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                  selectedCategory === 'ALL'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                Barchasi
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                    selectedCategory === cat.id
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {cat.name_uz || cat.name}
                </button>
              ))}
            </div>
          </div>

          {/* Product Cards */}
          <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 lg:grid-cols-3 gap-2.5">
            {products.map((p) => {
              const inCart = cart.find((it) => it.product.id === p.id);
              const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
              const isKg = isKgProduct(p);
              return (
                <div
                  key={p.id}
                  onClick={() => onAddToCart(p)}
                  className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between active:scale-95 ${
                    inCart
                      ? 'bg-red-500/10 border-red-500/80 shadow-md'
                      : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex justify-between items-start gap-1 mb-2">
                    <span className="text-[10px] font-mono text-slate-400 font-bold">
                      {stock} {p.unit || 'dona'}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {isKg && canEditKgPrice && onOpenKgPriceModal && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenKgPriceModal(p, inCart);
                          }}
                          className="w-6 h-6 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/35 flex items-center justify-center cursor-pointer"
                          title="KG narx / og‘irlikni tahrirlash"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      )}
                      {inCart && (
                        <span className="px-1.5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center font-bold font-mono text-[10px]">
                          {isKg ? `${formatKgWeight(inCart.quantity)} kg` : inCart.quantity}
                        </span>
                      )}
                    </div>
                  </div>
                  <h4 className="text-xs font-bold text-white line-clamp-2 mb-2">
                    {p.name_uz || p.name}
                  </h4>
                  <div className="pt-2 border-t border-slate-800 flex justify-between items-baseline">
                    <span className="text-xs font-black text-emerald-400 font-mono">
                      {(inCart && isKg ? inCart.unitPrice : p.price).toLocaleString()}
                    </span>
                    <span className="text-[10px] text-slate-400">{p.unit || 'dona'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Side: Live Cart & Touch Tender */}
        <div className="flex flex-col bg-[#0B1120] overflow-hidden">
          {/* Customer Bar */}
          <div className="p-3 bg-slate-900 border-b border-slate-800">
            {matchedCustomer ? (
              <div className="p-2 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-white block">{matchedCustomer.name}</span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Balans: <b className="text-emerald-400">{customerBalance.toLocaleString()}</b> ball
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onToggleUseCashback}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                      useCashback ? 'bg-amber-400 text-black border-amber-400' : 'bg-slate-700 text-white'
                    }`}
                  >
                    {useCashback ? 'Ishlatilmoqda' : 'Sarflash'}
                  </button>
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
                  className="flex-1 bg-slate-950 border border-slate-700 focus:border-red-500 focus:outline-hidden rounded-xl px-3 py-1.5 text-xs font-medium text-white caret-white placeholder-[#94A3B8] transition-colors"
                />
                <button
                  type="button"
                  onClick={onSearchCustomer}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                  title="Loyalty Card QR Skaner"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>QR</span>
                </button>
                <button
                  type="button"
                  onClick={onSearchCustomer}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white transition-all cursor-pointer"
                >
                  Qidirish
                </button>
              </div>
            )}
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {cart.map((item) => {
              const isKg = isKgProduct(item.product);
              return (
              <SwipeToDelete
                key={item.product.id}
                itemId={item.product.id}
                scope="pos-tablet-cart"
                deleteLabel="O‘chirish"
                successMessage={`${item.product.name_uz || item.product.name || 'Mahsulot'} savatdan o‘chirildi`}
                roundedClassName="rounded-xl"
                onDelete={() => {
                  onRemoveFromCart(item.product.id);
                }}
                onUndo={() => {
                  onAddToCart(item.product, item.quantity);
                }}
              >
              <div
                className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <h5 className="text-xs font-bold text-white truncate">
                      {item.product.name_uz || item.product.name}
                    </h5>
                    {isKg && (
                      <span className="px-1 rounded bg-amber-500/20 text-amber-300 font-mono text-[9px] font-bold">
                        KG
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {isKg
                      ? `${item.unitPrice.toLocaleString()} so‘m/kg × ${formatKgWeight(item.quantity)} kg`
                      : `${item.unitPrice.toLocaleString()} so‘m × ${item.quantity}`}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {isKg && canEditKgPrice && onOpenKgPriceModal && (
                    <button
                      type="button"
                      onClick={() => onOpenKgPriceModal(item.product, item)}
                      className="w-8 h-8 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/35 flex items-center justify-center cursor-pointer"
                      title="KG narx / og‘irlikni tahrirlash"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const step = isKg ? 0.1 : 1;
                      onUpdateCartQty(item.product.id, Math.max(step, Number((item.quantity - step).toFixed(3))));
                    }}
                    className="w-8 h-8 rounded-lg bg-slate-800 text-white flex items-center justify-center font-bold"
                  >
                    -
                  </button>
                  {isKg ? (
                    <PosKgInlineQtyInput
                      quantity={item.quantity}
                      onCommit={(val) => onUpdateCartQty(item.product.id, val)}
                      className="w-16 text-center font-mono font-bold text-xs bg-slate-950 border border-slate-700 rounded-lg py-1.5 text-white caret-white focus:outline-hidden focus:border-red-500"
                    />
                  ) : (
                    <span className="w-10 text-center font-mono font-bold text-xs text-white">
                      {item.quantity}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const step = isKg ? 0.1 : 1;
                      onUpdateCartQty(item.product.id, Number((item.quantity + step).toFixed(3)));
                    }}
                    className="w-8 h-8 rounded-lg bg-slate-800 text-white flex items-center justify-center font-bold"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveFromCart(item.product.id)}
                    className="w-8 h-8 rounded-lg bg-rose-500/10 text-rose-400 flex items-center justify-center ml-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="w-16 text-right font-mono font-bold text-xs text-emerald-400 shrink-0">
                  {item.total.toLocaleString()}
                </div>
              </div>
              </SwipeToDelete>
              );
            })}
          </div>

          {/* Touch Tender & Checkout */}
          <div className="p-4 bg-slate-950 border-t border-slate-800 space-y-3">
            <div className="flex justify-between items-baseline">
              <span className="text-xs font-bold uppercase text-slate-400">Jami To‘lov:</span>
              <span className="text-xl font-black text-emerald-400 font-mono">
                {payableAmount.toLocaleString()} so‘m
              </span>
            </div>

            {/* Payment buttons */}
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800">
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

            {/* Cash bills */}
            {paymentMethod === 'CASH' && (
              <div className="grid grid-cols-5 gap-1">
                {quickBanknotes.map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => onCashTenderedChange(b)}
                    className="py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[10px] font-mono font-bold text-slate-300"
                  >
                    {(b / 1000).toLocaleString()}k
                  </button>
                ))}
              </div>
            )}

            {/* Big Checkout Button */}
            <button
              type="button"
              onClick={onProcessCheckout}
              disabled={isSubmitting || cart.length === 0}
              className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-98 text-white font-black text-sm shadow-xl flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <Check className="w-5 h-5" />
              <span>TO‘LOVNI QABUL QILISH</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
