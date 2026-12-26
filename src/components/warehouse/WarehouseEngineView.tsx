import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Scan,
  Plus,
  Bot,
  Package,
  Layers,
  Sparkles,
  Printer,
  ArrowRight,
  Clock,
  ChevronRight,
  Building2,
  Lock,
} from 'lucide-react';
import { Product, Branch, InboundReceipt } from '../../types';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { warehouseService, WarehouseStats, ReceiveStockPayload } from '../../services/warehouseService';
import { matchesProductSearch } from '../../utils/productNameNormalizer';
import { WarehouseHeader } from './WarehouseHeader';
import { UniversalScannerTab, ScannedItemEntry } from './UniversalScannerTab';
import { AiRecognitionModal } from './AiRecognitionModal';
import { ProductMasterDrawer } from './ProductMasterDrawer';
import { FlexiblePackagingModal } from './FlexiblePackagingModal';
import { ReceivingPricingModal } from './ReceivingPricingModal';
import { PriceLabelSystemModal } from './PriceLabelSystemModal';
import { InventoryCountModal } from './InventoryCountModal';
import { SmartReceivingWorkspace } from './SmartReceivingWorkspace';
import { useApp } from '../../context/AppContext';

interface BranchInventoryRow {
  product_id: string;
  warehouse_id?: string;
  product_name?: string;
  barcode?: string;
  unit?: string;
  price?: number;
  sale_price?: number;
  cost_price?: number;
  quantity: number;
  reserved_quantity: number;
  available_quantity: number;
  low_stock_threshold: number;
}

