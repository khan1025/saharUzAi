import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  Search,
  RefreshCw,
  Printer,
  Eye,
  X,
} from 'lucide-react';
import { PosReceiptView } from '../../types';
import { authService, safeParseJson } from '../../services/authService';
import { posAudio } from './posAudio';

interface PosReceiptsTabProps {
  branchName: string;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const PosReceiptsTab: React.FC<PosReceiptsTabProps> = ({ branchName, showToast }) => {
  const [receipts, setReceipts] = useState<PosReceiptView[]>([]);
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'OFFLINE_SALE' | 'ONLINE_ORDER' | 'RETURN'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [previewReceipt, setPreviewReceipt] = useState<PosReceiptView | null>(null);
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');

  const fetchReceipts = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'ALL') params.set('type', typeFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await fetch(`/api/pos/receipts?${params.toString()}`, {
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
      });
      const parsed = await safeParseJson(res);
      if (res.ok && parsed.data?.success) {
        setReceipts(parsed.data.receipts || []);
      }
    } catch {
      showToast?.('Cheklarni yuklashda xatolik', 'warning');
    } finally {
      setIsLoading(false);
    }
  }, [typeFilter, searchQuery, showToast]);

  useEffect(() => {
    fetchReceipts();
  }, [fetchReceipts]);

  const handlePrintReceipt = async (r: PosReceiptView) => {
    posAudio.playScanBeep();
    try {
      const res = await fetch('/api/printing/receipt', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          paperWidth,
          idempotencyKey: `center-print-${r.id}-${Date.now()}`,
          receiptData: {
            receiptNumber: r.receiptNumber,
            branch: r.branch || branchName,
            cashierName: r.cashierName,
            customerName: r.customerName,
            customerPhone: r.customerPhone || '',
            createdAt: r.createdAt,
            paymentMethod: r.paymentMethod,
            subtotal: r.subtotal,
            discountAmount: r.discountAmount,
            cashbackRedeemed: r.cashbackRedeemed,
            cashbackEarned: r.cashbackEarned,
            netAmount: r.netAmount,
            items: r.items.map((it) => ({
              name: it.productName,
              quantity: it.quantity,
              price: it.price,
              total: it.total,
            })),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast?.(`Chek #${r.receiptNumber} printerga yuborildi`, 'success');
        return;
      }
    } catch {}

    // Safe hidden iframe print (no window.open)
    const rows = r.items
      .map(
        (it) =>
          `<tr><td>${it.productName}</td><td style="text-align:center">${it.quantity}</td><td style="text-align:right">${it.total.toLocaleString()}</td></tr>`
      )
      .join('');
    const html = `<html><head><style>body{font-family:monospace;font-size:11px;width:${paperWidth === '58mm' ? '210px' : '280px'};padding:8px;color:#000}table{width:100%;border-collapse:collapse}td{padding:3px 0;border-bottom:1px dashed #999}</style></head><body><h3 style="text-align:center;margin:0">SAHAR.UZ</h3><p style="text-align:center;margin:2px 0">${r.type === 'RETURN' ? 'QAYTARISH CHEKI' : r.type === 'ONLINE_ORDER' ? 'ONLINE BUYURTMA CHEKI' : 'SAVDO CHEKI'}</p><p>#${r.receiptNumber} • ${new Date(r.createdAt).toLocaleString('uz-UZ')}</p><p>Kassir: ${r.cashierName} • Mijoz: ${r.customerName}</p><table>${rows}</table><p style="font-weight:bold;font-size:13px">JAMI: ${r.netAmount.toLocaleString()} so‘m</p>${r.reason ? `<p>Sabab: ${r.reason}</p>` : ''}</body></html>`;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 1200);
      }, 200);
    } else {
      iframe.remove();
      window.print();
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0F172A] text-slate-100 p-4 gap-4 overflow-y-auto">
      {/* Header & Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-400">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black text-white">Cheklar Markazi (Offline • Online • Qaytarish)</h2>
            <p className="text-xs text-slate-400">58mm / 80mm ko‘rish va ESC/POS termoprinterga chiqarish</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 text-xs">
            {[
              { id: 'ALL', label: 'Barchasi' },
              { id: 'OFFLINE_SALE', label: 'Offline savdo' },
              { id: 'ONLINE_ORDER', label: 'Online buyurtma' },
              { id: 'RETURN', label: 'Qaytarishlar' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id as any)}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  typeFilter === t.id ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Chek # yoki mijoz..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white"
            />
          </div>

          <button
            type="button"
            onClick={fetchReceipts}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>
      </div>

      {/* Receipts Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {receipts.length === 0 ? (
          <div className="col-span-full py-16 text-center text-slate-500">Cheklar topilmadi</div>
        ) : (
          receipts.slice(0, 60).map((r) => (
            <div key={r.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold border mb-1 ${
                      r.type === 'RETURN'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        : r.type === 'ONLINE_ORDER'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    {r.type === 'RETURN' ? 'QAYTARISH' : r.type === 'ONLINE_ORDER' ? 'ONLINE' : 'OFFLINE POS'}
                  </span>
                  <div className="font-mono font-black text-sm text-white">#{r.receiptNumber}</div>
                  <div className="text-[11px] text-slate-400">
                    {new Date(r.createdAt).toLocaleString('uz-UZ')}
                  </div>
                </div>

                <div className="text-right font-mono">
                  <div className={`text-sm font-black ${r.type === 'RETURN' ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {r.type === 'RETURN' ? '-' : ''}{r.netAmount.toLocaleString()} so‘m
                  </div>
                  <div className="text-[10px] text-slate-400">{r.paymentMethod}</div>
                </div>
              </div>

              <div className="text-xs text-slate-300 flex justify-between border-t border-slate-800 pt-2">
                <span>Mijoz: {r.customerName}</span>
                <span>{r.items.length} ta pozitsiya</span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPreviewReceipt(r)}
                  className="flex-1 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Ko‘rish</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintReceipt(r)}
                  className="flex-1 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Chop etish</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Thermal Receipt Preview Modal */}
      {previewReceipt && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-4 py-3 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white">Chek #{previewReceipt.receiptNumber}</span>
                <div className="flex bg-slate-800 rounded-lg p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPaperWidth('80mm')}
                    className={`px-2 py-0.5 rounded-md font-bold cursor-pointer ${paperWidth === '80mm' ? 'bg-red-600 text-white' : 'text-slate-400'}`}
                  >
                    80mm
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaperWidth('58mm')}
                    className={`px-2 py-0.5 rounded-md font-bold cursor-pointer ${paperWidth === '58mm' ? 'bg-red-600 text-white' : 'text-slate-400'}`}
                  >
                    58mm
                  </button>
                </div>
              </div>
              <button onClick={() => setPreviewReceipt(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 bg-slate-950/60 flex justify-center">
              <div
                style={{ width: paperWidth === '80mm' ? '300px' : '228px' }}
                className="bg-white text-black p-4 font-mono text-[11px] leading-tight shadow-xl"
              >
                <div className="text-center border-b border-dashed border-neutral-400 pb-2 mb-2">
                  <div className="text-base font-black">SAHAR.UZ</div>
                  <div className="text-[10px]">{previewReceipt.branch}</div>
                  <div className="text-[10px] font-bold mt-0.5">
                    {previewReceipt.type === 'RETURN'
                      ? 'QAYTARISH CHEKI'
                      : previewReceipt.type === 'ONLINE_ORDER'
                      ? 'ONLINE BUYURTMA'
                      : 'XARID CHEKI'}
                  </div>
                </div>
                <div className="space-y-0.5 text-[10px] border-b border-dashed border-neutral-400 pb-2 mb-2">
                  <div className="flex justify-between"><span>Chek:</span><b>#{previewReceipt.receiptNumber}</b></div>
                  <div className="flex justify-between"><span>Vaqt:</span><span>{new Date(previewReceipt.createdAt).toLocaleString('uz-UZ')}</span></div>
                  <div className="flex justify-between"><span>Kassir:</span><span>{previewReceipt.cashierName}</span></div>
                  <div className="flex justify-between"><span>Mijoz:</span><span>{previewReceipt.customerName}</span></div>
                </div>
                <div className="space-y-1 border-b border-dashed border-neutral-400 pb-2 mb-2">
                  {previewReceipt.items.map((it, idx) => (
                    <div key={idx}>
                      <div className="font-bold">{it.productName}</div>
                      <div className="flex justify-between text-[10px]">
                        <span>{it.quantity} × {it.price.toLocaleString()}</span>
                        <b>{it.total.toLocaleString()}</b>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between font-black text-sm">
                  <span>JAMI:</span>
                  <span>{previewReceipt.netAmount.toLocaleString()} SO‘M</span>
                </div>
                {previewReceipt.reason && (
                  <div className="text-[10px] mt-1 text-neutral-700">Sabab: {previewReceipt.reason}</div>
                )}
              </div>
            </div>

            <div className="p-3 border-t border-slate-800 bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handlePrintReceipt(previewReceipt)}
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Chop etish ({paperWidth})</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
