import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Search,
  Barcode,
  RotateCcw,
  Banknote,
  CreditCard,
  Smartphone,
  Coins,
  Split,
  Plus,
  Minus,
  Trash2,
  Lock,
  Volume2,
  VolumeX,
  Printer,
  Receipt,
  User,
  ShieldCheck,
  Check,
  AlertCircle,
  Package,
  ChevronRight,
  Maximize2,
  Minimize2,
  Camera,
  Layers,
  Sparkles,
  HelpCircle,
  LogOut,
  Percent,
  Scale,
  Edit3,
  X,
  QrCode,
} from 'lucide-react';
import { Product, Customer, PosShift } from '../../types';
import { posAudio } from './posAudio';
import { SwipeToDelete } from '../common/SwipeToDelete';
import { isKgProduct, formatKgWeight } from '../../utils/kgPricing';
import { PosKgInlineQtyInput } from './PosKgPriceEditModal';

export interface PosCartLineItem {
  product: Product;
  quantity: number;
  unitPrice: number;
  originalUnitPrice?: number;
  customUnitPrice?: number;
  calculatedTotal?: number;
  manualFinalTotal?: number;
  isManualTotal?: boolean;
  isPriceModified?: boolean;
  priceModifiedAt?: string;
  priceChangeReason?: string;
  total: number;
  discount: number;
  isCustom?: boolean;
}

