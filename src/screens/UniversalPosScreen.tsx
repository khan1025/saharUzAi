import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Product, Customer, PosShift, OfflineSaleRecord, UnifiedSaleView } from '../types';
import { PosDesktopLayout, PosCartLineItem } from '../components/pos/PosDesktopLayout';
import { PosTabletLayout } from '../components/pos/PosTabletLayout';
import { PosMobileLayout } from '../components/pos/PosMobileLayout';
import { PosLoginScreen, PosCashierUser } from '../components/pos/PosLoginScreen';
import { PosShiftModal } from '../components/pos/PosShiftModal';
import { PosLockScreenModal } from '../components/pos/PosLockScreenModal';
import { PosUnknownBarcodeModal } from '../components/pos/PosUnknownBarcodeModal';
import { PosCashMovementModal } from '../components/pos/PosCashMovementModal';
import { PosReturnsModal } from '../components/pos/PosReturnsModal';
import { PosLoyaltyPromptModal } from '../components/pos/PosLoyaltyPromptModal';
import { PosWriteOffModal } from '../components/pos/PosWriteOffModal';
import { PosReceiptModal } from '../components/pos/PosReceiptModal';
import { PosKgPriceEditModal, KgPriceOverridePayload } from '../components/pos/PosKgPriceEditModal';
import { PosOnlineOrdersTab } from '../components/pos/PosOnlineOrdersTab';
import { PosSalesHistoryTab } from '../components/pos/PosSalesHistoryTab';
import { PosReturnsTab } from '../components/pos/PosReturnsTab';
import { PosShiftTab } from '../components/pos/PosShiftTab';
import { PosReceiptsTab } from '../components/pos/PosReceiptsTab';
import { PosReportsTab } from '../components/pos/PosReportsTab';
import { PosProductBarcodeScannerModal } from '../components/admin/PosProductBarcodeScannerModal';
import { posAudio } from '../components/pos/posAudio';
import { saharAudioService } from '../services/saharAudioService';
import { authService, safeParseJson } from '../services/authService';
import {
  isKgProduct,
  normalizeKgWeight,
  calculateKgLineTotal,
  deriveUnitPriceFromManualTotal,
  canActorEditKgPrice,
} from '../utils/kgPricing';
import {
  Store,
  ArrowLeft,
  ShoppingCart,
  ShoppingBag,
  History,
  RotateCcw,
  Clock,
  FileText,
  BarChart3,
} from 'lucide-react';

import type { PosEmployeePublic, PosEmployeeSession } from '../types';

type PosSectionKey =
  | 'OFFLINE'
  | 'ONLINE_ORDERS'
  | 'SALES_HISTORY'
  | 'RETURNS'
  | 'SHIFTS'
  | 'RECEIPTS'
  | 'REPORTS';

const POS_INACTIVITY_LOCK_MS = 2 * 60 * 1000; // 2 minutes

