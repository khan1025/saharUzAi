import React from 'react';
import { BusinessGrowthWorkspace } from './BusinessGrowthWorkspace';

export interface BusinessGrowthModalProps {
  isOpen: boolean;
  onClose: () => void;
  showToast?: (msg: string, type?: any) => void;
  onNavigateModule?: (module: string) => void;
}

export const BusinessGrowthModal: React.FC<BusinessGrowthModalProps> = ({
  isOpen,
  onClose,
  showToast,
  onNavigateModule,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center overflow-hidden animate-in fade-in duration-150">
      <div className="w-full h-full max-h-[100dvh] flex flex-col bg-slate-50 dark:bg-stone-950 overflow-y-auto">
        <BusinessGrowthWorkspace
          onClose={onClose}
          showToast={showToast}
          onNavigateModule={onNavigateModule}
        />
      </div>
    </div>
  );
};
