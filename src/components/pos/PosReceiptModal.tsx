import React, { useState, useRef } from 'react';
import {
  Printer,
  Share2,
  X,
  CheckCircle2,
  Copy,
  Download,
  Store,
  QrCode,
} from 'lucide-react';
import { OfflineSaleRecord } from '../../types';
import { authService } from '../../services/authService';
import { posAudio } from './posAudio';
import { isKgProduct, formatKgWeight } from '../../utils/kgPricing';

interface PosReceiptModalProps {
  sale: OfflineSaleRecord | null;
  isOpen: boolean;
  onClose: () => void;
  branchName?: string;
  cashierName?: string;
  posSessionToken?: string;
}

export const PosReceiptModal: React.FC<PosReceiptModalProps> = ({
  sale,
  isOpen,
  onClose,
  branchName = 'SAHAR.UZ',
  cashierName = 'Kassir',
  posSessionToken,
}) => {
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const [copiedLink, setCopiedLink] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  const [printStatus, setPrintStatus] = useState<string>('');

  if (!isOpen || !sale) return null;

  const displayBranchName = sale.branch_name_snapshot || sale.branch || branchName;
  const displayBranchAddress = sale.branch_address_snapshot || '';
  const displayCashierName = sale.employee_name_snapshot || sale.cashierName || cashierName;
  const displayRegisterId = sale.register_id || 'KASSA-01';

  const handlePrint = async () => {
    posAudio.playScanBeep();
    setPrintStatus('');
    try {
      const headers: Record<string, string> = {
        ...authService.getPosAuthHeaders(),
        ...(posSessionToken ? { 'X-Pos-Session-Token': posSessionToken } : {}),
      };
      const res = await fetch('/api/printing/receipt', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          paperWidth,
          idempotencyKey: `rcpt-print-${sale.receiptNumber}`,
          receiptData: {
            receiptNumber: sale.receiptNumber,
            branch: displayBranchName,
            branchAddress: displayBranchAddress || undefined,
            registerId: displayRegisterId,
            cashierName: displayCashierName,
            customerName: sale.customerName || 'Oddiy xaridor',
            createdAt: sale.createdAt || sale.device_created_at,
            paymentMethod: sale.paymentMethod,
            subtotal: sale.totalAmount,
            totalAmount: sale.totalAmount,
            discountAmount: sale.discountAmount,
            cashbackRedeemed: sale.cashbackRedeemed,
            cashbackEarned: sale.cashbackEarned,
            netPaidAmount: sale.netPaidAmount || sale.totalAmount,
            netAmount: sale.netPaidAmount || sale.totalAmount,
            items: sale.items.map((it) => ({
              productName: it.productName,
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
        setPrintStatus(`Yuborildi: ${data.printerName || 'Xprinter'}`);
        return;
      }
    } catch {
      // Fallback to native print dialog
    }
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const digitalReceiptUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/#/receipt/${sale.receiptNumber}`
    : '';

  const handleCopyLink = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(digitalReceiptUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleShareTelegram = () => {
    const shareText =
      `🧾 SAHAR.UZ Xarid Cheki #${sale.receiptNumber}\n` +
      `Summa: ${(sale.netPaidAmount || sale.totalAmount).toLocaleString()} so‘m\n` +
      `Elektron chek: ${digitalReceiptUrl}`;
    const tg = (window as any)?.Telegram?.WebApp;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(digitalReceiptUrl)}&text=${encodeURIComponent(shareText)}`;
    if (tg && typeof tg.openTelegramLink === 'function') {
      tg.openTelegramLink(shareUrl);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(shareText);
      setCopiedLink(true);
      setPrintStatus('Chek matni nusxalandi (Telegramga yuborish uchun)');
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none font-sans">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-400">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Savdo Cheki (ESC/POS)</h3>
              <p className="text-xs text-slate-400 font-mono">#{sale.receiptNumber}</p>
            </div>
          </div>

          {/* Paper Width Toggle */}
          <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setPaperWidth('80mm')}
              className={`px-2 py-1 rounded-lg text-xs font-bold transition-all ${
                paperWidth === '80mm' ? 'bg-red-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              80mm
            </button>
            <button
              type="button"
              onClick={() => setPaperWidth('58mm')}
              className={`px-2 py-1 rounded-lg text-xs font-bold transition-all ${
                paperWidth === '58mm' ? 'bg-red-600 text-white shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              58mm
            </button>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Receipt Preview (Printable Paper Look) */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-950/60 flex justify-center">
          <div
            ref={printRef}
            id="printable-receipt"
            style={{ width: paperWidth === '80mm' ? '300px' : '230px' }}
            className="bg-white text-black p-4 rounded-sm shadow-xl font-mono text-[11px] leading-tight transition-all duration-200"
          >
            {/* Store Branding */}
            <div className="text-center pb-2 border-b border-dashed border-neutral-400 space-y-0.5">
              <h2 className="text-base font-black tracking-tight uppercase">SAHAR.UZ</h2>
              <p className="text-[10px] text-neutral-600">"Sahardan arzon narxlar!"</p>
              <p className="text-[10px] font-bold text-neutral-800">{displayBranchName}</p>
              {displayBranchAddress && (
                <p className="text-[9px] text-neutral-600">{displayBranchAddress}</p>
              )}
              <p className="text-[9px] text-neutral-500">Tel: +998 (94) 336-39-99</p>
            </div>

            {/* Receipt Meta */}
            <div className="py-2 border-b border-dashed border-neutral-400 text-[10px] space-y-0.5">
              <div className="flex justify-between">
                <span>Chek №:</span>
                <span className="font-bold">{sale.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Sana/Vaqt:</span>
                <span>{new Date(sale.createdAt || sale.device_created_at || '').toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span>Kassir:</span>
                <span className="font-bold">{displayCashierName}</span>
              </div>
              <div className="flex justify-between">
                <span>Kassa:</span>
                <span>{displayRegisterId}</span>
              </div>
              <div className="flex justify-between">
                <span>Mijoz:</span>
                <span>{sale.customerName || 'Oddiy xaridor'}</span>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="py-2 border-b border-dashed border-neutral-400 space-y-1.5">
              {sale.items.map((item, idx) => {
                const itemIsKg = isKgProduct({
                  unit: item.unit,
                  measurement_unit: item.measurement_unit,
                });
                const qtyLabel = itemIsKg ? `${formatKgWeight(item.quantity)} kg` : String(item.quantity);
                const approvedTotal = item.finalApprovedTotal ?? item.total;
                return (
                  <div key={idx} className="space-y-0.5">
                    <div className="font-bold break-words">{item.productName}</div>
                    <div className="flex justify-between text-[10px] text-neutral-700">
                      <span>
                        {itemIsKg && item.isManualTotal
                          ? `${qtyLabel} (yakuniy summa)`
                          : `${qtyLabel} x ${item.price.toLocaleString()}${itemIsKg ? ' /kg' : ''}`}
                      </span>
                      <span className="font-bold text-black">{approvedTotal.toLocaleString()}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Financial Summary */}
            <div className="py-2 border-b border-dashed border-neutral-400 space-y-1">
              <div className="flex justify-between">
                <span>Oraliq jami:</span>
                <span>{sale.totalAmount.toLocaleString()} so‘m</span>
              </div>
              {sale.discountAmount > 0 && (
                <div className="flex justify-between text-neutral-700">
                  <span>Chegirma:</span>
                  <span>-{sale.discountAmount.toLocaleString()} so‘m</span>
                </div>
              )}
              {sale.cashbackRedeemed > 0 && (
                <div className="flex justify-between font-bold text-neutral-800">
                  <span>Keshbek sarflandi:</span>
                  <span>-{sale.cashbackRedeemed.toLocaleString()} ball</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-black pt-1 border-t border-neutral-300">
                <span>JAMI TO‘LOV:</span>
                <span>{(sale.netPaidAmount || sale.totalAmount).toLocaleString()} SO‘M</span>
              </div>
            </div>

            {/* Payment Details */}
            <div className="py-2 border-b border-dashed border-neutral-400 text-[10px] space-y-0.5">
              <div className="flex justify-between">
                <span>To‘lov turi:</span>
                <span className="font-bold uppercase">
                  {sale.paymentMethod === 'CASH'
                    ? 'Naqd pul'
                    : sale.paymentMethod === 'CARD'
                    ? 'Bank kartasi / Terminal'
                    : sale.paymentMethod === 'CLICK'
                    ? 'Click to‘lovi'
                    : sale.paymentMethod === 'PAYME'
                    ? 'Payme to‘lovi'
                    : 'Aralash to‘lov'}
                </span>
              </div>
              {sale.cashbackEarned > 0 && (
                <div className="flex justify-between text-emerald-800 font-bold pt-0.5">
                  <span>Keshbek berildi:</span>
                  <span>+{sale.cashbackEarned.toLocaleString()} ball</span>
                </div>
              )}
            </div>

            {/* Footer barcode/QR note */}
            <div className="text-center pt-2 space-y-1">
              <p className="text-[9px] text-neutral-500">Xaridingiz uchun tashakkur!</p>
              <p className="text-[8px] text-neutral-400">sahar.uz • @SaharUz_bot</p>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-800 bg-slate-950 flex flex-col gap-2">
          {printStatus && (
            <div className="text-[11px] text-emerald-400 font-semibold text-center bg-emerald-500/10 border border-emerald-500/20 rounded-lg py-1 px-2">
              {printStatus}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-red-600/30 transition-all active:scale-95"
            >
              <Printer className="w-4 h-4" />
              <span>Chop etish (Print)</span>
            </button>

            <button
              type="button"
              onClick={handleShareTelegram}
              className="py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md transition-all active:scale-95"
            >
              <Share2 className="w-4 h-4" />
              <span>Telegramga ulashish</span>
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 px-1 pt-1">
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedLink ? 'Nusxa olindi!' : 'Elektron chek havolasi'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Yopish
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
