import React, { useState } from 'react';
import {
  FileText,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Check,
  Eye,
  Trash2,
  Plus,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { InboundReceiptItem } from '../../../types';
import { quickAccessService, WaybillOcrItem } from '../../../services/quickAccessService';
import { optimizeImageForOcr } from '../../../utils/imageOptimizer';
import { haptic } from '../../../utils/haptic';

interface ModeOcrWaybillProps {
  branch: string;
  onSetSupplier: (name: string, inn?: string) => void;
  onSetInvoiceDetails: (num: string, date: string) => void;
  onAddItems: (items: InboundReceiptItem[]) => void;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const ModeOcrWaybill: React.FC<ModeOcrWaybillProps> = ({
  branch,
  onSetSupplier,
  onSetInvoiceDetails,
  onAddItems,
  showToast,
}) => {
  const [uploadedFiles, setUploadedFiles] = useState<Array<{ name: string; dataUrl: string; mimeType: string }>>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState('');
  const [recognizedItems, setRecognizedItems] = useState<WaybillOcrItem[]>([]);
  const [headerInfo, setHeaderInfo] = useState<{
    supplierName?: string;
    invoiceNumber?: string;
    invoiceDate?: string;
    totalAmount?: number;
  } | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newFiles: Array<{ name: string; dataUrl: string; mimeType: string }> = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });
      newFiles.push({
        name: file.name,
        dataUrl,
        mimeType: file.type || 'image/jpeg',
      });
    }

    setUploadedFiles((prev) => [...prev, ...newFiles]);
  };

  const handleRunOcr = async () => {
    if (uploadedFiles.length === 0) {
      showToast('Iltimos, avval nakladnoy faylini yuklang', 'warning');
      return;
    }

    setIsProcessing(true);
    setOcrProgress('Hujjat sahifalari tayyorlanmoqda...');

    try {
      const pagesPayload = await Promise.all(
        uploadedFiles.map(async (f) => {
          const optimized = await optimizeImageForOcr(f.dataUrl);
          return {
            imageBase64: optimized.dataUrl,
            mimeType: optimized.mimeType,
            fileName: f.name,
          };
        })
      );

      setOcrProgress('AI/OCR orqali nakladnoy tahlil qilinmoqda...');
      const ocrResult = await quickAccessService.processWaybillOcr({ pages: pagesPayload });

      if (ocrResult.success && ocrResult.items && ocrResult.items.length > 0) {
        haptic.notification('success');
        setRecognizedItems(ocrResult.items);
        setHeaderInfo({
          supplierName: ocrResult.supplier,
          invoiceNumber: ocrResult.invoiceNumber,
          invoiceDate: ocrResult.invoiceDate,
          totalAmount: ocrResult.grandTotal,
        });

        if (ocrResult.supplier) {
          onSetSupplier(ocrResult.supplier, ocrResult.supplierInn);
        }
        if (ocrResult.invoiceNumber || ocrResult.invoiceDate) {
          onSetInvoiceDetails(
            ocrResult.invoiceNumber || '',
            ocrResult.invoiceDate || new Date().toISOString().slice(0, 10)
          );
        }

        showToast(
          `AI ${ocrResult.items.length} ta mahsulotni muvaffaqiyatli aniqladi (${ocrResult.modelUsed || 'Gemini'})`,
          'success'
        );
      } else {
        const errMsg = Array.isArray(ocrResult.errors) && ocrResult.errors.length > 0 ? ocrResult.errors[0] : 'Nakladnoydan ma’lumot ajratib bo‘lmadi';
        showToast(errMsg, 'warning');
      }
    } catch (err: any) {
      console.error('[OCR Error]', err);
      showToast('Nakladnoyni tahlil qilishda xatolik yuz berdi', 'error');
    } finally {
      setIsProcessing(false);
      setOcrProgress('');
    }
  };

  const handleTransferToTable = () => {
    if (recognizedItems.length === 0) return;

    const mappedItems: InboundReceiptItem[] = recognizedItems.map((item, idx) => ({
      id: `ocr-${Date.now()}-${idx}`,
      productId: item.productId,
      productName: item.productName,
      barcode: item.barcode,
      quantity: Number(item.quantity) || 1,
      unit: item.unit || 'dona',
      packageQuantity: Number(item.quantity) || 1,
      unitsPerPackage: item.unitsPerPackage || 1,
      costPrice: Number(item.costPrice) || 0,
      salePrice: item.salePrice ? Number(item.salePrice) : undefined,
      totalPurchaseAmount: (Number(item.quantity) || 1) * (Number(item.costPrice) || 0),
      status: item.productId ? 'MATCHED' : 'NEEDS_REVIEW',
    }));

    onAddItems(mappedItems);
    showToast(`${mappedItems.length} ta mahsulot kirim jadvaliga o‘tkazildi`, 'success');
  };

  return (
    <div className="space-y-4">
      {/* Upload Box */}
      <div className="p-6 bg-white dark:bg-slate-900 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-center relative overflow-hidden">
        <input
          type="file"
          accept="image/*,application/pdf"
          multiple
          onChange={handleFileUpload}
          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
        />
        <div className="flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-600 flex items-center justify-center mb-3">
            <Upload className="w-7 h-7" />
          </div>
          <h4 className="font-bold text-sm text-slate-800 dark:text-white">
            Nakladnoy yoki hisob-fakturani yuklang
          </h4>
          <p className="text-xs text-slate-400 mt-1">
            PDF, JPG, PNG formatlar qo‘llab-quvvatlanadi (bir nechta sahifa bo‘lishi mumkin)
          </p>
          <div className="mt-3 px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 pointer-events-none">
            Fayllarni tanlash yoki bu yerga tashlash
          </div>
        </div>
      </div>

      {/* Uploaded Files Preview & OCR Run */}
      {uploadedFiles.length > 0 && (
        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {uploadedFiles.map((f, idx) => (
              <div
                key={idx}
                className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-medium flex items-center gap-2"
              >
                <FileText className="w-3.5 h-3.5 text-red-500" />
                <span className="truncate max-w-[150px]">{f.name}</span>
                <button
                  type="button"
                  onClick={() => setUploadedFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-slate-400 hover:text-red-500 cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={isProcessing}
            onClick={handleRunOcr}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-700 hover:to-rose-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isProcessing ? ocrProgress || 'Tahlil qilinmoqda...' : 'AI orqali tahlil qilish (OCR)'}</span>
          </button>
        </div>
      )}

      {/* Recognized Items Table */}
      {recognizedItems.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden animate-in fade-in duration-200">
          <div className="p-4 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
            <div>
              <h4 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Aniqlangan mahsulotlar ({recognizedItems.length} ta)</span>
              </h4>
              {headerInfo && (
                <div className="text-xs text-slate-500 mt-0.5">
                  Firma: <strong>{headerInfo.supplierName || '—'}</strong> • Hujjat №: <strong>{headerInfo.invoiceNumber || '—'}</strong> • Jami: <strong>{Number(headerInfo.totalAmount).toLocaleString()} so‘m</strong>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleTransferToTable}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Kirim jadvaliga o‘tkazish</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100/80 dark:bg-slate-800/80 text-[11px] font-bold text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Mahsulot nomi</th>
                  <th className="py-2.5 px-3">Shtrix-kod</th>
                  <th className="py-2.5 px-3 text-center">Miqdor</th>
                  <th className="py-2.5 px-3 text-center">Birlik</th>
                  <th className="py-2.5 px-3 text-right">Xarid narxi</th>
                  <th className="py-2.5 px-3 text-right">Jami summa</th>
                  <th className="py-2.5 px-3 text-center">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recognizedItems.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 text-slate-400 font-mono">{idx + 1}</td>
                    <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                      {item.productName}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-500">{item.barcode || '—'}</td>
                    <td className="py-2 px-3 text-center font-bold">{item.quantity}</td>
                    <td className="py-2 px-3 text-center text-slate-500">{item.unit || 'dona'}</td>
                    <td className="py-2 px-3 text-right font-bold text-blue-600">
                      {Number(item.costPrice).toLocaleString()} so‘m
                    </td>
                    <td className="py-2 px-3 text-right font-black text-slate-900 dark:text-white">
                      {(Number(item.quantity) * Number(item.costPrice)).toLocaleString()} so‘m
                    </td>
                    <td className="py-2 px-3 text-center">
                      {item.productId ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Moslandi
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          Yangi
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
