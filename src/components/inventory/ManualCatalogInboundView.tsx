import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Package,
  Layers,
  ArrowLeft,
  CheckCircle2,
  DollarSign,
  TrendingUp,
  Building2,
  Calendar,
  AlertTriangle,
  ShoppingBag,
  SlidersHorizontal,
  X,
  CreditCard,
  Banknote,
  Smartphone,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  List,
  AlignJustify,
  Phone,
  ShieldAlert,
  UserCheck,
  Clock,
  ExternalLink,
  Edit2,
  Check,
} from 'lucide-react';
import {
  Product,
  Supplier,
  InboundReceiptItem,
  UniversalPaymentCategory,
  InboundPaymentStatus,
} from '../../types';
import { matchesProductSearch } from '../../utils/productNameNormalizer';
import { quickAccessService } from '../../services/quickAccessService';
import { db } from '../../services/database';
import { SupplierProfileModal } from './SupplierProfileModal';
import { SupplierAuditModal } from './SupplierAuditModal';

export type InboundPaymentChannel =
  | 'TODAY_CASH'       // Naqd pul (Bugungi kassadan)
  | 'CLICK'            // Click
  | 'BANK_TRANSFER'    // Bank hisob raqamidan o‘tkazma
  | 'OLD_CASH'         // Eski mablag‘ (Firmaga oldindan berilgan va ishlatilmay qolgan pul)
  | 'DEBT'             // Qarz (Firma mahsulotni qarzga beradi)
  | 'SPLIT';           // Aralash to‘lov

export interface SplitPaymentRow {
  id: string;
  channel: 'TODAY_CASH' | 'CLICK' | 'BANK_TRANSFER' | 'OLD_CASH' | 'DEBT';
  amount: number;
  note?: string;
}

interface ManualCatalogInboundViewProps {
  products: Product[];
  suppliers: Supplier[];
  onSaveInbound: (payload: {
    items: InboundReceiptItem[];
    supplierName: string;
    invoiceNumber: string;
    branch: string;
    arrivalDate: string;
    paymentMethod: UniversalPaymentCategory;
    paymentStatus: InboundPaymentStatus;
    paidAmount: number;
    remainingDebt?: number;
    splitPayments?: any[];
    notes?: string;
  }) => Promise<boolean>;
  isSaving: boolean;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onBackToHub: () => void;
  onOpenSupplierModal: () => void;
}

export interface InboundCartItem extends InboundReceiptItem {
  cartItemId: string;
  product?: Product;
  supplierName?: string;
  categoryName?: string;
  packageType?: string; // dona, pachka, blok, karobka, kg, g, litr, ml, qop
  unitsPerPackage?: number;
  packageMultiplier?: number;
  packageUnit?: string;
  costDiff?: number;
  costDiffPercent?: number;
  lastCostPrice?: number;
  markupPercent?: number;
  profitPerUnit?: number;
  totalProfit?: number;
  discountAmount?: number;
  isExpanded?: boolean;
}

type ViewMode = 'grid' | 'list' | 'compact';

