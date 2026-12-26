import React, { useState } from 'react';
import {
  Crown,
  Building2,
  ChevronDown,
  Sun,
  Calendar,
  Scan,
  Edit2,
  Upload,
  Check,
  X,
  Sparkles,
  Camera,
  Image as ImageIcon,
} from 'lucide-react';
import { AdminUser } from '../../../types';
import { db } from '../../../services/database';
import { getTashkentDateString } from '../../../utils/tashkentDate';

export interface EnterpriseHeroBannerProps {
  adminUser: AdminUser | null;
  isSuperAdmin: boolean;
  selectedBranch: string;
  onSelectBranch: (branch: string) => void;
  onOpenQuickScan: () => void;
  onOpenEditProfile: () => void;
  customBannerImage?: string;
  customQuote?: string;
  onUpdateBanner?: (image: string, quote: string) => Promise<boolean>;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const EnterpriseHeroBanner: React.FC<EnterpriseHeroBannerProps> = ({
  adminUser,
  isSuperAdmin,
  selectedBranch,
  onSelectBranch,
  onOpenQuickScan,
  onOpenEditProfile,
  customBannerImage,
  customQuote,
  onUpdateBanner,
  showToast,
}) => {
  const [showBranchDropdown, setShowBranchDropdown] = useState(false);
  const [showBannerModal, setShowBannerModal] = useState(false);
  const [bannerPreview, setBannerPreview] = useState<string | null>(customBannerImage || null);
  const [bannerQuote, setBannerQuote] = useState(customQuote || '“Sifatli mahsulotlar — har doim!”');
  const [isSavingBanner, setIsSavingBanner] = useState(false);

  const dynamicBranches = db.getBranches();
  const branches = [
    { id: 'ALL', name: 'Barcha filiallar' },
    ...dynamicBranches.map((b) => ({ id: b.id, name: b.name })),
  ];

  // Dynamic Uzbek Date formatting
  const todayDateObj = new Date();
  const dayNamesUz = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
  const monthNamesUz = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];
  const formattedDayStr = `${todayDateObj.getDate()} ${monthNamesUz[todayDateObj.getMonth()]}, ${todayDateObj.getFullYear()}`;
  const dayOfWeekStr = dayNamesUz[todayDateObj.getDay()];

