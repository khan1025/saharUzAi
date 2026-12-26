import React, { Component, ErrorInfo, ReactNode } from 'react';
import { RefreshCw, AlertTriangle, Home, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public override state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
    showDetails: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[SAHAR.UZ Uncaught React Exception]:', error, errorInfo);
    this.setState({ errorInfo });
    try {
      sessionStorage.setItem('sahar_last_error', JSON.stringify({
        message: error.message,
        stack: error.stack,
        time: new Date().toISOString(),
      }));
    } catch {}
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    window.location.reload();
  };

  private handleGoHome = () => {
    try {
      if (typeof window !== 'undefined') {
        if (window.history && window.history.replaceState) {
          window.history.replaceState({}, '', '/');
        }
        localStorage.removeItem('sahar_view_as_customer');
      }
    } catch {}
    this.setState({ hasError: false, error: null, errorInfo: null });
    window.location.href = '/';
  };

  private handleHardReset = () => {
    try {
      localStorage.removeItem('sahar_customer_session');
      localStorage.removeItem('sahar_view_as_customer');
      localStorage.removeItem('sahar_user_role');
      sessionStorage.clear();
    } catch {}
    window.location.href = '/';
  };

  public override render() {
    if (this.state.hasError) {
      const errorMsg = this.state.error?.message || 'Ilovani yuklashda vaqtinchalik xatolik yuz berdi';

      return (
        <div className="min-h-screen bg-[#FDFBF7] text-stone-900 flex flex-col items-center justify-center p-6 text-center select-none font-sans">
          <div className="w-16 h-16 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mb-4 shadow-sm border border-red-200">
            <AlertTriangle className="w-8 h-8" />
          </div>

          <h2 className="text-xl font-extrabold font-heading text-stone-900 mb-1">
            SAHAR.UZ
          </h2>

          <p className="text-xs font-semibold text-stone-500 mb-3">
            Sahardan arzon narxlar!
          </p>

          <p className="text-sm text-stone-600 max-w-xs mb-5 font-medium leading-relaxed">
            Ilovani yuklashda vaqtinchalik xatolik yuz berdi. Iltimos, qaytadan urinib ko‘ring.
          </p>

          <div className="flex flex-col w-full max-w-xs gap-2.5 mb-4">
            <button
              type="button"
              onClick={this.handleReset}
              className="w-full py-3.5 px-4 bg-red-600 hover:bg-red-700 active:scale-98 text-white text-sm font-bold rounded-2xl shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Qayta yuklash</span>
            </button>

            <button
              type="button"
              onClick={this.handleGoHome}
              className="w-full py-3 px-4 bg-stone-200 hover:bg-stone-300 active:scale-98 text-stone-800 text-sm font-semibold rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Bosh sahifaga o‘tish</span>
            </button>

            <button
              type="button"
              onClick={this.handleHardReset}
              className="w-full py-2.5 px-3 bg-stone-100 hover:bg-stone-200 text-stone-600 text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Keshni tozalash va qayta kirish</span>
            </button>
          </div>

          <div className="w-full max-w-xs">
            <button
              type="button"
              onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
              className="text-[11px] text-stone-400 hover:text-stone-600 flex items-center justify-center gap-1 mx-auto cursor-pointer"
            >
              <span>Xatolik tafsiloti</span>
              {this.state.showDetails ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            {this.state.showDetails && (
              <div className="mt-2 p-3 bg-red-50/70 border border-red-200 rounded-xl text-left text-[11px] font-mono text-red-800 break-all max-h-36 overflow-y-auto">
                <div className="font-bold mb-1">Xatolik sababi:</div>
                <div>{errorMsg}</div>
                {this.state.error?.stack && (
                  <div className="mt-2 text-[10px] text-red-600 font-mono whitespace-pre-wrap">
                    {this.state.error.stack.split('\n').slice(0, 4).join('\n')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
