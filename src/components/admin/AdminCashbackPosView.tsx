import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  QrCode,
  Search,
  Receipt,
  Coins,
  Gift,
  UserPlus,
  Printer,
  RefreshCw,
  Sliders,
  Wallet,
  CheckCircle2,
  Check,
  X,
  Plus,
  Trash2,
  Minus,
  Undo2,
  Sparkles,
  History,
  Camera,
  Loader2,
  AlertCircle,
  CheckCircle,
  Zap,
  Users,
  Store,
  Building2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { FastPosCheckoutView } from './pos/FastPosCheckoutView';
import { CashierManagementView } from './pos/CashierManagementView';
import { PremiumReceiptModal } from './pos/PremiumReceiptModal';
import { SaharReceiptData } from './pos/SaharReceiptDocument';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { cashbackService } from '../../services/cashbackService';
import { printingService } from '../../services/printingService';
import { PosCameraScannerModal } from './PosCameraScannerModal';
import { PosProductBarcodeScannerModal } from './PosProductBarcodeScannerModal';
import {
  Customer,
  Product,
  OfflineSaleItem,
  OfflineSaleRecord,
  CashbackLedgerEntry,
  CashbackSettings,
  CustomerLookupResult,
  PosPrinter,
} from '../../types';

interface AdminCashbackPosViewProps {
  cashierName?: string;
  cashierId?: string;
  branchName?: string;
  branchId?: string;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AdminCashbackPosView: React.FC<AdminCashbackPosViewProps> = ({
  cashierName = 'Kassir',
  cashierId = 'kassir-1',
  branchName = 'Bosh do‘kon',
  branchId,
  showToast,
}) => {
  const { navigate, adminUser } = useApp();
  const isSuperAdmin = adminUser?.role === 'super_admin';
  const activeBranches = useMemo(() => db.getBranches(false), []);
  const initialResolvedBranchId = useMemo(() => {
    if (branchId) return branchId;
    if (adminUser?.branch_id) return adminUser.branch_id;
    if (branchName) {
      const matched = db.resolveBranchRef(branchName);
      if (matched?.id) return matched.id;
    }
    return activeBranches[0]?.id || db.getDefaultBranchId();
  }, [branchId, adminUser?.branch_id, branchName, activeBranches]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(initialResolvedBranchId);
  const effectiveBranchId = isSuperAdmin
    ? selectedBranchId || initialResolvedBranchId
    : (adminUser?.branch_id || branchId || initialResolvedBranchId);
  const effectiveBranchObj = useMemo(
    () => activeBranches.find((b) => b.id === effectiveBranchId) || db.getBranchById(effectiveBranchId),
    [activeBranches, effectiveBranchId]
  );
  const effectiveBranchName = effectiveBranchObj?.name || branchName || 'Bosh do‘kon';
  const [branchInventoryMap, setBranchInventoryMap] = useState<
    Record<string, { available_quantity: number; sale_price: number; cost_price?: number; status?: string }>
  >({});

  // Navigation sub-tabs
  const [activeTab, setActiveTab] = useState<'POS' | 'SALES' | 'LEDGER' | 'SETTINGS' | 'CASHIERS'>('POS');

  // Customer search & selection
  const [searchQuery, setSearchQuery] = useState('');
  const [, setLookupResult] = useState<CustomerLookupResult | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerBalance, setCustomerBalance] = useState<number>(0);
  const [customerTier, setCustomerTier] = useState<string>('BRONZE');
  const [isSearching, setIsSearching] = useState(false);
  const [showCameraScanner, setShowCameraScanner] = useState<boolean>(false);
  const [showProductBarcodeScanner, setShowProductBarcodeScanner] = useState<boolean>(false);

  // Quick Register Modal
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('+998 ');

  // POS Cart & Total
  const [products, setProducts] = useState<Product[]>([]);
  const [cartItems, setCartItems] = useState<
    Array<{ product: Product; quantity: number; unitPrice: number; total: number }>
  >([]);
  const [manualSaleAmount, setManualSaleAmount] = useState<number | ''>('');
  const [useCustomTotal, setUseCustomTotal] = useState(false);
  const [productSearch, setProductSearch] = useState('');

  // Cashback redemption
  const [cashbackToRedeem, setCashbackToRedeem] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<
    'CASH' | 'CARD' | 'CLICK' | 'PAYME' | 'SPLIT'
  >('CASH');
  const [splitCash, setSplitCash] = useState<number | ''>('');
  const [splitCard, setSplitCard] = useState<number | ''>('');
  const [posNote, setPosNote] = useState('');
  const [isSubmittingSale, setIsSubmittingSale] = useState(false);

  // Receipt Modal & Thermal Printing State
  const [completedSale, setCompletedSale] = useState<OfflineSaleRecord | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [printers, setPrinters] = useState<PosPrinter[]>([]);
  const [selectedPrinterId, setSelectedPrinterId] = useState<string>('');
  const [selectedPaperWidth, setSelectedPaperWidth] = useState<'58mm' | '80mm'>('80mm');
  const [isPrintingReceipt, setIsPrintingReceipt] = useState(false);
  const [receiptPrintResult, setReceiptPrintResult] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Customer QR View Modal
  const [customerQrData, setCustomerQrData] = useState<{
    payload: string;
    dataUrl: string;
    customer: Customer;
  } | null>(null);

  // Sales History Tab
  const [offlineSales, setOfflineSales] = useState<OfflineSaleRecord[]>([]);
  const [salesSearch, setSalesSearch] = useState('');
  const [salesDateFilter, setSalesDateFilter] = useState('');
  const [selectedSaleForRefund, setSelectedSaleForRefund] = useState<OfflineSaleRecord | null>(null);
  const [refundReason, setRefundReason] = useState('');

  // Ledger Tab
  const [ledgerEntries, setLedgerEntries] = useState<CashbackLedgerEntry[]>([]);
  const [ledgerFilterType, setLedgerFilterType] = useState<string>('ALL');

  // Manual Adjustment Modal
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustCustomerId, setAdjustCustomerId] = useState('');
  const [adjustAmount, setAdjustAmount] = useState<number | ''>('');
  const [adjustIsPositive, setAdjustIsPositive] = useState(true);
  const [adjustReason, setAdjustReason] = useState('');

