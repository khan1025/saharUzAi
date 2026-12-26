import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Printer,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Tag,
  Barcode,
  Layers,
  Sliders,
  ChevronLeft,
  ChevronRight,
  Info,
  Percent,
  Check,
  FileText,
  RefreshCw,
  Scale,
  Share2,
  Eye,
} from 'lucide-react';
import { db } from '../../services/database';
import { printingService, DiscoveredPrinter, PrinterLiveState } from '../../services/printingService';
import { Product, PosPrinter, PriceLabelFormat, PriceLabelSize } from '../../types';
import {
  BarcodeDisplay,
  calculateUnitPrice,
  validateEan13,
  detectBarcodeType,
} from '../../utils/barcodeGenerator';
import {
  sharePriceLabelFile,
  extractPriceLabelData,
  PriceLabelData,
} from '../../utils/priceLabelDocGenerator';
import { PriceLabelUnifiedPreview } from '../../utils/PriceLabelUnifiedPreview';

interface PriceLabelPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  productsToPrint: Product[];
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const PriceLabelPrintModal: React.FC<PriceLabelPrintModalProps> = ({
  isOpen,
  onClose,
  productsToPrint,
  showToast,
}) => {
  // Printers and settings
  const [printers, setPrinters] = useState<PosPrinter[]>([]);
  const [selectedPrinterId, setSelectedPrinterId] = useState<string>('');
  const [labelSize, setLabelSize] = useState<PriceLabelSize>('58x40mm');
  const [labelFormat, setLabelFormat] = useState<PriceLabelFormat>('standard');
  const [language, setLanguage] = useState<'uz' | 'ru'>('uz');
  const [globalCopies, setGlobalCopies] = useState<number>(1);
  const [itemCopies, setItemCopies] = useState<Record<string, number>>({});

  // Active preview index
  const [previewIndex, setPreviewIndex] = useState<number>(0);

  // States
  const [isPrinting, setIsPrinting] = useState(false);
  const [isTestingPrinter, setIsTestingPrinter] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [showShareFormatDropdown, setShowShareFormatDropdown] = useState(false);
  const [liveState, setLiveState] = useState<PrinterLiveState>('disconnected');
  const [showDiscoveryModal, setShowDiscoveryModal] = useState(false);
  const [discoveredPrinters, setDiscoveredPrinters] = useState<DiscoveredPrinter[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isTestPrinting, setIsTestPrinting] = useState(false);
  const [testPrintSuccess, setTestPrintSuccess] = useState(false);
  const [showLogDrawer, setShowLogDrawer] = useState(false);
  const [connectionLogs, setConnectionLogs] = useState<string[]>([]);

  const [printerStatus, setPrinterStatus] = useState<{
    online?: boolean;
    latencyMs?: number;
    text?: string;
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Print container ref for direct browser print
  const printContainerRef = useRef<HTMLDivElement>(null);

  // Always re-hydrate products with fresh Product Master data from DB
  const freshProducts = useMemo(() => {
    if (!isOpen) return [];
    return productsToPrint.map((p) => {
      const dbProd = db.getProductById(p.id);
      return dbProd ? { ...p, ...dbProd } : p;
    });
  }, [isOpen, productsToPrint]);

  // Check live printer status on selection
  const checkLiveStatus = async (printerId: string) => {
    if (!printerId) return;
    try {
      const res = await printingService.getStatus(printerId);
      if (res.online) {
        setLiveState('connected');
        setPrinterStatus({
          online: true,
          latencyMs: res.latencyMs || 15,
          text: `XP-365B ulandi • Aloqa faol (${res.latencyMs || 15} ms)`,
        });
      } else {
        setLiveState('disconnected');
        setPrinterStatus({
          online: false,
          text: res.error || 'Printer bilan aloqa yo‘q',
        });
      }
      setConnectionLogs(printingService.getLogs());
    } catch {
      setLiveState('disconnected');
    }
  };

  // Initialize modal state on open
  useEffect(() => {
    if (isOpen) {
      const allPrinters = db.getPrinters();
      setPrinters(allPrinters);

      const savedConnected = printingService.getConnectedPrinter();
      const defLabel =
        savedConnected ||
        db.getDefaultPrinter('label') ||
        allPrinters.find((p) => p.type === 'label') ||
        db.getDefaultPrinter('receipt') ||
        allPrinters[0];

      if (defLabel) {
        setSelectedPrinterId(defLabel.id);
        if (defLabel.paperWidth === '80mm') {
          setLabelSize('80mm');
        } else if (defLabel.paperWidth === '58mm') {
          setLabelSize('58mm');
        }
        checkLiveStatus(defLabel.id);
      }

      // Initialize individual copies
      const initCopies: Record<string, number> = {};
      productsToPrint.forEach((p) => {
        initCopies[p.id] = 1;
      });
      setItemCopies(initCopies);
      setGlobalCopies(1);
      setPreviewIndex(0);
      setStatusMessage(null);
      setTestPrintSuccess(false);
      setConnectionLogs(printingService.getLogs());
    }
  }, [isOpen, productsToPrint]);

  if (!isOpen) return null;

  // Active preview product
  const activeProduct = freshProducts[previewIndex] || freshProducts[0];

  // Calculate total labels to print
  const totalLabels = freshProducts.reduce((sum, p) => {
    const c = itemCopies[p.id] || globalCopies || 1;
    return sum + c;
  }, 0);

  // Helper to update copies for all products
  const handleSetAllCopies = (newCopies: number) => {
    const safeCopies = Math.max(1, Math.min(100, newCopies));
    setGlobalCopies(safeCopies);
    const updated: Record<string, number> = {};
    freshProducts.forEach((p) => {
      updated[p.id] = safeCopies;
    });
    setItemCopies(updated);
  };

  // Helper to update copies for a single product
  const handleSetSingleCopies = (productId: string, val: number) => {
    const safeVal = Math.max(1, Math.min(100, val));
    setItemCopies((prev) => ({
      ...prev,
      [productId]: safeVal,
    }));
  };

  // Start Bluetooth Discovery Scan
  const handleScanPrinters = async () => {
    setIsScanning(true);
    setScanError(null);
    try {
      const res = await printingService.scanPrinters();
      if (res.success && res.printers.length > 0) {
        setDiscoveredPrinters(res.printers);
      } else {
        setDiscoveredPrinters([]);
        setScanError(res.error || 'Yaqin atrofda Bluetooth printer topilmadi');
      }
    } catch (err: any) {
      setScanError(err.message || 'Bluetooth skanerlashda xatolik');
    } finally {
      setIsScanning(false);
      setConnectionLogs(printingService.getLogs());
    }
  };

  // Open Discovery Modal
  const handleOpenDiscovery = () => {
    setShowDiscoveryModal(true);
    handleScanPrinters();
  };

  // User selects discovered printer (e.g. XP-365B)
  const handleSelectDiscoveredPrinter = async (dp: DiscoveredPrinter) => {
    setShowDiscoveryModal(false);
    setLiveState('connecting');
    setPrinterStatus({ online: false, text: `${dp.name} ga ulanmoqda...` });

    try {
      const res = await printingService.connectPrinter(dp.id);
      if (res.success) {
        setLiveState('connected');
        setSelectedPrinterId(dp.id);
        const p = printers.find((pr) => pr.id === dp.id);
        if (p && p.paperWidth) {
          setLabelSize(p.paperWidth === '80mm' ? '80mm' : '58mm');
        }
        setPrinterStatus({
          online: true,
          latencyMs: res.status.latencyMs || 15,
          text: `✓ ${dp.name} ulandi (${res.status.latencyMs || 15} ms)`,
        });
        if (showToast) showToast(`✓ ${dp.name} ulandi`, 'success');
      } else {
        setLiveState('connection_failed');
        setPrinterStatus({
          online: false,
          text: res.error || 'Ulanish amalga oshmadi',
        });
        if (showToast) showToast(res.error || 'Ulanish amalga oshmadi', 'warning');
      }
    } catch (err: any) {
      setLiveState('connection_failed');
      setPrinterStatus({
        online: false,
        text: err.message || 'Ulanish xatosi',
      });
    } finally {
      setConnectionLogs(printingService.getLogs());
    }
  };

  // Reconnect button
  const handleReconnect = async () => {
    setLiveState('connecting');
    setPrinterStatus({ online: false, text: 'Qayta ulanmoqda...' });
    try {
      const res = await printingService.reconnectPrinter();
      if (res.success) {
        setLiveState('connected');
        setPrinterStatus({
          online: true,
          latencyMs: res.status.latencyMs || 15,
          text: `✓ XP-365B ulandi (${res.status.latencyMs || 15} ms)`,
        });
        if (showToast) showToast('✓ XP-365B qayta ulandi', 'success');
      } else {
        setLiveState('connection_lost');
        setPrinterStatus({
          online: false,
          text: res.error || 'Qayta ulanib bo‘lmadi',
        });
        if (showToast) showToast('⚠ Qayta ulanib bo‘lmadi. Printerni yoqing.', 'warning');
      }
    } catch (err: any) {
      setLiveState('connection_lost');
      setPrinterStatus({ online: false, text: err.message });
    } finally {
      setConnectionLogs(printingService.getLogs());
    }
  };

  // Test Print button
  const handleExecuteTestPrint = async () => {
    setIsTestPrinting(true);
    setTestPrintSuccess(false);
    try {
      const res = await printingService.testPrint(selectedPrinterId, 'bluetooth_test');
      if (res.success) {
        setTestPrintSuccess(true);
        if (showToast) showToast('✓ XP-365B ga test cheki chop etildi!', 'success');
      } else {
        if (showToast) showToast(res.error || 'Test chop etib bo‘lmadi', 'warning');
      }
    } catch (err: any) {
      if (showToast) showToast(err.message || 'Test xatosi', 'warning');
    } finally {
      setIsTestPrinting(false);
      setConnectionLogs(printingService.getLogs());
    }
  };

  // Ping printer test (Aloqani tekshirish)
  // Section 1: When user clicks "Aloqani tekshirish", open Bluetooth discovery modal to discover and pick XP-365B
  const handleTestPrinter = async () => {
    if (liveState !== 'connected' || !selectedPrinterId) {
      handleOpenDiscovery();
      return;
    }
    setIsTestingPrinter(true);
    try {
      const res = await printingService.getStatus(selectedPrinterId);
      if (res.online) {
        setLiveState('connected');
        setPrinterStatus({
          online: true,
          latencyMs: res.latencyMs || 15,
          text: `XP-365B ulandi • Aloqa faol (${res.latencyMs || 15} ms)`,
        });
        if (showToast) showToast('✓ Printer bilan aloqa mavjud', 'success');
      } else {
        handleOpenDiscovery();
      }
    } catch {
      handleOpenDiscovery();
    } finally {
      setIsTestingPrinter(false);
      setConnectionLogs(printingService.getLogs());
    }
  };

  // Native iOS Share Sheet (Uzatish)
  // Generates real PDF file (application/pdf) or high-res PNG fallback
  // Triggers iOS Native Share Sheet via navigator.share({ files: [file] })
  // Seamlessly routes to 4Barcode, Telegram, WhatsApp, Gmail, Files, AirDrop, etc.
  const handleShareLabels = async (preferredFormat: 'pdf' | 'png' = 'pdf') => {
    if (freshProducts.length === 0 || isSharing) return;
    setIsSharing(true);
    setShowShareFormatDropdown(false);
    setStatusMessage(null);
    try {
      const res = await sharePriceLabelFile(freshProducts, {
        size: labelSize,
        language,
        copies: itemCopies,
        format: preferredFormat,
      });

      if (res.success) {
        if (res.method === 'native_share') {
          if (showToast) {
            showToast(
              preferredFormat === 'pdf'
                ? '✓ iOS Share Sheet ochildi (58×40 mm PDF)'
                : '✓ iOS Share Sheet ochildi (58×40 mm PNG)',
              'success'
            );
          }
        } else if (res.method === 'preview_open') {
          if (showToast) showToast('✓ 58×40 mm yorliq ko‘rish uchun ochildi', 'success');
        } else {
          if (showToast) showToast(`✓ ${res.fileName} yuklab olindi`, 'success');
        }
      } else {
        if (showToast) {
          showToast('Faylni ulashishda xatolik yuz berdi. Qayta urinib ko‘ring.', 'warning');
        }
      }
    } catch (err: any) {
      console.error('[PriceLabelPrintModal] Uzatish xatoligi:', err);
      if (err.name !== 'AbortError' && showToast) {
        showToast('Faylni ulashishda xatolik yuz berdi. Qayta urinib ko‘ring.', 'warning');
      }
    } finally {
      setIsSharing(false);
    }
  };

  // Execute Xprinter ESC/POS Direct Print
  const handleExecutePrint = async () => {
    if (freshProducts.length === 0 || isPrinting) return;

    setIsPrinting(true);
    setStatusMessage(null);

    try {
      const productIds = freshProducts.map((p) => p.id);
      const res = await printingService.printPriceLabels({
        productIds,
        copies: globalCopies,
        labelFormat,
        printerId: selectedPrinterId || undefined,
        paperWidth: labelSize,
        productCopies: itemCopies,
        selectedLanguage: language,
      });

      if (res.success) {
        const msg = `Jami ${res.labelsPrinted || totalLabels} ta narx yorlig‘i ${
          res.printerName || 'Xprinter'
        } orqali chop etildi!`;
        setStatusMessage({ type: 'success', text: msg });
        if (showToast) showToast(msg, 'success');
      } else {
        const err = res.error || 'Printerning aloqasida xatolik yuz berdi';
        setStatusMessage({ type: 'error', text: err });
        if (showToast) showToast(err, 'warning');
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Xatolik yuz berdi' });
    } finally {
      setIsPrinting(false);
    }
  };

  // Browser Direct Web Print (for preview, office or Windows driver printers)
  const handleBrowserWebPrint = () => {
    const printContent = printContainerRef.current;
    if (!printContent) return;

    const printWindow = window.open('', '_blank', 'width=800,height=600');
    if (!printWindow) {
      window.print();
      return;
    }

    // Clone all active styles so Tailwind and custom styles render with 100% fidelity
    const documentStyles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((el) => el.outerHTML)
      .join('\n');

    const cssStyles = `
      @page {
        size: ${labelSize === '70x40mm' ? '70mm 40mm' : labelSize === '58x40mm' ? '58mm 40mm' : labelSize === '80mm' ? '80mm auto' : '58mm 40mm'};
        margin: 0;
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        padding: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        background: #fff;
        color: #000;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .label-page {
        page-break-after: always;
        break-after: page;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        width: 58mm;
        height: 40mm;
        padding: 0;
        margin: 0;
      }
    `;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>SAHAR.UZ Narx Yorliqlari (58x40mm)</title>
          ${documentStyles}
          <style>${cssStyles}</style>
        </head>
        <body>
          ${printContent.innerHTML}
          <script>
            window.onload = function() {
              window.focus();
              window.print();
              setTimeout(function() { window.close(); }, 500);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Helper to extract product display data
  const getProductDisplayData = (prod: Product) => {
    const name =
      language === 'ru'
        ? prod.name_ru || prod.name_uz || (prod as any).name || 'Mahsulot'
        : prod.name_uz || prod.name_ru || (prod as any).name || 'Mahsulot';

    const brand = prod.brand ? prod.brand.toUpperCase() : undefined;
    const variant = prod.variant_name || (prod as any).variantName;
    const weightVol = prod.weight_volume || (prod as any).weightVolume;
    const price = prod.price || 0;
    const oldPrice = prod.old_price;
    const isPromo = Boolean(oldPrice && oldPrice > price);
    const sku = prod.sku;
    const rawBarcode = prod.barcode ? String(prod.barcode).trim() : '';

    const barcodeValidation = rawBarcode ? validateEan13(rawBarcode) : null;
    const barcodeType = rawBarcode ? detectBarcodeType(rawBarcode) : null;
    const unitPriceInfo = calculateUnitPrice(price, weightVol, prod.unit);

    return {
      id: prod.id,
      name,
      brand,
      variant,
      weightVol,
      price,
      oldPrice,
      isPromo,
      sku,
      barcode: rawBarcode,
      barcodeValidation,
      barcodeType,
      unitPriceInfo,
      manufacturer: prod.manufacturer,
    };
  };

  const activeData = activeProduct ? getProductDisplayData(activeProduct) : null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-4xl shadow-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col max-h-[96vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/80 dark:bg-zinc-800/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center shadow-md shadow-red-500/20">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-heading font-black text-base text-zinc-900 dark:text-zinc-100">
                  SAHAR.UZ Narx Yorlig‘i Chop Etish
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400 border border-red-200 dark:border-red-900">
                  Supermarket Pro
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Korzinka / Havas / Makro standarti — Xprinter XP-365B & ESC/POS
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Language Switcher */}
            <div className="flex items-center bg-zinc-200 dark:bg-zinc-700 rounded-xl p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setLanguage('uz')}
                className={`px-2 py-1 rounded-lg transition-all ${
                  language === 'uz'
                    ? 'bg-white dark:bg-zinc-900 text-red-600 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                O‘zbek
              </button>
              <button
                type="button"
                onClick={() => setLanguage('ru')}
                className={`px-2 py-1 rounded-lg transition-all ${
                  language === 'ru'
                    ? 'bg-white dark:bg-zinc-900 text-red-600 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                Русский
              </button>
            </div>

            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Body Grid */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT COLUMN: Controls & Settings (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            {/* 1. Format & Size Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Label Size */}
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-red-600" />
                  <span>Yorliq O‘lchami (Media)</span>
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: '58x40mm', title: '58 × 40 mm', desc: 'Asosiy Narx Yorlig‘i' },
                      { id: '70x40mm', title: '70 × 40 mm', desc: 'Katta javon (Shelf)' },
                      { id: '58mm', title: '58 mm', desc: 'Termal rulon' },
                      { id: '80mm', title: '80 mm', desc: 'Katta rulon' },
                    ] as const
                  ).map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => setLabelSize(sz.id)}
                      className={`p-2 rounded-xl text-left border transition-all ${
                        labelSize === sz.id
                          ? 'border-red-600 bg-red-50/60 dark:bg-red-950/30 text-red-700 dark:text-red-400 font-bold ring-2 ring-red-500/20'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300'
                      }`}
                    >
                      <div className="text-xs font-black">{sz.title}</div>
                      <div className="text-[10px] text-zinc-500 dark:text-zinc-400">{sz.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Design Template */}
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-red-600" />
                  <span>Dizayn Andoza Formati</span>
                </label>
                <div className="space-y-1.5">
                  {(
                    [
                      {
                        id: 'standard',
                        title: 'Standart Supermarket',
                        desc: 'Nomi + Og‘irlik + Katta Narx + Shtrix-kod',
                      },
                      {
                        id: 'detailed',
                        title: 'Batafsil (Korzinka / Makro)',
                        desc: 'Brend + SKU + Birlik Narxi + Aksiya + Kod',
                      },
                      {
                        id: 'compact',
                        title: 'Ixcham (Kichik javon)',
                        desc: 'Qisqa nom + Yirik Narx + Shtrix-kod',
                      },
                    ] as const
                  ).map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setLabelFormat(fmt.id)}
                      className={`w-full p-2 rounded-xl text-left border transition-all flex items-center justify-between ${
                        labelFormat === fmt.id
                          ? 'border-red-600 bg-red-50/60 dark:bg-red-950/30 text-red-700 dark:text-red-400 font-bold ring-2 ring-red-500/20'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold">{fmt.title}</div>
                        <div className="text-[10px] text-zinc-500 dark:text-zinc-400">{fmt.desc}</div>
                      </div>
                      {labelFormat === fmt.id && <Check className="w-4 h-4 text-red-600 shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 2. Printer Selection & Status (Professional Bluetooth Flow) */}
            <div className="bg-zinc-50 dark:bg-zinc-800/40 p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-400" />
                  <span>Xprinter / POS Printerni Tanlash</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLogDrawer(!showLogDrawer)}
                    className="text-[10px] text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 font-semibold px-2 py-0.5 rounded-md hover:bg-zinc-200/50 cursor-pointer"
                  >
                    Loglar {connectionLogs.length > 0 && `(${connectionLogs.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={handleTestPrinter}
                    disabled={isTestingPrinter}
                    className="text-[11px] text-red-600 hover:text-red-700 font-bold flex items-center gap-1 hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${isTestingPrinter ? 'animate-spin' : ''}`} />
                    <span>Aloqani tekshirish</span>
                  </button>
                </div>
              </div>

              {/* Connected / Active Printer Card */}
              <div className="p-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700/80 rounded-xl flex items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    liveState === 'connected'
                      ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                      : liveState === 'connecting'
                      ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 animate-pulse'
                      : liveState === 'connection_lost'
                      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                      : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                  }`}>
                    <Printer className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-xs text-zinc-900 dark:text-zinc-100 truncate">
                        {printers.find((p) => p.id === selectedPrinterId)?.name || 'XP-365B'}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 font-mono">
                        {printers.find((p) => p.id === selectedPrinterId)?.connectionType === 'bluetooth' || printers.find((p) => p.id === selectedPrinterId)?.connectionType === 'native_bridge' ? 'Bluetooth' : printers.find((p) => p.id === selectedPrinterId)?.connectionType?.toUpperCase() || 'Bluetooth'}
                      </span>
                    </div>
                    {/* Real Connection Status */}
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {liveState === 'connected' && (
                        <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span>✓ Ulangan</span>
                        </span>
                      )}
                      {liveState === 'connecting' && (
                        <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                          <span>🔄 Ulanmoqda...</span>
                        </span>
                      )}
                      {liveState === 'connection_lost' && (
                        <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>⚠ Aloqa uzildi</span>
                        </span>
                      )}
                      {liveState === 'connection_failed' && (
                        <span className="text-[11px] font-bold text-red-600 dark:text-red-400 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>✕ Ulanish amalga oshmadi</span>
                        </span>
                      )}
                      {liveState === 'disconnected' && (
                        <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full border border-zinc-400 dark:border-zinc-500 shrink-0" />
                          <span>○ Ulanmagan</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Primary Action Buttons */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {liveState === 'connected' ? (
                    <>
                      <button
                        type="button"
                        onClick={handleExecuteTestPrint}
                        disabled={isTestPrinting}
                        className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer"
                        title="Printerga real test chekini chiqarish"
                      >
                        {isTestPrinting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Printer className="w-3 h-3 text-red-600" />}
                        <span>Test chop etish</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenDiscovery}
                        className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-lg text-[11px] font-semibold transition-all cursor-pointer"
                      >
                        Printer almashtirish
                      </button>
                    </>
                  ) : liveState === 'connection_lost' ? (
                    <>
                      <button
                        type="button"
                        onClick={handleReconnect}
                        disabled={isTestingPrinter}
                        className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Qayta ulash</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenDiscovery}
                        className="px-2 py-1.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 rounded-lg text-[11px] font-medium transition-all cursor-pointer"
                      >
                        Printer qidirish
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleOpenDiscovery}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Printer qidirish</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Test Print Success Confirmation Badge */}
              {testPrintSuccess && (
                <div className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center justify-between animate-fade-in">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>✓ Printer tayyor (Test muvaffaqiyatli chop etildi)</span>
                  </div>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">XP-365B OK</span>
                </div>
              )}

              {/* Status Message */}
              {printerStatus && !testPrintSuccess && (
                <div
                  className={`text-[11px] px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 ${
                    printerStatus.online
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                  }`}
                >
                  {printerStatus.online ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span>{printerStatus.text}</span>
                </div>
              )}

              {/* Connection Logs Drawer */}
              {showLogDrawer && (
                <div className="p-3 bg-zinc-900 text-zinc-300 rounded-xl font-mono text-[10px] space-y-1 max-h-36 overflow-y-auto border border-zinc-800">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 border-b border-zinc-800 pb-1 mb-1 font-bold">
                    <span>Printer aloqa jurnali (Loglar):</span>
                    <button
                      type="button"
                      onClick={() => {
                        printingService.clearLogs();
                        setConnectionLogs([]);
                      }}
                      className="text-red-400 hover:underline text-[9px] cursor-pointer"
                    >
                      Tozalash
                    </button>
                  </div>
                  {connectionLogs.length > 0 ? (
                    connectionLogs.map((log, i) => (
                      <div key={i} className="text-zinc-300 leading-tight">
                        {log}
                      </div>
                    ))
                  ) : (
                    <div className="text-zinc-500 italic">Loglar yo‘q. "Aloqani tekshirish" tugmasini bosing.</div>
                  )}
                </div>
              )}
            </div>

            {/* 3. Selected Products & Individual Copies Table */}
            <div className="bg-zinc-50 dark:bg-zinc-800/40 p-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Chop Etiladigan Mahsulotlar:
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-black">
                    {freshProducts.length} xil
                  </span>
                </div>

                {/* Bulk copies selector */}
                <div className="flex items-center gap-1 text-xs">
                  <span className="text-zinc-500 text-[11px]">Barchasiga:</span>
                  <div className="flex items-center border border-zinc-200 dark:border-zinc-700 rounded-lg overflow-hidden bg-white dark:bg-zinc-900">
                    <button
                      type="button"
                      onClick={() => handleSetAllCopies(Math.max(1, globalCopies - 1))}
                      className="px-2 py-0.5 font-bold hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
                    >
                      -
                    </button>
                    <span className="px-2 font-mono font-bold text-xs">{globalCopies}</span>
                    <button
                      type="button"
                      onClick={() => handleSetAllCopies(Math.min(100, globalCopies + 1))}
                      className="px-2 py-0.5 font-bold hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Scrollable Products List */}
              <div className="max-h-40 overflow-y-auto divide-y divide-zinc-200 dark:divide-zinc-700/60 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700/80">
                {freshProducts.map((p, idx) => {
                  const data = getProductDisplayData(p);
                  const isCurrent = idx === previewIndex;
                  const count = itemCopies[p.id] || 1;

                  return (
                    <div
                      key={p.id}
                      className={`p-2 flex items-center justify-between gap-3 text-xs transition-colors ${
                        isCurrent
                          ? 'bg-red-50/50 dark:bg-red-950/20'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <div
                        onClick={() => setPreviewIndex(idx)}
                        className="flex-1 cursor-pointer flex items-center gap-2 min-w-0"
                      >
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                            isCurrent
                              ? 'bg-red-600 text-white'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold truncate text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                            <span className="truncate">{data.name}</span>
                            {data.isPromo && (
                              <span className="shrink-0 text-[9px] px-1 rounded bg-amber-500 text-white font-extrabold">
                                AKSIYA
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[10px] text-zinc-500">
                            <span className="font-mono font-bold text-zinc-900 dark:text-zinc-200">
                              {data.price.toLocaleString('uz-UZ')} so‘m
                            </span>
                            {data.barcode ? (
                              <span className="font-mono">{data.barcode}</span>
                            ) : (
                              <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center gap-0.5">
                                <AlertTriangle className="w-2.5 h-2.5" /> Shtrix-kod yo‘q
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Per-item copies */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSetSingleCopies(p.id, Math.max(1, count - 1))}
                          className="w-6 h-6 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center font-bold text-zinc-700 dark:text-zinc-300"
                        >
                          -
                        </button>
                        <span className="w-6 text-center font-mono font-bold text-xs">{count}</span>
                        <button
                          type="button"
                          onClick={() => handleSetSingleCopies(p.id, Math.min(100, count + 1))}
                          className="w-6 h-6 rounded bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center font-bold text-zinc-700 dark:text-zinc-300"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Warnings Alert for missing barcode or weight */}
            {activeData && (!activeData.barcode || !activeData.weightVol) && (
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Product Master ma’lumot holati:</span>
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] opacity-90 pl-1">
                  {!activeData.barcode && (
                    <li>
                      Ushbu mahsulotda shtrix-kod yo‘q. Supermarket skaneri o‘qishi uchun mahsulot kartasiga haqiqiy EAN-13 kiriting.
                    </li>
                  )}
                  {!activeData.weightVol && (
                    <li>
                      Og‘irlik yoki hajm kiritilmagan. Birlik narxi (so‘m/kg yoki so‘m/L) avtomatik hisoblanmaydi.
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Realistic Label Live Preview (5 cols) */}
          <div className="lg:col-span-5 flex flex-col items-center justify-between bg-zinc-100 dark:bg-zinc-800/60 p-4 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <div className="w-full flex items-center justify-between pb-2 border-b border-zinc-200 dark:border-zinc-700/60 text-xs">
              <span className="font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1">
                <Barcode className="w-3.5 h-3.5 text-zinc-500" />
                <span>Jonli Yorliq Ko‘rinishi ({labelSize})</span>
              </span>

              {/* Preview Pagination */}
              {freshProducts.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewIndex((prev) => (prev > 0 ? prev - 1 : freshProducts.length - 1))}
                    className="p-1 rounded-lg bg-white dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 shadow-xs"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono font-bold text-[11px] text-zinc-600 dark:text-zinc-400">
                    {previewIndex + 1} / {freshProducts.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewIndex((prev) => (prev < freshProducts.length - 1 ? prev + 1 : 0))}
                    className="p-1 rounded-lg bg-white dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 shadow-xs"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* PREVIEW CONTAINER (Single Source of Truth: 58 × 40 mm) */}
            <div className="my-auto py-3 w-full flex items-center justify-center">
              {activeProduct && (
                <PriceLabelUnifiedPreview
                  data={extractPriceLabelData(activeProduct, language)}
                  className="shadow-2xl"
                />
              )}
            </div>

            {/* Preview helper text */}
            <div className="w-full text-center text-[10px] text-zinc-500 dark:text-zinc-400 pt-2 border-t border-zinc-200 dark:border-zinc-700/60 font-medium">
              58 × 40 mm format SAHAR.UZ Mini App, PDF, Telegram va Xprinter XP-365B'da 1:1 o‘lchamda bir xil chiqadi.
            </div>
          </div>
        </div>

        {/* Status Alert Banner */}
        {statusMessage && (
          <div className="px-5 py-2">
            <div
              className={`p-3 rounded-2xl flex items-center gap-2.5 text-xs font-medium ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : 'bg-red-50 text-red-800 border border-red-200 dark:bg-red-950/40 dark:text-red-300'
              }`}
            >
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          </div>
        )}

        {/* Action Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-800/50 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
            <Tag className="w-4 h-4 text-red-600" />
            <span>
              Jami bosiladigan yorliqlar: <strong className="text-zinc-900 dark:text-zinc-100 font-mono text-sm">{totalLabels}</strong> ta
            </span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {/* 1. [ 👁 Ko‘rish ] */}
            <button
              type="button"
              onClick={handleBrowserWebPrint}
              disabled={freshProducts.length === 0}
              className="flex-1 sm:flex-none px-3.5 py-2.5 bg-white hover:bg-zinc-100 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-98"
              title="Yorliqni to‘liq ko‘rish / Brauzer orqali ko‘rib chiqish"
            >
              <Eye className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
              <span>Ko‘rish</span>
            </button>

            {/* 2. [ ↗ Uzatish ] (iPhone Native Share Sheet - PDF primary, optional PNG fallback) */}
            <div className="relative inline-flex items-center">
              <button
                type="button"
                onClick={() => handleShareLabels('pdf')}
                disabled={isSharing || freshProducts.length === 0}
                className="flex-1 sm:flex-none px-3.5 py-2.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-l-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer active:scale-98"
                title="iPhone Native Share Sheet: 4Barcode, Telegram, WhatsApp, Gmail, Files, AirDrop"
              >
                {isSharing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                ) : (
                  <Share2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                )}
                <span>Uzatish</span>
              </button>

              {/* Format selection trigger (PDF / PNG fallback for 4Barcode) */}
              <button
                type="button"
                onClick={() => setShowShareFormatDropdown(!showShareFormatDropdown)}
                className="p-2.5 border-y border-r border-blue-200 dark:border-blue-800 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 rounded-r-xl text-[10px] font-bold cursor-pointer"
                title="Formatni tanlash: PDF yoki PNG rasm"
              >
                ▾
              </button>

              {showShareFormatDropdown && (
                <div className="absolute bottom-full mb-1 left-0 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-xl p-1 z-50 text-xs w-44">
                  <button
                    type="button"
                    onClick={() => handleShareLabels('pdf')}
                    className="w-full text-left px-3 py-2 hover:bg-blue-50 dark:hover:bg-zinc-700 rounded-lg flex items-center justify-between text-zinc-800 dark:text-zinc-200 font-medium"
                  >
                    <span>📄 PDF (Standart)</span>
                    <span className="text-[10px] text-zinc-400 font-mono">4Barcode</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareLabels('png')}
                    className="w-full text-left px-3 py-2 hover:bg-blue-50 dark:hover:bg-zinc-700 rounded-lg flex items-center justify-between text-zinc-800 dark:text-zinc-200 font-medium"
                  >
                    <span>🖼 PNG Rasm</span>
                    <span className="text-[10px] text-zinc-400 font-mono">Fallback</span>
                  </button>
                </div>
              )}
            </div>

            {/* 3. [ Yopish ] */}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-700 dark:hover:bg-zinc-600 text-zinc-700 dark:text-zinc-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              Yopish
            </button>

            {/* 4. [ 🖨 Xprinterda Chop Etish ] */}
            <button
              type="button"
              disabled={isPrinting || freshProducts.length === 0}
              onClick={handleExecutePrint}
              className="flex-1 sm:flex-none px-5 py-2.5 bg-red-600 hover:bg-red-700 disabled:bg-zinc-400 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-red-500/25 active:scale-98 transition-all cursor-pointer"
            >
              {isPrinting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Xprinterga yuborilmoqda...</span>
                </>
              ) : (
                <>
                  <Printer className="w-4 h-4" />
                  <span>Xprinterda Chop Etish ({totalLabels} ta)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Hidden printable container for Browser Web Print (Single Source of Truth) */}
      <div className="hidden">
        <div ref={printContainerRef}>
          {freshProducts.map((prod) => {
            const data = extractPriceLabelData(prod, language);
            const count = itemCopies[prod.id] || globalCopies || 1;

            return Array.from({ length: count }).map((_, cIdx) => (
              <div
                key={`${prod.id}-${cIdx}`}
                className="label-page"
              >
                <PriceLabelUnifiedPreview
                  data={data}
                  className="w-[58mm] h-[40mm] max-w-none shadow-none border-0 rounded-none"
                />
              </div>
            ));
          })}
        </div>
      </div>
    </div>

      {/* Bluetooth Discovery & Printer Selection Modal (Section 1 & 4) */}
      {showDiscoveryModal && (
        <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl max-w-sm w-full shadow-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-800/40">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center">
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">Printer tanlash</h3>
                  <p className="text-[11px] text-zinc-500">Bluetooth printerlarni qidirish...</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDiscoveryModal(false)}
                className="p-1.5 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Topilgan qurilmalar:
                </span>
                <button
                  type="button"
                  onClick={handleScanPrinters}
                  disabled={isScanning}
                  className="text-xs font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                  <span>Qidirish</span>
                </button>
              </div>

              {isScanning && (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
                  <Loader2 className="w-7 h-7 animate-spin text-red-600" />
                  <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Bluetooth printerlar qidirilmoqda...
                  </span>
                  <span className="text-[10px] text-zinc-400">XP-365B yoqilganligini tekshiring</span>
                </div>
              )}

              {scanError && !isScanning && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-2xl text-xs text-amber-800 dark:text-amber-300 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Bluetooth aloqa holati:</span>
                  </div>
                  <p className="text-[11px] leading-relaxed opacity-95">{scanError}</p>
                  <div className="pt-1 text-[10px] text-zinc-500 dark:text-zinc-400 border-t border-amber-200/60 dark:border-amber-800/60">
                    💡 Tavsiya: iPhone Settings orqali Bluetooth-ni yoqing va SAHAR.UZ ilovasiga ruxsat bering.
                  </div>
                </div>
              )}

              {!isScanning && discoveredPrinters.length > 0 && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                  {discoveredPrinters.map((dp) => (
                    <button
                      key={dp.id}
                      type="button"
                      onClick={() => handleSelectDiscoveredPrinter(dp)}
                      className="w-full p-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 hover:border-red-500 dark:hover:border-red-500 bg-white dark:bg-zinc-800 hover:bg-red-50/30 dark:hover:bg-red-950/20 text-left flex items-center justify-between transition-all cursor-pointer group shadow-2xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-700 border border-zinc-200 dark:border-zinc-600 flex items-center justify-center text-zinc-700 dark:text-zinc-300 group-hover:text-red-600 group-hover:bg-red-50">
                          <Printer className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                            <span>{dp.name}</span>
                            {dp.isXP365B && (
                              <span className="text-[9px] px-1 rounded bg-red-100 dark:bg-red-900/60 text-red-600 dark:text-red-300 font-bold">
                                Tavsiya
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-zinc-500 flex items-center gap-2 mt-0.5">
                            <span>Xprinter</span>
                            <span>•</span>
                            <span>Bluetooth</span>
                            <span>•</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Yaqin</span>
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-red-600 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  ))}
                </div>
              )}

              {!isScanning && discoveredPrinters.length === 0 && !scanError && (
                <div className="py-8 text-center text-xs text-zinc-500">
                  Printer topilmadi. Qayta qidirib ko‘ring.
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/60 flex justify-end">
              <button
                type="button"
                onClick={() => setShowDiscoveryModal(false)}
                className="px-4 py-2 bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200 rounded-xl text-xs font-bold cursor-pointer"
              >
                Bekor qilish
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
