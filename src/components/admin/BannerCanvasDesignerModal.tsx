import React, { useEffect, useRef, useState } from 'react';
import { Download, Sparkles, Upload, X, RefreshCw } from 'lucide-react';
import { authService } from '../../services/authService';

interface BannerTheme {
  id: string;
  label: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
  badgeBg: string;
  badgeText: string;
  textPrimary: string;
  textSecondary: string;
}

const BANNER_THEMES: BannerTheme[] = [
  {
    id: 'emerald',
    label: 'Zumrad',
    bgStart: '#064e3b',
    bgEnd: '#0f766e',
    accent: '#34d399',
    badgeBg: '#fbbf24',
    badgeText: '#111827',
    textPrimary: '#ffffff',
    textSecondary: '#d1fae5',
  },
  {
    id: 'midnight',
    label: 'Tun ko‘k',
    bgStart: '#0f172a',
    bgEnd: '#1e3a8a',
    accent: '#60a5fa',
    badgeBg: '#f97316',
    badgeText: '#ffffff',
    textPrimary: '#ffffff',
    textSecondary: '#dbeafe',
  },
  {
    id: 'crimson',
    label: 'Qizil aksiya',
    bgStart: '#7f1d1d',
    bgEnd: '#be123c',
    accent: '#fda4af',
    badgeBg: '#fef08a',
    badgeText: '#7f1d1d',
    textPrimary: '#ffffff',
    textSecondary: '#ffe4e6',
  },
  {
    id: 'amber',
    label: 'Oltin',
    bgStart: '#78350f',
    bgEnd: '#b45309',
    accent: '#fcd34d',
    badgeBg: '#ffffff',
    badgeText: '#78350f',
    textPrimary: '#ffffff',
    textSecondary: '#fef3c7',
  },
  {
    id: 'violet',
    label: 'Binafsha',
    bgStart: '#3b0764',
    bgEnd: '#6d28d9',
    accent: '#c4b5fd',
    badgeBg: '#facc15',
    badgeText: '#1f2937',
    textPrimary: '#ffffff',
    textSecondary: '#ede9fe',
  },
  {
    id: 'clean',
    label: 'Oq-kulrang',
    bgStart: '#f8fafc',
    bgEnd: '#e2e8f0',
    accent: '#0f766e',
    badgeBg: '#dc2626',
    badgeText: '#ffffff',
    textPrimary: '#0f172a',
    textSecondary: '#334155',
  },
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

export interface BannerCanvasDesignerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBannerUploaded: (result: {
    url: string;
    title: string;
    subtitle: string;
    discountLabel: string;
    buttonText: string;
  }) => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
}

