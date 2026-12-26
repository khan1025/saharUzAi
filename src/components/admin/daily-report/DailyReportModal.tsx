import React, { useEffect } from 'react';
import { DailyReportWorkspace } from './DailyReportWorkspace';

interface DailyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const DailyReportModal: React.FC<DailyReportModalProps> = ({
  isOpen,
  onClose,
  showToast,
}) => {
  // Prevent body scrolling behind the modal, but allow the modal itself to scroll freely
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    const originalTouchAction = document.body.style.touchAction;
    
    // In Telegram Mini App / iOS WebKit, locking body overflow prevents back-layer jump
    document.body.style.overflow = 'hidden';
    
    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.touchAction = originalTouchAction;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-start md:justify-center bg-black/60 backdrop-blur-xs p-0 md:p-4 overflow-hidden print:p-0 print:bg-white print:static print:inset-auto"
      style={{
        height: '100dvh',
        minHeight: '-webkit-fill-available',
      }}
    >
      <div className="relative w-full h-[100dvh] md:h-[94vh] md:max-h-[94vh] max-w-7xl mx-auto flex flex-col bg-slate-50 dark:bg-stone-950 shadow-2xl md:rounded-3xl border-0 md:border border-slate-200 dark:border-stone-800 overflow-hidden print:border-none print:shadow-none print:h-auto print:max-h-none print:overflow-visible">
        <DailyReportWorkspace onClose={onClose} showToast={showToast} isModal={true} />
      </div>
    </div>
  );
};
