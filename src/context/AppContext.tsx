import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  ReactNode,
} from 'react';
import {
  Category,
  Product,
  CartItem,
  DeliveryAddress,
  Customer,
  Order,
  OrderStatus,
  Language,
  ScreenType,
  DeliveryMethod,
  DeliveryType,
  LoyaltyTransaction,
  Bonus,
  ProductBundle,
  PromoCode,
  PromoCodeValidationResult,
  AdminUser,
  CourierProfileData,
  ProductVariant,
  AppMode,
  PromotionalBanner,
} from '../types';
import { db } from '../services/database';
import { authService } from '../services/authService';
import { productService } from '../services/productService';
import { categoryService } from '../services/categoryService';
import { cartService } from '../services/cartService';
import { favoriteService } from '../services/favoriteService';
import { addressService } from '../services/addressService';
import { orderService } from '../services/orderService';
import { reorderService } from '../services/reorderService';
import { deliveryService } from '../services/deliveryService';
import { telegramService, TelegramUser } from '../services/telegramService';
import { loyaltyService } from '../services/loyaltyService';
import {
  NavHistoryEntry,
  buildAdminEnginePath,
  parseAdminEnginePath,
  preserveTelegramHash,
  pushHistoryEntry,
  resolvePopStateStack,
  isBrowserNavState,
} from '../utils/navigationHistory';
import { appNotificationService } from '../services/appNotificationService';
import { bonusService } from '../services/bonusService';
import { translations, TranslationKey, formatPrice } from '../i18n/translations';
import { ReorderModal } from '../components/ReorderModal';

interface ToastState {
  id: number;
  message: string;
  type?: 'success' | 'info' | 'warning';
}

export type AppLifecyclePhase = 'INITIALIZING' | 'AUTHENTICATING' | 'LOADING_DATA' | 'READY' | 'ERROR';

export type BannerItem = PromotionalBanner;

export interface TelegramUserData {
  id?: number;
  firstName?: string;
  lastName?: string;
  username?: string;
  languageCode?: string;
  isTelegram: boolean;
}

interface AppContextType {
  // 5-Phase App Lifecycle State
  lifecyclePhase: AppLifecyclePhase;
  lifecycleError: string | null;
  isRoleResolved: boolean;
  retryLifecycle: () => void;
  continueAsGuest: () => void;
  logoutCustomer: () => Promise<void>;
  banners: BannerItem[];
  activeBranchId: string;
  setActiveBranchId: (branchId: string) => void;
  refreshBanners: (branchIdOverride?: string) => Promise<void>;
  cashbackRate: number;

  // Language & i18n
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  formatMoney: (amount: number) => string;

  // Navigation
  currentScreen: ScreenType;
  screenParams: Record<string, any>;
  navigate: (screen: ScreenType, params?: Record<string, any>) => void;
  replaceCurrentParams: (params: Record<string, any>) => void;
  goBack: () => void;
  canGoBack: boolean;
  navigationStackLength: number;
  registerBackHandler: (handler: () => boolean) => () => void;
  registerScrollContainer: (el: HTMLElement | null) => void;

  // Categories & Products
  categories: Category[];
  products: Product[];
  selectedCategoryId: string | null;
  setSelectedCategoryId: (id: string | null) => void;
  getProductById: (id: string) => Product | undefined;
  getCategoryById: (id: string) => Category | undefined;
  addProduct: (product: Partial<Product>) => Promise<Product | void> | void;
  addCategory: (category: Partial<Category>) => void;
  updateProduct: (id: string, updates: Partial<Product>) => Promise<void> | void;
  deleteProduct: (id: string) => Promise<void> | void;
  archiveProduct: (id: string, reason?: string) => Promise<void> | void;
  restoreProduct: (id: string) => Promise<void> | void;
  setProductVisibility: (id: string, visibility: 'VISIBLE' | 'HIDDEN') => Promise<void> | void;

  // Product Details Modal/Screen
  detailProduct: Product | null;
  activeProductModal: Product | null;
  openProductDetails: (product: Product) => void;
  closeProductDetails: () => void;

  // Cart
  cart: CartItem[];
  addToCart: (product: Product, quantity?: number, variant?: ProductVariant) => void;
  addBundleToCart: (bundle: ProductBundle, quantity?: number) => void;
  removeFromCart: (productId: string, variantId?: string) => void;
  updateCartQuantity: (productId: string, quantity: number, variantId?: string) => void;
  clearCart: () => void;
  getItemQuantity: (productId: string, variantId?: string) => number;
  cartItemsCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  freeDeliveryThreshold: number;
  isFreeDelivery: boolean;
  amountNeededForFreeDelivery: number;

  // Loyalty & Cashback
  loyaltyBalance: number;
  redeemedPoints: number;
  applyLoyaltyPoints: (points: number) => void;
  clearLoyaltyPoints: () => void;
  loyaltyTransactions: LoyaltyTransaction[];
  refreshLoyaltyAndBonuses: (targetCustId?: string) => Promise<void>;

  // Maxsus Bonuslar (Phase 17)
  bonuses: Bonus[];
  activeBonuses: Bonus[];
  selectedBonusId: string | null;
  appliedBonus: Bonus | null;
  bonusDiscount: number;
  selectBonus: (bonusId: string | null) => void;
  isBonusCenterOpen: boolean;
  setIsBonusCenterOpen: (open: boolean) => void;
  bonusCenterInitialTab: 'ACTIVE' | 'HISTORY' | 'RULES';
  openBonusCenter: (tab?: 'ACTIVE' | 'HISTORY' | 'RULES') => void;

  // Notification Engine & Center
  isNotificationCenterOpen: boolean;
  setIsNotificationCenterOpen: (open: boolean) => void;
  isNotificationSettingsOpen: boolean;
  setIsNotificationSettingsOpen: (open: boolean) => void;
  unreadNotificationsCount: number;

  // Favorites
  favoriteIds: string[];
  toggleFavorite: (productId: string) => void;
  isFavorite: (productId: string) => boolean;
  favoritesCount: number;
  addAllFavoritesToCart: () => void;

  // Customer & Addresses
  customer: Customer;
  updateCustomer: (updates: Partial<Customer>) => void;
  deleteCustomerAccount: () => { success: boolean; error?: string };
  addresses: DeliveryAddress[];
  selectedAddressId: string;
  selectedAddress: DeliveryAddress | undefined;
  setSelectedAddressId: (id: string) => void;
  refreshAddresses: () => Promise<DeliveryAddress[]>;
  addAddress: (address: Omit<DeliveryAddress, 'id'>) => Promise<DeliveryAddress>;
  updateAddress: (id: string, updates: Partial<DeliveryAddress>) => Promise<any>;
  deleteAddress: (id: string, opts?: { nextDefaultId?: string; clearDefault?: boolean }) => Promise<void>;
  restoreAddress: (id: string) => Promise<void>;

  // Promo Codes System (SAHAR.UZ)
  appliedPromo: PromoCode | null;
  promoDiscount: number;
  applyPromoCode: (code: string) => PromoCodeValidationResult;
  removePromoCode: () => void;

  // Orders
  orders: Order[];
  createOrder: (data: {
    deliveryMethod: DeliveryMethod;
    deliveryType?: DeliveryType;
    pickupBranchId?: string;
    pickupBranchName?: string;
    pickupBranchAddress?: string;
    deliveryTimeSlot?: string;
    deliverySlotId?: string;
    deliveryDate?: string;
    deliveryStartTime?: string;
    deliveryEndTime?: string;
    comment?: string;
    addressId?: string;
    checkoutQuote?: { branchId?: string; deliveryFee: number; subtotal: number };
    webCampaign?: Record<string,unknown>;
    promoCode?: string;
    promo_code?: string;
    discountAmount?: number;
    discount_amount?: number;
    customerName?: string;
    customerPhone?: string;
    paymentMethod?: 'cash_on_delivery' | 'click' | 'payme' | 'xazna' | 'paynet' | 'card' | string;
    delivery_distance_km?: number;
    delivery_distance_meters?: number;
    distanceKm?: number;
    delivery_duration_minutes?: number;
    durationMinutes?: number;
    delivery_duration_text?: string;
    durationText?: string;
    delivery_latitude?: number;
    latitude?: number;
    delivery_longitude?: number;
    longitude?: number;
    delivery_zone_name?: string;
    zoneName?: string;
    branchId?: string;
    branch_id?: string;
    fulfillment_type?: 'DELIVERY' | 'PICKUP';
    branch_assignment_type?: 'AUTO' | 'MANUAL';
    branch?: string;
    branchName?: string;
    branchAddress?: string;
    dispatch_hub_name?: string;
    dispatch_hub_address?: string;
    road_distance_km?: number;
    roadDistanceKm?: number;
    originBranchId?: string;
    origin_branch_id?: string;
    originBranchName?: string;
    origin_branch_name?: string;
    originAddress?: string;
    origin_address?: string;
    originLatitude?: number;
    origin_latitude?: number;
    originLongitude?: number;
    origin_longitude?: number;
    destinationAddress?: string;
    destination_address?: string;
    destinationLatitude?: number;
    destination_latitude?: number;
    destinationLongitude?: number;
    destination_longitude?: number;
  }) => Promise<Order | null>;
  getOrderById: (id: string) => Order | undefined;
  fetchOrderById: (idOrNumber: string) => Promise<Order | null>;
  updateOrderStatus: (orderId: string, status: OrderStatus, noteUz?: string, noteRu?: string) => void;
  reorder: (orderId: string) => void;
  repeatOrder: (orderId: string) => void;
  refreshOrders: () => Promise<Order[]>;
  openReorderModal: (orderId: string) => void;
  closeReorderModal: () => void;
  reorderModalOrderId: string | null;
  isReorderModalOpen: boolean;
  refreshCart: () => void;
  purchasedProductStats: Record<string, number>;

  // Search
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  recentSearches: string[];
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;

  // Toast notifications
  toast: ToastState | null;
  showToast: (message: string, type?: 'success' | 'info' | 'warning') => void;

  // Telegram Integration
  telegramUser: TelegramUserData;
  isTelegramMode: boolean;
  setIsTelegramMode: (val: boolean) => void;
  openTelegramBot: () => void;

  // Theme (Dark / Light)
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  // Admin Area Toggle
  isAdminOpen: boolean;
  setIsAdminOpen: (open: boolean) => void;