  // Settings Tab
  const [settings, setSettings] = useState<CashbackSettings>(() => db.getCashbackSettings());
  const [savingSettings, setSavingSettings] = useState(false);

  // QR Scanner Input Ref
  const qrInputRef = useRef<HTMLInputElement>(null);

  const fetchBranchInventory = async (targetBranchId: string) => {
    if (!targetBranchId) return;
    try {
      const res = await fetch(`/api/admin/branches/${encodeURIComponent(targetBranchId)}/inventory`, {
        credentials: 'include',
        headers: authService.getAdminAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && Array.isArray(data.items)) {
          const nextMap: Record<
            string,
            { available_quantity: number; sale_price: number; cost_price?: number; status?: string }
          > = {};
          for (const item of data.items) {
            nextMap[item.product_id] = {
              available_quantity: Number(item.available_quantity ?? item.quantity ?? 0),
              sale_price: Number(item.sale_price ?? item.price ?? 0),
              cost_price: Number(item.cost_price ?? 0),
              status: item.status,
            };
          }
          setBranchInventoryMap(nextMap);
        }
      }
    } catch {
      // keep local db fallback
    }
  };

  // Initial Data Load
  const refreshData = () => {
    setProducts(db.getProducts());
    setOfflineSales(
      isSuperAdmin && !effectiveBranchId
        ? db.getOfflineSales()
        : db.getOfflineSales({ branchId: effectiveBranchId })
    );
    setLedgerEntries(db.getCashbackLedger());
    setSettings(db.getCashbackSettings());
    fetchBranchInventory(effectiveBranchId);

    // Load available Xprinters
    const pList = db.getPrinters();
    setPrinters(pList);
    const defReceipt = db.getDefaultPrinter('receipt') || pList[0];
    if (defReceipt && !selectedPrinterId) {
      setSelectedPrinterId(defReceipt.id);
      setSelectedPaperWidth(defReceipt.paperWidth || '80mm');
    }
  };

  useEffect(() => {
    refreshData();
  }, [effectiveBranchId]);

  const handleBranchChange = (nextBranchId: string) => {
    if (!isSuperAdmin || !nextBranchId) return;
    setSelectedBranchId(nextBranchId);
    setCartItems([]);
  };

  const getBranchStock = (prod: Product): number => {
    const remote = branchInventoryMap[prod.id];
    if (remote) return Number(remote.available_quantity ?? 0);
    if (db.getBranchInventory(effectiveBranchId).length > 0) {
      return db.getProductBranchAvailability(effectiveBranchId, prod.id).available_quantity;
    }
    return Number(prod.stock_quantity ?? prod.stockQuantity ?? 0);
  };

  const getBranchPrice = (prod: Product): number => {
    const remote = branchInventoryMap[prod.id];
    if (remote && remote.sale_price > 0) return Number(remote.sale_price);
    const view = db.getProductBranchView(effectiveBranchId, prod.id);
    return Number(view?.branch_sale_price ?? view?.price ?? prod.price ?? 0);
  };

  // Print Thermal Receipt Handler (via Xprinter / ESC-POS bridge)
  const handlePrintThermalReceipt = async (saleToPrint?: OfflineSaleRecord | null) => {
    const sale = saleToPrint || completedSale;
    if (!sale) return;

    setIsPrintingReceipt(true);
    setReceiptPrintResult(null);

    try {
      const receiptData = {
        receiptNumber: sale.receiptNumber || 'POS-0001',
        createdAt: sale.createdAt || sale.device_created_at || new Date().toISOString(),
        branch: sale.branch || effectiveBranchName || 'SAHAR.UZ Markaziy',
        cashierName: sale.cashierName || cashierName || 'Kassir',
        customerName: sale.customerName || 'Oddiy mijoz',
        customerPhone: sale.customerPhone,
        items: (sale.items || []).map((it) => ({
          productName: it.productName,
          quantity: it.quantity,
          price: it.price,
          total: it.total,
          weightVolume: (it as any).weightVolume || (it as any).weight_volume,
        })),
        totalAmount: sale.totalAmount,
        cashbackRedeemed: sale.cashbackRedeemed,
        netPaidAmount: sale.netPaidAmount,
        paymentMethod: sale.paymentMethod,
        cashbackEarned: sale.cashbackEarned,
      };

      const result = await printingService.printReceipt(receiptData, {
        printerId: selectedPrinterId,
        paperWidth: selectedPaperWidth,
        requestedBy: cashierName,
      });

      if (result.success) {
        setReceiptPrintResult({
          type: 'success',
          text: `Chek ${result.printerName || 'Xprinter'} orqali muvaffaqiyatli chop etildi!`,
        });
        notify(`Chek Xprinter'dan chop etildi`, 'success');
      } else {
        setReceiptPrintResult({
          type: 'error',
          text: result.error || 'Printerning aloqasida xatolik yuz berdi. Printer quvvati va tarmoq ulanishini tekshiring.',
        });
        notify(result.error || 'Chop etishda xatolik', 'error');
      }
    } catch (err: any) {
      setReceiptPrintResult({
        type: 'error',
        text: err.message || 'Chop etish xatosi',
      });
      notify(err.message || 'Chop etish xatosi', 'error');
    } finally {
      setIsPrintingReceipt(false);
    }
  };

  const notify = (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    if (showToast) {
      showToast(msg, type);
    } else {
      console.log(`[POS Toast ${type.toUpperCase()}] ${msg}`);
    }
  };

  // -------------------------------------------------------------
  // Customer Lookup Logic
  // -------------------------------------------------------------
  const handleCustomerFoundFromScanner = (
    cust: Customer,
    balance: number,
    tier: string,
    rawToken: string
  ) => {
    // CRITICAL: Cache customer in local database cache immediately!
    db.insertOrUpdateCustomer(cust);
    setSelectedCustomer(cust);
    setCustomerBalance(balance);
    setCustomerTier(tier || cust.loyaltyTier || 'BRONZE');
    setCashbackToRedeem(0);
    setSearchQuery(cust.phone || rawToken || cust.id);
    setShowCameraScanner(false);
  };

