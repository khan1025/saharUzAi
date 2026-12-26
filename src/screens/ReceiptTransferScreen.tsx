import React, { useState, useEffect } from 'react';
import {
  Printer,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Copy,
  Check,
  RefreshCw,
  Share2,
  Store,
  User,
  Clock,
  Calendar,
  CreditCard,
  Banknote,
  Receipt,
  QrCode,
  ShieldCheck,
  Download,
} from 'lucide-react';
import QRCode from 'qrcode';
import { printingService } from '../services/printingService';
import { ReceiptShareTokenData, PrinterErrorCode } from '../types';

interface ReceiptTransferScreenProps {
  token?: string;
  onBack?: () => void;
}

export const ReceiptTransferScreen: React.FC<ReceiptTransferScreenProps> = ({
  token: initialToken,
  onBack,
}) => {
  // Resolve token from props or URL
  const [token, setToken] = useState<string>(() => {
    if (initialToken) return initialToken;
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const urlToken = urlParams.get('receipt_token');
      if (urlToken) return urlToken;

      const path = window.location.pathname;
      if (path.startsWith('/receipt-transfer/')) {
        return path.replace('/receipt-transfer/', '');
      }

      const hash = window.location.hash;
      if (hash.startsWith('#/receipt/')) {
        return hash.replace('#/receipt/', '');
      }
    }
    return '';
  });

  const [receipt, setReceipt] = useState<ReceiptShareTokenData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Printing state machine: IDLE -> CHECKING -> PRINTING -> PRINTED / FAILED
  const [printStatus, setPrintStatus] = useState<'IDLE' | 'CHECKING' | 'PRINTING' | 'PRINTED' | 'FAILED'>('IDLE');
  const [printError, setPrintError] = useState<string | null>(null);
  const [printErrorCode, setPrintErrorCode] = useState<PrinterErrorCode | null>(null);
  const [printerName, setPrinterName] = useState<string>('Xprinter XP-365B');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [barcodeQrUrl, setBarcodeQrUrl] = useState<string>('');

  useEffect(() => {
    if (!token) {
      setIsLoading(false);
      setLoadError('Chek tokeni topilmadi. QR kodni qaytadan skanerlang.');
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setLoadError(null);

    const fetchReceipt = async () => {
      try {
        const res = await printingService.getReceiptByShareToken(token);
        if (!isMounted) return;

        if (res.success && res.receipt) {
          setReceipt(res.receipt);

          // Generate barcode/verification QR
          try {
            const qrUrl = await QRCode.toDataURL(
              res.receipt.receiptNumber || token,
              { width: 180, margin: 1 }
            );
            if (isMounted) setBarcodeQrUrl(qrUrl);
          } catch {}
        } else {
          setLoadError(res.error || 'Ushbu token bo‘yicha chek topilmadi yoki token eskirgan');
        }
      } catch (err: any) {
        if (isMounted) {
          setLoadError(err.message || 'Chek ma‘lumotlarini yuklashda xatolik yuz berdi');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    fetchReceipt();

    return () => {
      isMounted = false;
    };
  }, [token]);

  // Authoritative Print Handler following exact user instructions:
  // 1. Status check -> 2. Connection test -> 3. ESC/POS handshake -> 4. PRINTING -> 5. Send job -> 6. PRINTED / FAILED
  const handlePrintReceipt = async () => {
    if (!receipt) return;

    setPrintStatus('CHECKING');
    setPrintError(null);
    setPrintErrorCode(null);

    try {
      // Step 1 & 2: Check printer live status & connection test
      const printerStatus = await printingService.getStatus();
      setPrinterName(printerStatus.printerName || 'Xprinter XP-365B');

      if (!printerStatus.online) {
        setPrintStatus('FAILED');
        let errorMsg = 'Printer topilmadi';
        if (printerStatus.errorCode === 'PRINTER_BRIDGE_UNAVAILABLE') {
          errorMsg = 'Printer Bridge mavjud emas';
        } else if (printerStatus.errorCode === 'BLUETOOTH_UNAVAILABLE') {
          errorMsg = 'Bluetooth printerga ulanish imkoni yo‘q';
        } else if (printerStatus.errorCode === 'PRINTER_BUSY') {
          errorMsg = 'Printer band';
        }

        setPrintError(errorMsg);
        setPrintErrorCode(printerStatus.errorCode || 'PRINTER_NOT_CONNECTED');
        return;
      }

      // Step 3 & 4: Connection acknowledged, transition to PRINTING
      setPrintStatus('PRINTING');

      // Step 5: Send print job
      const receiptPayload = {
        receiptNumber: receipt.receiptNumber,
        createdAt: `${receipt.date}T${receipt.time}:00Z`,
        branch: receipt.branch || receipt.storeName || 'SAHAR.UZ',
        cashierName: receipt.cashierName || 'Kassir',
        customerName: receipt.customer?.name,
        customerPhone: receipt.customer?.phone,
        items: (receipt.items || []).map((it) => ({
          productName: it.productName,
          quantity: it.quantity,
          price: it.price,
          total: it.total,
        })),
        totalAmount: receipt.totalAmount,
        cashbackRedeemed: receipt.cashbackRedeemed || 0,
        netPaidAmount: receipt.netPaidAmount || receipt.totalAmount,
        paymentMethod: (receipt.paymentMethod as any) || 'CASH',
        cashbackEarned: receipt.cashbackEarned || 0,
      };

      const result = await printingService.printReceiptVerified(receiptPayload, {
        paperWidth: '80mm',
        requestedBy: receipt.cashierName || 'Kassa Agenti',
      });

      // Step 6: Verify result
      if (result.success && result.status === 'PRINTED') {
        setPrintStatus('PRINTED');
        setPrinterName(result.printerName || 'Xprinter XP-365B');
      } else {
        setPrintStatus('FAILED');
        setPrintError(result.error || 'Printerga ma‘lumot yuborilmadi');
        setPrintErrorCode(result.errorCode || 'NO_DATA_SENT');
      }
    } catch (err: any) {
      setPrintStatus('FAILED');
      setPrintError('Print service ishlamayapti');
      setPrintErrorCode('SERVICE_UNAVAILABLE');
    }
  };

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleCopyLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard?.writeText(window.location.href).then(() => {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2500);
      });
    }
  };

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-sans p-3 sm:p-6 flex flex-col items-center justify-start select-none print:p-0 print:bg-white print:text-black">
      {/* Top Navbar */}
      <header className="w-full max-w-lg mb-4 flex items-center justify-between gap-3 print:hidden">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-stone-850 border border-stone-200 dark:border-stone-700 text-xs font-bold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4 text-stone-600 dark:text-stone-400" />
            <span>Ortga</span>
          </button>
        ) : (
          <a
            href="/"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-stone-850 border border-stone-200 dark:border-stone-700 text-xs font-bold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4 text-stone-600 dark:text-stone-400" />
            <span>Asosiy menyu</span>
          </a>
        )}

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Xavfsiz chek uzatmasi</span>
          </span>
          <button
            type="button"
            onClick={handleCopyLink}
            className="p-1.5 rounded-xl bg-white dark:bg-stone-850 border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-50 transition-colors cursor-pointer"
            title="Havoladan nusxa olish"
          >
            {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="w-full max-w-lg space-y-4">
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 bg-white dark:bg-stone-900 rounded-3xl shadow-sm border border-stone-200 dark:border-stone-800">
            <div className="w-10 h-10 border-3 border-red-600 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-xs font-bold text-stone-600 dark:text-stone-400">
              Chek ma‘lumotlari serverdan yuklanmoqda...
            </p>
          </div>
        ) : loadError || !receipt ? (
          <div className="p-6 bg-white dark:bg-stone-900 rounded-3xl shadow-sm border border-red-200 dark:border-red-900 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-red-100 dark:bg-red-950 text-red-600 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-black text-stone-900 dark:text-stone-100">
              Chek topilmadi
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed max-w-sm mx-auto">
              {loadError || 'Ko‘rsatilgan token muddati tugagan yoki xato kiritilgan.'}
            </p>
            <div className="pt-2">
              <a
                href="/"
                className="inline-flex items-center justify-center px-4 py-2 rounded-2xl bg-stone-900 hover:bg-stone-800 text-white dark:bg-stone-100 dark:text-stone-900 text-xs font-bold transition-colors cursor-pointer"
              >
                Bosh sahifaga qaytish
              </a>
            </div>
          </div>
        ) : (
          <>
            {/* =================================================== */}
            {/* THERMAL RECEIPT DISPLAY CARD                        */}
            {/* =================================================== */}
            <div
              id="sahar-printable-receipt"
              className="bg-white text-stone-900 rounded-3xl shadow-md border border-stone-200 p-5 sm:p-7 relative overflow-hidden font-mono text-xs print:shadow-none print:border-none print:p-0 print:w-full print:rounded-none"
            >
              {/* Receipt Header */}
              <div className="text-center space-y-1 pb-4 border-b-2 border-dashed border-stone-300">
                <div className="text-xl font-black tracking-tight text-stone-900 font-sans">
                  SAHAR.UZ
                </div>
                <div className="text-[11px] font-bold text-stone-600 uppercase">
                  {receipt.storeName || 'SAHAR.UZ MARKAZIY DO‘KON'}
                </div>
                <div className="text-[10px] text-stone-500">
                  {receipt.branch || 'Chirchiq sh., Markaziy savdo majmuasi'}
                </div>
                <div className="pt-1 text-[11px] font-bold text-stone-800">
                  CHEK #{receipt.receiptNumber}
                </div>
                <div className="text-[10px] text-stone-500">
                  Vaqt: {receipt.date} {receipt.time}
                </div>
              </div>

              {/* Metadata details */}
              <div className="py-3 border-b border-stone-200 text-[11px] space-y-1">
                <div className="flex justify-between">
                  <span className="text-stone-500">Kassir:</span>
                  <span className="font-bold">{receipt.cashierName || 'Kassir'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-500">Xaridor:</span>
                  <span className="font-bold">{receipt.customer?.name || 'Oddiy xaridor'}</span>
                </div>
                {receipt.customer?.phone && (
                  <div className="flex justify-between">
                    <span className="text-stone-500">Telefon:</span>
                    <span>{receipt.customer.phone}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-stone-500">To‘lov turi:</span>
                  <span className="font-bold uppercase">
                    {receipt.paymentMethod === 'CASH'
                      ? 'Naqd pul'
                      : receipt.paymentMethod === 'CARD'
                      ? 'Plastik karta'
                      : receipt.paymentMethod}
                  </span>
                </div>
              </div>

              {/* Items Table */}
              <div className="py-3 border-b-2 border-dashed border-stone-300">
                <div className="grid grid-cols-12 text-[10px] font-bold uppercase text-stone-500 pb-1.5 border-b border-stone-200">
                  <span className="col-span-6">Mahsulot</span>
                  <span className="col-span-2 text-center">Soni</span>
                  <span className="col-span-4 text-right">Summa</span>
                </div>

                <div className="divide-y divide-stone-100 text-[11px]">
                  {receipt.items.map((item, idx) => (
                    <div key={idx} className="py-1.5 grid grid-cols-12 items-baseline">
                      <div className="col-span-6 pr-1 leading-tight">
                        <div className="font-semibold text-stone-900">{item.productName}</div>
                        <div className="text-[10px] text-stone-500 font-sans">
                          {item.price.toLocaleString()} so‘m
                        </div>
                      </div>
                      <div className="col-span-2 text-center font-bold">{item.quantity}</div>
                      <div className="col-span-4 text-right font-black text-stone-900">
                        {item.total.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Summary / Calculations */}
              <div className="py-3 space-y-1.5 text-[11px]">
                <div className="flex justify-between text-stone-600">
                  <span>Oraliq jami:</span>
                  <span>{receipt.totalAmount.toLocaleString()} so‘m</span>
                </div>

                {receipt.discountTotal && receipt.discountTotal > 0 ? (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>Chegirma:</span>
                    <span>-{receipt.discountTotal.toLocaleString()} so‘m</span>
                  </div>
                ) : null}

                {receipt.cashbackRedeemed && receipt.cashbackRedeemed > 0 ? (
                  <div className="flex justify-between text-purple-700 font-bold">
                    <span>Ishlatilgan keshbek:</span>
                    <span>-{receipt.cashbackRedeemed.toLocaleString()} so‘m</span>
                  </div>
                ) : null}

                <div className="flex justify-between items-baseline pt-2 border-t-2 border-stone-900 text-base font-black text-stone-950 font-sans">
                  <span>JAMI TO‘LOV:</span>
                  <span className="text-lg text-red-600">
                    {receipt.netPaidAmount.toLocaleString()} so‘m
                  </span>
                </div>

                {receipt.cashbackEarned && receipt.cashbackEarned > 0 ? (
                  <div className="flex justify-between text-purple-700 font-bold pt-1">
                    <span>Hisoblangan keshbek (+):</span>
                    <span>+{receipt.cashbackEarned.toLocaleString()} so‘m</span>
                  </div>
                ) : null}
              </div>

              {/* Footer Verification QR & Barcode */}
              <div className="pt-3 border-t-2 border-dashed border-stone-300 text-center space-y-2">
                {barcodeQrUrl ? (
                  <div className="flex justify-center py-1">
                    <img
                      src={barcodeQrUrl}
                      alt="Receipt QR"
                      className="w-24 h-24 object-contain"
                    />
                  </div>
                ) : null}

                <div className="text-[10px] font-bold tracking-widest text-stone-700">
                  {receipt.receiptNumber}
                </div>
                <div className="text-[10px] text-stone-500 font-sans">
                  Haridingiz uchun rahmat! SAHAR.UZ
                </div>
              </div>
            </div>

            {/* =================================================== */}
            {/* PRINT ACTION & STATUS PANEL (PRINT LOGIC)           */}
            {/* =================================================== */}
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 shadow-sm border border-stone-200 dark:border-stone-800 space-y-3 print:hidden">
              {/* Dynamic Status / Error Banner */}
              {printStatus === 'PRINTED' ? (
                <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
                  <div className="text-xs leading-tight">
                    <span className="font-bold">PRINTED:</span> Chek {printerName} orqali muvaffaqiyatli chop etildi!
                  </div>
                </div>
              ) : printStatus === 'FAILED' ? (
                <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-300 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 shrink-0 text-red-600 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <div className="font-bold">
                      FAILED: {printError || 'Chop etishda xatolik'}
                    </div>
                    <div className="text-[11px] text-red-700 dark:text-red-400">
                      Sabab: {printErrorCode === 'BLUETOOTH_UNAVAILABLE'
                        ? 'Bluetooth printerga ulanish imkoni yo‘q'
                        : printErrorCode === 'PRINTER_BRIDGE_UNAVAILABLE'
                        ? 'Printer Bridge mavjud emas'
                        : printErrorCode === 'PRINTER_BUSY'
                        ? 'Printer band'
                        : printErrorCode === 'NO_DATA_SENT'
                        ? 'Printerga ma‘lumot yuborilmadi'
                        : printErrorCode === 'SERVICE_UNAVAILABLE'
                        ? 'Print service ishlamayapti'
                        : 'Printer topilmadi'}
                    </div>
                    <div className="text-[10px] text-stone-600 dark:text-stone-400 pt-0.5">
                      💡 Maslahat: Quyidagi "Brauzer orqali chop etish" tugmasini bosib, to‘g‘ridan-to‘g‘ri oddiy printer dialogi orqali chekni chiqarishingiz mumkin.
                    </div>
                  </div>
                </div>
              ) : printStatus === 'CHECKING' ? (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 flex items-center gap-3">
                  <RefreshCw className="w-5 h-5 shrink-0 text-amber-600 animate-spin" />
                  <div className="text-xs leading-tight font-semibold">
                    Printer aloqasi tekshirilmoqda va ESC/POS sinovi o‘tkazilmoqda...
                  </div>
                </div>
              ) : printStatus === 'PRINTING' ? (
                <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-300 flex items-center gap-3">
                  <div className="w-5 h-5 border-2 border-sky-600 border-t-transparent rounded-full animate-spin"></div>
                  <div className="text-xs leading-tight font-bold">
                    PRINTING: Chek buyrug‘i {printerName} printeriga yuborilmoqda...
                  </div>
                </div>
              ) : null}

              {/* Action Buttons */}
              <div className="space-y-2">
                {/* 1. Primary Print Button */}
                <button
                  type="button"
                  disabled={printStatus === 'CHECKING' || printStatus === 'PRINTING'}
                  onClick={handlePrintReceipt}
                  className="w-full py-3.5 px-4 rounded-2xl bg-red-600 hover:bg-red-700 disabled:bg-stone-300 text-white font-black text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm active:scale-[0.99]"
                >
                  <Printer className="w-4.5 h-4.5" />
                  <span>
                    {printStatus === 'CHECKING'
                      ? 'Printer tekshirilmoqda...'
                      : printStatus === 'PRINTING'
                      ? 'Chop etilmoqda...'
                      : 'Chekni chiqarish (Xprinter XP-365B)'}
                  </span>
                </button>

                {/* 2. Secondary Browser Print Button (Reliable Fallback) */}
                <button
                  type="button"
                  onClick={handleBrowserPrint}
                  className="w-full py-2.5 px-4 rounded-2xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer border border-stone-200 dark:border-stone-700"
                >
                  <Download className="w-3.5 h-3.5 text-stone-500" />
                  <span>Brauzer orqali chop etish / PDF saqlash</span>
                </button>
              </div>

              {/* Info description */}
              <p className="text-[11px] text-center text-stone-500 dark:text-stone-400">
                Ushbu sahifa orqali kassa kompyuteri, noutbuk yoki USB/LAN/Bridge orqali ulangan har qanday qurilmadan chekni chop etish mumkin.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
