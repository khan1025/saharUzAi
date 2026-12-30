import React from 'react';
import { useApp } from '../../context/AppContext';
import { CheckCircle2, Info, AlertTriangle } from 'lucide-react';

export const Toast: React.FC = () => {
  const { toast } = useApp();

  if (!toast) return null;

  const icons: Record<string, React.ReactNode> = {
    success: <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />,
    info: <Info className="w-4 h-4 text-amber-500 shrink-0" />,
    warning: <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />,
    error: <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />,
  };

  return (
    <div role={toast.type === 'warning' ? 'alert' : 'status'} className="fixed top-[calc(env(safe-area-inset-top,0px)+4.5rem)] left-0 right-0 z-[120] px-4 pointer-events-none flex justify-center animate-in fade-in slide-in-from-top-4 duration-200 motion-reduce:animate-none">
      <div className="bg-stone-900/95 text-white backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold max-w-sm min-w-0 border border-stone-800">
        {icons[toast.type || 'success'] || icons.info}
        <span className="min-w-0 [overflow-wrap:anywhere]">{toast.message}</span>
      </div>
    </div>
  );
};