export const BannerCanvasDesignerModal: React.FC<BannerCanvasDesignerModalProps> = ({
  isOpen,
  onClose,
  onBannerUploaded,
  showToast,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [title, setTitle] = useState('Yangi mavsum — katta chegirmalar!');
  const [subtitle, setSubtitle] = useState('Tanlangan oziq-ovqat va ichimliklarga maxsus narxlar.');
  const [discountLabel, setDiscountLabel] = useState('-20%');
  const [buttonText, setButtonText] = useState('Xarid qilish');
  const [themeId, setThemeId] = useState<string>('emerald');
  const [uploading, setUploading] = useState(false);

  const theme = BANNER_THEMES.find((t) => t.id === themeId) || BANNER_THEMES[0];

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;

    // Gradient background
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, theme.bgStart);
    grad.addColorStop(1, theme.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle decorative geometric arcs on the right side
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(W - 140, H * 0.52, 290, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.12;
    ctx.beginPath();
    ctx.arc(W - 60, H * 0.25, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.08;
    ctx.beginPath();
    ctx.arc(140, H + 40, 220, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Right-side bold discount circle if provided
    if (discountLabel.trim()) {
      ctx.save();
      const cx = W - 210;
      const cy = H / 2;
      ctx.fillStyle = theme.badgeBg;
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      ctx.beginPath();
      ctx.arc(cx, cy, 132, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = theme.badgeText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 68px system-ui, -apple-system, sans-serif';
      ctx.fillText(discountLabel.trim().slice(0, 8), cx, cy - 8);
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      ctx.fillText('CHEGIRMA', cx, cy + 50);
    }

    // Store badge top-left
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = theme.textPrimary;
    drawRoundedRect(ctx, 68, 60, 176, 44, 22);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = theme.textPrimary;
    ctx.font = '800 20px system-ui, -apple-system, sans-serif';
    ctx.fillText('SAHAR.UZ', 108, 82);

    // Main title
    const maxTextWidth = discountLabel.trim() ? 700 : 1020;
    ctx.fillStyle = theme.textPrimary;
    ctx.font = '800 58px system-ui, -apple-system, sans-serif';
    const titleLines = wrapText(ctx, title || 'Reklama banneri', maxTextWidth, 2);
    titleLines.forEach((ln, idx) => {
      ctx.fillText(ln, 68, 190 + idx * 68);
    });

    // Subtitle
    if (subtitle.trim()) {
      ctx.fillStyle = theme.textSecondary;
      ctx.font = '500 28px system-ui, -apple-system, sans-serif';
      const subStartY = 190 + titleLines.length * 68 + 18;
      const subLines = wrapText(ctx, subtitle, maxTextWidth, 2);
      subLines.forEach((ln, idx) => {
        ctx.fillText(ln, 68, subStartY + idx * 38);
      });
    }

    // CTA Button pill bottom-left
    if (buttonText.trim()) {
      const btnLabel = buttonText.trim().slice(0, 24);
      ctx.font = '700 26px system-ui, -apple-system, sans-serif';
      const tw = ctx.measureText(btnLabel).width;
      const bw = Math.max(210, tw + 72);
      const bh = 66;
      const bx = 68;
      const by = H - 126;
      ctx.fillStyle = theme.badgeBg;
      drawRoundedRect(ctx, bx, by, bw, bh, 18);
      ctx.fill();
      ctx.fillStyle = theme.badgeText;
      ctx.textAlign = 'center';
      ctx.fillText(`${btnLabel} →`, bx + bw / 2, by + bh / 2);
    }
  }, [isOpen, title, subtitle, discountLabel, buttonText, theme]);

  if (!isOpen) return null;

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `sahar-banner-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast?.('Banner PNG yuklab olindi', 'success');
  };

  const handleUploadAndAttach = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setUploading(true);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const res = await fetch('/api/admin/banners/upload-image', {
        method: 'POST',
        headers: authService.getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ imageBase64: dataUrl, mimeType: 'image/png' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.url) {
        throw new Error(data?.error || 'Banner rasmini serverga yuklab bo‘lmadi');
      }
      onBannerUploaded({
        url: data.url,
        title: title.trim() || 'Yangi banner',
        subtitle: subtitle.trim(),
        discountLabel: discountLabel.trim(),
        buttonText: buttonText.trim() || 'Xarid qilish',
      });
      showToast?.('Banner rasmi tayyor va AIga uzatildi!', 'success');
      onClose();
    } catch (err: any) {
      showToast?.(err?.message || 'Yuklashda xatolik', 'warning');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm">
      <div className="w-full max-w-3xl rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Bepul Banner Dizayneri (1200×600 PNG)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-950">
            <canvas ref={canvasRef} width={1200} height={600} className="w-full h-auto block" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-zinc-500">Sarlavha</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:border-purple-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-zinc-500">Chegirma nishoni (ixtiyoriy)</span>
              <input
                type="text"
                value={discountLabel}
                onChange={(e) => setDiscountLabel(e.target.value)}
                maxLength={10}
                placeholder="-20%"
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:border-purple-500"
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[11px] font-semibold text-zinc-500">Tavsif matni</span>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                maxLength={120}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:border-purple-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-zinc-500">Tugma matni</span>
              <input
                type="text"
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
                maxLength={24}
                className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm focus:outline-none focus:border-purple-500"
              />
            </label>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-zinc-500">Rang mavzusi</span>
              <div className="flex flex-wrap gap-1.5">
                {BANNER_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      themeId === t.id
                        ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300'
                        : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            PNG yuklab olish
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={handleUploadAndAttach}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
          >
            {uploading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            Yuklash va banner yaratish
          </button>
        </div>
      </div>
    </div>
  );
};
