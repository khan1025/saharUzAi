import React, { useState, useEffect, useMemo } from 'react';
import {
  TrendingUp,
  DollarSign,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Percent,
  History,
  Layers,
  Search,
  Filter,
  ArrowUpDown,
  RefreshCw,
  Edit3,
  Sliders,
  Calendar,
  User,
  Info,
  X,
  Save,
  ChevronRight,
  Sparkles,
  Package,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pricingService } from '../../services/pricingService';
import { authService } from '../../services/authService';
import {
  ProductPricingAnalysis,
  ProductPricingOverview,
  PriceStatus,
  PriceHistoryEntry,
  BulkPriceUpdatePayload,
  PriceChangeReason,
  ProfitAnalyticsSummary,
} from '../../types';

export const AdminPricingTab: React.FC = () => {
  const { categories, formatMoney, showToast, language } = useApp();
  const adminSession = authService.getAdminSession();
  const currentUser = adminSession.user || {
    id: 'adm-admin',
    username: 'admin',
    name: 'Bosh Administrator',
    role: 'super_admin' as const,
  };

  // Main Tab View State: 'pricing_table' | 'profit_analytics' | 'history'
  const [activeView, setActiveView] = useState<'pricing_table' | 'profit_analytics' | 'history'>('pricing_table');

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<PriceStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<'margin_asc' | 'margin_desc' | 'profit_asc' | 'profit_desc' | 'price_asc' | 'price_desc' | 'name'>('margin_desc');

  // Pricing Data State
  const [productsPricing, setProductsPricing] = useState<ProductPricingAnalysis[]>([]);
  const [overview, setOverview] = useState<ProductPricingOverview | null>(null);
  const [analytics, setAnalytics] = useState<ProfitAnalyticsSummary | null>(null);
  const [analyticsPeriod, setAnalyticsPeriod] = useState<'today' | 'week' | 'month' | 'all'>('all');
  const [priceHistory, setPriceHistory] = useState<PriceHistoryEntry[]>([]);

  // Selected Product for History Modal
  const [historyTargetProduct, setHistoryTargetProduct] = useState<ProductPricingAnalysis | null>(null);

  // Edit Single Product Modal State
  const [editingProduct, setEditingProduct] = useState<ProductPricingAnalysis | null>(null);
  const [editSellingPrice, setEditSellingPrice] = useState<number>(0);
  const [editCostPrice, setEditCostPrice] = useState<number>(0);
  const [editOldPrice, setEditOldPrice] = useState<string>('');
  const [editReason, setEditReason] = useState<PriceChangeReason>('Supplier price increased');
  const [editComment, setEditComment] = useState<string>('');

  // Bulk Price Update Modal State
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkTarget, setBulkTarget] = useState<'selling_price' | 'cost_price' | 'both'>('selling_price');
  const [bulkType, setBulkType] = useState<'percentage' | 'fixed_amount' | 'target_margin'>('percentage');
  const [bulkValue, setBulkValue] = useState<number>(10);
  const [bulkCategoryId, setBulkCategoryId] = useState<string>('all');
  const [bulkRounding, setBulkRounding] = useState<'none' | '100' | '500' | '1000'>('100');
  const [bulkReason, setBulkReason] = useState<string>('Yalpi narx yangilanishi');
  const [bulkComment, setBulkComment] = useState<string>('');

  // Refresh all pricing data
  const refreshData = () => {
    const ov = pricingService.getPricingOverview();
    setOverview(ov);

    const prods = pricingService.getAllProductsPricing({
      categoryId: selectedCategory,
      status: statusFilter,
      searchQuery,
      sortBy,
    });
    setProductsPricing(prods);

    const an = pricingService.getProfitAnalytics(analyticsPeriod);
    setAnalytics(an);

    const hist = pricingService.getPriceHistory();
    setPriceHistory(hist);
  };

  useEffect(() => {
    refreshData();
  }, [selectedCategory, statusFilter, searchQuery, sortBy, analyticsPeriod]);

  // Open Single Product Edit Modal
  const handleOpenEdit = (item: ProductPricingAnalysis) => {
    setEditingProduct(item);
    setEditSellingPrice(item.sellingPrice);
    setEditCostPrice(item.costPrice);
    setEditOldPrice(item.oldPrice ? String(item.oldPrice) : '');
    setEditReason('Supplier price increased');
    setEditComment('');
  };

  // Live calculation for the edit modal
  const editPreview = useMemo(() => {
    return pricingService.calculateProductProfit(editSellingPrice, editCostPrice, editingProduct?.lowMarginThreshold || 10);
  }, [editSellingPrice, editCostPrice, editingProduct]);

  // Handle Save Single Product Pricing
  const handleSaveProductPricing = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    if (editSellingPrice <= 0) {
      showToast('Sotuv narxi 0 dan katta bo‘lishi shart', 'warning');
      return;
    }
    if (editCostPrice < 0) {
      showToast('Tannarx 0 yoki undan katta bo‘lishi shart', 'warning');
      return;
    }

    const res = pricingService.updateProductPricing(
      editingProduct.productId,
      {
        sellingPrice: editSellingPrice,
        costPrice: editCostPrice,
        oldPrice: editOldPrice ? Number(editOldPrice) : undefined,
        reason: editReason,
        comment: editComment,
      },
      currentUser
    );

    if (res.success) {
      if (res.warning) {
        showToast(res.warning, 'warning');
      } else {
        showToast('Narx muvaffaqiyatli yangilandi va auditga yozildi!', 'success');
      }
      setEditingProduct(null);
      refreshData();
    } else {
      showToast(res.error || 'Xatolik yuz berdi', 'warning');
    }
  };

  // Handle Bulk Price Update
  const handleExecuteBulkUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkReason.trim()) {
      showToast('Sababni ko‘rsatish shart', 'warning');
      return;
    }

    const payload: BulkPriceUpdatePayload = {
      categoryId: bulkCategoryId !== 'all' ? bulkCategoryId : undefined,
      target: bulkTarget,
      type: bulkType,
      value: Number(bulkValue),
      rounding: bulkRounding,
      reason: bulkReason,
      comment: bulkComment,
    };

    const res = pricingService.bulkUpdatePricing(payload, currentUser);
    if (res.success) {
      showToast(`${res.updatedCount} ta mahsulot narxi muvaffaqiyatli yangilandi!`, 'success');
      setIsBulkModalOpen(false);
      refreshData();
    } else {
      showToast(res.error || 'Ommaviy yangilashda xatolik', 'warning');
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Header with View Selector & Bulk Update Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-600" />
              Tannarx, Narx va Foyda Boshqaruvi (Phase 21)
            </h3>
            <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold rounded-full uppercase">
              Haqiqiy foyda
            </span>
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Katalogdagi har bir mahsulot tannarxi, marjasi, potentsial va real daromad tahlili
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* View Mode Buttons */}
          <div className="flex items-center bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl">
            <button
              onClick={() => setActiveView('pricing_table')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeView === 'pricing_table'
                  ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
              }`}
            >
              Katalog narxlari
            </button>
            <button
              onClick={() => setActiveView('profit_analytics')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeView === 'profit_analytics'
                  ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
              }`}
            >
              Foyda tahlili (COGS)
            </button>
            <button
              onClick={() => setActiveView('history')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeView === 'history'
                  ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-300'
              }`}
            >
              Audit tarixi
            </button>
          </div>

          <button
            onClick={() => setIsBulkModalOpen(true)}
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Sliders className="w-4 h-4" />
            <span>Ommaviy narx sozlash</span>
          </button>
        </div>
      </div>

      {/* 2. Key Metrics Overview Cards */}
      {overview && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
            <div className="flex items-center justify-between text-zinc-500 mb-1">
              <span className="text-xs font-medium">Jami mahsulotlar</span>
              <Package className="w-4 h-4 text-blue-500" />
            </div>
            <p className="text-xl font-black text-zinc-900 dark:text-zinc-100">
              {overview.totalProductsCount}{' '}
              <span className="text-xs font-normal text-zinc-400">ta tur</span>
            </p>
            <div className="flex items-center gap-2 mt-2 text-[11px] text-zinc-500">
              <span>Sog‘lom: <b className="text-emerald-600">{overview.healthyCount}</b></span>
              <span>Kam marja: <b className="text-amber-600">{overview.lowMarginCount}</b></span>
            </div>
          </div>

          <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
            <div className="flex items-center justify-between text-zinc-500 mb-1">
              <span className="text-xs font-medium">Ombor tannarxi</span>
              <DollarSign className="w-4 h-4 text-zinc-500" />
            </div>
            <p className="text-xl font-black text-zinc-900 dark:text-zinc-100">
              {formatMoney(overview.totalInventoryCost)}
            </p>
            <p className="text-[11px] text-zinc-400 mt-1">Investitsiya qilingan mablag‘</p>
          </div>

          <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
            <div className="flex items-center justify-between text-zinc-500 mb-1">
              <span className="text-xs font-medium">Potensial yalpi foyda</span>
              <TrendingUp className="w-4 h-4 text-emerald-500" />
            </div>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">
              {formatMoney(overview.potentialGrossProfit)}
            </p>
            <p className="text-[11px] text-zinc-400 mt-1">
              Sotuv qiymati: {formatMoney(overview.totalInventorySellingValue)}
            </p>
          </div>

          <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
            <div className="flex items-center justify-between text-zinc-500 mb-1">
              <span className="text-xs font-medium">O‘rtacha marja</span>
              <Percent className="w-4 h-4 text-indigo-500" />
            </div>
            <p className="text-xl font-black text-indigo-600 dark:text-indigo-400">
              {overview.averageMargin}%
            </p>
            <div className="flex items-center gap-2 mt-1 text-[11px]">
              {overview.negativeProfitCount > 0 ? (
                <span className="text-red-500 font-bold flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  {overview.negativeProfitCount} ta zarar
                </span>
              ) : (
                <span className="text-emerald-600 font-medium">Zararli mahsulot yo‘q</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. VIEW 1: PRICING TABLE VIEW */}
      {activeView === 'pricing_table' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col md:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                placeholder="Mahsulot nomi, SKU yoki shtrix-kod bo‘yicha qidirish..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:outline-none"
              >
                <option value="all">Barcha bo‘limlar</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_uz || c.nameUz}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:outline-none"
              >
                <option value="all">Barcha statuslar</option>
                <option value="healthy">🟢 Sog‘lom (Foydali)</option>
                <option value="low_margin">🟡 Kam marja (&lt;10%)</option>
                <option value="zero_profit">🟠 0 Foyda</option>
                <option value="negative_profit">🔴 Zararda</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:outline-none"
              >
                <option value="margin_desc">Marja: Yuqoridan pastga</option>
                <option value="margin_asc">Marja: Pastdan yuqoriga</option>
                <option value="profit_desc">Foyda so‘m: Ko‘pdan kamga</option>
                <option value="profit_asc">Foyda so‘m: Kamdan ko‘pga</option>
                <option value="price_desc">Sotuv narxi: Qimmatroq</option>
                <option value="price_asc">Sotuv narxi: Arzonroq</option>
                <option value="name">Nomi bo‘yicha (A-Z)</option>
              </select>
            </div>
          </div>

          {/* Pricing Products Table */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 font-bold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="p-3.5">Mahsulot & Kodlar</th>
                    <th className="p-3.5">Tannarx (Cost)</th>
                    <th className="p-3.5">Sotuv Narxi</th>
                    <th className="p-3.5">Birlik Foyda</th>
                    <th className="p-3.5">Marja / Ustama</th>
                    <th className="p-3.5">Ombor & Potensial</th>
                    <th className="p-3.5">Holati</th>
                    <th className="p-3.5 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {productsPricing.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-zinc-400">
                        Tanlangan filtrlar bo‘yicha mahsulotlar topilmadi
                      </td>
                    </tr>
                  ) : (
                    productsPricing.map((item) => (
                      <tr
                        key={item.productId}
                        className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                      >
                        {/* Product Info */}
                        <td className="p-3.5">
                          <div className="flex items-center gap-3">
                            <img
                              src={item.image}
                              alt={item.productNameUz}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                            />
                            <div>
                              <p className="font-bold text-zinc-900 dark:text-zinc-100 line-clamp-1">
                                {item.productNameUz}
                              </p>
                              <div className="flex items-center gap-2 text-[10px] text-zinc-400 mt-0.5">
                                <span className="font-mono">{item.sku}</span>
                                <span>•</span>
                                <span>{item.categoryName}</span>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Cost Price */}
                        <td className="p-3.5">
                          <span className="font-bold text-zinc-700 dark:text-zinc-300 font-mono">
                            {formatMoney(item.costPrice)}
                          </span>
                        </td>

                        {/* Selling Price */}
                        <td className="p-3.5">
                          <div>
                            <span className="font-bold text-zinc-900 dark:text-zinc-100 font-mono">
                              {formatMoney(item.sellingPrice)}
                            </span>
                            {item.oldPrice && item.oldPrice > item.sellingPrice && (
                              <p className="text-[10px] text-zinc-400 line-through">
                                {formatMoney(item.oldPrice)}
                              </p>
                            )}
                          </div>
                        </td>

                        {/* Unit Gross Profit */}
                        <td className="p-3.5">
                          <span
                            className={`font-bold font-mono ${
                              item.unitGrossProfit > 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : item.unitGrossProfit === 0
                                ? 'text-amber-500'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {item.unitGrossProfit > 0 ? '+' : ''}
                            {formatMoney(item.unitGrossProfit)}
                          </span>
                        </td>

                        {/* Margin & Markup */}
                        <td className="p-3.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${
                                item.profitMarginPercent >= 20
                                  ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                                  : item.profitMarginPercent >= 10
                                  ? 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300'
                                  : item.profitMarginPercent > 0
                                  ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300'
                                  : 'bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300'
                              }`}
                            >
                              {item.profitMarginPercent}%
                            </span>
                            <span className="text-[10px] text-zinc-400">
                              (Ustama: {item.markupPercent}%)
                            </span>
                          </div>
                        </td>

                        {/* Stock & Potential Profit */}
                        <td className="p-3.5">
                          <div>
                            <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                              {item.stockQuantity} dona
                            </span>
                            <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                              +{formatMoney(item.stockPotentialProfit)}
                            </p>
                          </div>
                        </td>

                        {/* Status Badge */}
                        <td className="p-3.5">
                          {item.status === 'healthy' && (
                            <span className="px-2 py-1 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 rounded-lg text-[10px] font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Sog‘lom
                            </span>
                          )}
                          {item.status === 'low_margin' && (
                            <span className="px-2 py-1 bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 rounded-lg text-[10px] font-bold inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Kam marja
                            </span>
                          )}
                          {item.status === 'zero_profit' && (
                            <span className="px-2 py-1 bg-orange-50 dark:bg-orange-950/50 text-orange-600 dark:text-orange-400 rounded-lg text-[10px] font-bold inline-flex items-center gap-1">
                              <AlertCircle className="w-3 h-3" />
                              0 Foyda
                            </span>
                          )}
                          {item.status === 'negative_profit' && (
                            <span className="px-2 py-1 bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 rounded-lg text-[10px] font-bold inline-flex items-center gap-1">
                              <ShieldAlert className="w-3 h-3" />
                              Zararda
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenEdit(item)}
                              className="p-1.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-zinc-700 rounded-lg text-zinc-600 dark:text-zinc-300 transition-colors"
                              title="Narx va Tannarxni o‘zgartirish"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setHistoryTargetProduct(item)}
                              className="p-1.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-zinc-700 rounded-lg text-zinc-600 dark:text-zinc-300 transition-colors"
                              title="Narxlar tarixi (Audit)"
                            >
                              <History className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. VIEW 2: REALIZED PROFIT & COGS ANALYTICS */}
      {activeView === 'profit_analytics' && analytics && (
        <div className="space-y-6">
          {/* Period Selector */}
          <div className="flex items-center justify-between bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
              Hisobot davri:
            </span>
            <div className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl">
              {(['today', 'week', 'month', 'all'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setAnalyticsPeriod(p)}
                  className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                    analyticsPeriod === p
                      ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  {p === 'today'
                    ? 'Bugun'
                    : p === 'week'
                    ? 'Oxirgi 7 kun'
                    : p === 'month'
                    ? 'Shu oy'
                    : 'Barcha vaqt'}
                </button>
              ))}
            </div>
          </div>

          {/* Realized Metrics Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
              <span className="text-xs font-semibold text-zinc-500">Real Sotuv Tushumi (Revenue)</span>
              <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-1">
                {formatMoney(analytics.totalRevenue)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                Jami {analytics.ordersCount} ta buyurtma bo‘yicha
              </p>
            </div>

            <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
              <span className="text-xs font-semibold text-zinc-500">Haqiqiy Tannarx (COGS)</span>
              <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
                {formatMoney(analytics.totalCOGS)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                Sotilgan tovarlar tannarxi
              </p>
            </div>

            <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
              <span className="text-xs font-semibold text-zinc-500">Sof Yalpi Foyda (Gross Profit)</span>
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {formatMoney(analytics.totalGrossProfit)}
              </p>
              <p className="text-[11px] text-emerald-600 font-bold mt-1">
                Real Yalpi Marja: {analytics.grossMarginPercent}%
              </p>
            </div>

            <div className="p-4 bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
              <span className="text-xs font-semibold text-zinc-500">O‘rtacha Buyurtma Foydasi</span>
              <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                {formatMoney(analytics.averageOrderProfit)}
              </p>
              <p className="text-[11px] text-zinc-400 mt-1">
                Jami {analytics.totalUnitsSold} dona mahsulot
              </p>
            </div>
          </div>

          {/* Top Most Profitable Products Table */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 shadow-sm space-y-4">
            <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              Eng Ko‘p Foyda Keltirgan Mahsulotlar (Top 10)
            </h4>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Mahsulot</th>
                    <th className="p-3">Sotildi (dona)</th>
                    <th className="p-3">Jami Tushum</th>
                    <th className="p-3">Jami Tannarx (COGS)</th>
                    <th className="p-3">Yalpi Foyda</th>
                    <th className="p-3">Real Marja</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {analytics.topProfitableProducts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-zinc-400">
                        Tanlangan davr uchun sotuvlar mavjud emas
                      </td>
                    </tr>
                  ) : (
                    analytics.topProfitableProducts.map((p, idx) => (
                      <tr key={p.productId} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                        <td className="p-3 font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          {p.productName}
                        </td>
                        <td className="p-3 font-bold">{p.unitsSold} dona</td>
                        <td className="p-3 font-mono">{formatMoney(p.revenue)}</td>
                        <td className="p-3 font-mono text-zinc-500">{formatMoney(p.cogs)}</td>
                        <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          +{formatMoney(p.grossProfit)}
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 font-bold rounded-md text-[11px]">
                            {p.marginPercent}%
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 5. VIEW 3: FULL PRICE CHANGE AUDIT HISTORY */}
      {activeView === 'history' && (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden shadow-sm">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              Narx va Tannarx O‘zgarishlari Audit Tarixi
            </h4>
            <span className="text-xs text-zinc-400">{priceHistory.length} ta yozuv</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-3">Vaqti</th>
                  <th className="p-3">Mahsulot</th>
                  <th className="p-3">Eski / Yangi Tannarx</th>
                  <th className="p-3">Eski / Yangi Sotuv</th>
                  <th className="p-3">Marja o‘zgarishi</th>
                  <th className="p-3">O‘zgartiruvchi</th>
                  <th className="p-3">Sababi / Izoh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {priceHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-zinc-400">
                      Hozircha narx o‘zgarishlari tarixi yo‘q
                    </td>
                  </tr>
                ) : (
                  priceHistory.map((h) => (
                    <tr key={h.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                      <td className="p-3 text-zinc-400 whitespace-nowrap">
                        {new Date(h.created_at).toLocaleString('uz-UZ')}
                      </td>
                      <td className="p-3 font-semibold text-zinc-900 dark:text-zinc-100">
                        {h.product_name}
                      </td>
                      <td className="p-3 font-mono">
                        <span className="text-zinc-400 line-through mr-1">
                          {formatMoney(h.old_cost_price)}
                        </span>
                        <ChevronRight className="w-3 h-3 inline text-zinc-400" />
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          {formatMoney(h.new_cost_price)}
                        </span>
                      </td>
                      <td className="p-3 font-mono">
                        <span className="text-zinc-400 line-through mr-1">
                          {formatMoney(h.old_selling_price)}
                        </span>
                        <ChevronRight className="w-3 h-3 inline text-zinc-400" />
                        <span className="font-bold text-zinc-900 dark:text-zinc-100">
                          {formatMoney(h.new_selling_price)}
                        </span>
                      </td>
                      <td className="p-3">
                        <span
                          className={`font-bold ${
                            h.new_margin >= h.old_margin ? 'text-emerald-600' : 'text-amber-600'
                          }`}
                        >
                          {h.old_margin}% → {h.new_margin}%
                        </span>
                      </td>
                      <td className="p-3 font-medium text-zinc-600 dark:text-zinc-400">
                        {h.changed_by} ({h.changed_by_role || 'admin'})
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-medium rounded text-[10px]">
                          {h.reason}
                        </span>
                        {h.comment && (
                          <p className="text-[10px] text-zinc-400 mt-0.5">{h.comment}</p>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. MODAL: EDIT SINGLE PRODUCT PRICING & COST */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 w-full max-w-lg rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden animate-scale-up">
            {/* Modal Header */}
            <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-600 font-bold">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                    Narx va Tannarxni O‘zgartirish
                  </h3>
                  <p className="text-xs text-zinc-400">{editingProduct.productNameUz}</p>
                </div>
              </div>
              <button
                onClick={() => setEditingProduct(null)}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:bg-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveProductPricing} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Tannarx (Cost Price) *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      required
                      min={0}
                      step={100}
                      value={editCostPrice}
                      onChange={(e) => setEditCostPrice(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-zinc-400">
                      so‘m
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Sotuv Narxi (Selling Price) *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      required
                      min={100}
                      step={100}
                      value={editSellingPrice}
                      onChange={(e) => setEditSellingPrice(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-zinc-400">
                      so‘m
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Eski Narx (Aksiya / Chiziqli narx uchun)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={editOldPrice}
                    onChange={(e) => setEditOldPrice(e.target.value)}
                    placeholder="Masalan: 20000"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-zinc-400">
                    so‘m
                  </span>
                </div>
              </div>

              {/* Real-time Profit Preview Box */}
              <div className="p-3.5 bg-zinc-50 dark:bg-zinc-800/80 rounded-2xl border border-zinc-200 dark:border-zinc-700/80 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-500">Kutilayotgan birlik foyda:</span>
                  <span
                    className={`font-mono font-bold ${
                      editPreview.unitGrossProfit > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : editPreview.unitGrossProfit === 0
                        ? 'text-amber-500'
                        : 'text-red-500'
                    }`}
                  >
                    {editPreview.unitGrossProfit > 0 ? '+' : ''}
                    {formatMoney(editPreview.unitGrossProfit)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-500">Marja (Margin %):</span>
                  <span className="font-bold font-mono text-zinc-900 dark:text-zinc-100">
                    {editPreview.profitMarginPercent}%
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-500">Ustama (Markup %):</span>
                  <span className="font-bold font-mono text-zinc-700 dark:text-zinc-300">
                    {editPreview.markupPercent}%
                  </span>
                </div>

                {editPreview.status === 'negative_profit' && (
                  <div className="p-2 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl text-[11px] text-red-600 dark:text-red-400 font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>DIQQAT: Sotuv narxi tannarxdan past (Zarar bilan sotilmoqda)!</span>
                  </div>
                )}
                {editPreview.status === 'zero_profit' && (
                  <div className="p-2 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-xl text-[11px] text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>DIQQAT: Foyda 0 so‘m (Tannarxida sotilmoqda)!</span>
                  </div>
                )}
              </div>

              {/* Audit Reason & Comments */}
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  O‘zgartirish Sababi (Audit uchun majburiy) *
                </label>
                <select
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value as PriceChangeReason)}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="Supplier price increased">Yetkazib beruvchi narxi oshdi (Tannarx oshishi)</option>
                  <option value="Supplier price decreased">Yetkazib beruvchi arzonlashtirdi</option>
                  <option value="Promotion / Sale">Aksiya / Chegirma</option>
                  <option value="Flash sale">Tezkor arzonlashtirish (Flash sale)</option>
                  <option value="Market competition adjustment">Bozor raqobati bo‘yicha to‘g‘rilash</option>
                  <option value="Price correction">Xatolikni tuzatish</option>
                  <option value="Periodic revision">Muntazam narx ko‘rib chiqilishi</option>
                  <option value="Currency fluctuation">Valyuta / Inflyatsiya ta‘siri</option>
                  <option value="Other">Boshqa sabab</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Qo‘shimcha Izoh (Ixtiyoriy)
                </label>
                <textarea
                  rows={2}
                  value={editComment}
                  onChange={(e) => setEditComment(e.target.value)}
                  placeholder="Audit uchun qo‘shimcha ma’lumot..."
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 rounded-xl text-xs font-bold text-zinc-700 dark:text-zinc-300 transition-colors"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 rounded-xl text-xs font-bold text-white shadow-sm flex items-center gap-1.5 transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>Saqlash & Auditga kiritish</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. MODAL: BULK PRICE UPDATE */}
      {isBulkModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 w-full max-w-lg rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden animate-scale-up">
            <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-100 dark:bg-indigo-950 flex items-center justify-center text-indigo-600 font-bold">
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                    Ommaviy Narxlarni Yangilash
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Bir vaqtning o‘zida bir nechta mahsulot narxlarini o‘zgartirish
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsBulkModalOpen(false)}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:bg-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteBulkUpdate} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Qaysi bo‘lim mahsulotlariga qo‘llanilsin?
                </label>
                <select
                  value={bulkCategoryId}
                  onChange={(e) => setBulkCategoryId(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:outline-none"
                >
                  <option value="all">Barcha bo‘limlar (Butun katalog)</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_uz || c.nameUz}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Nimani o‘zgartirish kerak?
                  </label>
                  <select
                    value={bulkTarget}
                    onChange={(e) => setBulkTarget(e.target.value as any)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:outline-none"
                  >
                    <option value="selling_price">Sotuv narxini (Selling Price)</option>
                    <option value="cost_price">Tannarxini (Cost Price)</option>
                    <option value="both">Ikkalasini birgalikda</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    O‘zgartirish turi
                  </label>
                  <select
                    value={bulkType}
                    onChange={(e) => setBulkType(e.target.value as any)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:outline-none"
                  >
                    <option value="percentage">Foizda (+10% / -5%)</option>
                    <option value="fixed_amount">Belgilangan summada (so‘m)</option>
                    <option value="target_margin">Maqsadli marja % ga moslash</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Qiymat (Value)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step={bulkType === 'percentage' ? 0.5 : 100}
                    value={bulkValue}
                    onChange={(e) => setBulkValue(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400 font-bold">
                    {bulkType === 'percentage' || bulkType === 'target_margin' ? '%' : 'so‘m'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    Yaxlitlash (Rounding)
                  </label>
                  <select
                    value={bulkRounding}
                    onChange={(e) => setBulkRounding(e.target.value as any)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:outline-none"
                  >
                    <option value="100">100 so‘mgacha</option>
                    <option value="500">500 so‘mgacha</option>
                    <option value="1000">1,000 so‘mgacha</option>
                    <option value="none">Yaxlitlanmasin</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                    O‘zgartirish Sababi *
                  </label>
                  <input
                    type="text"
                    required
                    value={bulkReason}
                    onChange={(e) => setBulkReason(e.target.value)}
                    placeholder="Masalan: Inflyatsiya tuzatish"
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsBulkModalOpen(false)}
                  className="px-4 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 rounded-xl text-xs font-bold text-zinc-700 dark:text-zinc-300 transition-colors"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 rounded-xl text-xs font-bold text-white shadow-sm flex items-center gap-1.5 transition-colors"
                >
                  <Sliders className="w-4 h-4" />
                  <span>Ommaviy Yangilashni Bajarish</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. MODAL: INDIVIDUAL PRODUCT AUDIT HISTORY */}
      {historyTargetProduct && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 w-full max-w-2xl rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden animate-scale-up">
            <div className="p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <img
                  src={historyTargetProduct.image}
                  alt={historyTargetProduct.productNameUz}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700"
                />
                <div>
                  <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                    Narxlar Tarixi Audit Logi
                  </h3>
                  <p className="text-xs text-zinc-400">{historyTargetProduct.productNameUz}</p>
                </div>
              </div>
              <button
                onClick={() => setHistoryTargetProduct(null)}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:bg-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 max-h-96 overflow-y-auto space-y-3">
              {pricingService.getPriceHistory(historyTargetProduct.productId).length === 0 ? (
                <p className="text-center text-xs text-zinc-400 py-6">
                  Ushbu mahsulot uchun narx o‘zgarishlari tarixi yo‘q
                </p>
              ) : (
                pricingService
                  .getPriceHistory(historyTargetProduct.productId)
                  .map((entry) => (
                    <div
                      key={entry.id}
                      className="p-3.5 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700/60 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between text-zinc-500">
                        <span className="font-semibold flex items-center gap-1">
                          <User className="w-3.5 h-3.5" />
                          {entry.changed_by} ({entry.changed_by_role || 'admin'})
                        </span>
                        <span className="text-[11px]">
                          {new Date(entry.created_at).toLocaleString('uz-UZ')}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-zinc-400 text-[11px]">Tannarx:</span>
                          <p className="font-mono font-bold text-zinc-700 dark:text-zinc-300">
                            {formatMoney(entry.old_cost_price)} → {formatMoney(entry.new_cost_price)}
                          </p>
                        </div>
                        <div>
                          <span className="text-zinc-400 text-[11px]">Sotuv narxi:</span>
                          <p className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
                            {formatMoney(entry.old_selling_price)} → {formatMoney(entry.new_selling_price)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 border-t border-zinc-200/60 dark:border-zinc-700/60 text-[11px]">
                        <span className="font-medium text-zinc-600 dark:text-zinc-400">
                          Sababi: <b className="text-zinc-900 dark:text-zinc-100">{entry.reason}</b>
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          Marja: {entry.new_margin}%
                        </span>
                      </div>
                      {entry.comment && (
                        <p className="text-[11px] text-zinc-500 italic">"{entry.comment}"</p>
                      )}
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
