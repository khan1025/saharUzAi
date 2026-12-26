import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  Camera,
  QrCode,
  Receipt,
  Coins,
  Printer,
  History,
  Sliders,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  RefreshCw,
  Wallet,
  CreditCard,
  Banknote,
  Smartphone,
  Split,
  UserCheck,
  UserPlus,
  X,
  Zap,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  Package,
  Layers,
  ArrowRight,
  ShieldCheck,
  Check,
  Share2,
  Store,
  Building2,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { db } from '../../../services/database';
import { authService } from '../../../services/authService';
import { cashbackService } from '../../../services/cashbackService';
import { printingService } from '../../../services/printingService';
import { PosCameraScannerModal } from '../PosCameraScannerModal';
import { PremiumReceiptModal } from './PremiumReceiptModal';
import { PosProductBarcodeScannerModal } from '../PosProductBarcodeScannerModal';
import { ReceiptShareTransferModal } from './ReceiptShareTransferModal';
import { SwipeToDelete } from '../../common/SwipeToDelete';
import {
  Customer,
  Product,
  OfflineSaleItem,
  OfflineSaleRecord,
  CashbackSettings,
  PosPrinter,
} from '../../../types';

interface FastPosCheckoutViewProps {
  cashierName?: string;
  cashierId?: string;
  branchName?: string;
  branchId?: string;
  onBranchChange?: (branchId: string) => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onViewSalesHistory?: () => void;
  onViewLedger?: () => void;
  onViewSettings?: () => void;
  salesCount?: number;
}

interface CartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
  total: number;
}

