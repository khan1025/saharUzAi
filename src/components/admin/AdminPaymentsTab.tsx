import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  DollarSign,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  RotateCcw,
  Search,
  Filter,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  Check,
} from 'lucide-react';
import { PaymentRecord, PaymentProviderType, PaymentStatus } from '../../types';
import { formatMoney } from '../../utils/formatters';

interface PaymentKpiData {
  todayRevenue: number;
  paidCount: number;
  pendingCount: number;
  failedCount: number;
  refundedAmount: number;
  providerStats: Record<string, { count: number; total: number }>;
}

export const AdminPaymentsTab: React.FC = () => {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [kpi, setKpi] = useState<PaymentKpiData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');

  // Selected payment for detail modal
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const fetchPayments = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search) params.append('search', search);
      if (providerFilter !== 'ALL') params.append('provider', providerFilter);
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      if (dateFilter) params.append('date', dateFilter);

      const res = await fetch(`/api/admin/payments?${params.toString()}`);
      if (!res.ok) {
        throw new Error('To‘lov ma’lumotlarini olishda server xatoligi yuz berdi');
      }
      const data = await res.json();
      if (data.success) {
        setPayments(data.payments || []);
        setKpi(data.kpi || null);
      } else {
        setError(data.error || 'Noma’lum xatolik');
      }
    } catch (e: any) {
      setError(e.message || 'Tarmoq xatoligi');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, [providerFilter, statusFilter, dateFilter]);

  const handleManualConfirm = async (paymentId: string) => {
    if (!window.confirm('Haqiqatan ham ushbu to‘lovni tasdiqlamoqchimisiz?')) return;
    setConfirmingId(paymentId);
    try {
      const res = await fetch(`/api/admin/payments/${paymentId}/manual-confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (data.success) {
        fetchPayments();
        if (selectedPayment && selectedPayment.id === paymentId) {
          setSelectedPayment(null);
        }
      } else {
        alert(data.error || 'Tasdiqlashda xatolik yuz berdi');
      }
    } catch (err: any) {
      alert(err.message || 'Xatolik yuz berdi');
    } finally {
      setConfirmingId(null);
    }
  };

  const getStatusBadge = (status: PaymentStatus) => {
    switch (status) {
      case 'PAID':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> PAID
          </span>
        );
      case 'PENDING':
      case 'PROCESSING':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-200">
            <Clock className="w-3 h-3" /> PENDING
          </span>
        );
      case 'FAILED':
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-red-800 border border-red-200">
            <AlertCircle className="w-3 h-3" /> FAILED
          </span>
        );
      case 'REFUNDED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-200">
            <RotateCcw className="w-3 h-3" /> REFUNDED
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700">
            {status}
          </span>
        );
    }
  };

  const getProviderBadge = (provider: PaymentProviderType) => {
    switch (provider) {
      case 'CLICK':
        return (
          <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-black text-[10px] tracking-wide">
            CLICK
          </span>
        );
      case 'PAYME':
        return (
          <span className="px-2 py-0.5 rounded bg-teal-500 text-white font-black text-[10px] tracking-wide">
            PAYME
          </span>
        );
      case 'XAZNA':
        return (
          <span className="px-2 py-0.5 rounded bg-purple-600 text-white font-black text-[10px] tracking-wide">
            XAZNA
          </span>
        );
      case 'PAYNET':
        return (
          <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-black text-[10px] tracking-wide">
            PAYNET
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded bg-stone-200 text-stone-800 font-bold text-[10px]">
            {provider}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs">
        <div>
          <h2 className="text-lg font-black text-stone-900 font-heading flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-red-600" />
            <span>To‘lovlar Boshqaruvi (Payment Gateway Center)</span>
          </h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Click, Payme, Xazna, Paynet tranzaksiyalari, tushum monitoringi va real vaqt auditi
          </p>
        </div>
        <button
          onClick={fetchPayments}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-stone-100 hover:bg-stone-200 active:scale-95 text-stone-700 font-bold text-xs rounded-xl transition-all cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Yangilash</span>
        </button>
      </div>

      {/* KPI Grid */}
      {kpi && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs">
            <div className="flex items-center justify-between text-stone-400 text-xs font-bold mb-1">
              <span>Bugungi Tushum</span>
              <DollarSign className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-lg sm:text-xl font-black text-emerald-600 font-heading">
              {formatMoney(kpi.todayRevenue)}
            </div>
            <div className="text-[10px] text-stone-400 mt-1">Bugungi muvaffaqiyatli to‘lovlar</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs">
            <div className="flex items-center justify-between text-stone-400 text-xs font-bold mb-1">
              <span>To‘langan (PAID)</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-lg sm:text-xl font-black text-stone-900 font-heading">
              {kpi.paidCount} ta
            </div>
            <div className="text-[10px] text-emerald-600 font-bold mt-1">Tranzaksiyalar tasdiqlangan</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs">
            <div className="flex items-center justify-between text-stone-400 text-xs font-bold mb-1">
              <span>Kutilmoqda (PENDING)</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-lg sm:text-xl font-black text-amber-600 font-heading">
              {kpi.pendingCount} ta
            </div>
            <div className="text-[10px] text-stone-400 mt-1">Tasdiqlanishi kutilmoqda</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs">
            <div className="flex items-center justify-between text-stone-400 text-xs font-bold mb-1">
              <span>Muvaffaqiyatsiz</span>
              <AlertCircle className="w-4 h-4 text-red-500" />
            </div>
            <div className="text-lg sm:text-xl font-black text-red-600 font-heading">
              {kpi.failedCount} ta
            </div>
            <div className="text-[10px] text-stone-400 mt-1">Bekor qilingan / Xato</div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs">
            <div className="flex items-center justify-between text-stone-400 text-xs font-bold mb-1">
              <span>Qaytarilgan (Refund)</span>
              <RotateCcw className="w-4 h-4 text-purple-500" />
            </div>
            <div className="text-lg sm:text-xl font-black text-purple-600 font-heading">
              {formatMoney(kpi.refundedAmount)}
            </div>
            <div className="text-[10px] text-stone-400 mt-1">Qaytarilgan mablag‘lar</div>
          </div>
        </div>
      )}

      {/* Provider Distribution Cards */}
      {kpi?.providerStats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {Object.entries(kpi.providerStats)
            .filter(([key]) => key !== 'MANUAL')
            .map(([providerName, stats]) => (
              <div
                key={providerName}
                onClick={() => setProviderFilter(providerFilter === providerName ? 'ALL' : providerName)}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
                  providerFilter === providerName
                    ? 'border-red-600 bg-red-50/40 ring-1 ring-red-600 shadow-sm'
                    : 'border-stone-200 bg-white hover:border-stone-300 shadow-2xs'
                }`}
              >
                <div className="flex items-center justify-between">
                  {getProviderBadge(providerName as PaymentProviderType)}
                  <span className="text-[10px] font-bold text-stone-400 font-mono">
                    {stats.count} ta
                  </span>
                </div>
                <div className="text-base font-black text-stone-900 font-heading mt-2">
                  {formatMoney(stats.total)}
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchPayments()}
              placeholder="Buyurtma ID, To‘lov ID yoki Tranzaksiya raqami bo‘yicha qidiruv..."
              className="w-full pl-9 pr-4 py-2 bg-stone-50 border border-stone-200 focus:border-red-500 rounded-xl text-xs font-medium text-stone-900 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 focus:outline-none"
            >
              <option value="ALL">Barcha provayderlar</option>
              <option value="CLICK">Click</option>
              <option value="PAYME">Payme</option>
              <option value="XAZNA">Xazna</option>
              <option value="PAYNET">Paynet</option>
              <option value="MANUAL">Manual / Kassa</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold text-stone-700 focus:outline-none"
            >
              <option value="ALL">Barcha holatlar</option>
              <option value="PAID">PAID (To‘langan)</option>
              <option value="PENDING">PENDING (Kutilmoqda)</option>
              <option value="FAILED">FAILED (Xato)</option>
              <option value="REFUNDED">REFUNDED (Qaytarilgan)</option>
            </select>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium text-stone-700 focus:outline-none"
            />

            {(search || providerFilter !== 'ALL' || statusFilter !== 'ALL' || dateFilter) && (
              <button
                onClick={() => {
                  setSearch('');
                  setProviderFilter('ALL');
                  setStatusFilter('ALL');
                  setDateFilter('');
                }}
                className="px-3 py-2 text-xs font-bold text-red-600 hover:text-red-700"
              >
                Filtrlarni tozalash
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-stone-400 text-xs font-bold flex items-center justify-center gap-2">
            <div className="w-4 h-4 border-2 border-red-600 border-t-transparent rounded-full animate-spin" />
            <span>To‘lovlar yuklanmoqda...</span>
          </div>
        ) : error ? (
          <div className="p-8 text-center text-red-600 text-xs font-bold">{error}</div>
        ) : payments.length === 0 ? (
          <div className="p-12 text-center text-stone-400 text-xs">
            To‘lovlar topilmadi
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-stone-50/80 border-b border-stone-200 text-stone-400 text-[10px] uppercase font-bold tracking-wider">
                  <th className="py-3 px-4">Buyurtma</th>
                  <th className="py-3 px-4">Provayder</th>
                  <th className="py-3 px-4">Summa</th>
                  <th className="py-3 px-4">Holat</th>
                  <th className="py-3 px-4">Tranzaksiya ID</th>
                  <th className="py-3 px-4">Sana & Vaqt</th>
                  <th className="py-3 px-4 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-stone-50/50 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-stone-900 font-mono">
                        #{p.metadata?.order_number || p.order_id}
                      </div>
                      <div className="text-[10px] text-stone-400 font-mono truncate max-w-[120px]">
                        {p.id}
                      </div>
                    </td>
                    <td className="py-3 px-4">{getProviderBadge(p.provider)}</td>
                    <td className="py-3 px-4 font-black text-stone-900 font-heading">
                      {formatMoney(p.amount)}
                    </td>
                    <td className="py-3 px-4">{getStatusBadge(p.status)}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-stone-600">
                      {p.provider_transaction_id || '—'}
                    </td>
                    <td className="py-3 px-4 text-stone-500 text-[11px]">
                      {new Date(p.created_at).toLocaleString('uz-UZ')}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        onClick={() => setSelectedPayment(p)}
                        className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        Batafsil
                      </button>
                      {p.status === 'PENDING' && (
                        <button
                          onClick={() => handleManualConfirm(p.id)}
                          disabled={confirmingId === p.id}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Tasdiqlash
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payment Detail Modal */}
      {selectedPayment && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl p-6 shadow-2xl border border-stone-200 space-y-4 animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="font-heading font-black text-base text-stone-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-red-600" />
                <span>To‘lov tafsilotlari</span>
              </h3>
              <button
                onClick={() => setSelectedPayment(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center font-bold text-xs"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-1.5 border-b border-stone-100">
                <span className="text-stone-500">To‘lov identifikatori:</span>
                <span className="font-mono font-bold text-stone-900">{selectedPayment.id}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-stone-100">
                <span className="text-stone-500">Buyurtma ID:</span>
                <span className="font-mono font-bold text-stone-900">{selectedPayment.order_id}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-stone-100">
                <span className="text-stone-500">To‘lov tizimi:</span>
                <span>{getProviderBadge(selectedPayment.provider)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-stone-100">
                <span className="text-stone-500">Summa:</span>
                <span className="font-black text-stone-900 text-sm font-heading">
                  {formatMoney(selectedPayment.amount)}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-stone-100">
                <span className="text-stone-500">Holat:</span>
                <span>{getStatusBadge(selectedPayment.status)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-stone-100">
                <span className="text-stone-500">Provayder Tranzaksiya ID:</span>
                <span className="font-mono text-stone-800">
                  {selectedPayment.provider_transaction_id || '—'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-stone-100">
                <span className="text-stone-500">Keshbek berilganmi:</span>
                <span className="font-bold text-stone-800">
                  {selectedPayment.cashback_credited ? '✅ Ha' : '❌ Yo‘q'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-stone-100">
                <span className="text-stone-500">Yaratilgan sana:</span>
                <span className="text-stone-800">
                  {new Date(selectedPayment.created_at).toLocaleString('uz-UZ')}
                </span>
              </div>
              {selectedPayment.paid_at && (
                <div className="flex justify-between py-1.5 border-b border-stone-100">
                  <span className="text-stone-500">To‘langan sana:</span>
                  <span className="text-stone-800">
                    {new Date(selectedPayment.paid_at).toLocaleString('uz-UZ')}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2">
              {selectedPayment.status === 'PENDING' && (
                <button
                  onClick={() => handleManualConfirm(selectedPayment.id)}
                  disabled={confirmingId === selectedPayment.id}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer"
                >
                  To‘lovni tasdiqlash
                </button>
              )}
              <button
                onClick={() => setSelectedPayment(null)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
