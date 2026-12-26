import React from 'react';
import { Plus, Minus, Trash2 } from 'lucide-react';

interface QuantityControlProps {
  quantity: number;
  onIncrement: () => void;
  onDecrement: () => void;
  min?: number;
  max?: number;
  size?: 'sm' | 'md' | 'lg';
  showTrashOnOne?: boolean;
  className?: string;
}

export const QuantityControl: React.FC<QuantityControlProps> = ({
  quantity,
  onIncrement,
  onDecrement,
  min = 0,
  max = 99,
  size = 'md',
  showTrashOnOne = true,
  className = '',
}) => {
  const isOne = quantity === 1;

  const sizeClasses = {
    sm: 'h-7 px-1 text-xs gap-1',
    md: 'h-8 px-1.5 text-xs gap-1.5',
    lg: 'h-10 px-2 text-sm gap-3',
  };

  const btnClasses = {
    sm: 'w-6 h-6',
    md: 'w-7 h-7',
    lg: 'w-8 h-8',
  };

  return (
    <div
      className={`inline-flex items-center justify-between bg-red-600 text-white rounded-xl shadow-xs font-bold select-none ${sizeClasses[size]} ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDecrement();
        }}
        disabled={quantity <= min}
        className={`${btnClasses[size]} rounded-lg flex items-center justify-center bg-red-700/60 hover:bg-red-800 active:scale-90 transition-all text-white disabled:opacity-50`}
        aria-label="Kamaytirish"
      >
        {isOne && showTrashOnOne ? (
          <Trash2 className="w-3.5 h-3.5" />
        ) : (
          <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
        )}
      </button>

      <span className="min-w-[20px] text-center font-extrabold text-white">
        {quantity}
      </span>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onIncrement();
        }}
        disabled={quantity >= max}
        className={`${btnClasses[size]} rounded-lg flex items-center justify-center bg-red-700/60 hover:bg-red-800 active:scale-90 transition-all text-white disabled:opacity-50`}
        aria-label="Ko‘paytirish"
      >
        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
      </button>
    </div>
  );
};
