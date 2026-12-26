import React, { useState, useMemo, useEffect } from 'react';
import {
  BookOpen,
  Calendar,
  Building2,
  User,
  DollarSign,
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  Printer,
  Download,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RefreshCw,
  ChevronLeft,
  FileText,
  Lock,
  Unlock,
  Scale,
  X,
  History,
  TrendingUp,
} from 'lucide-react';
import { db } from '../../../services/database';
import { DailyClosing, CashRegisterReport, OfflineSaleRecord, Branch } from '../../../types';

interface CashHistoryWorkspaceProps {
  onExit?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const CashHistoryWorkspace: React.FC<CashHistoryWorkspaceProps> = ({
  onExit,
  showToast = (msg) => console.log(msg),
}) => {
  const [closings, setClosings] = useState<DailyClosing[]>([]);
  const [reports, setReports] = useState<CashRegisterReport[]>([]);
  const [sales, setSales] = useState<OfflineSaleRecord[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [dateRange, setDateRange] = useState<'ALL' | 'WEEK' | 'MONTH'>('ALL');
  const [selectedReportType, setSelectedReportType] = useState<'ALL' | 'Z_REPORT' | 'X_REPORT'>('ALL');

  // Selected for Modal preview
  const [selectedClosing, setSelectedClosing] = useState<DailyClosing | null>(null);
  const [selectedZReport, setSelectedZReport] = useState<any | null>(null);
  const [isZReportPrintOpen, setIsZReportPrintOpen] = useState(false);

  const loadData = () => {
    setIsLoading(true);
    try {
      const cls = db.getDailyClosings() || [];
      const rep = db.getCashRegisterReports() || [];
      const sls = db.getOfflineSales() || [];
      const brs = db.getBranches(false) || [];

      setClosings(cls);
      setReports(rep);
      setSales(sls);
      setBranches(brs);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filtered Daily Closings List
  const filteredClosings = useMemo(() => {
    return closings.filter((c) => {
      if (branchFilter !== 'ALL' && c.branch !== branchFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchDate = c.date.toLowerCase().includes(q);
        const matchCashier = (c.cashier || '').toLowerCase().includes(q);
        const matchBranch = (c.branch || '').toLowerCase().includes(q);
        if (!matchDate && !matchCashier && !matchBranch) return false;
      }
      return true;
    }).sort((a, b) => b.date.localeCompare(a.date));
  }, [closings, branchFilter, searchQuery]);

  // High-level Cash Analytics
  const analytics = useMemo(() => {
    const totalDays = filteredClosings.length;
    const totalCashRevenue = filteredClosings.reduce((sum, c) => sum + (c.cashSales || 0), 0);
    const totalCardRevenue = filteredClosings.reduce((sum, c) => sum + (c.cardSales || 0), 0);
    const totalExpenses = filteredClosings.reduce((sum, c) => sum + (c.totalExpenses || 0), 0);
    const totalDiscrepancies = filteredClosings.reduce((sum, c) => sum + (c.discrepancy || 0), 0);
    const closedShiftsCount = filteredClosings.filter((c) => c.status === 'CLOSED').length;

    return {
      totalDays,
      totalCashRevenue,
      totalCardRevenue,
      totalExpenses,
      totalDiscrepancies,
      closedShiftsCount,
    };
  }, [filteredClosings]);

  // Generate or View Official Z-Report
  const handleOpenZReport = (closing: DailyClosing) => {
    // Collect related offline sales for that business date
    const dateSales = sales.filter((s) => (s.business_date || s.createdAt?.split('T')[0]) === closing.date);
    const zData = {
      zReportNumber: `Z-${closing.date.replace(/-/g, '')}-001`,
      date: closing.date,
      closedAt: closing.closedAt || new Date().toISOString(),
      cashier: closing.cashier || 'Bosh Kassir',
      branch: closing.branch || 'Chirchiq filiali',
      startingCash: closing.startingCash || 0,
      cashSales: closing.cashSales || 0,
      cardSales: closing.cardSales || 0,
      totalSales: (closing.cashSales || 0) + (closing.cardSales || 0),
      totalExpenses: closing.totalExpenses || 0,
      cashInflow: closing.cashInflow || 0,
      expectedCash: closing.expectedCash || 0,
      actualCash: closing.actualCash || 0,
      discrepancy: closing.discrepancy || 0,
      checksCount: dateSales.length,
      refundsCount: dateSales.filter((s) => s.status === 'REFUNDED').length,
    };
    setSelectedZReport(zData);
    setIsZReportPrintOpen(true);
  };

  return (
    <div className="flex-1 flex flex-col bg-stone-900 text-stone-100 min-h-screen">
      {/* 1. Top Header */}
      <div className="bg-stone-950 border-b border-stone-800 px-4 py-3 sm:px-6 sm:py-4 sticky top-0 z-20">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                className="w-9 h-9 rounded-xl bg-stone-800 hover:bg-stone-700 flex items-center justify-center text-stone-300 transition-colors"
                title="Admin Engine'ga qaytish"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-700 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-heading font-black text-white">
                  Kassa tarixi (Z-Hisobotlar)
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  Mustaqil Modul
                </span>
              </div>
              <p className="text-xs text-stone-400">
                Smenalar, kunlik yopilishlar, Z/X-Hisobotlar, kamomad va audit arxivi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              disabled={isLoading}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 transition-colors"
              title="Yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-emerald-400' : ''}`} />
            </button>
          </div>
        </div>

        {/* 2. Key Metrics Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-4">
          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Yopilgan Smenalar
            </span>
            <span className="text-lg font-black text-white mt-0.5 block">
              {analytics.closedShiftsCount} ta
            </span>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Naqd Kassa Tushumi
            </span>
            <span className="text-base sm:text-lg font-black text-amber-300 mt-0.5 block">
              {analytics.totalCashRevenue.toLocaleString()} so‘m
            </span>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Elektron Tushum
            </span>
            <span className="text-base sm:text-lg font-black text-blue-400 mt-0.5 block">
              {analytics.totalCardRevenue.toLocaleString()} so‘m
            </span>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Chiqim & Xarajatlar
            </span>
            <span className="text-base sm:text-lg font-black text-red-400 mt-0.5 block">
              {analytics.totalExpenses.toLocaleString()} so‘m
            </span>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Jami Kassa Aylanmasi
            </span>
            <span className="text-base sm:text-lg font-black text-emerald-400 mt-0.5 block">
              {(analytics.totalCashRevenue + analytics.totalCardRevenue).toLocaleString()} so‘m
            </span>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Kassa Tafovuti (Kamomad)
            </span>
            <span
              className={`text-base sm:text-lg font-black mt-0.5 block ${
                analytics.totalDiscrepancies === 0
                  ? 'text-stone-300'
                  : analytics.totalDiscrepancies < 0
                  ? 'text-red-400'
                  : 'text-amber-300'
              }`}
            >
              {analytics.totalDiscrepancies.toLocaleString()} so‘m
            </span>
          </div>
        </div>
      </div>

      {/* 3. Filter Bar */}
      <div className="p-4 sm:px-6 border-b border-stone-800/80 bg-stone-950/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[240px] max-w-md relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Sana (YYYY-MM-DD), kassir yoki filial bo‘yicha..."
            className="w-full pl-10 pr-4 py-2 bg-stone-900 border border-stone-700/80 rounded-xl text-xs text-stone-100 placeholder-stone-500 focus:outline-hidden focus:border-emerald-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="py-2 px-3 bg-stone-900 border border-stone-700/80 rounded-xl text-xs text-stone-200 focus:outline-hidden"
          >
            <option value="ALL">Barcha filiallar</option>
            {branches.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4. Smena va Z-Hisobotlar Ro'yxati */}
      <div className="flex-1 p-4 sm:px-6">
        {filteredClosings.length === 0 ? (
          <div className="bg-stone-950/40 rounded-3xl border border-stone-800 p-12 text-center max-w-md mx-auto my-12 space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-stone-800/80 text-stone-500 flex items-center justify-center mx-auto">
              <BookOpen className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-white">Kassa tarixi mavjud emas</h3>
            <p className="text-xs text-stone-400 leading-relaxed">
              Kassa yopilishi va smena hisobotlari amalga oshirilganda bu yerda arxiv saqlanadi.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-stone-400 px-1 font-semibold">
              <span>Kunlik yopilishlar arxivi ({filteredClosings.length} ta yozuv)</span>
              <span>Fiskal Z-Hisobotlar chop etishga tayyor</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredClosings.map((c) => (
                <div
                  key={c.id || c.date}
                  className="bg-stone-950/80 hover:bg-stone-950 border border-stone-800 hover:border-emerald-500/40 rounded-2xl p-4 transition-all space-y-3 shadow-xs"
                >
                  {/* Card Header: Date & Status */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
                        <Lock className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black text-white font-mono">
                          {c.date}
                        </h4>
                        <span className="text-[10px] text-stone-400">
                          {c.branch || 'Bosh do‘kon'}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        c.status === 'CLOSED'
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {c.status === 'CLOSED' ? 'YOPILGAN' : 'OCHIQ'}
                    </span>
                  </div>

                  {/* Cash breakdown grid */}
                  <div className="bg-stone-900/60 rounded-xl p-3 border border-stone-800/80 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] text-stone-400 block">Boshlang‘ich qoldiq:</span>
                      <span className="font-mono font-bold text-stone-200">
                        {(c.startingCash || 0).toLocaleString()} so‘m
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 block">Naqd tushum:</span>
                      <span className="font-mono font-bold text-amber-300">
                        {(c.cashSales || 0).toLocaleString()} so‘m
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 block">Elektron tushum:</span>
                      <span className="font-mono font-bold text-blue-400">
                        {(c.cardSales || 0).toLocaleString()} so‘m
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-stone-400 block">Chiqimlar / Non:</span>
                      <span className="font-mono font-bold text-red-400">
                        -{(c.totalExpenses || 0).toLocaleString()} so‘m
                      </span>
                    </div>
                  </div>

                  {/* Expected vs Actual & Discrepancy */}
                  <div className="pt-2 border-t border-stone-900 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[10px] text-stone-400 block">Kassa yakuni:</span>
                      <span className="font-mono font-black text-emerald-400">
                        {(c.actualCash || c.expectedCash || 0).toLocaleString()} so‘m
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] text-stone-400 block">Tafovut:</span>
                      <span
                        className={`font-mono font-bold ${
                          (c.discrepancy || 0) === 0
                            ? 'text-stone-400'
                            : (c.discrepancy || 0) < 0
                            ? 'text-red-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {(c.discrepancy || 0) === 0
                          ? '0 (To‘g‘ri)'
                          : `${(c.discrepancy || 0) > 0 ? '+' : ''}${(c.discrepancy || 0).toLocaleString()} so‘m`}
                      </span>
                    </div>
                  </div>

                  {/* Action Buttons: View Details & Print Z-Report */}
                  <div className="pt-2 border-t border-stone-900 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedClosing(c)}
                      className="flex-1 py-2 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer border border-stone-800"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Audit ko‘rish</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenZReport(c)}
                      className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Z-Hisobot</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 5. Closing Audit Details Modal */}
      {selectedClosing && !isZReportPrintOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-stone-950 border border-stone-800 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white font-heading">
                    Kassa Smenasi #{selectedClosing.date}
                  </h3>
                  <p className="text-[11px] text-stone-400">
                    Mas’ul: {selectedClosing.cashier || 'Bosh Kassir'} &bull; {selectedClosing.branch}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClosing(null)}
                className="w-8 h-8 rounded-full bg-stone-900 hover:bg-stone-800 flex items-center justify-center text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              <div className="bg-stone-900/60 rounded-2xl p-4 border border-stone-800 space-y-2.5">
                <div className="flex justify-between">
                  <span className="text-stone-400">Boshlang‘ich kassa qoldig‘i:</span>
                  <span className="font-mono font-bold text-stone-200">
                    {(selectedClosing.startingCash || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div className="flex justify-between text-amber-300">
                  <span>+ Naqd savdo tushumi:</span>
                  <span className="font-mono font-bold">
                    +{(selectedClosing.cashSales || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div className="flex justify-between text-blue-400">
                  <span>+ Elektron tushum (Click/Payme):</span>
                  <span className="font-mono font-bold">
                    +{(selectedClosing.cardSales || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div className="flex justify-between text-purple-400">
                  <span>+ Kassaga kiritilgan mablag‘:</span>
                  <span className="font-mono font-bold">
                    +{(selectedClosing.cashInflow || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div className="flex justify-between text-red-400">
                  <span>- Chiqimlar & xarajatlar:</span>
                  <span className="font-mono font-bold">
                    -{(selectedClosing.totalExpenses || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div className="pt-2 border-t border-stone-800 flex justify-between font-bold text-stone-200">
                  <span>Kutilgan kassa qoldig‘i:</span>
                  <span className="font-mono">
                    {(selectedClosing.expectedCash || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div className="flex justify-between font-bold text-emerald-400 text-sm">
                  <span>Haqiqiy sanalgan naqd:</span>
                  <span className="font-mono">
                    {(selectedClosing.actualCash || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div className="pt-2 border-t border-stone-800 flex justify-between font-bold">
                  <span>Tafovut (Kamomad/Ortiqcha):</span>
                  <span
                    className={`font-mono ${
                      (selectedClosing.discrepancy || 0) === 0
                        ? 'text-stone-400'
                        : (selectedClosing.discrepancy || 0) < 0
                        ? 'text-red-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {(selectedClosing.discrepancy || 0).toLocaleString()} so‘m
                  </span>
                </div>
              </div>

              {selectedClosing.notes && (
                <div className="bg-stone-900/40 rounded-xl p-3 border border-stone-800 text-stone-300">
                  <span className="text-[10px] text-stone-400 block font-bold mb-1">Kassir izohi:</span>
                  <p>{selectedClosing.notes}</p>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-stone-800 flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleOpenZReport(selectedClosing)}
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                <Printer className="w-4 h-4" />
                <span>Rasmiy Z-Hisobotni chop etish</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedClosing(null)}
                className="px-4 py-2.5 bg-stone-900 hover:bg-stone-800 text-stone-300 rounded-xl text-xs font-bold"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Z-Report Thermal Slip Preview Modal */}
      {isZReportPrintOpen && selectedZReport && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-stone-950 border border-stone-800 rounded-3xl max-w-md w-full max-h-[95vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-3 bg-stone-900 border-b border-stone-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <Printer className="w-4 h-4 text-emerald-400" />
                <span>Fiskal Z-Hisobot (80mm)</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    window.print();
                    showToast('Z-Hisobot printerga uzatildi', 'success');
                  }}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Chop etish</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsZReportPrintOpen(false)}
                  className="w-7 h-7 rounded-lg bg-stone-800 hover:bg-stone-700 flex items-center justify-center text-stone-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 flex justify-center bg-stone-900/50">
              <div
                id="thermal-z-report-printable"
                className="bg-white text-black p-5 rounded-lg shadow-lg font-mono text-xs w-[80mm] min-w-[280px] max-w-[320px] leading-tight space-y-3"
              >
                <div className="text-center space-y-0.5 border-b border-dashed border-gray-400 pb-3">
                  <h2 className="text-sm font-black uppercase">SAHAR.UZ SUPERMARKET</h2>
                  <h3 className="text-base font-black tracking-widest uppercase">Z-HISOBOT</h3>
                  <p className="text-[10px] text-gray-700">{selectedZReport.branch}</p>
                  <p className="text-[10px] text-gray-700">FISKAL KUNLIK YOPILISH</p>
                </div>

                <div className="text-[10px] space-y-0.5 border-b border-dashed border-gray-400 pb-2">
                  <div className="flex justify-between">
                    <span>Z-HISOBOT RAQAMI:</span>
                    <span className="font-bold">{selectedZReport.zReportNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>SANA:</span>
                    <span>{selectedZReport.date}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>YOPILGAN VAQT:</span>
                    <span>{new Date(selectedZReport.closedAt).toLocaleTimeString('uz-UZ')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>KASSIR:</span>
                    <span>{selectedZReport.cashier}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>CHEKLAR SONI:</span>
                    <span>{selectedZReport.checksCount} ta</span>
                  </div>
                </div>

                <div className="space-y-1 border-b border-dashed border-gray-400 pb-2.5 text-[11px]">
                  <div className="flex justify-between">
                    <span>BOSHLANG‘ICH QOLDIQ:</span>
                    <span>{selectedZReport.startingCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="flex justify-between">
                    <span>NAQD SAVDO:</span>
                    <span className="font-bold">{selectedZReport.cashSales.toLocaleString()} so‘m</span>
                  </div>
                  <div className="flex justify-between">
                    <span>ELEKTRON (CLICK/PAYME):</span>
                    <span className="font-bold">{selectedZReport.cardSales.toLocaleString()} so‘m</span>
                  </div>
                  <div className="flex justify-between text-xs font-black pt-1 border-t border-gray-300">
                    <span>JAMI SAVDO TUSHUMI:</span>
                    <span>{selectedZReport.totalSales.toLocaleString()} so‘m</span>
                  </div>
                </div>

                <div className="space-y-1 border-b border-dashed border-gray-400 pb-2.5 text-[11px]">
                  <div className="flex justify-between">
                    <span>KASSAGA KIRITILGAN:</span>
                    <span>+{selectedZReport.cashInflow.toLocaleString()} so‘m</span>
                  </div>
                  <div className="flex justify-between">
                    <span>XARAJATLAR & CHIQIM:</span>
                    <span>-{selectedZReport.totalExpenses.toLocaleString()} so‘m</span>
                  </div>
                  <div className="flex justify-between font-bold pt-1 border-t border-gray-300">
                    <span>KUTILGAN NAQD:</span>
                    <span>{selectedZReport.expectedCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="flex justify-between font-black text-sm pt-0.5">
                    <span>HAQIQIY SANALGAN:</span>
                    <span>{selectedZReport.actualCash.toLocaleString()} so‘m</span>
                  </div>
                  <div className="flex justify-between text-[10px] pt-1">
                    <span>TAFOVUT (DISCREPANCY):</span>
                    <span className="font-bold">
                      {selectedZReport.discrepancy === 0
                        ? '0 (KAMOMADSIZ)'
                        : `${selectedZReport.discrepancy > 0 ? '+' : ''}${selectedZReport.discrepancy.toLocaleString()} so‘m`}
                    </span>
                  </div>
                </div>

                <div className="text-center pt-2 text-[9px] text-gray-500 uppercase tracking-widest">
                  *** SMENA YOPILDI &bull; SAHAR CENTRAL ***
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
