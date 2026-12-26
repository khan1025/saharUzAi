import React, { useState, useEffect, useMemo } from 'react';
import { BarChart3, TrendingUp, DollarSign, Package, AlertTriangle, Building, Calendar } from 'lucide-react';
import { InboundReceipt, Supplier } from '../../../types';
import { stockIntakeService } from '../../../services/stockIntakeService';

interface ModeIntakeAnalyticsProps {
  branch: string;
}

export const ModeIntakeAnalytics: React.FC<ModeIntakeAnalyticsProps> = ({ branch }) => {
  const [receipts, setReceipts] = useState<InboundReceipt[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    Promise.all([stockIntakeService.getReceipts(), stockIntakeService.getSuppliers()])
      .then(([rList, sList]) => {
        setReceipts(rList);
        setSuppliers(sList);
      })
      .finally(() => setIsLoadingForward(false));
  }, []);

  const [isLoadingForward, setIsLoadingForward] = useState(false);

  const stats = useMemo(() => {
    const activeReceipts = receipts.filter((r) => r.status !== 'REVERSED');
    const totalVolume = activeReceipts.reduce((sum, r) => sum + (r.totalItemsCount || 0), 0);
    const totalSpent = activeReceipts.reduce((sum, r) => sum + (r.totalCostAmount || 0), 0);
    const totalPaid = activeReceipts.reduce((sum, r) => sum + (r.paidAmount || 0), 0);
    const totalDebt = activeReceipts.reduce((sum, r) => sum + (r.remainingDebt || 0), 0);

    // Group by branch
    const branchMap: Record<string, { count: number; total: number }> = {};
    activeReceipts.forEach((r) => {
      const b = r.branch || 'Bosh do‘kon';
      if (!branchMap[b]) branchMap[b] = { count: 0, total: 0 };
      branchMap[b].count++;
      branchMap[b].total += r.totalCostAmount || 0;
    });

    // Top suppliers
    const supplierMap: Record<string, { count: number; total: number }> = {};
    activeReceipts.forEach((r) => {
      const s = r.supplier || 'Noma’lum';
      if (!supplierMap[s]) supplierMap[s] = { count: 0, total: 0 };
      supplierMap[s].count++;
      supplierMap[s].total += r.totalCostAmount || 0;
    });

    const topSuppliers = Object.entries(supplierMap)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    return {
      receiptsCount: activeReceipts.length,
      totalVolume,
      totalSpent,
      totalPaid,
      totalDebt,
      branchBreakdown: Object.entries(branchMap),
      topSuppliers,
    };
  }, [receipts]);

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold mb-1">
            <span>Jami kirim summasi</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {stats.totalSpent.toLocaleString()} <span className="text-xs font-normal text-slate-400">so‘m</span>
          </div>
          <div className="text-[11px] text-emerald-600 font-bold mt-1">
            {stats.receiptsCount} ta tasdiqlangan hujjat
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold mb-1">
            <span>Kirim qilingan tovarlar</span>
            <Package className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {stats.totalVolume.toLocaleString()} <span className="text-xs font-normal text-slate-400">dona</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Omborga qo‘shilgan mahsulot birliklari
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold mb-1">
            <span>To‘langan mablag‘</span>
            <TrendingUp className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white">
            {stats.totalPaid.toLocaleString()} <span className="text-xs font-normal text-slate-400">so‘m</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Naqd, Click, Bank va eski pul
          </div>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold mb-1">
            <span>Firma qarzdorligi</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl font-black text-amber-600">
            {stats.totalDebt.toLocaleString()} <span className="text-xs font-normal text-slate-400">so‘m</span>
          </div>
          <div className="text-[11px] text-amber-600 font-bold mt-1">
            To‘lanishi kutilayotgan qarzlar
          </div>
        </div>
      </div>

      {/* Breakdown grids */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Filiallar bo‘yicha taqsimot */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Building className="w-4 h-4 text-red-600" />
            <h4 className="font-bold text-sm text-slate-900 dark:text-white">Filiallar bo‘yicha kirim taqsimoti</h4>
          </div>

          <div className="space-y-2.5">
            {stats.branchBreakdown.map(([bName, bData], idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">{bName}</div>
                  <div className="text-[11px] text-slate-400">{bData.count} ta kirim hujjati</div>
                </div>
                <div className="text-right">
                  <div className="font-black text-slate-900 dark:text-white">
                    {bData.total.toLocaleString()} so‘m
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* TOP Firmalar */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            <h4 className="font-bold text-sm text-slate-900 dark:text-white">TOP 5 Yetkazib beruvchilar</h4>
          </div>

          <div className="space-y-2.5">
            {stats.topSuppliers.map((sup, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-black text-[10px] flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{sup.name}</div>
                    <div className="text-[11px] text-slate-400">{sup.count} ta kirim</div>
                  </div>
                </div>
                <div className="font-black text-slate-900 dark:text-white">
                  {sup.total.toLocaleString()} so‘m
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
