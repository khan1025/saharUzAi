import React from 'react';
import {
  Bell,
  ShoppingCart,
  Package,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { AppNotification } from '../../../types';

export interface EnterpriseNotificationsPanelProps {
  notifications?: AppNotification[];
  onViewAll?: () => void;
  onSelectNotification?: (notification: any) => void;
}

export const EnterpriseNotificationsPanel: React.FC<EnterpriseNotificationsPanelProps> = ({
  notifications,
  onViewAll,
  onSelectNotification,
}) => {
  const displayItems = notifications ? notifications.slice(0, 4) : [];

  return (
    <div className="bg-white rounded-3xl p-3 sm:p-5 border border-slate-200/90 shadow-2xs space-y-2.5 sm:space-y-3.5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="text-red-600 text-sm sm:text-base">🔔</span>
          <h3 className="font-heading font-black text-xs sm:text-base text-slate-900 tracking-tight truncate">
            Bildirishnomalar
          </h3>
        </div>

        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-[11px] sm:text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-0.5 sm:gap-1 cursor-pointer group shrink-0"
          >
            <span>Barchasi</span>
            <span className="group-hover:translate-x-0.5 transition-transform">➔</span>
          </button>
        )}
      </div>

      {/* Notifications List */}
      {displayItems.length === 0 ? (
        <div className="py-6 px-3 text-center rounded-2xl bg-slate-50/50 border border-slate-100 space-y-1">
          <p className="text-xs font-bold text-slate-700">Yangi bildirishnomalar yo‘q</p>
          <p className="text-[11px] text-slate-400">Barcha xabarlar o‘qilgan yoki hali yangi bildirishnoma kelmagan</p>
        </div>
      ) : (
        <div className="space-y-1.5 sm:space-y-2">
          {displayItems.map((n: any) => {
            const title = n.titleUz || n.title || 'Bildirishnoma';
            const details = n.bodyUz || n.details || n.message || '';
            const isUnread = !n.read;
            const badge = n.type === 'ORDER_UPDATE' ? 'Buyurtma' : n.badge || undefined;
            return (
              <div
                key={n.id}
                onClick={() => onSelectNotification?.(n)}
                className="flex items-start justify-between p-2 sm:p-2.5 rounded-xl sm:rounded-2xl bg-slate-50/70 hover:bg-slate-100/70 transition-all cursor-pointer group border border-slate-100"
              >
                <div className="flex items-start gap-2 sm:gap-3 min-w-0 flex-1">
                  {/* Icon Container */}
                  <div
                    className={`w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${
                      n.type === 'ORDER_UPDATE' || n.iconType === 'order'
                        ? 'bg-rose-100 text-rose-600'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {n.type === 'ORDER_UPDATE' || n.iconType === 'order' ? (
                      <ShoppingCart className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
                    ) : (
                      <Package className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
                    )}
                  </div>

                  {/* Text */}
                  <div className="min-w-0 flex-1 pr-1">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="text-[11px] sm:text-xs font-bold text-slate-900 leading-tight truncate">
                        {title}
                      </span>
                      {badge && (
                        <span className="px-1 py-0.2 rounded-md bg-red-600 text-white text-[8px] sm:text-[9px] font-black uppercase">
                          {badge}
                        </span>
                      )}
                    </div>
                    {details && (
                      <p className="text-[10px] sm:text-[11px] text-slate-500 truncate mt-0.5">
                        {details}
                      </p>
                    )}
                    <span className="text-[9px] sm:text-[10px] text-slate-400 font-medium">
                      {n.createdAt ? new Date(n.createdAt).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }) : (n.timeAgo || 'Hozirgina')}
                    </span>
                  </div>
                </div>

                {/* Unread red dot */}
                {isUnread && (
                  <span className="w-2 h-2 rounded-full bg-red-600 shrink-0 mt-1" />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
