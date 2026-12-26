import React from 'react';
import { DailyExpensesWorkspace } from './DailyExpensesWorkspace';

export interface DailyExpensesModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast?: (msg: string, type?: any) => void;
  initialTab?: 'expenses' | 'stock_out' | 'quick_out' | 'suppliers' | 'analytics' | 'audit';
}

export const DailyExpensesModal: React.FC<DailyExpensesModalProps> = ({
  isOpen,
  onClose,
  showToast,
  initialTab,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center overflow-hidden animate-in fade-in duration-150">
      <div className="w-full h-full max-h-[100dvh] flex flex-col bg-slate-50 dark:bg-stone-950 overflow-y-auto">
        <DailyExpensesWorkspace
          onClose={onClose}
          showToast={showToast}
          isModal={true}
          initialTab={initialTab}
        />
      </div>
    </div>
  );
};
