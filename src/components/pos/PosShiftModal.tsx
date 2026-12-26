import React, { useState } from 'react';
import {
  Banknote,
  Receipt,
  CheckCircle2,
  AlertTriangle,
  Printer,
  X,
  CreditCard,
  Smartphone,
  Coins,
  ArrowRight,
  TrendingUp,
  Scale,
  Clock,
  User,
  Store,
} from 'lucide-react';
import { PosShift } from '../../types';
import { posAudio } from './posAudio';
import { authService, safeParseJson } from '../../services/authService';

interface PosShiftModalProps {
  mode: 'OPEN' | 'CLOSE';
  shift?: PosShift | null;
  cashierName: string;
  cashierId: string;
  branch: string;
  registerId: string;
  isOpen: boolean;
  onClose: () => void;
  onShiftOpened: (newShift: PosShift) => void;
  onShiftClosed: (closedShift: PosShift, zReport: any) => void;
}

export const PosShiftModal: React.FC<PosShiftModalProps> = ({
  mode,
  shift,
  cashierName,
  cashierId,
  branch,
  registerId,
  isOpen,
  onClose,
  onShiftOpened,
  onShiftClosed,
}) => {
  // OPEN MODE STATE
  const [openingCash, setOpeningCash] = useState<number>(200000);
  const [openNotes, setOpenNotes] = useState<string>('');

  // CLOSE MODE STATE
  const [actualCash, setActualCash] = useState<number | ''>(shift ? shift.expected_cash : '');
  const [discrepancyReason, setDiscrepancyReason] = useState<string>('');
  const [closeNotes, setCloseNotes] = useState<string>('');
  const [autoPrintZReport, setAutoPrintZReport] = useState<boolean>(true);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  if (!isOpen) return null;

  // Handle Opening Shift
  const handleOpenShift = async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/pos/shifts/open', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          cashierId,
          cashierName,
          branch,
          registerId,
          openingCash: Math.max(0, openingCash),
          notes: openNotes,
        }),
      });
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (!res.ok || !data?.success) {
        posAudio.playError();
        setErrorMsg(data?.error || 'Smenani ochishda xatolik yuz berdi');
        return;
      }
      posAudio.playPaymentSuccess();
      onShiftOpened(data.shift);
      onClose();
    } catch (e: any) {
      posAudio.playError();
      setErrorMsg(e.message || 'Tarmoq xatosi yuz berdi');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Closing Shift (Z-Report)
  const handleCloseShift = async () => {
    if (!shift) return;
    if (actualCash === '' || isNaN(Number(actualCash))) {
      setErrorMsg('Kassadagi amaldagi naqd pulni kiriting');
      posAudio.playError();
      return;
    }

    const actual = Number(actualCash);
    const expected = shift.expected_cash || 0;
    const diff = actual - expected;

    if (diff !== 0 && !discrepancyReason.trim()) {
      setErrorMsg(
        diff < 0
          ? `Kamomad aniqlandi (${Math.abs(diff).toLocaleString()} so‘m). Sababini izohlang!`
          : `Ortiqcha mablag‘ aniqlandi (+${diff.toLocaleString()} so‘m). Sababini izohlang!`
      );
      posAudio.playError();
      return;
    }

    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/pos/shifts/close', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          shiftId: shift.id,
          actualCash: actual,
          discrepancyReason,
          notes: closeNotes,
        }),
      });
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (!res.ok || !data?.success) {
        posAudio.playError();
        setErrorMsg(data?.error || 'Smenani yopishda xatolik yuz berdi');
        return;
      }
      posAudio.playPaymentSuccess();

      if (autoPrintZReport) {
        // Trigger print after modal closes
        setTimeout(() => {
          window.print();
        }, 500);
      }

      onShiftClosed(data.shift, data.zReport);
      onClose();
    } catch (e: any) {
      posAudio.playError();
      setErrorMsg(e.message || 'Tarmoq xatosi yuz berdi');
    } finally {
      setIsLoading(false);
    }
  };

  const expectedCash = shift ? shift.expected_cash : 0;
  const numActual = typeof actualCash === 'number' ? actualCash : 0;
  const discrepancy = actualCash !== '' ? numActual - expectedCash : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 select-none font-sans">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center shadow-lg ${
                mode === 'OPEN'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-red-500/20 text-red-400 border border-red-500/30'
              }`}
            >
              {mode === 'OPEN' ? <Banknote className="w-5 h-5" /> : <Receipt className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {mode === 'OPEN' ? 'Yangi Kassa Smenasini Ochish' : 'Smenani Yopish va Z-Hisobot'}
              </h3>
              <p className="text-xs text-slate-400">
                {branch} • {registerId} • {cashierName}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {errorMsg && (
            <div className="p-3 bg-rose-500/20 border border-rose-500/40 rounded-2xl text-xs text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* ================= OPEN SHIFT UI ================= */}
          {mode === 'OPEN' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-slate-300 mb-1.5">
                  Boshlang‘ich Kassa Qoldig‘i (Mayda pul / Float)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    value={openingCash === 0 ? '' : openingCash}
                    onChange={(e) => setOpeningCash(Number(e.target.value) || 0)}
                    placeholder="200,000"
                    className="w-full bg-slate-950 border border-slate-700 rounded-2xl px-4 py-3 text-lg font-bold text-white focus:outline-hidden focus:border-emerald-500 font-mono"
                  />
                  <span className="pointer-events-none absolute right-4 top-3.5 text-xs font-bold text-[#CBD5E1]">
                    SO‘M
                  </span>
                </div>
              </div>

              {/* Quick Preset Buttons */}
              <div className="grid grid-cols-4 gap-2">
                {[0, 100000, 200000, 500000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setOpeningCash(amt)}
                    className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      openingCash === amt
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                        : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {amt === 0 ? '0 so‘m' : `${(amt / 1000).toLocaleString()} ming`}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-slate-300 mb-1.5">
                  Izoh (Ixtiyoriy)
                </label>
                <input
                  type="text"
                  value={openNotes}
                  onChange={(e) => setOpenNotes(e.target.value)}
                  placeholder="Masalan: 5,000 va 10,000 so‘mlik mayda pullar"
                  className="w-full bg-slate-950 border border-slate-700 rounded-2xl px-4 py-2.5 text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              <div className="p-3 bg-slate-800/40 rounded-2xl border border-slate-800 flex items-start gap-2.5 text-xs text-slate-400">
                <Store className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Smena ochilgandan so‘ng barcha savdolar, naqd va terminal tushumlari ushbu smenaga
                  biriktiriladi.
                </span>
              </div>
            </div>
          )}

          {/* ================= CLOSE SHIFT / Z-REPORT UI ================= */}
          {mode === 'CLOSE' && shift && (
            <div className="space-y-4">
              {/* Shift Financial Overview Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">
                    Boshlang‘ich Naqd
                  </span>
                  <span className="text-sm font-black text-white font-mono">
                    {shift.opening_cash.toLocaleString()} so‘m
                  </span>
                </div>

                <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">
                    Naqd Savdo
                  </span>
                  <span className="text-sm font-black text-emerald-400 font-mono">
                    +{shift.cash_sales.toLocaleString()} so‘m
                  </span>
                </div>

                <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">
                    Terminal / Karta
                  </span>
                  <span className="text-sm font-black text-sky-400 font-mono">
                    {shift.card_sales.toLocaleString()} so‘m
                  </span>
                </div>

                <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">
                    Jami Savdo ({shift.total_transactions} chek)
                  </span>
                  <span className="text-sm font-black text-white font-mono">
                    {shift.total_sales.toLocaleString()} so‘m
                  </span>
                </div>
              </div>

              {/* Cash Movement Details if any */}
              {(shift.cash_in > 0 || shift.cash_out > 0) && (
                <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Kassa harakatlari (Kirim / Chiqim):</span>
                  <div className="flex items-center gap-3 font-mono font-bold">
                    <span className="text-emerald-400">+{shift.cash_in.toLocaleString()} so‘m</span>
                    <span className="text-rose-400">-{shift.cash_out.toLocaleString()} so‘m</span>
                  </div>
                </div>
              )}

              {/* Expected vs Actual Cash Counter */}
              <div className="p-4 bg-slate-950 rounded-2xl border-2 border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-300 uppercase">
                    Kassada Kutilayotgan Naqd Pul:
                  </span>
                  <span className="text-base font-black text-white font-mono">
                    {expectedCash.toLocaleString()} so‘m
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-300 mb-1">
                    Amaldagi sanalgan naqd pul:
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      value={actualCash}
                      onChange={(e) => setActualCash(e.target.value === '' ? '' : Number(e.target.value))}
                      placeholder="Masalan: 1,450,000"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-base font-black text-white focus:outline-hidden focus:border-red-500 font-mono"
                    />
                    <span className="pointer-events-none absolute right-4 top-3 text-xs font-bold text-[#CBD5E1]">
                      SO‘M
                    </span>
                  </div>
                </div>

                {/* Discrepancy indicator */}
                {actualCash !== '' && (
                  <div
                    className={`p-3 rounded-xl border flex items-center justify-between text-xs font-bold ${
                      discrepancy === 0
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : discrepancy < 0
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                        : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    }`}
                  >
                    <span>
                      {discrepancy === 0
                        ? 'Balans to‘liq mos keldi (Farq yo‘q)'
                        : discrepancy < 0
                        ? 'Kamomad aniqlandi!'
                        : 'Ortiqcha mablag‘ aniqlandi!'}
                    </span>
                    <span className="font-mono text-sm">
                      {discrepancy > 0 ? `+${discrepancy.toLocaleString()}` : discrepancy.toLocaleString()} so‘m
                    </span>
                  </div>
                )}

                {/* Discrepancy Reason Input if diff != 0 */}
                {discrepancy !== 0 && actualCash !== '' && (
                  <div>
                    <label className="block text-xs font-semibold text-rose-300 mb-1">
                      Farq sababi (majburiy izoh):
                    </label>
                    <input
                      type="text"
                      value={discrepancyReason}
                      onChange={(e) => setDiscrepancyReason(e.target.value)}
                      placeholder="Masalan: Qaytim berishda adashish yoki mayda xarid"
                      className="w-full bg-slate-900 border border-rose-500/50 rounded-xl px-3 py-2 text-xs text-white focus:outline-hidden focus:border-rose-400"
                    />
                  </div>
                )}
              </div>

              {/* Auto print Z-Report Checkbox */}
              <label className="flex items-center gap-2.5 cursor-pointer text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={autoPrintZReport}
                  onChange={(e) => setAutoPrintZReport(e.target.checked)}
                  className="w-4 h-4 rounded text-red-600 focus:ring-0 bg-slate-800 border-slate-700"
                />
                <Printer className="w-4 h-4 text-slate-400" />
                <span>Yopilgandan so‘ng Z-Hisobotni printerda chop etish</span>
              </label>
            </div>
          )}
        </div>

        {/* Footer Buttons */}
        <div className="px-6 py-4 border-t border-slate-800 bg-slate-950/80 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 transition-colors cursor-pointer"
          >
            Bekor qilish
          </button>

          {mode === 'OPEN' ? (
            <button
              type="button"
              onClick={handleOpenShift}
              disabled={isLoading}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-xs font-bold text-white shadow-lg shadow-emerald-600/30 transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>SMENANI OCHISH</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCloseShift}
              disabled={isLoading || actualCash === ''}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-xs font-bold text-white shadow-lg shadow-red-600/30 transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <Receipt className="w-4 h-4" />
                  <span>Z-HISOBOTNI YOPISH</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
