import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  Banknote,
  CreditCard,
  Smartphone,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  Receipt,
  RefreshCw,
} from 'lucide-react';
import { PosShift } from '../../types';
import { authService, safeParseJson } from '../../services/authService';

interface PosShiftTabProps {
  activeShift: PosShift | null;
  branchName: string;
  registerId: string;
  cashierId: string;
  cashierName: string;
  onOpenShiftModal: () => void;
  onCloseShiftModal: () => void;
  onOpenCashMovementModal: () => void;
  onRefreshShift: () => void;
}

export const PosShiftTab: React.FC<PosShiftTabProps> = ({
  activeShift,
  branchName,
  registerId,
  cashierId,
  cashierName,
  onOpenShiftModal,
  onCloseShiftModal,
  onOpenCashMovementModal,
  onRefreshShift,
}) => {
  const [shifts, setShifts] = useState<PosShift[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchShiftHistory = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/pos/shifts', {
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
      });
      const parsed = await safeParseJson(res);
      if (res.ok && parsed.data?.success) {
        setShifts(parsed.data.shifts || []);
      }
    } catch {} finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchShiftHistory();
  }, [fetchShiftHistory, activeShift]);

  return (
    <div className="flex-1 flex flex-col bg-[#0F172A] text-slate-100 p-4 gap-4 overflow-y-auto">
      {/* Active Shift Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center border ${
              activeShift
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}>
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-white">
                {activeShift
                  ? `${activeShift.shift_number}-Smena (OCHIQ) • ${activeShift.register_id}`
                  : 'Faol kassa smenasi ochilmagan'}
              </h2>
              <p className="text-xs text-slate-400">
                Filial: {branchName} • Kassir: {cashierName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onRefreshShift();
                fetchShiftHistory();
              }}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Yangilash</span>
            </button>

            {activeShift ? (
              <>
                <button
                  type="button"
                  onClick={onOpenCashMovementModal}
                  className="px-3.5 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 text-xs font-bold cursor-pointer"
                >
                  Kirim / Chiqim (In/Out)
                </button>
                <button
                  type="button"
                  onClick={onCloseShiftModal}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Receipt className="w-4 h-4" />
                  <span>Smenani yopish (Z-Hisobot)</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenShiftModal}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                Yangi Smena Ochish
              </button>
            )}
          </div>
        </div>

        {activeShift && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Boshlang‘ich naqd</span>
                <span className="text-sm font-black font-mono text-white">{activeShift.opening_cash.toLocaleString()}</span>
              </div>
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Kutilgan Naqd (Kassa)</span>
                <span className="text-sm font-black font-mono text-emerald-400">{activeShift.expected_cash.toLocaleString()}</span>
              </div>
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Offline Savdo</span>
                <span className="text-sm font-black font-mono text-white">
                  {(activeShift.offline_sales_total ?? (activeShift.total_sales - (activeShift.online_sales_total || 0))).toLocaleString()}
                </span>
              </div>
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Online Savdo</span>
                <span className="text-sm font-black font-mono text-sky-400">
                  {(activeShift.online_sales_total || 0).toLocaleString()}
                </span>
              </div>
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Karta / Click / Payme</span>
                <span className="text-sm font-black font-mono text-violet-300">
                  {(activeShift.card_sales + activeShift.click_sales + activeShift.payme_sales).toLocaleString()}
                </span>
              </div>
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                <span className="text-[10px] uppercase text-slate-400 font-bold block">Jami ({activeShift.total_transactions} chek)</span>
                <span className="text-sm font-black font-mono text-amber-300">
                  {activeShift.total_sales.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1"><Banknote className="w-3.5 h-3.5 text-emerald-400" /> Naqd:</span>
                <span className="font-mono font-bold text-white">{activeShift.cash_sales.toLocaleString()}</span>
              </div>
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1"><CreditCard className="w-3.5 h-3.5 text-sky-400" /> Karta:</span>
                <span className="font-mono font-bold text-white">{activeShift.card_sales.toLocaleString()}</span>
              </div>
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1"><Smartphone className="w-3.5 h-3.5 text-cyan-400" /> Click / Payme:</span>
                <span className="font-mono font-bold text-white">{(activeShift.click_sales + activeShift.payme_sales).toLocaleString()}</span>
              </div>
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1"><ArrowDownLeft className="w-3.5 h-3.5 text-rose-400" /> Qaytarishlar:</span>
                <span className="font-mono font-bold text-rose-400">-{(activeShift.refunds_amount || 0).toLocaleString()}</span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Shift History Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex-1 flex flex-col">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase text-slate-300">Smenalar tarixi va Z-Hisobotlar</h3>
          <span className="text-[11px] text-slate-500 font-mono">{shifts.length} ta smena</span>
        </div>
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] border-b border-slate-800">
              <tr>
                <th className="py-3 px-3">Smena</th>
                <th className="py-3 px-3">Kassir / Filial</th>
                <th className="py-3 px-3">Ochilish — Yopilish</th>
                <th className="py-3 px-3">Holat</th>
                <th className="py-3 px-3 text-right">Offline / Online</th>
                <th className="py-3 px-3 text-right">Kutilgan / Haqiqiy</th>
                <th className="py-3 px-3 text-right">Farq</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {shifts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">Smenalar tarixi bo‘sh</td>
                </tr>
              ) : (
                shifts.map((sh) => (
                  <tr key={sh.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono font-bold text-white">
                      #{sh.shift_number} • {sh.register_id}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-white">{sh.cashier_name}</div>
                      <div className="text-[11px] text-slate-400">{sh.branch}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-300">
                      <div>{new Date(sh.opened_at).toLocaleString('uz-UZ')}</div>
                      {sh.closed_at && <div className="text-slate-500">{new Date(sh.closed_at).toLocaleString('uz-UZ')}</div>}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                        sh.status === 'OPEN'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}>
                        {sh.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <div className="text-white font-bold">{sh.total_sales.toLocaleString()} so‘m</div>
                      <div className="text-[10px] text-slate-400">
                        Off: {(sh.offline_sales_total ?? sh.total_sales).toLocaleString()} / On: {(sh.online_sales_total || 0).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <div>{sh.expected_cash.toLocaleString()}</div>
                      {sh.actual_cash !== undefined && (
                        <div className="text-emerald-400 font-bold">{sh.actual_cash.toLocaleString()}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      {sh.discrepancy === undefined ? (
                        <span className="text-slate-500">—</span>
                      ) : (
                        <span className={sh.discrepancy === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {sh.discrepancy > 0 ? `+${sh.discrepancy.toLocaleString()}` : sh.discrepancy.toLocaleString()}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
