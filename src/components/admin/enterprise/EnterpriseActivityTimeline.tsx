import React from 'react';
import {
  Clock,
  UserCheck,
  Edit3,
  Tag,
  Receipt,
  Shield,
  ArrowRight,
} from 'lucide-react';
import { AuditLogEntry } from '../../../types';

export interface EnterpriseActivityTimelineProps {
  logs?: AuditLogEntry[];
  onViewAll?: () => void;
  onSelectActivity?: (activity: any) => void;
}

export const EnterpriseActivityTimeline: React.FC<EnterpriseActivityTimelineProps> = ({
  logs,
  onViewAll,
  onSelectActivity,
}) => {
  // Matching Reference screenshot:
  // 1: Tizimga kirish - IP: 91.232.xxx.xxx • 14:20
  // 2: Mahsulot tahrirlandi - Snickers 50g • 13:45
  // 3: Narx o'zgartirildi - Coca-Cola 1.5L • 12:28
  const displayItems =
    logs && logs.length > 0
      ? logs.slice(0, 3).map((l, idx) => {
          let time = '12:00';
          if (l.timestamp) {
            try {
              const dt = new Date(l.timestamp);
              if (!isNaN(dt.getTime())) {
                time = dt.toTimeString().slice(0, 5);
              }
            } catch {}
          }
          return {
            id: l.id || `act-${idx}`,
            title:
              l.action === 'login'
                ? 'Tizimga kirish'
                : l.action === 'product_update'
                ? 'Mahsulot tahrirlandi'
                : l.action === 'price_update' || l.action === 'pricing_update'
                ? 'Narx o‘zgartirildi'
                : l.action || 'Amal bajarildi',
            details: l.details || l.ip || 'Super Admin',
            time: time,
            type: l.action,
          };
        })
      : [
          {
            id: 'act-1',
            title: 'Tizimga kirish',
            details: 'IP: 91.232.xxx.xxx',
            time: '14:20',
            type: 'login',
          },
          {
            id: 'act-2',
            title: 'Mahsulot tahrirlandi',
            details: 'Snickers 50g',
            time: '13:45',
            type: 'edit',
          },
          {
            id: 'act-3',
            title: 'Narx o‘zgartirildi',
            details: 'Coca-Cola 1.5L',
            time: '12:28',
            type: 'price',
          },
        ];

  return (
    <div className="bg-white rounded-3xl p-3 sm:p-5 border border-slate-200/90 shadow-2xs space-y-2.5 sm:space-y-3.5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500" />
          <h3 className="font-heading font-black text-xs sm:text-base text-slate-900 tracking-tight truncate">
            So‘nggi faoliyat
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

      {/* Activity Timeline List */}
      <div className="space-y-1.5 sm:space-y-2">
        {displayItems.map((act) => {
          const isLogin = act.type === 'login';
          const isEdit = act.type === 'edit' || act.type?.includes('product');
          const isPrice = act.type === 'price' || act.type?.includes('price');

          return (
            <div
              key={act.id}
              onClick={() => onSelectActivity?.(act)}
              className="flex items-center justify-between p-1.5 sm:p-2.5 rounded-xl sm:rounded-2xl hover:bg-slate-50 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                {/* Icon Container matching reference colors */}
                <div
                  className={`w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0 ${
                    isLogin
                      ? 'bg-blue-100 text-blue-600'
                      : isEdit
                      ? 'bg-emerald-100 text-emerald-600'
                      : 'bg-rose-100 text-rose-600'
                  }`}
                >
                  {isLogin ? (
                    <UserCheck className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
                  ) : isEdit ? (
                    <Edit3 className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
                  ) : (
                    <Tag className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
                  )}
                </div>

                {/* Text details */}
                <div className="min-w-0 flex-1 pr-1">
                  <p className="text-[11px] sm:text-xs font-bold text-slate-900 leading-tight truncate">
                    {act.title}
                  </p>
                  <p className="text-[10px] sm:text-[11px] text-slate-500 truncate mt-0.5">
                    {act.details}
                  </p>
                </div>
              </div>

              {/* Timestamp */}
              <span className="text-[10px] sm:text-xs font-mono font-bold text-slate-400 shrink-0 pl-1">
                {act.time}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
