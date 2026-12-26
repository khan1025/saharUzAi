import React, { useState, useMemo, useEffect } from 'react';
import {
  Receipt,
  Search,
  Filter,
  Calendar,
  Printer,
  Download,
  Eye,
  RefreshCw,
  Building2,
  User,
  CreditCard,
  DollarSign,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  QrCode,
  FileText,
  ChevronLeft,
  X,
  Share2,
} from 'lucide-react';
import { db } from '../../../services/database';
import { OfflineSaleRecord, Order, Branch } from '../../../types';

interface ReceiptsManagementWorkspaceProps {
  onExit?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const ReceiptsManagementWorkspace: React.FC<ReceiptsManagementWorkspaceProps> = ({
  onExit,
  showToast = (msg) => console.log(msg),
}) => {
  const [offlineSales, setOfflineSales] = useState<OfflineSaleRecord[]>([]);
  const [onlineOrders, setOnlineOrders] = useState<Order[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'POS' | 'ONLINE'>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [dateRange, setDateRange] = useState<'TODAY' | 'YESTERDAY' | 'WEEK' | 'MONTH' | 'ALL'>('TODAY');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Selected receipt for detailed view & thermal printing
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printPaperWidth, setPrintPaperWidth] = useState<'80mm' | '58mm'>('80mm');

  // Load authoritative receipts
  const loadReceipts = () => {
    setIsLoading(true);
    try {
      const sales = db.getOfflineSales() || [];
      const orders = db.getOrders() || [];
      const brs = db.getBranches(false) || [];
      setOfflineSales(sales);
      setOnlineOrders(orders);
      setBranches(brs);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReceipts();
  }, []);

  // Format Tashkent date strings
  const getTodayStr = () => {
    const d = new Date();
    return d.toISOString().split('T')[0];
  };

  const getYesterdayStr = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.toISOString().split('T')[0];
  };

