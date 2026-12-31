import React from 'react';
import {
  TrendingUp,
  ShoppingBag,
  Clock,
  Truck,
  CheckCircle2,
  Package,
  AlertTriangle,
  Users,
  Plus,
  RefreshCw,
  Layers,
  Search,
  HelpCircle,
  BellRing,
} from 'lucide-react';
import { adminService } from '../../services/adminService';
import { searchEngine } from '../../services/searchEngine';
import { reorderService } from '../../services/reorderService';
import { pricingService } from '../../services/pricingService';
import { useApp } from '../../context/AppContext';
import { Product } from '../../types';
import { RotateCcw, DollarSign, Percent, Sparkles, ArrowRight } from 'lucide-react';

interface AdminDashboardTabProps {
  onNavigateTab: (
    tab: 'products' | 'pricing' | 'alerts' | 'analytics' | 'categories' | 'orders' | 'customers' | 'settings'
  ) => void;
  onOpenAddProduct: () => void;
  onEditProduct: (product: Product) => void;
}

export const AdminDashboardTab: React.FC<AdminDashboardTabProps> = ({
  onNavigateTab,
  onOpenAddProduct,
  onEditProduct,
}) => {
  const { formatMoney, showToast, language } = useApp();
  const stats = adminService.getDashboardStats();
  const profitAnalytics = pricingService.getProfitAnalytics('all');
  const pricingOverview = pricingService.getPricingOverview();

  const handleResetFactory = () => {
    if (
      window.confirm(
        'Barcha ma‘lumotlarni dastlabki holatga qaytarishni xohlaysizmi? (Barcha qo‘shilgan buyurtmalar va mahsulotlar tozalanishi mumkin)'
      )
    ) {
      adminService.resetDatabaseToInitial();
      showToast(language === 'uz' ? 'Tizim qayta tiklandi' : 'Данные сброшены', 'info');
    }
  };

  return (
    <div className="space-y-6">
      {/* Sahar Admin 9.3.7 Quick Access */}
      <div className="bg-gradient-to-r from-red-50 via-amber-50 to-emerald-50 dark:from-red-950/40 dark:via-zinc-900 dark:to-emerald-950/30 border border-red-200 dark:border-red-900/50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-black uppercase">
              9.3.7 YANGI
            </span>
            <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Yangilangan Sahar Admin &amp; Kassa
            </span>
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
            Kassirlar savdosi, KPI, smena (kupyura sanash) va kassa xavfsizligi paneli.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/sahar-admin"
            className="px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold hover:opacity-90 transition-opacity"
          >
            Dashboard
          </a>
          <a
            href="/sahar-admin/kassa"
            className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-colors"
          >
            Kassa
          </a>
          <a
            href="/sahar-admin/kpi"
            className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
          >
            KPI
          </a>
          <a
            href="/sahar-admin/nazorat"
            className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors"
          >
            Xavfsizlik
          </a>
        </div>
      </div>

      {/* Top Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* Today's Sales */}
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
          <div className="flex items-center justify-between text-zinc-500 text-xs mb-2">
            <span>Bugungi tushum</span>
            <div className="w-7 h-7 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
            {formatMoney(stats.todaySalesAmount)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {stats.todayOrdersCount} ta buyurtma bugun
          </div>
        </div>

        {/* Total Sales */}
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
          <div className="flex items-center justify-between text-zinc-500 text-xs mb-2">
            <span>Jami savdo</span>
            <div className="w-7 h-7 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
            {formatMoney(stats.totalSalesAmount)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {stats.totalOrdersCount} ta jami buyurtma
          </div>
        </div>

        {/* New Orders Badge */}
        <div
          onClick={() => onNavigateTab('orders')}
          className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-amber-200 dark:border-amber-900/50 shadow-sm cursor-pointer hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center justify-between text-zinc-500 text-xs mb-2">
            <span className="font-semibold text-amber-600 dark:text-amber-400">Yangi buyurtmalar</span>
            <div className="w-7 h-7 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
            {stats.newOrdersCount}
          </div>
          <div className="text-[11px] text-amber-600/80 mt-1 flex items-center gap-1">
            Ko‘rish va qabul qilish →
          </div>
        </div>

        {/* Active In Delivery */}
        <div
          onClick={() => onNavigateTab('orders')}
          className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-blue-200 dark:border-blue-900/50 shadow-sm cursor-pointer hover:border-blue-400 transition-colors"
        >
          <div className="flex items-center justify-between text-zinc-500 text-xs mb-2">
            <span className="font-semibold text-blue-600 dark:text-blue-400">Yetkazilmoqda</span>
            <div className="w-7 h-7 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400">
            {stats.inDeliveryOrdersCount}
          </div>
          <div className="text-[11px] text-blue-600/80 mt-1 flex items-center gap-1">
            Kuryer yo‘lda
          </div>
        </div>
      </div>

      {/* Profit & Margin Performance Banner (Phase 21) */}
      <div className="p-4 bg-gradient-to-br from-emerald-900/10 via-emerald-600/5 to-teal-900/10 dark:from-emerald-950/40 dark:via-zinc-900 dark:to-emerald-900/20 border border-emerald-500/20 rounded-3xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-md shadow-emerald-600/20">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-sm text-zinc-900 dark:text-zinc-100">
                  📈 Foyda & Marja Ko‘rsatkichlari (Phase 21)
                </h3>
                <span className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold rounded-full uppercase">
                  Avtoritativ
                </span>
              </div>
              <p className="text-xs text-zinc-500">
                Haqiqiy buyurtmalar bo‘yicha hisoblangan yalpi daromad va mahsulotlar tannarxi
              </p>
            </div>
          </div>

          <button
            onClick={() => onNavigateTab('pricing')}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all self-start sm:self-auto"
          >
            <span>Tannarx va Foyda Boshqaruvi</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="bg-white/80 dark:bg-zinc-900/80 p-3 rounded-2xl border border-emerald-500/10 backdrop-blur-sm">
            <span className="text-[11px] font-medium text-zinc-500">Real Yalpi Foyda</span>
            <p className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
              +{formatMoney(profitAnalytics.totalGrossProfit)}
            </p>
            <p className="text-[10px] text-zinc-400 mt-0.5">
              Marja: <b>{profitAnalytics.grossMarginPercent}%</b>
            </p>
          </div>

          <div className="bg-white/80 dark:bg-zinc-900/80 p-3 rounded-2xl border border-emerald-500/10 backdrop-blur-sm">
            <span className="text-[11px] font-medium text-zinc-500">Haqiqiy Tannarx (COGS)</span>
            <p className="text-base font-black text-amber-600 dark:text-amber-400 font-mono mt-0.5">
              {formatMoney(profitAnalytics.totalCOGS)}
            </p>
            <p className="text-[10px] text-zinc-400 mt-0.5">Sotilgan tovarlar tannarxi</p>
          </div>

          <div className="bg-white/80 dark:bg-zinc-900/80 p-3 rounded-2xl border border-emerald-500/10 backdrop-blur-sm">
            <span className="text-[11px] font-medium text-zinc-500">Ombor Potensial Foydasi</span>
            <p className="text-base font-black text-indigo-600 dark:text-indigo-400 font-mono mt-0.5">
              {formatMoney(pricingOverview.potentialGrossProfit)}
            </p>
            <p className="text-[10px] text-zinc-400 mt-0.5">O‘rtacha marja: {pricingOverview.averageMargin}%</p>
          </div>

          <div className="bg-white/80 dark:bg-zinc-900/80 p-3 rounded-2xl border border-emerald-500/10 backdrop-blur-sm">
            <span className="text-[11px] font-medium text-zinc-500">Katalog Holati</span>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs font-bold text-emerald-600">🟢 {pricingOverview.healthyCount}</span>
              <span className="text-xs font-bold text-amber-600">🟡 {pricingOverview.lowMarginCount}</span>
              {pricingOverview.negativeProfitCount > 0 && (
                <span className="text-xs font-bold text-red-600">🔴 {pricingOverview.negativeProfitCount}</span>
              )}
            </div>
            <p className="text-[10px] text-zinc-400 mt-0.5">Sog‘lom / Kam marja</p>
          </div>
        </div>
      </div>

      {/* Secondary Stats & Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div
          onClick={() => onNavigateTab('products')}
          className="bg-zinc-50 dark:bg-zinc-800/60 p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-700/60 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all flex items-center gap-3"
        >
          <div className="w-9 h-9 rounded-xl bg-red-100 dark:bg-red-950 text-red-600 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-zinc-500">Mahsulotlar</div>
            <div className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              {stats.totalProductsCount} xil
            </div>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab('categories')}
          className="bg-zinc-50 dark:bg-zinc-800/60 p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-700/60 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all flex items-center gap-3"
        >
          <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950 text-amber-600 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-zinc-500">Bo‘limlar</div>
            <div className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              {stats.totalCategoriesCount} ta
            </div>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab('customers')}
          className="bg-zinc-50 dark:bg-zinc-800/60 p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-700/60 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all flex items-center gap-3"
        >
          <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-zinc-500">Mijozlar</div>
            <div className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              {stats.totalCustomersCount} nafar
            </div>
          </div>
        </div>

        <div
          onClick={() => onNavigateTab('orders')}
          className="bg-zinc-50 dark:bg-zinc-800/60 p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-700/60 cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all flex items-center gap-3"
        >
          <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-zinc-500">Yetkazilgan</div>
            <div className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              {stats.completedOrdersCount} ta
            </div>
          </div>
        </div>
      </div>

      {/* Quick Action Bar */}
      <div className="p-4 bg-gradient-to-r from-red-600 to-red-700 rounded-2xl text-white shadow-md flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-sm">Tezkor amallar</h3>
          <p className="text-xs text-red-100">Yangi tovarlar va buyurtmalarni boshqaring</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenAddProduct}
            className="px-3 py-2 bg-white text-red-600 hover:bg-red-50 active:scale-95 transition-all text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Mahsulot qo‘shish</span>
          </button>
          <button
            onClick={handleResetFactory}
            className="px-3 py-2 bg-red-800/60 hover:bg-red-800 text-white text-xs font-medium rounded-xl flex items-center gap-1.5 transition-colors"
            title="Dastlabki bazani tiklash"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Tiklash</span>
          </button>
        </div>
      </div>

      {/* Low Stock Warning Section */}
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <AlertTriangle className="w-3.5 h-3.5" />
            </div>
            <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
              Kam qolgan mahsulotlar ({stats.lowStockProducts.length})
            </h3>
          </div>
          <button
            onClick={() => onNavigateTab('alerts')}
            className="text-xs text-amber-600 dark:text-amber-400 hover:underline font-bold flex items-center gap-1"
          >
            <span>Alertlar Markazi →</span>
          </button>
        </div>

        {stats.lowStockProducts.length === 0 ? (
          <p className="text-xs text-zinc-400 py-3 text-center">
            Barcha mahsulotlar omborda yetarli miqdorda mavjud.
          </p>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {stats.lowStockProducts.slice(0, 5).map((prod) => {
              const stock = prod.stock_quantity !== undefined ? prod.stock_quantity : (prod.stockQuantity || 0);
              return (
                <div key={prod.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={prod.image}
                      alt={prod.name_uz}
                      className="w-10 h-10 rounded-xl object-cover border border-zinc-100 dark:border-zinc-800 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {prod.name_uz}
                      </div>
                      <div className="text-[11px] text-zinc-400">{formatMoney(prod.price)}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                        stock <= 5
                          ? 'bg-red-100 dark:bg-red-950/80 text-red-600'
                          : 'bg-amber-100 dark:bg-amber-950/80 text-amber-600'
                      }`}
                    >
                      {stock} {prod.unit}
                    </span>
                    <button
                      onClick={() => onEditProduct(prod)}
                      className="px-2.5 py-1 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-semibold rounded-lg transition-colors"
                    >
                      Oshirish
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Search Analytics & Customer Demand (Smart Product Intelligence) */}
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center">
              <Search className="w-3.5 h-3.5" />
            </div>
            <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
              Qidiruv statistikasi va Mijozlar talabi
            </h3>
          </div>
          <span className="text-[11px] px-2.5 py-0.5 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 font-bold rounded-full">
            Real vaqtda
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Top Searched Queries */}
          <div className="p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl border border-zinc-100 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-zinc-700 dark:text-zinc-300">
              <span>🔥 Eng ko‘p qidirilgan so‘rovlar</span>
              <span className="text-zinc-400 text-[10px]">Soni</span>
            </div>
            <div className="space-y-1.5">
              {[
                { q: 'coca-cola', count: 48 },
                { q: 'tandir non', count: 35 },
                { q: 'kartoshka', count: 29 },
                { q: 'fairy', count: 22 },
                { q: 'alpen gold', count: 18 },
              ].map((item, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs py-1 px-2 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-100 dark:border-zinc-800">
                  <span className="font-medium text-zinc-800 dark:text-zinc-200 capitalize">
                    {idx + 1}. {item.q}
                  </span>
                  <span className="font-bold text-blue-600 dark:text-blue-400 text-[11px]">
                    {item.count} marta
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Missing Products / Zero-Result Demand */}
          <div className="p-3 bg-amber-50/50 dark:bg-amber-950/20 rounded-xl border border-amber-200/60 dark:border-amber-900/40 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-amber-900 dark:text-amber-300">
              <span className="flex items-center gap-1">
                <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
                <span>Katalogda yo‘q tovarlar (Mijozlar so‘ragan)</span>
              </span>
            </div>
            <div className="space-y-1.5">
              {[
                { q: 'Lavash xamiri', count: 14, tip: 'Katalogga qo‘shish tavsiya etiladi' },
                { q: 'Qatiq 1L', count: 9, tip: 'Sut mahsulotlari bo‘limiga' },
                { q: 'Choy Lipton', count: 6, tip: 'Choylar bo‘limiga' },
              ].map((item, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs py-1 px-2 bg-white dark:bg-zinc-900 rounded-lg border border-amber-100 dark:border-amber-900/30">
                  <div>
                    <span className="font-bold text-zinc-800 dark:text-zinc-200">{item.q}</span>
                    <span className="block text-[10px] text-zinc-400">{item.tip}</span>
                  </div>
                  <span className="font-extrabold text-amber-600 text-[11px]">
                    {item.count} so‘rov
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Top Favorited Products & Customer Loyalty */}
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-red-500/10 text-red-600 flex items-center justify-center">
              <BellRing className="w-3.5 h-3.5" />
            </div>
            <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
              ❤️ Sevimlilar va Mijozlar Qiziqishi (Top Favorited)
            </h3>
          </div>
          <span className="text-[11px] px-2.5 py-0.5 bg-red-50 dark:bg-red-950 text-red-600 font-bold rounded-full">
            Avtomatik bildirishnomalar faol
          </span>
        </div>

        <div className="p-3 bg-red-50/40 dark:bg-red-950/20 rounded-xl border border-red-100 dark:border-red-900/30">
          <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed mb-3">
            💡 <strong>Avtomatik narx pasayishi va ombor xabarnomalari:</strong> Ushbu mahsulotlarga chegirma belgilansa yoki ular qayta omborga kirsa, ularni sevimli qilgan har bir mijozga Telegram bot orqali shaxsiy xabar yuboriladi.
          </p>

          <div className="divide-y divide-red-100/60 dark:divide-red-900/20">
            {[
              { name: 'Issiq non (Tandir)', count: 42, custCount: 38, price: 3000, inStock: true },
              { name: 'Coca-Cola Classic 1.5L', count: 35, custCount: 31, price: 14000, inStock: true },
              { name: 'Fairy Qaldirg‘och 450ml', count: 28, custCount: 26, price: 16000, inStock: true },
              { name: 'Banan Ekvador (1 kg)', count: 24, custCount: 22, price: 24000, inStock: true },
              { name: 'Alpen Gold Shokolad', count: 19, custCount: 18, price: 12000, inStock: false },
            ].map((item, idx) => (
              <div key={idx} className="py-2 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-zinc-400 w-4">{idx + 1}.</span>
                  <div>
                    <span className="font-bold text-zinc-800 dark:text-zinc-200">{item.name}</span>
                    <span className="block text-[10px] text-zinc-400">
                      {formatMoney(item.price)} • {item.inStock ? 'Omborda mavjud' : '⚠️ Omborda tugagan'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 bg-red-100 text-red-700 font-extrabold rounded-md text-[11px]">
                    ❤️ {item.count} ta saqlangan
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Reorder Analytics & Repeat Purchases */}
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <RotateCcw className="w-3.5 h-3.5" />
            </div>
            <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
              🔁 Qayta Buyurtmalar Tahlili & Mijozlar Sadoqati (Reorder Analytics)
            </h3>
          </div>
          <span className="text-[11px] px-2.5 py-0.5 bg-emerald-50 dark:bg-emerald-950 text-emerald-600 font-bold rounded-full">
            Smart Reorder Engine
          </span>
        </div>

        {(() => {
          const reorderStats = reorderService.getReorderAnalytics();
          return (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-stone-50 dark:bg-zinc-800/50 p-2.5 rounded-xl border border-stone-200 dark:border-zinc-700">
                  <div className="text-[10px] text-stone-500 font-medium">Qayta buyurtmalar</div>
                  <div className="text-base font-black text-stone-900 dark:text-white">
                    {reorderStats.totalReordersCount} ta
                  </div>
                </div>
                <div className="bg-stone-50 dark:bg-zinc-800/50 p-2.5 rounded-xl border border-stone-200 dark:border-zinc-700">
                  <div className="text-[10px] text-stone-500 font-medium">Qayta buyurtma ulushi</div>
                  <div className="text-base font-black text-emerald-600">
                    {reorderStats.reorderSharePercentage}%
                  </div>
                </div>
                <div className="bg-stone-50 dark:bg-zinc-800/50 p-2.5 rounded-xl border border-stone-200 dark:border-zinc-700">
                  <div className="text-[10px] text-stone-500 font-medium">Qayta buyurtma tushumi</div>
                  <div className="text-base font-black text-red-600">
                    {formatMoney(reorderStats.totalReordersRevenue)}
                  </div>
                </div>
                <div className="bg-stone-50 dark:bg-zinc-800/50 p-2.5 rounded-xl border border-stone-200 dark:border-zinc-700">
                  <div className="text-[10px] text-stone-500 font-medium">Doimiy mijozlar</div>
                  <div className="text-base font-black text-indigo-600">
                    {reorderStats.reorderCustomersCount} ta
                  </div>
                </div>
              </div>

              {reorderStats.topReorderedProducts && reorderStats.topReorderedProducts.length > 0 && (
                <div className="p-3 bg-stone-50/70 dark:bg-zinc-800/30 rounded-xl border border-stone-200 dark:border-zinc-800 space-y-2">
                  <div className="text-xs font-bold text-stone-800 dark:text-stone-200">
                    Eng ko‘p qayta xarid qilingan mahsulotlar (Top Reordered):
                  </div>
                  <div className="space-y-1.5">
                    {reorderStats.topReorderedProducts.slice(0, 5).map((item, idx) => (
                      <div
                        key={item.product.id}
                        className="flex items-center justify-between text-xs py-1 px-2 bg-white dark:bg-zinc-900 rounded-lg border border-stone-100 dark:border-zinc-800"
                      >
                        <span className="font-semibold text-stone-800 dark:text-stone-200">
                          {idx + 1}. {item.product.nameUz || item.product.name_uz}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-stone-400">
                            {item.totalQuantityReordered} dona jami
                          </span>
                          <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 font-bold rounded text-[10px]">
                            {item.reorderCount} marta qayta olingan
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
