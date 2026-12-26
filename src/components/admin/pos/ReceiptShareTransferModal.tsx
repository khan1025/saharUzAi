import React, { useState, useEffect } from 'react';
import {
  X,
  Share2,
  Copy,
  Check,
  ExternalLink,
  Printer,
  QrCode,
  Smartphone,
  ShieldCheck,
  AlertCircle,
  Receipt,
  Store,
} from 'lucide-react';
import QRCode from 'qrcode';
import { printingService } from '../../../services/printingService';

interface ReceiptShareTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: any;
  branchName?: string;
  cashierName?: string;
}

export const ReceiptShareTransferModal: React.FC<ReceiptShareTransferModalProps> = ({
  isOpen,
  onClose,
  sale,
  branchName,
  cashierName,
}) => {
  const [token, setToken] = useState<string>('');
  const [shareUrl, setShareUrl] = useState<string>('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [tokenCopied, setTokenCopied] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !sale) return;

    let isMounted = true;
    setIsLoading(true);
    setError(null);
    setCopied(false);
    setTokenCopied(false);

    const initTransferToken = async () => {
      try {
        const receiptPayload = {
          receiptNumber: sale.receiptNumber || 'POS-0001',
          createdAt: sale.createdAt || sale.device_created_at || new Date().toISOString(),
          branch: sale.branch || branchName || 'SAHAR.UZ Markaziy Do‘kon',
          cashierName: sale.cashierName || cashierName || 'Kassir',
          customerName: sale.customerName || sale.customer?.name || 'Oddiy xaridor (Noma’lum)',
          customerPhone: sale.customerPhone || sale.customer?.phone,
          items: (sale.items || []).map((it: any) => ({
            productName: it.productName || it.name,
            quantity: Number(it.quantity) || 1,
            price: Number(it.price) || 0,
            discount: Number(it.discount) || 0,
            cashback: Number(it.earnedCashback || it.cashback) || 0,
            total: Number(it.total) || (Number(it.price) || 0) * (Number(it.quantity) || 1),
          })),
          totalAmount: Number(sale.totalAmount) || 0,
          discountTotal: Number(sale.discountAmount) || 0,
          cashbackRedeemed: Number(sale.cashbackRedeemed) || 0,
          cashbackEarned: Number(sale.cashbackEarned) || 0,
          netPaidAmount: Number(sale.netPaidAmount) || Number(sale.totalAmount) || 0,
          paymentMethod: sale.paymentMethod || 'CASH',
          barcode: sale.receiptNumber || 'POS-0001',
          status: sale.status || 'COMPLETED',
        };

        const res = await printingService.createReceiptShareToken(receiptPayload);
        if (!isMounted) return;

        if (res.success && res.token && res.shareUrl) {
          setToken(res.token);
          setShareUrl(res.shareUrl);

          // Generate sharp SVG QR code for screen scanning
          const qrUrl = await QRCode.toDataURL(res.shareUrl, {
            width: 320,
            margin: 2,
            color: {
              dark: '#1c1917',
              light: '#ffffff',
            },
            errorCorrectionLevel: 'M',
          });

          if (isMounted) {
            setQrCodeDataUrl(qrUrl);
          }
        } else {
          setError(res.error || 'Token yaratishda xatolik yuz berdi');
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err.message || 'Chekni uzatishda xatolik');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    initTransferToken();

    return () => {
      isMounted = false;
    };
  }, [isOpen, sale, branchName, cashierName]);

  if (!isOpen || !sale) return null;

  const handleCopyLink = () => {
    if (!shareUrl) return;
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const handleCopyToken = () => {
    if (!token) return;
    navigator.clipboard?.writeText(token).then(() => {
      setTokenCopied(true);
      setTimeout(() => setTokenCopied(false), 2500);
    });
  };

  const handleOpenTransferPage = () => {
    if (shareUrl) {
      window.open(shareUrl, '_blank');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && (navigator as any).share && shareUrl) {
      try {
        await (navigator as any).share({
          title: `SAHAR.UZ Chek #${sale.receiptNumber}`,
          text: `SAHAR.UZ Cheki (#${sale.receiptNumber}) - Jami: ${(sale.netPaidAmount || sale.totalAmount).toLocaleString()} so'm`,
          url: shareUrl,
        });
      } catch {}
    } else {
      handleCopyLink();
    }
  };

  const handleBrowserPrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs select-none">
      <div className="relative w-full max-w-md bg-white dark:bg-stone-900 rounded-3xl shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-stone-100 dark:border-stone-800 bg-stone-50 dark:bg-stone-850">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <Share2 className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-base font-black text-stone-900 dark:text-stone-100 leading-tight">
                Chekni uzatish / Share
              </h2>
              <p className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                Kassa kompyuteri yoki telefon kamerasi bilan oching
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 flex items-center justify-center text-stone-600 dark:text-stone-300 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3">
              <div className="w-9 h-9 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
              <p className="text-xs font-semibold text-stone-600 dark:text-stone-400">
                Xavfsiz uzatish tokeni yaratilmoqda...
              </p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed">
                <div className="font-bold mb-0.5">Uzatishda xatolik yuz berdi</div>
                <div>{error}</div>
              </div>
            </div>
          ) : (
            <>
              {/* QR Code Container */}
              <div className="flex flex-col items-center justify-center p-4 bg-stone-50 dark:bg-stone-800/60 rounded-3xl border border-stone-200 dark:border-stone-700/60 shadow-inner">
                {qrCodeDataUrl ? (
                  <div className="p-3 bg-white rounded-2xl shadow-sm border border-stone-200/80">
                    <img
                      src={qrCodeDataUrl}
                      alt="Receipt QR Code"
                      className="w-48 h-48 sm:w-56 sm:h-56 object-contain block"
                    />
                  </div>
                ) : null}

                {/* Token Badge */}
                <div className="mt-3 flex items-center gap-2">
                  <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                    Chek kodi:
                  </span>
                  <div className="flex items-center gap-1.5 px-3 py-1 bg-stone-200 dark:bg-stone-700 rounded-xl">
                    <span className="font-mono font-black text-sm tracking-wider text-stone-900 dark:text-stone-100">
                      {token}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyToken}
                      className="p-1 hover:bg-stone-300 dark:hover:bg-stone-600 rounded-md transition-colors cursor-pointer text-stone-600 dark:text-stone-300"
                      title="Kodni nusxalash"
                    >
                      {tokenCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <p className="mt-2 text-center text-[11px] text-stone-500 dark:text-stone-400 max-w-[260px] leading-tight">
                  Kassa kompyuteri, noutbuk yoki boshqa smartfon orqali ushbu QR kodni skanerlang
                </p>
              </div>

              {/* Receipt Summary Card */}
              <div className="p-3.5 rounded-2xl bg-stone-100 dark:bg-stone-800/80 text-xs space-y-2 border border-stone-200 dark:border-stone-700/50">
                <div className="flex justify-between items-center text-stone-600 dark:text-stone-400 font-medium">
                  <span className="flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-red-600" />
                    <span>Chek raqami:</span>
                  </span>
                  <span className="font-mono font-bold text-stone-900 dark:text-stone-100">
                    #{sale.receiptNumber}
                  </span>
                </div>
                <div className="flex justify-between items-center text-stone-600 dark:text-stone-400 font-medium">
                  <span className="flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-stone-500" />
                    <span>Do‘kon:</span>
                  </span>
                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                    {sale.branch || branchName || 'SAHAR.UZ'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1 border-t border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 font-bold">
                  <span>Jami summa:</span>
                  <span className="text-sm font-black text-red-600 dark:text-red-400">
                    {(sale.netPaidAmount || sale.totalAmount).toLocaleString()} so‘m
                  </span>
                </div>
              </div>

              {/* Security & Lightweight Notice */}
              <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                <div>
                  <strong>Xavfsiz va tezkor uzatish:</strong> QR kod ichida katta ma'lumot saqlanmaydi, faqat maxfiy vaqtinchalik havola tokeni bor. Boshqa qurilmadan ochilganda chek to‘liq ko‘rinadi va Xprinter XP-365B ga chiqarish mumkin.
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleOpenTransferPage}
                    className="py-2.5 px-3 rounded-2xl bg-stone-900 hover:bg-stone-800 text-white dark:bg-stone-100 dark:text-stone-900 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Ochish (Sahifa)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="py-2.5 px-3 rounded-2xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-stone-200 dark:border-stone-700"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied ? 'Nusxalandi!' : 'Havolani nusxalash'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="py-2.5 px-3 rounded-2xl bg-sky-50 hover:bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-sky-200 dark:border-sky-800"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-sky-600" />
                    <span>Ulashish</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBrowserPrint}
                    className="py-2.5 px-3 rounded-2xl bg-stone-50 hover:bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-stone-200 dark:border-stone-700"
                  >
                    <Printer className="w-3.5 h-3.5 text-stone-600" />
                    <span>Brauzerda chop</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
