import React, { useState, useEffect } from 'react';
import {
  X,
  FileCheck,
  Printer,
  Calendar,
  Building2,
  CheckCircle2,
  AlertCircle,
  Download,
  ArrowRight,
  TrendingUp,
  Receipt,
  CreditCard,
} from 'lucide-react';
import { Supplier } from '../../../types';
import { db } from '../../../services/database';

interface SupplierReconciliationModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplier: Supplier | null;
}

export const SupplierReconciliationModal: React.FC<SupplierReconciliationModalProps> = ({
  isOpen,
  onClose,
  supplier,
}) => {
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [statement, setStatement] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !supplier) return;
    loadStatement();
  }, [isOpen, supplier, startDate, endDate]);

  const loadStatement = () => {
    if (!supplier) return;
    setIsLoading(true);
    try {
      const data = db.getSupplierReconciliationStatement(supplier.id, startDate, endDate);
      setStatement(data);
    } catch (err) {
      console.error('Error generating reconciliation statement:', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen || !supplier) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-4xl shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150 my-auto flex flex-col max-h-[92vh]">
        {/* Modal Top Bar (Screen only) */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0 print:hidden">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center font-bold">
              <FileCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 font-heading">
                Solishtirma Dalolatnoma (Акт сверки)
              </h2>
              <p className="text-[11px] text-slate-500">
                {supplier.name} bilan o‘zaro hisob-kitoblar solishtirmasi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Chop etish / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Date Filter Bar (Screen only) */}
        <div className="p-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-600">Davr:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
            />
            <span className="text-slate-400">—</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
            />
          </div>

          <div className="text-[11px] text-slate-500">
            Hujjat tuzilgan sana: <strong className="font-mono">{new Date().toLocaleDateString('uz-UZ')}</strong>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-10 space-y-6 text-slate-800 font-sans print:p-0 print:overflow-visible">
          {/* Official Act Header */}
          <div className="text-center space-y-1 border-b-2 border-slate-900 pb-4">
            <h1 className="text-lg font-black uppercase tracking-wider text-slate-900">
              O‘zaro hisob-kitoblar solishtirma dalolatnomasi
            </h1>
            <p className="text-xs text-slate-600">
              {startDate} dan {endDate} gacha bo‘lgan davr uchun
            </p>
          </div>

          {/* Parties Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 text-xs p-3.5 bg-slate-50 rounded-xl border border-slate-200">
            <div>
              <p className="text-[10px] font-black uppercase text-slate-400">1-tomon (Xaridor):</p>
              <p className="font-bold text-sm text-slate-900">«SAHAR.UZ» Supermarket</p>
              <p className="text-slate-600 mt-0.5">Toshkent shahar, Yunusobod tumani</p>
              <p className="text-slate-600 font-mono">STIR: 309812745</p>
            </div>
            <div>
              <p className="text-[10px] font-black uppercase text-slate-400">2-tomon (Yetkazib beruvchi):</p>
              <p className="font-bold text-sm text-slate-900">{supplier.name}</p>
              <p className="text-slate-600 mt-0.5">{supplier.legal_name || supplier.address || 'O‘zbekiston'}</p>
              <p className="text-slate-600 font-mono">STIR: {supplier.inn || 'Mavjud emas'}</p>
            </div>
          </div>

          {/* Balances Summary Cards */}
          {statement && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 text-center">
              <div className="p-2.5 sm:p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-slate-400 block truncate">Boshlang‘ich qarz</span>
                <p className="text-xs sm:text-sm font-black font-mono text-slate-900 mt-0.5 truncate">
                  {statement.openingDebt.toLocaleString()} so‘m
                </p>
              </div>
              <div className="p-2.5 sm:p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-blue-600 block truncate">Xaridlar (Debet)</span>
                <p className="text-xs sm:text-sm font-black font-mono text-blue-700 mt-0.5 truncate">
                  +{statement.periodPurchasesSum.toLocaleString()} so‘m
                </p>
              </div>
              <div className="p-2.5 sm:p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-emerald-600 block truncate">To‘lovlar (Kredit)</span>
                <p className="text-xs sm:text-sm font-black font-mono text-emerald-700 mt-0.5 truncate">
                  -{statement.periodPaidSum.toLocaleString()} so‘m
                </p>
              </div>
              <div className="p-2.5 sm:p-3 bg-red-50 rounded-xl border border-red-200">
                <span className="text-[10px] font-bold uppercase text-red-600 block truncate">Yakuniy qarz</span>
                <p className="text-xs sm:text-sm font-black font-mono text-red-700 mt-0.5 truncate">
                  {statement.closingDebt.toLocaleString()} so‘m
                </p>
              </div>
            </div>
          )}

          {/* Detailed Movements Table */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Operatsiyalar tafsiloti (Xaridlar va To‘lovlar)
            </h3>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                    <th className="py-2.5 px-3">Sana</th>
                    <th className="py-2.5 px-3">Operatsiya / Hujjat</th>
                    <th className="py-2.5 px-3 text-right text-blue-700">Kirim / Debet (so‘m)</th>
                    <th className="py-2.5 px-3 text-right text-emerald-700">To‘lov / Kredit (so‘m)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  {statement && statement.receipts.length === 0 && statement.payments.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400 font-sans">
                        Tanlangan davrda operatsiyalar mavjud emas
                      </td>
                    </tr>
                  ) : null}

                  {/* Purchases */}
                  {statement?.receipts.map((r: any) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3">{r.arrivalDate || r.createdAt.split('T')[0]}</td>
                      <td className="py-2 px-3 font-sans">
                        <span className="font-bold text-slate-800">
                          Xarid: {r.receiptNumber || r.invoiceNumber}
                        </span>{' '}
                        ({r.itemsCount || r.items?.length || 1} ta tovar)
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-blue-700">
                        {(r.totalCostAmount || 0).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-400">—</td>
                    </tr>
                  ))}

                  {/* Payments */}
                  {statement?.payments.map((p: any) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3">{p.date}</td>
                      <td className="py-2 px-3 font-sans">
                        <span className="font-bold text-emerald-800">To‘lov: {p.payment_method}</span>{' '}
                        {p.note ? `— ${p.note}` : ''}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-400">—</td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-700">
                        {(p.amount || 0).toLocaleString()}
                      </td>
                    </tr>
                  ))}

                  {/* Adjustments */}
                  {statement?.adjustments.map((a: any) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3">{a.date}</td>
                      <td className="py-2 px-3 font-sans text-purple-800">
                        Tuzatish: {a.reason}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-purple-700">
                        {a.type === 'DEBIT_INCREASE' ? a.amount.toLocaleString() : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-purple-700">
                        {a.type === 'CREDIT_DECREASE' ? a.amount.toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Signatures & Stamp block */}
          <div className="pt-8 border-t border-slate-200 grid grid-cols-2 gap-8 text-xs">
            <div className="space-y-4">
              <p className="font-bold text-slate-900">«SAHAR.UZ» nomidan:</p>
              <div className="h-12 border-b border-dashed border-slate-300 flex items-end">
                <span className="text-[10px] text-slate-400">Imzo / F.I.Sh.</span>
              </div>
              <p className="text-[10px] text-slate-400">M.O‘. (Muhr o‘rni)</p>
            </div>

            <div className="space-y-4">
              <p className="font-bold text-slate-900">«{supplier.name}» nomidan:</p>
              <div className="h-12 border-b border-dashed border-slate-300 flex items-end">
                <span className="text-[10px] text-slate-400">Imzo / F.I.Sh.</span>
              </div>
              <p className="text-[10px] text-slate-400">M.O‘. (Muhr o‘rni)</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
