import React, { useState, useEffect, useMemo } from 'react';
import {
  History,
  Search,
  Filter,
  Eye,
  RotateCcw,
  Printer,
  Calendar,
  Building,
  DollarSign,
  FileText,
  AlertTriangle,
  X,
  CheckCircle2,
  Download,
} from 'lucide-react';
import { InboundReceipt, InboundReceiptItem } from '../../../types';
import { stockIntakeService } from '../../../services/stockIntakeService';
import { db } from '../../../services/database';
import { haptic } from '../../../utils/haptic';

interface ModeIntakeHistoryProps {
  branch: string;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const ModeIntakeHistory: React.FC<ModeIntakeHistoryProps> = ({
  branch,
  showToast,
}) => {
  const [receipts, setReceipts] = useState<InboundReceipt[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [selectedSupplier, setSelectedSupplier] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'CONFIRMED' | 'REVERSED'>('all');

  // Detail Modal
  const [selectedReceipt, setSelectedReceipt] = useState<InboundReceipt | null>(null);

  // Reversal Modal
  const [reversalModal, setReversalModal] = useState<{
    isOpen: boolean;
    receiptId: string;
    receiptNum: string;
    reason: string;
    isSubmitting: boolean;
  }>({
    isOpen: false,
    receiptId: '',
    receiptNum: '',
    reason: '',
    isSubmitting: false,
  });

  const loadReceipts = async () => {
    setIsLoading(true);
    try {
      const data = await stockIntakeService.getReceipts();
      setReceipts(data);
    } catch (err: any) {
      showToast('Kirimlar tarixini yuklashda xatolik', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReceipts();
  }, []);

  const suppliersList = useMemo(() => {
    const set = new Set<string>();
    receipts.forEach((r) => {
      if (r.supplier) set.add(r.supplier);
    });
    return Array.from(set).sort();
  }, [receipts]);

  const branchesList = useMemo(() => {
    const set = new Set<string>();
    receipts.forEach((r) => {
      if (r.branch) set.add(r.branch);
    });
    return Array.from(set).sort();
  }, [receipts]);

  const filteredReceipts = useMemo(() => {
    return receipts.filter((r) => {
      if (selectedStatus !== 'all' && r.status !== selectedStatus) return false;
      if (selectedBranch !== 'all' && r.branch !== selectedBranch) return false;
      if (selectedSupplier !== 'all' && r.supplier !== selectedSupplier) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchNum = r.receiptNumber.toLowerCase().includes(q);
        const matchInv = r.invoiceNumber?.toLowerCase().includes(q);
        const matchSup = r.supplier?.toLowerCase().includes(q);
        const matchItem = r.items?.some((it) => it.productName.toLowerCase().includes(q) || it.barcode?.includes(q));
        if (!matchNum && !matchInv && !matchSup && !matchItem) return false;
      }
      return true;
    });
  }, [receipts, selectedStatus, selectedBranch, selectedSupplier, searchQuery]);

  const handleOpenReversal = (receipt: InboundReceipt) => {
    setReversalModal({
      isOpen: true,
      receiptId: receipt.id,
      receiptNum: receipt.receiptNumber,
      reason: '',
      isSubmitting: false,
    });
  };

  const handleConfirmReversal = async () => {
    if (!reversalModal.reason.trim()) {
      showToast('Bekor qilish sababi kiritilishi shart', 'warning');
      return;
    }

    setReversalModal((prev) => ({ ...prev, isSubmitting: true }));
    try {
      await stockIntakeService.reverseReceipt(reversalModal.receiptId, reversalModal.reason.trim());
      haptic.notification('success');
      showToast(`Kirim #${reversalModal.receiptNum} muvaffaqiyatli bekor qilindi`, 'success');
      setReversalModal({ isOpen: false, receiptId: '', receiptNum: '', reason: '', isSubmitting: false });
      loadReceipts();
    } catch (err: any) {
      showToast(err.message || 'Kirimni bekor qilishda xatolik', 'error');
      setReversalModal((prev) => ({ ...prev, isSubmitting: false }));
    }
  };

  const handlePrintReceipt = (receipt: InboundReceipt) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const itemsHtml = receipt.items
      .map(
        (it, idx) => `
        <tr>
          <td style="padding: 4px; border-bottom: 1px dashed #ccc;">${idx + 1}. ${it.productName}</td>
          <td style="padding: 4px; border-bottom: 1px dashed #ccc; text-align: center;">${it.packageQuantity || it.quantity} ${it.unitType || it.unit || 'dona'}</td>
          <td style="padding: 4px; border-bottom: 1px dashed #ccc; text-align: right;">${Number(it.costPrice).toLocaleString()} so'm</td>
          <td style="padding: 4px; border-bottom: 1px dashed #ccc; text-align: right; font-weight: bold;">${(it.totalPurchaseAmount || 0).toLocaleString()} so'm</td>
        </tr>
      `
      )
      .join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Kirim Hujjati: ${receipt.receiptNumber}</title>
        <style>
          body { font-family: monospace; font-size: 12px; margin: 20px; }
          .header { text-align: center; margin-bottom: 15px; border-bottom: 2px solid #000; padding-bottom: 10px; }
          table { width: 100%; border-collapse: collapse; }
          .total { font-size: 14px; font-weight: bold; margin-top: 15px; text-align: right; }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>SAHAR.UZ — TOVAR KIRIMI</h2>
          <p>Hujjat: <strong>${receipt.receiptNumber}</strong></p>
          <p>Filial: ${receipt.branch} | Sana: ${receipt.arrivalDate}</p>
          <p>Yetkazib beruvchi: ${receipt.supplier || '—'} (Hujjat №: ${receipt.invoiceNumber || '—'})</p>
        </div>
        <table>
          <thead>
            <tr style="border-bottom: 1px solid #000;">
              <th style="text-align: left;">Mahsulot</th>
              <th style="text-align: center;">Miqdor</th>
              <th style="text-align: right;">Narx</th>
              <th style="text-align: right;">Jami</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>
        <div class="total">
          <p>Jami tovarlar: ${receipt.totalItemsCount}</p>
          <p>Jami summa: ${(receipt.totalCostAmount || 0).toLocaleString()} so'm</p>
          <p>To'langan: ${(receipt.paidAmount || 0).toLocaleString()} so'm</p>
          <p>Qarz: ${(receipt.remainingDebt || 0).toLocaleString()} so'm</p>
        </div>
        <script>window.print();</script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Kirim №, nakladnoy №, yetkazib beruvchi yoki tovar nomi..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-hidden"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Branch filter */}
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
            >
              <option value="all">Barcha filiallar</option>
              {branchesList.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            {/* Supplier filter */}
            <select
              value={selectedSupplier}
              onChange={(e) => setSelectedSupplier(e.target.value)}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold max-w-[180px]"
            >
              <option value="all">Barcha firmalar</option>
              {suppliersList.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            {/* Status filter */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as any)}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold"
            >
              <option value="all">Barcha holatlar</option>
              <option value="CONFIRMED">Tasdiqlangan</option>
              <option value="REVERSED">Bekor qilingan</option>
            </select>
          </div>
        </div>
      </div>

      {/* Receipts Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-slate-400">
            <div className="w-8 h-8 border-3 border-red-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <span className="text-xs font-bold">Kirimlar tarixi yuklanmoqda...</span>
          </div>
        ) : filteredReceipts.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <History className="w-12 h-12 mx-auto mb-2 text-slate-300 dark:text-slate-700 stroke-1" />
            <div className="font-bold text-sm text-slate-700 dark:text-slate-300">Hech qanday kirim hujjati topilmadi</div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100/80 dark:bg-slate-800/80 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Hujjat №</th>
                  <th className="py-2.5 px-3">Sana</th>
                  <th className="py-2.5 px-3">Filial</th>
                  <th className="py-2.5 px-3">Yetkazib beruvchi</th>
                  <th className="py-2.5 px-3 text-center">Tovarlar</th>
                  <th className="py-2.5 px-3 text-right">Summa</th>
                  <th className="py-2.5 px-3 text-right">To‘langan</th>
                  <th className="py-2.5 px-3 text-right">Qarz</th>
                  <th className="py-2.5 px-3 text-center">Holat</th>
                  <th className="py-2.5 px-3 text-center">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredReceipts.map((r) => {
                  const isReversed = r.status === 'REVERSED';
                  return (
                    <tr
                      key={r.id}
                      className={`hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors ${
                        isReversed ? 'opacity-60 bg-red-50/20' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
                        {r.receiptNumber}
                        {r.invoiceNumber && (
                          <div className="text-[10px] text-slate-400 font-normal">№ {r.invoiceNumber}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {r.arrivalDate}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                        {r.branch}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                        {r.supplier || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold">
                        {r.items?.length || 0} ta ({r.totalItemsCount || 0} dona)
                      </td>
                      <td className="py-2.5 px-3 text-right font-black text-slate-900 dark:text-white">
                        {(r.totalCostAmount || 0).toLocaleString()} so‘m
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-600">
                        {(r.paidAmount || 0).toLocaleString()} so‘m
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-amber-600">
                        {(r.remainingDebt || 0) > 0 ? `${(r.remainingDebt || 0).toLocaleString()} so‘m` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {isReversed ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300">
                            Bekor qilingan
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Tasdiqlangan
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedReceipt(r)}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                            title="Tafsilotlar"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrintReceipt(r)}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                            title="Chop etish"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {!isReversed && (
                            <button
                              type="button"
                              onClick={() => handleOpenReversal(r)}
                              className="p-1 text-red-400 hover:text-red-600 cursor-pointer"
                              title="Bekor qilish (Reversal)"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Details Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-2xl w-full border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-sm">Kirim Tafsilotlari: {selectedReceipt.receiptNumber}</h3>
                <p className="text-xs text-slate-400">
                  {selectedReceipt.supplier} • {selectedReceipt.branch} • {selectedReceipt.arrivalDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto flex-1 text-xs">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-[11px] font-bold text-slate-500 uppercase">
                    <tr>
                      <th className="py-2 px-3">Mahsulot</th>
                      <th className="py-2 px-3 text-center">Miqdor</th>
                      <th className="py-2 px-3 text-right">Xarid narxi</th>
                      <th className="py-2 px-3 text-right">Jami</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedReceipt.items?.map((it, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                          {it.productName}
                          {it.barcode && <span className="ml-1 text-slate-400 font-mono text-[10px]">[{it.barcode}]</span>}
                        </td>
                        <td className="py-2 px-3 text-center font-bold">
                          {it.packageQuantity || it.quantity} {it.unitType || it.unit || 'dona'}
                        </td>
                        <td className="py-2 px-3 text-right text-blue-600 font-bold">
                          {Number(it.costPrice).toLocaleString()} so‘m
                        </td>
                        <td className="py-2 px-3 text-right font-black">
                          {(it.totalPurchaseAmount || 0).toLocaleString()} so‘m
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Financial summary */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-800 flex justify-between items-center text-xs">
                <div>
                  <span>Jami xarid summasi: </span>
                  <strong className="text-slate-900 dark:text-white text-sm">
                    {(selectedReceipt.totalCostAmount || 0).toLocaleString()} so‘m
                  </strong>
                </div>
                <div>
                  <span>Qarz: </span>
                  <strong className="text-amber-600 text-sm">
                    {(selectedReceipt.remainingDebt || 0).toLocaleString()} so‘m
                  </strong>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handlePrintReceipt(selectedReceipt)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Chop etish</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reversal Confirmation Modal */}
      {reversalModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="p-4 bg-red-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-bold text-sm">Kirimni bekor qilish (Reversal)</h3>
              </div>
              <button
                type="button"
                onClick={() => setReversalModal((prev) => ({ ...prev, isOpen: false }))}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="text-slate-700 dark:text-slate-300">
                Siz haqiqatan ham <strong>#{reversalModal.receiptNum}</strong> raqamli kirim hujjatini bekor qilmoqchimisiz?
              </div>
              <div className="text-slate-500 text-[11px] p-2.5 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-xl">
                * Eslatma: Ushbu kirim orqali omborga qo‘shilgan mahsulot qoldiqlari qaytarib ayiriladi va buxgalteriya balansi moslashtiriladi.
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Bekor qilish sababi <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={reversalModal.reason}
                  onChange={(e) => setReversalModal((prev) => ({ ...prev, reason: e.target.value }))}
                  placeholder="Masalan: Tovar sifatsiz chiqqani uchun qaytarildi..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-hidden font-medium"
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReversalModal((prev) => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={reversalModal.isSubmitting}
                onClick={handleConfirmReversal}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{reversalModal.isSubmitting ? 'Bekor qilinmoqda...' : 'Tasdiqlash va bekor qilish'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