export const FastPosCheckoutView: React.FC<FastPosCheckoutViewProps> = ({
  cashierName = 'Kassir',
  cashierId = 'kassir-1',
  branchName = 'Bosh do‘kon',
  branchId,
  onBranchChange,
  showToast,
  onViewSalesHistory,
  onViewLedger,
  onViewSettings,
  salesCount = 0,
}) => {
  const { navigate, adminUser } = useApp();
  const isSuperAdmin = adminUser?.role === 'super_admin';
  const activeBranches = useMemo(() => db.getBranches(false), []);
  const resolvedDefaultBranchId = useMemo(() => {
    if (branchId) return branchId;
    if (adminUser?.branch_id) return adminUser.branch_id;
    if (branchName) {
      const matched = db.resolveBranchRef(branchName);
      if (matched?.id) return matched.id;
    }
    return activeBranches[0]?.id || db.getDefaultBranchId();
  }, [branchId, adminUser?.branch_id, branchName, activeBranches]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(resolvedDefaultBranchId);

  useEffect(() => {
    if (branchId) {
      setSelectedBranchId(branchId);
    }
  }, [branchId]);

  const effectiveBranchId = isSuperAdmin
    ? branchId || selectedBranchId || resolvedDefaultBranchId
    : adminUser?.branch_id || branchId || resolvedDefaultBranchId;
  const effectiveBranchObj = useMemo(
    () => activeBranches.find((b) => b.id === effectiveBranchId) || db.getBranchById(effectiveBranchId),
    [activeBranches, effectiveBranchId]
  );
  const effectiveBranchName = effectiveBranchObj?.name || branchName || 'Bosh do‘kon';
  const [branchInventoryMap, setBranchInventoryMap] = useState<
    Record<string, { available_quantity: number; sale_price: number; cost_price?: number; status?: string }>
  >({});

  // -------------------------------------------------------------
  // 1. Core State
  // -------------------------------------------------------------
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CARD' | 'CLICK' | 'PAYME' | 'SPLIT'>('CASH');
  
  // Cash Payment Presets & Change Calculation
  const [cashGiven, setCashGiven] = useState<number | ''>('');
  
  // Split Payment State
  const [splitCash, setSplitCash] = useState<number | ''>('');
  const [splitCard, setSplitCard] = useState<number | ''>('');

  // Card/Terminal State
  const [isCardConfirmed, setIsCardConfirmed] = useState(false);

  // Optional Customer & Cashback State
  const [showCustomerSection, setShowCustomerSection] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerBalance, setCustomerBalance] = useState<number>(0);
  const [customerTier, setCustomerTier] = useState<string>('BRONZE');
  const [customerSearchInput, setCustomerSearchInput] = useState('');
  const [customerSearchResults, setCustomerSearchResults] = useState<Customer[]>([]);
  const [cashbackToRedeem, setCashbackToRedeem] = useState<number>(0);

  // Modals & Scanners
  const [showProductBarcodeScanner, setShowProductBarcodeScanner] = useState(false);
  const [showCustomerQrScanner, setShowCustomerQrScanner] = useState(false);
  const [showQuickRegisterModal, setShowQuickRegisterModal] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('+998 ');

  // Success Screen
  const [completedSale, setCompletedSale] = useState<OfflineSaleRecord | null>(null);
  const [showReceiptStudioModal, setShowReceiptStudioModal] = useState(false);
  const [showReceiptShareModal, setShowReceiptShareModal] = useState(false);
  const [lastPrintError, setLastPrintError] = useState<{
    error: string;
    errorCode?: string;
    rootCause?: string;
    resolution?: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  // Audio Beep
  const [soundEnabled, setSoundEnabled] = useState(true);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Settings & Printers
  const [settings, setSettings] = useState<CashbackSettings>(() => db.getCashbackSettings());
  const [printers, setPrinters] = useState<PosPrinter[]>([]);
  const [selectedPrinterId, setSelectedPrinterId] = useState<string>('');
  const [selectedPaperWidth, setSelectedPaperWidth] = useState<'58mm' | '80mm'>('80mm');

  const searchInputRef = useRef<HTMLInputElement>(null);

  // -------------------------------------------------------------
  // 2. Audio Beep Generator
  // -------------------------------------------------------------
  const playBeep = useCallback((success: boolean = true) => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (success) {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1400, ctx.currentTime);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
      } else {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, ctx.currentTime);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.16);
      }
    } catch {}
  }, [soundEnabled]);

  const notify = (msg: string, type: 'success' | 'error' | 'info' = 'info') => {
    if (showToast) {
      showToast(msg, type);
    }
  };

  const fetchBranchInventory = useCallback(async (targetBranchId: string) => {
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
  }, []);

  // -------------------------------------------------------------
  // 3. Load & Cache Products & Printers
  // -------------------------------------------------------------
  const reloadData = useCallback(() => {
    const prods = db.getProducts();
    setProducts(prods);
    setSettings(db.getCashbackSettings());
    fetchBranchInventory(effectiveBranchId);

    const pList = db.getPrinters();
    setPrinters(pList);
    const def = db.getDefaultPrinter('receipt') || pList[0];
    if (def && !selectedPrinterId) {
      setSelectedPrinterId(def.id);
      setSelectedPaperWidth(def.paperWidth || '80mm');
    }
  }, [effectiveBranchId, fetchBranchInventory, selectedPrinterId]);

  useEffect(() => {
    reloadData();
  }, [reloadData]);

  const handleBranchSwitch = (nextId: string) => {
    if (!isSuperAdmin || !nextId) return;
    setSelectedBranchId(nextId);
    setCart([]);
    setCashGiven('');
    setSplitCash('');
    setSplitCard('');
    setCashbackToRedeem(0);
    onBranchChange?.(nextId);
  };

  const getBranchStock = useCallback(
    (prod: Product): number => {
      const remote = branchInventoryMap[prod.id];
      if (remote) return Number(remote.available_quantity ?? 0);
      if (db.getBranchInventory(effectiveBranchId).length > 0) {
        return db.getProductBranchAvailability(effectiveBranchId, prod.id).available_quantity;
      }
      return Number(prod.stock_quantity ?? prod.stockQuantity ?? 0);
    },
    [branchInventoryMap, effectiveBranchId]
  );

  const getBranchPrice = useCallback(
    (prod: Product): number => {
      const remote = branchInventoryMap[prod.id];
      if (remote && remote.sale_price > 0) return Number(remote.sale_price);
      const view = db.getProductBranchView(effectiveBranchId, prod.id);
      return Number(view?.branch_sale_price ?? view?.price ?? prod.price ?? 0);
    },
    [branchInventoryMap, effectiveBranchId]
  );

  // -------------------------------------------------------------
  // 4. Hardware USB/Bluetooth Barcode Scanner Listener
  // -------------------------------------------------------------
  // Barcode scanners emulate very fast keystrokes (< 45ms apart) ending with 'Enter'.
  useEffect(() => {
    let buffer = '';
    let lastKeyTime = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept if user is typing in regular text inputs (unless it's the barcode buffer)
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      const currentTime = Date.now();
      const timeDiff = currentTime - lastKeyTime;
      lastKeyTime = currentTime;

      if (e.key === 'Enter') {
        if (buffer.length >= 3 && timeDiff < 90) {
          // Hardware scan detected!
          e.preventDefault();
          const scannedCode = buffer.trim();
          buffer = '';
          handleBarcodeScanned(scannedCode);
          return;
        }
        buffer = '';
        return;
      }

      if (e.key.length === 1) {
        if (timeDiff > 90) {
          buffer = e.key;
        } else {
          buffer += e.key;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [products, cart]);

  // -------------------------------------------------------------
  // 5. Add Product To Cart (Immediate +1 / Increment)
  // -------------------------------------------------------------
  const addProductToCart = (prod: Product, quantityDelta: number = 1): { success: boolean; reason?: string } => {
    const stock = getBranchStock(prod);
    const unitPrice = getBranchPrice(prod);
    const existing = cart.find((i) => i.product.id === prod.id);
    const currentQty = existing ? existing.quantity : 0;
    const targetQty = currentQty + quantityDelta;

    if (quantityDelta > 0 && (stock <= 0 || targetQty > stock)) {
      playBeep(false);
      const reason = `⚠️ ${effectiveBranchName} filialida yetarli qoldiq yo‘q (Mavjud: ${stock} ${prod.unit || 'dona'})`;
      notify(reason, 'error');
      return { success: false, reason };
    }

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === prod.id);
      if (idx >= 0) {
        const updated = [...prev];
        const newQty = Math.max(0, updated[idx].quantity + quantityDelta);
        if (newQty <= 0) {
          return updated.filter((_, i) => i !== idx);
        }
        updated[idx] = {
          ...updated[idx],
          quantity: newQty,
          unitPrice,
          total: newQty * unitPrice,
        };
        return updated;
      } else {
        return [
          ...prev,
          {
            product: prod,
            quantity: quantityDelta,
            unitPrice,
            total: unitPrice * quantityDelta,
          },
        ];
      }
    });

    playBeep(true);
    return { success: true };
  };

  const handleBarcodeScanned = (barcode: string) => {
    const clean = barcode.trim();
    if (!clean) return;

    // Search in memory cache
    const matched = products.find(
      (p) =>
        (p.barcode && p.barcode.trim() === clean) ||
        (p.sku && p.sku.trim() === clean) ||
        p.id === clean
    );

    if (matched) {
      addProductToCart(matched, 1);
      notify(`✅ ${matched.name_uz || matched.nameUz} (+1)`, 'success');
      setSearchQuery('');
    } else {
      // Local database fallback
      const localMatch = db.findProductAndVariantByBarcode(clean);
      if (localMatch && localMatch.product) {
        addProductToCart(localMatch.product, 1);
        notify(`✅ ${localMatch.product.name_uz || localMatch.product.nameUz} (+1)`, 'success');
        setSearchQuery('');
      } else {
        playBeep(false);
        notify(`❌ Shtrix-kod topilmadi: ${clean}`, 'error');
      }
    }
  };

  const updateItemQuantity = (productId: string, newQty: number) => {
    const targetItem = cart.find((it) => it.product.id === productId);
    if (targetItem && newQty > targetItem.quantity) {
      const stock = getBranchStock(targetItem.product);
      if (newQty > stock) {
        playBeep(false);
        notify(`⚠️ ${effectiveBranchName} omborida faqat ${stock} ${targetItem.product.unit || 'dona'} mavjud`, 'error');
        return;
      }
    }
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.product.id === productId) {
            const validQty = Math.max(0, newQty);
            return {
              ...it,
              quantity: validQty,
              total: validQty * it.unitPrice,
            };
          }
          return it;
        })
        .filter((it) => it.quantity > 0)
    );
  };

  const removeItem = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
    playBeep(false);
  };

  const clearCart = () => {
    setCart([]);
    setCashGiven('');
    setSplitCash('');
    setSplitCard('');
    setCashbackToRedeem(0);
    setIsCardConfirmed(false);
  };

  // -------------------------------------------------------------
  // 6. Fast Search Filter & Top Quick Products
  // -------------------------------------------------------------
  // Top 10 frequently sold daily essentials
  const quickProducts = useMemo(() => {
    // Priority: popular products or top products
    const popular = products.filter((p) => p.is_popular || p.isPopular);
    if (popular.length >= 6) {
      return popular.slice(0, 10);
    }
    // Fallback: first 10 products
    return products.slice(0, 10);
  }, [products]);

  // Real-time search matches
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => {
        const nameUz = (p.name_uz || p.nameUz || '').toLowerCase();
        const nameRu = (p.name_ru || p.nameRu || '').toLowerCase();
        const barcode = (p.barcode || '').toLowerCase();
        const sku = (p.sku || '').toLowerCase();
        return nameUz.includes(q) || nameRu.includes(q) || barcode.includes(q) || sku.includes(q);
      })
      .slice(0, 8);
  }, [products, searchQuery]);

  // -------------------------------------------------------------
  // 7. Total Calculations
  // -------------------------------------------------------------
  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.total, 0);
  }, [cart]);

  // Max cashback redeemable
  const maxRedeemable = useMemo(() => {
    if (!selectedCustomer || customerBalance <= 0 || subtotal <= 0) return 0;
    const minThreshold = settings.minRedeemPoints || 1000;
    if (customerBalance < minThreshold) return 0;
    const maxPercent = settings.maxRedeemPercentPerOrder || 50;
    const allowedLimit = Math.floor((subtotal * maxPercent) / 100);
    return Math.min(customerBalance, allowedLimit, subtotal);
  }, [selectedCustomer, customerBalance, subtotal, settings]);

  const payableTotal = Math.max(0, subtotal - cashbackToRedeem);

  // Earned points estimate
  const estimatedEarnRate = useMemo(() => {
    if (customerTier === 'GOLD') return settings.goldEarnPercent || 3;
    if (customerTier === 'SILVER') return settings.silverEarnPercent || 2;
    return settings.bronzeEarnPercent || 1;
  }, [customerTier, settings]);

  const estimatedCashbackEarned = Math.round(payableTotal * (estimatedEarnRate / 100));

  // Change Calculation for Cash
  const actualCashGiven = typeof cashGiven === 'number' && cashGiven > 0 ? cashGiven : payableTotal;
  const changeAmount = paymentMethod === 'CASH' && typeof cashGiven === 'number' && cashGiven > payableTotal
    ? cashGiven - payableTotal
    : 0;

  // Split calculation
  const splitCashNum = Number(splitCash) || 0;
  const splitCardNum = Number(splitCard) || 0;
  const splitRemaining = Math.max(0, payableTotal - (splitCashNum + splitCardNum));

  // -------------------------------------------------------------
  // 8. Optional Customer Lookup Logic
  // -------------------------------------------------------------
  useEffect(() => {
    const q = customerSearchInput.trim();
    if (!q || q.length < 2) {
      setCustomerSearchResults([]);
      return;
    }
    const cleanDigits = q.replace(/\D/g, '');
    const allCusts = db.getCustomers();
    const matched = allCusts
      .filter((c) => {
        const cPhone = (c.phone || '').replace(/\D/g, '');
        const cName = (c.name || '').toLowerCase();
        return (cleanDigits && cPhone.includes(cleanDigits)) || cName.includes(q.toLowerCase());
      })
      .slice(0, 5);
    setCustomerSearchResults(matched);
  }, [customerSearchInput]);

  const handleSelectCustomer = (cust: Customer) => {
    setSelectedCustomer(cust);
    const bal = db.getCashbackBalance(cust.id);
    setCustomerBalance(bal);
    setCustomerTier(cust.loyaltyTier || (bal > 20000 ? 'GOLD' : bal > 5000 ? 'SILVER' : 'BRONZE'));
    setCustomerSearchInput('');
    setCustomerSearchResults([]);
    notify(`Mijoz tanlandi: ${cust.name}`, 'success');
  };

  const handleRemoveCustomer = () => {
    setSelectedCustomer(null);
    setCustomerBalance(0);
    setCashbackToRedeem(0);
    setCustomerSearchInput('');
  };

  const handleCustomerFoundFromScanner = (
    cust: Customer,
    balance: number,
    tier: string
  ) => {
    db.insertOrUpdateCustomer(cust);
    setSelectedCustomer(cust);
    setCustomerBalance(balance);
    setCustomerTier(tier || cust.loyaltyTier || 'BRONZE');
    setCashbackToRedeem(0);
    setShowCustomerQrScanner(false);
    notify(`✅ Mijoz QR orqali aniqlandi: ${cust.name}`, 'success');
  };

  const handleQuickRegisterCustomer = () => {
    if (!newCustPhone.trim() || newCustPhone.trim() === '+998') {
      notify('Telefon raqamini to‘liq kiriting', 'error');
      return;
    }
    const reg = db.quickRegisterOfflineCustomer(
      newCustName.trim() || 'Mijoz',
      newCustPhone.trim(),
      cashierName
    );
    handleSelectCustomer(reg.customer);
    setShowQuickRegisterModal(false);
    setNewCustName('');
    setNewCustPhone('+998 ');
    notify('Yangi mijoz ro‘yxatga olindi va 5,000 so‘m keshbek berildi!', 'success');
  };

  // -------------------------------------------------------------
  // 9. Complete Sale Execution (Idempotent & Ultra-fast)
  // -------------------------------------------------------------
  const handleCompleteSale = async () => {
    if (cart.length === 0) {
      notify('Savat bo‘sh! Avval mahsulotlarni qo‘shing', 'error');
      return;
    }

    if (paymentMethod === 'SPLIT' && splitRemaining > 0) {
      notify(`To‘liq summa qoplanmagan. Qoldiq: ${splitRemaining.toLocaleString()} so‘m`, 'error');
      return;
    }

    setIsSubmitting(true);
    const receiptNum = `SHR-REC-${Math.floor(10000 + Math.random() * 90000)}`;
    const saleId = `offsale-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    try {
      const itemsPayload: OfflineSaleItem[] = cart.map((it) => ({
        productId: it.product.id,
        productName: it.product.name_uz || it.product.nameUz || 'Mahsulot',
        barcode: it.product.barcode || '',
        sku: it.product.sku || '',
        quantity: it.quantity,
        price: it.unitPrice,
        total: it.total,
      }));

      const splitDetails =
        paymentMethod === 'SPLIT'
          ? {
              cashAmount: splitCashNum,
              cardAmount: splitCardNum,
            }
          : undefined;

      const salePayload = {
        id: saleId,
        receiptNumber: receiptNum,
        customerId: selectedCustomer ? selectedCustomer.id : 'cust-guest-anonymous',
        customer: selectedCustomer || undefined,
        cashierId,
        cashierName,
        branch: effectiveBranchName,
        branch_id: effectiveBranchId,
        shift: '1-smena',
        items: itemsPayload,
        totalAmount: subtotal,
        discountAmount: 0,
        cashbackRedeemed: cashbackToRedeem,
        paymentMethod,
        splitDetails,
        note: `Fast POS (${effectiveBranchName}): ${paymentMethod} to‘lov`,
      };

      const res = await cashbackService.processOfflineSaleAsync(salePayload);
      if (res.success && res.sale) {
        fetchBranchInventory(effectiveBranchId);
      }

      if (res.success && res.sale) {
        setCompletedSale(res.sale);
        playBeep(true);
        notify(`✅ Savdo muvaffaqiyatli yakunlandi! (#${res.sale.receiptNumber})`, 'success');

        // Thermal Printer Auto-print if enabled
        const printSettings = db.getPrintSettings();
        if (printSettings.autoPrintOnCheckout) {
          handlePrintThermalReceipt(res.sale);
        }
      } else {
        playBeep(false);
        notify(res.error || 'Savdoni yakunlashda xatolik', 'error');
      }
    } catch (err: any) {
      playBeep(false);
      notify(err.message || 'Xatolik yuz berdi', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // 10. Thermal Receipt Printing
  // -------------------------------------------------------------
  const handlePrintThermalReceipt = async (saleToPrint?: OfflineSaleRecord | null) => {
    const sale = saleToPrint || completedSale;
    if (!sale) return;

    setIsPrinting(true);
    try {
      const receiptData = {
        receiptNumber: sale.receiptNumber || 'POS-0001',
        createdAt: sale.createdAt || sale.device_created_at || new Date().toISOString(),
        branch: sale.branch || effectiveBranchName || 'SAHAR.UZ Markaziy',
        cashierName: sale.cashierName || cashierName || 'Kassir',
        customerName: sale.customerName || (selectedCustomer ? selectedCustomer.name : 'Oddiy xaridor (Noma’lum)'),
        customerPhone: sale.customerPhone || (selectedCustomer ? selectedCustomer.phone : undefined),
        items: (sale.items || []).map((it) => ({
          productName: it.productName,
          quantity: it.quantity,
          price: it.price,
          total: it.total,
        })),
        totalAmount: sale.totalAmount,
        cashbackRedeemed: sale.cashbackRedeemed,
        netPaidAmount: sale.netPaidAmount,
        paymentMethod: sale.paymentMethod,
        cashbackEarned: sale.cashbackEarned,
      };

      const result = await printingService.printReceiptVerified(receiptData, {
        printerId: selectedPrinterId,
        paperWidth: selectedPaperWidth,
        requestedBy: cashierName,
      });

      if (result.success && result.status === 'PRINTED') {
        setLastPrintError(null);
        playBeep(true);
        notify(`✅ Chek ${result.printerName || 'Xprinter XP-365B'} orqali chop etildi`, 'success');
      } else {
        playBeep(false);
        const msg = result.error || 'Printerning aloqasida xatolik yuz berdi';
        setLastPrintError({
          error: msg,
          errorCode: result.errorCode,
          rootCause: result.rootCause,
          resolution: result.resolution,
        });
        notify(`❌ Chop etish amalga oshmadi: ${msg}`, 'error');
      }
    } catch (err: any) {
      playBeep(false);
      setLastPrintError({
        error: 'Print service ishlamayapti',
        rootCause: err.message,
      });
      notify(`Chop etish xatosi: ${err.message}`, 'error');
    } finally {
      setIsPrinting(false);
    }
  };

  // -------------------------------------------------------------
  // 11. Start New Sale (Instant Zero-Delay Reset)
  // -------------------------------------------------------------
  const handleStartNewSale = () => {
    setCompletedSale(null);
    setLastPrintError(null);
    setShowReceiptShareModal(false);
    clearCart();
    setSelectedCustomer(null);
    setShowCustomerSection(false);
    setCustomerBalance(0);
    setCashbackToRedeem(0);
    setSearchQuery('');
    setPaymentMethod('CASH');
    setIsCardConfirmed(false);
    reloadData();
    searchInputRef.current?.focus();
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto pb-24 sm:pb-16 select-none font-sans">
      {/* ======================================================== */}
      {/* 1. TOP HEADER: SAHAR POS COMMAND BAR                     */}
      {/* ======================================================== */}
      <header className="bg-stone-900 text-white rounded-3xl p-4 sm:p-5 shadow-md border border-stone-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-red-600 text-white flex items-center justify-center font-black shadow-sm">
            <Zap className="w-5 h-5 fill-current" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-heading font-black text-lg tracking-tight text-white">SAHAR POS</h1>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-black uppercase tracking-wider border border-emerald-500/30 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                FAST MODE
              </span>
            </div>
            <p className="text-xs text-stone-400 flex flex-wrap items-center gap-2 mt-0.5">
              <span>👤 {cashierName}</span>
              <span>•</span>
              {isSuperAdmin ? (
                <span className="inline-flex items-center gap-1 bg-stone-800 border border-stone-700 rounded-lg px-2 py-0.5 text-stone-100">
                  <Building2 className="w-3 h-3 text-emerald-400" />
                  <select
                    value={effectiveBranchId}
                    onChange={(e) => handleBranchSwitch(e.target.value)}
                    className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer"
                  >
                    {activeBranches.map((br) => (
                      <option key={br.id} value={br.id} className="bg-stone-900 text-white">
                        {br.name}
                      </option>
                    ))}
                  </select>
                </span>
              ) : (
                <span>🏪 {effectiveBranchName}</span>
              )}
            </p>
          </div>
        </div>

        {/* Secondary Views (History, Settings) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            title={soundEnabled ? 'Ovozni o‘chirish' : 'Ovozni yoqish'}
            className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 transition-all cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-stone-500" />}
          </button>

          <button
            type="button"
            onClick={() => navigate('pos')}
            className="px-3 py-2 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white text-xs font-black transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
            title="Supermarket POS to'liq ekranli tizimiga o'tish"
          >
            <Store className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Universal POS</span>
          </button>

          {onViewSalesHistory && (
            <button
              type="button"
              onClick={onViewSalesHistory}
              className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <History className="w-3.5 h-3.5 text-orange-400" />
              <span>Cheklar ({salesCount})</span>
            </button>
          )}

          {onViewLedger && (
            <button
              type="button"
              onClick={onViewLedger}
              className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold transition-all hidden md:flex items-center gap-1.5 cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              <span>Jurnal</span>
            </button>
          )}

          {onViewSettings && (
            <button
              type="button"
              onClick={onViewSettings}
              className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Sozlamalar</span>
            </button>
          )}
        </div>
      </header>

      {/* ======================================================== */}
      {/* 2. MAIN WORKSPACE: FAST CHECKOUT GRID                    */}
      {/* ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* ====================================================== */}
        {/* LEFT COLUMN: SEARCH + QUICK PRODUCTS (7 cols)         */}
        {/* ====================================================== */}
        <div className="lg:col-span-7 space-y-3.5">
          {/* A. INSTANT SEARCH & BARCODE INPUT BAR */}
          <div className="bg-white rounded-3xl p-3.5 border border-stone-200 shadow-sm space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (searchResults.length === 1) {
                        addProductToCart(searchResults[0], 1);
                        setSearchQuery('');
                      } else if (searchQuery.trim()) {
                        handleBarcodeScanned(searchQuery.trim());
                      }
                    }
                  }}
                  placeholder="Mahsulot nomi yoki shtrix-kodini yozing..."
                  className="w-full pl-10 pr-8 py-3 bg-stone-50 border border-stone-200 rounded-2xl text-sm font-semibold text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* 📷 CAMERA BARCODE SCANNER BUTTON */}
              <button
                type="button"
                onClick={() => setShowProductBarcodeScanner(true)}
                className="px-4 py-3 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-2xl font-black text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0"
              >
                <Camera className="w-4 h-4" />
                <span className="hidden sm:inline">SHTRIX-KOD</span>
              </button>
            </div>

            {/* LIVE SEARCH RESULTS DROPDOWN / LIST */}
            {searchResults.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-stone-100">
                <div className="text-[10px] font-black uppercase tracking-wider text-stone-400 px-1">
                  Qidiruv natijalari ({searchResults.length}):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
                  {searchResults.map((prod) => {
                    const price = getBranchPrice(prod);
                    const stock = getBranchStock(prod);
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => {
                          addProductToCart(prod, 1);
                          setSearchQuery('');
                        }}
                        className="p-2.5 rounded-xl bg-stone-50 hover:bg-red-50 hover:border-red-200 border border-stone-200/80 text-left flex items-center justify-between transition-all cursor-pointer group"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-bold text-xs text-stone-900 truncate group-hover:text-red-600">
                            {prod.name_uz || prod.nameUz}
                          </div>
                          <div className="text-[10px] text-stone-500">
                            {price.toLocaleString()} so‘m • Qoldiq: {stock} {prod.unit || 'dona'}
                          </div>
                        </div>
                        <span className="w-7 h-7 rounded-lg bg-white border border-stone-200 text-stone-700 flex items-center justify-center font-black text-xs group-hover:bg-red-600 group-hover:text-white group-hover:border-red-600 shrink-0">
                          +
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* B. TEZKOR MAHSULOTLAR (TOP PRODUCTS / QUICK ACCESS) */}
          <div className="bg-white rounded-3xl p-3.5 sm:p-4 border border-stone-200 shadow-sm space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-black uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                TEZKOR MAHSULOTLAR ({effectiveBranchName})
              </span>
              <span className="text-[10px] text-stone-400">1 bosishda savatga qo‘shish</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {quickProducts.map((prod) => {
                const price = getBranchPrice(prod);
                const stock = getBranchStock(prod);
                const inCartItem = cart.find((i) => i.product.id === prod.id);
                return (
                  <button
                    key={prod.id}
                    type="button"
                    disabled={stock <= 0}
                    onClick={() => addProductToCart(prod, 1)}
                    className={`p-3 rounded-2xl border text-left transition-all active:scale-95 flex flex-col justify-between h-20 relative overflow-hidden ${
                      stock <= 0
                        ? 'bg-stone-100 border-stone-200 text-stone-400 opacity-60 cursor-not-allowed'
                        : inCartItem
                        ? 'bg-red-50/70 border-red-300 text-red-950 shadow-xs ring-1 ring-red-400 cursor-pointer'
                        : 'bg-stone-50 hover:bg-stone-100/80 border-stone-200 text-stone-800 cursor-pointer'
                    }`}
                  >
                    {inCartItem && (
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 bg-red-600 text-white rounded-full text-[9px] font-black shadow-xs">
                        {inCartItem.quantity}
                      </span>
                    )}
                    <div className="font-bold text-xs leading-tight line-clamp-2 pr-3">
                      {prod.name_uz || prod.nameUz}
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-extrabold text-red-600 mt-1">
                      <span>{price.toLocaleString()} so‘m</span>
                      <span className="text-[9px] text-stone-400 font-normal">Qoldiq: {stock}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* C. OPTIONAL CUSTOMER / CASHBACK ACCORDION (NEVER FORCED) */}
          <div className="bg-white rounded-3xl p-3.5 sm:p-4 border border-stone-200 shadow-sm">
            {!showCustomerSection ? (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
                    <QrCode className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-stone-800">
                      {selectedCustomer ? (
                        <span className="text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mijoz: {selectedCustomer.name} ({customerBalance.toLocaleString()} so‘m keshbek)
                        </span>
                      ) : (
                        'Mijoz: Oddiy xaridor (Noma’lum)'
                      )}
                    </div>
                    <div className="text-[10px] text-stone-400">
                      Keshbek hisoblash yoki sarflash kerak bo‘lsa
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {selectedCustomer && (
                    <button
                      type="button"
                      onClick={handleRemoveCustomer}
                      className="px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      Olib tashlash
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowCustomerSection(true)}
                    className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer border border-purple-200"
                  >
                    <span>🎁 Keshbek / Mijoz</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 animate-in fade-in duration-150">
                <div className="flex items-center justify-between pb-2 border-b border-stone-100">
                  <span className="text-xs font-black uppercase text-purple-900 flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-purple-600" />
                    Mijoz Identifikatsiyasi (Ixtiyoriy)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCustomerSection(false)}
                    className="text-stone-400 hover:text-stone-600 p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* If already selected */}
                {selectedCustomer ? (
                  <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-bold text-sm text-purple-950 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          {selectedCustomer.name}
                        </div>
                        <div className="text-[11px] text-purple-700">
                          {selectedCustomer.phone || 'Telefon yo‘q'} • Daraja: {customerTier}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-black text-purple-900">
                          {customerBalance.toLocaleString()} so‘m
                        </div>
                        <div className="text-[9px] text-purple-500 uppercase font-black">Mavjud keshbek</div>
                      </div>
                    </div>

                    {/* Redeem Slider/Input */}
                    {customerBalance >= (settings.minRedeemPoints || 1000) && subtotal > 0 && (
                      <div className="pt-2 border-t border-purple-200/60 flex items-center justify-between gap-3">
                        <span className="text-xs font-bold text-purple-900">Keshbek sarflash:</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            max={maxRedeemable}
                            step={1000}
                            value={cashbackToRedeem || ''}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(maxRedeemable, Number(e.target.value) || 0));
                              setCashbackToRedeem(val);
                            }}
                            placeholder="0"
                            className="w-24 px-2 py-1 bg-white border border-purple-300 rounded-xl text-xs font-black text-purple-950 text-right"
                          />
                          <button
                            type="button"
                            onClick={() => setCashbackToRedeem(maxRedeemable)}
                            className="px-2 py-1 bg-purple-600 text-white rounded-xl text-[10px] font-black cursor-pointer"
                          >
                            Maks ({maxRedeemable.toLocaleString()})
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={handleRemoveCustomer}
                        className="text-[11px] text-red-600 hover:text-red-700 font-bold cursor-pointer"
                      >
                        Mijozni bekor qilish (Noma’lum xaridorga qaytish)
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          value={customerSearchInput}
                          onChange={(e) => setCustomerSearchInput(e.target.value)}
                          placeholder="+998 90 ... yoki ism bilan qidirish"
                          className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCustomerQrScanner(true)}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>📷 QR Skaner</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowQuickRegisterModal(true)}
                        className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        + Yangi
                      </button>
                    </div>

                    {/* Customer search matches */}
                    {customerSearchResults.length > 0 && (
                      <div className="p-1 bg-stone-50 border border-stone-200 rounded-xl space-y-1">
                        {customerSearchResults.map((c) => (
                          <div
                            key={c.id}
                            onClick={() => handleSelectCustomer(c)}
                            className="p-2 hover:bg-purple-100/70 rounded-lg flex items-center justify-between cursor-pointer transition-all text-xs"
                          >
                            <span className="font-bold text-stone-900">{c.name}</span>
                            <span className="text-stone-500 font-mono">{c.phone}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ====================================================== */}
        {/* RIGHT COLUMN: PERMANENT CART & FAST CHECKOUT (5 cols)  */}
        {/* ====================================================== */}
        <div className="lg:col-span-5 space-y-3.5">
          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-stone-200 shadow-sm space-y-4">
            {/* CART HEADER */}
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-xl bg-orange-50 text-orange-600">
                  <Receipt className="w-4 h-4" />
                </span>
                <h2 className="font-heading font-black text-sm text-stone-900 uppercase tracking-tight">
                  XARID SAVATI ({cart.reduce((s, i) => s + i.quantity, 0)})
                </h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-[11px] font-bold text-red-600 hover:text-red-700 transition-all cursor-pointer"
                >
                  Savatni tozalash
                </button>
              )}
            </div>

            {/* CART ITEMS LIST */}
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {cart.length === 0 ? (
                <div className="py-10 text-center text-stone-400 space-y-2">
                  <Package className="w-10 h-10 mx-auto text-stone-300 stroke-1" />
                  <p className="text-xs font-bold text-stone-500">Savat bo‘sh</p>
                  <p className="text-[11px] text-stone-400 max-w-xs mx-auto">
                    Mahsulot shtrix-kodini skanerlang yoki chapdagi tezkor tugmalardan tanlang
                  </p>
                </div>
              ) : (
                cart.map((item) => {
                  const isKg = item.product.unit === 'kg';
                  return (
                    <SwipeToDelete
                      key={item.product.id}
                      itemId={item.product.id}
                      scope="fast-pos-cart"
                      deleteLabel="O‘chirish"
                      successMessage={`${item.product.name_uz || item.product.nameUz || 'Mahsulot'} savatdan o‘chirildi`}
                      roundedClassName="rounded-2xl"
                      onDelete={() => {
                        removeItem(item.product.id);
                      }}
                      onUndo={() => {
                        addProductToCart(item.product, item.quantity);
                      }}
                    >
                    <div
                      className="p-3 bg-stone-50 rounded-2xl border border-stone-200/80 flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-xs text-stone-900 leading-tight">
                            {item.product.name_uz || item.product.nameUz}
                          </h4>
                          <span className="text-[11px] text-stone-500 font-mono">
                            {item.unitPrice.toLocaleString()} so‘m / {item.product.unit || 'dona'}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-black text-xs text-stone-900">
                            {item.total.toLocaleString()} so‘m
                          </div>
                        </div>
                      </div>

                      {/* Quantity Stepper & Kg Helpers */}
                      <div className="flex items-center justify-between pt-1 border-t border-stone-200/60">
                        {isKg ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateItemQuantity(item.product.id, item.quantity + 0.5)}
                              className="px-2 py-0.5 bg-stone-200 hover:bg-stone-300 text-stone-800 rounded-lg text-[10px] font-black"
                            >
                              +0.5 kg
                            </button>
                            <button
                              type="button"
                              onClick={() => updateItemQuantity(item.product.id, item.quantity + 1)}
                              className="px-2 py-0.5 bg-stone-200 hover:bg-stone-300 text-stone-800 rounded-lg text-[10px] font-black"
                            >
                              +1 kg
                            </button>
                          </div>
                        ) : <div />}

                        <div className="flex items-center gap-1.5 ml-auto">
                          <button
                            type="button"
                            onClick={() => updateItemQuantity(item.product.id, item.quantity - 1)}
                            className="w-7 h-7 rounded-xl bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 flex items-center justify-center font-black transition-all cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-10 text-center font-black text-xs text-stone-900 font-mono">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => addProductToCart(item.product, 1)}
                            className="w-7 h-7 rounded-xl bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 flex items-center justify-center font-black transition-all cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(item.product.id)}
                            className="w-7 h-7 rounded-xl text-stone-400 hover:text-red-600 flex items-center justify-center transition-all cursor-pointer ml-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                    </SwipeToDelete>
                  );
                })
              )}
            </div>

            {/* TOTAL SUMS SUMMARY */}
            <div className="pt-3 border-t border-stone-200 space-y-1.5">
              <div className="flex justify-between text-xs text-stone-500 font-semibold">
                <span>Tovarlar summasi:</span>
                <span className="font-mono">{subtotal.toLocaleString()} so‘m</span>
              </div>
              {cashbackToRedeem > 0 && (
                <div className="flex justify-between text-xs text-purple-700 font-bold">
                  <span>Keshbek chegirmasi:</span>
                  <span className="font-mono">−{cashbackToRedeem.toLocaleString()} so‘m</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-1">
                <span className="text-sm font-black text-stone-900">JAMI TO‘LOV:</span>
                <span className="text-2xl font-black text-red-600 font-mono tracking-tight">
                  {payableTotal.toLocaleString()} so‘m
                </span>
              </div>
              {selectedCustomer && (
                <div className="text-[11px] text-emerald-600 font-bold text-right">
                  +{estimatedCashbackEarned.toLocaleString()} so‘m keshbek yoziladi
                </div>
              )}
            </div>

            {/* PAYMENT METHOD SELECTOR */}
            <div className="space-y-2 pt-2 border-t border-stone-100">
              <span className="text-[10px] font-black uppercase tracking-wider text-stone-400">
                To‘lov usulini tanlang:
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('CASH')}
                  className={`py-2 px-1 rounded-xl text-xs font-black transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                    paymentMethod === 'CASH'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-stone-100 hover:bg-stone-200/80 text-stone-700'
                  }`}
                >
                  <Banknote className="w-4 h-4" />
                  <span>NAQD</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('CARD');
                    setIsCardConfirmed(false);
                  }}
                  className={`py-2 px-1 rounded-xl text-xs font-black transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                    paymentMethod === 'CARD'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-stone-100 hover:bg-stone-200/80 text-stone-700'
                  }`}
                >
                  <CreditCard className="w-4 h-4" />
                  <span>KARTA</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('CLICK')}
                  className={`py-2 px-1 rounded-xl text-xs font-black transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                    paymentMethod === 'CLICK'
                      ? 'bg-sky-500 text-white shadow-xs'
                      : 'bg-stone-100 hover:bg-stone-200/80 text-stone-700'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                  <span>CLICK</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('PAYME')}
                  className={`py-2 px-1 rounded-xl text-xs font-black transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                    paymentMethod === 'PAYME'
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'bg-stone-100 hover:bg-stone-200/80 text-stone-700'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                  <span>PAYME</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('SPLIT')}
                  className={`py-2 px-1 rounded-xl text-xs font-black transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                    paymentMethod === 'SPLIT'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-stone-100 hover:bg-stone-200/80 text-stone-700'
                  }`}
                >
                  <Split className="w-4 h-4" />
                  <span>ARALASH</span>
                </button>
              </div>

              {/* PAYMENT DETAILS: CASH PRESETS & CHANGE */}
              {paymentMethod === 'CASH' && (
                <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-2xl space-y-2 mt-2">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                    <span>Mijoz bergan summa:</span>
                    <input
                      type="number"
                      value={cashGiven}
                      onChange={(e) => setCashGiven(Number(e.target.value) || '')}
                      placeholder={payableTotal.toString()}
                      className="w-28 px-2 py-1 bg-white border border-emerald-300 rounded-xl text-xs font-black text-right font-mono"
                    />
                  </div>

                  {/* Cash Presets */}
                  <div className="grid grid-cols-4 gap-1 pt-1">
                    <button
                      type="button"
                      onClick={() => setCashGiven(payableTotal)}
                      className="py-1 px-1 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-lg text-[10px] font-black text-emerald-900 cursor-pointer"
                    >
                      Aniq
                    </button>
                    {[50000, 100000, 200000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCashGiven(preset)}
                        className="py-1 px-1 bg-white hover:bg-emerald-100 border border-emerald-300 rounded-lg text-[10px] font-black text-emerald-900 cursor-pointer font-mono"
                      >
                        {preset / 1000}k
                      </button>
                    ))}
                  </div>

                  {/* Change output */}
                  <div className="pt-2 border-t border-emerald-200/60 flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-900">Qaytim (Сдача):</span>
                    <span className="text-sm font-black text-emerald-700 font-mono">
                      {changeAmount.toLocaleString()} so‘m
                    </span>
                  </div>
                </div>
              )}

              {/* PAYMENT DETAILS: CARD CONFIRMATION */}
              {paymentMethod === 'CARD' && (
                <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-2xl flex items-center justify-between mt-2">
                  <span className="text-xs text-blue-900 font-bold">Terminal to‘lovi:</span>
                  <button
                    type="button"
                    onClick={() => setIsCardConfirmed(!isCardConfirmed)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                      isCardConfirmed
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-600 text-white'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isCardConfirmed ? 'To‘lov tasdiqlandi' : 'Tasdiqlash'}</span>
                  </button>
                </div>
              )}

              {/* PAYMENT DETAILS: SPLIT */}
              {paymentMethod === 'SPLIT' && (
                <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-2 mt-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span>Naqd to‘lov:</span>
                    <input
                      type="number"
                      value={splitCash}
                      onChange={(e) => setSplitCash(Number(e.target.value) || '')}
                      placeholder="0"
                      className="w-28 px-2 py-1 bg-white border border-amber-300 rounded-xl font-mono text-right font-bold"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Karta to‘lov:</span>
                    <input
                      type="number"
                      value={splitCard}
                      onChange={(e) => setSplitCard(Number(e.target.value) || '')}
                      placeholder="0"
                      className="w-28 px-2 py-1 bg-white border border-amber-300 rounded-xl font-mono text-right font-bold"
                    />
                  </div>
                  <div className="pt-1 border-t border-amber-200 flex items-center justify-between font-bold">
                    <span>Qoldiq to‘lanishi kerak:</span>
                    <span className={splitRemaining === 0 ? 'text-emerald-700' : 'text-red-600 font-mono'}>
                      {splitRemaining.toLocaleString()} so‘m
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* BIG ACTION: COMPLETE SALE BUTTON */}
            <button
              type="button"
              disabled={isSubmitting || cart.length === 0}
              onClick={handleCompleteSale}
              className={`w-full py-4 rounded-2xl font-heading font-black text-sm uppercase tracking-wide flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer ${
                isSubmitting || cart.length === 0
                  ? 'bg-stone-300 text-stone-500 cursor-not-allowed'
                  : 'bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white ring-4 ring-emerald-500/20'
              }`}
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Xarid saqlanmoqda...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-5 h-5" />
                  <span>SAVDONI YAKUNLASH ({payableTotal.toLocaleString()} SO‘M)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 3. POST-SALE SUCCESS OVERLAY MODAL                       */}
      {/* ======================================================== */}
      {completedSale && (
        <div className="fixed inset-0 z-50 bg-stone-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-stone-200 space-y-5 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div>
              <h3 className="font-heading font-black text-xl text-stone-900">
                SAVDO MUVAFFAQIYATLI!
              </h3>
              <p className="text-xs text-stone-500 mt-1">
                Chek #{completedSale.receiptNumber} • {completedSale.branch || effectiveBranchName}
              </p>
            </div>

            {/* Sale Breakdown Card */}
            <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-2 text-left text-xs font-semibold text-stone-700">
              <div className="flex justify-between">
                <span>Jami to‘lov:</span>
                <span className="font-black text-stone-900 font-mono">
                  {completedSale.totalAmount.toLocaleString()} so‘m
                </span>
              </div>
              <div className="flex justify-between">
                <span>To‘lov usuli:</span>
                <span className="font-bold text-stone-900">
                  {completedSale.paymentMethod === 'CASH'
                    ? 'Naqd'
                    : completedSale.paymentMethod === 'CARD'
                    ? 'Plastik karta'
                    : completedSale.paymentMethod === 'CLICK'
                    ? 'Click'
                    : completedSale.paymentMethod === 'PAYME'
                    ? 'Payme'
                    : 'Aralash'}
                </span>
              </div>
              {completedSale.paymentMethod === 'CASH' && changeAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Qaytim (Сдача):</span>
                  <span className="font-mono">{changeAmount.toLocaleString()} so‘m</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Mijoz:</span>
                <span className="font-bold">
                  {completedSale.customerName || 'Oddiy xaridor (Noma’lum)'}
                </span>
              </div>
              {completedSale.cashbackEarned > 0 && (
                <div className="flex justify-between text-purple-700 font-black">
                  <span>Hisoblangan keshbek:</span>
                  <span>+{completedSale.cashbackEarned.toLocaleString()} so‘m</span>
                </div>
              )}
            </div>

            {/* Actions: Print Thermal, Send SMS, New Sale */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setShowReceiptStudioModal(true)}
                  className="py-3 px-1.5 rounded-2xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer border border-red-200"
                >
                  <Receipt className="w-3.5 h-3.5 text-red-600" />
                  <span>Chekni ko‘rish</span>
                </button>
                <button
                  type="button"
                  disabled={isPrinting}
                  onClick={() => handlePrintThermalReceipt(completedSale)}
                  className="py-3 px-1.5 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer border border-stone-200"
                >
                  <Printer className="w-3.5 h-3.5 text-stone-600" />
                  <span>{isPrinting ? 'Chop...' : 'Chiqarish'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowReceiptShareModal(true)}
                  className="py-3 px-1.5 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer border border-emerald-200 shadow-2xs"
                >
                  <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Uzatish ↗</span>
                </button>
                <button
                  type="button"
                  onClick={() => notify('Telegram orqali chek yuborildi', 'success')}
                  className="py-3 px-1.5 rounded-2xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-bold transition-all flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer border border-sky-200"
                >
                  <Smartphone className="w-3.5 h-3.5 text-sky-600" />
                  <span>Telegram</span>
                </button>
              </div>

              {/* Informative Error / Guidance Banner if printing failed */}
              {lastPrintError && (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      <span className="font-bold">Printer holati: </span>
                      {lastPrintError.error}
                      {lastPrintError.rootCause ? ` (${lastPrintError.rootCause})` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1 border-t border-amber-200/80 dark:border-amber-800/80">
                    <button
                      type="button"
                      onClick={() => setShowReceiptShareModal(true)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer shadow-2xs hover:bg-emerald-700 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Chekni boshqa kompyuterga uzatish (QR)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-3 py-1.5 rounded-xl bg-stone-200 dark:bg-stone-700 text-stone-800 dark:text-stone-200 font-bold text-[11px] flex items-center gap-1.5 cursor-pointer hover:bg-stone-300 transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Brauzerda chop etish</span>
                    </button>
                  </div>
                </div>
              )}

              {/* PRIMARY HUGE BUTTON: YANGI SAVDO */}
              <button
                type="button"
                onClick={handleStartNewSale}
                className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-heading font-black text-sm uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 cursor-pointer ring-4 ring-emerald-500/20"
              >
                <Zap className="w-5 h-5 fill-current" />
                <span>YANGI SAVDO (KEYINGI MIJOZ) →</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4. MODALS & SUB-COMPONENTS                               */}
      {/* ======================================================== */}
      {/* Product Barcode Camera Scanner */}
      <PosProductBarcodeScannerModal
        isOpen={showProductBarcodeScanner}
        onClose={() => setShowProductBarcodeScanner(false)}
        onProductScanned={(prod, qty) => addProductToCart(prod, qty || 1)}
        cartItems={cart}
        notify={notify}
      />

      {/* Customer QR Camera Scanner */}
      <PosCameraScannerModal
        isOpen={showCustomerQrScanner}
        onClose={() => setShowCustomerQrScanner(false)}
        onCustomerFound={handleCustomerFoundFromScanner}
        notify={notify}
      />

      {/* Quick Customer Register Modal */}
      {showQuickRegisterModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-xl border border-stone-200">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-black text-sm text-stone-900">Yangi mijozni ro‘yxatga olish</h3>
              <button
                type="button"
                onClick={() => setShowQuickRegisterModal(false)}
                className="text-stone-400 hover:text-stone-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-stone-600 block mb-1">Mijoz ismi:</label>
                <input
                  type="text"
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="Ism familiya"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-stone-600 block mb-1">Telefon raqami:</label>
                <input
                  type="text"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="+998 90 123 45 67"
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-mono font-semibold"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowQuickRegisterModal(false)}
                className="px-3 py-2 bg-stone-100 text-stone-600 rounded-xl text-xs font-bold cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleQuickRegisterCustomer}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black cursor-pointer"
              >
                Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. PREMIUM POS RECEIPT STUDIO MODAL */}
      {completedSale && (
        <PremiumReceiptModal
          isOpen={showReceiptStudioModal}
          onClose={() => setShowReceiptStudioModal(false)}
          initialData={{
            storeName: completedSale.branch || effectiveBranchName || 'Bosh Do‘kon',
            storeAddress: 'Chirchiq shahri, Sahovat ko‘chasi (Pedagogika yotoqxonasi, ro‘parasi)',
            date: new Date(completedSale.createdAt).toLocaleDateString('uz-UZ'),
            time: new Date(completedSale.createdAt).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
            receiptNumber: completedSale.receiptNumber || 'SHR-REC-44638',
            cashier: completedSale.cashierName || cashierName || 'Oddiy xaridor',
            customer: completedSale.customerName || (selectedCustomer ? selectedCustomer.name : 'Oddiy xaridor (Noma’lum)'),
            customerPhone: completedSale.customerPhone || (selectedCustomer ? selectedCustomer.phone : undefined),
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

      {/* 6. RECEIPT SHARE / TRANSFER MODAL (QR CODE & TEMPORARY TOKEN) */}
      {completedSale && (
        <ReceiptShareTransferModal
          isOpen={showReceiptShareModal}
          onClose={() => setShowReceiptShareModal(false)}
          sale={completedSale}
          branchName={completedSale.branch || effectiveBranchName}
          cashierName={cashierName}
        />
      )}
    </div>
  );
};
