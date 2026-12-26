import React, { useState, useEffect } from 'react';
import { Skeleton, ProductCardSkeleton } from '../common/Skeleton';
import { RefreshCw } from 'lucide-react';

export const HomeScreenSkeleton: React.FC = () => {
  const [showRetry, setShowRetry] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowRetry(true);
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex-1 flex flex-col px-4 py-3 space-y-4 pb-28 animate-in fade-in duration-200">
      {showRetry && (
        <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-2xl flex items-center justify-between gap-3 animate-in fade-in duration-300">
          <div className="text-xs text-amber-800 font-medium">
            Tarmoq sekinlashgan bo‘lishi mumkin. Qayta yuklaysizmi?
          </div>
          <button
            onClick={() => window.location.reload()}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 active:bg-red-700 text-white rounded-xl text-xs font-bold shrink-0 shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Yangilash
          </button>
        </div>
      )}

      {/* Search Header placeholder */}
      <div className="flex items-center gap-2">
        <Skeleton className="flex-1 h-11 rounded-2xl" />
        <Skeleton className="w-11 h-11 rounded-2xl shrink-0" />
      </div>

      {/* Main Promo Banner skeleton */}
      <Skeleton className="w-full h-36 rounded-3xl" />

      {/* Categories horizontal carousel skeleton */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Skeleton className="w-28 h-4 rounded-md" />
          <Skeleton className="w-16 h-3 rounded-md" />
        </div>
        <div className="flex gap-2.5 overflow-x-hidden">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="w-20 shrink-0 space-y-1.5 flex flex-col items-center">
              <Skeleton className="w-16 h-16 rounded-2xl" />
              <Skeleton className="w-12 h-3 rounded-md" />
            </div>
          ))}
        </div>
      </div>

      {/* Bonus / Gift banner skeleton */}
      <Skeleton className="w-full h-20 rounded-2xl" />

      {/* Popular products section */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <Skeleton className="w-36 h-4 rounded-md" />
          <Skeleton className="w-16 h-3 rounded-md" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
          {[1, 2, 3, 4].map((i) => (
            <ProductCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </div>
  );
};