export const UniversalPosScreen: React.FC = () => {
  const { products, categories, navigate, showToast, isSuperAdmin, isAdminRole, adminUser } = useApp();

  // -------------------------------------------------------------
  // 1. INDIVIDUAL EMPLOYEE POS AUTHENTICATION & SESSION STATE
  //    (Session token kept strictly in React memory + HttpOnly cookie)
  // -------------------------------------------------------------
  const [isConfigLoading, setIsConfigLoading] = useState<boolean>(true);
  const [cashier, setCashier] = useState<PosCashierUser | null>(null);
  const [posSessionToken, setPosSessionToken] = useState<string>('');
  const posSessionTokenRef = useRef<string>('');
  const [activePosSession, setActivePosSession] = useState<Omit<PosEmployeeSession, 'session_token_hash'> | null>(null);
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [lockReason, setLockReason] = useState<string | null>(null);
  const [branch, setBranch] = useState<string>('SAHAR.UZ');
  const [branchId, setBranchId] = useState<string>(() => adminUser?.branch_id || '');
  const [registerId, setRegisterId] = useState<string>('');

  // -------------------------------------------------------------
  // 2. RESPONSIVE BREAKPOINT STATE
  // -------------------------------------------------------------
  const [windowWidth, setWindowWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const deviceMode: 'DESKTOP' | 'TABLET' | 'MOBILE' = useMemo(() => {
    if (windowWidth >= 1024) return 'DESKTOP';
    if (windowWidth >= 640) return 'TABLET';
    return 'MOBILE';
  }, [windowWidth]);

  // -------------------------------------------------------------
  // 3. SHIFT & UNIFIED 7-SECTION POS NAVIGATION STATE
  // -------------------------------------------------------------
  const [activePosSection, setActivePosSection] = useState<PosSectionKey>('OFFLINE');
  const [newOnlineOrdersCount, setNewOnlineOrdersCount] = useState<number>(0);
  const [returnTargetSale, setReturnTargetSale] = useState<UnifiedSaleView | null>(null);
  const [activeShift, setActiveShift] = useState<PosShift | null>(null);
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);
  const [shiftModalMode, setShiftModalMode] = useState<'OPEN' | 'CLOSE'>('OPEN');

  const [branchProducts, setBranchProducts] = useState<Product[]>([]);
  const [posActiveTerminals, setPosActiveTerminals] = useState<any[]>([]);
  const [selectedCardBrand, setSelectedCardBrand] = useState<'UZCARD' | 'HUMO' | 'CARD'>('UZCARD');
  const [pendingTerminalTx, setPendingTerminalTx] = useState<any>(null);
  const [pendingFiscalTx, setPendingFiscalTx] = useState<any>(null);
  const effectiveBranchId = activePosSession?.branch_id || cashier?.branch_id || branchId || '';
  const activeCatalogProducts = branchProducts.length > 0 ? branchProducts : products;

  const getPosRequestHeaders = useCallback((): Record<string, string> => {
    const base = authService.getAdminAuthHeaders();
    const activeToken = posSessionTokenRef.current || posSessionToken;
    if (activeToken) {
      base['X-Pos-Session-Token'] = activeToken;
    }
    return base;
  }, [posSessionToken]);

  const fetchBranchProducts = useCallback(async () => {
    if (!effectiveBranchId) return;
    try {
      const res = await fetch(`/api/products?branch_id=${encodeURIComponent(effectiveBranchId)}`, {
        credentials: 'include',
        headers: getPosRequestHeaders(),
      });
      if (res.ok) {
        const parsed = await safeParseJson(res);
        if (parsed.data?.success && Array.isArray(parsed.data.products)) {
          setBranchProducts(parsed.data.products);
        }
      }
    } catch {
      // keep existing catalog fallback if offline
    }
  }, [effectiveBranchId, getPosRequestHeaders]);

  useEffect(() => {
    if (!cashier || !effectiveBranchId) return;
    fetchBranchProducts();
    const handleInvEvent = () => {
      fetchBranchProducts();
    };
    window.addEventListener('sahar:inventory-updated', handleInvEvent);
    window.addEventListener('sahar:products-updated', handleInvEvent);
    return () => {
      window.removeEventListener('sahar:inventory-updated', handleInvEvent);
      window.removeEventListener('sahar:products-updated', handleInvEvent);
    };
  }, [cashier, effectiveBranchId, fetchBranchProducts]);

  const applyBackendSessionPayload = useCallback(
    (emp: PosEmployeePublic, sess: Omit<PosEmployeeSession, 'session_token_hash'>, locked: boolean) => {
      const mappedCashier: PosCashierUser = {
        id: emp.employee_id,
        employee_id: emp.employee_id,
        name: sess.employee_name_snapshot || emp.full_name,
        username: emp.phone_number || emp.employee_id,
        role: emp.role === 'SUPER_ADMIN' ? 'super_admin' : emp.role === 'MANAGER' ? 'admin' : 'cashier',
        position: emp.position,
        branch_id: sess.branch_id,
        branch: sess.branch_name_snapshot || emp.branch_name || 'SAHAR.UZ',
        branch_address: sess.branch_address_snapshot || '',
        pos_register_id: sess.register_id || '',
        session_id: sess.session_id,
        permissions: emp.permissions,
      };
      setCashier(mappedCashier);
      setActivePosSession(sess);
      setBranch(mappedCashier.branch);
      setBranchId(sess.branch_id);
      setRegisterId(sess.register_id || '');
      setIsLocked(locked);
      setLockReason(locked ? sess.lock_reason || 'inactivity_timeout' : null);
    },
    []
  );

  // Sync authoritative backend POS employee session on mount & Mini App reopen
  const syncPosSessionFromServer = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (posSessionTokenRef.current) {
        headers['X-Pos-Session-Token'] = posSessionTokenRef.current;
      }
      const res = await fetch('/api/pos/employee-auth/session', {
        credentials: 'include',
        headers,
      });
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (res.ok && data?.success && data.authenticated && data.session && data.employee) {
        applyBackendSessionPayload(data.employee, data.session, Boolean(data.locked || data.status === 'LOCKED'));
      } else {
        if (!res.ok) {
          console.error('[UniversalPosScreen] POS session check returned HTTP', res.status, data?.error);
        }
        setCashier(null);
        setActivePosSession(null);
        setPosSessionToken('');
        posSessionTokenRef.current = '';
        setIsLocked(false);
        setLockReason(null);
      }
    } catch (err) {
      console.error('[UniversalPosScreen] POS session sync network error:', err);
      // Keep current login/lock state on transient network glitch
    } finally {
      setIsConfigLoading(false);
    }
  }, [applyBackendSessionPayload]);

  useEffect(() => {
    // Clear any legacy localStorage POS tokens from older builds
    try {
      localStorage.removeItem('sahar_pos_token');
      localStorage.removeItem('sahar_pos_cashier');
    } catch {}
    syncPosSessionFromServer();
  }, [syncPosSessionFromServer]);

  const fetchPosActiveMethods = useCallback(async () => {
    if (!effectiveBranchId || !registerId || isLocked) return;
    try {
      const res = await fetch(
        `/api/integration-center/pos/active-methods?branchId=${encodeURIComponent(effectiveBranchId)}&registerId=${encodeURIComponent(registerId)}`,
        { credentials: 'include', headers: getPosRequestHeaders() }
      );
      if (res.ok) {
        const parsed = await safeParseJson(res);
        if (parsed.data?.success && Array.isArray(parsed.data.methods)) {
          setPosActiveTerminals(
            parsed.data.methods.filter((m: any) => m.provider_category === 'BANK_TERMINAL')
          );
        }
      }
    } catch {
      // keep existing fallback if offline
    }
  }, [effectiveBranchId, registerId, isLocked, getPosRequestHeaders]);

  useEffect(() => {
    fetchPosActiveMethods();
  }, [fetchPosActiveMethods]);

  const fetchActiveShift = useCallback(async () => {
    if (!cashier || isLocked) return;
    try {
      const res = await fetch(
        `/api/pos/shifts/current?cashierId=${encodeURIComponent(cashier.id)}&branch=${encodeURIComponent(branch)}&registerId=${encodeURIComponent(registerId)}`,
        {
          credentials: 'include',
          headers: getPosRequestHeaders(),
        }
      );
      if (res.status === 423) {
        setIsLocked(true);
        setLockReason('inactivity_timeout');
        return;
      }
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (data?.success && data.shift) {
        setActiveShift(data.shift);
      } else {
        setActiveShift(null);
      }
    } catch (e) {
      console.warn('Failed to fetch shift:', e);
    }
  }, [cashier, isLocked, branch, registerId, getPosRequestHeaders]);

  useEffect(() => {
    if (cashier && !isLocked) {
      fetchActiveShift();
    }
  }, [cashier, isLocked, fetchActiveShift]);

  // Background real-time Online Orders badge + audio notification across ALL POS tabs
  const fetchNewOnlineOrdersCount = useCallback(async () => {
    if (!cashier) return;
    try {
      const res = await fetch(`/api/cashier/orders?branch=${encodeURIComponent(branch)}&status=new`, {
        credentials: 'include',
        headers: getPosRequestHeaders(),
      });
      const parsed = await safeParseJson(res);
      if (res.ok && parsed.data?.success && parsed.data.counts) {
        setNewOnlineOrdersCount(parsed.data.counts.new || 0);
      }
    } catch {}
  }, [cashier, branch, getPosRequestHeaders]);

  useEffect(() => {
    if (!cashier) return;
    fetchNewOnlineOrdersCount();
    const timer = setInterval(fetchNewOnlineOrdersCount, 12000);
    const unsubAudio = saharAudioService.connectOrderStream({
      branch,
      role: cashier.role || 'cashier',
      onOrder: (evt) => {
        fetchNewOnlineOrdersCount();
        if (evt.eventType !== 'ORDER_STATUS_UPDATED') {
          showToast?.(`Yangi online buyurtma #${evt.orderNumber || evt.orderId || ''}!`, 'info');
        }
      },
    });
    return () => {
      clearInterval(timer);
      unsubAudio();
    };
  }, [cashier, branch, fetchNewOnlineOrdersCount, showToast]);

  // -------------------------------------------------------------
  // 4. CART & LINE ITEMS STATE
  // -------------------------------------------------------------
  const [cart, setCart] = useState<PosCartLineItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [barcodeInput, setBarcodeInput] = useState<string>('');

  // -------------------------------------------------------------
  // 5. CUSTOMER & LOYALTY STATE
  // -------------------------------------------------------------
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [matchedCustomer, setMatchedCustomer] = useState<Customer | null>(null);
  const [customerBalance, setCustomerBalance] = useState<number>(0);
  const [customerTier, setCustomerTier] = useState<string>('BRONZE');
  const [useCashback, setUseCashback] = useState<boolean>(false);

  // -------------------------------------------------------------
  // 6. PAYMENT TENDER STATE
  // -------------------------------------------------------------
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'CARD' | 'CLICK' | 'PAYME' | 'SPLIT'>('CASH');
  const [cashTendered, setCashTendered] = useState<number | ''>('');
  const [splitCash, setSplitCash] = useState<number | ''>('');
  const [splitCard, setSplitCard] = useState<number | ''>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // -------------------------------------------------------------
  // 7. MODALS STATE
  // -------------------------------------------------------------
  const [isCashMovementOpen, setIsCashMovementOpen] = useState(false);
  const [isReturnsModalOpen, setIsReturnsModalOpen] = useState(false);
  const [isLoyaltyPromptOpen, setIsLoyaltyPromptOpen] = useState(false);
  const [isWriteOffOpen, setIsWriteOffOpen] = useState(false);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [completedSale, setCompletedSale] = useState<OfflineSaleRecord | null>(null);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(posAudio.isEnabled());
  const [kgPriceModalTarget, setKgPriceModalTarget] = useState<{
    product: Product;
    existingItem?: PosCartLineItem;
  } | null>(null);

  const canEditKgPrice = useMemo(
    () => canActorEditKgPrice(cashier?.permissions, cashier?.role),
    [cashier]
  );

  // -------------------------------------------------------------
  // 8. AUTOMATIC LOCK SYSTEM (2 MINUTES INACTIVITY + APP BACKGROUND + MANUAL)
  // -------------------------------------------------------------
  const inactivityTimerRef = useRef<any>(null);
  const lastHeartbeatRef = useRef<number>(0);

  const lockSessionOnBackend = useCallback(
    async (reason: 'inactivity_timeout' | 'app_background' | 'manual_lock' = 'manual_lock') => {
      if (!cashier) return;
      setIsLocked(true);
      setLockReason(reason);
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (posSessionTokenRef.current) {
          headers['X-Pos-Session-Token'] = posSessionTokenRef.current;
        }
        await fetch('/api/pos/employee-auth/lock', {
          method: 'POST',
          credentials: 'include',
          keepalive: reason === 'app_background',
          headers,
          body: JSON.stringify({ reason }),
        });
      } catch {
        // UI remains locked immediately even if offline
      }
    },
    [cashier]
  );

  const sendActivityHeartbeat = useCallback(async () => {
    if (!cashier || isLocked) return;
    const now = Date.now();
    if (now - lastHeartbeatRef.current < 30000) return;
    lastHeartbeatRef.current = now;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (posSessionTokenRef.current) {
        headers['X-Pos-Session-Token'] = posSessionTokenRef.current;
      }
      const res = await fetch('/api/pos/employee-auth/heartbeat', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
      if (res.status === 423) {
        setIsLocked(true);
        setLockReason('inactivity_timeout');
      } else if (res.status === 401) {
        setCashier(null);
        setActivePosSession(null);
        setPosSessionToken('');
        posSessionTokenRef.current = '';
        setIsLocked(false);
      }
    } catch {}
  }, [cashier, isLocked]);

  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    if (!cashier || isLocked) return;

    sendActivityHeartbeat();
    inactivityTimerRef.current = setTimeout(() => {
      lockSessionOnBackend('inactivity_timeout');
    }, POS_INACTIVITY_LOCK_MS);
  }, [cashier, isLocked, sendActivityHeartbeat, lockSessionOnBackend]);

  useEffect(() => {
    if (!cashier) {
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
      return;
    }

    const handleActivity = () => resetInactivityTimer();
    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (!isLocked) {
          lockSessionOnBackend('app_background');
        }
      } else {
        // Re-check authoritative backend session when Mini App / tab returns to foreground
        syncPosSessionFromServer();
      }
    };

    window.addEventListener('mousemove', handleActivity);
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('touchstart', handleActivity);
    window.addEventListener('click', handleActivity);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (!isLocked) {
      resetInactivityTimer();
    }

    return () => {
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('click', handleActivity);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (inactivityTimerRef.current) clearTimeout(inactivityTimerRef.current);
    };
  }, [cashier, isLocked, resetInactivityTimer, lockSessionOnBackend, syncPosSessionFromServer]);

  // -------------------------------------------------------------
  // 9. CONTINUOUS HARDWARE BARCODE SCANNER LISTENER
  // -------------------------------------------------------------
  const barcodeBufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (isLocked) return;

      // Handle POS F-Keys
      if (e.key === 'F12') {
        e.preventDefault();
        handleProcessCheckout();
        return;
      } else if (e.key === 'F8') {
        e.preventDefault();
        setPaymentMethod('CASH');
        return;
      } else if (e.key === 'F9') {
        e.preventDefault();
        setPaymentMethod('CARD');
        return;
      } else if (e.key === 'F10') {
        e.preventDefault();
        setPaymentMethod('CLICK');
        return;
      }

      // Check if target is a normal input field (except barcode field)
      const target = e.target as HTMLElement;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      const now = Date.now();
      const timeDiff = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      // Hardware scanners type extremely fast (< 50ms per keystroke)
      if (e.key === 'Enter') {
        if (barcodeBufferRef.current.length >= 3) {
          const scanned = barcodeBufferRef.current;
          barcodeBufferRef.current = '';
          handleBarcodeScanned(scanned);
          return;
        }
        barcodeBufferRef.current = '';
      } else if (e.key.length === 1) {
        if (timeDiff > 60 && !isInput) {
          barcodeBufferRef.current = '';
        }
        barcodeBufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [cart, isLocked]);

  // -------------------------------------------------------------
  // 10. BARCODE SCAN RESOLVER
  // -------------------------------------------------------------
  const handleBarcodeScanned = useCallback(
    (code: string) => {
      const clean = code.trim();
      if (!clean) return;

      // Look up product by barcode in branch-overlaid catalog
      const safeProducts = Array.isArray(activeCatalogProducts) ? activeCatalogProducts : [];
      const found = safeProducts.find(
        (p) =>
          (p.barcode && p.barcode.trim() === clean) ||
          (p.sku && p.sku.trim() === clean) ||
          p.id === clean
      );

      if (found) {
        posAudio.playScanBeep();
        handleAddToCart(found);
        setBarcodeInput('');
      } else {
        posAudio.playError();
        setUnknownBarcode(clean);
      }
    },
    [activeCatalogProducts, cart]
  );

  // -------------------------------------------------------------
  // 11. CART CALCULATIONS & IDEMPOTENCY KEY
  // -------------------------------------------------------------
  const checkoutIdempotencyKeyRef = useRef<string>(
    `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const rotateIdempotencyKey = useCallback(() => {
    checkoutIdempotencyKeyRef.current = `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }, []);

  const handleAddToCart = useCallback(
    (product: Product, qty: number = 1) => {
      if (isLocked) return;
      const trackInv = product.track_inventory !== false && !product.allow_backorder;
      const availableStock = product.available_quantity ?? product.stock_quantity ?? product.stockQuantity ?? 0;
      const productIsKg = isKgProduct(product);

      setCart((prev) => {
        const idx = prev.findIndex((it) => it.product.id === product.id);
        const existingQty = idx >= 0 ? prev[idx].quantity : 0;
        const nextQty = productIsKg
          ? normalizeKgWeight(existingQty + qty)
          : Number((existingQty + qty).toFixed(3));

        if (trackInv && nextQty > availableStock + 0.0001) {
          posAudio.playError();
          showToast?.(
            availableStock <= 0
              ? `"${product.name_uz || product.name}" omborda tugagan!`
              : `"${product.name_uz || product.name}" dan omborda faqat ${availableStock} ${product.unit || 'dona'} mavjud`,
            'warning'
          );
          return prev;
        }

        rotateIdempotencyKey();
        if (idx >= 0) {
          const next = [...prev];
          const existing = next[idx];
          if (productIsKg) {
            const catalogPrice = existing.originalUnitPrice ?? product.price;
            const effectiveUnitPrice = existing.customUnitPrice ?? existing.unitPrice;
            const calcTotal = calculateKgLineTotal(nextQty, effectiveUnitPrice);
            next[idx] = {
              ...existing,
              quantity: nextQty,
              unitPrice: effectiveUnitPrice,
              originalUnitPrice: catalogPrice,
              customUnitPrice: effectiveUnitPrice,
              calculatedTotal: calcTotal,
              isManualTotal: false,
              manualFinalTotal: undefined,
              isPriceModified: effectiveUnitPrice !== catalogPrice,
              total: Math.max(0, calcTotal - existing.discount),
            };
          } else {
            next[idx] = {
              ...existing,
              quantity: nextQty,
              total: Math.max(0, Math.round(nextQty * existing.unitPrice) - existing.discount),
            };
          }
          return next;
        } else {
          if (productIsKg) {
            const qtyNorm = normalizeKgWeight(qty);
            const calcTotal = calculateKgLineTotal(qtyNorm, product.price);
            return [
              ...prev,
              {
                product,
                quantity: qtyNorm,
                unitPrice: product.price,
                originalUnitPrice: product.price,
                customUnitPrice: product.price,
                calculatedTotal: calcTotal,
                isManualTotal: false,
                isPriceModified: false,
                total: Math.max(0, calcTotal),
                discount: 0,
              },
            ];
          }
          const lineTotal = Math.max(0, Math.round(qty * product.price));
          return [
            ...prev,
            {
              product,
              quantity: qty,
              unitPrice: product.price,
              total: lineTotal,
              discount: 0,
            },
          ];
        }
      });
    },
    [isLocked, rotateIdempotencyKey, showToast]
  );

  const handleUpdateCartQty = useCallback(
    (productId: string, newQty: number) => {
      if (isLocked) return;
      setCart((prev) => {
        if (newQty <= 0) {
          rotateIdempotencyKey();
          return prev.filter((it) => it.product.id !== productId);
        }
        return prev.map((it) => {
          if (it.product.id === productId) {
            const productIsKg = isKgProduct(it.product);
            const trackInv = it.product.track_inventory !== false && !it.product.allow_backorder;
            const availableStock = it.product.available_quantity ?? it.product.stock_quantity ?? it.product.stockQuantity ?? 0;
            let finalQty = productIsKg ? normalizeKgWeight(newQty) : Number(newQty.toFixed(3));
            if (trackInv && finalQty > availableStock + 0.0001) {
              posAudio.playError();
              showToast?.(
                `Omborda faqat ${availableStock} ${it.product.unit || 'dona'} mavjud`,
                'warning'
              );
              finalQty = productIsKg ? normalizeKgWeight(availableStock) : availableStock;
              if (finalQty <= 0) return it;
            }
            rotateIdempotencyKey();
            if (productIsKg) {
              const catalogPrice = it.originalUnitPrice ?? it.product.price;
              const effectiveUnitPrice = it.customUnitPrice ?? it.unitPrice;
              const calcTotal = calculateKgLineTotal(finalQty, effectiveUnitPrice);
              return {
                ...it,
                quantity: finalQty,
                unitPrice: effectiveUnitPrice,
                originalUnitPrice: catalogPrice,
                customUnitPrice: effectiveUnitPrice,
                calculatedTotal: calcTotal,
                isManualTotal: false,
                manualFinalTotal: undefined,
                isPriceModified: effectiveUnitPrice !== catalogPrice,
                total: Math.max(0, calcTotal - it.discount),
              };
            }
            return {
              ...it,
              quantity: finalQty,
              total: Math.max(0, Math.round(finalQty * it.unitPrice) - it.discount),
            };
          }
          return it;
        });
      });
    },
    [isLocked, rotateIdempotencyKey, showToast]
  );

  const handleRemoveFromCart = useCallback(
    (productId: string) => {
      if (isLocked) return;
      rotateIdempotencyKey();
      setCart((prev) => prev.filter((it) => it.product.id !== productId));
    },
    [isLocked, rotateIdempotencyKey]
  );

  const handleUpdateCartDiscount = useCallback(
    (productId: string, discount: number) => {
      if (isLocked) return;
      rotateIdempotencyKey();
      setCart((prev) => {
        return prev.map((it) => {
          if (it.product.id === productId) {
            const validDiscount = Math.max(0, discount);
            const productIsKg = isKgProduct(it.product);
            const baseTotal = productIsKg
              ? it.isManualTotal && it.manualFinalTotal && it.manualFinalTotal > 0
                ? it.manualFinalTotal
                : calculateKgLineTotal(it.quantity, it.customUnitPrice ?? it.unitPrice)
              : Math.round(it.quantity * it.unitPrice);
            return {
              ...it,
              discount: validDiscount,
              total: Math.max(0, baseTotal - validDiscount),
            };
          }
          return it;
        });
      });
    },
    [isLocked, rotateIdempotencyKey]
  );

  const handleOpenKgPriceModal = useCallback(
    (product: Product, existingItem?: PosCartLineItem) => {
      if (isLocked) return;
      if (!isKgProduct(product)) {
        showToast?.('Narx tahrirlash faqat kilogrammli (KG) mahsulotlar uchun mavjud.', 'info');
        return;
      }
      if (!canEditKgPrice) {
        posAudio.playError();
        showToast?.('Sizda KG mahsulot narxini tahrirlash huquqi mavjud emas.', 'warning');
        return;
      }
      const inCart = existingItem || cart.find((it) => it.product.id === product.id);
      setKgPriceModalTarget({ product, existingItem: inCart });
    },
    [isLocked, canEditKgPrice, cart, showToast]
  );

  const handleConfirmKgPriceOverride = useCallback(
    (payload: KgPriceOverridePayload) => {
      if (isLocked) return;
      const { product, quantity, customUnitPrice, isManualTotal, manualFinalTotal, reason } = payload;
      if (!isKgProduct(product)) return;

      const qtyNorm = normalizeKgWeight(quantity);
      if (qtyNorm <= 0) return;

      const trackInv = product.track_inventory !== false && !product.allow_backorder;
      const availableStock = product.available_quantity ?? product.stock_quantity ?? product.stockQuantity ?? 0;
      if (trackInv && qtyNorm > availableStock + 0.0001) {
        posAudio.playError();
        showToast?.(
          `Omborda faqat ${availableStock} ${product.unit || 'kg'} mavjud`,
          'warning'
        );
        return;
      }

      const catalogPrice = Math.max(0, Math.round(Number(product.price) || 0));
      const cleanCustomPrice = Math.max(1, Math.round(customUnitPrice));
      const calcTotal = calculateKgLineTotal(qtyNorm, cleanCustomPrice);
      const useManual = Boolean(isManualTotal && manualFinalTotal && manualFinalTotal > 0);
      const approvedBase = useManual ? Math.round(manualFinalTotal!) : calcTotal;
      const displayUnitPrice = useManual
        ? deriveUnitPriceFromManualTotal(qtyNorm, approvedBase)
        : cleanCustomPrice;
      const isModified =
        useManual ||
        cleanCustomPrice !== catalogPrice ||
        approvedBase !== calculateKgLineTotal(qtyNorm, catalogPrice);
      const nowIso = new Date().toISOString();

      rotateIdempotencyKey();
      setCart((prev) => {
        const idx = prev.findIndex((it) => it.product.id === product.id);
        const existingDiscount = idx >= 0 ? prev[idx].discount || 0 : 0;
        const updatedLine: PosCartLineItem = {
          product,
          quantity: qtyNorm,
          unitPrice: displayUnitPrice,
          originalUnitPrice: catalogPrice,
          customUnitPrice: cleanCustomPrice,
          calculatedTotal: calcTotal,
          manualFinalTotal: useManual ? approvedBase : undefined,
          isManualTotal: useManual,
          isPriceModified: isModified,
          priceModifiedAt: isModified ? nowIso : undefined,
          priceChangeReason: reason?.trim() || undefined,
          discount: existingDiscount,
          total: Math.max(0, approvedBase - existingDiscount),
        };
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = updatedLine;
          return next;
        }
        return [...prev, updatedLine];
      });

      posAudio.playScanBeep();
      setKgPriceModalTarget(null);
    },
    [isLocked, rotateIdempotencyKey, showToast]
  );

  const handleClearCart = useCallback(() => {
    rotateIdempotencyKey();
    setCart([]);
    setMatchedCustomer(null);
    setUseCashback(false);
    setCashTendered('');
    setSplitCash('');
    setSplitCard('');
  }, [rotateIdempotencyKey]);

  // Filtered Products (Branch-Specific Stock & Pricing)
  const filteredProducts = useMemo(() => {
    const safeProducts = Array.isArray(activeCatalogProducts) ? activeCatalogProducts : [];
    let list = safeProducts.filter((p) => p && p.is_active !== false && p.is_deleted !== true);

    if (selectedCategory !== 'ALL') {
      list = list.filter((p) => p.category_id === selectedCategory || p.categoryId === selectedCategory);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (p) =>
          (p.name_uz || p.name || '').toLowerCase().includes(q) ||
          (p.barcode && p.barcode.includes(q)) ||
          (p.sku && p.sku.toLowerCase().includes(q))
      );
    }

    return list;
  }, [activeCatalogProducts, selectedCategory, searchQuery]);

  // Subtotal & Calculations
  const subtotal = useMemo(() => {
    return cart.reduce((acc, it) => acc + it.total, 0);
  }, [cart]);

  const cartDiscount = useMemo(() => {
    return cart.reduce((acc, it) => acc + (it.discount || 0), 0);
  }, [cart]);

  const cashbackRedeemed = useMemo(() => {
    if (!useCashback || customerBalance <= 0) return 0;
    return Math.min(customerBalance, subtotal);
  }, [useCashback, customerBalance, subtotal]);

  const payableAmount = useMemo(() => {
    return Math.max(0, subtotal - cashbackRedeemed);
  }, [subtotal, cashbackRedeemed]);

  const changeDue = useMemo(() => {
    if (paymentMethod !== 'CASH' || cashTendered === '') return 0;
    return Number(cashTendered) - payableAmount;
  }, [paymentMethod, cashTendered, payableAmount]);

  const cashbackEarned = useMemo(() => {
    if (!matchedCustomer || payableAmount <= 0) return 0;
    const rate = customerTier === 'GOLD' ? 0.03 : customerTier === 'SILVER' ? 0.02 : 0.01;
    return Math.round(payableAmount * rate);
  }, [matchedCustomer, payableAmount, customerTier]);

  // -------------------------------------------------------------
  // 12. CUSTOMER LOOKUP
  // -------------------------------------------------------------
  const handleSearchCustomer = async () => {
    if (!customerPhone.trim()) {
      setIsLoyaltyPromptOpen(true);
      return;
    }
    try {
      const cleanPhone = customerPhone.replace(/\s+/g, '');
      const res = await fetch(`/api/customers/lookup?phone=${encodeURIComponent(cleanPhone)}`);
      const data = await res.json();
      if (data.success && data.found && data.customer) {
        setMatchedCustomer(data.customer);
        setCustomerBalance(data.cashbackBalance || 0);
        setCustomerTier(data.tier || 'BRONZE');
        posAudio.playScanBeep();
      } else {
        // Fallback search
        const custRes = await fetch(`/api/customers?search=${encodeURIComponent(cleanPhone)}`);
        const custData = await custRes.json();
        if (custData.success && custData.customers?.length > 0) {
          const c = custData.customers[0];
          setMatchedCustomer(c);
          setCustomerBalance(c.cashback_balance || 0);
          setCustomerTier(c.loyalty_tier || 'BRONZE');
          posAudio.playScanBeep();
        } else {
          posAudio.playError();
          showToast?.('Mijoz topilmadi', 'info');
        }
      }
    } catch (e) {
      console.warn('Customer lookup error:', e);
    }
  };

  // -------------------------------------------------------------
  // 13. CHECKOUT TRANSACTION EXECUTION
  // -------------------------------------------------------------
  const handleProcessCheckout = async (targetCustomer?: Customer | null, overrideRedeem?: number) => {
    if (isLocked) {
      showToast?.('Kassa bloklangan! Savdoni yakunlash uchun PIN-kodingizni kiriting.', 'warning');
      return;
    }
    if (cart.length === 0 || isSubmitting) return;

    // If customer has not been checked, prompt: "Xaridorning SAHAR.UZ Loyalty Card kartasi bormi?"
    const effectiveCustomer = targetCustomer !== undefined ? targetCustomer : matchedCustomer;
    if (effectiveCustomer === null && targetCustomer === undefined) {
      setIsLoyaltyPromptOpen(true);
      return;
    }

    const effectiveRedeem = overrideRedeem !== undefined ? overrideRedeem : cashbackRedeemed;
    const effectivePayable = Math.max(0, subtotal - cartDiscount - effectiveRedeem);

    if (paymentMethod === 'CASH' && cashTendered !== '' && Number(cashTendered) < effectivePayable) {
      posAudio.playError();
      showToast?.('Mijoz bergan pul summa uchun yetarli emas', 'warning');
      return;
    }

    setIsSubmitting(true);

    try {
      const currentIdemKey = checkoutIdempotencyKeyRef.current;

      // Step 4–10 POS Automatic Bank Terminal Payment Flow when branch+register has active terminal
      let terminalTransactionId: string | undefined;
      if (paymentMethod === 'CARD' && posActiveTerminals.length > 0 && effectiveBranchId) {
        const matchedTerminal =
          posActiveTerminals.find(
            (t: any) => Array.isArray(t.payment_methods) && t.payment_methods.includes(selectedCardBrand)
          ) || posActiveTerminals[0];

        const termRes = await fetch('/api/integration-center/pos/terminal-pay', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...getPosRequestHeaders(),
          },
          body: JSON.stringify({
            branch_id: effectiveBranchId,
            register_id: activePosSession?.register_id || registerId || 'KASSA-01',
            payment_method: selectedCardBrand,
            amount: effectivePayable,
            idempotency_key: `term_${currentIdemKey}`,
            configuration_id: matchedTerminal.configuration_id,
            items: cart.map((it) => ({
              name: it.product.name_uz || it.product.name,
              quantity: it.quantity,
              unit_price: it.unitPrice,
              discount: it.discount || 0,
              vat_rate_pct: 12,
              total: it.total,
            })),
          }),
        });
        const termParsed = await safeParseJson(termRes);
        const termData = termParsed.data;
        if (!termRes.ok || !termData?.success) {
          if (termData?.transaction?.status === 'TIMEOUT_UNKNOWN') {
            setPendingTerminalTx(termData.transaction);
          }
          posAudio.playError();
          showToast?.(termData?.error || 'Bank terminali to‘lovni tasdiqlamadi', 'warning');
          setIsSubmitting(false);
          return;
        }
        terminalTransactionId = termData.transaction?.transaction_id;
        setPendingTerminalTx(null);
        if (
          termData.fiscalTransaction &&
          (termData.fiscalTransaction.status === 'FISCAL_RETRY_REQUIRED' ||
            termData.fiscalTransaction.status === 'FISCAL_PENDING')
        ) {
          setPendingFiscalTx(termData.fiscalTransaction);
          showToast?.('To‘lov PAID bo‘ldi, fiskal chek qayta yuborish navbatida', 'info');
        } else {
          setPendingFiscalTx(null);
        }
      }

      const salePayload = {
        idempotencyKey: currentIdemKey,
        terminalTransactionId,
        customerId: effectiveCustomer ? effectiveCustomer.id : 'cust-guest-anonymous',
        customerName: effectiveCustomer ? effectiveCustomer.name : 'Oddiy xaridor',
        customerPhone: effectiveCustomer ? effectiveCustomer.phone : '',
        branch,
        branch_id: activePosSession?.branch_id || branchId || undefined,
        register_id: activePosSession?.register_id || registerId,
        shift: activeShift ? `${activeShift.shift_number}-smena` : '1-smena',
        items: cart.map((it) => {
          const baseItem = {
            productId: it.product.id,
            productName: it.product.name_uz || it.product.name,
            sku: it.product.sku,
            barcode: it.product.barcode,
            quantity: it.quantity,
            price: it.unitPrice,
            total: it.total,
            costPrice: it.product.cost_price || 0,
            unit: it.product.unit || 'dona',
          };
          if (!isKgProduct(it.product)) {
            return baseItem;
          }
          const origPrice = it.originalUnitPrice ?? it.product.price;
          const customPrice = it.customUnitPrice ?? it.unitPrice;
          const calcTotal = it.calculatedTotal ?? calculateKgLineTotal(it.quantity, customPrice);
          return {
            ...baseItem,
            measurement_unit: 'kg',
            originalUnitPrice: origPrice,
            customUnitPrice: customPrice,
            calculatedTotal: calcTotal,
            manualFinalTotal: it.isManualTotal ? it.manualFinalTotal : undefined,
            finalApprovedTotal: it.total,
            isManualTotal: Boolean(it.isManualTotal),
            isPriceModified: Boolean(it.isPriceModified || it.isManualTotal),
            priceModifiedAt: it.priceModifiedAt,
            priceChangeReason: it.priceChangeReason,
          };
        }),
        totalAmount: subtotal,
        discountAmount: cartDiscount,
        cashbackRedeemed: effectiveRedeem,
        paymentMethod,
        splitDetails:
          paymentMethod === 'SPLIT'
            ? {
                cashAmount: Number(splitCash) || 0,
                cardAmount: Number(splitCard) || 0,
              }
            : undefined,
        note: `POS Terminal: ${activePosSession?.register_id || registerId}`,
      };

      const res = await fetch('/api/offline-sales', {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...getPosRequestHeaders(),
          'Idempotency-Key': currentIdemKey,
        },
        body: JSON.stringify(salePayload),
      });

      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (res.status === 423 || data?.code === 'POS_SESSION_LOCKED') {
        posAudio.playError();
        setIsLocked(true);
        setLockReason(data?.session?.lock_reason || 'inactivity_timeout');
        showToast?.(data?.error || 'Kassa bloklangan. PIN-kod kiriting.', 'warning');
        return;
      }
      if (res.status === 401 && (data?.code === 'POS_SESSION_EXPIRED' || data?.code === 'POS_SESSION_ENDED' || data?.code === 'EMPLOYEE_DISABLED')) {
        posAudio.playError();
        setCashier(null);
        setActivePosSession(null);
        setPosSessionToken('');
        posSessionTokenRef.current = '';
        setIsLocked(false);
        showToast?.(data?.error || 'Kassa sessiyasi yakunlangan. Qayta kiring.', 'warning');
        return;
      }
      if (!res.ok || !data?.success) {
        posAudio.playError();
        showToast?.(data?.error || 'Xaridni saqlab bo‘lmadi', 'warning');
        return;
      }

      // Success! Refresh branch stock & shift live status
      posAudio.playPaymentSuccess();
      setCompletedSale(data.sale);
      setIsReceiptModalOpen(true);

      fetchActiveShift();
      fetchBranchProducts();

      // Clear cart
      handleClearCart();
    } catch (e: any) {
      posAudio.playError();
      showToast?.(e.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------------------------------------------------
  // 14. LOGIN & LOGOUT HANDLERS
  // -------------------------------------------------------------
  const handleLoginSuccess = (
    loggedInCashier: PosCashierUser,
    token: string,
    loginBranch: string,
    loginRegister: string,
    session?: Omit<PosEmployeeSession, 'session_token_hash'>,
    _employee?: PosEmployeePublic
  ) => {
    setCashier(loggedInCashier);
    setPosSessionToken(token);
    posSessionTokenRef.current = token;
    if (session) setActivePosSession(session);
    setBranch(loginBranch);
    if (loggedInCashier.branch_id) {
      setBranchId(loggedInCashier.branch_id);
    }
    setRegisterId(loginRegister);
    setIsLocked(false);
    setLockReason(null);
    lastHeartbeatRef.current = Date.now();
  };

  const handleLogout = async () => {
    try {
      const headers: Record<string, string> = {};
      if (posSessionTokenRef.current) {
        headers['X-Pos-Session-Token'] = posSessionTokenRef.current;
      }
      await fetch('/api/pos/employee-auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
    } catch {}

    setCashier(null);
    setActivePosSession(null);
    setPosSessionToken('');
    posSessionTokenRef.current = '';
    setIsLocked(false);
    setLockReason(null);
    handleClearCart();
  };

  // Loading backend POS session state
  if (isConfigLoading) {
    return (
      <div className="fixed inset-0 z-50 bg-[#0B1120] text-slate-100 flex flex-col items-center justify-center p-6 font-sans">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-red-600 to-rose-500 flex items-center justify-center shadow-lg shadow-red-600/30 mb-4 animate-pulse">
          <Store className="w-6 h-6 text-white" />
        </div>
        <div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-sm font-bold text-white">Kassa sessiyasi tekshirilmoqda...</p>
        <p className="text-xs text-slate-400 mt-1">SAHAR.UZ Xodim POS Tizimi</p>
      </div>
    );
  }

  // Always require individual employee selection + PIN authentication on POS entry
  if (!cashier) {
    return (
      <PosLoginScreen
        initialBranchId={branchId || adminUser?.branch_id || undefined}
        isSuperAdmin={Boolean(isSuperAdmin)}
        onOpenEmployeeManagement={() => navigate('admin_engine', { module: 'pos_employees' })}
        onLoginSuccess={handleLoginSuccess}
        onExit={() => navigate('home')}
      />
    );
  }

  return (
    <div className="pos-dark-scope w-full min-h-screen bg-[#0B1120] text-slate-100 flex flex-col font-sans select-none pb-16">
      {/* ======================================================== */}
      {/* UNIFIED 7-SECTION POS MODULE NAVIGATION BAR              */}
      {/* ======================================================== */}
      <nav className="px-3 sm:px-5 py-2 bg-[#070B14] border-b border-slate-800 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'OFFLINE', label: 'Offline savdo', icon: ShoppingCart },
            { id: 'ONLINE_ORDERS', label: 'Online buyurtmalar', icon: ShoppingBag, badge: newOnlineOrdersCount },
            { id: 'SALES_HISTORY', label: 'Savdolar tarixi', icon: History },
            { id: 'RETURNS', label: 'Qaytarishlar', icon: RotateCcw },
            { id: 'SHIFTS', label: 'Kassa smenasi', icon: Clock },
            { id: 'RECEIPTS', label: 'Cheklar', icon: FileText },
            { id: 'REPORTS', label: 'Kassa hisoboti', icon: BarChart3 },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activePosSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActivePosSection(tab.id as PosSectionKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all cursor-pointer border ${
                  isActive
                    ? 'bg-red-600 border-red-500 text-white shadow-md shadow-red-600/25'
                    : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-white text-red-700 font-mono font-black text-[10px] leading-none">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => navigate('home')}
          className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 whitespace-nowrap flex items-center gap-1 cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Chiqish</span>
        </button>
      </nav>

      {/* SECTION 1: OFFLINE SAVDO (Responsive Desktop/Tablet/Mobile) */}
      {activePosSection === 'OFFLINE' && deviceMode === 'DESKTOP' && (
        <PosDesktopLayout
          products={filteredProducts}
          categories={categories}
          cart={cart}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          barcodeInput={barcodeInput}
          onBarcodeInput={setBarcodeInput}
          onBarcodeSubmit={handleBarcodeScanned}
          onAddToCart={handleAddToCart}
          onUpdateCartQty={handleUpdateCartQty}
          onRemoveFromCart={handleRemoveFromCart}
          onClearCart={handleClearCart}
          customerPhone={customerPhone}
          onCustomerPhoneChange={setCustomerPhone}
          onSearchCustomer={handleSearchCustomer}
          matchedCustomer={matchedCustomer}
          customerBalance={customerBalance}
          customerTier={customerTier}
          useCashback={useCashback}
          onToggleUseCashback={() => setUseCashback(!useCashback)}
          onClearCustomer={() => {
            setMatchedCustomer(null);
            setCustomerPhone('');
            setUseCashback(false);
          }}
          paymentMethod={paymentMethod}
          onSelectPaymentMethod={setPaymentMethod}
          cashTendered={cashTendered}
          onCashTenderedChange={setCashTendered}
          splitCash={splitCash}
          splitCard={splitCard}
          onSplitCashChange={setSplitCash}
          onSplitCardChange={setSplitCard}
          subtotal={subtotal}
          cartDiscount={cartDiscount}
          cashbackRedeemed={cashbackRedeemed}
          payableAmount={payableAmount}
          changeDue={changeDue}
          cashbackEarned={cashbackEarned}
          isSubmitting={isSubmitting}
          onProcessCheckout={handleProcessCheckout}
          activeShift={activeShift}
          cashierName={cashier.name}
          branchName={branch}
          registerId={registerId}
          onOpenShiftModal={() => {
            setShiftModalMode('OPEN');
            setIsShiftModalOpen(true);
          }}
          onCloseShiftModal={() => {
            setShiftModalMode('CLOSE');
            setIsShiftModalOpen(true);
          }}
          onOpenCashMovementModal={() => setIsCashMovementOpen(true)}
          onOpenReturnsModal={() => setActivePosSection('RETURNS')}
          onOpenWriteOffModal={() => setIsWriteOffOpen(true)}
          onLockScreen={() => lockSessionOnBackend('manual_lock')}
          pinProtectionEnabled={true}
          onOpenCameraScanner={() => setIsCameraScannerOpen(true)}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled(posAudio.toggle())}
          onSwitchCashier={handleLogout}
          onUpdateCartDiscount={handleUpdateCartDiscount}
          canEditKgPrice={canEditKgPrice}
          onOpenKgPriceModal={handleOpenKgPriceModal}
        />
      )}

      {activePosSection === 'OFFLINE' && deviceMode === 'TABLET' && (
        <PosTabletLayout
          products={filteredProducts}
          categories={categories}
          cart={cart}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onAddToCart={handleAddToCart}
          onUpdateCartQty={handleUpdateCartQty}
          onRemoveFromCart={handleRemoveFromCart}
          onClearCart={handleClearCart}
          customerPhone={customerPhone}
          onCustomerPhoneChange={setCustomerPhone}
          onSearchCustomer={handleSearchCustomer}
          matchedCustomer={matchedCustomer}
          customerBalance={customerBalance}
          customerTier={customerTier}
          useCashback={useCashback}
          onToggleUseCashback={() => setUseCashback(!useCashback)}
          onClearCustomer={() => {
            setMatchedCustomer(null);
            setCustomerPhone('');
            setUseCashback(false);
          }}
          paymentMethod={paymentMethod}
          onSelectPaymentMethod={setPaymentMethod}
          cashTendered={cashTendered}
          onCashTenderedChange={setCashTendered}
          splitCash={splitCash}
          splitCard={splitCard}
          onSplitCashChange={setSplitCash}
          onSplitCardChange={setSplitCard}
          subtotal={subtotal}
          cartDiscount={cartDiscount}
          cashbackRedeemed={cashbackRedeemed}
          payableAmount={payableAmount}
          changeDue={changeDue}
          isSubmitting={isSubmitting}
          onProcessCheckout={handleProcessCheckout}
          activeShift={activeShift}
          cashierName={cashier.name}
          branchName={branch}
          registerId={registerId}
          onOpenShiftModal={() => {
            setShiftModalMode('OPEN');
            setIsShiftModalOpen(true);
          }}
          onCloseShiftModal={() => {
            setShiftModalMode('CLOSE');
            setIsShiftModalOpen(true);
          }}
          onOpenCashMovementModal={() => setIsCashMovementOpen(true)}
          onOpenReturnsModal={() => setActivePosSection('RETURNS')}
          onOpenWriteOffModal={() => setIsWriteOffOpen(true)}
          onLockScreen={() => lockSessionOnBackend('manual_lock')}
          pinProtectionEnabled={true}
          onOpenCameraScanner={() => setIsCameraScannerOpen(true)}
          onSwitchCashier={handleLogout}
          canEditKgPrice={canEditKgPrice}
          onOpenKgPriceModal={handleOpenKgPriceModal}
        />
      )}

      {activePosSection === 'OFFLINE' && deviceMode === 'MOBILE' && (
        <PosMobileLayout
          products={filteredProducts}
          categories={categories}
          cart={cart}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onAddToCart={handleAddToCart}
          onUpdateCartQty={handleUpdateCartQty}
          onRemoveFromCart={handleRemoveFromCart}
          onClearCart={handleClearCart}
          customerPhone={customerPhone}
          onCustomerPhoneChange={setCustomerPhone}
          onSearchCustomer={handleSearchCustomer}
          matchedCustomer={matchedCustomer}
          customerBalance={customerBalance}
          customerTier={customerTier}
          useCashback={useCashback}
          onToggleUseCashback={() => setUseCashback(!useCashback)}
          onClearCustomer={() => {
            setMatchedCustomer(null);
            setCustomerPhone('');
            setUseCashback(false);
          }}
          paymentMethod={paymentMethod}
          onSelectPaymentMethod={setPaymentMethod}
          cashTendered={cashTendered}
          onCashTenderedChange={setCashTendered}
          splitCash={splitCash}
          splitCard={splitCard}
          onSplitCashChange={setSplitCash}
          onSplitCardChange={setSplitCard}
          subtotal={subtotal}
          cartDiscount={cartDiscount}
          cashbackRedeemed={cashbackRedeemed}
          payableAmount={payableAmount}
          changeDue={changeDue}
          isSubmitting={isSubmitting}
          onProcessCheckout={handleProcessCheckout}
          activeShift={activeShift}
          cashierName={cashier.name}
          branchName={branch}
          registerId={registerId}
          onOpenShiftModal={() => {
            setShiftModalMode('OPEN');
            setIsShiftModalOpen(true);
          }}
          onCloseShiftModal={() => {
            setShiftModalMode('CLOSE');
            setIsShiftModalOpen(true);
          }}
          onOpenCashMovementModal={() => setIsCashMovementOpen(true)}
          onOpenReturnsModal={() => setActivePosSection('RETURNS')}
          onOpenWriteOffModal={() => setIsWriteOffOpen(true)}
          onLockScreen={() => lockSessionOnBackend('manual_lock')}
          pinProtectionEnabled={true}
          onOpenCameraScanner={() => setIsCameraScannerOpen(true)}
          onSwitchCashier={handleLogout}
          canEditKgPrice={canEditKgPrice}
          onOpenKgPriceModal={handleOpenKgPriceModal}
          posActiveTerminals={posActiveTerminals}
          selectedCardBrand={selectedCardBrand}
          onSelectCardBrand={setSelectedCardBrand}
          pendingTerminalTx={pendingTerminalTx}
          onCheckPendingTerminalStatus={async () => {
            if (!pendingTerminalTx?.transaction_id) return;
            const res = await fetch(
              `/api/integration-center/transactions/${pendingTerminalTx.transaction_id}/status-check`,
              {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json', ...getPosRequestHeaders() },
                body: JSON.stringify({ branch_id: effectiveBranchId }),
              }
            );
            const parsed = await safeParseJson(res);
            if (parsed.data?.transaction?.status === 'PAID') {
              setPendingTerminalTx(null);
              showToast?.('Tranzaksiya PAID holatida tasdiqlandi!', 'success');
            } else {
              showToast?.(parsed.data?.error || 'Holat tekshirildi', 'info');
            }
          }}
          pendingFiscalTx={pendingFiscalTx}
          onRetryPendingFiscal={async () => {
            if (!pendingFiscalTx?.id) return;
            const res = await fetch(
              `/api/integration-center/fiscal/${pendingFiscalTx.id}/retry`,
              {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json', ...getPosRequestHeaders() },
                body: JSON.stringify({ branch_id: effectiveBranchId }),
              }
            );
            const parsed = await safeParseJson(res);
            if (res.ok && parsed.data?.success) {
              setPendingFiscalTx(null);
              showToast?.('Fiskal chek muvaffaqiyatli yaratildi (bankdan qayta yechilmadi)', 'success');
            } else {
              showToast?.(parsed.data?.error || 'Fiskal qayta urinishda xatolik', 'warning');
            }
          }}
        />
      )}

      {/* SECTION 2: ONLINE BUYURTMALAR */}
      {activePosSection === 'ONLINE_ORDERS' && (
        <PosOnlineOrdersTab
          cashierId={cashier.id}
          cashierName={cashier.name}
          branchName={branch}
          registerId={registerId}
          showToast={showToast}
          onOrdersCountChange={setNewOnlineOrdersCount}
          onShiftMutated={fetchActiveShift}
        />
      )}

      {/* SECTION 3: SAVDOLAR TARIXI */}
      {activePosSection === 'SALES_HISTORY' && (
        <PosSalesHistoryTab
          branchName={branch}
          showToast={showToast}
          onStartReturn={(sale) => {
            setReturnTargetSale(sale);
            setActivePosSection('RETURNS');
          }}
        />
      )}

      {/* SECTION 4: QAYTARISHLAR */}
      {activePosSection === 'RETURNS' && (
        <PosReturnsTab
          cashierName={cashier.name}
          initialTarget={returnTargetSale}
          showToast={showToast}
          onReturnCompleted={fetchActiveShift}
        />
      )}

      {/* SECTION 5: KASSA SMENASI */}
      {activePosSection === 'SHIFTS' && (
        <PosShiftTab
          activeShift={activeShift}
          branchName={branch}
          registerId={registerId}
          cashierId={cashier.id}
          cashierName={cashier.name}
          onOpenShiftModal={() => {
            setShiftModalMode('OPEN');
            setIsShiftModalOpen(true);
          }}
          onCloseShiftModal={() => {
            setShiftModalMode('CLOSE');
            setIsShiftModalOpen(true);
          }}
          onOpenCashMovementModal={() => setIsCashMovementOpen(true)}
          onRefreshShift={fetchActiveShift}
        />
      )}

      {/* SECTION 6: CHEKLAR */}
      {activePosSection === 'RECEIPTS' && (
        <PosReceiptsTab branchName={branch} showToast={showToast} />
      )}

      {/* SECTION 7: KASSA HISOBOTI */}
      {activePosSection === 'REPORTS' && (
        <PosReportsTab branchName={branch} showToast={showToast} />
      )}

      {/* ======================================================== */}
      {/* MODALS STACK                                             */}
      {/* ======================================================== */}

      {/* Shift Modal (Open or Close Z-Report) */}
      {isShiftModalOpen && (
        <PosShiftModal
          mode={shiftModalMode}
          shift={activeShift}
          cashierName={cashier.name}
          cashierId={cashier.id}
          branch={branch}
          registerId={registerId}
          isOpen={isShiftModalOpen}
          onClose={() => setIsShiftModalOpen(false)}
          onShiftOpened={(newShift) => {
            setActiveShift(newShift);
            showToast?.('Smena muvaffaqiyatli ochildi!', 'success');
          }}
          onShiftClosed={(closedShift) => {
            setActiveShift(null);
            showToast?.('Z-Hisobot yopildi va saqlandi!', 'success');
          }}
        />
      )}

      {/* Automatic & Manual Lock Screen Modal (Backend-verified PIN unlock preserves cart) */}
      {isLocked && (
        <PosLockScreenModal
          cashierName={cashier.name}
          cashierId={cashier.id}
          branchName={branch}
          registerId={registerId}
          posSessionToken={posSessionToken}
          lockReason={lockReason}
          cartCount={cart.length}
          cartTotal={payableAmount}
          isOpen={isLocked}
          onUnlock={(unlockedSession) => {
            if (unlockedSession) setActivePosSession(unlockedSession);
            setIsLocked(false);
            setLockReason(null);
            lastHeartbeatRef.current = Date.now();
          }}
          onLogout={handleLogout}
        />
      )}

      {/* Unknown Barcode Handler Modal */}
      {unknownBarcode && (
        <PosUnknownBarcodeModal
          barcode={unknownBarcode}
          catalogProducts={activeCatalogProducts}
          isOpen={Boolean(unknownBarcode)}
          onClose={() => setUnknownBarcode(null)}
          onAddCustomItem={(item) => {
            const tempProduct: Product = {
              id: `custom-${Date.now()}`,
              name_uz: item.name,
              name: item.name,
              price: item.price,
              barcode: item.barcode,
              image: '',
              unit: 'dona',
            };
            handleAddToCart(tempProduct, 1);
          }}
          onAttachBarcodeToProduct={(prodId, code) => {
            const p = activeCatalogProducts.find((x) => x.id === prodId);
            if (p) {
              p.barcode = code;
              handleAddToCart(p, 1);
              showToast?.(`Shtrix-kod "${p.name_uz || p.name}" mahsulotiga biriktirildi`, 'success');
            }
          }}
        />
      )}

      {/* Cash Movement Modal */}
      {isCashMovementOpen && activeShift && (
        <PosCashMovementModal
          shiftId={activeShift.id}
          cashierName={cashier.name}
          isOpen={isCashMovementOpen}
          onClose={() => setIsCashMovementOpen(false)}
          onMovementSuccess={(updatedShift) => {
            setActiveShift(updatedShift);
            showToast?.('Kassa harakati qayd etildi', 'success');
          }}
        />
      )}

      {/* Product Returns Modal */}
      {isReturnsModalOpen && (
        <PosReturnsModal
          cashierName={cashier.name}
          isOpen={isReturnsModalOpen}
          onClose={() => setIsReturnsModalOpen(false)}
          onRefundCompleted={() => {
            fetchActiveShift();
            fetchBranchProducts();
            showToast?.('Xarid qaytarildi va kassa hisob-kitobi yangilandi', 'success');
          }}
        />
      )}

      {/* Loyalty Card Verification Modal ("Xaridorning SAHAR.UZ Loyalty Card kartasi bormi?") */}
      {isLoyaltyPromptOpen && (
        <PosLoyaltyPromptModal
          isOpen={isLoyaltyPromptOpen}
          onClose={() => setIsLoyaltyPromptOpen(false)}
          payableAmount={payableAmount}
          subtotal={subtotal}
          onContinueWithoutLoyalty={() => {
            setIsLoyaltyPromptOpen(false);
            handleProcessCheckout(null, 0);
          }}
          onCustomerIdentified={(identifiedCustomer, balance, tier, redeemAmt) => {
            setIsLoyaltyPromptOpen(false);
            setMatchedCustomer(identifiedCustomer);
            setCustomerBalance(balance);
            setCustomerTier(tier);
            if (redeemAmt > 0) {
              setUseCashback(true);
            }
            handleProcessCheckout(identifiedCustomer, redeemAmt);
          }}
        />
      )}

      {/* Expired / Damaged Write-off (Hisobdan chiqarish / Spisaniye) Modal */}
      {isWriteOffOpen && (
        <PosWriteOffModal
          isOpen={isWriteOffOpen}
          onClose={() => setIsWriteOffOpen(false)}
          products={activeCatalogProducts}
          cashierName={cashier.name}
          branch={branch}
          branchId={effectiveBranchId}
          posSessionToken={posSessionToken}
          onWriteOffSuccess={(productId, qty) => {
            fetchActiveShift();
            fetchBranchProducts();
            showToast?.(`${qty} ta mahsulot ombordan hisobdan chiqarildi`, 'info');
          }}
        />
      )}

      {/* Thermal ESC/POS Receipt Modal */}
      {isReceiptModalOpen && completedSale && (
        <PosReceiptModal
          sale={completedSale}
          isOpen={isReceiptModalOpen}
          onClose={() => {
            setIsReceiptModalOpen(false);
            setCompletedSale(null);
          }}
          branchName={branch}
          cashierName={cashier.name}
          posSessionToken={posSessionToken}
        />
      )}

      {/* Camera Barcode Scanner Modal */}
      {isCameraScannerOpen && (
        <PosProductBarcodeScannerModal
          isOpen={isCameraScannerOpen}
          onClose={() => setIsCameraScannerOpen(false)}
          onProductScanned={(prod, qtyDelta = 1) => {
            handleAddToCart(prod, qtyDelta);
            posAudio.playScanBeep();
            return { success: true };
          }}
          notify={(msg, type) => showToast?.(msg, type === 'error' ? 'warning' : (type || 'info'))}
        />
      )}

      {/* KG Product Price & Scale Weight Editor Modal (strictly KG items only) */}
      {kgPriceModalTarget && (
        <PosKgPriceEditModal
          isOpen={Boolean(kgPriceModalTarget)}
          product={kgPriceModalTarget.product}
          initialQuantity={kgPriceModalTarget.existingItem?.quantity ?? 1}
          initialUnitPrice={
            kgPriceModalTarget.existingItem?.customUnitPrice ??
            kgPriceModalTarget.existingItem?.unitPrice ??
            kgPriceModalTarget.product.price
          }
          initialIsManualTotal={Boolean(kgPriceModalTarget.existingItem?.isManualTotal)}
          initialManualFinalTotal={kgPriceModalTarget.existingItem?.manualFinalTotal}
          initialReason={kgPriceModalTarget.existingItem?.priceChangeReason ?? ''}
          onConfirm={handleConfirmKgPriceOverride}
          onClose={() => setKgPriceModalTarget(null)}
        />
      )}
    </div>
  );
};
