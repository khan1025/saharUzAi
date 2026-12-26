import React from 'react';
import { DailyCashWorkspace } from './DailyCashWorkspace';

export interface DailyCashModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  initialTab?: 'unified_report' | 'inbound_history' | 'bread' | 'suppliers_debt' | 'cash_drawer' | 'operations' | 'reports_history';
}

export const DailyCashModal: React.FC<DailyCashModalProps> = ({
  isOpen,
  onClose,
  showToast,
  initialTab,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white dark:bg-stone-900 rounded-3xl w-full max-w-7xl max-h-[92vh] overflow-y-auto p-2 sm:p-6 shadow-2xl border border-stone-200 dark:border-stone-800">
        <DailyCashWorkspace onClose={onClose} showToast={showToast} isModal={true} initialTab={initialTab} />
      </div>
    </div>
  );
};
