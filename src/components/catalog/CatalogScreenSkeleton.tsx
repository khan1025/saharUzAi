import React from 'react';
import { Skeleton, ProductCardSkeleton } from '../common/Skeleton';

export const CatalogScreenSkeleton: React.FC = () => {
  return (
    <div className="flex-1 flex flex-col px-4 py-3 space-y-3 pb-28 animate-in fade-in duration-200">
      {/* Category horizontal scroll bar pills */}
      <div className="flex items-center gap-1.5 overflow-x-hidden pb-1 -mx-4 px-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} className="w-20 h-7 rounded-xl shrink-0" />
        ))}
      </div>

      {/* Sorting / Filter Bar */}
      <div className="flex items-center justify-between py-1">
        <Skeleton className="w-24 h-4 rounded-md" />
        <Skeleton className="w-28 h-6 rounded-lg" />
      </div>

      {/* Products Grid Skeleton */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
};