  const handleCustomerLookup = async (queryOverride?: string) => {
    const q = (queryOverride !== undefined ? queryOverride : searchQuery).trim();
    if (!q) {
      notify('Qidiruv uchun telefon raqam yoki QR kod kiriting', 'error');
      return;
    }

    setIsSearching(true);
    try {
      // Remote lookup syncs with server database (all Telegram and offline customers)
      const res = await cashbackService.lookupCustomerForPosRemote(q);
      setLookupResult(res);

      if (res.found && res.customer) {
        db.insertOrUpdateCustomer(res.customer);
        setSelectedCustomer(res.customer);
        setCustomerBalance(res.cashbackBalance);
        setCustomerTier(res.tier);
        setCashbackToRedeem(0);
        notify(`Mijoz topildi: ${res.customer.name}`, 'success');
      } else {
        setSelectedCustomer(null);
        setCustomerBalance(0);
        notify('Mijoz topilmadi', 'error');
      }
    } catch (err: any) {
      notify(err.message || 'Xatolik yuz berdi', 'error');
    } finally {
      setIsSearching(false);
    }
  };

  // Quick Register Customer
  const handleQuickRegister = () => {
    if (!newCustPhone.trim() || newCustPhone.trim() === '+998') {
      notify('Telefon raqamini to‘liq kiriting', 'error');
      return;
    }

    const reg = db.quickRegisterOfflineCustomer(
      newCustName.trim() || 'Mijoz',
      newCustPhone.trim(),
      cashierName
    );

    setSelectedCustomer(reg.customer);
    setCustomerBalance(db.getCashbackBalance(reg.customer.id));
    setCustomerTier(reg.customer.loyaltyTier || 'BRONZE');
    setShowRegisterModal(false);
    setNewCustName('');
    setNewCustPhone('+998 ');
    notify(`Yangi mijoz ro‘yxatdan o‘tkazildi! 5,000 so‘m keshbek berildi`, 'success');
    refreshData();
  };

  // -------------------------------------------------------------
  // Cart & Calculation Logic
  // -------------------------------------------------------------
  const addProductToCart = (prod: Product) => {
    const branchStock = getBranchStock(prod);
    const unitPrice = getBranchPrice(prod);
    const existing = cartItems.find((i) => i.product.id === prod.id);
    const currentQty = existing ? existing.quantity : 0;
    if (branchStock <= 0 || currentQty + 1 > branchStock) {
      notify(
        `❌ ${effectiveBranchName} filialida yetarli qoldiq yo‘q: ${prod.name_uz || prod.nameUz} (Mavjud: ${branchStock})`,
        'error'
      );
      return;
    }

    setCartItems((prev) => {
      const prevExisting = prev.find((i) => i.product.id === prod.id);
      if (prevExisting) {
        return prev.map((i) =>
          i.product.id === prod.id
            ? { ...i, quantity: i.quantity + 1, total: (i.quantity + 1) * i.unitPrice }
            : i
        );
      }
      return [
        ...prev,
        {
          product: prod,
          quantity: 1,
          unitPrice,
          total: unitPrice,
        },
      ];
    });
  };

  const handleBarcodeProductScanned = (
    prod: Product,
    quantityDelta: number = 1
  ): { success: boolean; reason?: string; currentCartQty?: number } => {
    if (useCustomTotal) {
      setUseCustomTotal(false);
    }

    const stock = getBranchStock(prod);
    const existing = cartItems.find((i) => i.product.id === prod.id);
    const currentQty = existing ? existing.quantity : 0;
    const targetQty = currentQty + quantityDelta;

    if (stock <= 0) {
      return {
        success: false,
        reason: `❌ ${effectiveBranchName} omborida qoldiq mavjud emas: ${prod.name_uz || prod.nameUz} (Qoldiq: 0)`,
      };
    }

    if (targetQty > stock) {
      return {
        success: false,
        reason: `⚠️ ${effectiveBranchName} filialida yetarli qoldiq yo‘q: ${prod.name_uz || prod.nameUz} (Mavjud: ${stock}, Savatda: ${currentQty})`,
      };
    }

    addProductToCart(prod);
    return { success: true, currentCartQty: targetQty };
  };

  const handleSearchEnterKey = async () => {
    const query = productSearch.trim();
    if (!query) return;

    // Check if entered text matches a barcode or product
    let matchedProduct: Product | null = null;
    try {
      const res = await fetch(`/api/products/by-barcode/${encodeURIComponent(query)}`);
      const data = await res.json();
      if (data && data.success && data.found && data.product) {
        matchedProduct = data.product;
      }
    } catch {
      // ignore network issue
    }

    if (!matchedProduct) {
      const localMatch = db.findProductAndVariantByBarcode(query);
      if (localMatch && localMatch.product) {
        matchedProduct = localMatch.product;
      }
    }

    if (matchedProduct) {
      const result = handleBarcodeProductScanned(matchedProduct, 1);
      if (result.success) {
        notify(`✅ ${matchedProduct.name_uz || matchedProduct.nameUz} qo‘shildi`, 'success');
        setProductSearch('');
      } else {
        notify(result.reason || 'Mahsulotni qo‘shib bo‘lmadi', 'error');
      }
    }
  };

