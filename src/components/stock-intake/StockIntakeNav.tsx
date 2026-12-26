import React from 'react';
import {
  FileSpreadsheet,
  Scan,
  Sparkles,
  History,
  Save,
  Building2,
  BarChart3,
  Layers,
} from 'lucide-react';

export type IntakeModeTab =
  | 'barcode'
  | 'manual'
  | 'suppliers'
  | 'ai'
  | 'history'
  | 'drafts'
  | 'analytics';

interface StockIntakeNavProps {
  activeTab: IntakeModeTab;
  itemsCount: number;
  draftsCount: number;
  onTabChange: (tab: IntakeModeTab) => void;
}

export const StockIntakeNav: React.FC<StockIntakeNavProps> = ({
  activeTab,
  itemsCount,
  draftsCount,
  onTabChange,
}) => {
  const tabs: Array<{
    id: IntakeModeTab;
    label: string;
    icon: React.ReactNode;
    badge?: number | string;
    badgeColor?: string;
  }> = [
    {
      id: 'barcode',
      label: 'Shtrix-kod (Quick Intake)',
      icon: <Scan className="w-4 h-4" />,
      badge: 'Tezkor',
      badgeColor: 'bg-emerald-600',
    },
    {
      id: 'manual',
      label: 'Qo‘lda kirim (Excel)',
      icon: <FileSpreadsheet className="w-4 h-4" />,
      badge: itemsCount > 0 ? itemsCount : undefined,
      badgeColor: 'bg-red-600',
    },
    {
      id: 'suppliers',
      label: 'Katalogdan tanlash',
      icon: <Building2 className="w-4 h-4" />,
      badge: 'Firma',
      badgeColor: 'bg-blue-600',
    },
    {
      id: 'ai',
      label: 'Yagona AI Skaner',
      icon: <Sparkles className="w-4 h-4" />,
      badge: 'Nakladnoy',
      badgeColor: 'bg-purple-600',
    },
    {
      id: 'history',
      label: 'Kirim tarixi',
      icon: <History className="w-4 h-4" />,
    },
    {
      id: 'drafts',
      label: 'Qoralamalar',
      icon: <Save className="w-4 h-4" />,
      badge: draftsCount > 0 ? draftsCount : undefined,
      badgeColor: 'bg-slate-700',
    },
    {
      id: 'analytics',
      label: 'Kirim statistikasi',
      icon: <BarChart3 className="w-4 h-4" />,
    },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-1.5 shadow-sm overflow-x-auto scrollbar-none">
      <div className="flex items-center gap-1 min-w-max">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                isActive
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className={isActive ? 'text-white' : 'text-slate-500'}>{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black ${
                    isActive ? 'bg-white/20 text-white' : `${tab.badgeColor || 'bg-red-600'} text-white`
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
