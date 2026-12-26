import React, { memo, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Star,
  Sparkles,
  Package,
  Printer,
  Edit2,
  Archive,
  RotateCcw,
  Eye,
  EyeOff,
  CheckSquare,
  Square,
} from 'lucide-react';
import { Product } from '../../types';
import { SwipeToDelete } from '../common/SwipeToDelete';

interface AdminProductRowProps {
  prod: Product;
  isSelected: boolean;
  canArchive: boolean;
  categoryLabel: string;
  formatMoney: (amount: number) => string;
  onToggleSelect: (id: string) => void;
  onOpenImageModal: (prod: Product) => void;
  onQuickStockChange: (prod: Product, delta: number) => void;
  onToggleAvailability: (prod: Product) => void;
  onOpenSinglePrint: (prod: Product) => void;
  onOpenEdit: (prod: Product) => void;
  onToggleVisibility: (prod: Product) => void;
  onArchiveClick: (prod: Product) => void;
  onArchiveViaSwipe: (prod: Product) => Promise<void>;
  onRestore: (prod: Product) => void;
  onRestoreById: (id: string) => Promise<void>;
}

const AdminProductRowInner: React.FC<AdminProductRowProps> = ({
  prod,
  isSelected,
  canArchive,
  categoryLabel,
  formatMoney,
  onToggleSelect,
  onOpenImageModal,
  onQuickStockChange,
  onToggleAvailability,
  onOpenSinglePrint,
  onOpenEdit,
  onToggleVisibility,
  onArchiveClick,
  onArchiveViaSwipe,
  onRestore,
  onRestoreById,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [prod.image]);

  const isAvail = prod.is_available !== undefined ? prod.is_available : prod.inStock !== false;
  const stock = Number(prod.stock_quantity ?? prod.stockQuantity ?? 0);
  const isArchivedProd =
    prod.lifecycle_status === 'ARCHIVED' ||
    prod.lifecycleStatus === 'ARCHIVED' ||
    prod.status === 'archived' ||
    prod.is_deleted === true;
  const isHiddenProd =
    prod.customer_visibility === 'HIDDEN' || prod.customerVisibility === 'HIDDEN';
  const showPlaceholder = !prod.image || imgFailed;

  const costPrice = prod.cost_price;
  const profit = costPrice !== undefined ? prod.price - costPrice : 0;
  const marginPct =
    costPrice !== undefined && prod.price > 0 ? Math.round((profit / prod.price) * 100) : 0;

  return (
    <div style={{ contentVisibility: 'auto', containIntrinsicSize: '0 100px' }}>
      <SwipeToDelete
        itemId={prod.id}
        scope="admin-products"
        disabled={!canArchive || isArchivedProd}
        confirmRequired
        isSoftDelete
        confirmTitle="Mahsulotni arxivlash"
        confirmMessage={`"${prod.name_uz}" mahsulotini arxivlab, mijozlar katalogidan yashirmoqchimisiz? Keyinchalik qayta tiklash mumkin.`}
        confirmLabel="Arxivlash"
        deleteLabel="Arxivlash"
        successMessage={`"${prod.name_uz}" arxivlandi`}
        roundedClassName="rounded-2xl"
        onDelete={() => onArchiveViaSwipe(prod)}
        onUndo={() => onRestoreById(prod.id)}
      >
        <div className="p-3 sm:p-3.5 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors w-full max-w-full min-w-0 box-border">
          {/* Left: Checkbox, Lazy Thumbnail & Info */}
          <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onToggleSelect(prod.id)}
              className="shrink-0 p-1 text-zinc-400 hover:text-red-600 focus:outline-none mt-0.5 sm:mt-0 cursor-pointer"
              title="Narx yorlig‘i chop etish uchun belgilash"
            >
              {isSelected ? (
                <CheckSquare className="w-5 h-5 text-red-600" />
              ) : (
                <Square className="w-5 h-5 text-zinc-300 dark:text-zinc-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onOpenImageModal(prod)}
              className="relative shrink-0 w-14 h-14 rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700/70 flex items-center justify-center cursor-pointer"
              title="Rasmni ko‘rish / tasdiqlash"
            >
              {showPlaceholder ? (
                <Package className="w-6 h-6 text-zinc-400" />
              ) : (
                <img
                  src={prod.image}
                  alt={prod.name_uz || 'Mahsulot'}
                  width={56}
                  height={56}
                  loading="lazy"
                  decoding="async"
                  onError={() => setImgFailed(true)}
                  className="w-14 h-14 object-cover"
                />
              )}
              {prod.image_verification_status === 'PENDING' && (
                <span
                  className="absolute top-0.5 right-0.5 w-4 h-4 bg-amber-500 text-white rounded-full flex items-center justify-center text-[10px] font-black shadow-xs"
                  title="Tasdiqlash kutilmoqda"
                >
                  !
                </span>
              )}
              {prod.image_verification_status === 'AUTO_APPROVED' && (
                <span
                  className="absolute top-0.5 right-0.5 w-4 h-4 bg-emerald-500 text-white rounded-full flex items-center justify-center text-[9px] font-bold shadow-xs"
                  title="Avto-tasdiqlangan"
                >
                  ✓
                </span>
              )}
              {prod.image_verification_status === 'MISSING' && (
                <span
                  className="absolute top-0.5 right-0.5 w-4 h-4 bg-rose-500 text-white rounded-full flex items-center justify-center text-[9px] font-bold shadow-xs"
                  title="Rasm topilmadi"
                >
                  ✕
                </span>
              )}
              {!isAvail && (
                <div className="absolute inset-0 bg-black/55 flex items-center justify-center text-[10px] font-bold text-white uppercase">
                  Yo‘q
                </div>
              )}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                  {categoryLabel}
                </span>
                {prod.is_popular && (
                  <span className="px-1.5 py-0.5 bg-amber-500/10 text-amber-600 text-[10px] font-bold rounded-md flex items-center gap-0.5">
                    <Star className="w-3 h-3 fill-amber-500 text-amber-500" /> Ommabop
                  </span>
                )}
                {prod.is_featured && (
                  <span className="px-1.5 py-0.5 bg-red-500/10 text-red-600 text-[10px] font-bold rounded-md flex items-center gap-0.5">
                    <Sparkles className="w-3 h-3" /> Tavsiya
                  </span>
                )}

                {isArchivedProd ? (
                  <span className="px-1.5 py-0.5 bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 rounded-md text-[10px] font-bold flex items-center gap-1">
                    <Archive className="w-3 h-3" /> Arxivlangan
                  </span>
                ) : stock <= 0 ? (
                  <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded-md text-[10px] font-bold flex items-center gap-1">
                    <Package className="w-3 h-3" /> Tugagan (0)
                  </span>
                ) : isHiddenProd ? (
                  <span className="px-1.5 py-0.5 bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300 rounded-md text-[10px] font-bold flex items-center gap-1">
                    <EyeOff className="w-3 h-3" /> Yashirilgan
                  </span>
                ) : (
                  <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 rounded-md text-[10px] font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Faol
                  </span>
                )}
              </div>

              <h4 className="font-bold text-sm text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
                {prod.name_uz}
              </h4>

              {(prod.sku || prod.barcode) && (
                <p className="text-[10px] text-zinc-400 font-mono truncate">
                  {prod.sku ? `SKU: ${prod.sku}` : ''}
                  {prod.sku && prod.barcode ? ' • ' : ''}
                  {prod.barcode ? prod.barcode : ''}
                </p>
              )}

              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  {formatMoney(prod.price)}
                </span>
                {prod.old_price && prod.old_price > prod.price && (
                  <span className="text-[11px] text-zinc-400 line-through">
                    {formatMoney(prod.old_price)}
                  </span>
                )}
                <span className="text-[11px] text-zinc-500">/ {prod.unit}</span>

                {costPrice !== undefined && (
                  <div className="flex items-center gap-1 text-[10px] ml-0.5 bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700">
                    <span className="text-zinc-500">Tannarx: {formatMoney(costPrice)}</span>
                    <span className="text-zinc-300">|</span>
                    <span
                      className={`font-bold ${
                        profit >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {profit >= 0 ? '+' : ''}
                      {formatMoney(profit)} ({marginPct}%)
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Stock & Quick Actions */}
          <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-zinc-100 dark:border-zinc-800 w-full md:w-auto">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 bg-zinc-50 dark:bg-zinc-800/80 px-2 py-1 rounded-xl border border-zinc-200 dark:border-zinc-700/60">
                <button
                  type="button"
                  onClick={() => onQuickStockChange(prod, -5)}
                  className="w-6 h-6 rounded-lg bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 flex items-center justify-center text-xs font-bold hover:bg-zinc-300 dark:hover:bg-zinc-600 cursor-pointer"
                >
                  -5
                </button>
                <span
                  className={`text-xs font-bold px-1 min-w-[42px] sm:min-w-[50px] text-center ${
                    stock <= 10 ? 'text-amber-600 font-extrabold' : 'text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {stock} {prod.unit}
                </span>
                <button
                  type="button"
                  onClick={() => onQuickStockChange(prod, 10)}
                  className="w-6 h-6 rounded-lg bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 flex items-center justify-center text-xs font-bold hover:bg-zinc-300 dark:hover:bg-zinc-600 cursor-pointer"
                >
                  +10
                </button>
              </div>

              <button
                type="button"
                onClick={() => onToggleAvailability(prod)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                  isAvail
                    ? 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 hover:bg-zinc-300'
                }`}
              >
                {isAvail ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> <span>Sotuvda</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5" /> <span>To‘xtatilgan</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onOpenSinglePrint(prod)}
                className="p-1.5 sm:p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                title="Xprinter narx yorlig‘ini chop etish"
              >
                <Printer className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onOpenImageModal(prod)}
                className={`p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer ${
                  prod.image_verification_status === 'PENDING'
                    ? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                    : prod.image_verification_status === 'MISSING'
                    ? 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                    : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-50 hover:text-emerald-600 text-zinc-600 dark:text-zinc-300'
                }`}
                title="Rasmni ko‘rish / tasdiqlash"
              >
                <Sparkles className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onOpenEdit(prod)}
                className="p-1.5 sm:p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition-colors cursor-pointer"
                title="Tahrirlash"
              >
                <Edit2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onToggleVisibility(prod)}
                className={`p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer ${
                  isHiddenProd
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 hover:bg-slate-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 hover:bg-emerald-100'
                }`}
                title={isHiddenProd ? 'Mijozlar katalogida ko‘rsatish' : 'Mijozlar katalogidan yashirish'}
              >
                {isHiddenProd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>

              {isArchivedProd ? (
                <button
                  type="button"
                  onClick={() => onRestore(prod)}
                  className="px-2 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Mahsulotni arxivdan qayta tiklash"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Tiklash</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onArchiveClick(prod)}
                  className="p-1.5 sm:p-2 rounded-xl bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 dark:hover:bg-purple-900 text-purple-700 dark:text-purple-400 transition-colors cursor-pointer"
                  title="Arxivlash / Katalogdan yashirish"
                >
                  <Archive className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </SwipeToDelete>
    </div>
  );
};

export const AdminProductRow = memo(AdminProductRowInner);