export const WarehouseEngineView: React.FC = () => {
  const { showToast, adminUser, isSuperAdmin } = useApp();

  const [branches, setBranches] = useState<Branch[]>(() => db.getBranches(false));
  const isBranchLocked = !isSuperAdmin && Boolean(adminUser?.branch_id || adminUser?.branch);

  const [selectedBranchId, setSelectedBranchId] = useState<string>(() => {
    const preferred = adminUser?.branch_id || adminUser?.branch;
    const resolved = preferred ? db.resolveBranchRef(preferred) : undefined;
    if (resolved) return resolved.id;
    return db.getDefaultBranchId() || db.getBranches(false)[0]?.id || '';
  });

  const [branchInventoryRows, setBranchInventoryRows] = useState<BranchInventoryRow[]>([]);
  const [inboundReceipts, setInboundReceipts] = useState<InboundReceipt[]>(() => db.getInboundReceipts());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [products, setProducts] = useState<Product[]>(() => db.getProducts());

  // Active Sub-views & Modals
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiBarcodeTarget, setAiBarcodeTarget] = useState('4780012345678');
  const [isMasterDrawerOpen, setIsMasterDrawerOpen] = useState(false);
  const [selectedProductForMaster, setSelectedProductForMaster] = useState<Product | null>(null);
  const [isPackagingModalOpen, setIsPackagingModalOpen] = useState(false);
  const [selectedProductForPkg, setSelectedProductForPkg] = useState<Product | null>(null);
  const [isReceivingModalOpen, setIsReceivingModalOpen] = useState(false);
  const [selectedProductForReceive, setSelectedProductForReceive] = useState<Product | null>(null);
  const [isPriceLabelModalOpen, setIsPriceLabelModalOpen] = useState(false);
  const [selectedProductForLabel, setSelectedProductForLabel] = useState<Product | null>(null);
  const [isInventoryCountOpen, setIsInventoryCountOpen] = useState(false);
  const [isOcrWaybillOpen, setIsOcrWaybillOpen] = useState(false);

  // Sync locked branch if adminUser hydrates asynchronously
  useEffect(() => {
    if (isBranchLocked) {
      const preferred = adminUser?.branch_id || adminUser?.branch;
      const resolved = preferred ? db.resolveBranchRef(preferred) : undefined;
      if (resolved?.id) {
        setSelectedBranchId(resolved.id);
      } else if (adminUser?.branch_id) {
        setSelectedBranchId(adminUser.branch_id);
      }
    }
  }, [isBranchLocked, adminUser?.branch_id, adminUser?.branch]);

  // Fetch authoritative branches & branch-specific inventory
  const loadBranches = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/branches', {
        credentials: 'include',
        headers: authService.getAdminAuthHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.branches) && json.branches.length > 0) {
          setBranches(json.branches);
          if (!selectedBranchId) {
            const preferred = adminUser?.branch_id || adminUser?.branch;
            const matched = preferred
              ? json.branches.find(
                  (b: Branch) => b.id === preferred || b.name === preferred || b.code === preferred
                )
              : undefined;
            setSelectedBranchId(matched?.id || json.branches[0].id);
          }
        }
      }
    } catch {
      // keep local db branches fallback
    }
  }, [selectedBranchId, adminUser?.branch_id, adminUser?.branch]);

  const loadBranchInventory = useCallback(async () => {
    if (!selectedBranchId) return;
    try {
      const res = await fetch(
        `/api/admin/branches/${encodeURIComponent(selectedBranchId)}/inventory`,
        {
          credentials: 'include',
          headers: authService.getAdminAuthHeaders(),
        }
      );
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.items)) {
          setBranchInventoryRows(json.items);
        }
      }
    } catch {
      // fallback to local branch views
    }
  }, [selectedBranchId]);

  const loadInboundReceipts = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/quick-access/inbound-receipts', {
        credentials: 'include',
        headers: authService.getAdminAuthHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.receipts)) {
          setInboundReceipts(json.receipts);
        }
      }
    } catch {
      setInboundReceipts(db.getInboundReceipts());
    }
  }, []);

  useEffect(() => {
    loadBranches();
    loadInboundReceipts();
  }, [loadBranches, loadInboundReceipts]);

  useEffect(() => {
    loadBranchInventory();
  }, [loadBranchInventory]);

  // Sync listener
  useEffect(() => {
    const handleUpdate = () => {
      setProducts(db.getProducts());
      setInboundReceipts(db.getInboundReceipts());
      loadBranchInventory();
    };
    window.addEventListener('sahar:products-updated', handleUpdate);
    window.addEventListener('sahar:inventory-updated', handleUpdate);
    return () => {
      window.removeEventListener('sahar:products-updated', handleUpdate);
      window.removeEventListener('sahar:inventory-updated', handleUpdate);
    };
  }, [loadBranchInventory]);

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === selectedBranchId) || branches[0],
    [branches, selectedBranchId]
  );

  // Map branch inventory onto central catalog products
  const branchInventoryMap = useMemo(() => {
    const map = new Map<string, BranchInventoryRow>();
    for (const row of branchInventoryRows) {
      if (row.product_id) map.set(row.product_id, row);
    }
    return map;
  }, [branchInventoryRows]);

  const branchAwareProducts = useMemo(() => {
    return products.map((p) => {
      const serverRow = branchInventoryMap.get(p.id);
      if (serverRow) {
        return {
          ...p,
          price: serverRow.sale_price ?? serverRow.price ?? p.price,
          cost_price: serverRow.cost_price ?? p.cost_price,
          stock_quantity: serverRow.available_quantity ?? serverRow.quantity ?? 0,
          stockQuantity: serverRow.available_quantity ?? serverRow.quantity ?? 0,
          available_quantity: serverRow.available_quantity ?? serverRow.quantity ?? 0,
          reserved_quantity: serverRow.reserved_quantity ?? 0,
          low_stock_threshold: serverRow.low_stock_threshold ?? p.low_stock_threshold ?? 10,
        };
      }
      if (selectedBranchId) {
        const view = db.getProductBranchView(selectedBranchId, p.id);
        if (view) {
          const avail = view.branch_available ?? view.available_quantity ?? view.branch_quantity ?? 0;
          return {
            ...p,
            price: view.branch_sale_price ?? view.price ?? p.price,
            cost_price: view.branch_cost_price ?? view.cost_price ?? p.cost_price,
            stock_quantity: avail,
            stockQuantity: avail,
            available_quantity: avail,
            reserved_quantity: view.branch_reserved ?? view.reserved_quantity ?? 0,
            low_stock_threshold: view.branch_low_stock_threshold ?? view.low_stock_threshold ?? p.low_stock_threshold ?? 10,
          };
        }
      }
      return p;
    });
  }, [products, branchInventoryMap, selectedBranchId]);

  const stats: WarehouseStats = useMemo(() => {
    const base = warehouseService.getWarehouseStats(selectedBranchId);
    if (branchInventoryRows.length === 0) return base;
    const active = branchAwareProducts.filter((p) => !p.is_deleted && p.status !== 'archived');
    let totalStockUnits = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    active.forEach((p) => {
      const stock = p.available_quantity ?? p.stock_quantity ?? 0;
      totalStockUnits += stock;
      const min = p.low_stock_threshold ?? 10;
      if (stock <= 0) outOfStockCount++;
      else if (stock <= min) lowStockCount++;
    });
    return {
      ...base,
      totalProducts: active.length,
      totalStockUnits: Math.round(totalStockUnits * 1000) / 1000,
      lowStockCount,
      outOfStockCount,
      inventoryStatus: lowStockCount > 20 ? 'CRITICAL' : lowStockCount > 5 ? 'WARNING' : 'HEALTHY',
    };
  }, [selectedBranchId, branchInventoryRows.length, branchAwareProducts]);

  // Real branch-filtered recent inbound items (zero hardcoded Unsplash items)
  const recentReceiptsFeed = useMemo(() => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const filteredReceipts = inboundReceipts.filter((r) => {
      if (!selectedBranchId) return true;
      const rBrId = (r as any).branch_id || db.resolveBranchRef(r.branch)?.id;
      return rBrId === selectedBranchId;
    });

    const entries: Array<{
      id: string;
      name: string;
      change: string;
      time: string;
      image?: string;
    }> = [];

    for (const rec of filteredReceipts.slice(0, 8)) {
      const dateStr = rec.createdAt || rec.arrivalDate || '';
      const timeStr = dateStr.includes('T') ? dateStr.split('T')[1].slice(0, 5) : dateStr.slice(0, 10);
      for (const it of rec.items || []) {
        if (entries.length >= 6) break;
        const matchedProd = it.productId ? prodMap.get(it.productId) : undefined;
        entries.push({
          id: `${rec.id}-${it.id || it.productId || entries.length}`,
          name: it.productName || matchedProd?.name_uz || 'Mahsulot',
          change: `+${it.quantity} ${it.unit || matchedProd?.unit || 'dona'}`,
          time: timeStr || '—',
          image: matchedProd?.image,
        });
      }
      if (entries.length >= 6) break;
    }
    return entries;
  }, [inboundReceipts, products, selectedBranchId]);

  // Filtered Catalog
  const filteredProducts = useMemo(() => {
    return branchAwareProducts.filter((p) => {
      if (p.is_deleted || p.status === 'archived') return false;
      if (selectedCategory !== 'all') {
        const cat = p.category_id || p.categoryId;
        if (cat !== selectedCategory) return false;
      }
      if (searchQuery.trim()) {
        return matchesProductSearch(p, searchQuery);
      }
      return true;
    });
  }, [branchAwareProducts, selectedCategory, searchQuery]);

  const categories = useMemo(() => {
    return [
      { id: 'all', name: 'Barchasi' },
      ...db.getCategories().map((c) => ({ id: c.id, name: c.name_uz || c.nameUz })),
    ];
  }, []);

  const handleScanComplete = (entry: ScannedItemEntry, isBatch: boolean) => {
    if (!isBatch) {
      setIsScannerOpen(false);
      if (entry.product) {
        const overlaid = branchAwareProducts.find((p) => p.id === entry.product!.id) || entry.product;
        setSelectedProductForReceive(overlaid);
        setIsReceivingModalOpen(true);
      } else {
        setAiBarcodeTarget(entry.barcode);
        setIsAiModalOpen(true);
      }
    }
  };

  const handleProceedBatch = (items: ScannedItemEntry[]) => {
    setIsScannerOpen(false);
    if (items.length > 0) {
      const first = items[0];
      if (first.product) {
        const overlaid = branchAwareProducts.find((p) => p.id === first.product!.id) || first.product;
        setSelectedProductForReceive(overlaid);
        setIsReceivingModalOpen(true);
      } else {
        setAiBarcodeTarget(first.barcode);
        setIsAiModalOpen(true);
      }
    }
  };

  const handleReceiveSuccess = (payload: ReceiveStockPayload) => {
    setIsReceivingModalOpen(false);
    loadBranchInventory();
    loadInboundReceipts();
    showToast(`${payload.packageQuantity} ta qadoq omborga qabul qilindi!`, 'success');

    const prod = db.getProductById(payload.productId);
    if (prod) {
      setSelectedProductForLabel(prod);
      setIsPriceLabelModalOpen(true);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#FDFBF7] dark:bg-stone-900 pb-24">
      {/* 1. Header & Branch-Scoped KPI Cards */}
      <WarehouseHeader
        stats={stats}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onClearSearch={() => setSearchQuery('')}
        onOpenNotifications={() => showToast('Ombor xabarnomalari yangilandi', 'info')}
      />

      {/* Active Branch Selector Strip (Hairline border, strict branch isolation) */}
      <div className="px-4 pt-3">
        <div className="px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-stone-700 dark:text-stone-200">
            <Building2 className="w-4 h-4 text-red-600 shrink-0" />
            <span>Faol filial ombori:</span>
            {activeBranch?.code && (
              <span className="font-mono text-[11px] text-stone-500">
                ({activeBranch.code})
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isBranchLocked && (
              <span className="inline-flex items-center gap-1 text-[11px] text-stone-500 font-semibold">
                <Lock className="w-3 h-3" />
                Biriktirilgan
              </span>
            )}
            <select
              value={selectedBranchId}
              disabled={isBranchLocked}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs font-bold text-stone-900 dark:text-stone-100 disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 2. Primary 4 Quick Actions */}
      <div className="px-4 py-3.5">
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          {/* Action 1: Tezkor skanerlash */}
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="p-3.5 sm:p-4 rounded-3xl bg-linear-to-br from-red-600 to-red-700 active:scale-98 text-white shadow-lg shadow-red-600/30 flex flex-col justify-between min-h-[110px] text-left transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between w-full">
              <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center">
                <Scan className="w-5 h-5 text-white" />
              </div>
              <ArrowRight className="w-4 h-4 opacity-70 group-hover:translate-x-1 transition-transform" />
            </div>
            <div>
              <div className="font-heading font-black text-sm sm:text-base leading-tight">
                Tezkor skanerlash
              </div>
              <div className="text-[11px] text-red-100 font-medium mt-0.5">
                Shtrix-kod orqali • Eng tez usul
              </div>
            </div>
          </button>

          {/* Action 2: Aqlli kirim */}
          <button
            type="button"
            onClick={() => setIsOcrWaybillOpen(true)}
            className="p-3.5 sm:p-4 rounded-3xl bg-linear-to-br from-purple-600 via-indigo-600 to-purple-700 active:scale-98 text-white shadow-lg shadow-purple-600/30 flex flex-col justify-between min-h-[110px] text-left transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between w-full">
              <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-amber-300" />
              </div>
              <ArrowRight className="w-4 h-4 opacity-70 group-hover:translate-x-1 transition-transform" />
            </div>
            <div>
              <div className="font-heading font-black text-sm sm:text-base leading-tight">
                Aqlli kirim
              </div>
              <div className="text-[11px] text-purple-100 font-medium mt-0.5">
                Nakladnoy &bull; Tovar &bull; Qadoq AI
              </div>
            </div>
          </button>

          {/* Action 3: Qo'lda kiritish */}
          <button
            type="button"
            onClick={() => {
              setSelectedProductForMaster(null);
              setIsMasterDrawerOpen(true);
            }}
            className="p-3.5 sm:p-4 rounded-3xl bg-linear-to-br from-emerald-600 to-emerald-700 active:scale-98 text-white shadow-lg shadow-emerald-600/30 flex flex-col justify-between min-h-[110px] text-left transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between w-full">
              <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center">
                <Plus className="w-5 h-5 text-white" />
              </div>
              <ArrowRight className="w-4 h-4 opacity-70 group-hover:translate-x-1 transition-transform" />
            </div>
            <div>
              <div className="font-heading font-black text-sm sm:text-base leading-tight">
                Qo‘lda kiritish
              </div>
              <div className="text-[11px] text-emerald-100 font-medium mt-0.5">
                Yangi mahsulot Master Record
              </div>
            </div>
          </button>

          {/* Action 4: AI yordamchi */}
          <button
            type="button"
            onClick={() => {
              setAiBarcodeTarget('4780012345678');
              setIsAiModalOpen(true);
            }}
            className="p-3.5 sm:p-4 rounded-3xl bg-linear-to-br from-purple-600 to-purple-700 active:scale-98 text-white shadow-lg shadow-purple-600/30 flex flex-col justify-between min-h-[110px] text-left transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between w-full">
              <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center">
                <Bot className="w-5 h-5 text-white" />
              </div>
              <Sparkles className="w-4 h-4 text-amber-300" />
            </div>
            <div>
              <div className="font-heading font-black text-sm sm:text-base leading-tight">
                AI yordamchi
              </div>
              <div className="text-[11px] text-purple-100 font-medium mt-0.5">
                Rasm bilan aniqlash & Oq fon
              </div>
            </div>
          </button>
        </div>

        {/* Secondary Quick Actions */}
        <div className="flex items-center gap-2 mt-3 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setIsInventoryCountOpen(true)}
            className="py-2 px-3.5 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-red-600" />
            <span>Inventarizatsiya (Real qoldiq)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (branchAwareProducts[0]) {
                setSelectedProductForLabel(branchAwareProducts[0]);
                setIsPriceLabelModalOpen(true);
              }
            }}
            className="py-2 px-3.5 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-blue-600" />
            <span>Narx yorliqlari chop etish</span>
          </button>
        </div>
      </div>

      {/* 3. So'nggi kirimlar (Branch-Scoped Real Inbound Feed) */}
      <div className="px-4 py-2">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-xs sm:text-sm font-extrabold font-heading text-stone-900 dark:text-stone-100">
            So‘nggi kirimlar ({activeBranch?.name || 'Filial'})
          </h2>
          <button
            type="button"
            onClick={() => setIsOcrWaybillOpen(true)}
            className="text-[11px] font-bold text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer"
          >
            <span>Barchasini ko‘rish</span>
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white dark:bg-stone-900 rounded-3xl p-3 border border-stone-200/90 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800">
          {recentReceiptsFeed.length === 0 ? (
            <div className="py-6 text-center text-xs text-stone-500">
              Ushbu filial omborida hozircha kirim hujjatlari qayd etilmagan.
            </div>
          ) : (
            recentReceiptsFeed.map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 first:pt-1 last:pb-1">
                <div className="flex items-center gap-3 min-w-0">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt=""
                      className="w-10 h-10 rounded-xl object-contain bg-stone-50 dark:bg-stone-800 p-0.5 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-400 shrink-0">
                      <Package className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-stone-900 dark:text-stone-100 truncate">
                      {item.name}
                    </div>
                    <div className="text-[10px] text-stone-400 mt-0.5 flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      <span>{item.time}</span>
                    </div>
                  </div>
                </div>

                <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-black text-xs tabular-nums shrink-0">
                  {item.change}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 4. Product Catalog Browser (Branch-Overlaid Stock & Prices) */}
      <div className="px-4 pt-4 pb-2">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xs sm:text-sm font-extrabold font-heading text-stone-900 dark:text-stone-100">
            Mahsulotlar ro‘yxati ({filteredProducts.length})
          </h2>
          <button
            type="button"
            onClick={() => {
              setSelectedProductForMaster(null);
              setIsMasterDrawerOpen(true);
            }}
            className="text-[11px] font-bold text-red-600 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yangi qo‘shish</span>
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-2 no-scrollbar">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCategory(c.id)}
              className={`py-1.5 px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === c.id
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        {/* Product Cards */}
        <div className="space-y-2">
          {filteredProducts.map((p) => {
            const stock = p.available_quantity ?? p.stock_quantity ?? p.stockQuantity ?? 0;
            const isLow = stock <= (p.low_stock_threshold ?? 10);
            return (
              <div
                key={p.id}
                className="p-3 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 flex items-center justify-between gap-3 hover:border-stone-300 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {p.image ? (
                    <img
                      src={p.image}
                      alt=""
                      className="w-12 h-12 rounded-xl object-contain bg-stone-50 dark:bg-stone-800 p-1 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-400 shrink-0">
                      <Package className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-stone-900 dark:text-stone-100 truncate">
                      {p.name_uz || p.nameUz}
                    </div>
                    <div className="text-[10px] font-mono text-stone-400 mt-0.5 truncate">
                      {p.barcode || p.sku || '—'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    <div className="text-xs font-black tabular-nums text-stone-900 dark:text-stone-100">
                      {p.price?.toLocaleString()} so‘m
                    </div>
                    <span
                      className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-black tabular-nums mt-0.5 ${
                        stock <= 0
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          : isLow
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      }`}
                    >
                      {stock} {p.unit}
                    </span>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProductForReceive(p);
                        setIsReceivingModalOpen(true);
                      }}
                      className="p-2 text-stone-400 hover:text-red-600 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-xl transition-colors cursor-pointer"
                      title="Kirim qilish"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProductForPkg(p);
                        setIsPackagingModalOpen(true);
                      }}
                      className="p-2 text-stone-400 hover:text-blue-600 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-xl transition-colors cursor-pointer"
                      title="Qadoqlar"
                    >
                      <Layers className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProductForLabel(p);
                        setIsPriceLabelModalOpen(true);
                      }}
                      className="p-2 text-stone-400 hover:text-amber-600 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-xl transition-colors cursor-pointer"
                      title="Yorliq chiqarish"
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* MODAL 1: Universal Scanner */}
      {isScannerOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-stone-900 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-stone-800">
            <UniversalScannerTab
              onScanComplete={handleScanComplete}
              onProceedBatch={handleProceedBatch}
              onClose={() => setIsScannerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* MODAL 2: AI Recognition Modal */}
      {isAiModalOpen && (
        <AiRecognitionModal
          barcode={aiBarcodeTarget}
          onConfirm={(res) => {
            setIsAiModalOpen(false);
            const found = branchAwareProducts.find((p) => p.barcode === res.barcode);
            if (found) {
              setSelectedProductForReceive(found);
              setIsReceivingModalOpen(true);
            } else {
              setSelectedProductForMaster({
                id: `prod-${Date.now()}`,
                name_uz: res.name,
                nameUz: res.name,
                barcode: res.barcode,
                category_id: res.categoryId || 'cat-kundalik',
                unit: res.unit as any,
                weight_volume: res.weightVolume,
                image: res.imageUrl || '',
                price: res.suggestedSellingPrice || 2000,
                cost_price: res.suggestedCostPrice || 1500,
              } as Product);
              setIsMasterDrawerOpen(true);
            }
          }}
          onClose={() => setIsAiModalOpen(false)}
        />
      )}

      {/* MODAL 3: Product Master Record Drawer */}
      {isMasterDrawerOpen && (
        <ProductMasterDrawer
          product={selectedProductForMaster}
          initialBarcode={aiBarcodeTarget}
          onSave={(saved) => {
            setProducts(db.getProducts());
            loadBranchInventory();
            setSelectedProductForReceive(saved);
            setIsReceivingModalOpen(true);
          }}
          onClose={() => setIsMasterDrawerOpen(false)}
          showToast={showToast}
        />
      )}

      {/* MODAL 4: Flexible Packaging Modal */}
      {isPackagingModalOpen && selectedProductForPkg && (
        <FlexiblePackagingModal
          product={selectedProductForPkg}
          onSave={() => {
            setProducts(db.getProducts());
            showToast('Qadoqlash turlari saqlandi', 'success');
          }}
          onClose={() => setIsPackagingModalOpen(false)}
        />
      )}

      {/* MODAL 5: Receiving & Pricing Modal */}
      {isReceivingModalOpen && selectedProductForReceive && (
        <ReceivingPricingModal
          product={selectedProductForReceive}
          branchId={selectedBranchId}
          isSuperAdmin={isSuperAdmin}
          onReceiveSuccess={handleReceiveSuccess}
          onClose={() => setIsReceivingModalOpen(false)}
        />
      )}

      {/* MODAL 6: Price Label System Modal */}
      {isPriceLabelModalOpen && selectedProductForLabel && (
        <PriceLabelSystemModal
          product={selectedProductForLabel}
          onClose={() => setIsPriceLabelModalOpen(false)}
          showToast={showToast}
        />
      )}

      {/* MODAL 7: Inventory Count (Branch-Isolated Inventarizatsiya) */}
      {isInventoryCountOpen && (
        <InventoryCountModal
          branchId={selectedBranchId}
          branchName={activeBranch?.name}
          branchInventory={branchInventoryRows}
          onCompleted={() => {
            loadBranchInventory();
            setProducts(db.getProducts());
          }}
          onClose={() => setIsInventoryCountOpen(false)}
          showToast={showToast}
        />
      )}

      {/* MODAL 8: AQLLI KIRIM (SMART RECEIVING WORKSPACE) */}
      {isOcrWaybillOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md overflow-y-auto">
          <div className="max-w-7xl mx-auto p-2 sm:p-4">
            <SmartReceivingWorkspace
              initialBranchId={selectedBranchId}
              onExit={() => setIsOcrWaybillOpen(false)}
              onSuccess={() => {
                setProducts(db.getProducts());
                loadBranchInventory();
                loadInboundReceipts();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
