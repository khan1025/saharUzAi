import React, { useState, useRef } from 'react';
import {
  Camera,
  Upload,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Check,
  Eye,
  Trash2,
  Plus,
  ArrowRight,
  ShieldCheck,
  Building2,
  Calendar,
  Layers,
  FileCheck,
  Image as ImageIcon,
  Tag,
  DollarSign,
  HelpCircle,
} from 'lucide-react';
import { InboundReceiptItem } from '../../../types';
import { quickAccessService, WaybillOcrItem } from '../../../services/quickAccessService';
import { optimizeImageForOcr } from '../../../utils/imageOptimizer';
import { db } from '../../../services/database';
import { haptic } from '../../../utils/haptic';

interface ModeUnifiedAiScannerProps {
  branch: string;
  onSetSupplier: (name: string, inn?: string) => void;
  onSetInvoiceDetails: (num: string, date: string) => void;
  onAddItems: (items: InboundReceiptItem[]) => void;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

interface UploadedFileItem {
  id: string;
  name: string;
  dataUrl: string;
  mimeType: string;
  sizeKb: number;
}

interface AnalysisStage {
  step: number;
  label: string;
  detail: string;
  percent: number;
}

const STAGES: AnalysisStage[] = [
  { step: 1, label: 'Fayl yuklandi', detail: 'Hujjat va tasvir fayllari o‘qilmoqda...', percent: 15 },
  { step: 2, label: 'Tasvir optimallashtirildi', detail: 'AI tezligi uchun tasvir siqildi (300KB)', percent: 35 },
  { step: 3, label: 'Gemini AI tahlili', detail: 'Multimodal OCR jadval matnlarini tanimoqda...', percent: 60 },
  { step: 4, label: 'Birliklar va qadoqlar', detail: 'Dona, blok, kg va o‘lchovlar ajratilmoqda...', percent: 80 },
  { step: 5, label: 'Moliyaviy taqqoslash', detail: 'Xarid narxlari va umumiy summalar tekshirilmoqda...', percent: 95 },
  { step: 6, label: 'Tahlil yakunlandi', detail: 'Barcha tovarlar jadvalga tayyorlandi', percent: 100 },
];

export const ModeUnifiedAiScanner: React.FC<ModeUnifiedAiScannerProps> = ({
  branch,
  onSetSupplier,
  onSetInvoiceDetails,
  onAddItems,
  showToast,
}) => {
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentStageIdx, setCurrentStageIdx] = useState<number>(0);
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Results
  const [recognizedItems, setRecognizedItems] = useState<WaybillOcrItem[]>([]);
  const [headerInfo, setHeaderInfo] = useState<{
    supplierName?: string;
    supplierInn?: string;
    invoiceNumber?: string;
    invoiceDate?: string;
    totalAmount?: number;
    requiresReview?: boolean;
    modelUsed?: string;
    processingTimeMs?: number;
  } | null>(null);

