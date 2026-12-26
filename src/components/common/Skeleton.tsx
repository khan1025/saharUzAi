import React from 'react';

interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '' }) => {
  return (
    <div
      className={`animate-pulse bg-stone-200 dark:bg-stone-800 rounded-xl ${className}`}
    />
  );
};

export const ProductCardSkeleton: React.FC = () => {
  return (
    <div className="bg-white dark:bg-stone-850 rounded-2xl p-3 border border-stone-200/80 dark:border-stone-800 space-y-2.5">
      {/* Image box */}
      <Skeleton className="w-full aspect-square rounded-xl" />

      {/* Badges / Rating */}
      <div className="flex items-center gap-1.5 pt-0.5">
        <Skeleton className="w-12 h-3.5 rounded-md" />
        <Skeleton className="w-8 h-3.5 rounded-md" />
      </div>

      {/* Title */}
      <div className="space-y-1">
        <Skeleton className="w-full h-3.5 rounded-md" />
        <Skeleton className="w-3/4 h-3.5 rounded-md" />
      </div>

      {/* Unit tag */}
      <Skeleton className="w-14 h-3 rounded-md" />

      {/* Bottom price + button */}
      <div className="flex items-center justify-between pt-1.5 border-t border-stone-100 dark:border-stone-800">
        <div className="space-y-1">
          <Skeleton className="w-16 h-4 rounded-md" />
          <Skeleton className="w-10 h-2.5 rounded-md" />
        </div>
        <Skeleton className="w-8 h-8 rounded-xl" />
      </div>
    </div>
  );
};
