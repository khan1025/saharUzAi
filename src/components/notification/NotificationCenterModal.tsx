import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { AppNotification, AppNotificationCategory } from '../../types';
import { appNotificationService } from '../../services/appNotificationService';
import {
  X,
  Bell,
  CheckCheck,
  Package,
  Sparkles,
  Gift,
  AlertCircle,
  ChevronRight,
  Trash2,
  Settings,
  Clock,
  ExternalLink,
  PartyPopper,
} from 'lucide-react';
import { NotificationSettingsModal } from './NotificationSettingsModal';
import { SwipeToDelete } from '../common/SwipeToDelete';

interface NotificationCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenBonuses?: () => void;
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  isOpen,
  onClose,
  onOpenBonuses,
}) => {
  const { customer, language, navigate, openProductDetails, getProductById, t } = useApp();
  const [activeCategory, setActiveCategory] = useState<AppNotificationCategory>('ALL');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [showSettings, setShowSettings] = useState(false);

  const loadNotifs = () => {
    const list = appNotificationService.getNotifications(customer.id, activeCategory);
    setNotifications(list);
  };

  useEffect(() => {
    if (!isOpen) return;
    loadNotifs();
    appNotificationService.fetchCustomerNotifications({ category: activeCategory }).catch(() => {});
    const unsub = appNotificationService.subscribe(() => {
      loadNotifs();
    });
    return () => unsub();
  }, [isOpen, activeCategory, customer.id]);

  if (!isOpen) return null;

  const unreadCount = appNotificationService.getUnreadCount(customer.id);

  const handleMarkAllRead = () => {
    appNotificationService.markAllAsRead(customer.id);
  };

  const handleNotificationClick = (notif: AppNotification) => {
    appNotificationService.markAsRead(notif.id, customer.id);

    if (notif.deepLink) {
      if (notif.deepLink === 'orders' || notif.deepLink.startsWith('order:')) {
        onClose();
        navigate('orders');
      } else if (notif.deepLink === 'bonuses') {
        onClose();
        if (onOpenBonuses) {
          onOpenBonuses();
        } else {
          navigate('profile');
        }
      } else if (notif.deepLink.startsWith('product:')) {
        const prodId = notif.deepLink.split(':')[1];
        const prod = getProductById(prodId);
        if (prod) {
          onClose();
          openProductDetails(prod);
        }
      } else if (notif.deepLink === 'favorites') {
        onClose();
        navigate('favorites');
      }
    }
  };

  const formatTimestamp = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      const now = new Date();
      const diffMs = now.getTime() - d.getTime();
      const diffMin = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMin / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffMin < 1) return language === 'uz' ? 'Hozirgina' : 'Только что';
      if (diffMin < 60) return `${diffMin} ${language === 'uz' ? 'daq avval' : 'мин назад'}`;
      if (diffHours < 24) return `${diffHours} ${language === 'uz' ? 'soat avval' : 'ч назад'}`;
      if (diffDays === 1) return language === 'uz' ? 'Kecha' : 'Вчера';
      return d.toLocaleDateString(language === 'uz' ? 'uz-UZ' : 'ru-RU', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const getNotificationIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'ORDER_UPDATE':
        return (
          <div className="w-9 h-9 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0 shadow-2xs">
            <Package className="w-5 h-5" />
          </div>
        );
      case 'SPECIAL_BONUS':
      case 'BIRTHDAY_BONUS':
        return (
          <div className="w-9 h-9 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0 shadow-2xs animate-pulse">
            <Gift className="w-5 h-5" />
          </div>
        );
      case 'PRICE_DROP':
      case 'PRODUCT_DISCOUNT':
      case 'FLASH_SALE':
        return (
          <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0 shadow-2xs">
            <Sparkles className="w-5 h-5" />
          </div>
        );
      case 'PRODUCT_BACK_IN_STOCK':
        return (
          <div className="w-9 h-9 rounded-2xl bg-purple-100 text-purple-600 flex items-center justify-center shrink-0 shadow-2xs">
            <Bell className="w-5 h-5" />
          </div>
        );
      default:
        return (
          <div className="w-9 h-9 rounded-2xl bg-stone-100 text-stone-700 flex items-center justify-center shrink-0 shadow-2xs">
            <Bell className="w-5 h-5" />
          </div>
        );
    }
  };

  const categories: { id: AppNotificationCategory; labelUz: string; labelRu: string }[] = [
    { id: 'ALL', labelUz: 'Hammasi', labelRu: 'Все' },
    { id: 'UNREAD', labelUz: `O‘qilmagan (${unreadCount})`, labelRu: `Новые (${unreadCount})` },
    { id: 'ORDERS', labelUz: 'Buyurtmalar', labelRu: 'Заказы' },
    { id: 'PROMOS', labelUz: 'Aksiyalar & Bonuslar', labelRu: 'Акции и бонусы' },
    { id: 'SYSTEM', labelUz: 'Tizim', labelRu: 'Системные' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-center items-end sm:items-center animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-md h-[90vh] sm:h-[80vh] sm:rounded-3xl rounded-t-[32px] overflow-hidden flex flex-col shadow-2xl animate-in slide-in-from-bottom duration-300">
        {/* Header */}
        <div className="px-4 pt-4 pb-3 border-b border-stone-100 bg-stone-50/70 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shadow-xs">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-black font-heading text-stone-900 leading-none">
                {language === 'uz' ? 'Bildirishnomalar markazi' : 'Центр уведомлений'}
              </h2>
              <span className="text-[10px] text-stone-500 font-medium">
                {unreadCount > 0
                  ? language === 'uz'
                    ? `${unreadCount} ta o‘qilmagan xabar`
                    : `${unreadCount} новых сообщений`
                  : language === 'uz'
                  ? 'Barcha xabarlar o‘qilgan'
                  : 'Все сообщения прочитаны'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setShowSettings(true)}
              className="w-8 h-8 rounded-full hover:bg-stone-200/80 active:scale-95 text-stone-600 flex items-center justify-center transition-all"
              title={language === 'uz' ? 'Sozlamalar' : 'Настройки'}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-stone-200/80 active:scale-95 text-stone-600 flex items-center justify-center transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Categories Bar */}
        <div className="px-3 py-2 bg-white border-b border-stone-100 overflow-x-auto no-scrollbar flex items-center gap-1.5 shrink-0">
          {categories.map((cat) => {
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  isSelected
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                {language === 'uz' ? cat.labelUz : cat.labelRu}
              </button>
            );
          })}
        </div>

        {/* Subheader action bar */}
        {notifications.length > 0 && (
          <div className="px-4 py-1.5 bg-stone-50 border-b border-stone-100 flex items-center justify-between text-[11px] shrink-0">
            <span className="text-stone-500 font-medium">
              {notifications.length} {language === 'uz' ? 'ta xabarnoma' : 'уведомлений'}
            </span>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                className="text-red-600 hover:text-red-700 font-bold inline-flex items-center gap-1 transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{language === 'uz' ? 'Hammasini o‘qilgan deb belgilash' : 'Прочитать все'}</span>
              </button>
            )}
          </div>
        )}

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
              <div className="w-16 h-16 rounded-full bg-stone-100 text-stone-400 flex items-center justify-center shadow-inner">
                <Bell className="w-8 h-8 opacity-60" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-stone-800">
                  {language === 'uz' ? 'Hech qanday xabarnoma yo‘q' : 'Нет уведомлений'}
                </h3>
                <p className="text-[11px] text-stone-500 max-w-xs mt-1">
                  {language === 'uz'
                    ? 'Buyurtmalar holati, maxsus chegirmalar va yangi bonuslar shu yerda paydo bo‘ladi.'
                    : 'Здесь будут отображаться статусы заказов, скидки и специальные бонусы.'}
                </p>
              </div>
            </div>
          ) : (
            notifications.map((notif) => {
              const title = language === 'uz' ? notif.titleUz : notif.titleRu;
              const body = language === 'uz' ? notif.bodyUz : notif.bodyRu;

              return (
                <SwipeToDelete
                  key={notif.id}
                  itemId={notif.id}
                  scope="customer-notifications"
                  roundedClassName="rounded-2xl"
                  deleteLabel={language === 'uz' ? 'O‘chirish' : 'Удалить'}
                  successMessage={language === 'uz' ? 'Xabarnoma o‘chirildi' : 'Уведомление удалено'}
                  onDelete={async () => {
                    await appNotificationService.deleteNotification(notif.id, customer.id);
                  }}
                >
                  <div
                    onClick={() => handleNotificationClick(notif)}
                    className={`p-3 rounded-2xl border transition-all cursor-pointer relative flex gap-3 ${
                      notif.read
                        ? 'bg-white border-stone-200/80 hover:bg-stone-50'
                        : 'bg-red-50/40 border-red-200/90 shadow-xs hover:bg-red-50/70'
                    }`}
                  >
                    {/* Unread dot indicator */}
                    {!notif.read && (
                      <div className="absolute top-3 right-3 w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                    )}

                    {/* Icon */}
                    {getNotificationIcon(notif.type)}

                    {/* Body Content */}
                    <div className="flex-1 min-w-0 pr-2">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <h4
                          className={`text-xs font-bold truncate ${
                            notif.read ? 'text-stone-900' : 'text-stone-950 font-black'
                          }`}
                        >
                          {title}
                        </h4>
                      </div>

                      <p className="text-[11px] text-stone-600 line-clamp-2 leading-relaxed">
                        {body}
                      </p>

                      <div className="flex items-center justify-between mt-2 pt-1 border-t border-stone-100/60 text-[10px] text-stone-400">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Clock className="w-3 h-3" />
                          {formatTimestamp(notif.createdAt)}
                        </span>

                        {notif.deepLink && (
                          <span className="text-red-600 font-bold inline-flex items-center gap-0.5">
                            <span>{language === 'uz' ? 'Ochish' : 'Открыть'}</span>
                            <ChevronRight className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </SwipeToDelete>
              );
            })
          )}
        </div>

        {/* Settings Modal child */}
        <NotificationSettingsModal
          isOpen={showSettings}
          onClose={() => setShowSettings(false)}
        />
      </div>
    </div>
  );
};