  const updateCartQuantity = (productId: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((i) => {
          if (i.product.id === productId) {
            const newQty = Math.max(0, i.quantity + delta);
            return { ...i, quantity: newQty, total: newQty * i.unitPrice };
          }
          return i;
        })
        .filter((i) => i.quantity > 0)
    );
  };

  const removeCartItem = (productId: string) => {
    setCartItems((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const rawSubtotal = useMemo(() => {
    if (useCustomTotal && typeof manualSaleAmount === 'number' && manualSaleAmount > 0) {
      return manualSaleAmount;
    }
    return cartItems.reduce((sum, i) => sum + i.total, 0);
  }, [cartItems, useCustomTotal, manualSaleAmount]);

  // Max points that can be redeemed
  const maxRedeemablePoints = useMemo(() => {
    if (!selectedCustomer || customerBalance <= 0 || rawSubtotal <= 0) return 0;
    if (customerBalance < (settings.minRedeemPoints || 1000)) return 0;

    const maxPercentLimit = Math.floor(
      (rawSubtotal * (settings.maxRedeemPercentPerOrder || 50)) / 100
    );
    return Math.min(customerBalance, maxPercentLimit, rawSubtotal);
  }, [selectedCustomer, customerBalance, rawSubtotal, settings]);

  // Calculated cashback to be earned from this checkout
  const estimatedEarnRate = useMemo(() => {
    if (customerTier === 'GOLD') return settings.goldEarnPercent || 3;
    if (customerTier === 'SILVER') return settings.silverEarnPercent || 2;
    return settings.bronzeEarnPercent || 1;
  }, [customerTier, settings]);

  const finalPayable = Math.max(0, rawSubtotal - cashbackToRedeem);
  const estimatedEarnedPoints = Math.round(finalPayable * (estimatedEarnRate / 100));

  // -------------------------------------------------------------
  // Process Checkout
  // -------------------------------------------------------------
  const handleProcessSale = async () => {
    if (!selectedCustomer) {
      notify('Avval mijozni tanlang yoki ro‘yxatga oling', 'error');
      return;
    }
    if (rawSubtotal <= 0) {
      notify('Xarid summasi 0 dan katta bo‘lishi shart', 'error');
      return;
    }
    if (cashbackToRedeem > maxRedeemablePoints) {
      notify(`Keshbek sarflash chegarasi: ${maxRedeemablePoints.toLocaleString()} so‘m`, 'error');
      return;
    }

    setIsSubmittingSale(true);
    try {
      const itemsPayload: OfflineSaleItem[] =
        cartItems.length > 0
          ? cartItems.map((i) => ({
              productId: i.product.id,
              productName: i.product.name_uz || i.product.nameUz || 'Mahsulot',
              barcode: (i.product as any).barcode || '',
              sku: (i.product as any).sku || '',
              quantity: i.quantity,
              price: i.unitPrice,
              total: i.total,
            }))
          : [
              {
                productId: 'custom-sale',
                productName: 'Kassa xaridi (Umumiy summa)',
                quantity: 1,
                price: rawSubtotal,
                total: rawSubtotal,
              },
            ];

      const splitDetails =
        paymentMethod === 'SPLIT'
          ? {
              cashAmount: Number(splitCash) || 0,
              cardAmount: Number(splitCard) || 0,
            }
          : undefined;

      const res = await cashbackService.processOfflineSaleAsync({
        customerId: selectedCustomer.id,
        customer: selectedCustomer,
        cashierId,
        cashierName,
        branch: effectiveBranchName,
        branch_id: effectiveBranchId,
        shift: '1-smena',
        items: itemsPayload,
        totalAmount: rawSubtotal,
        discountAmount: 0,
        cashbackRedeemed: cashbackToRedeem,
        paymentMethod,
        splitDetails,
        note: posNote,
      });

      if (res.success && res.sale) {
        notify(
          `Xarid qabul qilindi! +${res.sale.cashbackEarned.toLocaleString()} so‘m keshbek hisoblandi`,
          'success'
        );
        setCompletedSale(res.sale);
        setShowReceiptModal(true);

        // Auto-print receipt if enabled in printer settings
        if (db.getPrintSettings().autoPrintOnCheckout) {
          handlePrintThermalReceipt(res.sale);
        }

        // Reset POS form
        setCartItems([]);
        setManualSaleAmount('');
        setCashbackToRedeem(0);
        setPosNote('');

        const updatedCust = db.getCustomerById(selectedCustomer.id);
        setCustomerBalance(updatedCust?.loyaltyPoints ?? 0);
        refreshData();
      } else {
        notify(res.error || 'Xaridni yakunlashda xatolik', 'error');
      }
    } catch (err: any) {
      notify(err.message || 'Xatolik yuz berdi', 'error');
    } finally {
      setIsSubmittingSale(false);
    }
  };

  // Handle Refund
  const handleRefund = () => {
    if (!selectedSaleForRefund) return;
    if (!refundReason.trim()) {
      notify('Qaytarish sababini kiriting', 'error');
      return;
    }

    const res = cashbackService.refundOfflineSale(selectedSaleForRefund.id, {
      reason: refundReason,
      refundedBy: cashierName,
      restoreRedeemedPoints: true,
      reverseEarnedPoints: true,
    });

    if (res.success) {
      notify('Xarid muvaffaqiyatli bekor qilindi va keshbek tiklandi', 'success');
      setSelectedSaleForRefund(null);
      setRefundReason('');
      refreshData();
    } else {
      notify(res.error || 'Qaytarishda xatolik', 'error');
    }
  };

  // Show Customer QR
  const handleShowCustomerQr = async (cust: Customer) => {
    const payload = cashbackService.generateQrPayload(cust.id);
    const dataUrl = await cashbackService.generateQrDataUrl(cust.id);
    setCustomerQrData({ payload, dataUrl, customer: cust });
  };

  // Save Settings
  const handleSaveSettings = () => {
    setSavingSettings(true);
    try {
      db.updateCashbackSettings(settings, cashierName);
      notify('Keshbek sozlamalari muvaffaqiyatli saqlandi', 'success');
      refreshData();
    } catch (err: any) {
      notify(err.message || 'Sozlamalarni saqlashda xatolik', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // Filtered Products for quick picker
  const filteredProducts = useMemo(() => {
    if (!productSearch.trim()) return products.slice(0, 16);
    const q = productSearch.toLowerCase();
    return products
      .filter(
        (p) =>
          (p.name_uz && p.name_uz.toLowerCase().includes(q)) ||
          (p.nameUz && p.nameUz.toLowerCase().includes(q)) ||
          (p.categoryId && p.categoryId.toLowerCase().includes(q))
      )
      .slice(0, 20);
  }, [products, productSearch]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header Card (Shown only in secondary tabs: SALES, LEDGER, SETTINGS) */}
      {activeTab !== 'POS' && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-stone-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-2xl bg-red-50 text-red-600">
                <Gift className="w-5 h-5" />
              </span>
              <h2 className="text-xl sm:text-2xl font-black font-heading text-stone-900 tracking-tight">
                Kassa & Offline Keshbek Tizimi
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="text-xs text-stone-500">
                Mijoz do‘kondan to‘g‘ridan-to‘g‘ri xarid qilganda umumiy walletga keshbek hisoblash va sarflash
              </p>
              {isSuperAdmin ? (
                <div className="inline-flex items-center gap-1.5 bg-stone-100 border border-stone-200 rounded-xl px-2.5 py-1">
                  <Building2 className="w-3.5 h-3.5 text-red-600" />
                  <select
                    value={effectiveBranchId}
                    onChange={(e) => handleBranchChange(e.target.value)}
                    className="bg-transparent text-xs font-bold text-stone-800 focus:outline-none"
                  >
                    {activeBranches.map((br) => (
                      <option key={br.id} value={br.id}>
                        {br.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 bg-stone-100 border border-stone-200 rounded-xl px-2.5 py-1 text-xs font-bold text-stone-700">
                  <Building2 className="w-3.5 h-3.5 text-stone-500" />
                  {effectiveBranchName}
                </span>
              )}
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-stone-100 rounded-2xl border border-stone-200/60">
            <button
              onClick={() => navigate('pos')}
              className="px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 bg-gradient-to-r from-red-600 via-rose-600 to-red-700 text-white shadow-sm hover:from-red-700 hover:to-rose-800 cursor-pointer"
              title="Supermarket POS to'liq ekranli tizimiga o'tish (Desktop / Tablet / Mobile)"
            >
              <Store className="w-3.5 h-3.5" />
              <span>🖥️ Universal POS (Yangi)</span>
            </button>

            <button
              onClick={() => setActiveTab('POS')}
              className="px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer text-stone-600 hover:text-stone-900"
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              <span>⚡ Fast POS Kassa</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('CASHIERS');
                refreshData();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'CASHIERS'
                  ? 'bg-white text-red-600 shadow-xs font-black'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Kassirlar & Smenalar</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('SALES');
                refreshData();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'SALES'
                  ? 'bg-white text-red-600 shadow-xs font-black'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Cheklar ({offlineSales.length})</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('LEDGER');
                refreshData();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'LEDGER'
                  ? 'bg-white text-red-600 shadow-xs font-black'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Coins className="w-3.5 h-3.5" />
              <span>Keshbek Jurnali</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('SETTINGS');
                refreshData();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'SETTINGS'
                  ? 'bg-white text-red-600 shadow-xs font-black'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Sozlamalar</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: FAST POS CASHIER TERMINAL                                          */}
      {/* ========================================================================= */}
      {activeTab === 'POS' && (
        <FastPosCheckoutView
          cashierName={cashierName}
          cashierId={cashierId}
          branchName={effectiveBranchName}
          branchId={effectiveBranchId}
          onBranchChange={isSuperAdmin ? handleBranchChange : undefined}
          showToast={showToast}
          onViewSalesHistory={() => {
            setActiveTab('SALES');
            refreshData();
          }}
          onViewLedger={() => {
            setActiveTab('LEDGER');
            refreshData();
          }}
          onViewSettings={() => {
            setActiveTab('SETTINGS');
            refreshData();
          }}
          salesCount={offlineSales.length}
        />
      )}

      {/* ========================================================================= */}
      {/* TAB 2: OFFLINE SALES HISTORY & CHECKS */}
      {/* ========================================================================= */}
      {activeTab === 'SALES' && (
        <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-heading font-black text-base text-stone-900">
                Offline Kassa Cheklari Tarixi
              </h3>
              <p className="text-xs text-stone-400">
                Do‘konda amalga oshirilgan barcha xaridlar va berilgan keshbeklar
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={salesSearch}
                  onChange={(e) => setSalesSearch(e.target.value)}
                  placeholder="Chek raqami / mijoz..."
                  className="pl-8 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <input
                type="date"
                value={salesDateFilter}
                onChange={(e) => setSalesDateFilter(e.target.value)}
                className="px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs"
              />

              <button
                onClick={refreshData}
                className="p-2 bg-stone-100 hover:bg-stone-200 rounded-xl text-stone-600 transition-all"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-400 uppercase text-[10px] font-extrabold">
                <tr>
                  <th className="p-3">Chek №</th>
                  <th className="p-3">Sana & Vaqt</th>
                  <th className="p-3">Mijoz</th>
                  <th className="p-3">Kassir / Filial</th>
                  <th className="p-3 text-right">Summa</th>
                  <th className="p-3 text-right">Keshbek Sarflandi</th>
                  <th className="p-3 text-right">Keshbek Berildi</th>
                  <th className="p-3 text-center">To‘lov</th>
                  <th className="p-3 text-center">Holat</th>
                  <th className="p-3 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {offlineSales.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-stone-400">
                      Hozircha offline xaridlar mavjud emas
                    </td>
                  </tr>
                ) : (
                  offlineSales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-stone-50/70 transition-colors">
                      <td className="p-3 font-mono font-bold text-stone-900">
                        {sale.receiptNumber}
                      </td>
                      <td className="p-3 text-stone-500">
                        {new Date(sale.createdAt).toLocaleDateString()} {new Date(sale.createdAt).toLocaleTimeString().slice(0, 5)}
                      </td>
                      <td className="p-3 font-bold text-stone-900">
                        {sale.customerName}
                        <div className="text-[10px] text-stone-400 font-normal">
                          {sale.customerPhone}
                        </div>
                      </td>
                      <td className="p-3 text-stone-600">
                        <div>{sale.cashierName}</div>
                        <div className="text-[10px] text-stone-400">{sale.branch}</div>
                      </td>
                      <td className="p-3 text-right font-black text-stone-900">
                        {sale.totalAmount.toLocaleString()} so‘m
                      </td>
                      <td className="p-3 text-right font-bold text-amber-700">
                        {sale.cashbackRedeemed > 0 ? `-${sale.cashbackRedeemed.toLocaleString()}` : '0'}
                      </td>
                      <td className="p-3 text-right font-bold text-emerald-600">
                        +{sale.cashbackEarned.toLocaleString()}
                      </td>
                      <td className="p-3 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700">
                          {sale.paymentMethod}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            sale.status === 'COMPLETED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          {sale.status === 'COMPLETED' ? 'Yakunlangan' : 'Qaytarilgan'}
                        </span>
                      </td>
                      <td className="p-3 text-right space-x-1">
                        <button
                          onClick={() => {
                            setCompletedSale(sale);
                            setShowReceiptModal(true);
                          }}
                          className="px-2 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-[10px] font-bold"
                        >
                          Chek
                        </button>
                        {sale.status === 'COMPLETED' && (
                          <button
                            onClick={() => setSelectedSaleForRefund(sale)}
                            className="px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-[10px] font-bold"
                          >
                            Qaytarish
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: CASHBACK LEDGER (AUDIT TRAIL) */}
      {/* ========================================================================= */}
      {activeTab === 'LEDGER' && (
        <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-heading font-black text-base text-stone-900">
                Umumiy Keshbek Jurnali (Ledger)
              </h3>
              <p className="text-xs text-stone-400">
                Online buyurtmalar va offline do‘kondagi barcha keshbek harakatlari
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={ledgerFilterType}
                onChange={(e) => setLedgerFilterType(e.target.value)}
                className="px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold text-stone-700"
              >
                <option value="ALL">Barcha amallar</option>
                <option value="EARN">Faqat yig‘ilgan (+)</option>
                <option value="SPEND">Faqat sarflangan (-)</option>
                <option value="REFUND">Qaytarilganlar</option>
                <option value="ADJUSTMENT">Tuzatishlar</option>
              </select>

              <button
                onClick={() => setShowAdjustModal(true)}
                className="px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Qo‘lda keshbek berish</span>
              </button>

              <button
                onClick={refreshData}
                className="p-2 bg-stone-100 hover:bg-stone-200 rounded-xl text-stone-600 transition-all"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-400 uppercase text-[10px] font-extrabold">
                <tr>
                  <th className="p-3">Vaqt</th>
                  <th className="p-3">Mijoz</th>
                  <th className="p-3">Turi</th>
                  <th className="p-3">Manba</th>
                  <th className="p-3 text-right">Miqdor</th>
                  <th className="p-3">Izoh / Hujjat</th>
                  <th className="p-3">Kassir / Mas’ul</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {ledgerEntries
                  .filter((e) => ledgerFilterType === 'ALL' || e.type === ledgerFilterType)
                  .map((entry) => (
                    <tr key={entry.id} className="hover:bg-stone-50/70">
                      <td className="p-3 text-stone-500 whitespace-nowrap">
                        {new Date(entry.createdAt).toLocaleDateString()}{' '}
                        {new Date(entry.createdAt).toLocaleTimeString().slice(0, 5)}
                      </td>
                      <td className="p-3 font-bold text-stone-900">
                        {entry.customerId}
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            entry.type === 'EARN'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : entry.type === 'SPEND'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-stone-100 text-stone-700'
                          }`}
                        >
                          {entry.type === 'EARN' ? '+ Yig‘ildi' : entry.type === 'SPEND' ? '- Sarflandi' : entry.type}
                        </span>
                      </td>
                      <td className="p-3 text-stone-600">
                        {entry.source === 'OFFLINE_POS' && '🏪 Do‘kon (POS)'}
                        {entry.source === 'ONLINE_ORDER' && '📱 Online buyurtma'}
                        {entry.source === 'ADMIN_ADJUSTMENT' && '⚙️ Admin tuzatishi'}
                        {entry.source === 'REFERRAL' && '👥 Referral bonusi'}
                        {entry.source === 'BIRTHDAY' && '🎂 Tug‘ilgan kun'}
                        {entry.source === 'PROMO' && '🎁 Promo aksiya'}
                      </td>
                      <td
                        className={`p-3 text-right font-black ${
                          entry.type === 'EARN'
                            ? 'text-emerald-600'
                            : entry.type === 'SPEND'
                            ? 'text-red-600'
                            : 'text-stone-900'
                        }`}
                      >
                        {entry.type === 'EARN' ? '+' : entry.type === 'SPEND' ? '-' : ''}
                        {entry.amount.toLocaleString()} so‘m
                      </td>
                      <td className="p-3 text-stone-700 font-medium">
                        {entry.descriptionUz}
                        {entry.receiptNumber && (
                          <span className="ml-1 text-[10px] text-stone-400 font-mono">
                            ({entry.receiptNumber})
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-stone-500">
                        {entry.cashierName || 'Tizim'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: CASHBACK RULES & SETTINGS */}
      {/* ========================================================================= */}
      {activeTab === 'SETTINGS' && (
        <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-xs max-w-3xl space-y-6">
          <div className="flex items-center justify-between border-b border-stone-100 pb-4">
            <div>
              <h3 className="font-heading font-black text-lg text-stone-900">
                Keshbek Tizimi Konfiguratsiyasi
              </h3>
              <p className="text-xs text-stone-400">
                Do‘kon va bot uchun yagona keshbek foizlari va sarflash qoidalari
              </p>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.isEnabled}
                onChange={(e) => setSettings({ ...settings, isEnabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-stone-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
              <span className="ml-3 text-xs font-bold text-stone-700">
                {settings.isEnabled ? 'Faol' : 'O‘chirilgan'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-orange-50 rounded-2xl border border-orange-200 space-y-1">
              <label className="text-xs font-black text-orange-950 uppercase">
                Bronza Daraja (Asosiy)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={settings.bronzeEarnPercent}
                  onChange={(e) =>
                    setSettings({ ...settings, bronzeEarnPercent: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 bg-white border border-orange-300 rounded-xl font-black text-lg text-orange-900"
                />
                <span className="font-black text-orange-900">%</span>
              </div>
              <p className="text-[10px] text-orange-700">Barcha oddiy xaridorlar uchun</p>
            </div>

            <div className="p-4 bg-stone-100 rounded-2xl border border-stone-300 space-y-1">
              <label className="text-xs font-black text-stone-800 uppercase">
                Kumush Daraja
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={settings.silverEarnPercent}
                  onChange={(e) =>
                    setSettings({ ...settings, silverEarnPercent: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 bg-white border border-stone-400 rounded-xl font-black text-lg text-stone-900"
                />
                <span className="font-black text-stone-900">%</span>
              </div>
              <p className="text-[10px] text-stone-500">5,000+ ball to‘plaganlar uchun</p>
            </div>

            <div className="p-4 bg-amber-50 rounded-2xl border border-amber-300 space-y-1">
              <label className="text-xs font-black text-amber-950 uppercase">
                Oltin Daraja (VIP)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={settings.goldEarnPercent}
                  onChange={(e) =>
                    setSettings({ ...settings, goldEarnPercent: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 bg-white border border-amber-400 rounded-xl font-black text-lg text-amber-900"
                />
                <span className="font-black text-amber-900">%</span>
              </div>
              <p className="text-[10px] text-amber-700">20,000+ ball to‘plaganlar uchun</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-700">
                Standart keshbek foizi (%):
              </label>
              <input
                type="number"
                value={settings.defaultEarnPercent}
                onChange={(e) =>
                  setSettings({ ...settings, defaultEarnPercent: Number(e.target.value) })
                }
                className="w-full px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-bold text-stone-900"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-700">
                Sarflash uchun minimal ball miqdori:
              </label>
              <input
                type="number"
                value={settings.minRedeemPoints}
                onChange={(e) =>
                  setSettings({ ...settings, minRedeemPoints: Number(e.target.value) })
                }
                className="w-full px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-bold text-stone-900"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-700">
                Chekning keshbek bilan to‘lanishi mumkin bo‘lgan maksimal foizi (%):
              </label>
              <input
                type="number"
                value={settings.maxRedeemPercentPerOrder}
                onChange={(e) =>
                  setSettings({ ...settings, maxRedeemPercentPerOrder: Number(e.target.value) })
                }
                className="w-full px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-bold text-stone-900"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-700">
                Keshbek hisoblanishi uchun minimal xarid summasi (so‘m):
              </label>
              <input
                type="number"
                value={settings.minPurchaseAmountForEarn}
                onChange={(e) =>
                  setSettings({ ...settings, minPurchaseAmountForEarn: Number(e.target.value) })
                }
                className="w-full px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-bold text-stone-900"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-stone-100 flex justify-end">
            <button
              onClick={handleSaveSettings}
              disabled={savingSettings}
              className="px-6 py-3 bg-red-600 hover:bg-red-700 text-white rounded-2xl font-bold text-sm shadow-md shadow-red-600/20 active:scale-95 transition-all flex items-center gap-2"
            >
              {savingSettings ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>Sozlamalarni Saqlash</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: CASHIERS & SHIFTS MANAGEMENT                                       */}
      {/* ========================================================================= */}
      {activeTab === 'CASHIERS' && (
        <CashierManagementView onOpenPos={() => navigate('pos')} />
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: QUICK REGISTER CUSTOMER */}
      {/* ========================================================================= */}
      {showRegisterModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center font-bold">
                  <UserPlus className="w-4 h-4" />
                </div>
                <h3 className="font-heading font-black text-base text-stone-900">
                  Kassada Yangi Mijozni Ro‘yxatga Olish
                </h3>
              </div>
              <button
                onClick={() => setShowRegisterModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-500"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-stone-500">
              Mijoz SAHAR.UZ botidan hali foydalanmagan bo‘lsa ham, kassa xaridi uchun akkaunt yaratiladi va unga darhol 5,000 so‘m keshbek beriladi.
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-stone-700">Mijoz ismi:</label>
                <input
                  type="text"
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="Masalan: Sardor Rahimov"
                  className="w-full px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-stone-700">Telefon raqami (*):</label>
                <input
                  type="tel"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="+998 90 123 45 67"
                  className="w-full px-4 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>

            <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
              <Gift className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Ro‘yxatdan o‘tgach avtomatik 5,000 so‘m welcome bonus qo‘shiladi!</span>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setShowRegisterModal(false)}
                className="flex-1 py-3 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold"
              >
                Bekor qilish
              </button>
              <button
                onClick={handleQuickRegister}
                className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold"
              >
                Ro‘yxatga olish & Tanlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: PREMIUM 1:1 PRINTABLE RECEIPT MODAL */}
      {/* ========================================================================= */}
      {showReceiptModal && completedSale && (
        <PremiumReceiptModal
          isOpen={showReceiptModal}
          onClose={() => {
            setShowReceiptModal(false);
            setReceiptPrintResult(null);
          }}
          initialData={{
            storeName: completedSale.branch || 'Bosh Do‘kon',
            storeAddress: 'Chirchiq shahri, Sahovat ko‘chasi (Pedagogika yotoqxonasi, ro‘parasi)',
            date: new Date(completedSale.createdAt).toLocaleDateString('uz-UZ'),
            time: new Date(completedSale.createdAt).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
            receiptNumber: completedSale.receiptNumber || 'SHR-REC-44638',
            cashier: completedSale.cashierName || cashierName || 'Oddiy xaridor',
            customer: completedSale.customerName || 'Oddiy xaridor (Noma’lum)',
            customerPhone: completedSale.customerPhone,
            paymentMethod:
              completedSale.paymentMethod === 'CASH'
                ? 'Naqd'
                : completedSale.paymentMethod === 'CARD'
                ? 'Plastik karta'
                : completedSale.paymentMethod,
            items: (completedSale.items || []).map((it) => ({
              productName: it.productName,
              quantity: it.quantity,
              price: it.price,
              total: it.total,
            })),
            totalAmount: completedSale.totalAmount,
            cashbackEarned: completedSale.cashbackEarned,
            cashbackRedeemed: completedSale.cashbackRedeemed,
            netPaidAmount: completedSale.netPaidAmount,
            telegramBot: '@SaharUz_bot',
            instagram: '@Sahar_uz_',
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: CUSTOMER QR CODE CARD */}
      {/* ========================================================================= */}
      {customerQrData && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4 text-center">
            <div className="flex justify-between items-center pb-2 border-b border-stone-100">
              <h3 className="font-heading font-black text-sm text-stone-900">
                Mijoz Keshbek QR Kodi
              </h3>
              <button
                onClick={() => setCustomerQrData(null)}
                className="w-7 h-7 rounded-full bg-stone-100 flex items-center justify-center text-stone-500"
              >
                ✕
              </button>
            </div>

            <div className="bg-linear-to-b from-amber-50 to-white p-4 rounded-2xl border border-amber-200/60 space-y-2">
              <h4 className="font-heading font-black text-stone-900 text-base">
                {customerQrData.customer.name}
              </h4>
              <p className="text-xs text-stone-500 font-mono">
                ID: {customerQrData.customer.id.replace('cust-', '').toUpperCase()}
              </p>

              {customerQrData.dataUrl && (
                <div className="p-3 bg-white rounded-2xl inline-block border border-stone-200 shadow-xs">
                  <img
                    src={customerQrData.dataUrl}
                    alt="Customer QR"
                    className="w-48 h-48 mx-auto"
                  />
                </div>
              )}

              <p className="text-[11px] text-stone-400">
                Ushbu kod mijozning maxsus shifrlangan identifikatoridir.
              </p>
            </div>

            <button
              onClick={() => setCustomerQrData(null)}
              className="w-full py-2.5 bg-stone-900 text-white rounded-xl text-xs font-bold"
            >
              Yopish
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: REFUND SALE */}
      {/* ========================================================================= */}
      {selectedSaleForRefund && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center font-bold">
                  <Undo2 className="w-4 h-4" />
                </div>
                <h3 className="font-heading font-black text-base text-stone-900">
                  Xaridni Qaytarish (Refund)
                </h3>
              </div>
              <button
                onClick={() => setSelectedSaleForRefund(null)}
                className="w-8 h-8 rounded-full bg-stone-100 flex items-center justify-center text-stone-500"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 bg-stone-50 rounded-2xl text-xs space-y-1">
              <div>
                Chek raqami: <span className="font-mono font-bold">{selectedSaleForRefund.receiptNumber}</span>
              </div>
              <div>Mijoz: <span className="font-bold">{selectedSaleForRefund.customerName}</span></div>
              <div>Umumiy summa: <span className="font-bold">{selectedSaleForRefund.totalAmount.toLocaleString()} so‘m</span></div>
              <div>Berilgan keshbek: <span className="font-bold text-red-600">+{selectedSaleForRefund.cashbackEarned.toLocaleString()} so‘m (bekor qilinadi)</span></div>
              {selectedSaleForRefund.cashbackRedeemed > 0 && (
                <div>Sarflangan keshbek: <span className="font-bold text-emerald-600">{selectedSaleForRefund.cashbackRedeemed.toLocaleString()} so‘m (mijozga qaytariladi)</span></div>
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-stone-700">Qaytarish sababi (*):</label>
              <input
                type="text"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Mijoz mahsulotni qaytardi / xatolik..."
                className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setSelectedSaleForRefund(null)}
                className="flex-1 py-2.5 bg-stone-100 text-stone-700 rounded-xl text-xs font-bold"
              >
                Bekor qilish
              </button>
              <button
                onClick={handleRefund}
                className="flex-1 py-2.5 bg-red-600 text-white rounded-xl text-xs font-bold"
              >
                Qaytarishni Tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: MANUAL CASHBACK ADJUSTMENT */}
      {/* ========================================================================= */}
      {showAdjustModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="font-heading font-black text-base text-stone-900">
                Qo‘lda Keshbek Berish / Tuzatish
              </h3>
              <button
                onClick={() => setShowAdjustModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 flex items-center justify-center text-stone-500"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-stone-700">Mijoz ID / Telefon raqami:</label>
                <input
                  type="text"
                  value={adjustCustomerId}
                  onChange={(e) => setAdjustCustomerId(e.target.value)}
                  placeholder="cust-xxx yoki +998901234567"
                  className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustIsPositive(true)}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border ${
                    adjustIsPositive
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 font-black'
                      : 'bg-stone-50 text-stone-600 border-stone-200'
                  }`}
                >
                  + Qo‘shish (Keshbek berish)
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustIsPositive(false)}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border ${
                    !adjustIsPositive
                      ? 'bg-red-50 text-red-700 border-red-300 font-black'
                      : 'bg-stone-50 text-stone-600 border-stone-200'
                  }`}
                >
                  - Yechib olish (Jarima/Bekor)
                </button>
              </div>

              <div>
                <label className="text-xs font-bold text-stone-700">Miqdor (so‘m):</label>
                <input
                  type="number"
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(Number(e.target.value))}
                  placeholder="10000"
                  className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-bold text-stone-900"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-stone-700">Sababi (*):</label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Aksiya g‘olibi / Kompensatsiya..."
                  className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setShowAdjustModal(false)}
                className="flex-1 py-2.5 bg-stone-100 text-stone-700 rounded-xl text-xs font-bold"
              >
                Bekor qilish
              </button>
              <button
                onClick={() => {
                  if (!adjustCustomerId || !adjustAmount || !adjustReason) {
                    notify('Barcha maydonlarni to‘ldiring', 'error');
                    return;
                  }
                  // Resolve customer ID
                  let targetId = adjustCustomerId;
                  const found = db.getCustomers().find((c) => c.phone === adjustCustomerId || c.id === adjustCustomerId);
                  if (found) targetId = found.id;

                  db.addCashbackLedgerEntry({
                    customerId: targetId,
                    type: 'ADJUSTMENT',
                    source: 'ADMIN_ADJUSTMENT',
                    amount: Math.abs(Number(adjustAmount)),
                    cashierName,
                    descriptionUz: `Admin tuzatishi: ${adjustReason}`,
                    descriptionRu: `Корректировка: ${adjustReason}`,
                    metadata: { isPositive: adjustIsPositive, reason: adjustReason },
                  });

                  notify('Keshbek tuzatishi muvaffaqiyatli saqlandi', 'success');
                  setShowAdjustModal(false);
                  setAdjustCustomerId('');
                  setAdjustAmount('');
                  setAdjustReason('');
                  refreshData();
                }}
                className="flex-1 py-2.5 bg-stone-900 text-white rounded-xl text-xs font-bold"
              >
                Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POS Real Camera QR Scanner Modal */}
      <PosCameraScannerModal
        isOpen={showCameraScanner}
        onClose={() => setShowCameraScanner(false)}
        onCustomerFound={handleCustomerFoundFromScanner}
        notify={notify}
      />

      {/* POS Product Barcode Scanner Modal */}
      <PosProductBarcodeScannerModal
        isOpen={showProductBarcodeScanner}
        onClose={() => setShowProductBarcodeScanner(false)}
        onProductScanned={handleBarcodeProductScanned}
        cartItems={cartItems}
        notify={notify}
      />
    </div>
  );
};
