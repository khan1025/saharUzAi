import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

console.log('[MiniApp] JS started');

// Ensure Telegram WebApp is notified as early as possible
if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp) {
  console.log('[MiniApp] Telegram WebApp detected');
  try {
    const webApp = (window as any).Telegram.WebApp;
    if (typeof webApp.ready === 'function') webApp.ready();
    if (typeof webApp.expand === 'function') webApp.expand();
  } catch (err) {
    console.warn('[Telegram Mini App Early WebApp Notice]', err);
  }
}

const rootElement = document.getElementById('root');

if (rootElement) {
  try {
    const root = createRoot(rootElement);
    root.render(
      <StrictMode>
        <App />
      </StrictMode>
    );
    (window as any).__SAHAR_REACT_MOUNTED__ = true;
    console.log('[MiniApp] app rendered');
  } catch (mountError) {
    console.error('[SAHAR.UZ Fatal Startup Mount Error]:', mountError);
    rootElement.innerHTML = `
      <div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#FDFBF7;font-family:system-ui,-apple-system,sans-serif;color:#1c1917;padding:24px;text-align:center;">
        <div style="width:64px;height:64px;border-radius:20px;background:#FEE2E2;color:#DC2626;display:flex;align-items:center;justify-content:center;font-size:28px;margin-bottom:16px;">⚠️</div>
        <h2 style="font-size:20px;font-weight:800;color:#1c1917;margin-bottom:8px;">SAHAR.UZ</h2>
        <p style="font-size:14px;color:#57534e;max-width:280px;margin-bottom:20px;">Ilovani yuklashda xatolik yuz berdi. Iltimos, qaytadan urinib ko‘ring.</p>
        <button onclick="window.location.reload()" style="background:#DC2626;color:#ffffff;border:none;padding:12px 24px;border-radius:14px;font-weight:700;font-size:14px;cursor:pointer;box-shadow:0 4px 12px rgba(220,38,38,0.25);">Qayta yuklash</button>
      </div>
    `;
  }
}