  // Role Based Access Control (RBAC)
  userRole: 'super_admin' | 'admin' | 'cashier' | 'courier' | 'customer';
  setUserRole: (role: 'super_admin' | 'admin' | 'cashier' | 'courier' | 'customer', persist?: boolean) => void;
  adminUser: AdminUser | null;
  setAdminUser: (user: AdminUser | null) => void;
  isCashier: boolean;
  isAdminRole: boolean;
  isSuperAdmin: boolean;
  isCourier: boolean;
  courierProfile: CourierProfileData | null;
  setCourierProfile: (profile: CourierProfileData | null) => void;
  appMode: AppMode;
  setAppMode: (mode: AppMode) => void;
  viewAsCustomer: boolean;
  setViewAsCustomer: (val: boolean) => void;
  refreshUserRoleAndProfile: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const SCREEN_PATH_MAP: Record<ScreenType, string> = {
  home: '/',
  categories: '/categories',
  catalog: '/catalog',
  product_details: '/product',
  search: '/search',
  favorites: '/favorites',
  cart: '/cart',
  checkout: '/checkout',
  address_manager: '/addresses',
  order_confirmation: '/confirmation',
  my_orders: '/orders',
  orders: '/orders',
  profile: '/profile',
  referral: '/referral',
  flash_sales: '/flash-sales',
  bundles: '/bundles',
  cashier: '/cashier',
  pos: '/pos',
  pos_login: '/pos/login',
  admin: '/profile',
  admin_engine: '/admin-engine',
  warehouse: '/warehouse',
  courier: '/courier',
  payment_result: '/payment/result',
};

function resolveScreenFromLocation(): { screen: ScreenType; params: Record<string, any>; openBonus?: boolean } {
  if (typeof window === 'undefined') return { screen: 'home', params: {} };
  const pathname = window.location.pathname.toLowerCase().replace(/\/$/, '') || '/';
  const urlParams = new URLSearchParams(window.location.search);

  // Preserve all URL search parameters into params map
  const extractedParams: Record<string, any> = {};
  urlParams.forEach((val, key) => {
    extractedParams[key] = val;
  });
  if (urlParams.get('order_id')) extractedParams.orderId = urlParams.get('order_id');
  if (urlParams.get('orderNumber')) extractedParams.orderId = urlParams.get('orderNumber');
  if (urlParams.get('order_number')) extractedParams.orderId = urlParams.get('order_number');
  if (urlParams.get('num')) extractedParams.orderId = urlParams.get('num');
  if (urlParams.get('id')) extractedParams.orderId = urlParams.get('id');

  const staffAuth = isUserAuthorizedEmployeeSynchronous();

  // 0. Check admin-engine subroutes hierarchy (supports /admin-engine, /admin-engine/:module, /admin-engine/branches/:branchId)
  if (pathname.startsWith('/admin-engine')) {
    const parsed = parseAdminEnginePath(window.location.pathname);
    const mod = parsed.module !== 'dashboard' ? parsed.module : urlParams.get('module') || 'dashboard';
    const nextParams: Record<string, any> = { ...extractedParams, module: mod };
    if (parsed.branchId) {
      nextParams.branchId = parsed.branchId;
    } else if (urlParams.get('branchId')) {
      nextParams.branchId = urlParams.get('branchId');
    }
    return { screen: 'admin_engine', params: nextParams };
  }

  // 1. Check query parameter `screen` or Telegram start params
  const paramScreen = urlParams.get('screen') as ScreenType;
  if (paramScreen && SCREEN_PATH_MAP[paramScreen]) {
    return { screen: paramScreen, params: extractedParams };
  }

  const tgStart = urlParams.get('tgWebAppStartParam') || urlParams.get('startapp') || '';
  if (tgStart.startsWith('ref_') || tgStart === 'referral') {
    return { screen: 'referral', params: { ...extractedParams, refCode: tgStart.replace('ref_', '') } };
  }
  if (tgStart === 'bonuses' || tgStart === 'bonus') {
    return { screen: 'profile', params: extractedParams, openBonus: true };
  }
  if (tgStart === 'orders' || tgStart === 'my_orders') {
    return { screen: 'orders', params: extractedParams };
  }
  if (tgStart.startsWith('order_') || tgStart.startsWith('track_')) {
    const trackId = tgStart.replace(/^(?:order_|track_)/, '');
    return { screen: 'order_confirmation', params: { ...extractedParams, orderId: trackId } };
  }
  if (/^SHR-\d+/i.test(tgStart)) {
    return { screen: 'order_confirmation', params: { ...extractedParams, orderId: tgStart } };
  }
  if (tgStart === 'cart') {
    return { screen: 'cart', params: extractedParams };
  }
  if (tgStart === 'catalog') {
    return { screen: 'catalog', params: extractedParams };
  }
  if (tgStart === 'courier') {
    return { screen: 'courier', params: extractedParams };
  }

  // 2. Exact pathname matching
  if (pathname === '/confirmation' || pathname === '/order-confirmation' || pathname === '/order_confirmation') {
    return { screen: 'order_confirmation', params: extractedParams };
  }
  if (pathname.startsWith('/order/') || pathname.startsWith('/orders/')) {
    const rawSeg = pathname.split('/')[2];
    if (rawSeg) {
      extractedParams.orderId = rawSeg;
      return { screen: 'order_confirmation', params: extractedParams };
    }
  }
  if (pathname === '/courier') return { screen: 'courier', params: extractedParams };
  if (pathname === '/profile') {
    return { screen: 'profile', params: extractedParams };
  }
  if (pathname === '/promocodes' || pathname === '/promocode') return { screen: 'profile', params: { ...extractedParams, showPromo: true } };
  if (pathname === '/bonuses' || pathname === '/bonus') return { screen: 'profile', params: extractedParams, openBonus: true };
  if (pathname === '/orders' || pathname === '/my-orders' || pathname === '/my_orders') return { screen: 'orders', params: extractedParams };
  if (pathname === '/catalog') return { screen: 'catalog', params: extractedParams };
  if (pathname === '/categories') return { screen: 'categories', params: extractedParams };
  if (pathname === '/cart') return { screen: 'cart', params: extractedParams };
  if (pathname === '/favorites') return { screen: 'favorites', params: extractedParams };
  if (pathname === '/search') return { screen: 'search', params: extractedParams };
  if (pathname === '/checkout') return { screen: 'checkout', params: extractedParams };
  if (pathname === '/referral') return { screen: 'referral', params: extractedParams };
  if (pathname === '/flash-sales' || pathname === '/flash_sales') return { screen: 'flash_sales', params: extractedParams };
  if (pathname === '/bundles') return { screen: 'bundles', params: extractedParams };
  if (pathname === '/pos' || pathname === '/kassa' || pathname === '/pos/checkout') {
    return { screen: 'pos', params: extractedParams };
  }
  if (pathname === '/pos/login' || pathname === '/pos-login') {
    return { screen: 'pos_login', params: extractedParams };
  }
  if (pathname === '/warehouse') {
    return { screen: 'warehouse', params: extractedParams };
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const sub = pathname.replace(/^\/admin\/?/, '').trim();
    const mod = sub || urlParams.get('module') || 'dashboard';
    return { screen: 'admin_engine', params: { ...extractedParams, module: mod } };
  }

  // POS First Architecture strictly for standalone Cashier terminals; SUPER_ADMIN/ADMIN open Bosh sahifa with full BottomNav:
  if (staffAuth.isStaff && staffAuth.role === 'cashier' && (pathname === '/' || pathname === '/home' || !pathname)) {
    return { screen: 'pos', params: extractedParams };
  }

  return { screen: 'home', params: extractedParams };
}

export function isUserAuthorizedEmployeeSynchronous(cust?: Customer): {
  isStaff: boolean;
  role: 'super_admin' | 'admin' | 'cashier' | null;
} {
  if (typeof window === 'undefined') return { isStaff: false, role: null };

  // 1. Check stored sahar_user_role (higher-priority explicit staff role)
  try {
    const stored = localStorage.getItem('sahar_user_role')?.toLowerCase();
    if (stored === 'super_admin') return { isStaff: true, role: 'super_admin' };
    if (stored === 'admin') return { isStaff: true, role: 'admin' };
    if (stored === 'cashier') return { isStaff: true, role: 'cashier' };
  } catch {}

  // 2. Check cached cashier workstation session
  try {
    const cachedCashier = localStorage.getItem('sahar_pos_cashier');
    if (cachedCashier) {
      const parsed = JSON.parse(cachedCashier);
      if (parsed?.role === 'super_admin') return { isStaff: true, role: 'super_admin' };
      if (parsed?.role === 'admin') return { isStaff: true, role: 'admin' };
      return { isStaff: true, role: 'cashier' };
    }
  } catch {}

  // 3. Check customer object or cached customer session
  const cRole = cust?.role?.toLowerCase();
  if (cRole === 'super_admin') return { isStaff: true, role: 'super_admin' };
  if (cRole === 'admin') return { isStaff: true, role: 'admin' };
  if (cRole === 'cashier') return { isStaff: true, role: 'cashier' };

  try {
    const savedCust = localStorage.getItem('sahar_customer_session');
    if (savedCust) {
      const parsedCust = JSON.parse(savedCust);
      const r = parsedCust?.role?.toLowerCase();
      if (r === 'super_admin') return { isStaff: true, role: 'super_admin' };
      if (r === 'admin') return { isStaff: true, role: 'admin' };
      if (r === 'cashier') return { isStaff: true, role: 'cashier' };
    }
  } catch {}

  // 4. Check admin session or admin token in storage
  try {
    const adminSession = db.getSettings()?.adminSession;
    if (adminSession?.isAuthenticated && adminSession.user?.role) {
      const r = adminSession.user.role.toLowerCase();
      if (r === 'super_admin') return { isStaff: true, role: 'super_admin' };
      if (r === 'admin') return { isStaff: true, role: 'admin' };
      if (r === 'cashier') return { isStaff: true, role: 'cashier' };
    }
    const token =
      localStorage.getItem('sahar_admin_token') ||
      localStorage.getItem('sahar_admin_auth_token') ||
      sessionStorage.getItem('sahar_admin_token');
    if (token) return { isStaff: true, role: 'admin' };
  } catch {}

  // 5. Check Telegram super admin identity
  if (isUserSuperAdminSynchronous(cust)) {
    return { isStaff: true, role: 'super_admin' };
  }

  return { isStaff: false, role: null };
}

function isUserSuperAdminSynchronous(cust?: Customer): boolean {
  if (cust?.role?.toLowerCase() === 'super_admin') return true;

  try {
    const adminSession = db.getSettings()?.adminSession;
    if (adminSession?.isAuthenticated && adminSession.user?.role?.toLowerCase() === 'super_admin') {
      return true;
    }
  } catch {}

  return false;
}

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // 5-Phase App Lifecycle State
  const [lifecyclePhase, setLifecyclePhase] = useState<AppLifecyclePhase>('INITIALIZING');
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [isRoleResolved, setIsRoleResolved] = useState<boolean>(false);
  const [lifecycleTrigger, setLifecycleTrigger] = useState<number>(0);

  const retryLifecycle = useCallback(() => {
    setLifecycleError(null);
    setIsRoleResolved(false);
    setLifecyclePhase('INITIALIZING');
    setLifecycleTrigger((v) => v + 1);
  }, []);

  const continueAsGuest = useCallback(() => {
    setLifecycleError(null);
    setIsRoleResolved(true);
    setLifecyclePhase('READY');
  }, []);

  // 1. Language State
  const [language, setLanguageState] = useState<Language>(() => db.getSettings().language || 'uz');

  // Initial Route parsed from URL
  const initialRoute = useMemo(() => resolveScreenFromLocation(), []);

