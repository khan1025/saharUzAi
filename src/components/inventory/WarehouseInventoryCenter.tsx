import React, { useState, useMemo, useEffect } from 'react';
import {
  Package,
  Barcode,
  Camera,
  Calendar,
  AlertTriangle,
  FileText,
  Printer,
  TrendingUp,
  Search,
  Plus,
  Filter,
  CheckCircle2,
  Clock,
  ArrowUpRight,
  ArrowDownLeft,
  DollarSign,
  Layers,
  History,
  Tag,
  Check,
  X,
  ChevronRight,
  Sparkles,
  QrCode,
  Upload,
  RefreshCw,
  ShoppingBag,
  Sliders,
  Maximize2,
  Receipt,
  FileSpreadsheet,
  Edit,
  ShieldCheck,
  FileUp,
  Inbox,
  ArrowRight,
  Eye,
} from 'lucide-react';
import {
  Product,
  ProductBatch,
  InventoryAuditSession,
  InventoryAuditItem,
  PrintJob,
  StockMovement,
  UnitType,
  InboundReceipt,
} from '../../types';
import { db } from '../../services/database';
import { quickAccessService } from '../../services/quickAccessService';
import {
  inventoryService,
  ExpiryTierGroup,
  WarehouseFinancialValuation,
} from '../../services/inventoryManagementService';
import { BarcodeScannerView } from './BarcodeScannerView';
import { PriceLabelModal } from './PriceLabelModal';
import { ProductDetailCardModal } from './ProductDetailCardModal';
import { matchesProductSearch } from '../../utils/productNameNormalizer';
import { ProfessionalInboundModal } from './ProfessionalInboundModal';
import { SmartReceivingWorkspace } from '../warehouse/SmartReceivingWorkspace';
import { haptic } from '../../utils/haptic';

