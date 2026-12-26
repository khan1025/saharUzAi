import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Product } from '../../types';
import { restockNotificationService } from '../../services/restockNotificationService';
import { Bell, BellOff, Check, Sparkles } from 'lucide-react';

interface RestockNotificationButtonProps {
  product: Product;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const RestockNotificationButton: React.FC<RestockNotificationButtonProps> = ({
  product,
  size = 'md',
  className = '',
}) => {
  const { customer, language } = useApp();
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const checkSub = () => {
    setIsSubscribed(restockNotificationService.isSubscribed(customer.id, product.id));
  };

  useEffect(() => {
    checkSub();
  }, [product.id, customer.id]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    if (isSubscribed) {
      restockNotificationService.unsubscribe(customer.id, product.id);
      setIsSubscribed(false);
      setToastMsg(
        language === 'uz' ? 'Obuna bekor qilindi' : 'Уведомление отключено'
      );
    } else {
      restockNotificationService.subscribe(customer.id, product.id);
      setIsSubscribed(true);
      setToastMsg(
        language === 'uz'
          ? 'Mahsulot kelganda xabar beramiz!'
          : 'Мы сообщим, когда товар появится!'
      );
    }

    setTimeout(() => setToastMsg(null), 2500);
  };

  const isSmall = size === 'sm';
  const isLarge = size === 'lg';

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={handleToggle}
        className={`inline-flex items-center justify-center gap-1.5 font-bold transition-all rounded-xl active:scale-95 ${
          isSubscribed
            ? 'bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 shadow-2xs'
            : 'bg-stone-900 text-white hover:bg-stone-800 shadow-xs'
        } ${
          isSmall
            ? 'px-2.5 py-1.5 text-[10px]'
            : isLarge
            ? 'px-4 py-3 text-xs w-full'
            : 'px-3 py-2 text-xs'
        }`}
      >
        {isSubscribed ? (
          <>
            <Check className="w-3.5 h-3.5 text-purple-600" />
            <span>
              {language === 'uz' ? 'Kutilyapti (Xabar beriladi)' : 'Оповестим о наличии'}
            </span>
          </>
        ) : (
          <>
            <Bell className="w-3.5 h-3.5" />
            <span>
              {language === 'uz' ? 'Kelganda xabar berish' : 'Уведомить о поступлении'}
            </span>
          </>
        )}
      </button>

      {/* Floating feedback toast */}
      {toastMsg && (
        <div className="absolute left-1/2 -translate-x-1/2 -top-9 whitespace-nowrap bg-stone-900 text-white text-[10px] font-bold py-1 px-2.5 rounded-lg shadow-lg z-30 animate-in fade-in slide-in-from-bottom-1 duration-150 flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-amber-300" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
};