  // Unified list of all receipts
  const unifiedReceipts = useMemo(() => {
    const todayStr = getTodayStr();
    const yesterdayStr = getYesterdayStr();
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    const oneMonthAgo = new Date();
    oneMonthAgo.setDate(oneMonthAgo.getDate() - 30);

    const list: Array<{
      id: string;
      receiptNumber: string;
      source: 'POS' | 'ONLINE';
      createdAt: string;
      dateStr: string;
      customerName: string;
      customerPhone: string;
      cashierName: string;
      branch: string;
      paymentMethod: string;
      itemsCount: number;
      totalAmount: number;
      discountAmount: number;
      cashbackEarned: number;
      cashbackRedeemed: number;
      netPaidAmount: number;
      status: string;
      raw: any;
    }> = [];

    // 1. Process POS receipts
    offlineSales.forEach((s) => {
      const dateStr = s.business_date || (s.device_created_at || s.createdAt || '').split('T')[0] || todayStr;
      const total = s.totalAmount || 0;
      const discount = s.discountAmount || 0;
      const netPaid = s.netPaidAmount ?? s.paidAmount ?? (total - discount);

      list.push({
        id: s.id,
        receiptNumber: s.receiptNumber || `CHK-${s.id.slice(-6)}`,
        source: 'POS',
        createdAt: s.device_created_at || s.createdAt || new Date().toISOString(),
        dateStr,
        customerName: s.customerName || 'Noma’lum mijoz',
        customerPhone: s.customerPhone || '—',
        cashierName: s.cashierName || 'Kassir',
        branch: s.branch || 'Chirchiq filiali',
        paymentMethod: s.paymentMethod || 'CASH',
        itemsCount: (s.items || []).reduce((sum, it) => sum + (it.quantity || 1), 0),
        totalAmount: total,
        discountAmount: discount,
        cashbackEarned: s.cashbackEarned || 0,
        cashbackRedeemed: s.cashbackRedeemed || 0,
        netPaidAmount: netPaid,
        status: s.status || 'COMPLETED',
        raw: s,
      });
    });

    // 2. Process Online orders receipts
    onlineOrders.forEach((o) => {
      const dateStr = o.business_date || (o.created_at || '').split('T')[0] || todayStr;
      const total = o.total || 0;
      const discount = (o as any).discount || 0;
      const netPaid = total;

      list.push({
        id: o.id,
        receiptNumber: o.order_number || o.id,
        source: 'ONLINE',
        createdAt: o.created_at || new Date().toISOString(),
        dateStr,
        customerName: o.customer_name || 'Online mijoz',
        customerPhone: o.customer_phone || '—',
        cashierName: 'Online tizim',
        branch: (o as any).branch || 'Bosh do‘kon',
        paymentMethod: (o as any).payment_method || 'CASH',
        itemsCount: (o.items || []).reduce((sum, it) => sum + (it.quantity || 1), 0),
        totalAmount: total + discount,
        discountAmount: discount,
        cashbackEarned: (o as any).cashback_earned || 0,
        cashbackRedeemed: (o as any).cashback_used || 0,
        netPaidAmount: netPaid,
        status: o.status === 'Bekor qilindi' ? 'CANCELLED' : 'COMPLETED',
        raw: o,
      });
    });

    // Apply Filters
    return list.filter((r) => {
      // Source filter
      if (sourceFilter !== 'ALL' && r.source !== sourceFilter) return false;

      // Branch filter
      if (branchFilter !== 'ALL' && !r.branch.toLowerCase().includes(branchFilter.toLowerCase())) {
        return false;
      }

      // Payment filter
      if (paymentFilter !== 'ALL') {
        const pm = r.paymentMethod.toUpperCase();
        if (paymentFilter === 'CASH' && pm !== 'CASH' && pm !== 'NAQD') return false;
        if (paymentFilter === 'CLICK' && !pm.includes('CLICK')) return false;
        if (paymentFilter === 'PAYME' && !pm.includes('PAYME')) return false;
        if (paymentFilter === 'CARD' && !pm.includes('CARD') && !pm.includes('KARTA') && !pm.includes('TERMINAL')) return false;
      }

      // Date range filter
      if (dateRange === 'TODAY' && r.dateStr !== todayStr) return false;
      if (dateRange === 'YESTERDAY' && r.dateStr !== yesterdayStr) return false;
      if (dateRange === 'WEEK' && new Date(r.createdAt) < oneWeekAgo) return false;
      if (dateRange === 'MONTH' && new Date(r.createdAt) < oneMonthAgo) return false;
      if (customStartDate && r.dateStr < customStartDate) return false;
      if (customEndDate && r.dateStr > customEndDate) return false;

      // Search query filter (receipt number, phone, customer name, ID)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchNum = r.receiptNumber.toLowerCase().includes(q);
        const matchPhone = r.customerPhone.includes(q);
        const matchName = r.customerName.toLowerCase().includes(q);
        const matchId = r.id.toLowerCase().includes(q);
        if (!matchNum && !matchPhone && !matchName && !matchId) return false;
      }

      return true;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [offlineSales, onlineOrders, sourceFilter, branchFilter, paymentFilter, dateRange, customStartDate, customEndDate, searchQuery]);

  // Key KPI Metrics
  const metrics = useMemo(() => {
    const totalCount = unifiedReceipts.length;
    const totalSum = unifiedReceipts.reduce((sum, r) => sum + r.netPaidAmount, 0);
    const totalCash = unifiedReceipts
      .filter((r) => r.paymentMethod.toUpperCase() === 'CASH' || r.paymentMethod.toUpperCase() === 'NAQD')
      .reduce((sum, r) => sum + r.netPaidAmount, 0);
    const totalElectronic = totalSum - totalCash;
    const totalDiscounts = unifiedReceipts.reduce((sum, r) => sum + r.discountAmount, 0);
    const totalCashbackGiven = unifiedReceipts.reduce((sum, r) => sum + r.cashbackEarned, 0);
    const refundedCount = unifiedReceipts.filter((r) => r.status === 'REFUNDED' || r.status === 'CANCELLED').length;
    const averageCheck = totalCount > 0 ? Math.round(totalSum / totalCount) : 0;

    return {
      totalCount,
      totalSum,
      totalCash,
      totalElectronic,
      totalDiscounts,
      totalCashbackGiven,
      refundedCount,
      averageCheck,
    };
  }, [unifiedReceipts]);

  // Thermal Print Handler
  const handlePrintReceipt = (receipt: any) => {
    setSelectedReceipt(receipt);
    setIsPrintModalOpen(true);
  };

  const triggerPhysicalPrint = () => {
    window.print();
    showToast('Chek printerga yuborildi', 'success');
  };

  return (
    <div className="flex-1 flex flex-col bg-stone-900 text-stone-100 min-h-screen">
      {/* 1. Header with Title & Back Navigation */}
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
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-heading font-black text-white">
                  Cheklar & Kvitansiyalar
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  Mustaqil Modul
                </span>
              </div>
              <p className="text-xs text-stone-400">
                Savdo cheklari, fiskal kvitansiyalar, qaytarishlar va Xprinter XP-365B chop etish
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadReceipts}
              disabled={isLoading}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 transition-colors"
              title="Yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-400' : ''}`} />
            </button>
          </div>
        </div>

        {/* 2. Top Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 mt-4">
          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Jami Cheklar
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-black text-white">{metrics.totalCount} ta</span>
            </div>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Umumiy Tushum
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-base sm:text-lg font-black text-emerald-400">
                {metrics.totalSum.toLocaleString()} so‘m
              </span>
            </div>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Naqd To‘lov
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-base sm:text-lg font-black text-amber-300">
                {metrics.totalCash.toLocaleString()} so‘m
              </span>
            </div>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Elektron (Click/Payme)
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-base sm:text-lg font-black text-blue-400">
                {metrics.totalElectronic.toLocaleString()} so‘m
              </span>
            </div>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              O‘rtacha Chek
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-base sm:text-lg font-black text-purple-300">
                {metrics.averageCheck.toLocaleString()} so‘m
              </span>
            </div>
          </div>

          <div className="p-3 bg-stone-900/90 rounded-2xl border border-stone-800">
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
              Qaytarilganlar
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-black text-red-400">{metrics.refundedCount} ta</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Search and Multi-Filtering Control Bar */}
      <div className="p-4 sm:px-6 border-b border-stone-800/80 bg-stone-950/60 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          {/* Main Search Input */}
          <div className="sm:col-span-4 relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Chek raqami (CHK-...), telefon, buyurtma ID..."
              className="w-full pl-10 pr-4 py-2 bg-stone-900 border border-stone-700/80 rounded-xl text-xs text-stone-100 placeholder-stone-500 focus:outline-hidden focus:border-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Date Range Selector */}
          <div className="sm:col-span-3 flex items-center gap-1 bg-stone-900 p-1 rounded-xl border border-stone-700/80">
            {(['TODAY', 'YESTERDAY', 'WEEK', 'ALL'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setDateRange(r)}
                className={`flex-1 py-1.5 text-[11px] font-bold rounded-lg transition-all ${
                  dateRange === r
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                {r === 'TODAY' ? 'Bugun' : r === 'YESTERDAY' ? 'Kecha' : r === 'WEEK' ? '7 kun' : 'Hammasi'}
              </button>
            ))}
          </div>

          {/* Source Filter (POS vs Online) */}
          <div className="sm:col-span-2">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as any)}
              className="w-full py-2 px-3 bg-stone-900 border border-stone-700/80 rounded-xl text-xs text-stone-200 focus:outline-hidden"
            >
              <option value="ALL">Manba: Barchasi</option>
              <option value="POS">🧾 Offline Kassa</option>
              <option value="ONLINE">🌐 Online Buyurtma</option>
            </select>
          </div>

          {/* Payment Method Filter */}
          <div className="sm:col-span-3">
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="w-full py-2 px-3 bg-stone-900 border border-stone-700/80 rounded-xl text-xs text-stone-200 focus:outline-hidden"
            >
              <option value="ALL">To‘lov turi: Barchasi</option>
              <option value="CASH">💵 Naqd pul</option>
              <option value="CLICK">📲 Click</option>
              <option value="PAYME">💳 Payme</option>
              <option value="CARD">💳 Bank kartasi / Terminal</option>
            </select>
          </div>
        </div>
      </div>

      {/* 4. Receipts List / Table */}
      <div className="flex-1 p-4 sm:px-6">
        {unifiedReceipts.length === 0 ? (
          <div className="bg-stone-950/40 rounded-3xl border border-stone-800 p-12 text-center max-w-md mx-auto my-12 space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-stone-800/80 text-stone-500 flex items-center justify-center mx-auto">
              <Receipt className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-white">Cheklar topilmadi</h3>
            <p className="text-xs text-stone-400 leading-relaxed">
              Tanlangan filtr va qidiruv bo‘yicha chek mavjud emas. Filtrlarni tozalab qayta urinib ko‘ring.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setDateRange('ALL');
                setSourceFilter('ALL');
                setPaymentFilter('ALL');
              }}
              className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Filtrlarni tozalash
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-stone-400 px-1 font-semibold">
              <span>Ko‘rsatilmoqda: {unifiedReceipts.length} ta chek</span>
              <span>Xprinter XP-365B 80mm formatiga tayyor</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {unifiedReceipts.map((rcp) => (
                <div
                  key={rcp.id}
                  className="bg-stone-950/80 hover:bg-stone-950 border border-stone-800 hover:border-blue-500/40 rounded-2xl p-4 transition-all space-y-3 relative overflow-hidden group shadow-xs"
                >
                  {/* Status Indicator Bar */}
                  <div
                    className={`absolute top-0 left-0 right-0 h-1 ${
                      rcp.status === 'CANCELLED' || rcp.status === 'REFUNDED'
                        ? 'bg-red-500'
                        : rcp.source === 'POS'
                        ? 'bg-blue-500'
                        : 'bg-emerald-500'
                    }`}
                  />

                  {/* Top info: Receipt number & Source */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-black text-white bg-stone-900 px-2 py-1 rounded-lg border border-stone-800">
                        {rcp.receiptNumber}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          rcp.source === 'POS'
                            ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                            : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {rcp.source === 'POS' ? 'KASSA' : 'ONLINE'}
                      </span>
                    </div>

                    <span className="text-[11px] text-stone-400 font-mono">
                      {new Date(rcp.createdAt).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  {/* Customer and Cashier */}
                  <div className="text-xs space-y-1">
                    <div className="flex items-center justify-between text-stone-300">
                      <span className="text-stone-400">Mijoz:</span>
                      <span className="font-bold truncate max-w-[170px]">{rcp.customerName}</span>
                    </div>
                    {rcp.customerPhone && rcp.customerPhone !== '—' && (
                      <div className="flex items-center justify-between text-stone-400 font-mono text-[11px]">
                        <span>Telefon:</span>
                        <span>{rcp.customerPhone}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-stone-400 text-[11px]">
                      <span>Kassir / Filial:</span>
                      <span className="truncate max-w-[170px] text-stone-300 font-medium">
                        {rcp.cashierName} &bull; {rcp.branch}
                      </span>
                    </div>
                  </div>

                  {/* Financials Breakdown */}
                  <div className="pt-2 border-t border-stone-900 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-stone-400 block">Jami to‘lov:</span>
                      <span className="text-base font-black text-emerald-400 font-mono">
                        {rcp.netPaidAmount.toLocaleString()} so‘m
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-stone-400 block">Usul:</span>
                      <span className="text-xs font-bold text-amber-300 uppercase">
                        {rcp.paymentMethod}
                      </span>
                    </div>
                  </div>

                  {/* Action Buttons: View Details & Reprint */}
                  <div className="pt-2 border-t border-stone-900 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedReceipt(rcp)}
                      className="flex-1 py-2 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer border border-stone-800"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Tafsilotlar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintReceipt(rcp)}
                      className="px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      title="Chekni chop etish (Xprinter 80mm)"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Chop etish</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 5. Receipt Details Modal */}
      {selectedReceipt && !isPrintModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-stone-950 border border-stone-800 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="p-4 border-b border-stone-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-400 flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white font-heading">
                    Chek #{selectedReceipt.receiptNumber}
                  </h3>
                  <p className="text-[11px] text-stone-400">
                    {new Date(selectedReceipt.createdAt).toLocaleString('uz-UZ')} &bull; {selectedReceipt.branch}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="w-8 h-8 rounded-full bg-stone-900 hover:bg-stone-800 flex items-center justify-center text-stone-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Customer & Cashier block */}
              <div className="bg-stone-900/60 rounded-2xl p-3 border border-stone-800/80 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-[10px] text-stone-400 block">Xaridor:</span>
                  <span className="font-bold text-stone-200">{selectedReceipt.customerName}</span>
                  <span className="block text-[11px] text-stone-400 font-mono">{selectedReceipt.customerPhone}</span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 block">Kassir / Operator:</span>
                  <span className="font-bold text-stone-200">{selectedReceipt.cashierName}</span>
                  <span className="block text-[11px] text-blue-400 font-medium">{selectedReceipt.source} operatsiyasi</span>
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-1.5">
                <span className="text-xs font-bold text-stone-400 px-1">Xarid qilingan mahsulotlar</span>
                <div className="bg-stone-900/60 rounded-2xl border border-stone-800 divide-y divide-stone-800/80 overflow-hidden">
                  {(selectedReceipt.raw?.items || []).map((it: any, idx: number) => {
                    const itemName = it.name || it.product_name || `Mahsulot #${idx + 1}`;
                    const qty = it.quantity || 1;
                    const price = it.price || it.sale_price || 0;
                    const total = it.total || (qty * price);

                    return (
                      <div key={idx} className="p-2.5 flex items-center justify-between text-xs">
                        <div className="flex-1 min-w-0 pr-2">
                          <p className="font-bold text-stone-200 truncate">{itemName}</p>
                          <p className="text-[11px] text-stone-400 font-mono">
                            {qty} x {price.toLocaleString()} so‘m
                          </p>
                        </div>
                        <span className="font-mono font-bold text-stone-100">
                          {total.toLocaleString()} so‘m
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Financial Totals */}
              <div className="bg-stone-900/80 rounded-2xl p-3.5 border border-stone-800 space-y-2 text-xs">
                <div className="flex justify-between text-stone-400">
                  <span>Oraliq summa:</span>
                  <span className="font-mono font-bold text-stone-200">
                    {selectedReceipt.totalAmount.toLocaleString()} so‘m
                  </span>
                </div>
                {selectedReceipt.discountAmount > 0 && (
                  <div className="flex justify-between text-amber-400">
                    <span>Chegirma:</span>
                    <span className="font-mono font-bold">
                      -{selectedReceipt.discountAmount.toLocaleString()} so‘m
                    </span>
                  </div>
                )}
                {selectedReceipt.cashbackEarned > 0 && (
                  <div className="flex justify-between text-purple-400">
                    <span>Berilgan keshbek:</span>
                    <span className="font-mono font-bold">
                      +{selectedReceipt.cashbackEarned} ball
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-stone-800 flex justify-between text-sm font-black">
                  <span className="text-white">To‘langan summa:</span>
                  <span className="text-emerald-400 font-mono">
                    {selectedReceipt.netPaidAmount.toLocaleString()} so‘m
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-stone-800 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handlePrintReceipt(selectedReceipt)}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                <Printer className="w-4 h-4" />
                <span>Termal chop etish (Xprinter 80mm)</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="px-4 py-2.5 bg-stone-900 hover:bg-stone-800 text-stone-300 rounded-xl text-xs font-bold transition-colors"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Thermal Printer Preview Modal (XP-365B 80mm compatible) */}
      {isPrintModalOpen && selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-stone-950 border border-stone-800 rounded-3xl max-w-md w-full max-h-[95vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Actions */}
            <div className="p-3 bg-stone-900 border-b border-stone-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <Printer className="w-4 h-4 text-blue-400" />
                <span>Termal Chek Chop Etish</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={triggerPhysicalPrint}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Chop etish</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(false)}
                  className="w-7 h-7 rounded-lg bg-stone-800 hover:bg-stone-700 flex items-center justify-center text-stone-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Thermal Slip Preview (80mm Paper styled in Monospace white card) */}
            <div className="flex-1 overflow-y-auto p-4 flex justify-center bg-stone-900/50">
              <div
                id="thermal-receipt-printable"
                className="bg-white text-black p-5 rounded-lg shadow-lg font-mono text-xs w-[80mm] min-w-[280px] max-w-[320px] leading-tight space-y-3"
              >
                {/* Store Header */}
                <div className="text-center space-y-0.5 border-b border-dashed border-gray-400 pb-3">
                  <h2 className="text-base font-black tracking-wider uppercase">SAHAR.UZ</h2>
                  <p className="text-[10px]">Supermarket & Onlayn Yetkazish</p>
                  <p className="text-[10px] text-gray-700">{selectedReceipt.branch}</p>
                  <p className="text-[10px] text-gray-700">+998 70 715 00 11</p>
                </div>

                {/* Fiscal Meta */}
                <div className="text-[10px] space-y-0.5 border-b border-dashed border-gray-400 pb-2">
                  <div className="flex justify-between">
                    <span>CHEK:</span>
                    <span className="font-bold">{selectedReceipt.receiptNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>SANA:</span>
                    <span>{new Date(selectedReceipt.createdAt).toLocaleDateString('uz-UZ')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>VAQT:</span>
                    <span>{new Date(selectedReceipt.createdAt).toLocaleTimeString('uz-UZ')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>KASSIR:</span>
                    <span>{selectedReceipt.cashierName}</span>
                  </div>
                  {selectedReceipt.customerPhone && selectedReceipt.customerPhone !== '—' && (
                    <div className="flex justify-between">
                      <span>MIJOZ:</span>
                      <span>{selectedReceipt.customerPhone}</span>
                    </div>
                  )}
                </div>

                {/* Itemized Lines */}
                <div className="space-y-1.5 border-b border-dashed border-gray-400 pb-3">
                  {(selectedReceipt.raw?.items || []).map((it: any, i: number) => {
                    const name = it.name || it.product_name || `Mahsulot #${i + 1}`;
                    const qty = it.quantity || 1;
                    const price = it.price || it.sale_price || 0;
                    const sum = it.total || (qty * price);

                    return (
                      <div key={i} className="text-[11px]">
                        <div className="font-bold truncate">{name}</div>
                        <div className="flex justify-between text-gray-700">
                          <span>{qty} x {price.toLocaleString()}</span>
                          <span className="font-bold text-black">{sum.toLocaleString()} so‘m</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Totals */}
                <div className="space-y-1 border-b border-dashed border-gray-400 pb-3 text-[11px]">
                  <div className="flex justify-between">
                    <span>ORALIQ SUMMA:</span>
                    <span>{selectedReceipt.totalAmount.toLocaleString()} so‘m</span>
                  </div>
                  {selectedReceipt.discountAmount > 0 && (
                    <div className="flex justify-between">
                      <span>CHEGIRMA:</span>
                      <span>-{selectedReceipt.discountAmount.toLocaleString()} so‘m</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-black pt-1 border-t border-black">
                    <span>JAMI TO‘LOV:</span>
                    <span>{selectedReceipt.netPaidAmount.toLocaleString()} so‘m</span>
                  </div>
                  <div className="flex justify-between text-[10px] text-gray-700 pt-1">
                    <span>TO‘LOV USULI:</span>
                    <span className="font-bold uppercase">{selectedReceipt.paymentMethod}</span>
                  </div>
                  {selectedReceipt.cashbackEarned > 0 && (
                    <div className="flex justify-between text-[10px] text-gray-700">
                      <span>HISOBLANGAN KESHBEK:</span>
                      <span className="font-bold">+{selectedReceipt.cashbackEarned} ball</span>
                    </div>
                  )}
                </div>

                {/* QR Code and Footer message */}
                <div className="text-center pt-2 space-y-1.5">
                  <div className="w-20 h-20 mx-auto bg-gray-100 flex items-center justify-center border border-gray-300 rounded">
                    <QrCode className="w-14 h-14 text-black" />
                  </div>
                  <p className="text-[9px] uppercase tracking-wider font-bold">Xaridingiz uchun rahmat!</p>
                  <p className="text-[8px] text-gray-500">Telegram: @sahar_uz &bull; sahovat.uz</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