  // 2. Unified Navigation Stack (single source of truth for screens, Admin Engine modules & Branch profiles)
  const [navigationStack, setNavigationStack] = useState<NavHistoryEntry<ScreenType>[]>([
    { index: 0, screen: initialRoute.screen, params: initialRoute.params, scrollY: 0 },
  ]);
  const navStackRef = useRef<NavHistoryEntry<ScreenType>[]>(navigationStack);
  const navCounterRef = useRef<number>(0);
  const backHandlersRef = useRef<Array<() => boolean>>([]);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const historyBackInFlightRef = useRef<boolean>(false);
  const historyBackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    navStackRef.current = navigationStack;
  }, [navigationStack]);

  // Tag initial browser history entry once so popstate always knows our root index
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    if (!isBrowserNavState(window.history.state)) {
      const preservedHash = preserveTelegramHash(window.location.hash);
      window.history.replaceState(
        {
          __saharNav: true,
          index: 0,
          screen: initialRoute.screen,
          params: initialRoute.params,
        },
        '',
        `${window.location.pathname}${window.location.search}${preservedHash}`
      );
    } else {
      navCounterRef.current = Math.max(navCounterRef.current, window.history.state.index);
    }
  }, [initialRoute]);

  // 3. Customer Session
  const [customer, setCustomerState] = useState<Customer>(() => authService.getCurrentCustomer());

  // 4. Data State directly backed by Database Engine
  const [categories, setCategories] = useState<Category[]>(() => categoryService.getAllCategories());
  const [products, setProducts] = useState<Product[]>(() => productService.getAllProducts());
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [activeBranchId, setActiveBranchIdState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        return localStorage.getItem('sahar_customer_branch_id') || '';
      } catch {}
    }
    return '';
  });
  const bannerReqSeqRef = useRef<number>(0);

  const setActiveBranchId = useCallback((branchId: string) => {
    const clean = typeof branchId === 'string' && branchId.trim() !== 'ALL' ? branchId.trim() : '';
    setActiveBranchIdState(clean);
    if (typeof window !== 'undefined') {
      try {
        if (clean) localStorage.setItem('sahar_customer_branch_id', clean);
        else localStorage.removeItem('sahar_customer_branch_id');
      } catch {}
      try {
        window.dispatchEvent(new CustomEvent('sahar:customer-branch-changed', { detail: { branchId: clean } }));
      } catch {}
    }
  }, []);

  const refreshBanners = useCallback(
    async (branchIdOverride?: string) => {
      const seq = ++bannerReqSeqRef.current;
      const targetBranch =
        branchIdOverride !== undefined
          ? branchIdOverride.trim()
          : activeBranchId.trim();
      const params = new URLSearchParams();
      if (targetBranch && targetBranch !== 'ALL') {
        params.set('branchId', targetBranch);
      }
      const query = params.toString();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(`/api/banners${query ? `?${query}` : ''}`, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (seq !== bannerReqSeqRef.current) return;
        if (data?.success && Array.isArray(data.banners)) {
          setBanners(data.banners);
        } else {
          setBanners([]);
        }
      } catch {
        // Keep last valid state on transient network failure; never synthesize fake banners
      } finally {
        clearTimeout(timeoutId);
      }
    },
    [activeBranchId]
  );

  useEffect(() => {
    refreshBanners(activeBranchId);
  }, [activeBranchId, refreshBanners]);

  useEffect(() => {
    const handleBannersUpdated = () => {
      refreshBanners();
    };
    const handleAdminBranchChanged = (ev: Event) => {
      const next = (ev as CustomEvent)?.detail?.branchId;
      if (typeof next === 'string') {
        const clean = next.trim() === 'ALL' ? '' : next.trim();
        setActiveBranchIdState(clean);
        refreshBanners(clean);
      } else {
        refreshBanners();
      }
    };
    window.addEventListener('sahar:banners-updated', handleBannersUpdated);
    window.addEventListener('sahar:active-branch-changed', handleAdminBranchChanged);
    return () => {
      window.removeEventListener('sahar:banners-updated', handleBannersUpdated);
      window.removeEventListener('sahar:active-branch-changed', handleAdminBranchChanged);
    };
  }, [refreshBanners]);

  const [cashbackRate, setCashbackRate] = useState<number>(2);
  const [cart, setCart] = useState<CartItem[]>(() => cartService.getCartItems(customer.id));
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => db.getFavorites(customer.id));
  const [addresses, setAddresses] = useState<DeliveryAddress[]>(() =>
    addressService.getCustomerAddresses(customer.id)
  );
  const [selectedAddressId, setSelectedAddressIdState] = useState<string>(() => {
    const list = addressService.getCustomerAddresses(customer.id);
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('sahar_selected_address_id');
        if (saved && list.some((a) => a.id === saved)) return saved;
      } catch {}
    }
    const def = addressService.getDefaultAddress(customer.id);
    return def?.id || '';
  });
  const [orders, setOrders] = useState<Order[]>(() =>
    customer.id && customer.id !== 'guest-local'
      ? orderService.getCustomerOrders(customer.id, customer.telegram_user_id)
      : []
  );

  // Theme (Dark / Light) Mode State
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('sahar_theme');
        if (saved === 'dark') return 'dark';
        if (saved === 'light') return 'light';
        // Default is strictly light mode for all new users and Telegram Mini App
        return 'light';
      }
    } catch {
      // ignore
    }
    return 'light';
  });

  useEffect(() => {
    try {
      if (typeof document !== 'undefined') {
        if (theme === 'dark') {
          document.documentElement.classList.add('dark');
          localStorage.setItem('sahar_theme', 'dark');
        } else {
          document.documentElement.classList.remove('dark');
          localStorage.setItem('sahar_theme', 'light');
        }
      }
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Real-time product & catalog synchronization
  useEffect(() => {
    // 1. Window event listener for cross-modal updates (Quick Access, Admin, Inbound)
    const handleProductsUpdated = () => {
      setProducts([...productService.getAllProducts()]);
      setCategories([...categoryService.getAllCategories()]);
      syncServerProducts();
    };

    const syncServerProducts = () => {
      productService.fetchProductsFromServer().then((fresh) => {
        if (fresh && fresh.length > 0) {
          setProducts([...fresh]);
          setCategories([...categoryService.getAllCategories()]);
        }
      }).catch(() => {});
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('sahar:products-updated', handleProductsUpdated);
      window.addEventListener('sahar:inventory-updated', syncServerProducts);
      window.addEventListener('focus', syncServerProducts);
    }

    const handleOrderCreated = (evt: any) => {
      const ord = evt.detail?.order;
      if (ord) {
        setOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('sahar:order-created', handleOrderCreated);
    }

    // Immediate authoritative server fetch on app mount
    syncServerProducts();

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('sahar:products-updated', handleProductsUpdated);
        window.removeEventListener('sahar:inventory-updated', syncServerProducts);
        window.removeEventListener('focus', syncServerProducts);
        window.removeEventListener('sahar:order-created', handleOrderCreated);
      }
    };
  }, []);

  // UI state
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [isAdminOpen, setIsAdminOpen] = useState(false);

  // Role Based Access Control State
  const [userRole, setUserRoleState] = useState<'super_admin' | 'admin' | 'cashier' | 'courier' | 'customer'>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('sahar_user_role');
      if (stored === 'cashier' || stored === 'admin' || stored === 'super_admin' || stored === 'courier' || stored === 'customer') {
        return stored as any;
      }
      const staffSync = isUserAuthorizedEmployeeSynchronous(customer);
      if (staffSync.isStaff && staffSync.role) {
        return staffSync.role;
      }
    }
    if (isUserSuperAdminSynchronous(customer)) {
      return 'super_admin';
    }
    const adminSession = db.getSettings()?.adminSession;
    if (adminSession?.isAuthenticated && adminSession.user?.role) {
      return adminSession.user.role.toLowerCase() as any;
    }
    if (customer.role?.toLowerCase() === 'courier') return 'courier';
    return (customer.role?.toLowerCase() as any) || 'customer';
  });

  const [courierProfile, setCourierProfile] = useState<CourierProfileData | null>(null);

  // Authoritative App Mode: ADMIN (operational role view) vs CUSTOMER (strictly customer or in-session preview)
  const [appMode, setAppModeState] = useState<AppMode>(() => {
    const staffSync = isUserAuthorizedEmployeeSynchronous(customer);
    const adminSession = db.getSettings()?.adminSession;
    const isOperationalStaff =
      staffSync.isStaff ||
      isUserSuperAdminSynchronous(customer) ||
      customer.role?.toLowerCase() === 'super_admin' ||
      customer.role?.toLowerCase() === 'admin' ||
      customer.role?.toLowerCase() === 'cashier' ||
      customer.role?.toLowerCase() === 'courier' ||
      adminSession?.user?.role?.toLowerCase() === 'super_admin' ||
      adminSession?.user?.role?.toLowerCase() === 'admin' ||
      adminSession?.user?.role?.toLowerCase() === 'cashier';

    // Staff & Couriers always start in their authoritative operational mode (never trapped by stale CUSTOMER cache)
    if (isOperationalStaff) return 'ADMIN';
    return 'CUSTOMER';
  });

  const setAppMode = useCallback((newMode: AppMode) => {
    setAppModeState(newMode);
    if (typeof window !== 'undefined') {
      try {
        // Persist ADMIN mode cleanly; never persist CUSTOMER preview for staff so reloads never trap staff in customer UI
        if (newMode === 'ADMIN') {
          localStorage.setItem('sahar_app_mode', 'ADMIN');
          localStorage.setItem('sahar_view_as_customer', 'false');
        } else {
          localStorage.removeItem('sahar_app_mode');
          localStorage.removeItem('sahar_view_as_customer');
        }
      } catch {}
    }
  }, []);

  const viewAsCustomer = useMemo(() => appMode === 'CUSTOMER', [appMode]);

  const setViewAsCustomer = useCallback((val: boolean) => {
    setAppMode(val ? 'CUSTOMER' : 'ADMIN');
  }, [setAppMode]);

  const setUserRole = useCallback(
    (role: 'super_admin' | 'admin' | 'cashier' | 'courier' | 'customer', persist = true) => {
      setUserRoleState(role);
      if (persist && typeof window !== 'undefined') {
        try {
          localStorage.setItem('sahar_user_role', role);
        } catch {}
      }
    },
    []
  );

  const [adminUser, setAdminUserState] = useState<AdminUser | null>(() => {
    return db.getSettings()?.adminSession?.user || null;
  });

  const setAdminUser = useCallback((user: AdminUser | null) => {
    setAdminUserState(user);
    if (user) {
      db.setAdminSession(true, user);
    } else {
      db.setAdminSession(false, null);
    }
  }, []);

  const isCashier = String(userRole || '').toLowerCase() === 'cashier';
  const isSuperAdmin =
    String(userRole || '').toLowerCase() === 'super_admin' ||
    String(adminUser?.role || '').toLowerCase() === 'super_admin' ||
    isUserSuperAdminSynchronous(customer);
  const isAdminRole = String(userRole || '').toLowerCase() === 'admin' || isSuperAdmin;
  const isCourier =
    userRole === 'courier' ||
    customer.role?.toLowerCase() === 'courier' ||
    !!courierProfile ||
    !!db.getCourierByTelegramId(customer.telegram_user_id || customer.telegramId || '') ||
    (customer.id ? !!db.getCouriers().find((c) => c.customerId === customer.id || c.customer_id === customer.id) : false);

  const customerIdentityRef = useRef({
    id: customer.id,
    telegramId: customer.telegram_user_id || customer.telegramId || '',
  });
  useEffect(() => {
    customerIdentityRef.current = {
      id: customer.id,
      telegramId: customer.telegram_user_id || customer.telegramId || '',
    };
  }, [customer.id, customer.telegram_user_id, customer.telegramId]);

  const lastLifecycleAuthAtRef = useRef<number>(0);

  const refreshUserRoleAndProfile = useCallback(async () => {
    try {
      const { id: custId, telegramId: refTg } = customerIdentityRef.current;
      const activeTg = refTg || telegramService.getTelegramUserId();
      const res = await authService.getMe(activeTg, custId);
      const returnedIsAnonymousGuest = Boolean(
        activeTg && !res.telegramId && String(res.id || res.profile?.id || '').startsWith('cust-web-')
      );
      if (res.success && res.role && !returnedIsAnonymousGuest) {
        const norm = res.role.toLowerCase();
        if (res.adminToken) {
          authService.setAdminToken(res.adminToken);
        }
        if (res.adminUser && (norm === 'super_admin' || norm === 'admin' || norm === 'cashier')) {
          setAdminUser(res.adminUser);
        }
        if (norm === 'courier') {
          setUserRole('courier');
          setAdminUser(null);
          authService.setAdminToken(null);
          setCourierProfile(null);
          setAppMode('ADMIN');
          if (res.courierProfile) setCourierProfile(res.courierProfile);
        } else if (norm === 'cashier') {
          setUserRole('cashier');
          setCourierProfile(null);
          setAppMode('ADMIN');
        } else if (norm === 'super_admin') {
          setUserRole('super_admin');
          setCourierProfile(null);
          setAppMode('ADMIN');
          if (!res.adminUser) {
            setAdminUser({
              id: 'adm-super',
              username: res.username || 'super_admin',
              name: [res.firstName, res.lastName].filter(Boolean).join(' ') || 'Super Admin',
              phone: res.phone || '',
              role: 'super_admin',
              branch: 'Bosh do‘kon',
              permissions: ['*'],
              is_active: true,
              status: 'Faol',
              telegram_id: res.telegramId || activeTg || undefined,
            });
          }
        } else if (norm === 'admin') {
          setUserRole('admin');
          setCourierProfile(null);
          setAppMode('ADMIN');
        } else {
          setUserRole('customer');
          setAdminUser(null);
          authService.setAdminToken(null);
          setCourierProfile(null);
          setAppMode('CUSTOMER');
        }
        if (res.profile) {
          setCustomerState((prev) => ({ ...prev, ...res.profile }));
        }
      } else if (!res.success || !res.role || returnedIsAnonymousGuest) {
        const initDataStr = telegramService.getTelegramInitData();
        const tgUser = telegramService.getTelegramUser();
        if (initDataStr) {
          const authRes = await authService.authenticateWithTelegram(initDataStr, tgUser || undefined);
          if (authRes.success && authRes.role) {
            const norm = authRes.role.toLowerCase();
            if (norm === 'super_admin' || norm === 'admin' || norm === 'cashier') {
              setUserRole(norm as any);
              setCourierProfile(null);
              if (authRes.adminUser) setAdminUser(authRes.adminUser);
              setAppMode('ADMIN');
            } else if (norm === 'courier') {
              setUserRole('courier');
              setAdminUser(null);
              authService.setAdminToken(null);
              if (authRes.courierProfile) setCourierProfile(authRes.courierProfile);
              setAppMode('ADMIN');
            } else {
              setUserRole('customer');
              setAdminUser(null);
              authService.setAdminToken(null);
              setCourierProfile(null);
              setAppMode('CUSTOMER');
            }
            if (authRes.customer) setCustomerState(authRes.customer);
          }
        }
      }
    } catch (e) {
      console.warn('[refreshUserRoleAndProfile Error]', e);
    } finally {
      setIsRoleResolved(true);
    }
  }, [setAdminUser, setAppMode, setUserRole]);

  // Synchronize role and profile directly with authoritative Backend API after lifecycle finishes (skip immediate duplicate hit)
  useEffect(() => {
    if (lifecyclePhase !== 'READY') return;
    if (Date.now() - lastLifecycleAuthAtRef.current < 2000) {
      setIsRoleResolved(true);
      return;
    }
    refreshUserRoleAndProfile();
  }, [lifecyclePhase, refreshUserRoleAndProfile]);

  // Loyalty & Cashback State
  const [redeemedPoints, setRedeemedPoints] = useState<number>(0);
  const [loyaltyVersion, setLoyaltyVersion] = useState<number>(0);

  // Maxsus Bonuslar (Phase 17) State
  const [selectedBonusId, setSelectedBonusId] = useState<string | null>(null);
  const [bonusVersion, setBonusVersion] = useState<number>(0);
  const [isBonusCenterOpen, setIsBonusCenterOpen] = useState<boolean>(false);
  const [bonusCenterInitialTab, setBonusCenterInitialTab] = useState<'ACTIVE' | 'HISTORY' | 'RULES'>('ACTIVE');

  const openBonusCenter = useCallback((tab: 'ACTIVE' | 'HISTORY' | 'RULES' = 'ACTIVE') => {
    setBonusCenterInitialTab(tab);
    setIsBonusCenterOpen(true);
  }, []);

  // Notification Modal State
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState<boolean>(false);
  const [isNotificationSettingsOpen, setIsNotificationSettingsOpen] = useState<boolean>(false);
  const [notificationVersion, setNotificationVersion] = useState<number>(0);

  useEffect(() => {
    const unsub = appNotificationService.subscribe(() => {
      setNotificationVersion((v) => v + 1);
    });
    return () => unsub();
  }, []);

  // Customer Bonuses
  const bonuses = useMemo(() => {
    return bonusService.getCustomerBonuses(customer.id);
  }, [customer.id, bonusVersion]);

  const activeBonuses = useMemo(() => {
    return bonusService.getActiveBonuses(customer.id);
  }, [customer.id, bonusVersion]);

  const appliedBonus = useMemo(() => {
    if (!selectedBonusId) return null;
    return activeBonuses.find((b) => b.id === selectedBonusId) || null;
  }, [selectedBonusId, activeBonuses]);

  const selectBonus = useCallback((bId: string | null) => {
    setSelectedBonusId(bId);
  }, []);

  const unreadNotificationsCount = useMemo(() => {
    return appNotificationService.getUnreadCount(customer.id);
  }, [customer.id, bonusVersion, notificationVersion]);

  const loyaltyBalance = useMemo(() => {
    const fromDb = db.getCashbackBalance(customer.id);
    const fromLoyalty = loyaltyService.getBalance(customer.id);
    const fromCust = Number(customer.loyaltyPoints ?? (customer as any).loyalty_points ?? 0);
    return Math.max(fromDb, fromLoyalty, fromCust);
  }, [customer.id, customer.loyaltyPoints, (customer as any).loyalty_points, loyaltyVersion]);

  const loyaltyTransactions = useMemo(() => {
    return loyaltyService.getTransactions(customer.id);
  }, [customer.id, loyaltyVersion]);

  const isRefreshingLoyaltyRef = useRef(false);

  const refreshLoyaltyAndBonuses = useCallback(async (targetCustId?: string) => {
    const custId = targetCustId || customer.id;
    if (!custId || custId === 'guest-local') return;
    if (isRefreshingLoyaltyRef.current) return;
    isRefreshingLoyaltyRef.current = true;

    try {
      const profRes = await fetch(`/api/customer/profile?customerId=${encodeURIComponent(custId)}`, {
        credentials: 'include',
        headers: authService.getCustomerAuthHeaders(),
      });
      if (profRes.ok) {
        const profData = await profRes.json();
        if (profData.success) {
          if (Array.isArray(profData.cashbackLedger)) {
            db.syncCashbackLedger(custId, profData.cashbackLedger);
            loyaltyService.syncFromLedger(custId, profData.cashbackLedger, profData.loyaltyBalance);
          }
          if (Array.isArray(profData.bonuses)) {
            db.syncCustomerBonuses(custId, profData.bonuses);
          }
          if (profData.customer) {
            const liveBal = profData.loyaltyBalance ?? profData.customer.loyaltyPoints ?? 0;
            setCustomerState((prev) => ({
              ...prev,
              ...profData.customer,
              loyaltyPoints: liveBal,
              loyalty_points: liveBal,
            }));
          }
        }
      }
    } catch (e) {
      console.warn('[AppContext] Failed to refresh loyalty & bonuses:', e);
    } finally {
      isRefreshingLoyaltyRef.current = false;
      bonusService.evaluateCustomerBonuses(custId);
      setLoyaltyVersion((v) => v + 1);
      setBonusVersion((v) => v + 1);
    }
  }, [customer.id]);

  const applyLoyaltyPoints = useCallback((pts: number) => {
    setRedeemedPoints(Math.max(0, pts));
  }, []);

  const clearLoyaltyPoints = useCallback(() => {
    setRedeemedPoints(0);
  }, []);

  // Search & Toasts
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [recentSearches, setRecentSearches] = useState<string[]>([
    'Tandir non',
    'Coca-Cola',
    'Fairy',
    'Kartoshka',
    'Banan',
    'Issiq non',
  ]);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Telegram Integration State
  const [telegramUser, setTelegramUser] = useState<TelegramUserData>(() => {
    const user = telegramService.getTelegramUser();
    if (user) {
      return {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        username: user.username,
        languageCode: user.language_code,
        isTelegram: true,
      };
    }
    return { isTelegram: false };
  });

  const [isTelegramMode, setIsTelegramMode] = useState<boolean>(() =>
    telegramService.isTelegramEnvironment()
  );

  // Reorder Modal State
  const [reorderModalOrderId, setReorderModalOrderId] = useState<string | null>(null);
  const [isReorderModalOpen, setIsReorderModalOpen] = useState<boolean>(false);

  const openReorderModal = useCallback((orderId: string) => {
    setReorderModalOrderId(orderId);
    setIsReorderModalOpen(true);
  }, []);

  const closeReorderModal = useCallback(() => {
    setIsReorderModalOpen(false);
    setReorderModalOrderId(null);
  }, []);

  const refreshCart = useCallback(() => {
    setCart(cartService.getCartItems(customer.id));
  }, [customer.id]);

  const purchasedProductStats = useMemo(() => {
    return reorderService.getCustomerPurchasedStats(customer.id);
  }, [orders, customer.id]);

  // Synchronize state with Database changes without unneeded re-renders
  const syncFromDatabase = useCallback(() => {
    const currentCust = authService.getCurrentCustomer();
    setCustomerState((prev) => {
      if (prev && prev.id === currentCust.id && prev.phone === currentCust.phone && prev.name === currentCust.name) {
        return prev;
      }
      // Guard: NEVER overwrite non-empty phone with empty phone!
      if (prev.phone && !currentCust.phone) {
        return { ...currentCust, phone: prev.phone };
      }
      return currentCust;
    });

    setCategories((prev) => {
      const fresh = categoryService.getAllCategories();
      if (prev.length === fresh.length && prev[0]?.id === fresh[0]?.id) return prev;
      return fresh;
    });

    setProducts((prev) => {
      const fresh = productService.getAllProducts();
      if (prev.length === fresh.length && prev[0]?.id === fresh[0]?.id && prev[0]?.price === fresh[0]?.price) return prev;
      return fresh;
    });

    setCart((prev) => {
      const fresh = cartService.getCartItems(currentCust.id);
      if (prev.length === fresh.length && JSON.stringify(prev) === JSON.stringify(fresh)) return prev;
      return fresh;
    });

    setFavoriteIds((prev) => {
      const fresh = currentCust.id && currentCust.id !== 'guest-local' ? db.getFavorites(currentCust.id) : [];
      if (prev.length === fresh.length && prev.every((id, idx) => id === fresh[idx])) return prev;
      return fresh;
    });

    setAddresses((prev) => {
      const fresh = addressService.getCustomerAddresses(currentCust.id);
      if (prev.length === fresh.length && JSON.stringify(prev) === JSON.stringify(fresh)) return prev;
      return fresh;
    });

    setOrders((prev) => {
      if (!currentCust.id || currentCust.id === 'guest-local') return prev.length === 0 ? prev : [];
      const fresh = orderService.getCustomerOrders(currentCust.id, currentCust.telegram_user_id);
      if (prev.length === fresh.length && prev[0]?.id === fresh[0]?.id && prev[0]?.status === fresh[0]?.status) return prev;
      return fresh;
    });

    const freshLang = db.getSettings().language;
    setLanguageState((prev) => (prev === freshLang ? prev : freshLang));
  }, []);

  useEffect(() => {
    const appMountTime = Date.now();

    // Non-blocking background sync for orders deferred well after initial interaction
    const startupOrdersTimer = setTimeout(() => {
      const current = authService.getCurrentCustomer();
      if (current.id && current.id !== 'guest-local') {
        orderService.fetchOrdersFromServer(current.id, current.telegram_user_id).then((serverOrders) => {
          if (serverOrders && serverOrders.length > 0) {
            setOrders(serverOrders);
          }
        }).catch(() => {});
      }
    }, 2800);

    // Periodic lightweight background sync with server (every 30 seconds when tab is active)
    let isBackgroundSyncing = false;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      const current = authService.getCurrentCustomer();
      if (current.id && current.id !== 'guest-local' && !isBackgroundSyncing) {
        isBackgroundSyncing = true;
        Promise.allSettled([
          orderService.fetchOrdersFromServer(current.id, current.telegram_user_id).then((latest) => {
            if (latest) {
              setOrders(latest);
            }
          }),
          refreshLoyaltyAndBonuses(current.id),
        ]).finally(() => {
          isBackgroundSyncing = false;
        });
      }
    }, 30000);

    let focusDebounceTimer: any = null;
    const onFocus = () => {
      // Ignore initial focus events during first 5 seconds of startup
      if (Date.now() - appMountTime < 5000) return;
      if (focusDebounceTimer) clearTimeout(focusDebounceTimer);
      focusDebounceTimer = setTimeout(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        const current = authService.getCurrentCustomer();
        if (current.id && current.id !== 'guest-local' && !isBackgroundSyncing) {
          isBackgroundSyncing = true;
          Promise.allSettled([
            orderService.fetchOrdersFromServer(current.id, current.telegram_user_id).then((latest) => {
              if (latest) setOrders(latest);
            }),
            favoriteService.getFavorites(current.id).then((serverFavs) => {
              if (serverFavs) setFavoriteIds(serverFavs);
            }),
            addressService.fetchAddressesFromServer(current.id).then(({ addresses: sAddrs, defaultAddress: sDef, fromServer }) => {
              if (fromServer) {
                setAddresses(sAddrs);
                if (sAddrs.length === 0) {
                  setSelectedAddressIdState('');
                  try { localStorage.removeItem('sahar_selected_address_id'); } catch {}
                } else if (sDef) {
                  setSelectedAddressIdState(sDef.id);
                }
              }
            }),
            refreshLoyaltyAndBonuses(current.id),
          ]).finally(() => {
            isBackgroundSyncing = false;
          });
        }
      }, 600);
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    // Subscribe to DB notifications for real-time reactivity
    const unsubscribe = db.subscribe(() => {
      syncFromDatabase();
    });

    // --- 5-STAGE APP LIFECYCLE CONTROLLER ---
    let isCancelled = false;

    const runLifecycle = async () => {
      try {
        // STAGE 1: INITIALIZING — Telegram WebApp environment & Viewport setup
        setIsRoleResolved(false);
        setLifecyclePhase('INITIALIZING');
        telegramService.init();

        const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
        if (tg) {
          try {
            if (typeof tg.ready === 'function') tg.ready();
            if (typeof tg.expand === 'function') tg.expand();
          } catch (e) {}
        }

        // Brief yield for DOM & Telegram viewport to stabilize
        await new Promise((r) => setTimeout(r, 100));
        if (isCancelled) return;

        // STAGE 2: AUTHENTICATING — Telegram User verification with strict timeout protection
        setLifecyclePhase('AUTHENTICATING');
        let tgUser = telegramService.getTelegramUser();
        let initDataStr = telegramService.getTelegramInitData();

        // Wait briefly for late Telegram WebApp initData injection (e.g. iOS WebView)
        if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp && !initDataStr) {
          for (let attempt = 0; attempt < 5; attempt++) {
            await new Promise((r) => setTimeout(r, 120));
            if (isCancelled) return;
            tgUser = telegramService.getTelegramUser();
            initDataStr = telegramService.getTelegramInitData();
            if (initDataStr) break;
          }
        }

        if (initDataStr || tgUser) {
          try {
            const runAuthAttempt = async () => {
              const authPromise = authService.authenticateWithTelegram(initDataStr, tgUser || undefined);
              const timeoutPromise = new Promise<{ timeout: true }>((resolve) =>
                setTimeout(() => resolve({ timeout: true }), 8000)
              );
              return await Promise.race([authPromise, timeoutPromise]);
            };

            let result: any = await runAuthAttempt();
            if (isCancelled) return;

            if ((!result || result.timeout || !result.success) && initDataStr) {
              await new Promise((r) => setTimeout(r, 500));
              if (isCancelled) return;
              result = await runAuthAttempt();
              if (isCancelled) return;
            }

            if (result && !result.timeout && result.success && result.customer) {
              const authCust = result.customer;
              setCustomerState(authCust);
              setCart(cartService.getCartItems(authCust.id));
              if (Array.isArray(result.favorites)) {
                setFavoriteIds(result.favorites);
              } else {
                setFavoriteIds(db.getFavorites(authCust.id));
              }

              if (Array.isArray(result.addresses) && result.addresses.length > 0) {
                setAddresses(result.addresses);
                const def =
                  result.defaultAddress ||
                  result.addresses.find((a: DeliveryAddress) => a.is_default || a.isDefault) ||
                  result.addresses[0];
                if (def) setSelectedAddressIdState(def.id);
              }

              if (Array.isArray(result.orders) && result.orders.length > 0) {
                setOrders(result.orders);
              } else {
                const localOrders = orderService.getCustomerOrders(authCust.id, authCust.telegram_user_id || String(tgUser?.id));
                if (localOrders.length > 0) setOrders(localOrders);
              }

              db.batch(() => {
                if (Array.isArray(result.cashbackLedger)) {
                  db.syncCashbackLedger(authCust.id, result.cashbackLedger);
                  loyaltyService.syncFromLedger(authCust.id, result.cashbackLedger, result.loyaltyBalance);
                }
                if (Array.isArray(result.bonuses)) {
                  db.syncCustomerBonuses(authCust.id, result.bonuses);
                }
                bonusService.evaluateCustomerBonuses(authCust.id);
              });
              setLoyaltyVersion((v) => v + 1);
              setBonusVersion((v) => v + 1);

              if (result.role) {
                const roleNormalized = result.role.toLowerCase();
                if (roleNormalized === 'cashier') {
                  setUserRole('cashier');
                  setCourierProfile(null);
                  setAppMode('ADMIN');
                  if (result.adminUser) setAdminUser(result.adminUser);
                } else if (roleNormalized === 'super_admin') {
                  setUserRole('super_admin');
                  setCourierProfile(null);
                  setAppMode('ADMIN');
                  if (result.adminUser) setAdminUser(result.adminUser);
                } else if (roleNormalized === 'admin') {
                  setUserRole('admin');
                  setCourierProfile(null);
                  setAppMode('ADMIN');
                  if (result.adminUser) setAdminUser(result.adminUser);
                } else if (roleNormalized === 'courier') {
                  setUserRole('courier');
                  setAdminUser(null);
                  setAppMode('ADMIN');
                  if (result.courierProfile) setCourierProfile(result.courierProfile);
                } else {
                  setUserRole('customer');
                  setAdminUser(null);
                  setCourierProfile(null);
                  setAppMode('CUSTOMER');
                }
              } else if (result.adminUser) {
                setAdminUser(result.adminUser);
                setAppMode('ADMIN');
                const r = result.adminUser.role.toLowerCase();
                if (r === 'cashier') setUserRole('cashier');
                else if (r === 'super_admin') setUserRole('super_admin');
                else if (r === 'admin') setUserRole('admin');
              }
              lastLifecycleAuthAtRef.current = Date.now();
            } else if (tgUser) {
              // Attempt authoritative server session recovery before falling back locally
              let recoveredFromMe = false;
              try {
                const me = await authService.getMe(String(tgUser.id));
                const meIsAnonymousGuest = Boolean(
                  !me.telegramId && String(me.id || me.profile?.id || '').startsWith('cust-web-')
                );
                if (!isCancelled && me.success && me.role && !meIsAnonymousGuest) {
                  const meRole = me.role.toLowerCase();
                  recoveredFromMe = true;
                  if (me.adminToken) authService.setAdminToken(me.adminToken);
                  if (me.adminUser) setAdminUser(me.adminUser);
                  if (meRole === 'super_admin' || meRole === 'admin' || meRole === 'cashier') {
                    setUserRole(meRole as any);
                    setAppMode('ADMIN');
                  } else if (meRole === 'courier') {
                    setUserRole('courier');
                    setAppMode('ADMIN');
                    if (me.courierProfile) setCourierProfile(me.courierProfile);
                  } else {
                    setUserRole('customer');
                    setAppMode('CUSTOMER');
                  }
                  if (me.profile) {
                    setCustomerState((prev) => ({ ...prev, ...me.profile }));
                  }
                  lastLifecycleAuthAtRef.current = Date.now();
                }
              } catch {}

              if (!recoveredFromMe && !isCancelled) {
                const existingAdminSession = authService.getAdminSession();
                const hasExistingStaffToken = Boolean(authService.getAdminToken());
                const matchesExistingStaffTg =
                  !existingAdminSession.user?.telegram_id ||
                  String(existingAdminSession.user.telegram_id).trim() === String(tgUser.id).trim();
                if (hasExistingStaffToken && existingAdminSession.isAuthenticated && existingAdminSession.user?.role && matchesExistingStaffTg) {
                  const sRole = existingAdminSession.user.role.toLowerCase();
                  if (sRole === 'super_admin' || sRole === 'admin' || sRole === 'cashier') {
                    setUserRole(sRole as any);
                    setAdminUser(existingAdminSession.user);
                    setAppMode('ADMIN');
                  }
                } else {
                  const fallbackCust = authService.loginOrRegisterTelegramUser(tgUser);
                  setCustomerState(fallbackCust);
                  // Transient Telegram auth failure: update state without poisoning localStorage.sahar_user_role
                  setUserRole('customer', false);
                  setAppModeState('CUSTOMER');
                  setFavoriteIds(db.getFavorites(fallbackCust.id));
                }
              }
            }
          } catch (authErr) {
            console.warn('[AppContext] Auth step non-fatal notice:', authErr);
            if (tgUser && !isCancelled) {
              let recoveredFromMe = false;
              try {
                const me = await authService.getMe(String(tgUser.id));
                const meIsAnonymousGuest = Boolean(
                  !me.telegramId && String(me.id || me.profile?.id || '').startsWith('cust-web-')
                );
                if (!isCancelled && me.success && me.role && !meIsAnonymousGuest) {
                  const meRole = me.role.toLowerCase();
                  recoveredFromMe = true;
                  if (me.adminToken) authService.setAdminToken(me.adminToken);
                  if (me.adminUser) setAdminUser(me.adminUser);
                  if (meRole === 'super_admin' || meRole === 'admin' || meRole === 'cashier') {
                    setUserRole(meRole as any);
                    setAppMode('ADMIN');
                  } else {
                    setUserRole('customer');
                    setAppMode('CUSTOMER');
                  }
                  lastLifecycleAuthAtRef.current = Date.now();
                }
              } catch {}
              if (!recoveredFromMe && !isCancelled) {
                const existingAdminSession = authService.getAdminSession();
                const hasExistingStaffToken = Boolean(authService.getAdminToken());
                const matchesExistingStaffTg =
                  !existingAdminSession.user?.telegram_id ||
                  String(existingAdminSession.user.telegram_id).trim() === String(tgUser.id).trim();
                if (hasExistingStaffToken && existingAdminSession.isAuthenticated && existingAdminSession.user?.role && matchesExistingStaffTg) {
                  const sRole = existingAdminSession.user.role.toLowerCase();
                  if (sRole === 'super_admin' || sRole === 'admin' || sRole === 'cashier') {
                    setUserRole(sRole as any);
                    setAdminUser(existingAdminSession.user);
                    setAppMode('ADMIN');
                  }
                } else {
                  const fallbackCust = authService.loginOrRegisterTelegramUser(tgUser);
                  setCustomerState(fallbackCust);
                  // Transient Telegram auth failure: update state without poisoning localStorage.sahar_user_role
                  setUserRole('customer', false);
                  setAppModeState('CUSTOMER');
                }
              }
            }
          }

          if (tgUser) {
            setTelegramUser({
              id: tgUser.id,
              firstName: tgUser.first_name,
              lastName: tgUser.last_name,
              username: tgUser.username,
              languageCode: tgUser.language_code,
              isTelegram: true,
            });
            setIsTelegramMode(true);
          }
        } else {
          // Non-Telegram / post-reload: ALWAYS verify existing staff token or HttpOnly cookie session BEFORE guest bootstrap
          try {
            let restoredStaff = false;
            const me = await authService.getMe(undefined, customerIdentityRef.current?.id);
            if (isCancelled) return;
            const meRole = String(me.role || '').toLowerCase();
            if (me.success && (meRole === 'super_admin' || meRole === 'admin' || meRole === 'cashier')) {
              restoredStaff = true;
              setUserRole(meRole as any);
              if (me.adminUser) setAdminUser(me.adminUser);
              if (me.adminToken) authService.setAdminToken(me.adminToken);
              setAppMode('ADMIN');
              if (me.profile) {
                setCustomerState((prev) => ({ ...prev, ...me.profile }));
              }
              lastLifecycleAuthAtRef.current = Date.now();
            } else if (me.success && meRole === 'courier') {
              restoredStaff = true;
              setUserRole('courier');
              if (me.courierProfile) setCourierProfile(me.courierProfile);
              setAppMode('ADMIN');
              if (me.profile) {
                setCustomerState((prev) => ({ ...prev, ...me.profile }));
              }
              lastLifecycleAuthAtRef.current = Date.now();
            }

            if (!restoredStaff) {
              const boot = await authService.bootstrapGuestSession(language);
              if (isCancelled) return;
              const activeCust = boot.customer;
              if (activeCust?.id) {
                setCustomerState(activeCust);
                setUserRole('customer', Boolean(me.success || boot.success));
                setAppMode('CUSTOMER');
                if (me.success) {
                  authService.setAdminToken(null);
                  setAdminUser(null);
                }

                const profPromise = fetch(`/api/customer/profile?customerId=${encodeURIComponent(activeCust.id)}`, {
                  credentials: 'include',
                  headers: authService.getCustomerAuthHeaders(),
                }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

              const [profData, serverCart, serverFavs] = await Promise.all([
                profPromise,
                cartService.fetchCartFromServer(activeCust.id),
                favoriteService.getFavorites(activeCust.id),
              ]);
              if (isCancelled) return;

              if (profData && profData.success && profData.customer) {
                const serverCust = profData.customer;
                const mergedCust: Customer = {
                  ...serverCust,
                  phone: serverCust.phone && serverCust.phone.trim() !== '' ? serverCust.phone : activeCust.phone || '',
                  name: serverCust.name && serverCust.name !== 'Foydalanuvchi' ? serverCust.name : activeCust.name || serverCust.name,
                };
                setCustomerState(mergedCust);
                try {
                  localStorage.setItem('sahar_customer_session', JSON.stringify(mergedCust));
                } catch {}
              }
              if (Array.isArray(serverCart) && serverCart.length > 0) {
                serverCart.forEach((ci: any) => {
                  cartService.setItemQuantity(activeCust.id, ci.productId || ci.product_id, ci.quantity, ci.variantId || ci.variant_id);
                });
                setCart(cartService.getCartItems(activeCust.id));
              } else {
                setCart(cartService.getCartItems(activeCust.id));
              }
              if (Array.isArray(serverFavs)) {
                setFavoriteIds(serverFavs);
              }
              }
            }
          } catch {}
        }

        // STAGE 3: LOADING_DATA — Ensure catalog, banners & cashback settings loaded
        setLifecyclePhase('LOADING_DATA');
        if (products.length === 0) {
          setProducts(productService.getAllProducts());
        }
        if (categories.length === 0) {
          setCategories(categoryService.getAllCategories());
        }

        // Non-blocking background catalog, banners & cashback settings sync
        productService.fetchProductsFromServer().then((fresh) => {
          if (fresh && fresh.length > 0) {
            setProducts([...fresh]);
            setCategories([...categoryService.getAllCategories()]);
          }
        }).catch(() => {});

        refreshBanners();

        fetch('/api/cashback/settings', { headers: { Accept: 'application/json' } })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            const rate = Number(d?.settings?.default_percent ?? d?.settings?.defaultPercent ?? d?.defaultPercent);
            if (!isNaN(rate) && rate >= 0) {
              setCashbackRate(rate);
            }
          })
          .catch(() => {});

        await new Promise((r) => setTimeout(r, 120));
        if (isCancelled) return;

        // STAGE 4: READY — App interface is fully ready and interactive
        setIsRoleResolved(true);
        setLifecyclePhase('READY');
        setLifecycleError(null);

        // Tell Telegram and browser window the app is ready and expanded
        if (typeof window !== 'undefined') {
          (window as any).__SAHAR_REACT_MOUNTED__ = true;
          const w = (window as any).Telegram?.WebApp;
          if (w) {
            try {
              if (typeof w.ready === 'function') w.ready();
              if (typeof w.expand === 'function') w.expand();
            } catch (e) {}
          }
        }
      } catch (err: any) {
        console.error('[AppContext Lifecycle Error]:', err);
        if (!isCancelled) {
          setLifecycleError(err?.message || 'Ilovani yuklashda xatolik yuz berdi');
          setLifecyclePhase('ERROR');
        }
      }
    };

    runLifecycle();

    return () => {
      isCancelled = true;
      clearTimeout(startupOrdersTimer);
      clearInterval(interval);
      if (focusDebounceTimer) clearTimeout(focusDebounceTimer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      unsubscribe();
    };
  }, [syncFromDatabase, lifecycleTrigger]);

  // Language switcher
  const setLanguage = useCallback((lang: Language) => {
    db.setLanguage(lang);
    setLanguageState(lang);
  }, []);

  // Translation helper
  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>): string => {
      const dict = translations[language] || translations.uz;
      let text = dict[key] || translations.uz[key] || String(key);
      if (params) {
        Object.entries(params).forEach(([pKey, pVal]) => {
          text = text.replace(new RegExp(`\\{${pKey}\\}`, 'g'), String(pVal));
        });
      }
      return text;
    },
    [language]
  );

  const formatMoney = useCallback(
    (amount: number) => {
      return formatPrice(amount, language);
    },
    [language]
  );

  // Toast system
  const showToast = useCallback(
    (message: string, type: 'success' | 'info' | 'warning' = 'success') => {
      telegramService.haptic(type === 'success' ? 'light' : 'warning');
      const id = Date.now();
      setToast({ id, message, type });
      setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 2800);
    },
    []
  );

  // Navigation
  const currentNav = navigationStack[navigationStack.length - 1] || {
    index: 0,
    screen: 'home' as ScreenType,
    params: {},
    scrollY: 0,
  };
  const currentScreen = currentNav.screen;
  const screenParams = currentNav.params;
  const canGoBack = navigationStack.length > 1;
  const navigationStackLength = navigationStack.length;

  const restoreScrollPosition = useCallback((scrollY: number) => {
    if (typeof window === 'undefined') return;
    const targetY = Math.max(0, Number(scrollY) || 0);
    window.requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = targetY;
      } else {
        window.scrollTo({ top: targetY, behavior: 'instant' });
      }
    });
  }, []);

  const getCurrentScrollPosition = useCallback((): number => {
    if (typeof window === 'undefined') return 0;
    if (scrollContainerRef.current) {
      return scrollContainerRef.current.scrollTop || 0;
    }
    return window.scrollY || 0;
  }, []);

  const buildPathForRoute = useCallback((targetScreen: ScreenType, targetParams: Record<string, any> = {}): string => {
    if (targetScreen === 'admin_engine') {
      return buildAdminEnginePath(targetParams?.module, targetParams?.branchId);
    }
    return SCREEN_PATH_MAP[targetScreen] || '/';
  }, []);

  const registerBackHandler = useCallback((handler: () => boolean) => {
    backHandlersRef.current.push(handler);
    return () => {
      backHandlersRef.current = backHandlersRef.current.filter((h) => h !== handler);
    };
  }, []);

  const registerScrollContainer = useCallback((el: HTMLElement | null) => {
    scrollContainerRef.current = el;
  }, []);

  // Open initial bonus center if URL specified it
  useEffect(() => {
    if (initialRoute.openBonus) {
      setIsBonusCenterOpen(true);
    }
  }, [initialRoute.openBonus]);

  const navigate = useCallback((screen: ScreenType, params: Record<string, any> = {}) => {
    telegramService.haptic('selection');

    let targetScreen = screen;
    let targetParams = params;

    // RULE: Strictly prevent non-staff from navigating into internal staff/admin screens
    const isStaff =
      userRole === 'admin' ||
      userRole === 'super_admin' ||
      userRole === 'cashier';

    if (
      !isStaff &&
      (screen === 'pos' || screen === 'pos_login' || screen === 'cashier' || screen === 'warehouse' || screen === 'admin_engine')
    ) {
      targetScreen = 'home';
      targetParams = {};
    }

    const currentScrollY = getCurrentScrollPosition();
    const nextIndex = navCounterRef.current + 1;
    const result = pushHistoryEntry(
      navStackRef.current,
      nextIndex,
      targetScreen,
      targetParams,
      currentScrollY
    );

    if (result.pushed) {
      navCounterRef.current = nextIndex;
    }
    navStackRef.current = result.stack;
    setNavigationStack(result.stack);

    if (typeof window !== 'undefined' && window.history?.pushState) {
      const targetPath = buildPathForRoute(targetScreen, targetParams);
      const preservedHash = preserveTelegramHash(window.location.hash);
      const statePayload = {
        __saharNav: true,
        index: result.entry.index,
        screen: targetScreen,
        params: targetParams,
      };
      if (result.pushed && window.location.pathname !== targetPath) {
        window.history.pushState(statePayload, '', `${targetPath}${preservedHash}`);
      } else {
        window.history.replaceState(statePayload, '', `${targetPath}${preservedHash}`);
      }
    }

    if (result.pushed) {
      restoreScrollPosition(0);
    }
  }, [userRole, getCurrentScrollPosition, buildPathForRoute, restoreScrollPosition]);

  const replaceCurrentParams = useCallback((params: Record<string, any>) => {
    const stack = navStackRef.current;
    if (stack.length === 0) return;
    const current = stack[stack.length - 1];
    const updated: NavHistoryEntry<ScreenType> = {
      ...current,
      params: { ...current.params, ...params },
    };
    const nextStack = [...stack.slice(0, -1), updated];
    navStackRef.current = nextStack;
    setNavigationStack(nextStack);

    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const targetPath = buildPathForRoute(updated.screen, updated.params);
      const preservedHash = preserveTelegramHash(window.location.hash);
      window.history.replaceState(
        {
          __saharNav: true,
          index: updated.index,
          screen: updated.screen,
          params: updated.params,
        },
        '',
        `${targetPath}${preservedHash}`
      );
    }
  }, [buildPathForRoute]);

  // Ref for open global modals so BackButton / edge-swipe / goBack always close top modal first
  const modalStateRef = useRef({
    hasProductModal: false,
    hasBonusCenter: false,
    hasNotifCenter: false,
    hasNotifSettings: false,
  });
  useEffect(() => {
    modalStateRef.current = {
      hasProductModal: Boolean(detailProduct),
      hasBonusCenter: isBonusCenterOpen,
      hasNotifCenter: isNotificationCenterOpen,
      hasNotifSettings: isNotificationSettingsOpen,
    };
  }, [detailProduct, isBonusCenterOpen, isNotificationCenterOpen, isNotificationSettingsOpen]);

  const goBack = useCallback(() => {
    telegramService.haptic('selection');

    // 1. Let active inner drawer/modal intercept back first (LIFO order)
    for (let i = backHandlersRef.current.length - 1; i >= 0; i--) {
      try {
        if (backHandlersRef.current[i]()) {
          return;
        }
      } catch {
        // ignore broken handler
      }
    }

    // 2. Close top open global modal before leaving current screen
    if (modalStateRef.current.hasProductModal) {
      setDetailProduct(null);
      return;
    }
    if (modalStateRef.current.hasNotifSettings) {
      setIsNotificationSettingsOpen(false);
      return;
    }
    if (modalStateRef.current.hasNotifCenter) {
      setIsNotificationCenterOpen(false);
      return;
    }
    if (modalStateRef.current.hasBonusCenter) {
      setIsBonusCenterOpen(false);
      return;
    }

    // 3. No internal previous screen: do NOT jump unexpectedly to home
    const stack = navStackRef.current;
    if (stack.length <= 1) {
      return;
    }

    // 4. Delegate to browser history.back() with in-flight lock so two overlapping pops never fire
    if (
      typeof window !== 'undefined' &&
      isBrowserNavState(window.history.state) &&
      window.history.state.index > 0 &&
      window.history.length > 1
    ) {
      if (historyBackInFlightRef.current) {
        return;
      }
      historyBackInFlightRef.current = true;
      if (historyBackTimerRef.current !== null) {
        window.clearTimeout(historyBackTimerRef.current);
      }
      historyBackTimerRef.current = window.setTimeout(() => {
        historyBackInFlightRef.current = false;
        historyBackTimerRef.current = null;
      }, 450);
      window.history.back();
      return;
    }

    // Fallback internal pop when history state isn't backed by browser history
    const nextStack = stack.slice(0, -1);
    const prevItem = nextStack[nextStack.length - 1];
    navStackRef.current = nextStack;
    setNavigationStack(nextStack);
    if (typeof window !== 'undefined' && window.history?.replaceState && prevItem) {
      const targetPath = buildPathForRoute(prevItem.screen, prevItem.params);
      const preservedHash = preserveTelegramHash(window.location.hash);
      window.history.replaceState(
        {
          __saharNav: true,
          index: prevItem.index,
          screen: prevItem.screen,
          params: prevItem.params,
        },
        '',
        `${targetPath}${preservedHash}`
      );
    }
    if (prevItem) {
      restoreScrollPosition(prevItem.scrollY || 0);
    }
  }, [buildPathForRoute, restoreScrollPosition]);

  // SINGLE authoritative popstate listener for the entire SPA
  // Handles iOS Safari / Telegram WKWebView native swipe-back, Android hardware Back, and history.back()
  // (No competing custom left-edge touchend -> history.back() listener — that caused double-pops on iOS!)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = (event: PopStateEvent) => {
      // Clear any pending programmatic history.back() lock
      historyBackInFlightRef.current = false;
      if (historyBackTimerRef.current !== null) {
        window.clearTimeout(historyBackTimerRef.current);
        historyBackTimerRef.current = null;
      }

      const resolved = resolveScreenFromLocation();
      const result = resolvePopStateStack(
        navStackRef.current,
        event.state,
        resolved.screen,
        resolved.params
      );
      if (typeof result.restored?.index === 'number') {
        navCounterRef.current = Math.max(navCounterRef.current, result.restored.index);
      }
      navStackRef.current = result.stack;
      setNavigationStack(result.stack);
      restoreScrollPosition(result.restored.scrollY || 0);
      if (resolved.openBonus) {
        setIsBonusCenterOpen(true);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (historyBackTimerRef.current !== null) {
        window.clearTimeout(historyBackTimerRef.current);
        historyBackTimerRef.current = null;
      }
    };
  }, [restoreScrollPosition]);

  // Sync native Telegram WebApp BackButton with unified navigation history & modals
  const hasAnyGlobalModal =
    Boolean(detailProduct) ||
    isBonusCenterOpen ||
    isNotificationCenterOpen ||
    isNotificationSettingsOpen;

  useEffect(() => {
    const shouldShowBack = canGoBack || hasAnyGlobalModal;
    telegramService.setBackButtonVisible(shouldShowBack);
  }, [canGoBack, hasAnyGlobalModal]);

  useEffect(() => {
    return telegramService.onBackButtonClick(() => {
      goBack();
    });
  }, [goBack]);

  // Product Details Modal
  const openProductDetails = useCallback((product: Product) => {
    telegramService.haptic('selection');
    setDetailProduct(product);
  }, []);

  const closeProductDetails = useCallback(() => {
    setDetailProduct(null);
  }, []);

  // Cart operations with CartService + Server sync
  const addToCart = useCallback(
    (product: Product, quantity = 1, variant?: ProductVariant) => {
      telegramService.haptic('medium');
      const varId = variant?.id;
      const existingItems = cartService.getCartItems(customer.id);
      const existing = existingItems.find((i) => {
        const matchProd = i.product_id === product.id || i.productId === product.id;
        if (!matchProd) return false;
        const ciVarId = i.variant_id || (i as any).variantId;
        return varId ? ciVarId === varId : !ciVarId;
      });
      const newQty = existing ? existing.quantity + quantity : quantity;
      const updated = cartService.setItemQuantity(
        customer.id,
        product.id,
        newQty,
        varId
      );
      setCart(updated);
      cartService.syncCartItemToServer(product.id, newQty, varId);
      showToast(t('addedToCartToast'), 'success');
    },
    [customer.id, showToast, t]
  );

  const addBundleToCart = useCallback(
    (bundle: ProductBundle, quantity = 1) => {
      telegramService.haptic('medium');
      const syncItems: Array<{ productId: string; quantity: number; variantId?: string }> = [];
      for (const item of bundle.items) {
        const prod = item.product || productService.getProductById(item.productId);
        if (prod) {
          const currentQty = cartService.getCartItems(customer.id).find((i) => i.product_id === prod.id)?.quantity || 0;
          const nextQty = currentQty + item.quantity * quantity;
          cartService.setItemQuantity(customer.id, prod.id, nextQty);
          syncItems.push({ productId: prod.id, quantity: nextQty });
        }
      }
      setCart(cartService.getCartItems(customer.id));
      if (syncItems.length > 0) {
        cartService.syncCartBatchToServer(syncItems);
      }
      showToast(
        language === 'uz'
          ? `📦 ${bundle.nameUz} to‘plami savatga qo‘shildi!`
          : `📦 Набор ${bundle.nameRu || bundle.nameUz} добавлен в корзину!`,
        'success'
      );
    },
    [customer.id, language, showToast]
  );

  const updateCartQuantity = useCallback(
    (productId: string, quantity: number, variantId?: string) => {
      telegramService.haptic('light');
      const updated = cartService.setItemQuantity(customer.id, productId, quantity, variantId);
      setCart(updated);
      cartService.syncCartItemToServer(productId, quantity, variantId);
    },
    [customer.id]
  );

  const removeFromCart = useCallback(
    (productId: string, variantId?: string) => {
      telegramService.haptic('warning');
      const updated = cartService.removeItem(customer.id, productId, variantId);
      setCart(updated);
      cartService.syncCartItemToServer(productId, 0, variantId);
    },
    [customer.id]
  );

  const clearCart = useCallback(() => {
    telegramService.haptic('warning');
    cartService.clearCart(customer.id);
    setCart([]);
    cartService.clearCartOnServer();
  }, [customer.id]);

  const getItemQuantity = useCallback(
    (productId: string, variantId?: string): number => {
      const item = cart.find((i) => {
        const matchProd = i.product_id === productId || i.productId === productId;
        if (!matchProd) return false;
        const ciVarId = i.variant_id || (i as any).variantId;
        return variantId ? ciVarId === variantId : !ciVarId;
      });
      return item ? item.quantity : 0;
    },
    [cart]
  );

  // Promo Code State
  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);

  // Cart totals using deliveryService
  const cartItemsCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart]
  );

  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => {
      const price = item.product?.price || item.price_at_time || 0;
      return sum + price * item.quantity;
    }, 0);
  }, [cart]);

  const deliveryConfig = useMemo(() => deliveryService.getConfig(), []);
  const freeDeliveryThreshold = deliveryConfig.freeDeliveryThreshold;
  const isFreeDelivery = subtotal >= freeDeliveryThreshold && subtotal > 0;
  const deliveryFee = subtotal === 0 ? 0 : isFreeDelivery ? 0 : deliveryConfig.standardDeliveryFee;
  const grossTotal = subtotal + deliveryFee;

  const bonusDiscount = useMemo(() => {
    if (!appliedBonus) return 0;
    return bonusService.calculateBonusDiscount(appliedBonus, subtotal);
  }, [appliedBonus, subtotal]);

  const promoDiscount = useMemo(() => {
    if (!appliedPromo) return 0;
    const validation = db.validatePromoCode(
      appliedPromo.code,
      customer.id,
      subtotal,
      cart.map((ci) => ({ productId: ci.product_id || ci.productId || '', quantity: ci.quantity }))
    );
    return validation.valid && validation.discountAmount ? validation.discountAmount : 0;
  }, [appliedPromo, customer.id, subtotal, cart]);

  const total = Math.max(
    0,
    grossTotal - (subtotal > 0 ? redeemedPoints : 0) - bonusDiscount - promoDiscount
  );
  const amountNeededForFreeDelivery = Math.max(0, freeDeliveryThreshold - subtotal);

  const applyPromoCode = useCallback(
    (code: string): PromoCodeValidationResult => {
      const validation = db.validatePromoCode(
        code,
        customer.id,
        subtotal,
        cart.map((ci) => ({ productId: ci.product_id || ci.productId || '', quantity: ci.quantity }))
      );
      if (validation.valid && validation.promoCode) {
        setAppliedPromo(validation.promoCode);
        telegramService.haptic('success');
        showToast(
          language === 'uz'
            ? `Promokod faollashtirildi! -${(validation.discountAmount || 0).toLocaleString()} so‘m`
            : `Промокод успешно применен! -${(validation.discountAmount || 0).toLocaleString()} сум`,
          'success'
        );
      } else {
        telegramService.haptic('warning');
        showToast(
          language === 'uz'
            ? validation.errorUz || validation.error || 'Promokod yaroqsiz'
            : validation.errorRu || validation.error || 'Недействительный промокод',
          'warning'
        );
      }
      return validation;
    },
    [customer.id, subtotal, cart, language, showToast]
  );

  const removePromoCode = useCallback(() => {
    setAppliedPromo(null);
    telegramService.haptic('light');
    showToast(
      language === 'uz' ? 'Promokod bekor qilindi' : 'Промокод отменен',
      'info'
    );
  }, [language, showToast]);

  // Favorites operations
  const toggleFavorite = useCallback(
    async (productId: string) => {
      const isCurrentlyFav = favoriteIds.includes(productId);
      const willBeFav = !isCurrentlyFav;

      // Immediate haptic feedback
      telegramService.haptic(willBeFav ? 'medium' : 'light');

      // Optimistic UI state update
      const nextFavorites = willBeFav
        ? [...favoriteIds.filter((id) => id !== productId), productId]
        : favoriteIds.filter((id) => id !== productId);

      setFavoriteIds(nextFavorites);

      // Toast feedback
      showToast(
        willBeFav ? t('addedToFavoritesToast') : t('removedFromFavoritesToast'),
        willBeFav ? 'success' : 'info'
      );

      try {
        const res = await favoriteService.toggleFavorite(customer.id, productId);
        if (res.success && Array.isArray(res.favorites)) {
          setFavoriteIds(res.favorites);
        } else {
          // Rollback on failure
          setFavoriteIds(favoriteIds);
          showToast(t('favoriteUpdateError'), 'warning');
        }
      } catch (err) {
        console.error('[AppContext] Failed to toggle favorite:', err);
        setFavoriteIds(favoriteIds);
        showToast(t('favoriteUpdateError'), 'warning');
      }
    },
    [customer.id, favoriteIds, showToast, t]
  );

  const isFavorite = useCallback(
    (productId: string) => {
      return favoriteIds.includes(productId);
    },
    [favoriteIds]
  );

  const favoritesCount = favoriteIds.length;

  const addAllFavoritesToCart = useCallback(() => {
    const allFavProds = products.filter((p) => favoriteIds.includes(p.id));
    const availableFavProds = allFavProds.filter(
      (p) =>
        p.is_available !== false &&
        p.inStock !== false &&
        (p.stock_quantity === undefined || p.stock_quantity > 0)
    );

    if (availableFavProds.length === 0) {
      if (allFavProds.length > 0) {
        showToast(
          language === 'uz'
            ? 'Sevimli mahsulotlar hozircha sotuvda mavjud emas'
            : 'Избранные товары временно отсутствуют',
          'warning'
        );
      }
      return;
    }

    telegramService.haptic('success');
    availableFavProds.forEach((prod) => {
      cartService.incrementItem(customer.id, prod.id);
    });
    setCart(cartService.getCartItems(customer.id));

    // Track analytics event
    favoriteService.trackFavoriteAnalytics('favorite_add_to_cart', {
      customerId: customer.id,
      metadata: { itemsCount: availableFavProds.length },
    });

    if (availableFavProds.length === allFavProds.length) {
      showToast(t('allFavAddedToCart', { count: availableFavProds.length }), 'success');
    } else {
      showToast(
        t('partialFavAddedToCart', {
          total: allFavProds.length,
          added: availableFavProds.length,
        }),
        'info'
      );
    }
  }, [customer.id, favoriteIds, language, products, showToast, t]);

  // Customer & Address operations
  const updateCustomer = useCallback(
    (updates: Partial<Customer>) => {
      // 1. Guard against blanking out existing phone or name with empty string
      const incomingDigits = (updates.phone || '').replace(/\D/g, '');
      const resolvedPhone = (incomingDigits && incomingDigits.length >= 7)
        ? updates.phone!.trim()
        : (customer.phone || '');

      const isPlaceholder = (n?: string) => !n || n === 'Foydalanuvchi' || n === 'Telegram Foydalanuvchisi' || n === 'Mehmon foydalanuvchi';
      const resolvedName = (updates.name && !isPlaceholder(updates.name))
        ? updates.name.trim()
        : (!isPlaceholder(customer.name) ? customer.name : (updates.name || customer.name));

      const updated = db.insertOrUpdateCustomer({
        id: updates.id || customer.id,
        ...updates,
        name: resolvedName,
        phone: resolvedPhone,
      });

      setCustomerState(updated);
      try {
        localStorage.setItem('sahar_customer_session', JSON.stringify(updated));
      } catch {}

      // 2. Persist to authoritative backend server!
      try {
        const effectiveTgId = updated.telegram_user_id || updated.telegramId || '';
        const initDataStr = telegramService.getTelegramInitData();
        fetch('/api/customer/profile', {
          method: 'PUT',
          credentials: 'include',
          headers: {
            ...authService.getCustomerAuthHeaders(),
            ...(effectiveTgId ? { 'X-Telegram-User-Id': effectiveTgId } : {}),
            ...telegramService.getInitDataHeaders(initDataStr),
            ...(updated.id ? { 'X-Customer-Id': updated.id } : {}),
          },
          body: JSON.stringify({
            customerId: updated.id,
            telegram_user_id: effectiveTgId,
            telegramUserId: effectiveTgId,
            telegramId: effectiveTgId,
            username: updated.username || updated.telegramUsername,
            telegramUsername: updated.telegramUsername || updated.username,
            name: updated.name,
            firstName: updated.firstName,
            lastName: updated.lastName,
            middleName: updated.middleName,
            phone: updated.phone,
            email: updated.email,
            gender: updated.gender,
            birthDate: updated.birthDate,
            language: updated.language || updated.preferredLanguage,
            addresses: updated.addresses,
          }),
        }).catch((err) => {
          console.warn('[AppContext] Background profile sync to backend notice:', err);
        });
      } catch {}
    },
    [customer]
  );

  const deleteCustomerAccount = useCallback(() => {
    const res = db.deleteCustomerAccount(customer.id);
    if (res.success) {
      const fresh = authService.getCurrentCustomer();
      setCustomerState(fresh);
      setAddresses([]);
      setCart([]);
      setOrders([]);
      setFavoriteIds([]);
      setAppliedPromo(null);
      setSelectedBonusId(null);
      showToast(
        language === 'uz'
          ? 'Hisobingiz va ma’lumotlaringiz butunlay o‘chirildi'
          : 'Ваш аккаунт и данные были полностью удалены',
        'info'
      );
    }
    return res;
  }, [customer.id, language, showToast]);

  const logoutCustomer = useCallback(async () => {
    await authService.logoutCustomer();
    setAddresses([]);
    setSelectedAddressIdState('');
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('sahar_selected_address_id');
      } catch {}
    }
    setCart([]);
    setOrders([]);
    setFavoriteIds([]);
    setAppliedPromo(null);
    setSelectedBonusId(null);
    setUserRoleState('customer');
    setAdminUserState(null);
    setCourierProfile(null);
    setAppModeState('CUSTOMER');
    const boot = await authService.bootstrapGuestSession(language);
    setCustomerState(boot.customer);
    navCounterRef.current += 1;
    const rootEntry: NavHistoryEntry<ScreenType> = {
      index: navCounterRef.current,
      screen: 'home',
      params: {},
      scrollY: 0,
    };
    navStackRef.current = [rootEntry];
    setNavigationStack([rootEntry]);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      const preservedHash = preserveTelegramHash(window.location.hash);
      window.history.pushState(
        { __saharNav: true, index: rootEntry.index, screen: 'home', params: {} },
        '',
        `/${preservedHash}`
      );
    }
    showToast(
      language === 'uz' ? 'Hisobdan muvaffaqiyatli chiqdingiz' : 'Вы успешно вышли из аккаунта',
      'info'
    );
  }, [language, showToast]);

  const setSelectedAddressId = useCallback((id: string) => {
    if (!id) return;
    setSelectedAddressIdState(id);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('sahar_selected_address_id', id);
      } catch {}
    }
    db.setDefaultAddress(id, customer.id);
    setAddresses((prev) =>
      prev.map((a) => ({
        ...a,
        is_default: a.id === id,
        isDefault: a.id === id,
      }))
    );
    addressService.setDefaultAddress(customer.id, id).then((updated) => {
      if (updated) {
        setAddresses(addressService.getCustomerAddresses(customer.id));
      }
    }).catch((err) => {
      console.warn('[AppContext] setDefaultAddress notice:', err);
    });
  }, [customer.id]);

  const selectedAddress = useMemo(() => {
    return (
      addresses.find((a) => a.id === selectedAddressId) ||
      addresses.find((a) => a.is_default || a.isDefault)
    );
  }, [addresses, selectedAddressId]);

  const refreshAddresses = useCallback(async (): Promise<DeliveryAddress[]> => {
    const savedPref = typeof window !== 'undefined' ? localStorage.getItem('sahar_selected_address_id') : null;
    try {
      const { addresses: serverAddrs, defaultAddress, fromServer } = await addressService.fetchAddressesFromServer(customer.id);
      if (fromServer) {
        setAddresses(serverAddrs);
        if (serverAddrs.length === 0) {
          setSelectedAddressIdState('');
          if (typeof window !== 'undefined') {
            try { localStorage.removeItem('sahar_selected_address_id'); } catch {}
          }
          return [];
        }
        if (savedPref && serverAddrs.some((a) => a.id === savedPref)) {
          setSelectedAddressIdState(savedPref);
        } else if (defaultAddress?.id) {
          setSelectedAddressIdState(defaultAddress.id);
          if (typeof window !== 'undefined') {
            try { localStorage.setItem('sahar_selected_address_id', defaultAddress.id); } catch {}
          }
        } else {
          const def = serverAddrs.find((a) => a.is_default || a.isDefault);
          if (def?.id) {
            setSelectedAddressIdState(def.id);
            if (typeof window !== 'undefined') {
              try { localStorage.setItem('sahar_selected_address_id', def.id); } catch {}
            }
          } else {
            setSelectedAddressIdState('');
            if (typeof window !== 'undefined') {
              try { localStorage.removeItem('sahar_selected_address_id'); } catch {}
            }
          }
        }
        return serverAddrs;
      }
    } catch (e) {
      console.warn('[AppContext] refreshAddresses error:', e);
    }
    const local = addressService.getCustomerAddresses(customer.id);
    setAddresses(local);
    if (local.length === 0) {
      setSelectedAddressIdState('');
    } else if (savedPref && local.some((a) => a.id === savedPref)) {
      setSelectedAddressIdState(savedPref);
    } else {
      const def = local.find((a) => a.is_default || a.isDefault);
      setSelectedAddressIdState(def ? def.id : '');
    }
    return local;
  }, [customer.id]);

  useEffect(() => {
    refreshAddresses().catch((e) => console.warn('[AppContext] Initial address sync notice:', e));
  }, [refreshAddresses]);

  const addAddress = useCallback(
    async (newAddrData: Omit<DeliveryAddress, 'id'>): Promise<DeliveryAddress> => {
      const res = await addressService.createAddressAsync(customer.id, newAddrData, {
        idempotencyKey: newAddrData.idempotency_key,
      });
      if (!res.success || !res.address) {
        throw new Error(res.error || 'Manzilni saqlashda xatolik yuz berdi');
      }

      const updatedList = res.addresses && res.addresses.length > 0
        ? res.addresses
        : addressService.getCustomerAddresses(customer.id);

      setAddresses(updatedList);

      if (newAddrData.is_default || newAddrData.isDefault || res.defaultAddress?.id) {
        const chosenId = res.defaultAddress?.id || res.address.id;
        setSelectedAddressIdState(chosenId);
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('sahar_selected_address_id', chosenId);
          } catch {}
        }
      }

      return res.address;
    },
    [customer.id]
  );

  const updateAddress = useCallback(
    async (id: string, updates: Partial<DeliveryAddress>) => {
      await addressService.updateAddress(id, updates);
      return refreshAddresses();
    },
    [refreshAddresses]
  );

  const deleteAddress = useCallback(
    async (id: string, opts?: { nextDefaultId?: string; clearDefault?: boolean }) => {
      const res = await addressService.deleteAddress(id, opts);
      if (!res.success) {
        throw new Error(res.error || 'Manzilni o‘chirishda xatolik yuz berdi');
      }
      const remaining = await refreshAddresses();
      if (opts?.clearDefault) {
        setSelectedAddressIdState('');
        if (typeof window !== 'undefined') {
          try { localStorage.removeItem('sahar_selected_address_id'); } catch {}
        }
      } else if (opts?.nextDefaultId && remaining.some((a) => a.id === opts.nextDefaultId)) {
        setSelectedAddressIdState(opts.nextDefaultId);
        if (typeof window !== 'undefined') {
          try { localStorage.setItem('sahar_selected_address_id', opts.nextDefaultId); } catch {}
        }
      } else if (selectedAddressId === id) {
        const nextDef = remaining.find((a) => a.is_default || a.isDefault);
        setSelectedAddressIdState(nextDef ? nextDef.id : '');
        if (typeof window !== 'undefined') {
          try {
            if (nextDef?.id) {
              localStorage.setItem('sahar_selected_address_id', nextDef.id);
            } else {
              localStorage.removeItem('sahar_selected_address_id');
            }
          } catch {}
        }
      }
    },
    [refreshAddresses, selectedAddressId]
  );

  const restoreAddress = useCallback(
    async (id: string) => {
      const res = await addressService.restoreAddress(id);
      if (!res.success) {
        throw new Error(res.error || 'Manzilni tiklab bo‘lmadi');
      }
      await refreshAddresses();
    },
    [refreshAddresses]
  );

  // Orders Workflow
  const createOrder = useCallback(
    async ({
      deliveryMethod,
      deliveryType,
      pickupBranchId,
      pickupBranchName,
      pickupBranchAddress,
      deliveryTimeSlot,
      deliverySlotId,
      deliveryDate,
      deliveryStartTime,
      deliveryEndTime,
      comment,
      addressId,
      checkoutQuote,
      webCampaign,
      promoCode,
      promo_code,
      discountAmount,
      discount_amount,
      customerName,
      customerPhone,
      paymentMethod,
      delivery_distance_km,
      delivery_distance_meters,
      distanceKm,
      delivery_duration_minutes,
      durationMinutes,
      delivery_duration_text,
      durationText,
      delivery_latitude,
      latitude,
      delivery_longitude,
      longitude,
      delivery_zone_name,
      zoneName,
      branchId,
      branch_id,
      fulfillment_type,
      branch_assignment_type,
      branch,
      branchName,
      branchAddress,
      dispatch_hub_name,
      dispatch_hub_address,
      road_distance_km,
      roadDistanceKm,
      originBranchId,
      origin_branch_id,
      originBranchName,
      origin_branch_name,
      originAddress,
      origin_address,
      originLatitude,
      origin_latitude,
      originLongitude,
      origin_longitude,
      destinationAddress,
      destination_address,
      destinationLatitude,
      destination_latitude,
      destinationLongitude,
      destination_longitude,
    }: {
      deliveryMethod: DeliveryMethod;
      deliveryType?: DeliveryType;
      pickupBranchId?: string;
      pickupBranchName?: string;
      pickupBranchAddress?: string;
      deliveryTimeSlot?: string;
      deliverySlotId?: string;
      deliveryDate?: string;
      deliveryStartTime?: string;
      deliveryEndTime?: string;
      comment?: string;
      addressId?: string;
      checkoutQuote?: { branchId?: string; deliveryFee: number; subtotal: number };
      webCampaign?: Record<string,unknown>;
    promoCode?: string;
      promo_code?: string;
      discountAmount?: number;
      discount_amount?: number;
      customerName?: string;
      customerPhone?: string;
      paymentMethod?: 'cash_on_delivery' | 'click' | 'payme' | 'card';
      delivery_distance_km?: number;
      delivery_distance_meters?: number;
      distanceKm?: number;
      delivery_duration_minutes?: number;
      durationMinutes?: number;
      delivery_duration_text?: string;
      durationText?: string;
      delivery_latitude?: number;
      latitude?: number;
      delivery_longitude?: number;
      longitude?: number;
      delivery_zone_name?: string;
      zoneName?: string;
      branchId?: string;
      branch_id?: string;
      fulfillment_type?: 'DELIVERY' | 'PICKUP';
      branch_assignment_type?: 'AUTO' | 'MANUAL';
      branch?: string;
      branchName?: string;
      branchAddress?: string;
      dispatch_hub_name?: string;
      dispatch_hub_address?: string;
      road_distance_km?: number;
      roadDistanceKm?: number;
      originBranchId?: string;
      origin_branch_id?: string;
      originBranchName?: string;
      origin_branch_name?: string;
      originAddress?: string;
      origin_address?: string;
      originLatitude?: number;
      origin_latitude?: number;
      originLongitude?: number;
      origin_longitude?: number;
      destinationAddress?: string;
      destination_address?: string;
      destinationLatitude?: number;
      destination_latitude?: number;
      destinationLongitude?: number;
      destination_longitude?: number;
    }): Promise<Order | null> => {
      const appliedCode = promoCode || promo_code || appliedPromo?.code;
      const finalDiscount =
        discountAmount !== undefined
          ? discountAmount
          : discount_amount !== undefined
          ? discount_amount
          : promoDiscount;

      const resolvedCustomerName = (customerName || customer.name || 'Mijoz').trim();
      const resolvedCustomerPhone = (customerPhone || customer.phone || '').trim();

      const result = await orderService.placeOrderAsync({
        customerId: customer.id,
        telegram_user_id: customer.telegram_user_id || customer.telegramId || telegramService.getTelegramUserId(),
        telegramUserId: customer.telegram_user_id || customer.telegramId || telegramService.getTelegramUserId(),
        telegramId: customer.telegram_user_id || customer.telegramId || telegramService.getTelegramUserId(),
        customerName: resolvedCustomerName,
        customerPhone: resolvedCustomerPhone,
        addressId: addressId || selectedAddressId,
        deliveryMethod,
        deliveryType: deliveryMethod === 'pickup' ? 'PICKUP' : 'DELIVERY',
        fulfillment_type: fulfillment_type || (deliveryMethod === 'pickup' ? 'PICKUP' : 'DELIVERY'),
        branch_assignment_type: branch_assignment_type || (deliveryMethod === 'pickup' ? 'MANUAL' : 'AUTO'),
        pickupBranchId,
        pickupBranchName,
        pickupBranchAddress,
        branch_id: branch_id || branchId || pickupBranchId,
        branchId: branchId || branch_id || pickupBranchId,
        branchName: branchName || branch || pickupBranchName,
        branchAddress: branchAddress || pickupBranchAddress,
        dispatch_hub_name,
        dispatch_hub_address,
        paymentMethod: paymentMethod || 'cash_on_delivery',
        deliveryTimeSlot,
        deliverySlotId,
        deliveryDate,
        deliveryStartTime,
        deliveryEndTime,
        comment,
        checkoutQuote,
        webCampaign,
        promoCode: appliedCode,
        promo_code: appliedCode,
        discountAmount: finalDiscount,
        discount_amount: finalDiscount,
        delivery_distance_km,
        delivery_distance_meters,
        distanceKm,
        delivery_duration_minutes,
        durationMinutes,
        delivery_duration_text,
        durationText,
        delivery_latitude,
        latitude,
        delivery_longitude,
        longitude,
        delivery_zone_name,
        zoneName,
        road_distance_km,
        roadDistanceKm,
        originBranchId,
        origin_branch_id,
        originBranchName,
        origin_branch_name,
        originAddress,
        origin_address,
        originLatitude,
        origin_latitude,
        originLongitude,
        origin_longitude,
        destinationAddress,
        destination_address,
        destinationLatitude,
        destination_latitude,
        destinationLongitude,
        destination_longitude,
        items: cart.map((ci) => ({
          productId: ci.product_id || ci.productId || (ci.product && ci.product.id) || '',
          quantity: ci.quantity,
          variantId: ci.variant_id || (ci as any).variantId,
          variant_id: ci.variant_id || (ci as any).variantId,
          variantName: ci.variant_name || (ci as any).variantName,
        })),
      });

      if (!result.success || !result.order) {
        showToast(result.error || 'Buyurtma berishda xatolik yuz berdi', 'warning');
        return null;
      }

      // Clear applied promo upon order placement
      if (appliedPromo) {
        setAppliedPromo(null);
      }

      // 1. Loyalty Points: Award cashback for purchase
      const pointsEarned = loyaltyService.awardPointsForOrder(result.order, customer.id);

      // 2. Loyalty Points: Redeem applied points
      if (redeemedPoints > 0) {
        loyaltyService.redeemPoints(customer.id, redeemedPoints, result.order.id);
        setRedeemedPoints(0);
      }
      setLoyaltyVersion((v) => v + 1);

      // 3. Maxsus Bonus Voucher: Authoritative backend redemption
      if (selectedBonusId && appliedBonus) {
        bonusService.redeemBonus(appliedBonus.id, customer.id, result.order.id, subtotal);
        setSelectedBonusId(null);
        setBonusVersion((v) => v + 1);
      }

      // Check if repeat purchase/milestone bonuses qualify after order
      bonusService.evaluateCustomerBonuses(customer.id);
      setBonusVersion((v) => v + 1);

      // 4. Dispatch Push & Telegram Notification
      appNotificationService.notifyOrderStatusChange(result.order, 'Qabul qilindi');

      setCart([]);
      db.clearCart(customer.id);
      setOrders((prev) => [result.order!, ...prev.filter((o) => o.id !== result.order!.id)]);
      telegramService.haptic('success');

      if (pointsEarned > 0) {
        showToast(`🎉 +${pointsEarned.toLocaleString()} Sahar Ballari keshbek hisobingizga yozildi!`, 'success');
      }

      return result.order;
    },
    [customer, redeemedPoints, selectedAddressId, showToast, subtotal, selectedBonusId, appliedBonus, promoDiscount, appliedPromo]
  );

  const getOrderById = useCallback((id: string): Order | undefined => {
    if (!id) return undefined;
    const clean = id.trim().replace(/^(?:[#№]|no\.?)\s*/i, '').toLowerCase();
    // 1. Check in-memory state orders
    const cleanDigits = clean.replace(/\D/g, '');
    const matched = orders.find((o) => {
      const oId = (o.id || '').toLowerCase();
      const oNum = (o.order_number || (o as any).orderNumber || '').replace(/^(?:[#№]|no\.?)\s*/i, '').toLowerCase();
      const oNumDigits = oNum.replace(/\D/g, '');
      return (
        oId === clean ||
        oNum === clean ||
        (clean.length > 5 && (clean.includes(oId) || oId.includes(clean))) ||
        (oNum && clean.includes(oNum)) ||
        oNum.replace(/^shr-/i, '') === clean.replace(/^shr-/i, '') ||
        (cleanDigits.length >= 4 && oNumDigits && cleanDigits.includes(oNumDigits))
      );
    });
    if (matched) return matched;
    // 2. Check local database
    return db.getOrderById(id);
  }, [orders]);

  const fetchOrderById = useCallback(async (idOrNumber: string): Promise<Order | null> => {
    if (!idOrNumber) return null;
    const cleanId = idOrNumber.trim().replace(/^(?:[#№]|no\.?)\s*/i, '');
    try {
      const headers: Record<string, string> = {
        ...authService.getCustomerAuthHeaders(),
      };
      if (customer?.id) headers['X-Customer-Id'] = customer.id;
      const tgId = customer?.telegram_user_id || customer?.telegramId || telegramUser?.id;
      if (tgId) headers['X-Telegram-User-Id'] = String(tgId);
      if (customer?.phone) headers['X-Customer-Phone'] = customer.phone;

      const res = await fetch(`/api/orders/${encodeURIComponent(cleanId)}`, {
        credentials: 'include',
        headers,
      });

      if (res.status === 404) {
        return null;
      }
      if (res.status === 403) {
        throw new Error('UNAUTHORIZED');
      }
      if (!res.ok) {
        throw new Error(`HTTP_${res.status}`);
      }

      const json = await res.json();
      if (json.success && json.order) {
        const order = json.order as Order;
        // Upsert into client orders and client db
        db.upsertOrder(order);
        setOrders((prev) => {
          const idx = prev.findIndex((o) => o.id === order.id || o.order_number === order.order_number);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = order;
            return next;
          }
          return [order, ...prev];
        });
        return order;
      }
      return null;
    } catch (err: any) {
      if (err?.message === 'UNAUTHORIZED') {
        throw err;
      }
      console.warn('[fetchOrderById Error]', err);
      throw err;
    }
  }, [customer?.id, customer?.telegram_user_id, customer?.telegramId, customer?.phone, telegramUser?.id]);

  const updateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus, noteUz?: string, noteRu?: string) => {
      orderService.updateStatus(orderId, status, noteUz, noteRu);
      setOrders(orderService.getAllOrders());
    },
    []
  );

  const reorder = useCallback(
    (orderId: string) => {
      openReorderModal(orderId);
    },
    [openReorderModal]
  );

  const refreshOrders = useCallback(async (): Promise<Order[]> => {
    const custId = customer.id;
    const tgId = customer.telegram_user_id || customer.telegramId;
    if (!custId || custId === 'guest-local') {
      if (tgId) {
        const res = await orderService.fetchOrdersFromServer(undefined, tgId);
        if (res && res.length > 0) setOrders(res);
        return res || [];
      }
      return [];
    }
    const res = await orderService.fetchOrdersFromServer(custId, tgId);
    if (res && res.length > 0) {
      setOrders(res);
      return res;
    }
    const local = orderService.getCustomerOrders(custId, tgId);
    if (local.length > 0) setOrders(local);
    return local;
  }, [customer.id, customer.telegram_user_id, customer.telegramId]);

  // Product & Category Management
  const getProductById = useCallback((id: string) => {
    return productService.getProductById(id);
  }, []);

  const getCategoryById = useCallback((id: string) => {
    return categoryService.getCategoryById(id);
  }, []);

  const addProduct = useCallback(
    async (prodData: Partial<Product>) => {
      const created = await productService.createProductAsync({
        category_id: prodData.category_id || prodData.categoryId || 'cat-non',
        name_uz: prodData.name_uz || prodData.nameUz || '',
        name_ru: prodData.name_ru || prodData.nameRu,
        description_uz: prodData.description_uz || prodData.descriptionUz,
        description_ru: prodData.description_ru || prodData.descriptionRu,
        image:
          prodData.image ||
          'https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&auto=format&fit=crop&q=80',
        price: prodData.price || 10000,
        old_price: prodData.old_price || prodData.oldPrice,
        cost_price: prodData.cost_price || prodData.costPrice,
        unit: prodData.unit || 'dona',
        stock_quantity: prodData.stock_quantity || prodData.stockQuantity || 100,
        is_available: prodData.is_available !== undefined ? prodData.is_available : true,
        is_popular: !!prodData.is_popular,
        is_featured: !!prodData.is_featured,
        sku: prodData.sku,
        barcode: prodData.barcode,
      });
      const fresh = await productService.fetchProductsFromServer();
      setProducts(fresh);
      showToast(language === 'uz' ? 'Yangi mahsulot qo‘shildi' : 'Новый товар добавлен', 'success');
      return created;
    },
    [language, showToast]
  );

  const addCategory = useCallback(
    (catData: Partial<Category>) => {
      categoryService.createCategory({
        name_uz: catData.name_uz || catData.nameUz || '',
        name_ru: catData.name_ru || catData.nameRu,
        icon: catData.icon || '📦',
        image: catData.image,
        sort_order: catData.sort_order || catData.order,
      });
      setCategories(categoryService.getAllCategories());
      showToast(language === 'uz' ? 'Yangi bo‘lim yaratildi' : 'Новая категория создана', 'success');
    },
    [language, showToast]
  );

  const updateProduct = useCallback(async (id: string, updates: Partial<Product>) => {
    productService.updateProduct(id, updates);
    const fresh = await productService.fetchProductsFromServer();
    setProducts(fresh);
  }, []);

  const deleteProduct = useCallback(async (id: string) => {
    productService.deleteProduct(id);
    const fresh = await productService.fetchProductsFromServer();
    setProducts(fresh);
  }, []);

  const archiveProduct = useCallback(async (id: string, reason?: string) => {
    productService.archiveProduct(id, reason);
    const fresh = await productService.fetchProductsFromServer();
    setProducts(fresh);
  }, []);

  const restoreProduct = useCallback(async (id: string) => {
    productService.restoreProduct(id);
    const fresh = await productService.fetchProductsFromServer();
    setProducts(fresh);
  }, []);

  const setProductVisibility = useCallback(async (id: string, visibility: 'VISIBLE' | 'HIDDEN') => {
    productService.setCustomerVisibility(id, visibility);
    const fresh = await productService.fetchProductsFromServer();
    setProducts(fresh);
  }, []);

  // Search History
  const addRecentSearch = useCallback((q: string) => {
    if (!q.trim()) return;
    setRecentSearches((prev) => {
      const filtered = prev.filter((item) => item.toLowerCase() !== q.toLowerCase());
      return [q.trim(), ...filtered].slice(0, 8);
    });
  }, []);

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
  }, []);

  const openTelegramBot = useCallback(() => {
    telegramService.openBotChat();
  }, []);

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        t,
        formatMoney,
        currentScreen,
        screenParams,
        navigate,
        replaceCurrentParams,
        goBack,
        canGoBack,
        navigationStackLength,
        registerBackHandler,
        registerScrollContainer,
        categories,
        products,
        selectedCategoryId,
        setSelectedCategoryId,
        getProductById,
        getCategoryById,
        addProduct,
        addCategory,
        updateProduct,
        deleteProduct,
        archiveProduct,
        restoreProduct,
        setProductVisibility,
        detailProduct,
        activeProductModal: detailProduct,
        openProductDetails,
        closeProductDetails,
        cart,
        addToCart,
        addBundleToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        getItemQuantity,
        cartItemsCount,
        subtotal,
        deliveryFee,
        total,
        freeDeliveryThreshold,
        isFreeDelivery,
        amountNeededForFreeDelivery,
        loyaltyBalance,
        redeemedPoints,
        applyLoyaltyPoints,
        clearLoyaltyPoints,
        loyaltyTransactions,
        refreshLoyaltyAndBonuses,
        bonuses,
        activeBonuses,
        selectedBonusId,
        appliedBonus,
        bonusDiscount,
        selectBonus,
        isBonusCenterOpen,
        setIsBonusCenterOpen,
        bonusCenterInitialTab,
        openBonusCenter,
        isNotificationCenterOpen,
        setIsNotificationCenterOpen,
        isNotificationSettingsOpen,
        setIsNotificationSettingsOpen,
        unreadNotificationsCount,
        favoriteIds,
        toggleFavorite,
        isFavorite,
        favoritesCount,
        addAllFavoritesToCart,
        customer,
        updateCustomer,
        deleteCustomerAccount,
        addresses,
        selectedAddressId,
        selectedAddress,
        setSelectedAddressId,
        refreshAddresses,
        addAddress,
        updateAddress,
        deleteAddress,
        restoreAddress,
        appliedPromo,
        promoDiscount,
        applyPromoCode,
        removePromoCode,
        orders,
        createOrder,
        getOrderById,
        fetchOrderById,
        updateOrderStatus,
        reorder,
        repeatOrder: reorder,
        refreshOrders,
        openReorderModal,
        closeReorderModal,
        reorderModalOrderId,
        isReorderModalOpen,
        refreshCart,
        purchasedProductStats,
        searchQuery,
        setSearchQuery,
        recentSearches,
        addRecentSearch,
        clearRecentSearches,
        toast,
        showToast,
        telegramUser,
        isTelegramMode,
        setIsTelegramMode,
        openTelegramBot,
        theme,
        toggleTheme,
        isAdminOpen,
        setIsAdminOpen,
        userRole,
        setUserRole,
        adminUser,
        setAdminUser,
        isCashier,
        isAdminRole,
        isSuperAdmin,
        isCourier,
        courierProfile,
        setCourierProfile,
        appMode,
        setAppMode,
        viewAsCustomer,
        setViewAsCustomer,
        refreshUserRoleAndProfile,
        lifecyclePhase,
        lifecycleError,
        isRoleResolved,
        retryLifecycle,
        continueAsGuest,
        logoutCustomer,
        banners,
        activeBranchId,
        setActiveBranchId,
        refreshBanners,
        cashbackRate,
      }}
    >
      {children}
      <ReorderModal
        orderId={reorderModalOrderId}
        isOpen={isReorderModalOpen}
        onClose={closeReorderModal}
      />
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