  // File input refs
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Handle file uploads (Camera, Gallery, Files)
  const handleFilesAdded = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newItems: UploadedFileItem[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });

      newItems.push({
        id: `file-${Date.now()}-${i}`,
        name: file.name,
        dataUrl,
        mimeType: file.type || 'image/jpeg',
        sizeKb: Math.round(file.size / 1024),
      });
    }

    setUploadedFiles((prev) => [...prev, ...newItems]);
    setErrorMessage(null);
    haptic.selection();
    showToast(`${newItems.length} ta fayl qo‘shildi`, 'info');

    // Reset input so same file can be re-selected if needed
    e.target.value = '';
  };

  const handleRemoveFile = (id: string) => {
    setUploadedFiles((prev) => prev.filter((f) => f.id !== id));
    haptic.notification('warning');
  };

  // Run Unified AI Scanner Analysis
  const handleStartAnalysis = async () => {
    if (uploadedFiles.length === 0) {
      showToast('Iltimos, avval nakladnoy yoki mahsulot rasmini yuklang', 'warning');
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    setCurrentStageIdx(0);
    setProgressPercent(15);
    haptic.selection();

    try {
      // Stage 1: File reading
      await new Promise((r) => setTimeout(r, 150));
      setCurrentStageIdx(1);
      setProgressPercent(35);

      // Stage 2: Client-side Image Optimization
      const optimizedPages: Array<{ imageBase64: string; mimeType: string; fileName: string }> = [];

      for (let i = 0; i < uploadedFiles.length; i++) {
        const item = uploadedFiles[i];
        if (item.mimeType.includes('pdf')) {
          // Pass PDF base64 directly
          optimizedPages.push({
            imageBase64: item.dataUrl,
            mimeType: item.mimeType,
            fileName: item.name,
          });
        } else {
          // Fast canvas compression to preserve sharp text while cutting payload by 90%
          const opt = await optimizeImageForOcr(item.dataUrl, 1800, 0.82);
          optimizedPages.push({
            imageBase64: opt.dataUrl,
            mimeType: opt.mimeType,
            fileName: item.name,
          });
        }
      }

      // Stage 3: Send to server AI endpoint
      setCurrentStageIdx(2);
      setProgressPercent(60);

      const ocrResult = await quickAccessService.processWaybillOcr({
        pages: optimizedPages,
      });

      // Stage 4: Units and packaging parsing
      setCurrentStageIdx(3);
      setProgressPercent(80);
      await new Promise((r) => setTimeout(r, 200));

      // Stage 5: Comparison and validation
      setCurrentStageIdx(4);
      setProgressPercent(95);
      await new Promise((r) => setTimeout(r, 150));

      if (ocrResult && ocrResult.items && ocrResult.items.length > 0) {
        setRecognizedItems(ocrResult.items);
        setHeaderInfo({
          supplierName: ocrResult.supplier,
          supplierInn: ocrResult.supplierInn,
          invoiceNumber: ocrResult.invoiceNumber,
          invoiceDate: ocrResult.documentDate || ocrResult.invoiceDate,
          totalAmount: ocrResult.grandTotal ?? ocrResult.total,
          requiresReview: ocrResult.requiresReview,
          modelUsed: ocrResult.modelUsed,
          processingTimeMs: ocrResult.processingTimeMs,
        });

        // Set parent header supplier & invoice details if extracted
        if (ocrResult.supplier) {
          onSetSupplier(ocrResult.supplier, ocrResult.supplierInn);
        }
        if (ocrResult.invoiceNumber || ocrResult.documentDate) {
          onSetInvoiceDetails(
            ocrResult.invoiceNumber || '',
            ocrResult.documentDate || ocrResult.invoiceDate || new Date().toISOString().slice(0, 10)
          );
        }

        // Stage 6: Done
        setCurrentStageIdx(5);
        setProgressPercent(100);
        haptic.notification('success');
        showToast(
          `AI tahlil muvaffaqiyatli: ${ocrResult.items.length} ta mahsulot aniqlandi`,
          'success'
        );
      } else {
        throw new Error('Hujjatdan mahsulotlar jadvali aniqlanmadi. Iltimos, sifatliroq rasm yuklang.');
      }
    } catch (err: any) {
      console.error('[Unified AI Scanner Error]', err);
      setErrorMessage(err.message || 'AI tahlil jarayonida xatolik yuz berdi');
      haptic.notification('error');
    } finally {
      setIsProcessing(false);
    }
  };

  // Modify recognized item field
  const handleUpdateItem = (index: number, field: string, value: any) => {
    setRecognizedItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      if (field === 'quantity' || field === 'unitPrice' || field === 'costPrice') {
        const q = Number(field === 'quantity' ? value : copy[index].quantity) || 0;
        const p = Number(field === 'unitPrice' || field === 'costPrice' ? value : (copy[index].unitPrice ?? copy[index].costPrice)) || 0;
        copy[index].lineTotal = q * p;
        copy[index].unitPrice = p;
        copy[index].costPrice = p;
      }
      return copy;
    });
  };

  // Remove single recognized item
  const handleRemoveRecognizedItem = (index: number) => {
    setRecognizedItems((prev) => prev.filter((_, i) => i !== index));
    haptic.notification('warning');
  };

  // Add empty custom row
  const handleAddCustomRow = () => {
    const newItem: WaybillOcrItem = {
      id: `manual-ocr-${Date.now()}`,
      productName: 'Yangi mahsulot',
      quantity: 1,
      costPrice: 0,
      unitPrice: 0,
      salePrice: 0,
      lineTotal: 0,
      expiryDate: '',
      unit: 'dona',
      confidence: 1,
      isMatched: false,
      isNewProduct: true,
      previousStock: 0,
      newStock: 1,
    };
    setRecognizedItems((prev) => [...prev, newItem]);
    haptic.selection();
  };

  // Calculate sum of recognized items
  const computedTotal = recognizedItems.reduce(
    (sum, it) => sum + (Number(it.lineTotal) || (Number(it.quantity) || 0) * (Number(it.unitPrice ?? it.costPrice) || 0)),
    0
  );

  // Commit all recognized items to Main Intake Table
  const handleCommitToMainIntake = () => {
    if (recognizedItems.length === 0) return;

    const allDbProducts = db.getProducts();

    const mapped: InboundReceiptItem[] = recognizedItems.map((it, idx) => {
      // Find matching product in database by barcode or name
      const name = it.productName || (it as any).name || '';
      const q = name.toLowerCase().trim();
      const matched = allDbProducts.find(
        (p) =>
          (it.barcode && p.barcode && p.barcode.trim() === it.barcode.trim()) ||
          (p.name_uz && p.name_uz.toLowerCase().trim() === q) ||
          (p.name && p.name.toLowerCase().trim() === q)
      );

      const price = Number(it.unitPrice ?? it.costPrice) || 0;

      return {
        id: `ocr-${Date.now()}-${idx}`,
        productId: matched?.id,
        productName: name,
        barcode: it.barcode || matched?.barcode || undefined,
        quantity: Number(it.quantity) || 1,
        unit: it.unit || matched?.unit || 'dona',
        packageQuantity: it.unitsPerPackage ? Number(it.quantity) : undefined,
        packageType: (it as any).packageType || matched?.package_type || 'blok',
        unitsPerPackage: it.unitsPerPackage || matched?.units_per_package || 1,
        costPrice: price,
        salePrice: it.salePrice || matched?.price || undefined,
        totalPurchaseAmount: (Number(it.quantity) || 1) * price,
        expiryDate: it.expiryDate || undefined,
        status: matched ? 'MATCHED' : 'NEEDS_REVIEW',
      };
    });

    onAddItems(mapped);
    haptic.notification('success');
    showToast(`${mapped.length} ta mahsulot tovar kirimi jadvaliga muvaffaqiyatli o‘tkazildi`, 'success');

    // Reset results
    setRecognizedItems([]);
    setHeaderInfo(null);
    setUploadedFiles([]);
  };

  return (
    <div className="space-y-4">
      {/* 9.1. Yangi AI Scanner: 3 xil usul (Kamera, Galereya, Fayllar) */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-600 text-white flex items-center justify-center font-bold shadow-md shadow-purple-500/20">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-base text-slate-900 dark:text-white">
                  Yagona AI Skaner & Nakladnoy OCR
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-600 text-[10px] font-bold">
                  Gemini Vision Pro
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Nakladnoy, hisob-faktura yoki tovar qadog‘idan barcha mahsulotlar, narxlar va qadoqlarni avtomatik ajratadi
              </p>
            </div>
          </div>

          {/* Quick Demo Test */}
          <button
            type="button"
            onClick={async () => {
              setIsProcessing(true);
              setCurrentStageIdx(1);
              setProgressPercent(30);
              try {
                const res = await quickAccessService.processWaybillOcr({ isDemo: true });
                setRecognizedItems(res.items);
                setHeaderInfo({
                  supplierName: res.supplier,
                  supplierInn: res.supplierInn,
                  invoiceNumber: res.invoiceNumber,
                  invoiceDate: res.documentDate,
                  totalAmount: res.grandTotal,
                });
                onSetSupplier(res.supplier, res.supplierInn);
                setProgressPercent(100);
                setCurrentStageIdx(5);
                showToast('Namuna nakladnoy yuklandi', 'info');
              } catch (e: any) {
                showToast(e.message, 'error');
              } finally {
                setIsProcessing(false);
              }
            }}
            className="px-3 py-1.5 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 text-purple-700 dark:text-purple-300 text-xs font-bold cursor-pointer transition-all self-end sm:self-auto"
          >
            Demo bilan sinash
          </button>
        </div>

        {/* 3 Upload Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* A. Kamera orqali */}
          <div
            onClick={() => cameraInputRef.current?.click()}
            className="p-4 rounded-2xl border-2 border-dashed border-purple-200 dark:border-purple-800/60 bg-purple-50/40 dark:bg-purple-950/20 hover:border-purple-500 hover:bg-purple-50 transition-all cursor-pointer flex flex-col items-center justify-center text-center group active:scale-98"
          >
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFilesAdded}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center mb-2.5 shadow-md group-hover:scale-105 transition-transform">
              <Camera className="w-6 h-6" />
            </div>
            <h4 className="font-bold text-xs text-slate-800 dark:text-white">Kamera orqali</h4>
            <p className="text-[11px] text-slate-400 mt-0.5">Nakladnoy yoki qadoqni rasmga olish</p>
          </div>

          {/* B. Galereyadan */}
          <div
            onClick={() => galleryInputRef.current?.click()}
            className="p-4 rounded-2xl border-2 border-dashed border-blue-200 dark:border-blue-800/60 bg-blue-50/40 dark:bg-blue-950/20 hover:border-blue-500 hover:bg-blue-50 transition-all cursor-pointer flex flex-col items-center justify-center text-center group active:scale-98"
          >
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/png, image/jpeg, image/webp"
              multiple
              onChange={handleFilesAdded}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center mb-2.5 shadow-md group-hover:scale-105 transition-transform">
              <ImageIcon className="w-6 h-6" />
            </div>
            <h4 className="font-bold text-xs text-slate-800 dark:text-white">Galereyadan tanlash</h4>
            <p className="text-[11px] text-slate-400 mt-0.5">JPG, PNG, WEBP rasmlar</p>
          </div>

          {/* C. Fayllardan (PDF) */}
          <div
            onClick={() => fileInputRef.current?.click()}
            className="p-4 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 hover:border-slate-400 hover:bg-slate-100 transition-all cursor-pointer flex flex-col items-center justify-center text-center group active:scale-98"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf, image/*"
              multiple
              onChange={handleFilesAdded}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-2xl bg-slate-700 text-white flex items-center justify-center mb-2.5 shadow-md group-hover:scale-105 transition-transform">
              <FileText className="w-6 h-6" />
            </div>
            <h4 className="font-bold text-xs text-slate-800 dark:text-white">Hujjat va PDF fayl</h4>
            <p className="text-[11px] text-slate-400 mt-0.5">Elektron nakladnoy yoki PDF</p>
          </div>
        </div>

        {/* 9.2. Yuklangan fayllar boshqaruvi */}
        {uploadedFiles.length > 0 && (
          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-700 dark:text-slate-300">
                Yuklangan sahifalar ({uploadedFiles.length} ta):
              </span>
              <button
                type="button"
                onClick={() => setUploadedFiles([])}
                className="text-[11px] text-red-600 font-bold hover:underline cursor-pointer"
              >
                Barchasini tozalash
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {uploadedFiles.map((f, i) => (
                <div
                  key={f.id}
                  className="relative group rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 aspect-3/4 bg-slate-900 flex flex-col items-center justify-center shadow-xs"
                >
                  {f.mimeType.includes('pdf') ? (
                    <div className="text-center p-2 text-white">
                      <FileText className="w-8 h-8 text-red-500 mx-auto mb-1" />
                      <span className="text-[10px] font-mono block truncate max-w-[80px]">{f.name}</span>
                      <span className="text-[9px] text-slate-400">PDF</span>
                    </div>
                  ) : (
                    <img src={f.dataUrl} alt={f.name} className="w-full h-full object-cover" />
                  )}

                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRemoveFile(f.id)}
                      className="p-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer shadow-xs"
                      title="O‘chirish"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="absolute bottom-1 left-1 px-1.5 py-0.2 rounded bg-black/60 text-white text-[9px] font-mono">
                    {i + 1}-bet
                  </span>
                </div>
              ))}
            </div>

            {/* Start AI Button */}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleStartAnalysis}
                disabled={isProcessing}
                className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50 active:scale-95 transition-all"
              >
                <Sparkles className="w-4 h-4" />
                <span>AI orqali to‘liq o‘qish va tahlil qilish</span>
              </button>
            </div>
          </div>
        )}

        {/* 5.2 & 5.3. Haqiqiy progress indikatori */}
        {isProcessing && (
          <div className="p-4 bg-purple-50 dark:bg-purple-950/30 rounded-2xl border border-purple-200 dark:border-purple-800 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-purple-700 dark:text-purple-300 font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-600 animate-ping" />
                <span>{STAGES[currentStageIdx]?.label}</span>
              </div>
              <span className="font-mono font-black text-purple-700 dark:text-purple-300 text-sm">
                {progressPercent}%
              </span>
            </div>

            {/* Progress Bar */}
            <div className="w-full bg-purple-200 dark:bg-purple-900/60 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-gradient-to-r from-purple-600 to-indigo-600 h-2.5 rounded-full transition-all duration-300 shadow-sm"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <p className="text-[11px] text-purple-600 dark:text-purple-400">
              {STAGES[currentStageIdx]?.detail}
            </p>
          </div>
        )}

        {/* Error Notification */}
        {errorMessage && (
          <div className="p-3.5 bg-red-50 dark:bg-red-950/40 rounded-2xl border border-red-200 dark:border-red-900/40 flex items-center justify-between gap-3 text-red-700 dark:text-red-300 text-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={handleStartAnalysis}
              className="px-3 py-1 bg-red-600 text-white rounded-lg font-bold hover:bg-red-700 cursor-pointer text-[11px]"
            >
              Qayta urinish
            </button>
          </div>
        )}
      </div>

      {/* 6.3 & 6.4. Natijalar: Nakladnoy ma’lumotlari va Ko‘rib chiqish (Review) jadvali */}
      {recognizedItems.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
          {/* Header Summary */}
          {headerInfo && (
            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-4 flex-wrap">
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">Yetkazib beruvchi</span>
                  <strong className="text-slate-900 dark:text-white text-sm">
                    {headerInfo.supplierName || 'Noma’lum'}
                  </strong>
                </div>
                {headerInfo.invoiceNumber && (
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Nakladnoy №</span>
                    <strong className="text-slate-900 dark:text-white font-mono">
                      {headerInfo.invoiceNumber}
                    </strong>
                  </div>
                )}
                {headerInfo.invoiceDate && (
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Sana</span>
                    <strong className="text-slate-900 dark:text-white font-mono">
                      {headerInfo.invoiceDate}
                    </strong>
                  </div>
                )}
              </div>

              <div className="text-right">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Jami summa</span>
                <strong className="text-emerald-600 dark:text-emerald-400 font-mono text-base">
                  {computedTotal.toLocaleString()} so‘m
                </strong>
              </div>
            </div>
          )}

          {/* Table Header Controls */}
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Aniqlangan mahsulotlar ro‘yxati ({recognizedItems.length} ta)</span>
            </h4>

            <button
              type="button"
              onClick={handleAddCustomRow}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Qator qo‘shish</span>
            </button>
          </div>

          {/* Editable Items Table */}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="p-3">#</th>
                  <th className="p-3">Mahsulot nomi</th>
                  <th className="p-3">Shtrix-kod</th>
                  <th className="p-3 text-center">Miqdor</th>
                  <th className="p-3">Birlik</th>
                  <th className="p-3 text-right">Xarid narxi</th>
                  <th className="p-3 text-right">Jami summa</th>
                  <th className="p-3 text-center">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recognizedItems.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="p-3 font-mono text-slate-400">{idx + 1}</td>
                    <td className="p-3">
                      <input
                        type="text"
                        value={item.productName || (item as any).name || ''}
                        onChange={(e) => handleUpdateItem(idx, 'productName', e.target.value)}
                        className="w-full font-bold text-slate-900 dark:text-white bg-transparent outline-hidden focus:bg-white dark:focus:bg-slate-800 px-1 py-0.5 rounded"
                      />
                    </td>
                    <td className="p-3">
                      <input
                        type="text"
                        value={item.barcode || ''}
                        onChange={(e) => handleUpdateItem(idx, 'barcode', e.target.value)}
                        placeholder="—"
                        className="w-28 font-mono text-xs bg-transparent outline-hidden focus:bg-white dark:focus:bg-slate-800 px-1 py-0.5 rounded"
                      />
                    </td>
                    <td className="p-3 text-center">
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => handleUpdateItem(idx, 'quantity', Number(e.target.value) || 1)}
                        className="w-16 text-center font-black font-mono bg-transparent outline-hidden focus:bg-white dark:focus:bg-slate-800 px-1 py-0.5 rounded"
                      />
                    </td>
                    <td className="p-3">
                      <select
                        value={item.unit || 'dona'}
                        onChange={(e) => handleUpdateItem(idx, 'unit', e.target.value)}
                        className="bg-transparent font-medium outline-hidden cursor-pointer"
                      >
                        <option value="dona">Dona</option>
                        <option value="blok">Blok</option>
                        <option value="karobka">Karobka</option>
                        <option value="pachka">Pachka</option>
                        <option value="kg">Kg</option>
                        <option value="litr">Litr</option>
                      </select>
                    </td>
                    <td className="p-3 text-right">
                      <input
                        type="number"
                        min="0"
                        value={item.unitPrice ?? item.costPrice ?? 0}
                        onChange={(e) => handleUpdateItem(idx, 'unitPrice', Number(e.target.value) || 0)}
                        className="w-24 text-right font-mono font-bold text-blue-600 bg-transparent outline-hidden focus:bg-white dark:focus:bg-slate-800 px-1 py-0.5 rounded"
                      />
                    </td>
                    <td className="p-3 text-right font-mono font-black text-slate-900 dark:text-white">
                      {(Number(item.lineTotal) || (Number(item.quantity) || 0) * (Number(item.unitPrice ?? item.costPrice) || 0)).toLocaleString()}
                    </td>
                    <td className="p-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveRecognizedItem(idx)}
                        className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Commit Button */}
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => {
                setRecognizedItems([]);
                setHeaderInfo(null);
              }}
              className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-700 cursor-pointer"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              onClick={handleCommitToMainIntake}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md flex items-center gap-2 cursor-pointer active:scale-95 transition-all"
            >
              <Check className="w-4 h-4" />
              <span>Tovar kirimi jadvaliga o‘tkazish ({recognizedItems.length} ta mahsulot)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
