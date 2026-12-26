import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  RefreshCw,
  Bell,
  Sliders,
  Search,
  Filter,
  Plus,
  Minus,
  ArrowRight,
  TrendingDown,
  Clock,
  Send,
  Eye,
  Check,
  Trash2,
  Package,
  Layers,
  History,
  Info,
} from 'lucide-react';
import { db } from '../../services/database';
import { inventoryAlertService } from '../../services/inventoryAlertService';
import {
  InventoryAlert,
  InventoryAlertType,
  InventoryAlertStatus,
  InventoryAlertSettings,
  Product,
  InventoryMovement,
} from '../../types';
import { useApp } from '../../context/AppContext';

export const InventoryAlertCenter: React.FC = () => {
  const { showToast } = useApp();

  const [alerts, setAlerts] = useState<InventoryAlert[]>(() => db.getInventoryAlerts());
  const [settings, setSettings] = useState<InventoryAlertSettings>(() =>
    db.getInventoryAlertSettings()
  );
  const [products, setProducts] = useState<Product[]>(() => db.getProducts());
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'ACTIVE' | 'OUT_OF_STOCK' | 'LOW_STOCK' | 'RESOLVED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProductMovements, setSelectedProductMovements] = useState<{
    product: Product;
    movements: InventoryMovement[];
  } | null>(null);

  // Quick Stock Adjust Modal State
  const [adjustingProduct, setAdjustingProduct] = useState<Product | null>(null);
  const [adjustAmount, setAdjustAmount] = useState<number>(10);
  const [adjustReason, setAdjustReason] = useState<string>('Omborni to‘ldirish (Kirim)');
  const [adjustType, setAdjustType] = useState<'MANUAL_INCREASE' | 'MANUAL_DECREASE' | 'ADJUSTMENT'>('MANUAL_INCREASE');

  // Settings Modal
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [tempSettings, setTempSettings] = useState<InventoryAlertSettings>(settings);

  // Real-time synchronization with Database
  useEffect(() => {
    const unsubscribe = db.subscribe(() => {
      setAlerts(db.getInventoryAlerts());
      setSettings(db.getInventoryAlertSettings());
      setProducts(db.getProducts());
    });
    return () => unsubscribe();
  }, []);

  // Filtered Alerts
  const filteredAlerts = useMemo(() => {
    return alerts
      .filter((alt) => {
        if (activeFilter === 'ACTIVE') return alt.status === 'ACTIVE';
        if (activeFilter === 'OUT_OF_STOCK') return alt.type === 'OUT_OF_STOCK' && alt.status !== 'RESOLVED';
        if (activeFilter === 'LOW_STOCK') return alt.type === 'LOW_STOCK' && alt.status !== 'RESOLVED';
        if (activeFilter === 'RESOLVED') return alt.status === 'RESOLVED' || alt.status === 'ACKNOWLEDGED';
        return true;
      })
      .filter((alt) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        const prod = products.find((p) => p.id === alt.product_id);
        const name = (alt.product_name || prod?.name_uz || prod?.nameUz || '').toLowerCase();
        const sku = (alt.sku || prod?.sku || '').toLowerCase();
        return name.includes(q) || sku.includes(q);
      })
      .sort((a, b) => new Date(b.triggered_at || b.created_at).getTime() - new Date(a.triggered_at || a.created_at).getTime());
  }, [alerts, activeFilter, searchQuery, products]);

  // Statistics
  const activeCount = alerts.filter((a) => a.status === 'ACTIVE').length;
  const outOfStockCount = alerts.filter((a) => a.type === 'OUT_OF_STOCK' && a.status === 'ACTIVE').length;
  const lowStockCount = alerts.filter((a) => a.type === 'LOW_STOCK' && a.status === 'ACTIVE').length;
  const resolvedCount = alerts.filter((a) => a.status === 'RESOLVED').length;

  const handleAcknowledge = (alertId: string) => {
    const res = inventoryAlertService.acknowledgeAlert(alertId, { id: 'adm-admin', name: 'Admin Panel' });
    if (res) {
      showToast('Ogohlantirish ko‘rib chiqildi deb belgilandi', 'info');
    }
  };

  const handleResolve = (alertId: string) => {
    const res = inventoryAlertService.resolveAlert(alertId, { id: 'adm-admin', name: 'Admin Panel' });
    if (res) {
      showToast('Ogohlantirish yopildi (hal qilindi)', 'success');
    }
  };

  const handleDeleteAlert = (alertId: string) => {
    db.deleteInventoryAlert(alertId);
    showToast('Ogohlantirish ro‘yxatdan o‘chirildi', 'info');
  };

  const handleOpenStockAdjust = (productId: string) => {
    const prod = db.getProductById(productId);
    if (prod) {
      setAdjustingProduct(prod);
      setAdjustAmount(prod.low_stock_threshold ? prod.low_stock_threshold * 2 : 20);
      setAdjustReason('Omborga mahsulot yetkazib berildi (Kirim)');
      setAdjustType('MANUAL_INCREASE');
    }
  };

  const handleSaveStockAdjust = () => {
    if (!adjustingProduct) return;
    const qty = Number(adjustAmount);
    if (isNaN(qty) || qty <= 0) {
      showToast('Miqdorni to‘g‘ri kiriting', 'warning');
      return;
    }

    const effectiveDiff = adjustType === 'MANUAL_DECREASE' ? -qty : qty;
    const res = db.adjustProductStock(
      adjustingProduct.id,
      effectiveDiff,
      adjustReason,
      { name: 'Bosh Administrator' },
      adjustType
    );

    if (res.success) {
      showToast(
        `${adjustingProduct.name_uz} qoldig‘i yangilandi: ${res.product?.stock_quantity} dona`,
        'success'
      );

      // Auto resolve active alerts for this product if stock is now healthy
      if (res.product && res.product.stock_quantity > (res.product.low_stock_threshold || 10)) {
        const matchingAlerts = alerts.filter(
          (a) => a.product_id === adjustingProduct.id && a.status !== 'RESOLVED'
        );
        matchingAlerts.forEach((a) => inventoryAlertService.resolveAlert(a.id, { id: 'adm-admin', name: 'Qoldiq to‘ldirildi' }));
      }

      setAdjustingProduct(null);
    } else {
      showToast(res.error || 'Qoldiqni o‘zgartirib bo‘lmadi', 'warning');
    }
  };

  const handleSaveSettings = () => {
    db.updateInventoryAlertSettings(tempSettings);
    setSettings(tempSettings);
    setIsSettingsOpen(false);
    showToast('Ogohlantirish sozlamalari muvaffaqiyatli saqlandi', 'success');
  };

  const handleOpenMovements = (product: Product) => {
    const movs = db.getInventoryMovements(product.id, 50);
    setSelectedProductMovements({ product, movements: movs });
  };

  const handleRunFullScan = async () => {
    showToast('Barcha mahsulotlar ombor qoldiqlari tekshirilmoqda...', 'info');
    let triggered = 0;
    for (const p of products) {
      const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
      const res = await inventoryAlertService.checkAndTriggerStockAlerts(
        p.id,
        stock,
        stock,
        'manual'
      );
      if (res) triggered++;
    }
    showToast(
      triggered > 0
        ? `Tekshiruv yakunlandi: ${triggered} ta mahsulotga ogohlantirish berildi`
        : 'Barcha qoldiqlar tekshirildi, yangi ogohlantirishlar yo‘q',
      'success'
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & KPI Summary Cards */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-black text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="p-1.5 bg-amber-500/10 text-amber-600 rounded-xl">
                <Bell className="w-5 h-5" />
              </span>
              20-BOSQICH: Kam Qolgan Mahsulot Alertlari
            </h3>
            {activeCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-red-500 text-white animate-pulse">
                {activeCount} ta faol
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Real-time ombor qoldiqlari tahlili, Telegram Bot ogohlantirishlari va avtomatik holat boshqaruvi.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRunFullScan}
            className="px-3 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
            title="Omborni to‘liq tekshirish"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Qoldiqlarni tekshirish</span>
          </button>

          <button
            onClick={() => {
              setTempSettings(settings);
              setIsSettingsOpen(true);
            }}
            className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm shadow-amber-500/20"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Chegara & Sozlamalar</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div
          onClick={() => setActiveFilter('ACTIVE')}
          className={`cursor-pointer p-4 rounded-2xl border transition-all ${
            activeFilter === 'ACTIVE'
              ? 'bg-red-500/10 border-red-500/30 ring-2 ring-red-500'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-500">Faol Alertlar</span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <p className="text-2xl font-black text-red-600 mt-1">{activeCount}</p>
          <p className="text-[10px] text-zinc-400 mt-0.5">Tezkor e’tibor talab</p>
        </div>

        <div
          onClick={() => setActiveFilter('OUT_OF_STOCK')}
          className={`cursor-pointer p-4 rounded-2xl border transition-all ${
            activeFilter === 'OUT_OF_STOCK'
              ? 'bg-rose-500/10 border-rose-500/30 ring-2 ring-rose-500'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-500">Tugagan (0 dona)</span>
            <AlertOctagon className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-black text-rose-600 mt-1">{outOfStockCount}</p>
          <p className="text-[10px] text-zinc-400 mt-0.5">Katalogda mavjud emas</p>
        </div>

        <div
          onClick={() => setActiveFilter('LOW_STOCK')}
          className={`cursor-pointer p-4 rounded-2xl border transition-all ${
            activeFilter === 'LOW_STOCK'
              ? 'bg-amber-500/10 border-amber-500/30 ring-2 ring-amber-500'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-500">Kam qolgan</span>
            <TrendingDown className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600 mt-1">{lowStockCount}</p>
          <p className="text-[10px] text-zinc-400 mt-0.5">Minimal chegaradan past</p>
        </div>

        <div
          onClick={() => setActiveFilter('RESOLVED')}
          className={`cursor-pointer p-4 rounded-2xl border transition-all ${
            activeFilter === 'RESOLVED'
              ? 'bg-emerald-500/10 border-emerald-500/30 ring-2 ring-emerald-500'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-zinc-500">Yopilgan</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-black text-emerald-600 mt-1">{resolvedCount}</p>
          <p className="text-[10px] text-zinc-400 mt-0.5">To‘ldirilgan / Tasdiqlangan</p>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-zinc-900 p-3 rounded-2xl border border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto scrollbar-none">
          <button
            onClick={() => setActiveFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeFilter === 'ALL'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            Barchasi ({alerts.length})
          </button>
          <button
            onClick={() => setActiveFilter('ACTIVE')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeFilter === 'ACTIVE'
                ? 'bg-red-600 text-white'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            Faollar ({activeCount})
          </button>
          <button
            onClick={() => setActiveFilter('OUT_OF_STOCK')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeFilter === 'OUT_OF_STOCK'
                ? 'bg-rose-600 text-white'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            Tugagan ({outOfStockCount})
          </button>
          <button
            onClick={() => setActiveFilter('LOW_STOCK')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeFilter === 'LOW_STOCK'
                ? 'bg-amber-600 text-white'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            Kam qolgan ({lowStockCount})
          </button>
          <button
            onClick={() => setActiveFilter('RESOLVED')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
              activeFilter === 'RESOLVED'
                ? 'bg-emerald-600 text-white'
                : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            Yopilganlar ({resolvedCount})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Mahsulot nomi yoki SKU..."
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-zinc-800 dark:text-zinc-200"
          />
        </div>
      </div>

      {/* Alerts List */}
      <div className="space-y-2.5">
        {filteredAlerts.length === 0 ? (
          <div className="p-12 text-center bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-500/40 mb-3" />
            <h4 className="font-extrabold text-sm text-zinc-800 dark:text-zinc-200">
              Bu toifada ogohlantirishlar topilmadi
            </h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
              Ombor qoldiqlari minimal chegaralarga mos yoki barcha ogohlantirishlar ko‘rib chiqilgan.
            </p>
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const product = products.find((p) => p.id === alert.product_id);
            const isOutOfStock = alert.type === 'OUT_OF_STOCK';
            const isRestocked = alert.type === 'RESTOCKED';
            const isResolved = alert.status === 'RESOLVED';
            const isAcknowledged = alert.status === 'ACKNOWLEDGED';

            return (
              <div
                key={alert.id}
                className={`p-4 rounded-2xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  isOutOfStock && !isResolved
                    ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/40'
                    : !isResolved
                    ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/40'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 opacity-80'
                }`}
              >
                {/* Left: Product Info & Badge */}
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 font-bold ${
                      isOutOfStock
                        ? 'bg-rose-600 text-white'
                        : isRestocked
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-500 text-white'
                    }`}
                  >
                    {isOutOfStock ? (
                      <AlertOctagon className="w-5 h-5" />
                    ) : isRestocked ? (
                      <Package className="w-5 h-5" />
                    ) : (
                      <AlertTriangle className="w-5 h-5" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center flex-wrap gap-2">
                      <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100">
                        {alert.product_name}
                      </h4>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-mono">
                        {alert.sku}
                      </span>
                      {alert.status === 'ACTIVE' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-red-500 text-white animate-pulse">
                          FAOL
                        </span>
                      )}
                      {alert.status === 'ACKNOWLEDGED' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400">
                          KO‘RIB CHIQILDI
                        </span>
                      )}
                      {alert.status === 'RESOLVED' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400">
                          HAL QILINGAN
                        </span>
                      )}
                    </div>

                    <div className="flex items-center flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
                      <span className="flex items-center gap-1">
                        Joriy qoldiq:
                        <strong
                          className={`font-black ${
                            alert.current_stock <= 0
                              ? 'text-rose-600'
                              : 'text-amber-600'
                          }`}
                        >
                          {alert.current_stock} {alert.unit}
                        </strong>
                      </span>
                      <span className="text-zinc-400">•</span>
                      <span>
                        Min. chegara: <strong>{alert.threshold} {alert.unit}</strong>
                      </span>
                      <span className="text-zinc-400">•</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-zinc-400" />
                        {new Date(alert.triggered_at || alert.created_at).toLocaleTimeString('uz-UZ', {
                          hour: '2-digit',
                          minute: '2-digit',
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                    </div>

                    {alert.acknowledged_by && (
                      <p className="text-[10px] text-blue-600 dark:text-blue-400">
                        Ko‘rib chiqdi: <strong>{alert.acknowledged_by}</strong> ({new Date(alert.acknowledged_at || '').toLocaleTimeString('uz-UZ')})
                      </p>
                    )}
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center flex-wrap gap-2 shrink-0 self-end md:self-center">
                  {product && (
                    <button
                      onClick={() => handleOpenMovements(product)}
                      className="px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold flex items-center gap-1 transition-colors"
                      title="Qoldiqlar harakati tarixi"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Harakatlar</span>
                    </button>
                  )}

                  <button
                    onClick={() => handleOpenStockAdjust(alert.product_id)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Qoldiqni to‘ldirish</span>
                  </button>

                  {alert.status === 'ACTIVE' && (
                    <button
                      onClick={() => handleAcknowledge(alert.id)}
                      className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ko‘rib chiqildi</span>
                    </button>
                  )}

                  {alert.status !== 'RESOLVED' && (
                    <button
                      onClick={() => handleResolve(alert.id)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Yopish</span>
                    </button>
                  )}

                  <button
                    onClick={() => handleDeleteAlert(alert.id)}
                    className="p-1.5 rounded-xl text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                    title="O‘chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Stock Adjustment Modal */}
      {adjustingProduct && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4 animate-scale-in">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Package className="w-5 h-5 text-amber-500" />
                Ombor Qoldig‘ini Yangilash
              </h3>
              <button
                onClick={() => setAdjustingProduct(null)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700/60 flex items-center gap-3">
              <img
                src={adjustingProduct.image}
                alt={adjustingProduct.name_uz}
                className="w-12 h-12 rounded-xl object-cover"
              />
              <div>
                <h4 className="font-extrabold text-xs text-zinc-900 dark:text-zinc-100">
                  {adjustingProduct.name_uz}
                </h4>
                <p className="text-[11px] text-zinc-500 font-mono">
                  {adjustingProduct.sku || 'SKU-000'} • Joriy: <strong>{adjustingProduct.stock_quantity ?? adjustingProduct.stockQuantity ?? 0} {adjustingProduct.unit}</strong>
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                  Amaliyot turi
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustType('MANUAL_INCREASE')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                      adjustType === 'MANUAL_INCREASE'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Kirim (+qo‘shish)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustType('MANUAL_DECREASE')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                      adjustType === 'MANUAL_DECREASE'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                        : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <Minus className="w-3.5 h-3.5" />
                    <span>Chiqim (-kamaytirish)</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                  Miqdor ({adjustingProduct.unit})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm font-bold bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-zinc-900 dark:text-zinc-100"
                  />
                  <span className="text-xs font-bold text-zinc-500 shrink-0">
                    {adjustingProduct.unit}
                  </span>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                  Sabab / Izoh
                </label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Masalan: Ta’minotchidan yangi partiya keldi"
                  className="w-full px-3 py-2 text-xs bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-zinc-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustingProduct(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSaveStockAdjust}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20"
              >
                Tasdiqlash & Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 w-full max-w-md shadow-2xl space-y-4 animate-scale-in">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Sliders className="w-5 h-5 text-amber-500" />
                Alert Sozlamalari
              </h3>
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Global Minimal Chegara (Default Low Stock Threshold)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    value={tempSettings.default_low_stock_threshold}
                    onChange={(e) =>
                      setTempSettings({
                        ...tempSettings,
                        default_low_stock_threshold: Math.max(1, Number(e.target.value)),
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-bold bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-zinc-900 dark:text-zinc-100"
                  />
                  <span className="text-xs text-zinc-500 font-bold shrink-0">dona</span>
                </div>
                <p className="text-[10px] text-zinc-500 mt-1">
                  Qoldiq shu miqdorga tushganda yoki undan oz qolganda ogohlantirish beriladi.
                </p>
              </div>

              <div>
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Takroriy Alert Cooldown (Daqiqalarda)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="5"
                    value={tempSettings.cooldown_minutes}
                    onChange={(e) =>
                      setTempSettings({
                        ...tempSettings,
                        cooldown_minutes: Math.max(5, Number(e.target.value)),
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-bold bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-zinc-900 dark:text-zinc-100"
                  />
                  <span className="text-xs text-zinc-500 font-bold shrink-0">daqiqa</span>
                </div>
                <p className="text-[10px] text-zinc-500 mt-1">
                  Bitta mahsulot bo‘yicha spaming oldini olish uchun oraliq vaqt.
                </p>
              </div>

              <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    Telegram Bot bildirishnomalari
                  </span>
                  <input
                    type="checkbox"
                    checked={tempSettings.telegram_enabled}
                    onChange={(e) =>
                      setTempSettings({ ...tempSettings, telegram_enabled: e.target.checked })
                    }
                    className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                    Ilova ichidagi signallar (In-App)
                  </span>
                  <input
                    type="checkbox"
                    checked={tempSettings.in_app_enabled}
                    onChange={(e) =>
                      setTempSettings({ ...tempSettings, in_app_enabled: e.target.checked })
                    }
                    className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400"
                  />
                </label>
              </div>
            </div>

            <div className="pt-3 flex items-center justify-end gap-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSaveSettings}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-md shadow-amber-500/20"
              >
                Sozlamalarni saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Movements History Drawer */}
      {selectedProductMovements && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end">
          <div className="bg-white dark:bg-zinc-950 w-full max-w-lg h-full p-6 flex flex-col shadow-2xl overflow-hidden border-l border-zinc-200 dark:border-zinc-800 animate-slide-left">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <History className="w-5 h-5 text-amber-500" />
                  Qoldiq Harakati Tarixi
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {selectedProductMovements.product.name_uz} (SKU: {selectedProductMovements.product.sku})
                </p>
              </div>
              <button
                onClick={() => setSelectedProductMovements(null)}
                className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-900"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-2.5">
              {selectedProductMovements.movements.length === 0 ? (
                <div className="p-8 text-center text-zinc-400 text-xs">
                  Ushbu mahsulot bo‘yicha hozircha harakatlar tarixi mavjud emas.
                </div>
              ) : (
                selectedProductMovements.movements.map((mov) => {
                  const isPositive = mov.quantity > 0;
                  return (
                    <div
                      key={mov.id}
                      className="p-3 bg-zinc-50 dark:bg-zinc-900/60 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                              mov.type === 'SALE'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                : mov.type === 'CANCELLED_ORDER'
                                ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300'
                                : isPositive
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            }`}
                          >
                            {mov.type}
                          </span>
                          <span className="text-zinc-500 text-[11px]">{mov.reason}</span>
                        </div>
                        <p className="text-[10px] text-zinc-400">
                          {new Date(mov.created_at).toLocaleString('uz-UZ')} • {mov.created_by}
                        </p>
                      </div>

                      <div className="text-right shrink-0 font-mono">
                        <p
                          className={`font-black text-sm ${
                            isPositive ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isPositive ? `+${mov.quantity}` : mov.quantity}
                        </p>
                        <p className="text-[10px] text-zinc-400">
                          {mov.before_quantity} ➔ <strong>{mov.after_quantity}</strong>
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
