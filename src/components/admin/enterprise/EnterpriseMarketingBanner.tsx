import React from 'react';
import { Sparkles, ArrowRight, Tag, Gift, Flame } from 'lucide-react';

export interface EnterpriseMarketingBannerProps {
  onOpenPromotions: () => void;
  title?: string;
  subtitle?: string;
  discountBadge?: string;
}

export const EnterpriseMarketingBanner: React.FC<EnterpriseMarketingBannerProps> = ({
  onOpenPromotions,
  title = 'YANGI AKSIYALAR VA CHEGIRMALAR',
  subtitle = 'Keshbek, vaucherlar va maxsus to‘plamlarni mijozlar uchun boshqaring',
  discountBadge = '-30% GACHA',
}) => {
  return (
    <div className="relative rounded-3xl overflow-hidden p-5 sm:p-6 bg-linear-to-r from-red-600 via-rose-600 to-amber-600 text-white shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      {/* Background Decorative Rings */}
      <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-white/10 blur-xl pointer-events-none" />
      <div className="absolute -left-12 -bottom-12 w-40 h-40 rounded-full bg-amber-400/20 blur-xl pointer-events-none" />

      {/* Content */}
      <div className="relative z-10 space-y-1.5 max-w-xl">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-md text-amber-200 text-[10px] font-black uppercase tracking-wider border border-white/25">
          <Flame className="w-3 h-3 text-amber-300" />
          <span>{discountBadge}</span>
        </div>

        <h3 className="font-heading font-black text-base sm:text-xl text-white tracking-tight">
          {title}
        </h3>
        <p className="text-xs sm:text-sm text-red-100/90 font-medium leading-relaxed">
          {subtitle}
        </p>
      </div>

      {/* CTA Button */}
      <div className="relative z-10 shrink-0">
        <button
          type="button"
          onClick={onOpenPromotions}
          className="px-5 py-3 rounded-2xl bg-white hover:bg-slate-50 text-red-700 font-heading font-black text-xs sm:text-sm shadow-xl transition-all cursor-pointer flex items-center justify-center gap-2 group active:scale-95"
        >
          <span>Aksiyalarni ko‘rish</span>
          <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
        </button>
      </div>
    </div>
  );
};