interface PosDesktopLayoutProps {
  products: Product[];
  categories: any[];
  cart: PosCartLineItem[];
  selectedCategory: string;
  onSelectCategory: (catId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  barcodeInput: string;
  onBarcodeInput: (code: string) => void;
  onBarcodeSubmit: (code: string) => void;
  onAddToCart: (product: Product, quantity?: number) => void;
  onUpdateCartQty: (productId: string, newQty: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onClearCart: () => void;

  // Customer & Loyalty
  customerPhone: string;
  onCustomerPhoneChange: (phone: string) => void;
  onSearchCustomer: () => void;
  matchedCustomer: Customer | null;
  customerBalance: number;
  customerTier: string;
  useCashback: boolean;
  onToggleUseCashback: () => void;
  onClearCustomer: () => void;

  // Tender & Checkout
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
  cashbackEarned: number;
  isSubmitting: boolean;
  onProcessCheckout: () => void;

  // Shift & Actions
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
  soundEnabled: boolean;
  onToggleSound: () => void;
  onSwitchCashier?: () => void;
  onUpdateCartDiscount?: (productId: string, discount: number) => void;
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

export const PosDesktopLayout: React.FC<PosDesktopLayoutProps> = ({
  products,
  categories,
  cart,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  barcodeInput,
  onBarcodeInput,
  onBarcodeSubmit,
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
  cashbackEarned,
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
  soundEnabled,
  onToggleSound,
  onSwitchCashier,
  onUpdateCartDiscount,
  canEditKgPrice = false,
  onOpenKgPriceModal,
  posActiveTerminals = [],
  selectedCardBrand = 'UZCARD',
  onSelectCardBrand,
  pendingTerminalTx = null,
  onCheckPendingTerminalStatus,
  pendingFiscalTx = null,
  onRetryPendingFiscal,
}) => {
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const [showClearCartConfirm, setShowClearCartConfirm] = useState(false);
  const [discountModalItem, setDiscountModalItem] = useState<{ id: string; name: string; current: number; price: number } | null>(null);
  const [customDiscountValue, setCustomDiscountValue] = useState<string>('');

  // Auto-focus barcode input
  useEffect(() => {
    barcodeInputRef.current?.focus();
  }, []);

  const handleBarcodeFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (barcodeInput.trim()) {
      onBarcodeSubmit(barcodeInput.trim());
    }
  };

  const quickBanknotes = [10000, 20000, 50000, 100000, 200000];

  return (
    <div className="flex-1 flex flex-col bg-[#0F172A] text-slate-100 overflow-hidden select-none font-sans min-h-screen">
      {/* ======================================================== */}
      {/* 1. TOP ENTERPRISE WORKSTATION HEADER                     */}
      {/* ======================================================== */}
      <header className="px-5 py-2.5 bg-[#0B1120] border-b border-slate-800 flex items-center justify-between shrink-0 shadow-md">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="font-heading font-black text-base tracking-tight text-white flex items-center gap-1.5">
              SAHAR.UZ
              <span className="w-2 h-2 rounded-full bg-red-600 inline-block animate-pulse" />
            </span>
            <span className="bg-red-500/20 text-red-400 border border-red-500/30 text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider">
              RETAIL POS
            </span>
          </div>

          <div className="h-4 w-px bg-slate-800 hidden sm:block" />

          {/* Workstation Info Badge */}
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-300">
            <span className="bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-700/80 font-semibold">
              {branchName}
            </span>
            <span className="bg-emerald-500/15 text-emerald-400 px-2 py-1 rounded-lg border border-emerald-500/30 font-bold font-mono">
              {registerId}
            </span>
            {activeShift && (
              <span className="bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-700/80 text-slate-400 font-mono text-[11px]">
                {activeShift.shift_number}-smena ({activeShift.status})
              </span>
            )}
          </div>
        </div>

        {/* Workstation Actions */}
        <div className="flex items-center gap-2">
          {/* Sound Toggle */}
          <button
            type="button"
            onClick={onToggleSound}
            className={`p-2 rounded-xl border transition-all cursor-pointer ${
              soundEnabled
                ? 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                : 'bg-rose-500/20 text-rose-400 border-rose-500/30'
            }`}
            title={soundEnabled ? 'Ovoz yoqilgan' : 'Ovoz o‘chirilgan'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Camera Scanner Trigger */}
          <button
            type="button"
            onClick={onOpenCameraScanner}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
            title="Kamera orqali skanerlash"
          >
            <Camera className="w-4 h-4" />
          </button>

          {/* Returns Modal */}
          <button
            type="button"
            onClick={onOpenReturnsModal}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
            <span className="hidden lg:inline">Qaytarish</span>
          </button>

          {/* Write-off (Hisobdan chiqarish / Spisaniye) */}
          {onOpenWriteOffModal && (
            <button
              type="button"
              onClick={onOpenWriteOffModal}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
              title="Yaroqsiz tovarlarni hisobdan chiqarish (Spisaniye)"
            >
              <Trash2 className="w-3.5 h-3.5 text-orange-400" />
              <span className="hidden lg:inline">Spisaniye</span>
            </button>
          )}

          {/* Cash Movement */}
          {activeShift && (
            <button
              type="button"
              onClick={onOpenCashMovementModal}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Banknote className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden lg:inline">Kassa Kirim/Chiqim</span>
            </button>
          )}

          {/* Shift Actions */}
          {activeShift ? (
            <button
              type="button"
              onClick={onCloseShiftModal}
              className="px-3.5 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white text-xs font-bold shadow-md shadow-red-600/20 transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Smenani yopish (Z-Hisobot)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenShiftModal}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Banknote className="w-3.5 h-3.5" />
              <span>Smenani ochish</span>
            </button>
          )}

          {/* Lock Screen (only when PIN protection is enabled) */}
          {pinProtectionEnabled && (
            <button
              type="button"
              onClick={onLockScreen}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors cursor-pointer"
              title="Kassani qulflash"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}

          {/* Switch Cashier / Kassirni almashtirish */}
          {onSwitchCashier && (
            <button
              type="button"
              onClick={onSwitchCashier}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-400 border border-slate-700 hover:border-red-500/40 text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5"
              title="Kassirni almashtirish (PIN qayta kiritish)"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Kassirni almashtirish</span>
            </button>
          )}

          {/* Cashier profile badge */}
          <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-red-600 to-rose-600 text-white flex items-center justify-center font-bold text-xs shadow-md">
              {cashierName.charAt(0)}
            </div>
            <div className="hidden xl:block text-left">
              <span className="text-xs font-bold text-white block leading-tight">{cashierName}</span>
              <span className="text-[10px] text-slate-400">Kassir</span>
            </div>
          </div>
        </div>
      </header>

      {/* ======================================================== */}
      {/* 2. DUAL-PANE MAIN WORKSTATION                           */}
      {/* ======================================================== */}
      <div className="flex-1 flex overflow-hidden">
        {/* ======================================================== */}
        {/* LEFT PANE: CATALOG & PRODUCT MATRIX (60% WIDTH)          */}
        {/* ======================================================== */}
        <section className="flex-1 flex flex-col border-r border-slate-800 bg-[#0F172A] overflow-hidden">
          {/* Top Barcode & Search Controls */}
          <div className="p-3 bg-slate-900/90 border-b border-slate-800 space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
              {/* Primary Barcode Scanner Focus Input */}
              <form onSubmit={handleBarcodeFormSubmit} className="md:col-span-7 relative">
                <div className="relative flex items-center">
                  <div className="pl-3.5 pr-2 text-red-500 shrink-0">
                    <Barcode className="w-5 h-5" />
                  </div>
                  <input
                    ref={barcodeInputRef}
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => onBarcodeInput(e.target.value)}
                    placeholder="Shtrix-kod skanerlang yoki kiriting [F2]..."
                    className="w-full bg-slate-950 border-2 border-red-500/80 rounded-xl px-3 py-2.5 text-sm font-mono font-bold text-white placeholder-slate-500 focus:outline-hidden focus:border-red-400 focus:ring-2 focus:ring-red-500/20"
                  />
                  <div className="pr-3 text-[10px] font-bold text-slate-400 hidden sm:block">
                    [ENTER]
                  </div>
                </div>
              </form>

              {/* Product Name Search */}
              <div className="md:col-span-5 relative">
                <div className="relative flex items-center">
                  <div className="pl-3 pr-2 text-slate-400 shrink-0">
                    <Search className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="Tovar nomi / SKU bo‘yicha..."
                    className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-red-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      className="pr-2.5 text-slate-400 hover:text-white cursor-pointer"
                      title="Tozalash"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Instant autocomplete dropdown when typing */}
                {searchQuery.trim().length >= 2 && (
                  <div className="absolute top-full left-0 right-0 mt-1 z-30 bg-slate-950 border border-slate-700/90 rounded-xl shadow-2xl divide-y divide-slate-800/80 max-h-56 overflow-y-auto">
                    {products
                      .filter((p) => {
                        const q = searchQuery.toLowerCase();
                        const nameMatch = (p.name_uz || p.name || '').toLowerCase().includes(q);
                        const barMatch = (p.barcode || '').includes(q);
                        const skuMatch = (p.sku || '').toLowerCase().includes(q);
                        return nameMatch || barMatch || skuMatch;
                      })
                      .slice(0, 6)
                      .map((p) => {
                        const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
                        return (
                          <div
                            key={p.id}
                            onClick={() => {
                              onAddToCart(p);
                              onSearchChange('');
                            }}
                            className="p-2.5 hover:bg-slate-900 flex items-center justify-between cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              {p.image_url ? (
                                <img
                                  src={p.image_url}
                                  alt=""
                                  className="w-8 h-8 rounded object-cover bg-slate-800 shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                                  <Package className="w-4 h-4" />
                                </div>
                              )}
                              <div className="text-left">
                                <p className="text-xs font-bold text-white leading-tight">
                                  {p.name_uz || p.name}
                                </p>
                                <p className="text-[10px] text-slate-400 font-mono">
                                  {p.price.toLocaleString()} so‘m • {p.barcode || p.sku}
                                </p>
                              </div>
                            </div>
                            <span className="text-[10px] font-bold text-emerald-400 shrink-0">
                              + Savatga (Qoldiq: {stock})
                            </span>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => onSelectCategory('ALL')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                  selectedCategory === 'ALL'
                    ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                    : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'
                }`}
              >
                Barchasi
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
                    selectedCategory === cat.id
                      ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                      : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'
                  }`}
                >
                  {cat.name_uz || cat.name}
                </button>
              ))}
            </div>
          </div>

          {/* Product Cards Matrix */}
          <div className="flex-1 overflow-y-auto p-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
              {products.map((p) => {
                const inCart = cart.find((it) => it.product.id === p.id);
                const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
                const isOutOfStock = stock <= 0 && p.track_inventory !== false && !p.allow_backorder;
                const isKg = isKgProduct(p);

                return (
                  <div
                    key={p.id}
                    onClick={() => onAddToCart(p)}
                    className={`group relative p-2.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isOutOfStock
                        ? 'bg-slate-950/60 border-rose-500/30 opacity-60'
                        : inCart
                        ? 'bg-red-500/10 border-red-500/80 shadow-md shadow-red-500/10'
                        : 'bg-slate-900/90 border-slate-800/80 hover:bg-slate-850 hover:border-slate-700'
                    }`}
                  >
                    {/* Badge / Indicators */}
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-md ${
                          isOutOfStock
                            ? 'bg-rose-600/30 text-rose-300 border border-rose-500/50'
                            : stock <= 5
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {isOutOfStock ? 'Tugagan (0)' : `${stock} ${p.unit || 'dona'}`}
                      </span>

                      <div className="flex items-center gap-1 shrink-0">
                        {isKg && canEditKgPrice && onOpenKgPriceModal && !isOutOfStock && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenKgPriceModal(p, inCart);
                            }}
                            className="w-6 h-6 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/35 flex items-center justify-center transition-colors cursor-pointer"
                            title="1 kg narxi / og‘irlik / yakuniy summani tahrirlash"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                        {inCart && (
                          <span className="px-1.5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center font-bold font-mono text-[10px] shadow-sm">
                            {isKg ? `${formatKgWeight(inCart.quantity)} kg` : inCart.quantity}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Product Name */}
                    <div className="mb-2">
                      <h4 className="text-xs font-bold text-white line-clamp-2 leading-snug group-hover:text-red-400 transition-colors">
                        {p.name_uz || p.name}
                      </h4>
                      {p.barcode && (
                        <span className="text-[10px] font-mono text-slate-500 block truncate mt-0.5">
                          {p.barcode}
                        </span>
                      )}
                    </div>

                    {/* Price Tag */}
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-1">
                      <div className="min-w-0">
                        <span className="text-xs font-black text-emerald-400 font-mono block truncate">
                          {(inCart && isKg ? inCart.unitPrice : p.price).toLocaleString()} so‘m
                        </span>
                        {inCart && isKg && (
                          <span className="text-[10px] font-mono text-amber-300 block truncate">
                            Jami: {inCart.total.toLocaleString()} so‘m
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 uppercase font-semibold shrink-0">
                        {p.unit || 'dona'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {products.length === 0 && (
              <div className="py-16 text-center text-slate-500 space-y-2">
                <Package className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-xs">Tovar topilmadi</p>
              </div>
            )}
          </div>
        </section>

        {/* ======================================================== */}
        {/* RIGHT PANE: LIVE REGISTER CART & TENDER (40% WIDTH)      */}
        {/* ======================================================== */}
        <section className="w-[440px] xl:w-[480px] flex flex-col bg-[#0B1120] border-l border-slate-800 overflow-hidden shadow-2xl shrink-0">
          {/* Cart Header */}
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/80">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-red-500" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Joriy Savdo Cheki
              </h3>
              <span className="bg-red-500/20 text-red-400 text-[10px] font-bold px-1.5 py-0.2 rounded-md">
                {cart.length} ta
              </span>
            </div>

            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setShowClearCartConfirm(true)}
                className="text-[11px] text-slate-400 hover:text-rose-400 transition-colors cursor-pointer flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Tozalash</span>
              </button>
            )}
          </div>

          {/* Customer Loyalty Search & Status Bar */}
          <div className="p-3 bg-slate-900 border-b border-slate-800">
            {matchedCustomer ? (
              <div className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold text-xs shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="truncate">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate">
                        {matchedCustomer.name || 'Mijoz'}
                      </span>
                      <span className="text-[9px] bg-amber-400/20 text-amber-300 px-1 py-0.2 rounded font-bold uppercase">
                        {customerTier}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-mono">
                      Balans: <b className="text-emerald-400">{customerBalance.toLocaleString()}</b> ball
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {customerBalance > 0 && (
                    <button
                      type="button"
                      onClick={onToggleUseCashback}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                        useCashback
                          ? 'bg-amber-400 text-slate-950 border-amber-400'
                          : 'bg-slate-700 text-slate-300 border-slate-600 hover:text-white'
                      }`}
                    >
                      {useCashback ? 'Ishlatilmoqda' : 'Sarflash'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClearCustomer}
                    className="p-1 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => onCustomerPhoneChange(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && onSearchCustomer()}
                    placeholder="Mijoz telefoni (+998...) [F4]"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-red-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={onSearchCustomer}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                  title="Loyalty Card QR Skaner [F4]"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>QR</span>
                </button>
                <button
                  type="button"
                  onClick={onSearchCustomer}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 hover:text-white border border-slate-700 transition-all cursor-pointer"
                >
                  Qidirish
                </button>
              </div>
            )}
          </div>

          {/* Cart Table Items */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {cart.map((item, idx) => {
              const isKg = isKgProduct(item.product);
              return (
              <SwipeToDelete
                key={item.product.id}
                itemId={item.product.id}
                scope="pos-desktop-cart"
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
                className="p-2.5 rounded-xl bg-slate-900 border border-slate-800/80 flex flex-col gap-2 hover:border-slate-700 transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono text-slate-500">#{idx + 1}</span>
                      <h5 className="text-xs font-bold text-white truncate">
                        {item.product.name_uz || item.product.name}
                      </h5>
                      {isKg && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono text-[9px] font-bold">
                          KG
                        </span>
                      )}
                      {isKg && item.isPriceModified && (
                        <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[9px] font-bold">
                          {item.isManualTotal ? 'Yakuniy' : 'Tahrir'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono mt-0.5 flex-wrap">
                      <span>
                        {isKg
                          ? `${item.unitPrice.toLocaleString()} so‘m/kg × ${formatKgWeight(item.quantity)} kg`
                          : `${item.unitPrice.toLocaleString()} so‘m × ${item.quantity} ${item.product.unit || 'dona'}`}
                      </span>
                      {isKg && item.isPriceModified && item.originalUnitPrice && item.originalUnitPrice !== item.unitPrice && (
                        <span className="line-through text-slate-500">
                          {item.originalUnitPrice.toLocaleString()}
                        </span>
                      )}
                      {item.discount > 0 && (
                        <span className="text-rose-400 bg-rose-500/10 px-1 rounded">-{item.discount.toLocaleString()} so‘m</span>
                      )}
                    </div>
                  </div>

                  {/* Quantity adjustments */}
                  <div className="flex items-center gap-1 shrink-0">
                    {/* KG-ONLY Price / Weight / Manual Total Edit Pencil Button */}
                    {isKg && canEditKgPrice && onOpenKgPriceModal && (
                      <button
                        type="button"
                        onClick={() => onOpenKgPriceModal(item.product, item)}
                        className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer transition-all ${
                          item.isPriceModified
                            ? 'bg-amber-500/25 text-amber-300 border-amber-400/60'
                            : 'bg-amber-500/10 hover:bg-amber-500/25 text-amber-300 border-amber-500/35'
                        }`}
                        title="1 kg narxini / og‘irlikni / yakuniy summani tahrirlash"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {/* Item Discount button */}
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountModalItem({
                          id: item.product.id,
                          name: item.product.name_uz || item.product.name,
                          current: item.discount,
                          price: item.total,
                        });
                        setCustomDiscountValue(item.discount > 0 ? String(item.discount) : '');
                      }}
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer transition-all ${
                        item.discount > 0
                          ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border-slate-700'
                      }`}
                      title="Chegirma qo‘llash (%)"
                    >
                      <Percent className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const step = isKg ? 0.1 : 1;
                        onUpdateCartQty(item.product.id, Math.max(step, Number((item.quantity - step).toFixed(3))));
                      }}
                      className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>

                    {isKg ? (
                      <PosKgInlineQtyInput
                        quantity={item.quantity}
                        onCommit={(val) => onUpdateCartQty(item.product.id, val)}
                        className="w-16 text-center font-mono font-bold text-xs bg-slate-950 border border-slate-700 rounded-lg py-1 text-white caret-white focus:outline-hidden focus:border-red-500"
                      />
                    ) : (
                      <input
                        type="number"
                        step="1"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => onUpdateCartQty(item.product.id, Math.max(0, Number(e.target.value) || 0))}
                        className="w-14 text-center font-mono font-bold text-xs bg-slate-950 border border-slate-700 rounded-lg py-1 text-white focus:outline-hidden focus:border-red-500"
                      />
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const step = isKg ? 0.1 : 1;
                        onUpdateCartQty(item.product.id, Number((item.quantity + step).toFixed(3)));
                      }}
                      className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveFromCart(item.product.id)}
                      className="w-7 h-7 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 active:scale-95 text-rose-400 flex items-center justify-center cursor-pointer ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    {/* Line total */}
                    <div className="w-20 text-right font-mono font-bold text-xs text-emerald-400 shrink-0">
                      {item.total.toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Quick Weight Chips & Price Edit shortcut strictly for KG items */}
                {isKg && (
                  <div className="flex items-center flex-wrap gap-1.5 pt-1.5 border-t border-slate-800/80 text-[10px]">
                    <span className="text-slate-400 font-mono text-[9px] flex items-center gap-1">
                      <Scale className="w-3 h-3 text-amber-400" /> Vazn:
                    </span>
                    {[0.25, 0.5, 0.75, 1.0, 1.25, 2.0].map((exactW) => (
                      <button
                        key={`exact-${exactW}`}
                        type="button"
                        onClick={() => onUpdateCartQty(item.product.id, exactW)}
                        className="px-2 py-0.5 rounded-md bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-mono font-semibold transition-colors cursor-pointer"
                      >
                        {formatKgWeight(exactW)} kg
                      </button>
                    ))}
                    {canEditKgPrice && onOpenKgPriceModal && (
                      <button
                        type="button"
                        onClick={() => onOpenKgPriceModal(item.product, item)}
                        className="ml-auto px-2 py-0.5 rounded-md bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-red-300 font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Narx / Summa</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              </SwipeToDelete>
              );
            })}

            {cart.length === 0 && (
              <div className="py-20 text-center text-slate-500 space-y-2">
                <Receipt className="w-10 h-10 mx-auto text-slate-700" />
                <p className="text-xs">Savat bo‘sh. Shtrix-kod skanerlang yoki tovar tanlang.</p>
              </div>
            )}
          </div>

          {/* ======================================================== */}
          {/* PAYMENT TENDER & TOTALS                                  */}
          {/* ======================================================== */}
          <div className="p-4 bg-slate-950 border-t border-slate-800 space-y-3 shrink-0">
            {/* Totals Summary */}
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Oraliq jami:</span>
                <span className="font-mono text-white">{subtotal.toLocaleString()} so‘m</span>
              </div>
              {cashbackRedeemed > 0 && (
                <div className="flex justify-between text-amber-400 font-bold">
                  <span>Keshbek sarflandi:</span>
                  <span className="font-mono">-{cashbackRedeemed.toLocaleString()} ball</span>
                </div>
              )}
              {cartDiscount > 0 && (
                <div className="flex justify-between text-rose-400 font-bold">
                  <span>Chegirma:</span>
                  <span className="font-mono">-{cartDiscount.toLocaleString()} so‘m</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-1 border-t border-slate-800">
                <span className="text-sm font-black uppercase text-white">To‘lov summasi:</span>
                <span className="text-2xl font-black text-emerald-400 font-mono">
                  {payableAmount.toLocaleString()} <span className="text-xs text-slate-400">SO‘M</span>
                </span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="grid grid-cols-5 gap-1 p-1 bg-slate-900 rounded-2xl border border-slate-800">
              <button
                type="button"
                onClick={() => onSelectPaymentMethod('CASH')}
                className={`py-2 rounded-xl text-[11px] font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                  paymentMethod === 'CASH'
                    ? 'bg-red-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Banknote className="w-4 h-4" />
                <span>Naqd [F8]</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectPaymentMethod('CARD')}
                className={`py-2 rounded-xl text-[11px] font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                  paymentMethod === 'CARD'
                    ? 'bg-red-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>Karta [F9]</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectPaymentMethod('CLICK')}
                className={`py-2 rounded-xl text-[11px] font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                  paymentMethod === 'CLICK'
                    ? 'bg-red-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                <span>Click [F10]</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectPaymentMethod('PAYME')}
                className={`py-2 rounded-xl text-[11px] font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                  paymentMethod === 'PAYME'
                    ? 'bg-red-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                <span>Payme</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectPaymentMethod('SPLIT')}
                className={`py-2 rounded-xl text-[11px] font-bold transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                  paymentMethod === 'SPLIT'
                    ? 'bg-red-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Split className="w-4 h-4" />
                <span>Aralash</span>
              </button>
            </div>

            {/* Cash Tender Input & Banknote Buttons */}
            {paymentMethod === 'CASH' && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type="number"
                      value={cashTendered}
                      onChange={(e) => onCashTenderedChange(e.target.value === '' ? '' : Number(e.target.value))}
                      placeholder="Mijoz bergan pul..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm font-bold text-white focus:outline-hidden focus:border-red-500 font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => onCashTenderedChange(payableAmount)}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
                  >
                    Aniq summa
                  </button>
                </div>

                {/* Quick Banknote Buttons */}
                <div className="grid grid-cols-5 gap-1">
                  {quickBanknotes.map((note) => (
                    <button
                      key={note}
                      type="button"
                      onClick={() => onCashTenderedChange(note)}
                      className="py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono font-bold text-slate-300 hover:text-white cursor-pointer transition-all"
                    >
                      {(note / 1000).toLocaleString()}k
                    </button>
                  ))}
                </div>

                {/* Change Due Indicator */}
                <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-300 uppercase">Qaytim (Change):</span>
                  <span
                    className={`font-mono text-base font-black ${
                      changeDue >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {changeDue >= 0 ? `${changeDue.toLocaleString()} so‘m` : 'Mablag‘ yetarli emas'}
                  </span>
                </div>
              </div>
            )}

            {/* Card / Bank Terminal Auto-Pay Panel */}
            {paymentMethod === 'CARD' && (
              <div className="space-y-2 pt-1">
                <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-300">Kassa bank terminali:</span>
                    <span className="font-mono text-emerald-400 font-bold">
                      {posActiveTerminals.length > 0
                        ? posActiveTerminals[0].provider_name
                        : 'Standart terminal'}
                    </span>
                  </div>
                  {onSelectCardBrand && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['UZCARD', 'HUMO', 'CARD'] as const).map((brand) => (
                        <button
                          key={brand}
                          type="button"
                          onClick={() => onSelectCardBrand(brand)}
                          className={`py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            selectedCardBrand === brand
                              ? 'bg-red-600 text-white border-red-500'
                              : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                          }`}
                        >
                          {brand}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="text-[10px] text-slate-400">
                    Summa ({payableAmount.toLocaleString()} so‘m) terminalga avtomatik yuboriladi — qo‘lda kiritish talab qilinmaydi.
                  </p>
                </div>

                {pendingTerminalTx && pendingTerminalTx.status === 'TIMEOUT_UNKNOWN' && onCheckPendingTerminalStatus && (
                  <div className="p-2.5 rounded-xl bg-amber-950/70 border border-amber-600/60 space-y-1.5">
                    <p className="text-[11px] font-bold text-amber-200">
                      Terminal javobi noaniq (TIMEOUT_UNKNOWN). Ikkinchi marta yechishdan oldin holatni tekshiring!
                    </p>
                    <button
                      type="button"
                      onClick={onCheckPendingTerminalStatus}
                      className="w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                    >
                      Holatni tekshirish (Status Check)
                    </button>
                  </div>
                )}

                {pendingFiscalTx && onRetryPendingFiscal && (
                  <div className="p-2.5 rounded-xl bg-blue-950/70 border border-blue-500/60 space-y-1.5">
                    <p className="text-[11px] font-bold text-blue-200">
                      To‘lov qabul qilingan (PAID), ammo fiskal chek navbatda ({pendingFiscalTx.status}).
                    </p>
                    <button
                      type="button"
                      onClick={onRetryPendingFiscal}
                      className="w-full py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Fiskal chekni qayta yuborish (Qayta yechilmaydi)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Split Tender Inputs */}
            {paymentMethod === 'SPLIT' && (
              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Naqd Qismi:
                  </label>
                  <input
                    type="number"
                    value={splitCash}
                    onChange={(e) => onSplitCashChange(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="0"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 font-mono font-bold text-white focus:outline-hidden focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">
                    Karta Qismi:
                  </label>
                  <input
                    type="number"
                    value={splitCard}
                    onChange={(e) => onSplitCardChange(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="0"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 font-mono font-bold text-white focus:outline-hidden focus:border-red-500"
                  />
                </div>
              </div>
            )}

            {/* Main Big Pay Action Button */}
            <button
              type="button"
              onClick={onProcessCheckout}
              disabled={isSubmitting || cart.length === 0 || (paymentMethod === 'CASH' && changeDue < 0)}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.99] text-white font-black text-sm tracking-wide shadow-xl shadow-emerald-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Check className="w-5 h-5" />
                  <span>TO‘LOVNI QABUL QILISH [F12]</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {/* Clear Cart Confirmation Modal */}
      {showClearCartConfirm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <Trash2 className="w-6 h-6" />
              <h4 className="font-bold text-base text-white">Savatni tozalash</h4>
            </div>
            <p className="text-xs text-slate-300">
              Rostdan ham savatdagi barcha tovarlarni o‘chirib tashlamoqchimisiz?
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowClearCartConfirm(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearCart();
                  setShowClearCartConfirm(false);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
              >
                Ha, tozalash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Item Discount Modal */}
      {discountModalItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Percent className="w-5 h-5 text-rose-400" />
                <h4 className="font-bold text-sm text-white">Chegirma kiritish</h4>
              </div>
              <button
                type="button"
                onClick={() => setDiscountModalItem(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-300 truncate">
              {discountModalItem.name}
            </p>

            {/* Quick percentage chips */}
            <div className="grid grid-cols-4 gap-2">
              {[3, 5, 10, 15].map((pct) => {
                const calculated = Math.round((discountModalItem.price * pct) / 100);
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      onUpdateCartDiscount?.(discountModalItem.id, calculated);
                      setDiscountModalItem(null);
                    }}
                    className="py-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-200 hover:text-rose-300 border border-slate-700 hover:border-rose-500/30 text-xs font-bold transition-all cursor-pointer font-mono"
                  >
                    {pct}%
                  </button>
                );
              })}
            </div>

            {/* Custom so'm input */}
            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">
                Yoki so‘mda summa kiriting:
              </label>
              <input
                type="number"
                value={customDiscountValue}
                onChange={(e) => setCustomDiscountValue(e.target.value)}
                placeholder="Masalan: 5000"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm font-mono font-bold text-white focus:outline-hidden focus:border-red-500"
              />
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateCartDiscount?.(discountModalItem.id, 0);
                  setDiscountModalItem(null);
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-400 cursor-pointer"
              >
                Chegirmani bekor qilish
              </button>
              <button
                type="button"
                onClick={() => {
                  const val = Math.max(0, Number(customDiscountValue) || 0);
                  onUpdateCartDiscount?.(discountModalItem.id, val);
                  setDiscountModalItem(null);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white cursor-pointer"
              >
                Saqlash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
