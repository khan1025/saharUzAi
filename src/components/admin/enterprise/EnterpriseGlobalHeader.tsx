import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Bell,
  Bot,
  Menu,
  X,
  Package,
  ShoppingCart,
  Users,
  Crown,
  FileText,
  CreditCard,
  Building2,
  RefreshCw,
  Clock,
  Sparkles,
  ChevronRight,
  Sun,
  Moon,
} from 'lucide-react';
import { AdminUser, Branch, Product, Order, Customer } from '../../../types';
import { formatTashkentDateTime } from '../../../utils/tashkentDate';

export interface EnterpriseGlobalHeaderProps {
  adminUser: AdminUser | null;
  isSuperAdmin: boolean;
  branches?: Branch[];
  selectedBranchId?: string;
  onSelectBranchId?: (branchId: string) => void;
  unreadNotificationsCount?: number;
  onOpenNotifications: () => void;
  onOpenMessages?: () => void;
  onOpenJarvis?: () => void;
  onOpenMobileMenu: () => void;
  onOpenHub?: () => void;
  onSelectSearchResult: (type: string, item: any) => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onNavigateToProfile: () => void;
}

export const EnterpriseGlobalHeader: React.FC<EnterpriseGlobalHeaderProps> = ({
  adminUser,
  isSuperAdmin,
  branches = [],
  selectedBranchId = 'ALL',
  onSelectBranchId,
  unreadNotificationsCount = 0,
  onOpenNotifications,
  onOpenMessages,
  onOpenJarvis,
  onOpenMobileMenu,
  onOpenHub,
  onSelectSearchResult,
  theme = 'light',
  onToggleTheme,
  onNavigateToProfile,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [results, setResults] = useState<{
    products: Product[];
    orders: Order[];
    customers: Customer[];
    admins: AdminUser[];
    categories: any[];
    sales: any[];
    inbounds: any[];
    suppliers: any[];
  }>({
    products: [],
    orders: [],
    customers: [],
    admins: [],
    categories: [],
    sales: [],
    inbounds: [],
    suppliers: [],
  });

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  // Tashkent live clock
  const [tashkentTime, setTashkentTime] = useState(() => formatTashkentDateTime(new Date()));
  useEffect(() => {
    const timer = setInterval(() => {
      setTashkentTime(formatTashkentDateTime(new Date()));
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setShowResults(true);
      }
      if (e.key === 'Escape') {
        setShowResults(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setShowResults(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced search query
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setResults({
        products: [],
        orders: [],
        customers: [],
        admins: [],
        categories: [],
        sales: [],
        inbounds: [],
        suppliers: [],
      });
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/universal-search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.results) {
            setResults(data.results);
          }
        }
      } catch (err) {
        console.warn('[Universal Search Warning]', err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timeout);
  }, [searchQuery]);

  const totalResultsCount =
    results.products.length +
    results.orders.length +
    results.customers.length +
    results.admins.length +
    results.sales.length +
    (results.inbounds?.length || 0) +
    (results.suppliers?.length || 0);

  return (
    <header className="bg-linear-to-r from-[#990000] via-[#B30000] to-[#800000] text-white pt-safe pb-3 px-3 sm:px-6 shadow-xl sticky top-0 z-40 transition-colors w-full max-w-full box-border">
      <div className="max-w-7xl mx-auto space-y-2.5 w-full min-w-0">
        {/* Row 1: Brand Logo, Slogan, and Header Actions */}
        <div className="flex items-center justify-between gap-2.5">
          {/* Brand & Slogan */}
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Sahar.uz Official Red Flower Logo matching Reference */}
            <div className="w-10 h-10 rounded-2xl bg-white flex items-center justify-center p-1.5 shadow-lg border border-red-200/40 shrink-0">
              <svg viewBox="0 0 100 100" className="w-full h-full text-red-600 fill-current">
                <path d="M50 16 C43 16 36 22 36 30 C36 38 43 45 50 45 C57 45 64 38 64 30 C64 22 57 16 50 16 Z" />
                <path d="M16 50 C16 43 22 36 30 36 C38 36 45 43 45 50 C45 57 38 64 30 64 C22 64 16 57 16 50 Z" />
                <path d="M50 84 C43 84 36 78 36 70 C36 62 43 55 50 55 C57 55 64 62 64 70 C64 78 57 84 50 84 Z" />
                <path d="M84 50 C84 43 78 36 70 36 C62 36 55 43 55 50 C55 57 62 64 70 64 C78 64 84 57 84 50 Z" />
                <circle cx="50" cy="50" r="10" fill="#DC2626" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-heading font-black text-base sm:text-lg tracking-tight text-white drop-shadow-xs">
                  Sahar.uz
                </h1>
                <span className="hidden sm:inline-block px-1.5 py-0.2 rounded-full text-[9px] font-black uppercase bg-white/20 text-white border border-white/30">
                  {isSuperAdmin ? 'Super Admin' : 'Admin'}
                </span>
              </div>
              <p className="text-[10px] sm:text-xs text-red-100 font-medium truncate">
                Sifatli mahsulotlar — har doim!
              </p>
            </div>
          </div>

          {/* Action Icons matching Reference Screenshot */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {branches.length > 0 && onSelectBranchId && (
              <div className="hidden md:flex items-center gap-1.5 bg-white/15 border border-white/25 rounded-xl px-2 py-1">
                <Building2 className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                <select
                  value={selectedBranchId}
                  onChange={(e) => onSelectBranchId(e.target.value)}
                  className="bg-transparent text-[11px] font-bold text-white focus:outline-none cursor-pointer max-w-[160px]"
                  title="Faol filial konteksti"
                >
                  {isSuperAdmin && (
                    <option value="ALL" className="text-slate-900">
                      Barcha filiallar (Global)
                    </option>
                  )}
                  {branches.map((b) => (
                    <option key={b.id} value={b.id} className="text-slate-900">
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Notification Bell with Badge */}
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative p-2 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-white transition-all cursor-pointer border border-white/20"
              title={unreadNotificationsCount > 0 ? `Bildirishnomalar (${unreadNotificationsCount})` : 'Bildirishnomalar'}
            >
              <Bell className="w-4.5 h-4.5" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1 min-w-[17px] h-[17px] rounded-full bg-red-500 text-white font-black text-[10px] flex items-center justify-center border-2 border-red-700 shadow-sm animate-pulse">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            {/* JARVIS AI Assistant (Replacing old chat icon) */}
            <button
              type="button"
              onClick={() => {
                if (typeof onOpenJarvis === 'function') onOpenJarvis();
                else if (typeof onOpenMessages === 'function') onOpenMessages();
              }}
              className="relative p-2 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 active:scale-95 text-white transition-all cursor-pointer border border-cyan-300/40 shadow-[0_0_12px_rgba(6,182,212,0.4)] group"
              title="JARVIS AI Shaxsiy Yordamchi"
            >
              <Bot className="w-4.5 h-4.5 stroke-[2.2] group-hover:scale-110 transition-transform text-white" />
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-cyan-300 ring-2 ring-red-700 animate-pulse" />
            </button>

            {/* Admin Avatar in Suit with Crown Badge */}
            <button
              type="button"
              onClick={onNavigateToProfile}
              className="relative p-0.5 rounded-full border-2 border-white/60 hover:border-amber-300 transition-all cursor-pointer group shrink-0 active:scale-95"
              title="Admin Profili"
            >
              <div className="w-8 h-8 rounded-full overflow-hidden bg-slate-900 border border-white/40 shadow-inner">
                <svg viewBox="0 0 100 100" className="w-full h-full object-cover">
                  <defs>
                    <linearGradient id="headerSkin" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#FBD3B6" />
                      <stop offset="100%" stopColor="#E2A980" />
                    </linearGradient>
                    <linearGradient id="headerSuit" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1E293B" />
                      <stop offset="100%" stopColor="#0F172A" />
                    </linearGradient>
                  </defs>
                  <rect width="100" height="100" fill="#E2E8F0" />
                  <path d="M15 100 C15 70 30 65 50 65 C70 65 85 70 85 100 Z" fill="url(#headerSuit)" />
                  <path d="M40 65 L50 82 L60 65 Z" fill="#FFFFFF" />
                  <path d="M47 70 L53 70 L52 95 L50 98 L48 95 Z" fill="#0284C7" />
                  <path d="M43 50 L57 50 L55 68 L45 68 Z" fill="url(#headerSkin)" />
                  <ellipse cx="50" cy="42" rx="18" ry="22" fill="url(#headerSkin)" />
                  <path d="M30 38 C30 22 42 16 55 16 C68 16 71 25 71 35 C68 28 62 26 50 26 C38 26 33 32 30 38 Z" fill="#1C1917" />
                  <circle cx="43" cy="40" r="2.2" fill="#1C1917" />
                  <circle cx="57" cy="40" r="2.2" fill="#1C1917" />
                  <path d="M45 53 Q50 56 55 53" stroke="#994D33" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                </svg>
              </div>
              <span className="absolute -top-1 -right-1 text-[12px] drop-shadow-md">
                👑
              </span>
            </button>

            {/* Hamburger Menu Button -> Opens Admin Engine Hub (Requirement 8) */}
            <button
              type="button"
              onClick={() => {
                if (onOpenHub) onOpenHub();
                else onOpenMobileMenu();
              }}
              className="p-2 rounded-xl bg-white/20 hover:bg-white/30 text-white transition-all cursor-pointer border border-white/20"
              title="Admin Engine Hub (Barcha bo‘limlar)"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Row 2: Universal Search Bar */}
        <div ref={searchContainerRef} className="relative z-30">
          <div className="relative flex items-center bg-white rounded-2xl shadow-lg border border-red-200/50 focus-within:ring-2 focus-within:ring-amber-300 transition-all">
            <div className="pl-3.5 pr-2 text-slate-400 shrink-0">
              <Search className="w-4.5 h-4.5 stroke-[2.2]" />
            </div>
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowResults(true);
              }}
              onFocus={() => setShowResults(true)}
              placeholder="Mahsulot, mijoz, buyurtma, nakladnoy... qidiring"
              className="w-full py-2.5 sm:py-3 pr-16 text-xs sm:text-sm font-semibold bg-transparent focus:outline-none text-slate-900 placeholder:text-slate-400"
            />
            {/* Ctrl+K badge / Clear button */}
            <div className="absolute right-3 flex items-center gap-1.5">
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setShowResults(false);
                  }}
                  className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-mono font-bold text-slate-500 shadow-2xs">
                  Ctrl K
                </span>
              )}
              {isSearching && <RefreshCw className="w-3.5 h-3.5 animate-spin text-red-500" />}
            </div>
          </div>

          {/* Universal Search Results Dropdown Panel */}
          {showResults && searchQuery.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-3xl p-4 border border-slate-200 shadow-2xl max-h-[75vh] overflow-y-auto z-50 space-y-3.5 text-slate-900 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 text-xs">
                <span className="font-bold text-slate-600">
                  «<span className="text-red-600 font-extrabold">{searchQuery}</span>» bo‘yicha topildi:
                </span>
                <button
                  type="button"
                  onClick={() => setShowResults(false)}
                  className="text-xs font-bold text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  Yopish (Esc)
                </button>
              </div>

              {totalResultsCount === 0 && !isSearching && (
                <div className="py-8 text-center text-xs text-slate-500">
                  Hech qanday ma’lumot topilmadi. Qidiruv so‘zini o‘zgartirib ko‘ring.
                </div>
              )}

              {/* 1. Products */}
              {results.products.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-slate-400 tracking-wider">
                    <Package className="w-3.5 h-3.5 text-red-600" />
                    <span>Mahsulotlar ({results.products.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {results.products.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => {
                          onSelectSearchResult('product', p);
                          setShowResults(false);
                        }}
                        className="p-2.5 bg-slate-50 hover:bg-red-50/60 rounded-xl border border-slate-200/80 flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {p.name_uz || (p as any).name || p.id}
                          </p>
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono mt-0.5">
                            <span>{(p.price || 0).toLocaleString()} so‘m</span>
                            {p.barcode && <span>• {p.barcode}</span>}
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 bg-white border border-slate-200 rounded-md text-slate-700 shrink-0">
                          {p.stock_quantity ?? (p as any).stockQuantity ?? 0} {p.unit || 'dona'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. Orders */}
              {results.orders.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-slate-400 tracking-wider">
                    <ShoppingCart className="w-3.5 h-3.5 text-orange-600" />
                    <span>Buyurtmalar ({results.orders.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {results.orders.map((o) => (
                      <div
                        key={o.id}
                        onClick={() => {
                          onSelectSearchResult('order', o);
                          setShowResults(false);
                        }}
                        className="p-2.5 bg-amber-50/50 hover:bg-amber-100/60 rounded-xl border border-amber-200/70 flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-bold text-slate-900">
                            Buyurtma #{o.order_number || (o as any).orderNumber || o.id.slice(-5)}
                          </p>
                          <p className="text-[10px] text-slate-600 truncate mt-0.5">
                            {o.customer_name || (o as any).customerName || 'Mijoz'} • {o.customer_phone || (o as any).customerPhone}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xs font-black text-slate-900">
                            {(o.total || 0).toLocaleString()} so‘m
                          </span>
                          <span className="block text-[9px] font-bold text-amber-700">{o.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Nakladnoy & Inbound receipts */}
              {results.inbounds && results.inbounds.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-slate-400 tracking-wider">
                    <FileText className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Nakladnoylari (Kirim) ({results.inbounds.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {results.inbounds.map((inb) => (
                      <div
                        key={inb.id}
                        onClick={() => {
                          onSelectSearchResult('inbound', inb);
                          setShowResults(false);
                        }}
                        className="p-2.5 bg-emerald-50/50 hover:bg-emerald-100/60 rounded-xl border border-emerald-200/70 flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-bold text-emerald-950 truncate">
                            {inb.supplier || 'Ta’minotchi'}
                          </p>
                          <p className="text-[10px] text-emerald-700 font-mono mt-0.5">
                            Hujjat: {inb.invoiceNumber || inb.receiptNumber} • {inb.arrivalDate || inb.date}
                          </p>
                        </div>
                        <span className="text-[10px] font-bold bg-white text-emerald-800 px-2 py-0.5 rounded-md border border-emerald-200 shrink-0">
                          {inb.items?.length || 0} tovar
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Customers */}
              {results.customers.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-slate-400 tracking-wider">
                    <Users className="w-3.5 h-3.5 text-teal-600" />
                    <span>Mijozlar ({results.customers.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {results.customers.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => {
                          onSelectSearchResult('customer', c);
                          setShowResults(false);
                        }}
                        className="p-2.5 bg-teal-50/50 hover:bg-teal-100/60 rounded-xl border border-teal-200/70 flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-bold text-teal-950">{c.name || 'Mijoz'}</p>
                          <p className="text-[10px] text-teal-700 font-mono mt-0.5">{c.phone}</p>
                        </div>
                        {c.telegramUsername && (
                          <span className="text-[10px] font-bold text-teal-800 bg-white px-2 py-0.5 rounded-md border border-teal-200 shrink-0">
                            @{c.telegramUsername}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 5. Ta'minotchilar (Suppliers) */}
              {results.suppliers && results.suppliers.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-slate-400 tracking-wider">
                    <Building2 className="w-3.5 h-3.5 text-blue-600" />
                    <span>Yetkazib beruvchilar ({results.suppliers.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {results.suppliers.map((s) => (
                      <div
                        key={s.id}
                        onClick={() => {
                          onSelectSearchResult('supplier', s);
                          setShowResults(false);
                        }}
                        className="p-2.5 bg-blue-50/50 hover:bg-blue-100/60 rounded-xl border border-blue-200/70 flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-bold text-blue-950">{s.name}</p>
                          <p className="text-[10px] text-blue-700 font-mono mt-0.5">
                            INN: {s.inn || 'Mavjud emas'} • {s.phone || 'Tel kiritilmagan'}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-blue-400 shrink-0" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 6. Admins */}
              {results.admins.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-slate-400 tracking-wider">
                    <Crown className="w-3.5 h-3.5 text-amber-600" />
                    <span>Adminlar ({results.admins.length})</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {results.admins.map((a) => (
                      <div
                        key={a.id}
                        onClick={() => {
                          onSelectSearchResult('admin', a);
                          setShowResults(false);
                        }}
                        className="p-2.5 bg-amber-50/50 hover:bg-amber-100/60 rounded-xl border border-amber-200/70 flex items-center justify-between cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-amber-950">{a.name}</p>
                          <p className="text-[10px] text-amber-700 mt-0.5">
                            {a.role} • {a.phone}
                          </p>
                        </div>
                        <span className="text-[10px] font-bold bg-white text-amber-800 px-2 py-0.5 rounded-md border border-amber-200">
                          {a.status || 'Faol'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