  // Handle banner image upload
  const handleBannerFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast?.('Faqat rasm faylini tanlang', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast?.('Rasm hajmi 8 MB dan oshmasligi kerak', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setBannerPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveBanner = async () => {
    if (!onUpdateBanner) return;
    setIsSavingBanner(true);
    try {
      const ok = await onUpdateBanner(bannerPreview || '', bannerQuote);
      if (ok) {
        showToast?.('Banner muvaffaqiyatli saqlandi!', 'success');
        setShowBannerModal(false);
      } else {
        showToast?.('Bannerni saqlashda xatolik yuz berdi', 'error');
      }
    } finally {
      setIsSavingBanner(false);
    }
  };

  const displayName = adminUser?.name || 'Super Admin';
  const displayQuote = customQuote || '“Sifatli mahsulotlar — har doim!”';

  return (
    <div className="space-y-3">
      {/* 1. Main Hero Card */}
      <div className="relative rounded-3xl overflow-hidden shadow-2xl border border-red-900/30 bg-linear-to-r from-[#590000] via-[#850D0D] to-[#360000] text-white p-5 sm:p-7 min-h-[220px] flex flex-col justify-between">
        {/* Background Store Facade: Either Custom Uploaded Image or Styled Facade Silhouette */}
        {customBannerImage ? (
          <div
            className="absolute inset-0 bg-cover bg-center opacity-40 mix-blend-luminosity pointer-events-none"
            style={{ backgroundImage: `url(${customBannerImage})` }}
          />
        ) : (
          /* SVG / CSS Night Supermarket Store Facade matching the reference */
          <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-45">
            <svg
              className="absolute right-0 bottom-0 w-full md:w-[65%] h-full object-cover"
              viewBox="0 0 700 350"
              preserveAspectRatio="xMidYMid slice"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0B1021" />
                  <stop offset="70%" stopColor="#3A1018" />
                  <stop offset="100%" stopColor="#66101F" />
                </linearGradient>
                <linearGradient id="glowSign" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#FF2E4C" />
                  <stop offset="100%" stopColor="#FF6B4A" />
                </linearGradient>
                <linearGradient id="windowGlow" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFE082" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#FFA000" stopOpacity="0.95" />
                </linearGradient>
              </defs>

              {/* Sky & ambient glow */}
              <rect width="700" height="350" fill="url(#skyGrad)" />
              <circle cx="500" cy="180" r="140" fill="#FF1A3C" opacity="0.3" filter="blur(50px)" />
              <circle cx="550" cy="200" r="120" fill="#FFAA00" opacity="0.25" filter="blur(60px)" />

              {/* Supermarket Building Architecture */}
              <rect x="250" y="110" width="440" height="150" rx="6" fill="#1C2133" />
              <rect x="250" y="96" width="440" height="24" rx="3" fill="#B31226" />
              {/* Roof cornice */}
              <rect x="245" y="90" width="450" height="8" rx="2" fill="#880C1B" />

              {/* Glowing Sahar.uz Signboard */}
              <rect x="420" y="120" width="220" height="42" rx="8" fill="#D31027" stroke="#FF4D61" strokeWidth="2" filter="drop-shadow(0 0 16px #FF2E4C)" />
              <text x="445" y="148" fontFamily="Arial, sans-serif" fontWeight="900" fontSize="22" fill="#FFFFFF" letterSpacing="1">
                🌸 Sahar.uz
              </text>

              {/* Floor-to-ceiling glass display windows with warm glowing grocery aisles inside */}
              <g opacity="0.95">
                <rect x="270" y="175" width="80" height="85" rx="3" fill="url(#windowGlow)" stroke="#333C57" strokeWidth="2" />
                <rect x="360" y="175" width="80" height="85" rx="3" fill="url(#windowGlow)" stroke="#333C57" strokeWidth="2" />
                <rect x="450" y="175" width="80" height="85" rx="3" fill="url(#windowGlow)" stroke="#333C57" strokeWidth="2" />
                <rect x="540" y="175" width="130" height="85" rx="3" fill="url(#windowGlow)" stroke="#333C57" strokeWidth="2" />
                {/* Store Entrance Sliding Glass Doors */}
                <rect x="540" y="180" width="60" height="80" fill="#FFF9C4" opacity="0.7" />
                <rect x="605" y="180" width="60" height="80" fill="#FFF9C4" opacity="0.7" />
              </g>

              {/* Parking lot asphalt ground */}
              <rect x="0" y="260" width="700" height="90" fill="#0A0E17" />
              <line x1="200" y1="260" x2="700" y2="260" stroke="#FF5252" strokeWidth="2" opacity="0.4" />

              {/* Parked cars in front of the store with reflections */}
              <g transform="translate(320, 270)" opacity="0.85">
                <path d="M10 22 L25 8 L65 8 L80 22 L85 28 L5 28 Z" fill="#263238" />
                <rect x="8" y="24" width="74" height="14" rx="4" fill="#37474F" />
                <circle cx="22" cy="38" r="8" fill="#111" />
                <circle cx="68" cy="38" r="8" fill="#111" />
                <circle cx="22" cy="38" r="4" fill="#90A4AE" />
                <circle cx="68" cy="38" r="4" fill="#90A4AE" />
                {/* Tail lights reflection */}
                <ellipse cx="8" cy="27" rx="3" ry="2" fill="#FF1744" opacity="0.8" />
                <ellipse cx="8" cy="45" rx="8" ry="2" fill="#FF1744" opacity="0.25" />
              </g>

              <g transform="translate(450, 275)" opacity="0.85">
                <path d="M8 20 L22 6 L60 6 L75 20 L80 26 L4 26 Z" fill="#151A24" />
                <rect x="6" y="22" width="70" height="14" rx="4" fill="#1E2638" />
                <circle cx="20" cy="36" r="8" fill="#111" />
                <circle cx="64" cy="36" r="8" fill="#111" />
                <circle cx="20" cy="36" r="4" fill="#B0BEC5" />
                <circle cx="64" cy="36" r="4" fill="#B0BEC5" />
                {/* Headlights reflection */}
                <ellipse cx="80" cy="25" rx="3" ry="2" fill="#FFF59D" opacity="0.85" />
                <ellipse cx="80" cy="42" rx="14" ry="3" fill="#FFF59D" opacity="0.25" />
              </g>
            </svg>
          </div>
        )}

        {/* Dark subtle gradient overlay to guarantee text legibility */}
        <div className="absolute inset-0 bg-linear-to-r from-black/75 via-black/40 to-transparent pointer-events-none" />

        {/* Content Container */}
        <div className="relative z-10 space-y-4">
          {/* Top Row: Avatar & Greeting */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {/* Profile Avatar with white border and Crown Badge matching Reference */}
              <div className="relative shrink-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-3 border-white/95 shadow-2xl overflow-hidden bg-slate-900 flex items-center justify-center">
                  <svg viewBox="0 0 100 100" className="w-full h-full object-cover">
                    <defs>
                      <linearGradient id="bannerSkin" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#FBD3B6" />
                        <stop offset="100%" stopColor="#E2A980" />
                      </linearGradient>
                      <linearGradient id="bannerSuit" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#1E293B" />
                        <stop offset="100%" stopColor="#0F172A" />
                      </linearGradient>
                    </defs>
                    <rect width="100" height="100" fill="#E2E8F0" />
                    <path d="M15 100 C15 70 30 65 50 65 C70 65 85 70 85 100 Z" fill="url(#bannerSuit)" />
                    <path d="M40 65 L50 82 L60 65 Z" fill="#FFFFFF" />
                    <path d="M47 70 L53 70 L52 95 L50 98 L48 95 Z" fill="#0284C7" />
                    <path d="M43 50 L57 50 L55 68 L45 68 Z" fill="url(#bannerSkin)" />
                    <ellipse cx="50" cy="42" rx="18" ry="22" fill="url(#bannerSkin)" />
                    <path d="M30 38 C30 22 42 16 55 16 C68 16 71 25 71 35 C68 28 62 26 50 26 C38 26 33 32 30 38 Z" fill="#1C1917" />
                    <circle cx="43" cy="40" r="2.2" fill="#1C1917" />
                    <circle cx="57" cy="40" r="2.2" fill="#1C1917" />
                    <path d="M45 53 Q50 56 55 53" stroke="#994D33" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                  </svg>
                </div>
                <span className="absolute -bottom-1 -right-1 text-base drop-shadow-md">
                  👑
                </span>
              </div>

              {/* Greeting Titles */}
              <div className="min-w-0">
                <h2 className="font-heading font-black text-base sm:text-2xl text-white tracking-tight flex items-center gap-1.5 flex-wrap">
                  <span>Xush kelibsiz, {displayName}!</span>
                  <span className="animate-bounce">👋</span>
                </h2>
                <p className="text-[11px] sm:text-sm text-red-100 font-medium mt-0.5 drop-shadow-xs">
                  Bugun ham Sahar.uz bilan savdoni oshiramiz!
                </p>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 mt-1 rounded-lg bg-black/35 backdrop-blur-xs border border-white/15 text-[10px] sm:text-[11px] text-amber-200 font-semibold italic">
                  <span className="text-red-400 font-serif font-black">“</span>
                  <span>{displayQuote.replace(/^["“]+|["”]+$/g, '')}</span>
                  <span className="text-red-400 font-serif font-black">”</span>
                </div>
              </div>
            </div>

            {/* Banner Customize Button (for Super Admin) */}
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setShowBannerModal(true)}
                className="p-2 rounded-xl bg-black/40 hover:bg-black/60 text-white/80 hover:text-white transition-all border border-white/20 cursor-pointer shadow-md shrink-0"
                title="Bannerni sozlash"
              >
                <Edit2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Row of 4 Status Pills */}
          <div className="flex items-center gap-2 flex-wrap pt-1">
            {/* 1. Super Admin Badge */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-slate-900 font-heading font-black text-xs shadow-md">
              <span className="text-amber-500">👑</span>
              <span>{isSuperAdmin ? 'Super Admin' : 'Admin'}</span>
            </div>

            {/* 2. Branch Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowBranchDropdown(!showBranchDropdown)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-slate-900 font-bold text-xs shadow-md hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 text-red-600" />
                <span>
                  {branches.find((b) => b.id === selectedBranch)?.name || selectedBranch || 'Barcha filiallar'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>

              {showBranchDropdown && (
                <div className="absolute left-0 top-full mt-1.5 bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 p-1.5 z-50 min-w-[200px] space-y-0.5 animate-in fade-in zoom-in-95 duration-100">
                  {branches.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        onSelectBranch(b.id);
                        setShowBranchDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        selectedBranch === b.id
                          ? 'bg-red-50 text-red-600'
                          : 'hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 3. Online Status */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-slate-900 font-bold text-xs shadow-md">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Onlayn</span>
            </div>

            {/* 4. Experience / Tenure */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-slate-900 font-bold text-xs shadow-md">
              <span className="text-slate-500">👤</span>
              <span>2 yil 4 oy</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Weather, Date, and Quick Scan Bar (3 Columns matching Reference Screenshot) */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
        {/* Weather Card */}
        <div className="px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-linear-to-r from-[#0F172A] to-[#1E293B] text-white border border-slate-700/60 shadow-sm flex items-center gap-2 sm:gap-3">
          <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
            {/* Glowing Golden Sun */}
            <svg viewBox="0 0 24 24" className="w-5 h-5 fill-amber-400 text-amber-400">
              <circle cx="12" cy="12" r="5" />
              <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1 sm:gap-2">
              <span className="text-[10px] sm:text-xs text-slate-400 font-medium truncate">Chirchiq</span>
              <span className="text-xs sm:text-sm font-heading font-black text-white">28°C</span>
            </div>
            <p className="text-[9px] sm:text-[10px] text-amber-300 font-semibold truncate">Ochiq havo</p>
          </div>
        </div>

        {/* Date Card */}
        <div className="px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-white text-slate-800 border border-slate-200/90 shadow-2xs flex items-center gap-2 sm:gap-3">
          <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] sm:text-sm font-heading font-black text-slate-900 block leading-tight truncate">
              {formattedDayStr}
            </span>
            <span className="text-[9px] sm:text-[10px] text-slate-500 font-bold uppercase tracking-wider truncate block">
              {dayOfWeekStr}
            </span>
          </div>
        </div>

        {/* Tezkor skanerlash Card */}
        <button
          type="button"
          onClick={onOpenQuickScan}
          className="px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-linear-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white shadow-md shadow-red-600/30 border border-red-500 flex items-center justify-between transition-all cursor-pointer group active:scale-98"
        >
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/20 text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Scan className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
            <span className="text-[10px] sm:text-xs font-heading font-black tracking-tight leading-tight text-left">
              Tezkor<br className="sm:hidden" /> skanerlash
            </span>
          </div>
          <span className="text-white/90 group-hover:translate-x-1 transition-transform font-black text-xs sm:text-sm shrink-0">
            ➔
          </span>
        </button>
      </div>

      {/* 3. Super Admin Banner Customize Modal */}
      {showBannerModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-red-100 text-red-600 flex items-center justify-center font-bold">
                  <ImageIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-sm text-slate-900">
                    Hero Bannerni sozlash
                  </h3>
                  <p className="text-[10px] text-slate-500">
                    Boshqaruv paneli tepasidagi do‘kon rasmi va shiorini o‘zgartiring
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBannerModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold"
              >
                ✕
              </button>
            </div>

            {/* Preview Box */}
            <div className="relative rounded-2xl overflow-hidden h-36 bg-slate-900 border border-slate-200">
              {bannerPreview ? (
                <img
                  src={bannerPreview}
                  alt="Banner preview"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 text-xs">
                  <ImageIcon className="w-8 h-8 mb-1 opacity-50" />
                  <span>Standart Sahar.uz brend fasadi faol</span>
                </div>
              )}
              {bannerPreview && (
                <button
                  type="button"
                  onClick={() => setBannerPreview(null)}
                  className="absolute top-2 right-2 px-2 py-1 bg-black/60 hover:bg-black/80 text-white rounded-lg text-[10px] font-bold"
                >
                  Standartga qaytarish
                </button>
              )}
            </div>

            {/* File Upload Input */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Yangi do‘kon rasmini yuklash
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={handleBannerFileChange}
                className="w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-red-50 file:text-red-700 hover:file:bg-red-100 cursor-pointer"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Tavsiya etiladi: 1920x600 yoki 16:9 format, JPG/PNG/WebP, 8MB gacha
              </p>
            </div>

            {/* Quote input */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Brend shiori (Quote)
              </label>
              <input
                type="text"
                value={bannerQuote}
                onChange={(e) => setBannerQuote(e.target.value)}
                placeholder="“Sifatli mahsulotlar — har doim!”"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-red-500"
              />
            </div>

            {/* Actions */}
            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowBannerModal(false)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSaveBanner}
                disabled={isSavingBanner}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingBanner ? 'Saqlanmoqda...' : 'Saqlash va qo‘llash'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