export const ManualCatalogInboundView: React.FC<ManualCatalogInboundViewProps> = ({
  products: initialProducts,
  suppliers: propSuppliers,
  onSaveInbound,
  isSaving,
  showToast,
  onBackToHub,
  onOpenSupplierModal,
}) => {
  // View Mode: 'grid' | 'list' | 'compact', persisted in localStorage
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem('sahar_inbound_view_mode') as ViewMode;
      return saved === 'list' || saved === 'compact' || saved === 'grid' ? saved : 'grid';
    } catch {
      return 'grid';
    }
  });

  const handleSetViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('sahar_inbound_view_mode', mode);
    } catch {}
  };

  // Suppliers state (dynamic from server + prop fallback)
  const [supplierList, setSupplierList] = useState<Supplier[]>(propSuppliers);
  const [selectedSupplierObj, setSelectedSupplierObj] = useState<Supplier | null>(null);
  const [supplierSearchQuery, setSupplierSearchQuery] = useState('');
  const [agentPhoneSearchQuery, setAgentPhoneSearchQuery] = useState('');
  const [isSupplierDropdownOpen, setIsSupplierDropdownOpen] = useState(false);

  // Catalog isolation state
  const [supplierCatalogProducts, setSupplierCatalogProducts] = useState<Product[]>([]);
  const [isBrowsingAllCatalog, setIsBrowsingAllCatalog] = useState(false);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);

  // Modals
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);

  // Search & Filtering
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Invoice / Metadata
  const branchOptions = useMemo(() => db.getBranches(), []);
  const [invoiceNumber, setInvoiceNumber] = useState<string>('');
  const [branch, setBranch] = useState<string>(() => branchOptions[0]?.name || 'Bosh do‘kon (Chirchiq)');
  const [arrivalDate, setArrivalDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [paymentSelection, setPaymentSelection] = useState<InboundPaymentChannel>('TODAY_CASH');
  const [splitRows, setSplitRows] = useState<SplitPaymentRow[]>([
    { id: 'row-1', channel: 'TODAY_CASH', amount: 0, note: 'Naqd pul' },
  ]);
  const [paymentMethod, setPaymentMethod] = useState<UniversalPaymentCategory>('TODAY_CASH');
  const [paymentStatus, setPaymentStatus] = useState<InboundPaymentStatus>('PAID');
  const [paidAmount, setPaidAmount] = useState<number | ''>('');
  const [notes, setNotes] = useState<string>('');

  // Cart
  const [cartItems, setCartItems] = useState<InboundCartItem[]>([]);
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [expandedPackageItemId, setExpandedPackageItemId] = useState<string | null>(null);

  // Fetch active suppliers on mount
  const refreshSuppliers = useCallback(async () => {
    try {
      const list = await quickAccessService.getSuppliers({ status: 'ACTIVE', includeTest: false });
      if (Array.isArray(list) && list.length > 0) {
        setSupplierList(list);
      }
    } catch {}
  }, []);

  useEffect(() => {
    refreshSuppliers();
  }, [refreshSuppliers]);

  // Load isolated catalog when supplier changes
  const loadSupplierCatalog = useCallback(async (supplierId: string) => {
    setIsLoadingCatalog(true);
    try {
      const prods = await quickAccessService.getProductsForSupplier(supplierId);
      setSupplierCatalogProducts(prods);
    } catch {
      setSupplierCatalogProducts([]);
    } finally {
      setIsLoadingCatalog(false);
    }
  }, []);

  const handleSelectSupplier = (supplier: Supplier | null) => {
    if (cartItems.length > 0 && selectedSupplierObj && supplier?.id !== selectedSupplierObj.id) {
      const confirmed = window.confirm(
        `Diqqat: Savatchangizda ${cartItems.length} ta tovar mavjud!\n\n` +
          `Yetkazib beruvchini "${supplier?.name || 'Barcha tovarlar'}"ga o‘zgartirsangiz, savatcha saqlansinmi yoki tozalanadimi?\n\n` +
          `[OK] — Savatchani tozalab yangi ta’minotchi tanlash\n[Bekor qilish] — Hozirgi yetkazib beruvchida qolish`
      );
      if (!confirmed) return;
      setCartItems([]);
    }

    setSelectedSupplierObj(supplier);
    setIsSupplierDropdownOpen(false);
    setSupplierSearchQuery('');
    setAgentPhoneSearchQuery('');

    if (supplier) {
      setIsBrowsingAllCatalog(false);
      loadSupplierCatalog(supplier.id);
    } else {
      setIsBrowsingAllCatalog(true);
      setSupplierCatalogProducts([]);
    }
  };

  // Restore Draft on mount
  useEffect(() => {
    try {
      const savedDraft = localStorage.getItem('sahar_inbound_draft_v2');
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (Array.isArray(parsed.cartItems) && parsed.cartItems.length > 0) {
          setCartItems(parsed.cartItems);
          if (parsed.supplier) {
            setSelectedSupplierObj(parsed.supplier);
            loadSupplierCatalog(parsed.supplier.id);
          }
          if (parsed.invoiceNumber) setInvoiceNumber(parsed.invoiceNumber);
          if (parsed.branch) setBranch(parsed.branch);
          if (parsed.paymentMethod) setPaymentMethod(parsed.paymentMethod);
          if (parsed.paymentStatus) setPaymentStatus(parsed.paymentStatus);
        }
      }
    } catch {}
  }, [loadSupplierCatalog]);

  // Save Draft
  useEffect(() => {
    try {
      if (cartItems.length > 0) {
        localStorage.setItem(
          'sahar_inbound_draft_v2',
          JSON.stringify({
            cartItems,
            supplier: selectedSupplierObj,
            invoiceNumber,
            branch,
            paymentMethod,
            paymentStatus,
            updatedAt: Date.now(),
          })
        );
      } else {
        localStorage.removeItem('sahar_inbound_draft_v2');
      }
    } catch {}
  }, [cartItems, selectedSupplierObj, invoiceNumber, branch, paymentMethod, paymentStatus]);

  // Active products pool: Isolated supplier catalog or All products if deliberately toggled
  const activeProductsPool = useMemo(() => {
    if (selectedSupplierObj) {
      return supplierCatalogProducts;
    }
    if (isBrowsingAllCatalog) {
      return initialProducts;
    }
    return [];
  }, [selectedSupplierObj, supplierCatalogProducts, isBrowsingAllCatalog, initialProducts]);

  // Category stats for active pool
  const categoryStats = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of activeProductsPool) {
      const cat = p.category_id || p.categoryId || (p as any).category || 'Boshqa';
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [activeProductsPool]);

  const categoryList = useMemo(() => {
    const list = Object.keys(categoryStats).sort();
    return ['ALL', ...list];
  }, [categoryStats]);

  // Filtered Products Catalog
  const filteredProducts = useMemo(() => {
    let list = activeProductsPool;

    if (selectedCategory !== 'ALL') {
      list = list.filter(
        (p) => (p.category_id || p.categoryId || (p as any).category) === selectedCategory
      );
    }

    if (searchQuery.trim()) {
      list = list.filter((p) => matchesProductSearch(p, searchQuery));
    }

    return list;
  }, [activeProductsPool, selectedCategory, searchQuery]);

  // Gross Inbound Cost (before discounts)
  const grossInboundCost = useMemo(() => {
    return cartItems.reduce((sum, it) => {
      return sum + Math.round((it.quantity || 1) * (it.costPrice || 0));
    }, 0);
  }, [cartItems]);

  // Total Item Discounts
  const totalItemDiscounts = useMemo(() => {
    return cartItems.reduce((sum, it) => {
      return sum + (Number(it.discountAmount) || 0);
    }, 0);
  }, [cartItems]);

  // Total Inbound Cost (Net Payable)
  const totalInboundCost = useMemo(() => {
    return Math.max(0, grossInboundCost - totalItemDiscounts);
  }, [grossInboundCost, totalItemDiscounts]);

  // Total Expected Gross Profit (Requirement 1)
  const totalExpectedGrossProfit = useMemo(() => {
    return cartItems.reduce((sum, it) => {
      const profitPerUnit = Math.max(0, (it.salePrice || 0) - (it.costPrice || 0));
      const mult = it.unitsPerPackage || it.packageMultiplier || 1;
      const totalUnits = mult > 1 ? (it.quantity || 1) * mult : (it.quantity || 1);
      return sum + profitPerUnit * totalUnits;
    }, 0);
  }, [cartItems]);

  // Add Product to Cart with Packaging Presets (Requirement 1 & 2)
  const handleAddProduct = (product: Product) => {
    const existingIndex = cartItems.findIndex((it) => it.productId === product.id);

    if (existingIndex >= 0) {
      setCartItems((prev) => {
        const next = [...prev];
        const cur = next[existingIndex];
        const newQty = (cur.quantity || 1) + 1;
        const mult = cur.unitsPerPackage || cur.packageMultiplier || 1;
        const totalUnits = mult > 1 ? newQty * mult : newQty;
        const disc = Number(cur.discountAmount) || 0;
        const profitPerUnit = Math.max(0, (cur.salePrice || 0) - (cur.costPrice || 0));

        next[existingIndex] = {
          ...cur,
          quantity: newQty,
          totalUnits,
          totalPurchaseAmount: Math.max(0, Math.round(newQty * (cur.costPrice || 0)) - disc),
          profitPerUnit,
          totalProfit: profitPerUnit * totalUnits,
        };
        return next;
      });
      showToast(`+1 ${product.name_uz || product.nameUz || product.name}`, 'info');
      return;
    }

    const pUnit = (product.unit || (product as any).base_unit || 'dona').toLowerCase();
    const pkgType = product.package_type || pUnit;
    const initialPackageMultiplier =
      product.units_per_package ||
      product.items_per_package ||
      (pkgType === 'karobka' ? 12 : pkgType === 'blok' ? 10 : pkgType === 'pachka' ? 10 : pkgType === 'qop' ? 50 : 1);

    const lastCost =
      (product as any).supplier_cost_price ??
      product.last_purchase_cost ??
      product.cost_price ??
      0;
    const salePrice = product.price || 0;
    const markup =
      lastCost > 0 && salePrice > lastCost
        ? Math.round(((salePrice - lastCost) / lastCost) * 100)
        : 30;
    const profitPerUnit = Math.max(0, salePrice - lastCost);
    const totalProfit = profitPerUnit * initialPackageMultiplier;

    const newItem: InboundCartItem = {
      cartItemId: `item-${product.id}-${Date.now()}`,
      productId: product.id,
      productName: product.name_uz || product.nameUz || product.name,
      barcode: product.barcode || '',
      sku: product.sku || '',
      categoryName: (product as any).category_name || product.category_id || (product as any).category || 'Katalog',
      supplierName: (product as any).supplier_name || selectedSupplierObj?.name || 'Do‘kon',
      packageType: pkgType,
      unit: pUnit,
      baseUnit: pUnit,
      packageMultiplier: initialPackageMultiplier,
      unitsPerPackage: initialPackageMultiplier,
      quantity: 1,
      totalUnits: initialPackageMultiplier,
      costPrice: lastCost > 0 ? lastCost : Math.round(salePrice * 0.75),
      salePrice: salePrice > 0 ? salePrice : Math.round(lastCost * 1.3),
      profitPerUnit,
      totalProfit,
      markupPercent: markup,
      discountAmount: 0,
      expiryDate: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      batchNumber: `BATCH-${Date.now().toString().slice(-6)}`,
      totalPurchaseAmount: lastCost > 0 ? lastCost : Math.round(salePrice * 0.75),
      priceAppliesTo: 'package',
      lastCostPrice: lastCost,
      isExpanded: false,
      product,
    };

    setCartItems((prev) => [newItem, ...prev]);
    showToast(`Qo‘shildi: ${product.name_uz || product.nameUz || product.name}`, 'success');
  };

  const handleUpdateItem = (cartItemId: string, updates: Partial<InboundCartItem>) => {
    setCartItems((prev) =>
      prev.map((it) => {
        if (it.cartItemId !== cartItemId) return it;
        const next = { ...it, ...updates };

        const qty = next.quantity !== undefined ? Number(next.quantity) : it.quantity;
        const mult = next.unitsPerPackage || next.packageMultiplier || 1;
        next.totalUnits = mult > 1 ? qty * mult : qty;

        const cost = next.costPrice !== undefined ? Number(next.costPrice) : it.costPrice;
        const sale = next.salePrice !== undefined ? Number(next.salePrice) : it.salePrice;
        const disc = next.discountAmount !== undefined ? Number(next.discountAmount) : (it.discountAmount || 0);

        const grossCost = Math.round(qty * cost);
        next.totalPurchaseAmount = Math.max(0, grossCost - disc);

        if (cost > 0) {
          next.markupPercent = Math.round(((sale - cost) / cost) * 100);
        }
        next.profitPerUnit = Math.max(0, sale - cost);
        next.totalProfit = next.profitPerUnit * next.totalUnits;

        return next;
      })
    );
  };

  const handleRemoveItem = (cartItemId: string) => {
    setCartItems((prev) => prev.filter((it) => it.cartItemId !== cartItemId));
  };

  // In-Card Direct Quantity Management (Zero scroll to cart)
  const handleIncrement = (product: Product) => {
    handleAddProduct(product);
  };

  const handleDecrement = (product: Product) => {
    const existingIndex = cartItems.findIndex((it) => it.productId === product.id);
    if (existingIndex < 0) return;
    const cur = cartItems[existingIndex];
    if (cur.quantity > 1) {
      handleUpdateItem(cur.cartItemId, { quantity: cur.quantity - 1 });
    } else {
      handleRemoveItem(cur.cartItemId);
    }
  };

  const handleSetQuantity = (product: Product, newQty: number) => {
    const existingIndex = cartItems.findIndex((it) => it.productId === product.id);
    if (existingIndex < 0) {
      if (newQty > 0) {
        handleAddProduct(product);
      }
      return;
    }
    const cur = cartItems[existingIndex];
    if (newQty <= 0) {
      handleRemoveItem(cur.cartItemId);
    } else {
      handleUpdateItem(cur.cartItemId, { quantity: newQty });
    }
  };

  const handleDelete = (product: Product) => {
    const existing = cartItems.find((it) => it.productId === product.id);
    if (existing) {
      handleRemoveItem(existing.cartItemId);
    }
  };

  // Split payment totals & breakdown (Prompt 2, Item 3 & 4)
  const splitBreakdown = useMemo(() => {
    let todayCash = 0;
    let click = 0;
    let bank = 0;
    let oldCash = 0;
    let debt = 0;

    if (paymentSelection === 'SPLIT') {
      for (const r of splitRows) {
        const amt = Number(r.amount) || 0;
        if (r.channel === 'TODAY_CASH') todayCash += amt;
        else if (r.channel === 'CLICK') click += amt;
        else if (r.channel === 'BANK_TRANSFER') bank += amt;
        else if (r.channel === 'OLD_CASH') oldCash += amt;
        else if (r.channel === 'DEBT') debt += amt;
      }
    } else if (paymentSelection === 'TODAY_CASH') {
      todayCash = totalInboundCost;
    } else if (paymentSelection === 'CLICK') {
      click = totalInboundCost;
    } else if (paymentSelection === 'BANK_TRANSFER') {
      bank = totalInboundCost;
    } else if (paymentSelection === 'OLD_CASH') {
      oldCash = totalInboundCost;
    } else if (paymentSelection === 'DEBT') {
      debt = totalInboundCost;
    }

    const totalPaid = todayCash + click + bank + oldCash;
    const totalAllocated = totalPaid + debt;
    const difference = totalInboundCost - totalAllocated;

    return {
      todayCash,
      click,
      bank,
      oldCash,
      debt,
      totalPaid,
      totalAllocated,
      difference,
    };
  }, [paymentSelection, splitRows, totalInboundCost]);

  // GOLDEN RULE: EXACT CASH DRAWER IMPACT (Bugungi kassadan berilgan naqd pulgina kassa chiqimi bo‘ladi!)
  const todayCashExpenseImpact = useMemo(() => {
    if (paymentSelection === 'TODAY_CASH') return totalInboundCost;
    if (paymentSelection === 'SPLIT') return splitBreakdown.todayCash;
    return 0; // Click, Bank, Eski mablag', Qarz -> 0 so'm naqd chiqim!
  }, [paymentSelection, splitBreakdown.todayCash, totalInboundCost]);

  const handleAddSplitRow = () => {
    const remaining = Math.max(0, splitBreakdown.difference);
    setSplitRows((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        channel: 'CLICK',
        amount: remaining,
        note: '',
      },
    ]);
  };

  const handleRemoveSplitRow = (rowId: string) => {
    if (splitRows.length <= 1) {
      showToast('Kamida 1 ta to‘lov usuli qolishi kerak', 'info');
      return;
    }
    setSplitRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const handleUpdateSplitRow = (rowId: string, updates: Partial<SplitPaymentRow>) => {
    setSplitRows((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, ...updates } : r))
    );
  };

  const handleClearAll = () => {
    if (confirm('Haqiqatan ham savatchadagi barcha tovarlarni tozalamoqchimisiz?')) {
      setCartItems([]);
      localStorage.removeItem('sahar_inbound_draft_v2');
      showToast('Savatcha tozalandi', 'info');
    }
  };

  const handleSubmitInbound = async () => {
    if (cartItems.length === 0) {
      showToast('Iltimos, avval kirim qilinadigan mahsulotlarni tanlang!', 'error');
      return;
    }

    // Split Payment Validation
    if (paymentSelection === 'SPLIT') {
      if (splitBreakdown.difference !== 0) {
        showToast(
          splitBreakdown.difference > 0
            ? `To‘lovlar to‘liq kiritilmadi! Yetishmayotgan summa: ${splitBreakdown.difference.toLocaleString()} so‘m`
            : `To‘lovlar summasi nakladnoydan ${Math.abs(splitBreakdown.difference).toLocaleString()} so‘m ortiqcha!`,
          'error'
        );
        return;
      }
    }

    const finalSupplierName = selectedSupplierObj?.name || 'Noma’lum yetkazib beruvchi';

    const itemsPayload: InboundReceiptItem[] = cartItems.map((it) => ({
      productId: it.productId,
      productName: it.productName,
      barcode: it.barcode,
      sku: it.sku,
      unit: it.unit,
      category: it.categoryName,
      quantity: it.quantity,
      costPrice: it.costPrice,
      salePrice: it.salePrice,
      expiryDate: it.expiryDate,
      manufactureDate: it.manufactureDate,
      batchNumber: it.batchNumber,
      totalPurchaseAmount: it.totalPurchaseAmount,
      unitsPerPackage: it.unitsPerPackage,
      packageMultiplier: it.packageMultiplier,
      totalUnits: it.totalUnits,
      baseUnit: it.baseUnit,
      priceAppliesTo: it.priceAppliesTo,
      discountAmount: it.discountAmount,
    }));

    let finalPaid = totalInboundCost;
    let finalDebt = 0;
    let finalStatus: InboundPaymentStatus = 'PAID';
    let finalMethod: UniversalPaymentCategory = 'TODAY_CASH';
    let splitPayload: any[] | undefined = undefined;

    if (paymentSelection === 'DEBT') {
      finalPaid = 0;
      finalDebt = totalInboundCost;
      finalStatus = 'CREDIT';
      finalMethod = 'CREDIT';
    } else if (paymentSelection === 'OLD_CASH') {
      finalPaid = totalInboundCost;
      finalDebt = 0;
      finalStatus = 'PAID';
      finalMethod = 'OLD_CASH';
    } else if (paymentSelection === 'CLICK') {
      finalPaid = totalInboundCost;
      finalDebt = 0;
      finalStatus = 'PAID';
      finalMethod = 'CLICK';
    } else if (paymentSelection === 'BANK_TRANSFER') {
      finalPaid = totalInboundCost;
      finalDebt = 0;
      finalStatus = 'PAID';
      finalMethod = 'BANK_TRANSFER';
    } else if (paymentSelection === 'TODAY_CASH') {
      finalPaid = totalInboundCost;
      finalDebt = 0;
      finalStatus = 'PAID';
      finalMethod = 'TODAY_CASH';
    } else if (paymentSelection === 'SPLIT') {
      finalPaid = splitBreakdown.totalPaid;
      finalDebt = splitBreakdown.debt;
      finalStatus = finalDebt <= 0 ? 'PAID' : finalPaid > 0 ? 'PARTIALLY_PAID' : 'CREDIT';
      finalMethod = splitBreakdown.todayCash > 0 ? 'TODAY_CASH' : 'SPLIT' as any;

      splitPayload = splitRows.map((r) => {
        const amt = Number(r.amount) || 0;
        let pMethod: string = 'CASH';
        let sType: string = 'TODAY_CASH';
        let rawCode: 'KAS' | 'KLIK' | 'PER' | 'UY' | 'QARZ' = 'KAS';

        if (r.channel === 'TODAY_CASH') {
          pMethod = 'CASH';
          sType = 'TODAY_CASH';
          rawCode = 'KAS';
        } else if (r.channel === 'CLICK') {
          pMethod = 'CLICK';
          sType = 'CLICK';
          rawCode = 'KLIK';
        } else if (r.channel === 'BANK_TRANSFER') {
          pMethod = 'BANK';
          sType = 'BANK_TRANSFER';
          rawCode = 'PER';
        } else if (r.channel === 'OLD_CASH') {
          pMethod = 'CASH';
          sType = 'OLD_CASH';
          rawCode = 'UY';
        } else if (r.channel === 'DEBT') {
          pMethod = 'OTHER';
          sType = 'CREDIT';
          rawCode = 'QARZ';
        }

        return {
          amount: amt,
          paymentMethod: pMethod,
          sourceType: sType,
          code: rawCode,
          note: r.note || `Aralash to‘lov: ${r.channel}`,
        };
      });
    }

    const success = await onSaveInbound({
      items: itemsPayload,
      supplierName: finalSupplierName,
      invoiceNumber: invoiceNumber.trim() || `NK-${Date.now().toString().slice(-6)}`,
      branch,
      arrivalDate,
      paymentMethod: finalMethod,
      paymentStatus: finalStatus,
      paidAmount: finalPaid,
      remainingDebt: finalDebt,
      splitPayments: splitPayload,
      notes,
    });

    if (success) {
      setCartItems([]);
      setInvoiceNumber('');
      setNotes('');
      localStorage.removeItem('sahar_inbound_draft_v2');
      setIsMobileCartOpen(false);
    }
  };

  // Filtered suppliers for autocomplete
  const filteredSuppliers = useMemo(() => {
    return supplierList.filter((s) => {
      const q = supplierSearchQuery.toLowerCase().trim();
      const apQ = agentPhoneSearchQuery.toLowerCase().trim();

      const matchName =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.brand_name && s.brand_name.toLowerCase().includes(q)) ||
        (s.inn && s.inn.includes(q)) ||
        (s.phone && s.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '')));

      const matchAgent =
        !apQ ||
        (s.agents &&
          s.agents.some(
            (ag) =>
              ag.name.toLowerCase().includes(apQ) ||
              ag.phone.replace(/\D/g, '').includes(apQ.replace(/\D/g, ''))
          ));

      return matchName && matchAgent;
    });
  }, [supplierList, supplierSearchQuery, agentPhoneSearchQuery]);

  return (
    <div className="flex flex-col h-full space-y-3 animate-fade-in">
      {/* ============================================================== */}
      {/* 1. TOP HEADER: Navigation, Supplier Search & View Mode Switcher */}
      {/* ============================================================== */}
      <div className="p-3 sm:p-4 bg-white border border-stone-200 rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackToHub}
              className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-red-600" />
              <span>← Bosh menyu</span>
            </button>
            <h2 className="text-xs sm:text-sm font-black text-stone-900 uppercase tracking-tight flex items-center gap-2">
              <span>TOVAR KIRIMI (SMART INVENTORY)</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">
                Supermarket Engine
              </span>
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {/* View Mode Switcher: Grid, List, Compact */}
            <div className="flex items-center bg-stone-100 p-0.5 rounded-xl border border-stone-200">
              <button
                type="button"
                onClick={() => handleSetViewMode('grid')}
                title="To‘rtburchak kataklar (Grid)"
                className={`p-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white text-red-600 shadow-sm'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                <span className="hidden md:inline">Grid</span>
              </button>

              <button
                type="button"
                onClick={() => handleSetViewMode('list')}
                title="Vertikal ro‘yxat (List)"
                className={`p-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-white text-red-600 shadow-sm'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <List className="w-4 h-4" />
                <span className="hidden md:inline">Ro‘yxat</span>
              </button>

              <button
                type="button"
                onClick={() => handleSetViewMode('compact')}
                title="Gorizontal ixcham ro‘yxat (Compact)"
                className={`p-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                  viewMode === 'compact'
                    ? 'bg-white text-red-600 shadow-sm'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <AlignJustify className="w-4 h-4" />
                <span className="hidden md:inline">Ixcham</span>
              </button>
            </div>

            {/* Audit & Clean Test Suppliers Button */}
            <button
              type="button"
              onClick={() => setIsAuditModalOpen(true)}
              className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl text-xs font-bold border border-amber-200 flex items-center gap-1 cursor-pointer transition-colors"
              title="Test ta’minotchilarni tekshirish va arxivlash"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
              <span className="hidden sm:inline">Audit</span>
            </button>

            {/* + New Supplier */}
            <button
              type="button"
              onClick={onOpenSupplierModal}
              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-sm active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yangi ta’minotchi</span>
            </button>
          </div>
        </div>

        {/* 2. Top Supplier Selection & Filter Bar */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-stone-100">
          {/* Supplier Search / Select with Dropdown */}
          <div className="md:col-span-6 relative">
            <label className="block text-[10px] font-black text-stone-600 uppercase mb-1">
              Yetkazib beruvchi firma
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder="Kompaniya, brend yoki INN bo‘yicha qidiring..."
                  value={
                    selectedSupplierObj && !supplierSearchQuery
                      ? selectedSupplierObj.name
                      : supplierSearchQuery
                  }
                  onFocus={() => setIsSupplierDropdownOpen(true)}
                  onChange={(e) => {
                    setSupplierSearchQuery(e.target.value);
                    setIsSupplierDropdownOpen(true);
                  }}
                  className="w-full pl-8 pr-8 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-bold text-stone-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <Building2 className="w-4 h-4 text-stone-400 absolute left-2.5 top-2.5" />
                {selectedSupplierObj && (
                  <button
                    type="button"
                    onClick={() => handleSelectSupplier(null)}
                    className="absolute right-2 top-2 p-0.5 text-stone-400 hover:text-stone-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {selectedSupplierObj && (
                <button
                  type="button"
                  onClick={() => setIsProfileModalOpen(true)}
                  className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <Edit2 className="w-3.5 h-3.5 text-stone-600" />
                  <span>Profil & Katalog</span>
                </button>
              )}
            </div>

            {/* Dropdown Menu */}
            {isSupplierDropdownOpen && (
              <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white border border-stone-200 rounded-2xl shadow-xl max-h-72 overflow-y-auto divide-y divide-stone-100 animate-scale-in">
                <div className="p-2 bg-stone-50 text-[11px] text-stone-500 flex justify-between items-center">
                  <span>Topildi: {filteredSuppliers.length} ta yetkazib beruvchi</span>
                  <button
                    type="button"
                    onClick={() => setIsSupplierDropdownOpen(false)}
                    className="text-stone-400 hover:text-stone-700"
                  >
                    Yopish
                  </button>
                </div>
                {filteredSuppliers.length === 0 ? (
                  <div className="p-4 text-center text-xs text-stone-400">
                    Bunday yetkazib beruvchi topilmadi. Yuqoridagi "+ Yangi ta’minotchi" tugmasi orqali qo‘shishingiz mumkin.
                  </div>
                ) : (
                  filteredSuppliers.map((sup) => {
                    const primaryAgent = sup.agents?.[0];
                    return (
                      <div
                        key={sup.id}
                        onClick={() => handleSelectSupplier(sup)}
                        className="p-3 hover:bg-red-50/60 cursor-pointer transition-colors flex items-center justify-between"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-stone-900">{sup.name}</span>
                            {sup.brand_name && (
                              <span className="text-[10px] text-stone-500 font-semibold px-1.5 py-0.5 bg-stone-100 rounded">
                                {sup.brand_name}
                              </span>
                            )}
                            {sup.product_count !== undefined && (
                              <span className="text-[10px] text-red-600 font-bold bg-red-50 px-1.5 py-0.5 rounded">
                                {sup.product_count} ta tovar
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-400 mt-0.5 flex items-center gap-2">
                            {sup.phone && <span>Tel: {sup.phone}</span>}
                            {primaryAgent && (
                              <span>
                                • Agent: {primaryAgent.name} ({primaryAgent.phone})
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right">
                          {sup.current_debt ? (
                            <span className="text-[11px] font-bold text-red-600">
                              Qarz: {sup.current_debt.toLocaleString()} so‘m
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-emerald-600">Qarzsiz</span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Agent & Phone Quick Filter */}
          <div className="md:col-span-3">
            <label className="block text-[10px] font-black text-stone-600 uppercase mb-1">
              Agent yoki telefon qidiruvi
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Agent ismi yoki tel..."
                value={agentPhoneSearchQuery}
                onChange={(e) => {
                  setAgentPhoneSearchQuery(e.target.value);
                  setIsSupplierDropdownOpen(true);
                }}
                className="w-full pl-8 pr-3 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <Phone className="w-4 h-4 text-stone-400 absolute left-2.5 top-2.5" />
            </div>
          </div>

          {/* Quick toggle: Browse All vs Supplier Catalog */}
          <div className="md:col-span-3 flex items-end">
            {!selectedSupplierObj ? (
              <button
                type="button"
                onClick={() => setIsBrowsingAllCatalog((prev) => !prev)}
                className={`w-full py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  isBrowsingAllCatalog
                    ? 'bg-stone-800 text-white border-stone-800 shadow-sm'
                    : 'bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>
                  {isBrowsingAllCatalog ? 'Barcha tovarlar faol' : 'Barcha tovarlarni ko‘rish'}
                </span>
              </button>
            ) : (
              <div className="w-full flex items-center justify-between p-2 bg-emerald-50 rounded-xl border border-emerald-200 text-xs">
                <span className="font-bold text-emerald-900 truncate">
                  {selectedSupplierObj.name}
                </span>
                <span className="text-[10px] font-black text-emerald-700 bg-white px-2 py-0.5 rounded-full border border-emerald-200">
                  {supplierCatalogProducts.length} tovar
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Selected Supplier Card Overview Banner */}
        {selectedSupplierObj && (
          <div className="mt-3 p-3 bg-stone-50 rounded-xl border border-stone-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 text-red-700 font-black flex items-center justify-center">
                {selectedSupplierObj.name.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-stone-900 text-sm">
                    {selectedSupplierObj.name}
                  </span>
                  {selectedSupplierObj.brand_name && (
                    <span className="text-[11px] text-stone-500 font-semibold">
                      ({selectedSupplierObj.brand_name})
                    </span>
                  )}
                  {selectedSupplierObj.inn && (
                    <span className="text-[10px] font-mono text-stone-400">
                      INN: {selectedSupplierObj.inn}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-stone-600 text-[11px] mt-0.5 flex-wrap">
                  {selectedSupplierObj.phone && (
                    <a
                      href={`tel:${selectedSupplierObj.phone}`}
                      className="text-emerald-700 hover:underline flex items-center gap-1 font-semibold"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{selectedSupplierObj.phone}</span>
                    </a>
                  )}
                  {selectedSupplierObj.agents?.[0] && (
                    <span className="flex items-center gap-1">
                      <UserCheck className="w-3 h-3 text-stone-400" />
                      <span>
                        Agent: <b>{selectedSupplierObj.agents[0].name}</b> ({selectedSupplierObj.agents[0].phone})
                      </span>
                    </span>
                  )}
                  {selectedSupplierObj.region && (
                    <span>Hudud: {selectedSupplierObj.region}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsProfileModalOpen(true)}
                className="px-3 py-1.5 bg-white hover:bg-stone-100 text-stone-800 rounded-lg border border-stone-300 font-bold text-xs flex items-center gap-1 shadow-2xs cursor-pointer"
              >
                <span>To‘liq profil</span>
                <ExternalLink className="w-3 h-3 text-stone-400" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 2. MAIN WORKSPACE: Categories + Catalog (Grid/List/Compact) + Cart */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 flex-1 min-h-[560px]">
        {/* COLUMN 1: Categories (3 / 12 on Desktop) */}
        <div className="hidden lg:flex col-span-3 bg-stone-50 border border-stone-200 rounded-2xl p-3 flex-col space-y-3 overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black text-stone-500 uppercase tracking-wider">
              Kategoriyalar ({categoryList.length - 1})
            </span>
          </div>

          <div className="space-y-1 overflow-y-auto pr-1 flex-1">
            {categoryList.map((catKey) => {
              const count =
                catKey === 'ALL'
                  ? activeProductsPool.length
                  : categoryStats[catKey] || 0;
              const isSelected = selectedCategory === catKey;
              const displayName = catKey === 'ALL' ? 'Barcha tovarlar' : catKey;

              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setSelectedCategory(catKey)}
                  className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'text-stone-700 hover:bg-stone-200/70'
                  }`}
                >
                  <span className="truncate pr-1">{displayName}</span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* COLUMN 2: Visual Products Catalog (5 / 12 on Desktop) */}
        <div className="col-span-12 lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-3 flex flex-col space-y-3 overflow-hidden">
          {/* Smart Search Bar */}
          <div className="relative shrink-0">
            <input
              type="text"
              placeholder="Mahsulot nomi, shtrix-kodi yoki SKU..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-2 bg-stone-50 border border-stone-300 rounded-xl text-xs font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500"
            />
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-600 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Status count & Catalog Add Action */}
          <div className="flex items-center justify-between text-[11px] text-stone-500 px-1 shrink-0">
            <span>
              Topildi: <b className="text-stone-900">{filteredProducts.length}</b> ta tovar
            </span>
            {selectedSupplierObj && (
              <button
                type="button"
                onClick={() => setIsProfileModalOpen(true)}
                className="text-red-600 font-bold hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Katalogga yangi tovar biriktirish</span>
              </button>
            )}
          </div>

          {/* EMPTY STATE: Prompt to choose supplier when neither is selected */}
          {!selectedSupplierObj && !isBrowsingAllCatalog ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 bg-stone-50/60 rounded-2xl border-2 border-dashed border-stone-200">
              <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
                <Building2 className="w-8 h-8" />
              </div>
              <div className="max-w-xs space-y-1">
                <h3 className="font-bold text-stone-900 text-sm">
                  Avval yetkazib beruvchini tanlang
                </h3>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Real supermarket qoidasi: Har bir kirim aniq bir yetkazib beruvchiga biriktiriladi.
                </p>
              </div>

              {/* Quick Supplier Chips */}
              <div className="w-full max-w-sm space-y-1.5 pt-2">
                <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                  Tezkor tanlash:
                </span>
                <div className="flex flex-wrap gap-1.5 justify-center">
                  {supplierList.slice(0, 6).map((sup) => (
                    <button
                      key={sup.id}
                      type="button"
                      onClick={() => handleSelectSupplier(sup)}
                      className="px-2.5 py-1.5 bg-white hover:bg-red-50 hover:border-red-300 border border-stone-200 rounded-xl text-xs font-bold text-stone-800 transition-all cursor-pointer shadow-2xs"
                    >
                      {sup.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setIsBrowsingAllCatalog(true)}
                  className="px-4 py-2 bg-stone-800 hover:bg-stone-900 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm"
                >
                  Barcha tovarlar bazasidan qidirish (Katalog)
                </button>
              </div>
            </div>
          ) : isLoadingCatalog ? (
            <div className="flex-1 flex items-center justify-center text-xs text-stone-400">
              Katalog yuklanmoqda...
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-stone-400 text-xs">
              <Package className="w-10 h-10 text-stone-300 mb-2" />
              <span>Ushbu yetkazib beruvchi katalogida tovarlar topilmadi.</span>
              {selectedSupplierObj && (
                <button
                  type="button"
                  onClick={() => setIsProfileModalOpen(true)}
                  className="mt-2 text-red-600 font-bold hover:underline"
                >
                  + Katalogga tovar qo‘shish
                </button>
              )}
            </div>
          ) : (
            /* ============================================================== */
            /* VIEW MODES: Grid vs List vs Compact                           */
            /* ============================================================== */
            <div className="flex-1 overflow-y-auto pr-1">
              {/* MODE 1: GRID VIEW */}
              {viewMode === 'grid' && (
                <div className="grid grid-cols-2 gap-2.5 content-start">
                  {filteredProducts.map((p) => {
                    const inCart = cartItems.find((it) => it.productId === p.id);
                    const lastCost =
                      (p as any).supplier_cost_price ??
                      p.last_purchase_cost ??
                      p.cost_price ??
                      0;

                    return (
                      <div
                        key={p.id}
                        onClick={() => {
                          if (!inCart) handleAddProduct(p);
                        }}
                        className={`group relative p-2.5 rounded-2xl border transition-all flex flex-col justify-between ${
                          inCart
                            ? 'bg-red-50/70 border-red-300 ring-2 ring-red-500/30 shadow-xs'
                            : 'bg-white border-stone-200 hover:border-red-300 hover:shadow-2xs cursor-pointer'
                        }`}
                      >
                        {inCart && (
                          <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black shadow-xs z-10 flex items-center gap-0.5">
                            <span>✓</span>
                            <span>
                              {inCart.quantity} {inCart.unit}
                            </span>
                          </div>
                        )}

                        <div className="flex items-start gap-2">
                          <img
                            src={p.image || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=120'}
                            alt=""
                            className="w-12 h-12 object-cover rounded-xl border border-stone-100 shrink-0 bg-stone-50"
                          />
                          <div className="min-w-0 flex-1">
                            <h4 className="font-bold text-xs text-stone-900 leading-snug line-clamp-2">
                              {p.name_uz || p.nameUz || p.name}
                            </h4>
                            <div className="text-[10px] text-stone-400 font-mono mt-0.5 truncate">
                              {p.barcode ? `№ ${p.barcode}` : p.sku || 'Kodsiz'}
                            </div>
                          </div>
                        </div>

                        {/* Direct In-Card Quantity Management (Zero Scroll to Cart) */}
                        {inCart ? (
                          <div className="mt-2 pt-2 border-t border-red-200 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-stone-500 font-semibold">Kirim summasi:</span>
                              <span className="font-black text-red-700 font-mono">
                                {((inCart.quantity || 1) * (inCart.costPrice || 0)).toLocaleString()} so‘m
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-1 bg-white p-1 rounded-xl border border-red-200 shadow-2xs">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDecrement(p);
                                  }}
                                  className="w-7 h-7 rounded-lg bg-stone-100 hover:bg-red-50 text-stone-700 hover:text-red-600 flex items-center justify-center font-bold text-xs transition-colors cursor-pointer"
                                  title="Kamaytirish"
                                >
                                  {inCart.quantity <= 1 ? (
                                    <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                  ) : (
                                    <Minus className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  value={inCart.quantity}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => handleSetQuantity(p, Number(e.target.value))}
                                  className="w-12 h-7 text-center font-black font-mono text-xs bg-stone-50 border border-stone-200 rounded-lg outline-none focus:bg-white focus:ring-1 focus:ring-red-500"
                                />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleIncrement(p);
                                  }}
                                  className="w-7 h-7 rounded-lg bg-red-600 hover:bg-red-700 text-white flex items-center justify-center font-bold text-xs shadow-2xs transition-colors cursor-pointer"
                                  title="Oshirish"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(p);
                                }}
                                className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                title="Olib tashlash"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-2 pt-2 border-t border-stone-100 flex items-end justify-between">
                            <div>
                              <div className="text-[10px] text-stone-500">
                                Qoldiq:{' '}
                                <b className="text-stone-800 font-mono">
                                  {p.stock_quantity ?? (p as any).stockQuantity ?? 0} {p.unit || 'dona'}
                                </b>
                              </div>
                              <div className="text-xs font-mono font-bold text-red-600">
                                {lastCost > 0
                                  ? `${lastCost.toLocaleString()} so‘m`
                                  : `${(p.price || 0).toLocaleString()} so‘m`}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddProduct(p);
                              }}
                              className="w-7 h-7 rounded-lg bg-red-600 text-white flex items-center justify-center hover:bg-red-700 active:scale-95 transition-all shadow-xs cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* MODE 2: LIST VIEW (Vertical full-width) */}
              {viewMode === 'list' && (
                <div className="space-y-2">
                  {filteredProducts.map((p) => {
                    const inCart = cartItems.find((it) => it.productId === p.id);
                    const lastCost =
                      (p as any).supplier_cost_price ??
                      p.last_purchase_cost ??
                      p.cost_price ??
                      0;

                    return (
                      <div
                        key={p.id}
                        onClick={() => {
                          if (!inCart) handleAddProduct(p);
                        }}
                        className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                          inCart
                            ? 'bg-red-50/70 border-red-300 ring-1 ring-red-400 shadow-xs'
                            : 'bg-white border-stone-200 hover:bg-stone-50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <img
                            src={p.image || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=120'}
                            alt=""
                            className="w-10 h-10 object-cover rounded-lg border border-stone-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <h4 className="font-bold text-xs text-stone-900 truncate">
                              {p.name_uz || p.nameUz || p.name}
                            </h4>
                            <div className="text-[10px] text-stone-400 font-mono flex items-center gap-2 mt-0.5">
                              <span>Shtrix: {p.barcode || '—'}</span>
                              <span>•</span>
                              <span>
                                Qoldiq: {p.stock_quantity ?? (p as any).stockQuantity ?? 0} {p.unit || 'dona'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {inCart ? (
                          <div className="flex items-center gap-2.5 shrink-0">
                            <div className="text-right">
                              <span className="text-xs font-black font-mono text-red-600 block">
                                {((inCart.quantity || 1) * (inCart.costPrice || 0)).toLocaleString()} so‘m
                              </span>
                              <span className="text-[10px] text-stone-500 font-semibold">
                                {inCart.quantity} {inCart.unit}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-red-200 shadow-2xs">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDecrement(p);
                                }}
                                className="w-7 h-7 rounded-lg bg-stone-100 hover:bg-red-50 text-stone-700 hover:text-red-600 flex items-center justify-center font-bold text-xs shadow-2xs transition-colors cursor-pointer"
                              >
                                {inCart.quantity <= 1 ? (
                                  <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                ) : (
                                  <Minus className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <input
                                type="number"
                                min="1"
                                value={inCart.quantity}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => handleSetQuantity(p, Number(e.target.value))}
                                className="w-12 h-7 text-center font-black font-mono text-xs bg-stone-50 border border-stone-200 rounded-lg outline-none"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleIncrement(p);
                                }}
                                className="w-7 h-7 rounded-lg bg-red-600 hover:bg-red-700 text-white flex items-center justify-center font-bold text-xs shadow-2xs transition-colors cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(p);
                                }}
                                className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                title="Olib tashlash"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <span className="text-xs font-bold font-mono text-red-600 block">
                                {lastCost > 0
                                  ? `${lastCost.toLocaleString()} so‘m`
                                  : `${(p.price || 0).toLocaleString()} so‘m`}
                              </span>
                              <span className="text-[10px] text-stone-400">
                                Sotuv: {p.price.toLocaleString()} so‘m
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddProduct(p);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold flex items-center gap-1 hover:bg-red-700 active:scale-95 shadow-2xs cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Qo‘shish</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* MODE 3: COMPACT VIEW (Horizontal dense table for rapid entry) */}
              {viewMode === 'compact' && (
                <div className="border border-stone-200 rounded-xl overflow-hidden bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 text-[10px] font-bold uppercase">
                      <tr>
                        <th className="py-2 px-2.5">Tovar</th>
                        <th className="py-2 px-2">Shtrix-kod</th>
                        <th className="py-2 px-2">Xarid narx</th>
                        <th className="py-2 px-2">Qoldiq</th>
                        <th className="py-2 px-2 text-right">Miqdor / Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {filteredProducts.map((p) => {
                        const inCart = cartItems.find((it) => it.productId === p.id);
                        const lastCost =
                          (p as any).supplier_cost_price ??
                          p.last_purchase_cost ??
                          p.cost_price ??
                          0;

                        return (
                          <tr
                            key={p.id}
                            className={`transition-colors ${
                              inCart ? 'bg-red-50/70 font-semibold' : 'hover:bg-stone-50'
                            }`}
                          >
                            <td className="py-2 px-2.5">
                              <span className="font-bold text-stone-900 block truncate max-w-[180px]">
                                {p.name_uz || p.nameUz || p.name}
                              </span>
                            </td>
                            <td className="py-2 px-2 font-mono text-[10px] text-stone-500">
                              {p.barcode || '—'}
                            </td>
                            <td className="py-2 px-2 font-mono font-bold text-red-600">
                              {lastCost > 0 ? lastCost.toLocaleString() : (p.price || 0).toLocaleString()}
                            </td>
                            <td className="py-2 px-2 text-stone-600 text-[11px]">
                              {p.stock_quantity ?? (p as any).stockQuantity ?? 0} {p.unit || 'dona'}
                            </td>
                            <td className="py-2 px-2 text-right">
                              {inCart ? (
                                <div className="inline-flex items-center gap-1 bg-white p-0.5 rounded-lg border border-red-200 shadow-2xs">
                                  <button
                                    type="button"
                                    onClick={() => handleDecrement(p)}
                                    className="w-5 h-5 rounded bg-stone-100 hover:bg-red-50 text-stone-700 hover:text-red-600 flex items-center justify-center text-xs cursor-pointer"
                                  >
                                    {inCart.quantity <= 1 ? (
                                      <Trash2 className="w-3 h-3 text-red-500" />
                                    ) : (
                                      <Minus className="w-3 h-3" />
                                    )}
                                  </button>
                                  <input
                                    type="number"
                                    min="1"
                                    value={inCart.quantity}
                                    onChange={(e) => handleSetQuantity(p, Number(e.target.value))}
                                    className="w-10 h-5 text-center font-bold font-mono text-xs bg-stone-50 border border-stone-200 rounded outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleIncrement(p)}
                                    className="w-5 h-5 rounded bg-red-600 hover:bg-red-700 text-white flex items-center justify-center text-xs cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(p)}
                                    className="p-0.5 text-stone-400 hover:text-red-600 cursor-pointer"
                                    title="Olib tashlash"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleAddProduct(p)}
                                  className="p-1 rounded bg-red-600 hover:bg-red-700 text-white inline-flex items-center justify-center cursor-pointer shadow-2xs"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* COLUMN 3: Inbound Receiving Cart & Invoicing (4 / 12 on Desktop) */}
        <div className="col-span-12 lg:col-span-4 bg-stone-50 border border-stone-200 rounded-2xl p-3 flex flex-col justify-between overflow-hidden shadow-xs">
          <div className="flex items-center justify-between border-b border-stone-200 pb-2 mb-2">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-red-600" />
              <h3 className="font-black text-xs text-stone-900 uppercase">
                Kirim Savatchasi ({cartItems.length})
              </h3>
            </div>
            {cartItems.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="text-[11px] text-red-600 hover:underline font-bold cursor-pointer"
              >
                Tozalash
              </button>
            )}
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[220px]">
            {cartItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-stone-400 text-xs">
                <ShoppingBag className="w-8 h-8 text-stone-300 mb-2" />
                <span>Savatcha bo‘sh. Katalogdan tovarlarni tanlang.</span>
              </div>
            ) : (
              cartItems.map((item) => {
                const itemGross = Math.round((item.quantity || 1) * (item.costPrice || 0));
                const itemDiscount = Number(item.discountAmount) || 0;
                const itemNet = Math.max(0, itemGross - itemDiscount);
                const mult = item.unitsPerPackage || item.packageMultiplier || 1;
                const totalUnits = mult > 1 ? (item.quantity || 1) * mult : (item.quantity || 1);
                const profitPerUnit = Math.max(0, (item.salePrice || 0) - (item.costPrice || 0));
                const totalProfit = profitPerUnit * totalUnits;
                const markupPercent =
                  item.costPrice > 0
                    ? Math.round((((item.salePrice || 0) - item.costPrice) / item.costPrice) * 100)
                    : 0;

                return (
                  <div
                    key={item.cartItemId}
                    className="p-3 bg-white rounded-xl border border-stone-200 shadow-2xs space-y-2.5 transition-all"
                  >
                    {/* Item Header: Name, Barcode, Badges, Expand Toggle & Delete */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="font-black text-xs text-stone-900 truncate">
                            {item.productName}
                          </h4>
                          {item.packageType && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-red-100 text-red-700">
                              {item.packageType}
                              {mult > 1 ? ` (${mult} dona)` : ''}
                            </span>
                          )}
                          {item.categoryName && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-stone-100 text-stone-600">
                              {item.categoryName}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 text-[10px] text-stone-400 font-mono">
                          <span>{item.barcode || item.sku || 'Kodsiz'}</span>
                          {item.supplierName && (
                            <span className="text-stone-500 font-sans truncate">
                              • {item.supplierName}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateItem(item.cartItemId, { isExpanded: !item.isExpanded })
                          }
                          className={`p-1 rounded-lg transition-colors cursor-pointer flex items-center gap-0.5 text-[10px] font-bold ${
                            item.isExpanded
                              ? 'bg-red-50 text-red-600'
                              : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                          }`}
                          title={item.isExpanded ? 'Yig‘ish' : 'Batafsil sozlash'}
                        >
                          {item.isExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Yopish</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Sozlash</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.cartItemId)}
                          className="p-1 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          title="Savatchadan o‘chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Quick Row: Quantity, Unit Cost, and Line Total */}
                    <div className="grid grid-cols-12 gap-2 pt-1 border-t border-stone-100 items-center">
                      {/* Quantity [-] [input] [+] */}
                      <div className="col-span-5">
                        <label className="block text-[9px] font-bold text-stone-500 uppercase">
                          Soni ({item.packageType || item.unit || 'dona'})
                        </label>
                        <div className="flex items-center gap-1 mt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (item.quantity > 1) {
                                handleUpdateItem(item.cartItemId, { quantity: item.quantity - 1 });
                              } else {
                                handleRemoveItem(item.cartItemId);
                              }
                            }}
                            className="w-6 h-6 rounded bg-stone-100 text-stone-700 flex items-center justify-center font-bold text-xs hover:bg-stone-200 cursor-pointer"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) =>
                              handleUpdateItem(item.cartItemId, {
                                quantity: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-12 py-1 px-1 text-center font-bold font-mono text-xs border border-stone-200 rounded outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateItem(item.cartItemId, { quantity: item.quantity + 1 })
                            }
                            className="w-6 h-6 rounded bg-red-600 hover:bg-red-700 text-white flex items-center justify-center font-bold text-xs cursor-pointer shadow-2xs"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Cost Price */}
                      <div className="col-span-4">
                        <label className="block text-[9px] font-bold text-stone-500 uppercase">
                          Xarid narxi (so‘m)
                        </label>
                        <input
                          type="number"
                          value={item.costPrice}
                          onChange={(e) =>
                            handleUpdateItem(item.cartItemId, {
                              costPrice: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full py-1 px-2 font-bold font-mono text-xs border border-stone-200 rounded outline-none mt-0.5"
                        />
                      </div>

                      {/* Quick Line Net Total */}
                      <div className="col-span-3 text-right">
                        <label className="block text-[9px] font-bold text-stone-400 uppercase">
                          Jami xarid
                        </label>
                        <span className="font-black font-mono text-xs text-stone-900 block mt-1">
                          {itemNet.toLocaleString()} so‘m
                        </span>
                      </div>
                    </div>

                    {/* Quick Financial Insight Badge */}
                    <div className="flex items-center justify-between text-[10px] px-2 py-1 bg-stone-50 rounded-lg text-stone-600">
                      <span>
                        Sotuv: <b className="text-stone-900 font-mono">{(item.salePrice || 0).toLocaleString()} so‘m</b>
                      </span>
                      <span>
                        Ustama:{' '}
                        <b
                          className={`font-mono ${
                            markupPercent >= 15
                              ? 'text-emerald-700'
                              : markupPercent > 0
                              ? 'text-amber-700'
                              : 'text-red-600'
                          }`}
                        >
                          +{markupPercent}%
                        </b>
                      </span>
                      {mult > 1 && (
                        <span className="text-stone-500 font-bold">
                          Jami: <b className="text-red-700 font-mono">{totalUnits}</b> dona
                        </span>
                      )}
                    </div>

                    {/* EXPANDED SECTION: Packaging, Packaging multiplier, Selling price, Discount, Expiry & Profit */}
                    {item.isExpanded && (
                      <div className="pt-2 border-t border-dashed border-stone-200 space-y-2.5 bg-stone-50/80 -mx-3 -mb-3 p-3 rounded-b-xl animate-in fade-in duration-150">
                        {/* Packaging Controls */}
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[9px] font-bold text-stone-600 uppercase mb-0.5">
                              Qadoqlanish turi
                            </label>
                            <select
                              value={item.packageType || 'dona'}
                              onChange={(e) => {
                                const newType = e.target.value;
                                let defaultMult = 1;
                                if (newType === 'karobka') defaultMult = 12;
                                else if (newType === 'blok') defaultMult = 10;
                                else if (newType === 'pachka') defaultMult = 10;
                                else if (newType === 'qop') defaultMult = 50;
                                handleUpdateItem(item.cartItemId, {
                                  packageType: newType,
                                  unitsPerPackage: defaultMult,
                                  packageMultiplier: defaultMult,
                                });
                              }}
                              className="w-full py-1 px-1.5 text-xs bg-white border border-stone-300 rounded-lg font-bold text-stone-800 outline-none"
                            >
                              <option value="dona">Dona</option>
                              <option value="pachka">Pachka</option>
                              <option value="blok">Blok</option>
                              <option value="karobka">Karobka</option>
                              <option value="kg">Kilogramm (kg)</option>
                              <option value="g">Gramm (g)</option>
                              <option value="litr">Litr</option>
                              <option value="ml">Millilitr (ml)</option>
                              <option value="qop">Qop</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[9px] font-bold text-stone-600 uppercase mb-0.5">
                              1 qadoqdagi soni (birlik)
                            </label>
                            <input
                              type="number"
                              min="1"
                              value={item.unitsPerPackage || 1}
                              onChange={(e) =>
                                handleUpdateItem(item.cartItemId, {
                                  unitsPerPackage: Math.max(1, Number(e.target.value) || 1),
                                  packageMultiplier: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-full py-1 px-2 text-xs font-bold font-mono bg-white border border-stone-300 rounded-lg outline-none"
                            />
                            {mult > 1 && (
                              <span className="text-[9px] text-stone-500 block mt-0.5">
                                = {item.quantity} × {mult} = <b>{totalUnits}</b> dona qoldiqqa kiradi
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Retail Sale Price & Discount */}
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[9px] font-bold text-stone-600 uppercase mb-0.5">
                              Sotuv narxi (so‘m)
                            </label>
                            <input
                              type="number"
                              value={item.salePrice}
                              onChange={(e) =>
                                handleUpdateItem(item.cartItemId, {
                                  salePrice: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full py-1 px-2 text-xs font-black font-mono bg-white border border-stone-300 rounded-lg outline-none text-emerald-800"
                            />
                          </div>

                          <div>
                            <label className="block text-[9px] font-bold text-stone-600 uppercase mb-0.5">
                              Nakladnoy chegirmasi (so‘m)
                            </label>
                            <input
                              type="number"
                              min="0"
                              placeholder="0"
                              value={item.discountAmount || ''}
                              onChange={(e) =>
                                handleUpdateItem(item.cartItemId, {
                                  discountAmount: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-full py-1 px-2 text-xs font-bold font-mono bg-white border border-stone-300 rounded-lg outline-none text-red-600"
                            />
                          </div>
                        </div>

                        {/* Expiry Date & Batch/Lot */}
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[9px] font-bold text-stone-600 uppercase mb-0.5 flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-stone-400" />
                              Yaroqlilik muddati
                            </label>
                            <input
                              type="date"
                              value={item.expiryDate || ''}
                              onChange={(e) =>
                                handleUpdateItem(item.cartItemId, { expiryDate: e.target.value })
                              }
                              className="w-full py-1 px-1.5 text-xs bg-white border border-stone-300 rounded-lg outline-none font-semibold text-stone-800"
                            />
                          </div>

                          <div>
                            <label className="block text-[9px] font-bold text-stone-600 uppercase mb-0.5">
                              Partiya raqami
                            </label>
                            <input
                              type="text"
                              placeholder="BATCH-1001"
                              value={item.batchNumber || ''}
                              onChange={(e) =>
                                handleUpdateItem(item.cartItemId, { batchNumber: e.target.value })
                              }
                              className="w-full py-1 px-2 text-xs font-mono bg-white border border-stone-300 rounded-lg outline-none font-semibold text-stone-800"
                            />
                          </div>
                        </div>

                        {/* Calculated Profit Summary Card */}
                        <div className="p-2 bg-white rounded-lg border border-stone-200 grid grid-cols-2 gap-2 text-[10px]">
                          <div>
                            <span className="text-stone-400 block">1 birlik foyda:</span>
                            <span className="font-black font-mono text-emerald-700">
                              +{profitPerUnit.toLocaleString()} so‘m
                            </span>
                          </div>
                          <div>
                            <span className="text-stone-400 block">Kutilgan jami foyda:</span>
                            <span className="font-black font-mono text-emerald-800">
                              +{totalProfit.toLocaleString()} so‘m
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Cart Summary & Invoicing Parameters */}
          <div className="pt-3 border-t border-stone-200 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[9px] font-bold text-stone-600 uppercase mb-0.5">
                  Faktura №
                </label>
                <input
                  type="text"
                  placeholder="NK-1001"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs bg-white border border-stone-300 rounded-lg outline-none font-semibold"
                />
              </div>
              <div>
                <label className="block text-[9px] font-bold text-stone-600 uppercase mb-0.5">
                  Filial (Qabul punkti)
                </label>
                <select
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs bg-white border border-stone-300 rounded-lg outline-none font-bold text-stone-800"
                >
                  {branchOptions.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* STRICT 6 PAYMENT CHANNELS ONLY */}
            <div>
              <label className="block text-[9px] font-bold text-stone-600 uppercase mb-0.5 flex items-center justify-between">
                <span>To‘lov usuli (Faqat 6 ta asosiy kanal)</span>
                {paymentSelection === 'SPLIT' && (
                  <span className="text-red-600 font-extrabold text-[10px]">Aralash to‘lov</span>
                )}
              </label>
              <select
                value={paymentSelection}
                onChange={(e) => setPaymentSelection(e.target.value as InboundPaymentChannel)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-stone-300 rounded-xl outline-none font-bold text-stone-900 shadow-2xs focus:border-red-500"
              >
                <option value="TODAY_CASH">💵 Naqd pul (Bugungi kassadan)</option>
                <option value="CLICK">📱 Click</option>
                <option value="BANK_TRANSFER">🏦 Bank hisob raqamidan o‘tkazma</option>
                <option value="OLD_CASH">🪙 Eski mablag‘ (Firmadagi oldingi pul)</option>
                <option value="DEBT">📒 Qarz (Firma mahsulotni qarzga beradi)</option>
                <option value="SPLIT">⚡ Aralash to‘lov (Split Payment)</option>
              </select>
            </div>

            {/* Interactive Split Payments Drawer */}
            {paymentSelection === 'SPLIT' && (
              <div className="p-3 bg-red-50/50 border border-red-200 rounded-xl space-y-2.5 animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black text-red-900 uppercase">
                    Aralash to‘lov taqsimoti
                  </span>
                  <button
                    type="button"
                    onClick={handleAddSplitRow}
                    className="text-[10px] font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Usul qo‘shish</span>
                  </button>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                  {splitRows.map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center gap-1.5 bg-white p-1.5 rounded-lg border border-red-200 shadow-2xs text-xs"
                    >
                      <select
                        value={row.channel}
                        onChange={(e) =>
                          handleUpdateSplitRow(row.id, {
                            channel: e.target.value as any,
                          })
                        }
                        className="flex-1 py-1 px-1 bg-stone-50 border border-stone-200 rounded text-[11px] font-bold text-stone-800 outline-none"
                      >
                        <option value="TODAY_CASH">💵 Naqd pul (Bugungi kassadan)</option>
                        <option value="CLICK">📱 Click</option>
                        <option value="BANK_TRANSFER">🏦 Bank o‘tkazmasi</option>
                        <option value="OLD_CASH">🪙 Eski mablag‘</option>
                        <option value="DEBT">📒 Qarz</option>
                      </select>

                      <input
                        type="number"
                        min="0"
                        placeholder="Summa"
                        value={row.amount || ''}
                        onChange={(e) =>
                          handleUpdateSplitRow(row.id, {
                            amount: Number(e.target.value) || 0,
                          })
                        }
                        className="w-24 py-1 px-1.5 bg-stone-50 border border-stone-200 rounded text-[11px] font-black font-mono text-stone-900 outline-none text-right"
                      />

                      <button
                        type="button"
                        onClick={() => handleRemoveSplitRow(row.id)}
                        className="p-1 text-stone-400 hover:text-red-600 cursor-pointer"
                        title="Olib tashlash"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Split Balance Summary */}
                <div className="pt-2 border-t border-red-200 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-1.5 bg-white rounded-lg border border-stone-200">
                    <span className="text-[10px] text-stone-500 block">Kiritilgan to‘lov:</span>
                    <span className="font-black text-stone-900 font-mono">
                      {splitBreakdown.totalAllocated.toLocaleString()} so‘m
                    </span>
                  </div>
                  <div
                    className={`p-1.5 rounded-lg border ${
                      splitBreakdown.difference === 0
                        ? 'bg-emerald-50 border-emerald-300'
                        : 'bg-amber-50 border-amber-300'
                    }`}
                  >
                    <span className="text-[10px] text-stone-500 block">Farq (yetishmovchilik):</span>
                    <span
                      className={`font-black font-mono ${
                        splitBreakdown.difference === 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {splitBreakdown.difference === 0
                        ? '0 so‘m (To‘g‘ri)'
                        : `${splitBreakdown.difference.toLocaleString()} so‘m`}
                    </span>
                  </div>
                </div>

                {splitBreakdown.debt > 0 && selectedSupplierObj && (
                  <p className="text-[10px] text-amber-700 leading-tight">
                    ℹ️ <b>{splitBreakdown.debt.toLocaleString()} so‘m</b> qarz “
                    {selectedSupplierObj.name}” firmasining qarz hisobiga yoziladi.
                  </p>
                )}
              </div>
            )}

            {/* COMPREHENSIVE FINANCIAL SUMMARY */}
            <div className="p-2.5 bg-stone-100 border border-stone-200 rounded-xl space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-stone-600 text-[11px]">
                <span>Jami tovar summasi (Gross):</span>
                <span className="font-mono font-bold text-stone-800">
                  {grossInboundCost.toLocaleString()} so‘m
                </span>
              </div>
              {totalItemDiscounts > 0 && (
                <div className="flex items-center justify-between text-red-600 text-[11px]">
                  <span>Nakladnoy chegirmasi:</span>
                  <span className="font-mono font-bold">
                    -{totalItemDiscounts.toLocaleString()} so‘m
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between pt-1 border-t border-stone-200 font-bold text-stone-900 text-xs">
                <span>Yakuniy to‘lov (Net):</span>
                <span className="font-black text-sm font-mono text-stone-950">
                  {totalInboundCost.toLocaleString()} so‘m
                </span>
              </div>
            </div>

            {/* CRITICAL DAILY CASH REGISTER RULE: BUGUNGI KASSA CHIQIMI CARD */}
            <div className="p-2.5 bg-emerald-50 border-2 border-emerald-500 rounded-xl space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-emerald-950 uppercase flex items-center gap-1.5">
                  <Banknote className="w-4 h-4 text-emerald-600" />
                  Bugungi kassadan naqd chiqim:
                </span>
                <span className="text-sm font-black text-emerald-900 font-mono">
                  {todayCashExpenseImpact.toLocaleString()} so‘m
                </span>
              </div>
              <p className="text-[10px] text-emerald-800 leading-tight">
                ℹ️ Faqat ushbu naqd pul bugungi kassa chiqimiga yoziladi. Click, Bank o‘tkazmasi, Eski mablag‘ va Qarz bugungi kassa qoldig‘iga daxl qilmaydi (0 so‘m).
              </p>
            </div>

            {/* Expected Gross Profit Card */}
            <div className="flex items-center justify-between p-2 bg-indigo-50 border border-indigo-200 rounded-xl">
              <span className="text-[11px] font-bold text-indigo-900 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
                Kutilayotgan yalpi foyda:
              </span>
              <span className="text-xs font-black text-indigo-900 font-mono">
                +{totalExpectedGrossProfit.toLocaleString()} so‘m
              </span>
            </div>

            {/* Confirm Submit Button */}
            <button
              type="button"
              onClick={handleSubmitInbound}
              disabled={isSaving || cartItems.length === 0}
              className="w-full py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black shadow-md shadow-red-600/20 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSaving ? 'Saqlanmoqda...' : 'Kirimni tasdiqlash'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. MODALS: Supplier Profile & Supplier Audit                   */}
      {/* ============================================================== */}
      <SupplierProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        supplier={selectedSupplierObj}
        onSupplierUpdated={(updated) => {
          setSelectedSupplierObj(updated);
          refreshSuppliers();
        }}
        onProductLinked={() => {
          if (selectedSupplierObj) {
            loadSupplierCatalog(selectedSupplierObj.id);
          }
        }}
      />

      <SupplierAuditModal
        isOpen={isAuditModalOpen}
        onClose={() => setIsAuditModalOpen(false)}
        onAuditFinished={() => {
          refreshSuppliers();
          if (selectedSupplierObj) {
            loadSupplierCatalog(selectedSupplierObj.id);
          }
        }}
      />
    </div>
  );
};
