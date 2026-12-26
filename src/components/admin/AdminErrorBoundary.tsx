import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw, AlertTriangle, ShieldAlert, ArrowLeft, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onExitToCustomerView?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class AdminErrorBoundary extends Component<Props, State> {
  public override state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[SAHAR.UZ Admin Exception Caught]:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  public override render() {
    if (this.state.hasError) {
      const errorMsg = this.state.error?.message || 'Noma’lum xatolik';

      return (
        <div className="min-h-[400px] w-full flex flex-col items-center justify-center p-6 text-center select-none font-sans bg-slate-50 rounded-3xl border border-slate-200 shadow-sm my-4">
          <div className="w-16 h-16 rounded-3xl bg-red-100 text-red-600 flex items-center justify-center mb-4 shadow-sm border border-red-200">
            <ShieldAlert className="w-8 h-8" />
          </div>

          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-red-100 text-red-800 border border-red-200 mb-2 font-mono">
            Admin Xavfsizlik & Tiklash Tizimi
          </span>

          <h2 className="text-lg sm:text-xl font-heading font-black text-slate-900 mb-2">
            {this.props.fallbackTitle || 'Admin profilini yuklashda xatolik yuz berdi'}
          </h2>

          <p className="text-xs text-slate-600 max-w-sm mb-4 font-medium leading-relaxed">
            Ma’lumotlar bazasi yoki interfeysni sinxronlashda vaqtinchalik xatolik yuz berdi. Barcha biznes ma’lumotlaringiz xavfsiz saqlangan.
          </p>

          <div className="p-3 bg-red-50 rounded-2xl border border-red-100 text-[11px] font-mono text-red-700 max-w-sm w-full mb-6 text-left break-all">
            <span className="font-bold text-red-900 block mb-0.5">Xato sababi:</span>
            {errorMsg}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full max-w-xs">
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full py-3 px-4 bg-red-600 hover:bg-red-700 active:scale-98 text-white text-xs font-bold rounded-2xl shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Qaytadan urinish</span>
            </button>

            {this.props.onExitToCustomerView && (
              <button
                type="button"
                onClick={this.props.onExitToCustomerView}
                className="w-full py-3 px-4 bg-slate-200 hover:bg-slate-300 active:scale-98 text-slate-800 text-xs font-semibold rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Mijoz ko‘rinishiga o‘tish</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