interface WarehouseInventoryCenterProps {
  initialTab?: string;
  onAddToCart?: (product: Product) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type TabType =
  | 'RECEIVING'
  | 'PRODUCTS'
  | 'EXPIRY'
  | 'MOVEMENTS'
  | 'LABELS'
  | 'SMART_RECEIVING'
  | 'NAKLADNOY'
  | 'MANUAL'
  | 'SCANNER'
  | 'INBOUND'
  | 'EXPIRING'
  | 'EXPIRED'
  | 'AUDIT';

export const WarehouseInventoryCenter: React.FC<WarehouseInventoryCenterProps> = ({
  initialTab,
  onAddToCart,
  showToast,
}) => {
  const resolveTab = (tab?: string): TabType => {
    if (!tab || tab.toUpperCase() === 'DASHBOARD' || tab.toUpperCase() === 'INVENTORY' || tab.toUpperCase() === 'PRODUCTS' || tab.toUpperCase() === 'STOCK') {
      return 'PRODUCTS';
    }
    const u = tab.toUpperCase();
    if (u === 'RECEIVING' || u === 'SMART_RECEIVING' || u === 'NAKLADNOY' || u === 'MANUAL' || u === 'SCANNER' || u === 'INBOUND') return 'RECEIVING';
    if (u === 'EXPIRY' || u === 'EXPIRING' || u === 'EXPIRED') return 'EXPIRY';
    if (u === 'MOVEMENTS' || u === 'AUDIT' || u === 'HISTORY') return 'MOVEMENTS';
    if (u === 'LABELS' || u === 'PRICE_LABELS') return 'LABELS';
    return 'PRODUCTS';
  };

  // Section 2 & 6: Default tab is inventory and stock view (Mahsulotlar qoldig‘i)
  const [activeTab, setActiveTab] = useState<TabType>(() => resolveTab(initialTab));
  const [expirySubFilter, setExpirySubFilter] = useState<'ALL' | 'EXPIRING' | 'EXPIRED'>('ALL');
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(resolveTab(initialTab));
    }
  }, [initialTab]);

  // Professional Inbound Intake Modal State
  const [isProfessionalInboundOpen, setIsProfessionalInboundOpen] = useState(false);
  const [professionalInboundMethod, setProfessionalInboundMethod] = useState<'ocr' | 'manual' | 'barcode'>('ocr');
  const [selectedReceiptForView, setSelectedReceiptForView] = useState<InboundReceipt | null>(null);

  // Quick Action Openers
  const openNakladnoyInbound = () => {
    setActiveTab('SMART_RECEIVING');
  };

  const openManualInbound = () => {
    setProfessionalInboundMethod('manual');
    setIsProfessionalInboundOpen(true);
  };

  const openBarcodeInbound = () => {
    setProfessionalInboundMethod('barcode');
    setIsProfessionalInboundOpen(true);
  };

  // Modals
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isPriceLabelModalOpen, setIsPriceLabelModalOpen] = useState(false);

  // Tab 1: Products Filter & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'>('ALL');
  const [sortBy, setSortBy] = useState<'name' | 'stock' | 'price' | 'cost'>('name');

  // Tab 3: Inbound Form State
  const [inboundMode, setInboundMode] = useState<'EXISTING' | 'NEW'>('EXISTING');
  const [inboundProductId, setInboundProductId] = useState('');
  const [inboundBarcode, setInboundBarcode] = useState('');
  const [inboundNameUz, setInboundNameUz] = useState('');
  const [inboundCategoryId, setInboundCategoryId] = useState('');
  const [inboundUnit, setInboundUnit] = useState<UnitType>('dona');
  const [inboundWeight, setInboundWeight] = useState('');
  const [inboundQty, setInboundQty] = useState<number>(10);
  const [inboundCostPrice, setInboundCostPrice] = useState<number | ''>('');
  const [inboundSalePrice, setInboundSalePrice] = useState<number | ''>('');
  const [inboundArrivalDate, setInboundArrivalDate] = useState(new Date().toISOString().slice(0, 10));
  const [inboundManufactureDate, setInboundManufactureDate] = useState('');
  const [inboundExpiryDate, setInboundExpiryDate] = useState(
    new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10)
  );
  const [inboundSupplier, setInboundSupplier] = useState('');

  // Tab 6: Audit (Inventarizatsiya) State
  const [activeSession, setActiveSession] = useState<InventoryAuditSession | null>(null);
  const [auditScope, setAuditScope] = useState<'ALL' | 'CATEGORY' | 'SUPPLIER'>('ALL');
  const [auditFilterCategory, setAuditFilterCategory] = useState('');
  const [isCreatingAuditSession, setIsCreatingAuditSession] = useState(false);
  const [auditSearchQuery, setAuditSearchQuery] = useState('');

  // Nakladnoylar Jurnali State & Filters
  const [isLoadingReceipts, setIsLoadingReceipts] = useState(false);
  const [receiptSearch, setReceiptSearch] = useState('');
  const [receiptTypeFilter, setReceiptTypeFilter] = useState<'ALL' | 'waybill_ocr' | 'manual' | 'barcode'>('ALL');
  const [receiptStatusFilter, setReceiptStatusFilter] = useState<'ALL' | 'CONFIRMED' | 'REVERSED' | 'PENDING'>('ALL');
  const [receiptPage, setReceiptPage] = useState(1);
  const [showAllReceipts, setShowAllReceipts] = useState(false);
  const [selectedReceiptForModal, setSelectedReceiptForModal] = useState<InboundReceipt | null>(null);

  // Authoritative server fetch for inbound receipts
  const fetchServerReceipts = async () => {
    setIsLoadingReceipts(true);
    try {
      const serverReceipts = await quickAccessService.getInboundReceipts();
      if (Array.isArray(serverReceipts) && serverReceipts.length > 0) {
        db.syncInboundReceipts(serverReceipts);
        setRefreshTrigger((prev) => prev + 1);
      }
    } catch (e) {
      console.warn('[WarehouseInventoryCenter] Failed to fetch server receipts:', e);
    } finally {
      setIsLoadingReceipts(false);
    }
  };

  // Subscribe to DB updates & server sync
  useEffect(() => {
    fetchServerReceipts();

    const unsub = db.subscribe(() => {
      setRefreshTrigger((prev) => prev + 1);
    });

    const handleReceiptUpdate = () => {
      fetchServerReceipts();
    };

    window.addEventListener('sahar:inbound-receipts-updated', handleReceiptUpdate);
    window.addEventListener('sahar:inventory-updated', handleReceiptUpdate);
    return () => {
      unsub();
      window.removeEventListener('sahar:inbound-receipts-updated', handleReceiptUpdate);
      window.removeEventListener('sahar:inventory-updated', handleReceiptUpdate);
    };
  }, []);

  const products = useMemo(() => db.getProducts(), [refreshTrigger]);
  const categories = useMemo(() => db.getCategories(), [refreshTrigger]);
  const batches = useMemo(() => db.getProductBatches(), [refreshTrigger]);
  const movements = useMemo(() => db.getStockMovements(), [refreshTrigger]);
  const auditSessions = useMemo(() => db.getInventorySessions(), [refreshTrigger]);
  const printJobs = useMemo(() => db.getPrintJobs(), [refreshTrigger]);
  const receipts = useMemo(() => db.getInboundReceipts(), [refreshTrigger]);

  // Warehouse KPI Financial Valuation
  const kpiValuation: WarehouseFinancialValuation = useMemo(() => {
    return inventoryService.getWarehouseFinancialValuation();
  }, [products, batches]);

  // Expiry Tiers
  const expiryTiers: ExpiryTierGroup[] = useMemo(() => {
    return inventoryService.getExpiryTierGroups();
  }, [batches]);

  const expiredTier = expiryTiers.find((t) => t.tier === 'EXPIRED');
  const expiringSoonBatchesCount = expiryTiers
    .filter((t) => t.tier !== 'HEALTHY' && t.tier !== 'EXPIRED')
    .reduce((sum, t) => sum + t.count, 0);

  const lowStockCount = useMemo(() => {
    return products.filter((p) => {
      const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
      return stock > 0 && stock <= (p.min_stock_level ?? 10);
    }).length;
  }, [products]);

  const outOfStockCount = useMemo(() => {
    return products.filter((p) => (p.stock_quantity ?? p.stockQuantity ?? 0) <= 0).length;
  }, [products]);

  // Sync active audit session
  useEffect(() => {
    const found = auditSessions.find((s) => s.status === 'IN_PROGRESS');
    setActiveSession(found || null);
  }, [auditSessions]);

  // Filtered Products for Tab 1
  const filteredProducts = useMemo(() => {
    return products
      .filter((p) => {
        // Search (Universal Latin & Cyrillic)
        if (searchQuery.trim()) {
          if (!matchesProductSearch(p, searchQuery)) {
            return false;
          }
        }

        // Category
        if (selectedCategory !== 'ALL') {
          if (p.category_id !== selectedCategory && p.categoryId !== selectedCategory) {
            return false;
          }
        }

        // Stock status
        const stock = p.stock_quantity ?? p.stockQuantity ?? 0;
        if (stockFilter === 'IN_STOCK' && stock <= 0) return false;
        if (stockFilter === 'LOW_STOCK' && (stock <= 0 || stock > 10)) return false;
        if (stockFilter === 'OUT_OF_STOCK' && stock > 0) return false;

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name') {
          return (a.name_uz || a.nameUz || '').localeCompare(b.name_uz || b.nameUz || '');
        }
        if (sortBy === 'stock') {
          return (b.stock_quantity ?? b.stockQuantity ?? 0) - (a.stock_quantity ?? a.stockQuantity ?? 0);
        }
        if (sortBy === 'price') {
          return (b.price ?? 0) - (a.price ?? 0);
        }
        if (sortBy === 'cost') {
          return (b.cost_price ?? b.costPrice ?? 0) - (a.cost_price ?? a.costPrice ?? 0);
        }
        return 0;
      });
  }, [products, searchQuery, selectedCategory, stockFilter, sortBy]);

  // Filtered Inbound Receipts for Tab 1 (Journal)
  const filteredReceipts = useMemo(() => {
    return receipts.filter((rc) => {
      if (receiptTypeFilter !== 'ALL' && rc.type !== receiptTypeFilter) return false;
      if (receiptStatusFilter !== 'ALL' && rc.status !== receiptStatusFilter) return false;
      if (receiptSearch.trim()) {
        const q = receiptSearch.toLowerCase().trim();
        const matchInvoice = (rc.invoiceNumber || '').toLowerCase().includes(q);
        const matchNum = (rc.receiptNumber || '').toLowerCase().includes(q);
        const matchSup = (rc.supplier || '').toLowerCase().includes(q);
        const matchDate = (rc.arrivalDate || '').toLowerCase().includes(q);
        const matchItems = (rc.items || []).some(
          (it) => (it.productName || '').toLowerCase().includes(q) || (it.barcode || '').includes(q)
        );
        if (!matchInvoice && !matchNum && !matchSup && !matchDate && !matchItems) return false;
      }
      return true;
    });
  }, [receipts, receiptTypeFilter, receiptStatusFilter, receiptSearch]);

  // Handle Inbound Receipt Submit
  const handleInboundSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (inboundMode === 'EXISTING') {
      if (!inboundProductId) {
        showToast('Iltimos, mahsulotni tanlang', 'error');
        return;
      }
      const product = db.getProductById(inboundProductId);
      if (!product) {
        showToast('Mahsulot topilmadi', 'error');
        return;
      }
      if (inboundQty <= 0) {
        showToast('Miqdor 1 dan katta bo‘lishi shart', 'error');
        return;
      }

      const cost = Number(inboundCostPrice) || product.cost_price || product.costPrice || 0;
      const sale = Number(inboundSalePrice) || product.price || 0;

      // Add batch
      const newBatch = db.addProductBatch({
        batchNumber: `BATCH-${inboundArrivalDate.replace(/-/g, '')}-${Math.floor(
          Math.random() * 90 + 10
        )}`,
        productId: product.id,
        productName: product.name_uz || product.nameUz || '',
        barcode: product.barcode || '',
        quantity: inboundQty,
        remainingQuantity: inboundQty,
        arrivalDate: inboundArrivalDate,
        manufactureDate: inboundManufactureDate || undefined,
        expiryDate: inboundExpiryDate,
        costPrice: cost,
        salePrice: sale,
        branch: 'Bosh do‘kon',
        supplier: inboundSupplier || product.supplier_name,
        createdBy: 'Admin',
        sourceType: 'manual',
        status: 'ACTIVE',
      });

      // Update product stock and prices
      const curStock = product.stock_quantity ?? product.stockQuantity ?? 0;
      const newStock = curStock + inboundQty;
      db.updateProduct(product.id, {
        stock_quantity: newStock,
        stockQuantity: newStock,
        cost_price: cost,
        costPrice: cost,
        price: sale,
        supplier_name: inboundSupplier || product.supplier_name,
        stock_status: 'IN_STOCK',
        inStock: true,
      });

      // StockMovement
      const movement: StockMovement = {
        id: `sm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        product_id: product.id,
        product_name: product.name_uz || product.nameUz || '',
        type: 'PURCHASE_IN',
        quantity: inboundQty,
        cost_price: cost,
        balance_after: newStock,
        reference_id: newBatch.id,
        date: inboundArrivalDate,
        created_by: 'Admin',
        created_at: new Date().toISOString(),
      };
      db.insertStockMovement(movement);

      haptic.notification('success');
      showToast(`Partiya #${newBatch.batchNumber} muvaffaqiyatli kirim qilindi!`, 'success');
      // Reset form
      setInboundQty(10);
      setInboundCostPrice('');
      setInboundSalePrice('');
    } else {
      // NEW PRODUCT REGISTRATION
      if (!inboundNameUz.trim()) {
        showToast('Mahsulot nomini kiriting', 'error');
        return;
      }
      if (!inboundBarcode.trim()) {
        showToast('Shtrix-kodni kiriting', 'error');
        return;
      }
      if (!inboundCostPrice || Number(inboundCostPrice) <= 0) {
        showToast('Kelish narxini kiriting', 'error');
        return;
      }
      if (!inboundSalePrice || Number(inboundSalePrice) <= 0) {
        showToast('Sotish narxini kiriting', 'error');
        return;
      }

      const res = inventoryService.registerProductWithBarcode({
        nameUz: inboundNameUz.trim(),
        barcode: inboundBarcode.trim(),
        categoryId: inboundCategoryId || categories[0]?.id || 'cat-kundalik',
        unit: inboundUnit,
        weightVolume: inboundWeight.trim() || undefined,
        costPrice: Number(inboundCostPrice),
        salePrice: Number(inboundSalePrice),
        initialQuantity: Number(inboundQty) || 0,
        arrivalDate: inboundArrivalDate,
        manufactureDate: inboundManufactureDate || undefined,
        expiryDate: inboundExpiryDate,
        supplier: inboundSupplier.trim() || undefined,
        createdBy: 'Admin',
      });

      if (res.success && res.product) {
        haptic.notification('success');
        showToast(`🎉 "${res.product.name_uz}" yangi mahsulot va partiyasi saqlandi!`, 'success');
        setInboundNameUz('');
        setInboundBarcode('');
        setInboundCostPrice('');
        setInboundSalePrice('');
        setInboundWeight('');
      } else {
        showToast(res.error || 'Xatolik yuz berdi', 'error');
      }
    }
  };

  // Start Audit Session
  const handleStartAuditSession = () => {
    const session = inventoryService.startInventorySession({
      title: `Inventarizatsiya (${new Date().toLocaleDateString('uz-UZ')})`,
      scope: auditScope,
      scopeFilter:
        auditScope === 'CATEGORY' ? { categoryId: auditFilterCategory } : undefined,
      conductedBy: 'Bosh Auditor',
    });

    setActiveSession(session);
    setIsCreatingAuditSession(false);
    haptic.notification('success');
    showToast(`Yangi inventarizatsiya #${session.sessionNumber} boshlandi!`, 'success');
  };

  // Finalize Audit Session
  const handleFinalizeAuditSession = () => {
    if (!activeSession) return;
    if (
      !window.confirm(
        `Inventarizatsiyani yakunlamoqchimisiz? Ombordagi barcha haqiqiy qoldiqlar yangilanadi va buxgalteriyaga kamomad/ortiqcha summalar o‘tkaziladi.`
      )
    ) {
      return;
    }

    const res = inventoryService.finalizeInventorySession(activeSession.id, 'Bosh Auditor');
    if (res.success) {
      haptic.notification('success');
      showToast('Inventarizatsiya muvaffaqiyatli yakunlandi va qoldiqlar muvozanatlashtirildi!', 'success');
      setActiveSession(null);
    } else {
      showToast(res.error || 'Xatolik yuz berdi', 'error');
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* 1. TOP HEADER & PRIMARY INBOUND ACTIONS (SAHAR.UZ OMBOR) */}
      <div className="bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-950 text-white rounded-3xl p-4 sm:p-6 shadow-2xl border border-zinc-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-zinc-800/80 pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-purple-600/20 text-purple-400 border border-purple-500/30 text-[11px] font-black tracking-wider uppercase">
                Sahar.uz • Ombor & Tovar Qabul
              </span>
              <span className="text-[11px] text-zinc-400 font-mono">FEFO/FIFO Real-Time</span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">
                ~90–95% Nakladnoy orqali
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
              <span>SAHAR.UZ OMBOR</span>
            </h1>
            <p className="text-xs text-zinc-400 max-w-xl">
              Asosiy oqim — nakladnoy va sun’iy intellekt OCR orqali tovar qabul qilish, avtomatik zaxira va audit.
            </p>
          </div>

          {/* PRIMARY & SECONDARY ACTION BUTTONS (MOBILE & DESKTOP) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
            {/* 1. NAKLADNOY (PRIMARY, LARGEST BUTTON) */}
            <button
              type="button"
              onClick={() => {
                setActiveTab('NAKLADNOY');
                openNakladnoyInbound();
              }}
              className="py-3 px-5 sm:py-3.5 sm:px-6 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-700 hover:from-purple-500 hover:to-indigo-600 text-white font-black text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-xl shadow-purple-600/30 active:scale-98 transition-all border border-purple-400/30 cursor-pointer"
            >
              <FileSpreadsheet className="w-5 h-5 text-amber-300 shrink-0" />
              <div className="text-left">
                <div className="leading-tight flex items-center gap-1.5">
                  <span>🧾 NAKLADNOY ORQALI KIRITISH</span>
                </div>
                <div className="text-[10px] text-purple-200 font-normal">
                  Rasm / PDF yuklash &bull; AI OCR (Asosiy ~90–95%)
                </div>
              </div>
            </button>

            {/* 2 & 3: QO'LDA KIRITISH & SHTRIX-KOD */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('MANUAL');
                  openManualInbound();
                }}
                className="py-2.5 px-3 rounded-2xl bg-zinc-800/90 hover:bg-emerald-950/60 hover:border-emerald-500/50 text-white text-xs font-bold flex items-center justify-center gap-1.5 border border-zinc-700 active:scale-95 transition-all cursor-pointer"
              >
                <Edit className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="text-left">
                  <div className="font-extrabold leading-tight">✍️ QO‘LDA</div>
                  <div className="text-[9px] text-zinc-400">Bozor / Tarozili</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('SCANNER');
                  openBarcodeInbound();
                }}
                className="py-2.5 px-3 rounded-2xl bg-zinc-800/90 hover:bg-blue-950/60 hover:border-blue-500/50 text-white text-xs font-bold flex items-center justify-center gap-1.5 border border-zinc-700 active:scale-95 transition-all cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-blue-400 shrink-0" />
                <div className="text-left">
                  <div className="font-extrabold leading-tight">📷 SHTRIX-KOD</div>
                  <div className="text-[9px] text-zinc-400">Kamera & Lazer</div>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* 6 Key Financial & Physical Warehouse KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-5">
          {/* Total SKUs */}
          <div className="p-3 bg-zinc-800/60 rounded-2xl border border-zinc-700/60">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">
              Jami Tovar (SKU)
            </span>
            <span className="text-lg sm:text-xl font-black text-white">
              {kpiValuation.totalSkuCount} ta
            </span>
          </div>

          {/* Total Stock Units */}
          <div className="p-3 bg-zinc-800/60 rounded-2xl border border-zinc-700/60">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">
              Ombor Qoldig‘i
            </span>
            <span className="text-lg sm:text-xl font-black text-blue-400">
              {kpiValuation.totalStockUnits.toLocaleString()} dona
            </span>
          </div>

          {/* Total Cost Value */}
          <div className="p-3 bg-zinc-800/60 rounded-2xl border border-zinc-700/60">
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-0.5">
              Tannarx Balansi
            </span>
            <span className="text-base sm:text-lg font-black text-zinc-200">
              {kpiValuation.totalValuationAtCost.toLocaleString()} so‘m
            </span>
          </div>

          {/* Kam Qolgan Zaxira (Pure physical warehouse stock alert) */}
          <div
            onClick={() => {
              setActiveTab('PRODUCTS');
              setStockFilter('LOW_STOCK');
            }}
            className="p-3 bg-rose-950/30 rounded-2xl border border-rose-800/40 cursor-pointer hover:bg-rose-950/50 transition-colors"
          >
            <span className="text-[10px] font-bold text-rose-400 uppercase tracking-wider block mb-0.5">
              ⚠️ Kam Qolgan Zaxira
            </span>
            <div className="flex items-baseline gap-1">
              <span className="text-base sm:text-lg font-black text-rose-400">
                {lowStockCount} ta
              </span>
              <span className="text-[10px] font-bold text-rose-500">
                ({outOfStockCount} tugagan)
              </span>
            </div>
          </div>

          {/* Sroki yaqin xavfi (Next 30 days) */}
          <div
            onClick={() => setActiveTab('EXPIRING')}
            className="p-3 bg-amber-950/30 rounded-2xl border border-amber-800/40 cursor-pointer hover:bg-amber-950/50 transition-colors"
          >
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                ⏳ Sroki Yaqin
              </span>
              <span className="text-[10px] font-extrabold bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded-full">
                {expiringSoonBatchesCount} partiya
              </span>
            </div>
            <span className="text-sm sm:text-base font-black text-amber-300">
              {kpiValuation.expiringCostAtRisk.toLocaleString()} so‘m
            </span>
          </div>

          {/* Sroki o'tgan (Blocked) */}
          <div
            onClick={() => setActiveTab('EXPIRED')}
            className="p-3 bg-red-950/40 rounded-2xl border border-red-800/50 cursor-pointer hover:bg-red-950/60 transition-colors"
          >
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-[10px] font-bold text-red-400 uppercase tracking-wider">
                ☠️ Sroki O‘tgan
              </span>
              <span className="text-[10px] font-extrabold bg-red-600 text-white px-1.5 py-0.2 rounded-full">
                {expiredTier?.count || 0} ta
              </span>
            </div>
            <span className="text-sm sm:text-base font-black text-red-400">
              {kpiValuation.expiredLossValue.toLocaleString()} so‘m
            </span>
          </div>
        </div>
      </div>

      {/* 2. SUB-NAVIGATION TABS (5 core warehouse modules per Section 6) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-zinc-200 dark:border-zinc-800 no-scrollbar">
        {/* TAB 1: TOVAR QABUL QILISH (YAGONA BOSQICHMA-BOSQICH MARKAZ) */}
        <button
          type="button"
          onClick={() => setActiveTab('RECEIVING')}
          className={`min-h-[44px] py-2.5 px-4 rounded-2xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'RECEIVING' || activeTab === 'SMART_RECEIVING' || activeTab === 'NAKLADNOY' || activeTab === 'MANUAL' || activeTab === 'SCANNER' || activeTab === 'INBOUND'
              ? 'bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-700 text-white shadow-md shadow-purple-600/30 font-black'
              : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200'
          }`}
        >
          <Sparkles className="w-4 h-4 text-amber-300" />
          <span>⚡ Tovar qabul qilish</span>
        </button>

        {/* TAB 2: QOLDIQLAR */}
        <button
          type="button"
          onClick={() => setActiveTab('PRODUCTS')}
          className={`min-h-[44px] py-2.5 px-4 rounded-2xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'PRODUCTS'
              ? 'bg-red-600 text-white shadow-md shadow-red-600/25 font-black'
              : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>📦 Qoldiqlar</span>
        </button>

        {/* TAB 3: PARTIYALAR VA YAROQLILIK */}
        <button
          type="button"
          onClick={() => setActiveTab('EXPIRY')}
          className={`min-h-[44px] py-2.5 px-4 rounded-2xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'EXPIRY' || activeTab === 'EXPIRING' || activeTab === 'EXPIRED'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-600/25 font-black'
              : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200'
          }`}
        >
          <Clock className="w-4 h-4 text-amber-300" />
          <span>⏳ Partiyalar va yaroqlilik</span>
          {expiringSoonBatchesCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black">
              {expiringSoonBatchesCount}
            </span>
          )}
          {(expiredTier?.count || 0) > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black">
              {expiredTier?.count}
            </span>
          )}
        </button>

        {/* TAB 4: HARAKATLAR TARIXI */}
        <button
          type="button"
          onClick={() => setActiveTab('MOVEMENTS')}
          className={`min-h-[44px] py-2.5 px-4 rounded-2xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'MOVEMENTS' || activeTab === 'AUDIT'
              ? 'bg-purple-600 text-white shadow-md shadow-purple-600/25 font-black'
              : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200'
          }`}
        >
          <History className="w-4 h-4" />
          <span>📜 Harakatlar tarixi</span>
        </button>

        {/* TAB 5: NARX YORLIQLARI */}
        <button
          type="button"
          onClick={() => setActiveTab('LABELS')}
          className={`min-h-[44px] py-2.5 px-4 rounded-2xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
            activeTab === 'LABELS'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25 font-black'
              : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200'
          }`}
        >
          <Printer className="w-4 h-4" />
          <span>🖨 Narx yorliqlari</span>
        </button>
      </div>

      {/* 3. TAB CONTENT */}

      {/* ============================================================== */}
      {/* TAB 1: TOVAR QABUL QILISH (YAGONA BOSQICHMA-BOSQICH WORKSPACE)  */}
      {/* ============================================================== */}
      {(activeTab === 'RECEIVING' || activeTab === 'SMART_RECEIVING' || activeTab === 'NAKLADNOY' || activeTab === 'MANUAL' || activeTab === 'SCANNER' || activeTab === 'INBOUND') && (
        <div className="animate-fade-in">
          <SmartReceivingWorkspace
            onExit={() => setActiveTab('PRODUCTS')}
            onSuccess={() => {
              setRefreshTrigger((prev) => prev + 1);
            }}
          />
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 1: NAKLADNOY ORQALI KIRITISH (PRIMARY INBOUND FLOW • ~90–95%) */}
      {/* ============================================================== */}
      {activeTab === 'NAKLADNOY' && (
        <div className="space-y-5 animate-fade-in">
          {/* Hero Upload & Action Hub */}
          <div className="bg-gradient-to-br from-purple-900/40 via-zinc-900 to-zinc-950 p-5 sm:p-7 rounded-3xl border border-purple-500/30 shadow-xl space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-400/30 text-[10px] font-black tracking-wider uppercase">
                    Asosiy Kirim Oqimi • 90–95%
                  </span>
                  <span className="text-xs text-zinc-400 font-mono">Gemini AI OCR v2.5</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
                  <span>🧾 Nakladnoy Orqali Tovar Qabul Qilish</span>
                </h3>
                <p className="text-xs text-zinc-300 mt-1 max-w-2xl leading-relaxed">
                  Sahar.uz tovarlarining ~90–95% qismi nakladnoy orqali keladi. Qog‘oz rasm yoki PDF hujjatni yuklang, sun’iy intellekt OCR jadvalni avtomatik taniydi, bazadagi mahsulotlar bilan solishtiradi va zaxirani yangilaydi.
                </p>
              </div>

              {/* Big Direct Modal Opener */}
              <button
                type="button"
                onClick={openNakladnoyInbound}
                className="px-6 py-3.5 bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-700 hover:from-purple-500 hover:to-indigo-600 text-white font-black text-xs sm:text-sm rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-purple-600/30 active:scale-95 transition-all cursor-pointer whitespace-nowrap self-start md:self-auto"
              >
                <FileSpreadsheet className="w-4 h-4 text-amber-300" />
                <span>Qabul Oynasini Ochish &rarr;</span>
              </button>
            </div>

            {/* Upload Zone & Quick Trigger Buttons */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2">
              {/* Option A: Camera Capture */}
              <button
                type="button"
                onClick={openNakladnoyInbound}
                className="p-4 bg-zinc-900/80 hover:bg-purple-950/40 border border-zinc-800 hover:border-purple-500/50 rounded-2xl text-left transition-all group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                  <Camera className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-black text-white mb-0.5">📷 Rasmga Olish</h4>
                <p className="text-[11px] text-zinc-400">
                  Telefon yoki planshet kamerasi orqali qog‘oz nakladnoyni rasmga tushiring.
                </p>
              </button>

              {/* Option B: PDF or Image File Select */}
              <button
                type="button"
                onClick={openNakladnoyInbound}
                className="p-4 bg-zinc-900/80 hover:bg-indigo-950/40 border border-zinc-800 hover:border-indigo-500/50 rounded-2xl text-left transition-all group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                  <FileUp className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-black text-white mb-0.5">📁 PDF / Fayl Tanlash</h4>
                <p className="text-[11px] text-zinc-400">
                  Elektron faktura, skaner qilingan PDF yoki galereyadagi fotosuratni yuklang.
                </p>
              </button>

              {/* Option C: AI Multi-Stage Pipeline Info */}
              <div className="p-4 bg-zinc-900/50 border border-zinc-800/80 rounded-2xl flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-black uppercase mb-1">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Zaxira Xavfsizligi</span>
                  </div>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    OCR o‘qishi bilan stock darhol o‘zgarmaydi. Faqat review &bull; tasdiqlashdan so‘ng OLD + INCOMING = NEW STOCK hisoblanadi.
                  </p>
                </div>
                <div className="text-[10px] text-purple-300 font-mono mt-2 bg-purple-950/50 px-2 py-1 rounded-lg border border-purple-800/40">
                  🛡️ Takroriy nakladnoydan himoyalangan
                </div>
              </div>
            </div>

            {/* 5-Step Process Indicator */}
            <div className="pt-3 border-t border-zinc-800/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
              <span className="font-bold text-zinc-300">5-Bosqichli Qabul Qilish Oqimi:</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-300">1. Yuklash</span>
                <span>&rarr;</span>
                <span className="px-2 py-0.5 rounded-md bg-purple-900/60 text-purple-200">2. AI OCR</span>
                <span>&rarr;</span>
                <span className="px-2 py-0.5 rounded-md bg-indigo-900/60 text-indigo-200">3. DB Matching</span>
                <span>&rarr;</span>
                <span className="px-2 py-0.5 rounded-md bg-amber-900/60 text-amber-200">4. Review</span>
                <span>&rarr;</span>
                <span className="px-2 py-0.5 rounded-md bg-emerald-900/60 text-emerald-200 font-bold">5. Stock Update</span>
              </div>
            </div>
          </div>

          {/* Nakladnoylar Tarixi (Recent Invoices Journal) */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50/50 dark:bg-zinc-800/30">
              <div>
                <h4 className="font-black text-sm sm:text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-purple-600" />
                  <span>Nakladnoylar Jurnali & Qabullar Tarixi ({filteredReceipts.length} / {receipts.length} ta)</span>
                  {isLoadingReceipts && <RefreshCw className="w-3.5 h-3.5 text-purple-600 animate-spin" />}
                </h4>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Doimiy bazada saqlangan barcha tovar kirimlari, ta’minotchilar va partiyalar hisobi
                </p>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={fetchServerReceipts}
                  title="Serverdan barcha nakladnoylarni qayta yuklash"
                  className="px-3 py-1.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingReceipts ? 'animate-spin text-purple-600' : ''}`} />
                  <span>Yangilash</span>
                </button>

                <button
                  type="button"
                  onClick={openNakladnoyInbound}
                  className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Yangi Nakladnoy</span>
                </button>
              </div>
            </div>

            {/* Filter & Search Toolbar */}
            <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/30 dark:bg-zinc-900/50 flex flex-col md:flex-row md:items-center gap-3">
              {/* Search Bar */}
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={receiptSearch}
                  onChange={(e) => setReceiptSearch(e.target.value)}
                  placeholder="Nakladnoy №, ta’minotchi, sana yoki tovar nomi bo‘yicha qidirish..."
                  className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                />
                {receiptSearch && (
                  <button
                    type="button"
                    onClick={() => setReceiptSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Type Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                {(
                  [
                    { id: 'ALL', label: 'Barchasi' },
                    { id: 'waybill_ocr', label: '🧾 AI Nakladnoy' },
                    { id: 'manual', label: '✍️ Qo‘lda' },
                    { id: 'barcode', label: '📷 Shtrix-kod' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setReceiptTypeFilter(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      receiptTypeFilter === t.id
                        ? 'bg-purple-600 text-white'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'ALL', label: 'Barcha holat' },
                    { id: 'CONFIRMED', label: '🟢 Qabul qilingan' },
                    { id: 'REVERSED', label: '🔴 Bekor qilingan' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setReceiptStatusFilter(st.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                      receiptStatusFilter === st.id
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick KPI summary row */}
            {filteredReceipts.length > 0 && (
              <div className="px-4 py-2 bg-purple-50/50 dark:bg-purple-950/20 border-b border-purple-100 dark:border-purple-900/30 flex items-center justify-between text-xs text-purple-900 dark:text-purple-300">
                <span className="font-bold">
                  Topildi: <b className="font-mono">{filteredReceipts.length}</b> ta nakladnoy
                </span>
                <span className="font-bold">
                  Jami summa:{' '}
                  <b className="font-mono text-purple-700 dark:text-purple-300">
                    {filteredReceipts.reduce((sum, r) => sum + (r.totalCostAmount || 0), 0).toLocaleString()} so‘m
                  </b>
                </span>
              </div>
            )}

            {receipts.length === 0 ? (
              <div className="p-12 text-center text-zinc-400">
                <FileSpreadsheet className="w-10 h-10 mx-auto mb-2 text-zinc-300 dark:text-zinc-700" />
                <p className="text-xs font-bold">Hozircha qabul qilingan nakladnoylar mavjud emas.</p>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Yuqoridagi «Nakladnoy Orqali Kiritish» tugmasini bosib birinchi hujjatni yuklang.
                </p>
              </div>
            ) : filteredReceipts.length === 0 ? (
              <div className="p-10 text-center text-zinc-400">
                <Search className="w-8 h-8 mx-auto mb-2 text-zinc-300 dark:text-zinc-700" />
                <p className="text-xs font-bold">Qidiruv yoki filtr bo‘yicha hech qanday nakladnoy topilmadi.</p>
                <button
                  type="button"
                  onClick={() => {
                    setReceiptSearch('');
                    setReceiptTypeFilter('ALL');
                    setReceiptStatusFilter('ALL');
                  }}
                  className="mt-2 text-xs font-bold text-purple-600 hover:underline cursor-pointer"
                >
                  Filtrlarni tozalash
                </button>
              </div>
            ) : (
              <div>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 overflow-x-auto">
                  {(showAllReceipts ? filteredReceipts : filteredReceipts.slice(0, 25)).map((rc) => {
                    const isReversed = rc.status === 'REVERSED';
                    return (
                      <div
                        key={rc.id}
                        className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-50/80 dark:hover:bg-zinc-800/50 transition-colors ${
                          isReversed ? 'opacity-70 bg-red-50/30 dark:bg-red-950/20' : ''
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-black text-xs text-zinc-900 dark:text-zinc-100">
                              {rc.invoiceNumber ? `Nakladnoy № ${rc.invoiceNumber}` : rc.receiptNumber}
                            </span>

                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                                rc.type === 'waybill_ocr'
                                  ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                                  : rc.type === 'manual'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                              }`}
                            >
                              {rc.type === 'waybill_ocr' ? '🧾 AI Nakladnoy' : rc.type === 'manual' ? '✍️ Qo‘lda' : '📷 Shtrix-kod'}
                            </span>

                            {/* Status Badge (Requirement 8) */}
                            {isReversed ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 border border-red-200 dark:border-red-900">
                                🔴 Bekor qilindi
                              </span>
                            ) : rc.status === 'CONFIRMED' ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                                🟢 Qabul qilindi
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                                🟡 Tekshirilmoqda
                              </span>
                            )}

                            {rc.paymentStatus && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                                {rc.paymentStatus === 'PAID' ? 'To‘langan' : (rc.paymentStatus as any) === 'PARTIAL' || rc.paymentStatus === 'PARTIALLY_PAID' ? 'Qisman' : 'Qarz'}
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-zinc-600 dark:text-zinc-400">
                            <b>Ta’minotchi:</b> {rc.supplier || 'Noma’lum'} &bull; <b>Sana:</b> {rc.arrivalDate} &bull;{' '}
                            <b>Qabul qildi:</b> {rc.createdBy || 'Admin'} &bull; <b>Filial:</b> {rc.branch}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 pt-2 sm:pt-0 border-zinc-100 dark:border-zinc-800">
                          <div className="text-right">
                            <div className="font-mono font-black text-sm text-zinc-950 dark:text-white">
                              {(rc.totalCostAmount || 0).toLocaleString()} so‘m
                            </div>
                            <div className="text-[11px] text-zinc-500 font-mono">
                              {rc.items?.length || 0} xil tovar &bull; {rc.totalItemsCount || 0} dona
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedReceiptForModal(rc)}
                              className="px-3 py-1.5 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-900/40 text-purple-700 dark:text-purple-300 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Tafsilot</span>
                            </button>

                            <button
                              type="button"
                              onClick={openNakladnoyInbound}
                              className="px-2.5 py-1.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                              title="To‘liq boshqarish oynasini ochish"
                            >
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Show All / Collapse Toggle */}
                {filteredReceipts.length > 25 && (
                  <div className="p-3 text-center border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50">
                    <button
                      type="button"
                      onClick={() => setShowAllReceipts((prev) => !prev)}
                      className="px-4 py-1.5 text-xs font-bold text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/50 rounded-xl cursor-pointer transition-colors"
                    >
                      {showAllReceipts
                        ? `Qisqartirish (25 tasini ko‘rsatish)`
                        : `Barchasini ko‘rsatish (Jami ${filteredReceipts.length} ta nakladnoy) ↓`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: QO'LDA KIRITISH (SECONDARY FLOW)                        */}
      {/* ============================================================== */}
      {activeTab === 'MANUAL' && (
        <div className="space-y-5 animate-fade-in">
          {/* Header Card */}
          <div className="bg-gradient-to-br from-emerald-900/40 via-zinc-900 to-zinc-950 p-5 sm:p-7 rounded-3xl border border-emerald-500/30 shadow-xl space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-black tracking-wider uppercase">
                    Ikkinchi Daraja • Secondary Flow
                  </span>
                  <span className="text-xs text-zinc-400 font-mono">kg / g / dona / ml / l</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
                  <span>✍️ Qo‘lda Tovar Qabul Qilish</span>
                </h3>
                <p className="text-xs text-zinc-300 mt-1 max-w-2xl leading-relaxed">
                  Bozordan yoki nakladnoysiz keladigan mahsulotlar uchun: Kartoshka, piyoz, pomidor, meva-sabzavotlar va tarozili tovarlarni bir zumda kiritish.
                </p>
              </div>

              <button
                type="button"
                onClick={openManualInbound}
                className="px-6 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 active:scale-95 transition-all cursor-pointer whitespace-nowrap self-start md:self-auto"
              >
                <Plus className="w-4 h-4" />
                <span>To‘liq Qo‘lda Kiritish Oynasi &rarr;</span>
              </button>
            </div>

            {/* Requirement 6: Tezkor Bozorbop Mahsulotlar (Kartoshka, Piyoz, Pomidor, Bodring, Sabzi, Bolgar, Meva, Ko'kat) */}
            <div className="p-4 bg-zinc-900/70 border border-zinc-800 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-zinc-200 uppercase tracking-wider flex items-center gap-1.5">
                  <span>⚡ Bir Bosishda Qo‘shiladigan Bozorbop Tovar Namunasi:</span>
                </span>
                <span className="text-[10px] text-emerald-400 font-mono">Formula: Miqdor × Tannarx = Jami</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { name: 'Kartoshka', emoji: '🥔', unit: 'kg', qty: 1.5, cost: 6000, total: 9000 },
                  { name: 'Piyoz', emoji: '🧅', unit: 'kg', qty: 1.0, cost: 3500, total: 3500 },
                  { name: 'Pomidor', emoji: '🍅', unit: 'kg', qty: 1.0, cost: 12000, total: 12000 },
                  { name: 'Bodring', emoji: '🥒', unit: 'kg', qty: 1.0, cost: 9000, total: 9000 },
                  { name: 'Sabzi', emoji: '🥕', unit: 'kg', qty: 1.0, cost: 4500, total: 4500 },
                  { name: 'Bolgar', emoji: '🫑', unit: 'kg', qty: 1.0, cost: 15000, total: 15000 },
                  { name: 'Meva (Olma)', emoji: '🍎', unit: 'kg', qty: 1.0, cost: 14000, total: 14000 },
                  { name: 'Ko‘kat', emoji: '🌿', unit: 'dona', qty: 2.0, cost: 2000, total: 4000 },
                ].map((item) => (
                  <div
                    key={item.name}
                    onClick={openManualInbound}
                    className="p-2.5 bg-zinc-800/80 hover:bg-emerald-950/40 border border-zinc-700/80 hover:border-emerald-500/40 rounded-xl transition-all cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-base">{item.emoji}</span>
                      <div>
                        <div className="text-xs font-bold text-white">{item.name}</div>
                        <div className="text-[10px] text-zinc-400">
                          {item.qty} {item.unit} &bull; {item.cost.toLocaleString()} so‘m/{item.unit}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-emerald-400">
                      ={item.total.toLocaleString()} so‘m
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Actions Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
              <div className="text-zinc-400 text-[11px]">
                Qo‘llab-quvvatlanadigan birliklar: <b className="text-zinc-200">kg, g, dona, ml, litr, qop, quti</b>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('INBOUND')}
                className="text-xs font-bold text-zinc-300 hover:text-white flex items-center gap-1 underline cursor-pointer"
              >
                <span>Yoki bitta tovar formasiga o‘tish &rarr;</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: MAHSULOTLAR & ZAXIRA */}
      {activeTab === 'PRODUCTS' && (
        <div className="space-y-4 animate-fade-in">
          {/* Search, Filter and Sort Bar */}
          <div className="bg-white dark:bg-zinc-900 p-4 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Mahsulot nomi, shtrix-kod yoki SKU bo‘yicha qidirish..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl pl-10 pr-4 py-2.5 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              {/* Category Filter */}
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3 py-2.5 text-xs font-medium text-zinc-800 dark:text-zinc-200"
              >
                <option value="ALL">Barcha Kategoriyalar</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameUz || c.name_uz}
                  </option>
                ))}
              </select>

              {/* Stock Filter */}
              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as any)}
                className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3 py-2.5 text-xs font-medium text-zinc-800 dark:text-zinc-200"
              >
                <option value="ALL">Barcha Qoldiqlar</option>
                <option value="IN_STOCK">Mavjud (In stock)</option>
                <option value="LOW_STOCK">Kam qolgan (≤ 10)</option>
                <option value="OUT_OF_STOCK">Tugagan (0 dona)</option>
              </select>

              {/* Sort By */}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-2xl px-3 py-2.5 text-xs font-medium text-zinc-800 dark:text-zinc-200"
              >
                <option value="name">Nomi bo‘yicha</option>
                <option value="stock">Qoldiq ko‘pdan kamga</option>
                <option value="price">Sotish narxi</option>
                <option value="cost">Kelish narxi (Tannarx)</option>
              </select>
            </div>
          </div>

          {/* Product Items Table / Cards */}
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-800/30">
              <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                Topilgan mahsulotlar: {filteredProducts.length} ta
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('INBOUND')}
                className="text-xs font-bold text-red-600 flex items-center gap-1 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yangi mahsulot qo‘shish</span>
              </button>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {filteredProducts.map((product) => {
                const cost = product.cost_price ?? product.costPrice ?? 0;
                const sale = product.price ?? 0;
                const margin = Math.max(0, sale - cost);
                const stock = product.stock_quantity ?? product.stockQuantity ?? 0;
                const barcode = product.barcode || product.sku || '—';

                return (
                  <div
                    key={product.id}
                    className="p-4 hover:bg-zinc-50/80 dark:hover:bg-zinc-800/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    {/* Product Basic Info */}
                    <div
                      onClick={() => {
                        setSelectedProduct(product);
                        setIsDetailModalOpen(true);
                      }}
                      className="cursor-pointer flex-1"
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 hover:text-red-600 dark:hover:text-red-400 transition-colors">
                          {product.name_uz || product.nameUz}
                        </h4>
                        {(product.weight_volume || product.weightVolume) && (
                          <span className="text-xs font-semibold text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-md">
                            {product.weight_volume || product.weightVolume}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-zinc-500 font-medium">
                        <span className="font-mono bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded text-[11px]">
                          {barcode}
                        </span>
                        <span>•</span>
                        <span>{product.categorySlug || 'Umumiy'}</span>
                        <span>•</span>
                        <span>
                          Tannarx: {cost.toLocaleString()} so‘m
                        </span>
                      </div>
                    </div>

                    {/* Pricing, Margin & Stock Badge */}
                    <div className="flex items-center justify-between sm:justify-end gap-4 border-t sm:border-t-0 pt-2 sm:pt-0 border-zinc-100 dark:border-zinc-800">
                      <div className="text-right">
                        <div className="font-black text-sm text-zinc-950 dark:text-white">
                          {sale.toLocaleString()} so‘m
                        </div>
                        <div className="text-[11px] font-bold text-emerald-600">
                          + {margin.toLocaleString()} so‘m marja
                        </div>
                      </div>

                      <div className="text-right">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-xl text-xs font-black ${
                            stock <= 0
                              ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                              : stock <= 10
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                          }`}
                        >
                          {stock} {product.unit || 'dona'}
                        </span>
                        {(product.bonus_stock_quantity || 0) > 0 && (
                          <div className="text-[10px] font-mono font-bold text-purple-700 dark:text-purple-300 mt-0.5 whitespace-nowrap">
                            Stock: {stock} | Paid: {Math.max(0, stock - (product.bonus_stock_quantity || 0))} | Bonus: +{product.bonus_stock_quantity}
                          </div>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProduct(product);
                            setIsPriceLabelModalOpen(true);
                          }}
                          className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-red-600 flex items-center justify-center transition-colors"
                          title="Narx yorlig‘i chop etish"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProduct(product);
                            setIsDetailModalOpen(true);
                          }}
                          className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center transition-colors"
                          title="Batafsil karta"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SKANERLASH (BARCODE SCANNER VIEW) */}
      {activeTab === 'SCANNER' && (
        <div className="max-w-2xl mx-auto animate-fade-in">
          <BarcodeScannerView
            onAddToCart={onAddToCart}
            showToast={showToast}
            onProductCreated={(prod) => {
              setSelectedProduct(prod);
            }}
          />
        </div>
      )}

      {/* TAB 3: TOVAR KIRIMI & SROK (INBOUND RECEIPT & BATCHES) */}
      {activeTab === 'INBOUND' && (
        <div className="max-w-3xl mx-auto bg-white dark:bg-zinc-900 p-5 sm:p-6 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-lg space-y-5 animate-fade-in">
          <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-4">
            <div>
              <h3 className="font-extrabold text-lg text-zinc-900 dark:text-zinc-100">
                Tovar Kirimi & Partiya (Srok) Qayd Etish
              </h3>
              <p className="text-xs text-zinc-500">
                Har bir partiyani tannarx, yaroqlilik muddati va yetkazib beruvchi bilan qabul qilish
              </p>
            </div>

            {/* Mode Switcher */}
            <div className="flex bg-zinc-100 dark:bg-zinc-800 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setInboundMode('EXISTING')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  inboundMode === 'EXISTING'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500'
                }`}
              >
                Mavjud Tovar
              </button>
              <button
                type="button"
                onClick={() => setInboundMode('NEW')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  inboundMode === 'NEW'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500'
                }`}
              >
                Yangi Tovar
              </button>
            </div>
          </div>

          <form onSubmit={handleInboundSubmit} className="space-y-4 text-xs">
            {/* Existing Product Select */}
            {inboundMode === 'EXISTING' ? (
              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Mahsulotni Tanlang *
                </label>
                <select
                  required
                  value={inboundProductId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setInboundProductId(id);
                    const prod = products.find((p) => p.id === id);
                    if (prod) {
                      setInboundCostPrice(prod.cost_price || prod.costPrice || '');
                      setInboundSalePrice(prod.price || '');
                      setInboundSupplier(prod.supplier_name || '');
                    }
                  }}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                >
                  <option value="">-- Mahsulotni tanlang --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name_uz || p.nameUz} (Hozirgi qoldiq: {p.stock_quantity || 0})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              /* New Product Registration Fields */
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                      Mahsulot Nomi *
                    </label>
                    <input
                      type="text"
                      required
                      value={inboundNameUz}
                      onChange={(e) => setInboundNameUz(e.target.value)}
                      placeholder="Masalan: Ramen sho‘rva 120g"
                      className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                      Shtrix-kodi *
                    </label>
                    <input
                      type="text"
                      required
                      value={inboundBarcode}
                      onChange={(e) => setInboundBarcode(e.target.value)}
                      placeholder="Masalan: 478001234567"
                      className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                      Kategoriya
                    </label>
                    <select
                      value={inboundCategoryId}
                      onChange={(e) => setInboundCategoryId(e.target.value)}
                      className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nameUz || c.name_uz}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                      Gramm / ml / kg
                    </label>
                    <input
                      type="text"
                      value={inboundWeight}
                      onChange={(e) => setInboundWeight(e.target.value)}
                      placeholder="120 g, 0.5 L"
                      className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                      Birligi
                    </label>
                    <select
                      value={inboundUnit}
                      onChange={(e) => setInboundUnit(e.target.value as any)}
                      className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                    >
                      <option value="dona">Dona</option>
                      <option value="kg">Kilogramm (kg)</option>
                      <option value="blok">Blok</option>
                      <option value="qop">Qop</option>
                      <option value="pachka">Pachka</option>
                      <option value="litr">Litr</option>
                      <option value="qadoq">Qadoq</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Inbound Quantity, Cost Price & Sale Price */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Kirim Miqdori *
                </label>
                <input
                  type="number"
                  required
                  step="any"
                  min="0.001"
                  value={inboundQty}
                  onChange={(e) => setInboundQty(Math.max(0.001, parseFloat(e.target.value) || 0))}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 font-bold text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Kelish Narxi (Tannarx) *
                </label>
                <input
                  type="number"
                  required
                  placeholder="so‘m"
                  value={inboundCostPrice}
                  onChange={(e) =>
                    setInboundCostPrice(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 font-bold text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Sotish Narxi *
                </label>
                <input
                  type="number"
                  required
                  placeholder="so‘m"
                  value={inboundSalePrice}
                  onChange={(e) =>
                    setInboundSalePrice(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 font-bold text-red-600 dark:text-red-400"
                />
              </div>
            </div>

            {/* Dates: Arrival, Manufacture, Expiry */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Kirim Sanasi
                </label>
                <input
                  type="date"
                  value={inboundArrivalDate}
                  onChange={(e) => setInboundArrivalDate(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Ishlab Chiqarilgan Sana
                </label>
                <input
                  type="date"
                  value={inboundManufactureDate}
                  onChange={(e) => setInboundManufactureDate(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Yaroqlilik Muddati (Srok) *
                </label>
                <input
                  type="date"
                  required
                  value={inboundExpiryDate}
                  onChange={(e) => setInboundExpiryDate(e.target.value)}
                  className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 font-bold text-zinc-900 dark:text-zinc-100 focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>

            {/* Supplier */}
            <div>
              <label className="font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                Yetkazib Beruvchi (Supplier / Firma)
              </label>
              <input
                type="text"
                value={inboundSupplier}
                onChange={(e) => setInboundSupplier(e.target.value)}
                placeholder="Masalan: Savdogar Fayz MCHJ"
                className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-zinc-900 dark:text-zinc-100"
              />
            </div>

            {/* Submit Button */}
            <div className="pt-3">
              <button
                type="submit"
                className="w-full py-3.5 bg-red-600 hover:bg-red-700 text-white rounded-2xl text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-red-600/30 active:scale-95 transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>Kirimni Tasdiqlash & Buxgalteriyaga Kiritish</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: PARTIYALAR VA YAROQLILIK (FEFO & SPISANIE)             */}
      {/* ============================================================== */}
      {(activeTab === 'EXPIRY' || activeTab === 'EXPIRING' || activeTab === 'EXPIRED') && (
        <div className="space-y-5 animate-fade-in">
          {/* Sub-filter selector */}
          <div className="flex items-center gap-2 p-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-2xl w-fit">
            <button
              type="button"
              onClick={() => setExpirySubFilter('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                expirySubFilter === 'ALL'
                  ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <span>Barcha partiyalar</span>
            </button>
            <button
              type="button"
              onClick={() => setExpirySubFilter('EXPIRING')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                expirySubFilter === 'EXPIRING'
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-amber-500'
              }`}
            >
              <span>⏳ Sroki yaqin (FEFO)</span>
              {expiringSoonBatchesCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white text-amber-900 text-[10px] font-black">
                  {expiringSoonBatchesCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setExpirySubFilter('EXPIRED')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                expirySubFilter === 'EXPIRED'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-red-500'
              }`}
            >
              <span>🚨 Sroki o‘tgan</span>
              {(expiredTier?.count || 0) > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white text-red-900 text-[10px] font-black">
                  {expiredTier?.count}
                </span>
              )}
            </button>
          </div>

          {(expirySubFilter === 'ALL' || expirySubFilter === 'EXPIRING') && (
            <div className="space-y-4">
              <div className="p-4 bg-amber-50 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-800 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-base text-amber-900 dark:text-amber-200">
                    ⏳ Yaroqlilik Muddati Yaqinlashayotgan Partiyalar (FEFO)
                  </h3>
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    Ushbu mahsulotlarni zudlik bilan oldingi qatorga chiqarish yoki aksiya bilan sotish tavsiya etiladi
                  </p>
                </div>
                <span className="text-sm font-black text-amber-900 dark:text-amber-200 bg-amber-200 dark:bg-amber-900/50 px-3 py-1.5 rounded-xl shrink-0">
                  Xavf: {kpiValuation.expiringCostAtRisk.toLocaleString()} so‘m
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {expiryTiers
                  .filter((t) => t.tier !== 'HEALTHY' && t.tier !== 'EXPIRED')
                  .map((group) => (
                    <div
                      key={group.tier}
                      className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 p-4 shadow-sm space-y-3"
                    >
                      <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-2.5">
                        <span className={`px-2.5 py-1 rounded-xl text-xs font-black ${group.badgeClass}`}>
                          {group.labelUz}
                        </span>
                        <span className="text-xs font-bold text-zinc-500">
                          {group.count} partiya ({group.totalQuantity} dona)
                        </span>
                      </div>

                      {group.batches.length === 0 ? (
                        <div className="py-6 text-center text-zinc-400 text-xs">
                          Ushbu toifada hozircha mahsulot yo‘q ✅
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                          {group.batches.map((b) => (
                            <div
                              key={b.id}
                              className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2"
                            >
                              <div>
                                <h5 className="font-bold text-xs text-zinc-900 dark:text-zinc-100">
                                  {b.productName}
                                </h5>
                                <div className="text-[11px] text-zinc-500 flex items-center gap-2">
                                  <span>#{b.batchNumber}</span>
                                  <span>•</span>
                                  <span>Srok: {b.expiryDate}</span>
                                </div>
                              </div>

                              <div className="text-right">
                                <span className="font-extrabold text-xs text-zinc-900 dark:text-zinc-100 block">
                                  {b.remainingQuantity} dona
                                </span>
                                <span className="text-[10px] text-zinc-500">
                                  {(b.remainingQuantity * b.costPrice).toLocaleString()} so‘m
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          )}

          {(expirySubFilter === 'ALL' || expirySubFilter === 'EXPIRED') && (
            <div className="space-y-4 pt-2">
              <div className="p-4 bg-red-50 dark:bg-red-950/20 border border-red-300 dark:border-red-800 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-base text-red-900 dark:text-red-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-5 h-5 text-red-600" />
                    <span>☠️ Sroki O‘tgan Mahsulotlar (Sotuvga Bloklangan)</span>
                  </h3>
                  <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">
                    Ushbu tovarlarni sotish qat’iyan man etiladi. Hisobdan chiqarish (spisanie) yoki yetkazib beruvchiga qaytarish talab etiladi.
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-red-600 block">Jami zarar:</span>
                  <span className="text-lg font-black text-red-700 dark:text-red-400">
                    {kpiValuation.expiredLossValue.toLocaleString()} so‘m
                  </span>
                </div>
              </div>

              <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {expiredTier?.batches.length === 0 ? (
                    <div className="p-8 text-center text-zinc-400 text-xs">
                      🎉 Ajoyib! Hozirda sroki o‘tgan hech qanday mahsulot mavjud emas.
                    </div>
                  ) : (
                    expiredTier?.batches.map((batch) => (
                      <div
                        key={batch.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-red-50/30 dark:bg-red-950/10"
                      >
                        <div>
                          <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100">
                            {batch.productName}
                          </h4>
                          <div className="flex items-center gap-3 text-xs text-zinc-500 mt-0.5">
                            <span className="font-mono">#{batch.batchNumber}</span>
                            <span>•</span>
                            <span className="text-red-600 font-bold">
                              Muddati o‘tgan: {batch.expiryDate}
                            </span>
                            <span>•</span>
                            <span>Tannarx: {batch.costPrice.toLocaleString()} so‘m</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 self-end sm:self-center">
                          <span className="text-xs font-bold text-red-600">
                            {batch.remainingQuantity} dona ({((batch.remainingQuantity || 0) * batch.costPrice).toLocaleString()} so‘m)
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              db.updateProductBatch(batch.id, { remainingQuantity: 0 });
                              db.insertStockMovement({
                                id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                product_id: batch.productId,
                                product_name: batch.productName,
                                type: 'DAMAGE_LOSS',
                                quantity: -(batch.remainingQuantity || 0),
                                cost_price: batch.costPrice,
                                balance_after: 0,
                                date: new Date().toISOString(),
                                created_at: new Date().toISOString(),
                              });
                              showToast(`${batch.productName} hisobdan chiqarildi (spisanie)`, 'info');
                              setRefreshTrigger((prev) => prev + 1);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-md shadow-red-600/20 active:scale-95 transition-all cursor-pointer"
                          >
                            Hisobdan chiqarish
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      {/* TAB 4: HARAKATLAR TARIXI & INVENTARIZATSIYA */}
      {(activeTab === 'MOVEMENTS' || activeTab === 'AUDIT') && (
        <div className="space-y-5 animate-fade-in">
          {/* Active Session OR Start New Session */}
          {activeSession ? (
            /* Active Audit Session Workbench */
            <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-xl overflow-hidden space-y-4 p-5">
              {/* Session Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="font-mono text-xs font-bold text-emerald-600">
                      FAOL INVENTARIZATSIYA #{activeSession.sessionNumber}
                    </span>
                  </div>
                  <h3 className="font-extrabold text-lg text-zinc-900 dark:text-zinc-100">
                    {activeSession.title}
                  </h3>
                  <span className="text-xs text-zinc-500">
                    Auditor: {activeSession.conductedBy} • Boshlangan: {activeSession.startedAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>

                {/* Finalize Button */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleFinalizeAuditSession}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-lg shadow-emerald-600/30"
                  >
                    <Check className="w-4 h-4" />
                    <span>Inventarizatsiyani Yakunlash</span>
                  </button>
                </div>
              </div>

              {/* Live Audit Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-800">
                  <span className="text-[10px] font-bold text-zinc-500 uppercase block mb-0.5">
                    Nazariy Miqdor
                  </span>
                  <span className="text-base font-extrabold text-zinc-900 dark:text-zinc-100">
                    {activeSession.theoreticalTotalQty} dona
                  </span>
                </div>

                <div className="p-3 bg-blue-50 dark:bg-blue-950/20 rounded-2xl border border-blue-200 dark:border-blue-800/40">
                  <span className="text-[10px] font-bold text-blue-600 uppercase block mb-0.5">
                    Haqiqiy Sanalgan
                  </span>
                  <span className="text-base font-extrabold text-blue-600">
                    {activeSession.actualTotalQty} dona
                  </span>
                </div>

                <div className="p-3 bg-red-50 dark:bg-red-950/20 rounded-2xl border border-red-200 dark:border-red-800/40">
                  <span className="text-[10px] font-bold text-red-600 uppercase block mb-0.5">
                    Kamomad (Zarar)
                  </span>
                  <span className="text-base font-extrabold text-red-600">
                    {activeSession.shortageTotalCost.toLocaleString()} so‘m
                  </span>
                </div>

                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-200 dark:border-emerald-800/40">
                  <span className="text-[10px] font-bold text-emerald-600 uppercase block mb-0.5">
                    Ortiqcha Tovar
                  </span>
                  <span className="text-base font-extrabold text-emerald-600">
                    {activeSession.surplusTotalCost.toLocaleString()} so‘m
                  </span>
                </div>
              </div>

              {/* Items Table in Active Session */}
              <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
                <div className="p-3 bg-zinc-50 dark:bg-zinc-800/40 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                    Tovarlar Ro‘yxati ({activeSession.items.length} ta)
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('SCANNER')}
                    className="px-2.5 py-1 bg-red-600 text-white rounded-xl text-xs font-bold flex items-center gap-1"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Skaner orqali sanash</span>
                  </button>
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
                  {activeSession.items.map((item) => {
                    const isShortage = item.discrepancyQty < 0;
                    const isSurplus = item.discrepancyQty > 0;

                    return (
                      <div
                        key={item.productId}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30"
                      >
                        <div>
                          <h5 className="font-extrabold text-xs text-zinc-900 dark:text-zinc-100">
                            {item.productName}
                          </h5>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            {item.barcode || item.productId}
                          </div>
                        </div>

                        {/* Counts & Discrepancy */}
                        <div className="flex items-center gap-4">
                          <div className="text-center text-xs">
                            <span className="text-[10px] text-zinc-500 block">Nazariy</span>
                            <span className="font-bold text-zinc-700 dark:text-zinc-300">
                              {item.theoreticalQty}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                inventoryService.updateSessionItemCount(
                                  activeSession.id,
                                  item.productId,
                                  Math.max(0, item.actualQty - 1)
                                )
                              }
                              className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 font-bold text-sm flex items-center justify-center"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              value={item.actualQty}
                              onChange={(e) =>
                                inventoryService.updateSessionItemCount(
                                  activeSession.id,
                                  item.productId,
                                  Math.max(0, parseInt(e.target.value, 10) || 0)
                                )
                              }
                              className="w-14 text-center bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg py-1 text-xs font-bold text-zinc-900 dark:text-zinc-100"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                inventoryService.updateSessionItemCount(
                                  activeSession.id,
                                  item.productId,
                                  item.actualQty + 1
                                )
                              }
                              className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 font-bold text-sm flex items-center justify-center"
                            >
                              +
                            </button>
                          </div>

                          {/* Farq (Discrepancy) */}
                          <div className="w-24 text-right">
                            <span
                              className={`text-xs font-extrabold ${
                                isShortage
                                  ? 'text-red-600'
                                  : isSurplus
                                  ? 'text-emerald-600'
                                  : 'text-zinc-500'
                              }`}
                            >
                              {item.discrepancyQty > 0 ? `+${item.discrepancyQty}` : item.discrepancyQty}{' '}
                              dona
                            </span>
                            <div className="text-[10px] text-zinc-400">
                              {Math.abs(item.discrepancyCost).toLocaleString()} so‘m
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* Start New Audit Session View */
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-4 text-center max-w-xl mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-red-600/10 dark:bg-red-600/20 text-red-600 flex items-center justify-center mx-auto">
                <FileText className="w-6 h-6" />
              </div>
              <h3 className="font-extrabold text-lg text-zinc-900 dark:text-zinc-100">
                Yangi Inventarizatsiya (Audit) O‘tkazish
              </h3>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Barcha yoki alohida kategoriyadagi tovarlarning nazariy qoldig‘ini suratga olib, haqiqiy
                qoldiq bilan solishtirish, kamomad va ortiqchalarni aniqlash.
              </p>

              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={handleStartAuditSession}
                  className="px-6 py-3 bg-red-600 hover:bg-red-700 text-white rounded-2xl text-xs font-black shadow-lg shadow-red-600/30 active:scale-95 transition-all"
                >
                  🚀 Boshlash (Barcha Tovarlar Nazorati)
                </button>
              </div>
            </div>
          )}

          {/* Past Audit History */}
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-3">
            <h4 className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
              O‘tkazilgan Inventarizatsiyalar Tarixi
            </h4>

            {auditSessions.length === 0 ? (
              <div className="py-6 text-center text-zinc-400 text-xs">
                Hali hech qanday inventarizatsiya o‘tkazilmagan.
              </div>
            ) : (
              <div className="space-y-2">
                {auditSessions.map((session) => (
                  <div
                    key={session.id}
                    className="p-3.5 bg-zinc-50 dark:bg-zinc-800/40 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-mono font-bold text-xs text-zinc-900 dark:text-zinc-100">
                          #{session.sessionNumber}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                            session.status === 'COMPLETED'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                        >
                          {session.status === 'COMPLETED' ? 'Yakunlangan' : 'Jarayonda'}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500">
                        {session.title} • {session.startedAt.slice(0, 10)}
                      </div>
                    </div>

                    <div className="text-right text-xs">
                      <div className="font-bold text-red-600">
                        Kamomad: {session.shortageTotalCost.toLocaleString()} so‘m
                      </div>
                      <div className="text-emerald-600 font-bold">
                        Ortiqcha: {session.surplusTotalCost.toLocaleString()} so‘m
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: NARX YORLIQLARI (PRICE LABELS & MINI PRINTER) */}
      {activeTab === 'LABELS' && (
        <div className="space-y-4 animate-fade-in">
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Printer className="w-5 h-5 text-red-600" />
                <span>Narx Yorliqlari & Termo Mini-Printer Markazi</span>
              </h3>
              <p className="text-xs text-zinc-500">
                58x40mm, 40x30mm va 58mm lenta uchun toza vektor shtrix-kodli yorliqlar chiqarish
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {products.slice(0, 9).map((product) => (
              <div
                key={product.id}
                className="bg-white dark:bg-zinc-900 p-4 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between space-y-3"
              >
                <div>
                  <h4 className="font-extrabold text-sm text-zinc-900 dark:text-zinc-100 line-clamp-1">
                    {product.name_uz || product.nameUz}
                  </h4>
                  <div className="text-xs text-zinc-500 font-mono mt-0.5">
                    {product.barcode || '478000000000'}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <span className="font-black text-sm text-zinc-950 dark:text-white">
                    {product.price?.toLocaleString()} so‘m
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProduct(product);
                      setIsPriceLabelModalOpen(true);
                    }}
                    className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Yorliq chiqarish</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 8: OMBOR TARIXI (STOCK MOVEMENTS LOGS) */}
      {activeTab === 'MOVEMENTS' && (
        <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden animate-fade-in">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <div>
              <h3 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                Ombor Harakatlari Jurnali (Audit Log)
              </h3>
              <p className="text-xs text-zinc-500">
                Barcha tovar kirimlari, sotuv chiqimlari, spisanie va inventarizatsiya tuzatishlari
              </p>
            </div>
            <span className="text-xs font-bold text-zinc-500">Jami: {movements.length} ta amal</span>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {movements.length === 0 ? (
              <div className="py-8 text-center text-zinc-400 text-xs">
                Ombor harakatlari jurnali hali bo‘sh.
              </div>
            ) : (
              movements.map((m) => (
                <div
                  key={m.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-2xl flex items-center justify-center font-bold text-sm shrink-0 ${
                        m.type === 'PURCHASE_IN'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : m.type === 'SALE_OUT'
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                          : m.type === 'LOSS'
                          ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      {m.type === 'PURCHASE_IN'
                        ? '➕'
                        : m.type === 'SALE_OUT'
                        ? '🛒'
                        : m.type === 'LOSS'
                        ? '☠️'
                        : '⚖️'}
                    </div>

                    <div>
                      <div className="font-extrabold text-zinc-900 dark:text-zinc-100">
                        {m.product_name}
                      </div>
                      <div className="text-zinc-500 text-[11px] flex items-center gap-2 mt-0.5">
                        <span className="font-bold">
                          {m.type === 'PURCHASE_IN'
                            ? 'Kirim'
                            : m.type === 'SALE_OUT'
                            ? 'Sotuv'
                            : m.type === 'LOSS'
                            ? 'Spisanie'
                            : 'Tuzatish'}
                        </span>
                        <span>•</span>
                        <span>{m.date}</span>
                        <span>•</span>
                        <span>{m.created_by}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right sm:text-right">
                    <span
                      className={`font-black text-sm ${
                        m.type === 'PURCHASE_IN'
                          ? 'text-emerald-600'
                          : m.type === 'SALE_OUT'
                          ? 'text-zinc-900 dark:text-zinc-100'
                          : m.type === 'LOSS'
                          ? 'text-red-600'
                          : 'text-amber-600'
                      }`}
                    >
                      {m.type === 'PURCHASE_IN' ? `+${m.quantity}` : `-${m.quantity}`} dona
                    </span>
                    <div className="text-[11px] text-zinc-400">
                      Qoldiq: {m.balance_after} dona
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: Product Detail Card */}
      {isDetailModalOpen && (
        <ProductDetailCardModal
          isOpen={isDetailModalOpen}
          onClose={() => setIsDetailModalOpen(false)}
          product={selectedProduct}
          showToast={showToast}
          onProductUpdated={(updated) => {
            setSelectedProduct(updated);
          }}
        />
      )}

      {/* MODAL 2: Price Label Modal */}
      {isPriceLabelModalOpen && selectedProduct && (
        <PriceLabelModal
          isOpen={isPriceLabelModalOpen}
          onClose={() => setIsPriceLabelModalOpen(false)}
          product={selectedProduct}
          showToast={showToast}
        />
      )}

      {/* MODAL 3: Professional Inbound Modal (Primary: Nakladnoy OCR / Manual / Barcode) */}
      <ProfessionalInboundModal
        isOpen={isProfessionalInboundOpen}
        onClose={() => setIsProfessionalInboundOpen(false)}
        initialMethod={professionalInboundMethod}
        showToast={showToast}
        onSuccess={() => setRefreshTrigger((prev) => prev + 1)}
      />

      {/* MODAL 4: Nakladnoy Item Detail Inspector Modal */}
      {selectedReceiptForModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-scale-up">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-800/40">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-purple-600" />
                  <h3 className="font-mono font-black text-base text-zinc-900 dark:text-zinc-100">
                    {selectedReceiptForModal.invoiceNumber
                      ? `Nakladnoy № ${selectedReceiptForModal.invoiceNumber}`
                      : selectedReceiptForModal.receiptNumber}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                      selectedReceiptForModal.type === 'waybill_ocr'
                        ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                        : selectedReceiptForModal.type === 'manual'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                    }`}
                  >
                    {selectedReceiptForModal.type === 'waybill_ocr'
                      ? '🧾 AI Nakladnoy'
                      : selectedReceiptForModal.type === 'manual'
                      ? '✍️ Qo‘lda'
                      : '📷 Shtrix-kod'}
                  </span>
                  {selectedReceiptForModal.status === 'REVERSED' ? (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-red-100 text-red-800 border border-red-200">
                      🔴 Bekor qilingan
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                      🟢 Qabul qilingan
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500">
                  Ta’minotchi: <b>{selectedReceiptForModal.supplier || 'Noma’lum'}</b> &bull; Sana: <b>{selectedReceiptForModal.arrivalDate}</b> &bull; Filial: <b>{selectedReceiptForModal.branch}</b>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedReceiptForModal(null)}
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content / Items Table */}
            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-zinc-50 dark:bg-zinc-800/30 p-3.5 rounded-2xl border border-zinc-100 dark:border-zinc-800 text-xs">
                <div>
                  <span className="text-zinc-500 block text-[11px]">Jami tannarx</span>
                  <span className="font-mono font-black text-sm text-zinc-900 dark:text-zinc-100">
                    {(selectedReceiptForModal.totalCostAmount || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[11px]">Jami dona</span>
                  <span className="font-mono font-black text-sm text-zinc-900 dark:text-zinc-100">
                    {selectedReceiptForModal.totalItemsCount || 0} dona
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[11px]">Tovar xillari</span>
                  <span className="font-mono font-black text-sm text-zinc-900 dark:text-zinc-100">
                    {selectedReceiptForModal.items?.length || 0} xil
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block text-[11px]">To‘lov holati</span>
                  <span className="font-bold text-xs text-emerald-600 dark:text-emerald-400">
                    {selectedReceiptForModal.paymentStatus === 'PAID' ? 'To‘langan' : (selectedReceiptForModal.paymentStatus as any) === 'PARTIAL' || selectedReceiptForModal.paymentStatus === 'PARTIALLY_PAID' ? 'Qisman to‘langan' : 'Qarz'}
                  </span>
                </div>
              </div>

              <div>
                <h5 className="font-bold text-xs text-zinc-700 dark:text-zinc-300 mb-2 uppercase tracking-wider">
                  Qabul qilingan tovarlar ({selectedReceiptForModal.items?.length || 0})
                </h5>
                <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden divide-y divide-zinc-100 dark:divide-zinc-800">
                  <div className="bg-zinc-50/80 dark:bg-zinc-800/60 px-3.5 py-2 grid grid-cols-12 text-[11px] font-bold text-zinc-500">
                    <span className="col-span-6 sm:col-span-5">Mahsulot nomi</span>
                    <span className="col-span-2 text-center">Miqdor</span>
                    <span className="col-span-2 text-right">Tannarx</span>
                    <span className="col-span-2 sm:col-span-3 text-right">Jami</span>
                  </div>
                  {(selectedReceiptForModal.items || []).map((it, idx) => (
                    <div key={idx} className="px-3.5 py-2.5 grid grid-cols-12 text-xs items-center hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                      <div className="col-span-6 sm:col-span-5 space-y-0.5 pr-2">
                        <div className="font-bold text-zinc-900 dark:text-zinc-100 line-clamp-1">{it.productName}</div>
                        {it.barcode && (
                          <div className="font-mono text-[10px] text-zinc-500">
                            {it.barcode}
                          </div>
                        )}
                      </div>
                      <div className="col-span-2 text-center font-mono font-bold">
                        {it.quantity} {it.unit || 'dona'}
                      </div>
                      <div className="col-span-2 text-right font-mono text-zinc-600 dark:text-zinc-400">
                        {(it.costPrice || 0).toLocaleString()}
                      </div>
                      <div className="col-span-2 sm:col-span-3 text-right font-mono font-black text-zinc-900 dark:text-zinc-100">
                        {((it.lineTotal || (it.costPrice * it.quantity)) || 0).toLocaleString()} so‘m
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/50 dark:bg-zinc-800/20">
              <button
                type="button"
                onClick={() => {
                  setSelectedReceiptForModal(null);
                  openNakladnoyInbound();
                }}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Nakladnoy Boshqaruv Oynasini Ochish
              </button>

              <button
                type="button"
                onClick={() => setSelectedReceiptForModal(null)}
                className="px-4 py-2 bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 text-zinc-800 dark:text-zinc-200 rounded-xl text-xs font-bold cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
