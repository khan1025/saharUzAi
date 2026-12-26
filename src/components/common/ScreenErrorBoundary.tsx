import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RotateCcw, Home, ChevronDown, ChevronUp } from 'lucide-react';

interface ScreenErrorBoundaryProps {
  children: ReactNode;
  screenName?: string;
  onNavigateHome?: () => void;
}

interface ScreenErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
}

export class ScreenErrorBoundary extends Component<ScreenErrorBoundaryProps, ScreenErrorBoundaryState> {
  public override state: ScreenErrorBoundaryState = {
    hasError: false,
    error: null,
    errorInfo: null,
    showDetails: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<ScreenErrorBoundaryState> {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`[SAHAR.UZ Screen Exception (${this.props.screenName || 'Unknown'})]:`, error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  public override render() {
    if (this.state.hasError) {
      const errorMsg = this.state.error?.message || 'Ushbu sahifani yuklashda xatolik yuz berdi';

      return (
        <div className="flex-1 min-h-[60vh] flex flex-col items-center justify-center p-6 text-center select-none font-sans">
          <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mb-3 shadow-xs border border-amber-200">
            <AlertCircle className="w-7 h-7" />
          </div>

          <h2 className="text-base sm:text-lg font-heading font-black text-stone-900 mb-1">
            Sahifani yuklashda vaqtinchalik xatolik
          </h2>

          <p className="text-xs text-stone-500 max-w-xs mb-5 font-medium leading-relaxed">
            Ma’lumotlarni ko‘rsatishda xatolik yuz berdi. Iltimos, qaytadan urinib ko‘ring yoki bosh sahifaga o‘ting.
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-2 w-full max-w-xs mb-4">
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full py-2.5 px-4 bg-red-600 hover:bg-red-700 active:scale-95 text-white text-xs font-bold rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Qaytadan urinish</span>
            </button>

            {this.props.onNavigateHome && (
              <button
                type="button"
                onClick={this.props.onNavigateHome}
                className="w-full py-2.5 px-4 bg-stone-100 hover:bg-stone-200 active:scale-95 text-stone-800 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-stone-200"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Bosh sahifa</span>
              </button>
            )}
          </div>

          {/* Collapsible diagnostic details */}
          <div className="w-full max-w-xs text-center">
            <button
              type="button"
              onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
              className="text-[10px] text-stone-400 hover:text-stone-600 flex items-center justify-center gap-1 mx-auto cursor-pointer"
            >
              <span>Xato tafsiloti</span>
              {this.state.showDetails ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            {this.state.showDetails && (
              <div className="mt-2 p-2.5 bg-amber-50/70 border border-amber-200 rounded-xl text-left text-[10px] font-mono text-amber-900 break-all">
                {errorMsg}
              </div>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
