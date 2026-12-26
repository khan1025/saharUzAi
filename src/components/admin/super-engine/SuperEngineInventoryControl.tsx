import React, { useMemo } from 'react';
import { superAdminEngineService } from '../../../services/superAdminEngineService';
import {
  Package,
  AlertTriangle,
  Flame,
  Clock,
  DollarSign,
  TrendingDown,
  CheckCircle2,
  AlertCircle,
  Truck,
} from 'lucide-react';

export const SuperEngineInventoryControl: React.FC = () => {
  const inv = useMemo(() => {
    return superAdminEngineService.getInventoryControlData();
  }, []);

  return (
    <div className="space-y-6">
      {/* 1. Inventory Valuation Summary */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5 border-b border-slate-700/60 pb-4">
          <div>
            <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block">
              Ombor Zaxiralari & Moliyaviy Baholash
            </span>
            <h3 className="text-lg font-black text-white mt-0.5">
              Sahar.uz Ombordagi Tovarlar Qiymati
            </h3>
          </div>
          <span className="px-3 py-1 rounded-xl bg-white/10 text-xs font-semibold backdrop-blur-xs">
            Jami {inv.totalProducts} xil tovar
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <span className="text-[11px] text-slate-400 block font-medium">Tannarx bo‘yicha (COGS):</span>
            <span className="text-base sm:text-xl font-black text-white block mt-1">
              {inv.costValuation.toLocaleString()} so‘m
            </span>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Kiritilgan sarmoya</span>
          </div>

          <div>
            <span className="text-[11px] text-slate-400 block font-medium">Sotuv narxi bo‘yicha:</span>
            <span className="text-base sm:text-xl font-black text-amber-400 block mt-1">
              {inv.retailValuation.toLocaleString()} so‘m
            </span>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Kutilayotgan tushum</span>
          </div>

          <div>
            <span className="text-[11px] text-slate-400 block font-medium">Potensial Sof Foyda:</span>
            <span className="text-base sm:text-xl font-black text-emerald-400 block mt-1">
              {inv.potentialProfit.toLocaleString()} so‘m
            </span>
            <span className="text-[10px] text-emerald-400 mt-0.5 block">
              Margin ~
              {inv.retailValuation > 0
                ? Math.round((inv.potentialProfit / inv.retailValuation) * 100)
                : 0}
              %
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-400 block font-medium">Kritik Holatdagi Zaxiralar:</span>
            <span className="text-base sm:text-xl font-black text-rose-400 block mt-1">
              {inv.lowStockCount + inv.outOfStockCount} xil
            </span>
            <span className="text-[10px] text-rose-400 mt-0.5 block">Shoshilinch buyurtma</span>
          </div>
        </div>
      </div>

      {/* 2. Stock Health Breakdown Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 text-center">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 mx-auto mb-1" />
          <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase block">Yetarli (In Stock)</span>
          <span className="text-lg font-black text-emerald-700 dark:text-emerald-400">{inv.inStockCount} xil</span>
        </div>

        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-center">
          <AlertTriangle className="w-5 h-5 text-amber-600 mx-auto mb-1" />
          <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase block">Kam Qoldi (Low)</span>
          <span className="text-lg font-black text-amber-700 dark:text-amber-400">{inv.lowStockCount} xil</span>
        </div>

        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 text-center">
          <AlertCircle className="w-5 h-5 text-rose-600 mx-auto mb-1" />
          <span className="text-[10px] font-bold text-rose-800 dark:text-rose-300 uppercase block">Tugagan (Out)</span>
          <span className="text-lg font-black text-rose-700 dark:text-rose-400">{inv.outOfStockCount} xil</span>
        </div>

        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/40 text-center">
          <Flame className="w-5 h-5 text-blue-600 mx-auto mb-1" />
          <span className="text-[10px] font-bold text-blue-800 dark:text-blue-300 uppercase block">Tez Sotilmoqda</span>
          <span className="text-lg font-black text-blue-700 dark:text-blue-400">{inv.fastSellingCount} xil</span>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center">
          <TrendingDown className="w-5 h-5 text-slate-500 mx-auto mb-1" />
          <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 uppercase block">Sust Harakat</span>
          <span className="text-lg font-black text-slate-700 dark:text-slate-200">{inv.slowMovingCount} xil</span>
        </div>

        <div className="p-3.5 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/40 text-center">
          <Package className="w-5 h-5 text-purple-600 mx-auto mb-1" />
          <span className="text-[10px] font-bold text-purple-800 dark:text-purple-300 uppercase block">Ortiqcha Zaxira</span>
          <span className="text-lg font-black text-purple-700 dark:text-purple-400">{inv.overstockCount} xil</span>
        </div>
      </div>

      {/* 3. Smart Low Stock & Restock Prediction Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-500" />
              Smart Restock Prediction: Tugash Vaqti & Qayta Buyurtma Bashorati
            </h4>
            <p className="text-xs text-slate-500">
              Formula: <i>Tugash muddati = Joriy zaxira / Kunlik o‘rtacha sotuv hajmi</i>
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3">Mahsulot</th>
                <th className="py-2.5 px-2 text-right">Joriy Zaxira</th>
                <th className="py-2.5 px-2 text-right">Kunlik O‘rtacha Sotuv</th>
                <th className="py-2.5 px-2 text-right">Tugashiga Qoldi</th>
                <th className="py-2.5 px-2">Holat & Ogohlantirish</th>
                <th className="py-2.5 px-3 text-right">Tavsiya (Partiya)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {inv.stockPredictionAlerts.map((alert, idx) => {
                const p = alert.product;
                const isCritical = alert.alertType === 'OUT_OF_STOCK' || alert.alertType === 'RESTOCK_SOON';

                let badge = (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    ⚠️ MAHSULOT KAM QOLDI
                  </span>
                );
                if (alert.alertType === 'OUT_OF_STOCK') {
                  badge = (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                      🔴 OUT OF STOCK (Tugagan)
                    </span>
                  );
                } else if (alert.alertType === 'RESTOCK_SOON') {
                  badge = (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 animate-pulse">
                      🚨 RESTOCK SOON (&lt; 3 kun)
                    </span>
                  );
                } else if (alert.alertType === 'FAST_SELLING') {
                  badge = (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                      🔥 FAST SELLING (Tez sotilmoqda)
                    </span>
                  );
                }

                const recQuantity = Math.max(30, Math.round(alert.avgDailySales * 14));

                return (
                  <tr
                    key={p.id}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                      isCritical ? 'bg-rose-50/40 dark:bg-rose-950/20' : ''
                    }`}
                  >
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                      {p.name_uz || (p as any).nameUz}
                    </td>
                    <td className="py-2.5 px-2 text-right font-black">
                      <span className={alert.currentStock <= 0 ? 'text-rose-600' : ''}>
                        {alert.currentStock} dona
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-medium">
                      {alert.avgDailySales} dona/kun
                    </td>
                    <td className="py-2.5 px-2 text-right font-bold">
                      <span className={alert.daysRemaining <= 3 ? 'text-rose-600' : 'text-amber-600'}>
                        {alert.daysRemaining <= 0 ? '0 kun (Tugagan)' : `${alert.daysRemaining} kun`}
                      </span>
                    </td>
                    <td className="py-2.5 px-2">{badge}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-600">
                      +{recQuantity} dona buyurtma qilish
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
