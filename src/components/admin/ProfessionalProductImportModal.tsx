import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Upload,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Search,
  Package,
  ArrowRight,
  RefreshCw,
  QrCode,
  FileText,
  Camera,
  Layers,
  Check,
  TrendingUp,
  Image as ImageIcon,
  ShieldCheck,
  ExternalLink,
  ChevronRight,
  Info,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Product } from '../../types';
import {
  productImportService,
  SingleProductImportPayload,
  BatchImportSummary,
} from '../../services/productImportService';
import {
  checkProductDuplicate,
  ProductDuplicateCheckResult,
} from '../../utils/productDuplicateDetector';
import { UniversalBarcodeScannerModal } from '../common/UniversalBarcodeScannerModal';

interface ProfessionalProductImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

type ImportTab = 'text_list' | 'single' | 'scanner';

export const ProfessionalProductImportModal: React.FC<ProfessionalProductImportModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { products, categories, showToast } = useApp();

  const [activeTab, setActiveTab] = useState<ImportTab>('text_list');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Text / CSV tab input
  const [inputText, setInputText] = useState(
    `Coca-Cola 1.5L, 50 dona, 14000, 11000, 4780001234567\nRondo kakao 70 gr, 100 dona, 6000, 4500\nLay's pishloq 140g, 40 dona, 18000, 14000\nNestle sut 1L, 30 dona, 12000, 9500`
  );

  // Single product input
  const [singleName, setSingleName] = useState('');
  const [singleBarcode, setSingleBarcode] = useState('');
  const [singleBrand, setSingleBrand] = useState('');
  const [singleWeight, setSingleWeight] = useState('');
  const [singleQuantity, setSingleQuantity] = useState('10');
  const [singlePrice, setSinglePrice] = useState('');
  const [singleCostPrice, setSingleCostPrice] = useState('');
  const [singleCategoryId, setSingleCategoryId] = useState(categories[0]?.id || 'cat-non');

  // Preview & duplicate checks state
  const [parsedItems, setParsedItems] = useState<
    Array<{
      payload: SingleProductImportPayload;
      dupResult: ProductDuplicateCheckResult;
    }>
  >([]);

  // Results state after import completion
  const [importSummary, setImportSummary] = useState<BatchImportSummary | null>(null);

  // Auto-parse and check duplicates whenever inputText changes in 'text_list' tab
  useEffect(() => {
    if (activeTab === 'text_list') {
      const items = productImportService.parseInputText(inputText);
      const checked = items.map((item) => {
        const dup = checkProductDuplicate(
          {
            barcode: item.barcode,
            sku: item.sku,
            name: item.name,
            brand: item.brand,
            weightVolume: item.weightVolume,
            quantity: item.quantity,
          },
          products
        );
        return { payload: item, dupResult: dup };
      });
      setParsedItems(checked);
    }
  }, [inputText, activeTab, products]);

  // Live duplicate check for single product tab
  const singleDupResult = useMemo(() => {
    if (!singleName.trim() && !singleBarcode.trim()) return null;
    return checkProductDuplicate(
      {
        barcode: singleBarcode.trim(),
        name: singleName.trim(),
        brand: singleBrand.trim() || undefined,
        weightVolume: singleWeight.trim() || undefined,
        quantity: parseFloat(singleQuantity) || 1,
      },
      products
    );
  }, [singleName, singleBarcode, singleBrand, singleWeight, singleQuantity, products]);

  if (!isOpen) return null;

  // Handle single product import
  const handleImportSingle = async () => {
    if (!singleName.trim()) {
      showToast('Mahsulot nomini kiriting', 'warning');
      return;
    }

    setIsProcessing(true);
    try {
      const payload: SingleProductImportPayload = {
        name: singleName.trim(),
        barcode: singleBarcode.trim() || undefined,
        brand: singleBrand.trim() || undefined,
        weightVolume: singleWeight.trim() || undefined,
        categoryId: singleCategoryId,
        quantity: parseFloat(singleQuantity) || 1,
        price: parseFloat(singlePrice) || undefined,
        costPrice: parseFloat(singleCostPrice) || undefined,
        autoApproveImage: true,
      };

      const result = await productImportService.importSingle(payload);

      showToast(result.message, result.isDuplicate ? 'info' : 'success');
      setImportSummary({
        totalProcessed: 1,
        existingUpdated: result.isDuplicate ? 1 : 0,
        newProductsCreated: result.isDuplicate ? 0 : 1,
        imagesFoundAndPending: result.imageAction === 'FOUND_PENDING' ? 1 : 0,
        imagesAutoApproved: result.imageAction === 'FOUND_AUTO_APPROVED' ? 1 : 0,
        imagesPreserved: result.imageAction === 'PRESERVED' ? 1 : 0,
        imagesMissing: result.imageAction === 'MISSING' ? 1 : 0,
        errorsCount: 0,
        results: [{ input: payload, result }],
      });

      if (onSuccess) onSuccess();
    } catch (err: any) {
      showToast(err.message || 'Importda xatolik yuz berdi', 'warning');
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle batch import from parsed text
  const handleImportBatch = async () => {
    if (parsedItems.length === 0) {
      showToast('Import qilish uchun hech qanday mahsulot topilmadi', 'warning');
      return;
    }

    setIsProcessing(true);
    try {
      const payloadList = parsedItems.map((p) => ({
        ...p.payload,
        categoryId: p.payload.categoryId || categories[0]?.id || 'cat-non',
      }));

      const summary = await productImportService.importBatch(payloadList);
      setImportSummary(summary);

      showToast(
        `Import yakunlandi: ${summary.existingUpdated} ta mavjud mahsulot qoldig‘i oshirildi, ${summary.newProductsCreated} ta yangi mahsulot qo‘shildi.`,
        'success'
      );

      if (onSuccess) onSuccess();
    } catch (err: any) {
      showToast(err.message || 'Ommaviy importda xatolik yuz berdi', 'warning');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-zinc-950/70 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 sm:p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-900/50">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-red-600 text-white flex items-center justify-center shadow-md shadow-red-600/20">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white">
                  Professional Mahsulot Import & Duplikat Tekshirish
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
                  SAHAR AI
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Avval bazadan qidiriladi. Mavjud bo‘lsa rasm saqlanib faqat stock oshiriladi, yangi bo‘lsa internetdan rasm qidiriladi.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        {!importSummary && (
          <div className="px-4 sm:px-6 pt-3 pb-1 border-b border-zinc-100 dark:border-zinc-800 flex items-center gap-2 overflow-x-auto">
            <button
              onClick={() => setActiveTab('text_list')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'text_list'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Matnli ro‘yxat / CSV / Excel</span>
              {parsedItems.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/20">
                  {parsedItems.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('single')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'single'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>Yagona mahsulot tezkor kiritish</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('single');
                setIsScannerOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all flex items-center gap-2 cursor-pointer ml-auto"
            >
              <Camera className="w-4 h-4 text-red-600" />
              <span>Kamera skaner</span>
            </button>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {/* Summary View if Import Completed */}
          {importSummary ? (
            <div className="space-y-6 animate-fade-in">
              <div className="p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-black text-xl shadow-md">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-emerald-950 dark:text-emerald-200">
                      Import Muvaffaqiyatli Yakunlandi!
                    </h4>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300">
                      Barcha mahsulotlar SAHAR.UZ ma’lumotlar bazasiga xavfsiz saqlandi va inventarizatsiya harakatlari yozildi.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setImportSummary(null);
                      setInputText('');
                      setParsedItems([]);
                    }}
                    className="px-4 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-bold hover:bg-zinc-50 text-zinc-800 dark:text-zinc-200"
                  >
                    Yana import qilish
                  </button>
                  <button
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white shadow-sm"
                  >
                    Tayyor (Yopish)
                  </button>
                </div>
              </div>

              {/* Statistics Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800">
                  <span className="text-xs text-zinc-500 font-medium">Jami qayta ishlangan</span>
                  <div className="text-2xl font-black text-zinc-900 dark:text-white mt-1">
                    {importSummary.totalProcessed}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/50">
                  <span className="text-xs text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mavjud (Stock oshirildi)
                  </span>
                  <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1">
                    {importSummary.existingUpdated}
                  </div>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    Rasmlar o‘z holicha saqlandi
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/50">
                  <span className="text-xs text-blue-700 dark:text-blue-300 font-bold flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> Yangi tovarlar
                  </span>
                  <div className="text-2xl font-black text-blue-700 dark:text-blue-300 mt-1">
                    {importSummary.newProductsCreated}
                  </div>
                  <span className="text-[11px] text-blue-600 dark:text-blue-400">
                    Internetdan rasm qidirildi
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50">
                  <span className="text-xs text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5" /> Rasm tasdig‘i kutilmoqda
                  </span>
                  <div className="text-2xl font-black text-amber-700 dark:text-amber-300 mt-1">
                    {importSummary.imagesFoundAndPending}
                  </div>
                  <span className="text-[11px] text-amber-600 dark:text-amber-400">
                    Admin tasdiqlashi uchun
                  </span>
                </div>
              </div>

              {/* Itemized Table */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
                <div className="p-3 bg-zinc-50 dark:bg-zinc-800/50 border-b border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Qayta ishlangan mahsulotlar natijasi
                </div>
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800 max-h-72 overflow-y-auto">
                  {importSummary.results.map((row, idx) => (
                    <div key={idx} className="p-3 flex items-center justify-between text-xs gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-bold text-zinc-900 dark:text-white truncate">
                          {row.input.name}
                        </span>
                        {row.input.barcode && (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] text-zinc-500 font-mono">
                            {row.input.barcode}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {row.result?.isDuplicate ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1">
                            ✓ Mavjud (Stock +{row.input.quantity}) • Rasm saqlandi
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 text-[11px] font-bold flex items-center gap-1">
                            ✨ Yangi tovar (+{row.input.quantity}) • {row.result?.imageAction}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : activeTab === 'text_list' ? (
            /* TAB 1: TEXT LIST / CSV / EXCEL COPY-PASTE */
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-red-600" />
                    Mahsulotlar ro‘yxatini kiriting yoki nusxalab tashlang (Paste):
                  </label>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Format: Nomi, Miqdori, Narxi, Tannarxi, Shtrix-kod (Vergul, Nuqta-vergul yoki Tab bilan ajratilgan)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setInputText(
                      `Coca-Cola 1.5L, 50, 14000, 11000, 4780001234567\nRondo kakao 70 gr, 100, 6000, 4500\nLay's pishloq 140g, 40, 18000, 14000\nNestle sut 1L, 30, 12000, 9500\nFanta 0.5L, 25, 8000, 6000`
                    )
                  }
                  className="text-xs font-bold text-red-600 hover:text-red-700 hover:underline"
                >
                  Namuna yuklash
                </button>
              </div>

              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                rows={5}
                placeholder="Masalan: Coca-Cola 1.5L, 50 dona, 14000 so'm, 4780001234567"
                className="w-full p-3.5 bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 rounded-2xl text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-600 resize-y"
              />

              {/* Real-Time Duplicate Analysis Table */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-xs">
                <div className="p-3 bg-zinc-100 dark:bg-zinc-800 flex items-center justify-between text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-red-600" />
                    <span>Haqiqiy Vaqt Tahlili & Duplikat Tekshiruvi ({parsedItems.length} ta tovar)</span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="flex items-center gap-1 text-emerald-600 font-bold">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      Mavjud ({parsedItems.filter((i) => i.dupResult.isDuplicate).length})
                    </span>
                    <span className="flex items-center gap-1 text-blue-600 font-bold">
                      <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                      Yangi ({parsedItems.filter((i) => !i.dupResult.isDuplicate).length})
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-zinc-200 dark:divide-zinc-800 max-h-80 overflow-y-auto">
                  {parsedItems.length === 0 ? (
                    <div className="p-6 text-center text-xs text-zinc-400">
                      Matn kiriting — tizim avtomatik ravishda parslaydi va bazadagi dublikatlarni aniqlaydi.
                    </div>
                  ) : (
                    parsedItems.map((item, idx) => {
                      const dup = item.dupResult;
                      const matched = dup.matchedProduct;

                      return (
                        <div
                          key={idx}
                          className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs transition-colors ${
                            dup.isDuplicate
                              ? 'bg-emerald-50/40 dark:bg-emerald-950/10 hover:bg-emerald-50 dark:hover:bg-emerald-950/20'
                              : 'bg-blue-50/30 dark:bg-blue-950/10 hover:bg-blue-50 dark:hover:bg-blue-950/20'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-black text-zinc-900 dark:text-white">
                                {item.payload.name}
                              </span>
                              {item.payload.barcode && (
                                <span className="px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-[10px] font-mono text-zinc-600 dark:text-zinc-400">
                                  {item.payload.barcode}
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-300">
                                {item.payload.quantity} {item.payload.unit || 'dona'}
                              </span>
                            </div>

                            {/* Status and Action explanation */}
                            <div className="flex items-center gap-2 text-[11px]">
                              {dup.isDuplicate && matched ? (
                                <div className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold flex items-center gap-1">
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    Mavjud: "{matched.name_uz || matched.nameUz}"
                                  </span>
                                  <span className="text-zinc-400">•</span>
                                  <span>
                                    Qoldiq: <b>{dup.currentStock}</b> →{' '}
                                    <b className="text-emerald-700 dark:text-emerald-300">
                                      {dup.newStockAfterImport}
                                    </b>{' '}
                                    (+{item.payload.quantity})
                                  </span>
                                  <span className="text-zinc-400">•</span>
                                  <span className="text-emerald-800 dark:text-emerald-300 font-medium">
                                    📸 Rasm saqlanadi
                                  </span>
                                </div>
                              ) : (
                                <div className="text-blue-700 dark:text-blue-400 flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold flex items-center gap-1">
                                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                                    Yangi mahsulot ochiladi
                                  </span>
                                  <span className="text-zinc-400">•</span>
                                  <span>Boshlang‘ich qoldiq: <b>{item.payload.quantity}</b></span>
                                  <span className="text-zinc-400">•</span>
                                  <span className="text-blue-800 dark:text-blue-300 font-medium">
                                    🌐 Internetdan AI rasm qidiriladi
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0 flex items-center gap-2 self-end sm:self-center">
                            {dup.isDuplicate ? (
                              <span className="px-2.5 py-1 rounded-full bg-emerald-600 text-white font-bold text-[10px] uppercase tracking-wider shadow-xs">
                                Mavjud (Stock +)
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full bg-blue-600 text-white font-bold text-[10px] uppercase tracking-wider shadow-xs">
                                Yangi ochish
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* TAB 2: SINGLE PRODUCT FORM */
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Mahsulot nomi (O‘zbekcha)*:
                  </label>
                  <input
                    type="text"
                    value={singleName}
                    onChange={(e) => setSingleName(e.target.value)}
                    placeholder="Masalan: Rondo kakao 70 gr"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:ring-2 focus:ring-red-600"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 flex items-center justify-between">
                    <span>Shtrix-kod (Barcode):</span>
                    <button
                      type="button"
                      onClick={() => setIsScannerOpen(true)}
                      className="text-red-600 hover:underline flex items-center gap-1 font-semibold text-[11px]"
                    >
                      <Camera className="w-3 h-3" /> Skanerlash
                    </button>
                  </label>
                  <input
                    type="text"
                    value={singleBarcode}
                    onChange={(e) => setSingleBarcode(e.target.value)}
                    placeholder="Masalan: 4780001234567"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono focus:ring-2 focus:ring-red-600"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Brend (Ixtiyoriy):
                  </label>
                  <input
                    type="text"
                    value={singleBrand}
                    onChange={(e) => setSingleBrand(e.target.value)}
                    placeholder="Masalan: Rondo, Coca-Cola"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:ring-2 focus:ring-red-600"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Og‘irlik / Hajm (Ixtiyoriy):
                  </label>
                  <input
                    type="text"
                    value={singleWeight}
                    onChange={(e) => setSingleWeight(e.target.value)}
                    placeholder="Masalan: 70g, 1.5L, 500ml"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:ring-2 focus:ring-red-600"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Kiritilayotgan Miqdor (Stock / Qoldiq)*:
                  </label>
                  <input
                    type="number"
                    value={singleQuantity}
                    onChange={(e) => setSingleQuantity(e.target.value)}
                    min="1"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold focus:ring-2 focus:ring-red-600"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Kategoriya:
                  </label>
                  <select
                    value={singleCategoryId}
                    onChange={(e) => setSingleCategoryId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:ring-2 focus:ring-red-600"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_uz || c.nameUz}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Sotuv narxi (UZS):
                  </label>
                  <input
                    type="number"
                    value={singlePrice}
                    onChange={(e) => setSinglePrice(e.target.value)}
                    placeholder="Masalan: 12000"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:ring-2 focus:ring-red-600"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1 block">
                    Tannarx (UZS):
                  </label>
                  <input
                    type="number"
                    value={singleCostPrice}
                    onChange={(e) => setSingleCostPrice(e.target.value)}
                    placeholder="Masalan: 9500"
                    className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium focus:ring-2 focus:ring-red-600"
                  />
                </div>
              </div>

              {/* Single Product Duplicate Feedback Banner */}
              {singleDupResult && (
                <div
                  className={`p-4 rounded-2xl border transition-all animate-fade-in ${
                    singleDupResult.isDuplicate
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                      : 'bg-blue-50 dark:bg-blue-950/30 border-blue-300 dark:border-blue-800'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm text-white shrink-0 ${
                        singleDupResult.isDuplicate ? 'bg-emerald-600' : 'bg-blue-600'
                      }`}
                    >
                      {singleDupResult.isDuplicate ? '✓' : '✨'}
                    </div>

                    <div className="space-y-1 text-xs">
                      <h4
                        className={`font-black ${
                          singleDupResult.isDuplicate
                            ? 'text-emerald-950 dark:text-emerald-200'
                            : 'text-blue-950 dark:text-blue-200'
                        }`}
                      >
                        {singleDupResult.isDuplicate
                          ? 'Mavjud Mahsulot Topildi (Dublikat)'
                          : 'Yangi Mahsulot (Bazada Mavjud Emas)'}
                      </h4>

                      <p
                        className={
                          singleDupResult.isDuplicate
                            ? 'text-emerald-800 dark:text-emerald-300'
                            : 'text-blue-800 dark:text-blue-300'
                        }
                      >
                        {singleDupResult.message}
                      </p>

                      {singleDupResult.isDuplicate && singleDupResult.matchedProduct && (
                        <div className="pt-2 mt-2 border-t border-emerald-200 dark:border-emerald-800/60 flex items-center gap-4 text-[11px] text-emerald-900 dark:text-emerald-300">
                          <span>
                            Joriy qoldiq: <b>{singleDupResult.currentStock}</b>
                          </span>
                          <span>
                            Qo‘shilgandan keyin: <b>{singleDupResult.newStockAfterImport}</b>
                          </span>
                          <span>📸 Rasm saqlab qolinadi</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        {!importSummary && (
          <div className="p-4 sm:p-5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 flex items-center justify-between gap-3">
            <div className="text-xs text-zinc-500 dark:text-zinc-400 hidden sm:flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Avtomatik duplikat himoyasi va AI rasm tizimi faol</span>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Bekor qilish
              </button>

              {activeTab === 'text_list' ? (
                <button
                  type="button"
                  onClick={handleImportBatch}
                  disabled={isProcessing || parsedItems.length === 0}
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-95 text-xs font-black text-white shadow-md shadow-red-600/20 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Qayta ishlanmoqda...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>
                        Importni Boshlash ({parsedItems.length} ta mahsulot)
                      </span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleImportSingle}
                  disabled={isProcessing || !singleName.trim()}
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-95 text-xs font-black text-white shadow-md shadow-red-600/20 disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Saqlanmoqda...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Mahsulotni Saqlash / Stock Oshirish</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Barcode Scanner Modal Integration */}
      <UniversalBarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScanSuccess={(detectedCode) => {
          setSingleBarcode(detectedCode);
          setIsScannerOpen(false);
          showToast(`Shtrix-kod aniqlandi: ${detectedCode}`, 'success');
        }}
        title="Mahsulot Shtrix-kodini Skanerlash"
      />
    </div>
  );
};
