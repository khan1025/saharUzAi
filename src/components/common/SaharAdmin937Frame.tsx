import React, { useState, useMemo } from 'react';
import { Menu, X, Store, LayoutDashboard, ScanBarcode, Archive, ExternalLink } from 'lucide-react';

export type SaharAdmin937Mode = 'home' | 'kassa' | 'kassirlar' | 'kpi' | 'nazorat' | 'smena';

interface SaharAdmin937FrameProps {
  mode?: SaharAdmin937Mode;
  onExit: () => void;
  onOpenLegacy?: () => void;
}

const MODE_PATHS: Record<SaharAdmin937Mode, string> = {
  home: '/sahar-admin',
  kassa: '/sahar-admin/kassa',
  kassirlar: '/sahar-admin/kassirlar',
  kpi: '/sahar-admin/kpi',
  nazorat: '/sahar-admin/nazorat',
  smena: '/sahar-admin/smena',
};

export const SaharAdmin937Frame: React.FC<SaharAdmin937FrameProps> = ({
  mode = 'home',
  onExit,
  onOpenLegacy,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeMode, setActiveMode] = useState<SaharAdmin937Mode>(mode);

  React.useEffect(() => {
    setActiveMode(mode);
  }, [mode]);

  const targetUrl = useMemo(() => MODE_PATHS[activeMode] || '/sahar-admin', [activeMode]);

  return (
    <div className="fixed inset-0 z-40 w-screen h-[100dvh] bg-[#1b080c] overflow-hidden">
      <iframe
        key={targetUrl}
        src={targetUrl}
        title={activeMode === 'kassa' ? 'Sahar.uz 9.3.7 — Kassa (POS)' : 'Sahar.uz 9.3.7 — Boshqaruv paneli'}
        className="w-full h-full border-0 block bg-white"
        allow="clipboard-read; clipboard-write; camera"
      />

      {/* Compact corner switcher that stays clear of header actions, sidebar footer, and POS cart bar */}
      <div className="fixed right-3 bottom-20 z-50 flex flex-col items-end gap-2">
        {menuOpen && (
          <div className="w-52 rounded-2xl bg-[#1f0c11]/95 backdrop-blur-md border border-white/15 shadow-2xl p-1.5 text-white animate-in fade-in zoom-in-95 duration-150">
            <button
              type="button"
              onClick={() => {
                setActiveMode('home');
                setMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                activeMode === 'home' ? 'bg-[#ce1836] text-white' : 'hover:bg-white/10 text-white/90'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
              <span>Boshqaruv paneli</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveMode('kassa');
                setMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer mt-0.5 ${
                activeMode === 'kassa' ? 'bg-[#ce1836] text-white' : 'hover:bg-white/10 text-white/90'
              }`}
            >
              <ScanBarcode className="w-3.5 h-3.5 shrink-0" />
              <span>Kassa (POS)</span>
            </button>

            <a
              href={targetUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => setMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-white/10 text-white/85 transition-colors mt-0.5"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Alohida oynada ochish</span>
            </a>

            <div className="my-1 border-t border-white/12" />

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onExit();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-white/10 text-white/90 transition-colors cursor-pointer"
            >
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span>Do‘konga qaytish</span>
            </button>

            {onOpenLegacy && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenLegacy();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium hover:bg-white/10 text-white/65 transition-colors cursor-pointer mt-0.5"
              >
                <Archive className="w-3.5 h-3.5 shrink-0" />
                <span>Eski panel (zaxira)</span>
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          title={menuOpen ? 'Menyuni yopish' : 'SAHAR.UZ tezkor menyu'}
          aria-label={menuOpen ? 'Menyuni yopish' : 'SAHAR.UZ tezkor menyu'}
          className="w-9 h-9 rounded-full bg-[#1f0c11]/85 hover:bg-[#ce1836] text-white border border-white/20 shadow-lg backdrop-blur-md flex items-center justify-center transition-all cursor-pointer active:scale-95"
        >
          {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};

export default SaharAdmin937Frame;
