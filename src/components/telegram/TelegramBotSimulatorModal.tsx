/**
 * SAHAR.UZ Interactive Telegram Bot Simulator & Diagnostic Center
 * Allows live simulation of @saharUz_bot commands, callbacks, and order workflows
 * "Sahardan arzon narxlar!"
 */

import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Send,
  Bot,
  User,
  ShieldAlert,
  CheckCircle2,
  RefreshCw,
  X,
  Sparkles,
  Terminal,
  Layers,
  ChevronRight,
} from 'lucide-react';

interface SimulatorMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  time: string;
  buttons?: Array<{ text: string; callbackData?: string; url?: string }>;
}

export const TelegramBotSimulatorModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const { customer, language } = useApp();
  const [messages, setMessages] = useState<SimulatorMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [activeTab, setActiveTab] = useState<'chat' | 'diagnostics'>('chat');
  const [diagnosticsData, setDiagnosticsData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [simRole, setSimRole] = useState<'admin' | 'customer'>('admin');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const getSimUser = () => {
    if (simRole === 'admin') {
      return {
        id: Number(customer.telegram_user_id) || 100001,
        first_name: 'Super Admin',
        username: 'sahar_superadmin',
        language_code: 'uz',
      };
    }
    return {
      id: Number(customer.telegram_user_id) || 100002,
      first_name: customer.name.split(' ')[0] || 'Mijoz',
      username: customer.username || 'sahar_user',
      language_code: language || 'uz',
    };
  };

  // Initialize with /start simulation
  useEffect(() => {
    if (isOpen && messages.length === 0) {
      handleSend('/hisob');
    }
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadDiagnostics = async () => {
    try {
      const res = await fetch('/api/telegram/diagnostics');
      if (res.ok) {
        const data = await res.json();
        setDiagnosticsData(data);
      }
    } catch {
      // Fallback
    }
  };

  useEffect(() => {
    if (activeTab === 'diagnostics') {
      loadDiagnostics();
    }
  }, [activeTab]);

  const handleSend = async (customText?: string) => {
    const text = (customText || inputText).trim();
    if (!text) return;

    if (!customText) {
      setInputText('');
    }

    const now = new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
    const userMsg: SimulatorMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text,
      time: now,
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const user = getSimUser();
      const response = await fetch('/api/telegram/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          user,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.responses && data.responses.length > 0) {
          const newBotMsgs: SimulatorMessage[] = data.responses.map((resp: any, idx: number) => {
            let buttons: SimulatorMessage['buttons'] = [];
            if (resp.reply_markup?.inline_keyboard) {
              buttons = resp.reply_markup.inline_keyboard.flat().map((b: any) => ({
                text: b.text,
                callbackData: b.callback_data,
                url: b.url,
              }));
            }
            if (resp.reply_markup?.keyboard) {
              const replyBtns = resp.reply_markup.keyboard.flat().map((b: any) => ({
                text: typeof b === 'string' ? b : b.text,
              }));
              buttons = [...buttons, ...replyBtns];
            }
            return {
              id: `bot_${Date.now()}_${idx}`,
              sender: 'bot',
              text: resp.text,
              time: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
              buttons,
            };
          });

          setMessages((prev) => [...prev, ...newBotMsgs]);
          setIsLoading(false);
          return;
        }

        // Fallback if no captured response
        setTimeout(() => {
          let botReply = `🛒 SAHAR.UZ: Buyruq qabul qilindi: "<b>${text}</b>"`;
          let buttons: SimulatorMessage['buttons'] = [];

          if (text === '/start') {
            botReply = `🛒 <b>SAHAR.UZ</b>\n• <i>Sahardan arzon narxlar!</i>\n\nAssalomu alaykum, <b>${customer.name}</b>! 💜\n\n<b>SAHAR.UZ</b> orqali oziq-ovqat va uy-ro‘zg‘or mahsulotlarini qulay buyurtma qiling.`;
          } else if (text === '/admin' || text === '⚙️ Admin Panel') {
            botReply = `👑 <b>SAHAR.UZ • Administrator Paneli</b>\n\nQuyidagi bo‘limlardan birini tanlang:`;
            buttons = [
              { text: '💰 Hisob-kitob' },
              { text: '📊 Statistika' },
              { text: '📦 Buyurtmalar' },
              { text: '🛍 Mahsulotlar' },
            ];
          }

          const botMsg: SimulatorMessage = {
            id: `bot_${Date.now()}`,
            sender: 'bot',
            text: botReply,
            time: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
            buttons,
          };
          setMessages((prev) => [...prev, botMsg]);
          setIsLoading(false);
        }, 200);
      }
    } catch {
      setIsLoading(false);
    }
  };

  const handleButtonClick = async (btn: { text: string; callbackData?: string; url?: string }) => {
    if (btn.url && btn.url !== '#') {
      const a = document.createElement('a');
      a.href = btn.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return;
    }
    if (btn.callbackData) {
      const now = new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
      const userMsg: SimulatorMessage = {
        id: `usr_${Date.now()}`,
        sender: 'user',
        text: `🔘 ${btn.text}`,
        time: now,
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);

      try {
        const user = getSimUser();
        const response = await fetch('/api/telegram/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            callbackData: btn.callbackData,
            user,
          }),
        });

        if (response.ok) {
          const data = await response.json();
          if (data.responses && data.responses.length > 0) {
            const newBotMsgs: SimulatorMessage[] = data.responses.map((resp: any, idx: number) => {
              let buttons: SimulatorMessage['buttons'] = [];
              if (resp.reply_markup?.inline_keyboard) {
                buttons = resp.reply_markup.inline_keyboard.flat().map((b: any) => ({
                  text: b.text,
                  callbackData: b.callback_data,
                  url: b.url,
                }));
              }
              if (resp.reply_markup?.keyboard) {
                const replyBtns = resp.reply_markup.keyboard.flat().map((b: any) => ({
                  text: typeof b === 'string' ? b : b.text,
                }));
                buttons = [...buttons, ...replyBtns];
              }
              return {
                id: `bot_${Date.now()}_${idx}`,
                sender: 'bot',
                text: resp.text,
                time: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
                buttons,
              };
            });
            setMessages((prev) => [...prev, ...newBotMsgs]);
            setIsLoading(false);
            return;
          }
        }
      } catch {
        // Fallback
      }
      setIsLoading(false);
      return;
    }

    handleSend(btn.text);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in duration-200">
      <div className="bg-stone-900 text-white rounded-3xl max-w-lg w-full h-[620px] shadow-2xl border border-stone-800 flex flex-col overflow-hidden relative">
        {/* Header */}
        <div className="bg-stone-800/80 px-4 py-3 border-b border-stone-700/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0088cc] flex items-center justify-center text-white shadow-md shadow-sky-500/20">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-heading font-extrabold text-sm text-white">SAHAR.UZ Bot</span>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-400 font-bold px-1.5 py-0.5 rounded-full border border-emerald-500/30">
                  Faol
                </span>
              </div>
              <p className="text-[11px] text-stone-400">@saharUz_bot • Simulator</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Role Switcher */}
            <div className="flex items-center bg-stone-950/60 p-0.5 rounded-lg border border-stone-700/60 text-[11px]">
              <button
                onClick={() => setSimRole('admin')}
                className={`px-2 py-1 rounded-md font-bold transition-all ${
                  simRole === 'admin'
                    ? 'bg-amber-500 text-stone-950 shadow-xs'
                    : 'text-stone-400 hover:text-white'
                }`}
                title="Super Admin"
              >
                👑 Super Admin
              </button>
              <button
                onClick={() => setSimRole('customer')}
                className={`px-2 py-1 rounded-md font-bold transition-all ${
                  simRole === 'customer'
                    ? 'bg-[#0088cc] text-white shadow-xs'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                👤 Mijoz
              </button>
            </div>

            <button
              onClick={() => setActiveTab(activeTab === 'chat' ? 'diagnostics' : 'chat')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors ${
                activeTab === 'diagnostics'
                  ? 'bg-amber-500 text-stone-950'
                  : 'bg-stone-700 text-stone-300 hover:bg-stone-600'
              }`}
            >
              {activeTab === 'chat' ? 'Diagnostika' : 'Chat'}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-stone-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab 1: Chat Simulator */}
        {activeTab === 'chat' && (
          <div className="flex-1 flex flex-col overflow-hidden bg-[#0e1621]">
            {/* Quick Command Bar */}
            <div className="bg-stone-800/60 px-3 py-1.5 border-b border-stone-700/40 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                onClick={() => handleSend('/hisob')}
                className="px-2.5 py-1 rounded-md bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500 hover:text-stone-950 text-[11px] font-bold transition-colors shrink-0 border border-emerald-500/40"
              >
                💰 /hisob
              </button>
              <button
                onClick={() => handleSend('➕ Tovar kirimi (Prixod)')}
                className="px-2.5 py-1 rounded-md bg-stone-700/70 hover:bg-purple-600 hover:text-white text-[11px] font-bold text-stone-300 transition-colors shrink-0"
              >
                ➕ Prixod
              </button>
              <button
                onClick={() => handleSend('💵 Kassa holati')}
                className="px-2.5 py-1 rounded-md bg-stone-700/70 hover:bg-emerald-600 hover:text-white text-[11px] font-bold text-stone-300 transition-colors shrink-0"
              >
                💵 Kassa
              </button>
              <button
                onClick={() => handleSend('🔒 Kunni yopish (Z-Otchyot)')}
                className="px-2.5 py-1 rounded-md bg-rose-500/20 text-rose-300 hover:bg-rose-500 hover:text-white text-[11px] font-bold transition-colors shrink-0 border border-rose-500/30"
              >
                🔒 Z-Otchyot
              </button>
              <button
                onClick={() => handleSend('📈 Moliyaviy hisobot')}
                className="px-2.5 py-1 rounded-md bg-stone-700/70 hover:bg-blue-600 hover:text-white text-[11px] font-bold text-stone-300 transition-colors shrink-0"
              >
                📈 Hisobot
              </button>
              <button
                onClick={() => handleSend('/admin')}
                className="px-2.5 py-1 rounded-md bg-amber-500/20 text-amber-300 hover:bg-amber-500 hover:text-stone-950 text-[11px] font-bold transition-colors shrink-0 border border-amber-500/30"
              >
                👑 /admin
              </button>
              <button
                onClick={() => handleSend('/start')}
                className="px-2.5 py-1 rounded-md bg-stone-700/70 hover:bg-[#0088cc] hover:text-white text-[11px] font-bold text-stone-300 transition-colors shrink-0"
              >
                /start
              </button>
            </div>

            {/* Messages Area */}
            <div className="flex-1 p-4 overflow-y-auto space-y-3">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.sender === 'user' ? 'items-end' : 'items-start'
                  } animate-in fade-in slide-in-from-bottom-1`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl p-3 text-xs leading-relaxed ${
                      msg.sender === 'user'
                        ? 'bg-[#2b5278] text-white rounded-br-none'
                        : 'bg-[#182533] text-stone-100 border border-stone-700/40 rounded-bl-none shadow-md'
                    }`}
                  >
                    <div
                      dangerouslySetInnerHTML={{
                        __html: msg.text.replace(/\n/g, '<br/>'),
                      }}
                    />

                    {/* Inline action buttons */}
                    {msg.buttons && msg.buttons.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-white/10 grid grid-cols-2 gap-1.5">
                        {msg.buttons.map((btn, idx) => (
                          <button
                            key={idx}
                            onClick={() => handleButtonClick(btn)}
                            className="w-full py-1.5 px-2 bg-[#2b5278]/60 hover:bg-[#0088cc] text-[11px] font-bold text-white rounded-lg transition-colors text-center truncate border border-white/10"
                          >
                            {btn.text}
                          </button>
                        ))}
                      </div>
                    )}

                    <div
                      className={`text-[9px] mt-1 text-right ${
                        msg.sender === 'user' ? 'text-blue-200' : 'text-stone-400'
                      }`}
                    >
                      {msg.time}
                    </div>
                  </div>
                </div>
              ))}

              {isLoading && (
                <div className="flex items-center gap-1.5 text-stone-400 text-xs italic">
                  <div className="w-2 h-2 rounded-full bg-[#0088cc] animate-ping" />
                  Bot javob qaytarmoqda...
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar */}
            <div className="p-3 bg-stone-800/80 border-t border-stone-700/60 flex items-center gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder="Xabar yoki buyruq yozing (/start, /admin, 📦 Buyurtmalarim)..."
                className="flex-1 bg-stone-900 border border-stone-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-stone-400 focus:outline-none focus:border-[#0088cc]"
              />
              <button
                onClick={() => handleSend()}
                disabled={!inputText.trim()}
                className="p-2.5 bg-[#0088cc] hover:bg-[#0077b5] disabled:opacity-50 text-white rounded-xl transition-all shadow-md"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>

            {/* Telegram Custom Reply Keyboard (Doimiy pastki tugmalar) */}
            <div className="p-2.5 bg-[#17212b] border-t border-stone-800 flex flex-col gap-1.5 shrink-0">
              {/* Row 1: Full width Buyurtma berish */}
              <button
                onClick={() => {
                  onClose();
                }}
                className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-bold text-xs rounded-xl shadow-md flex items-center justify-center gap-2 transition-all"
              >
                <span>🛒</span>
                <span>Buyurtma berish</span>
              </button>

              {/* Row 2: Profil | Operator bilan bog'lanish */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => handleSend('👤 Profil')}
                  className="py-2 px-2 bg-[#242f3d] hover:bg-[#2b5278] active:scale-[0.98] text-stone-200 hover:text-white text-[11px] font-medium rounded-xl border border-stone-700/50 flex items-center justify-center gap-1.5 transition-all truncate"
                >
                  <span>👤</span>
                  <span>Profil</span>
                </button>
                <button
                  onClick={() => handleSend('☎️ Operator bilan bog‘lanish')}
                  className="py-2 px-2 bg-[#242f3d] hover:bg-[#2b5278] active:scale-[0.98] text-stone-200 hover:text-white text-[11px] font-medium rounded-xl border border-stone-700/50 flex items-center justify-center gap-1.5 transition-all truncate"
                >
                  <span>☎️</span>
                  <span className="truncate">Operator bilan bog‘lanish</span>
                </button>
              </div>

              {/* Row 3: O'zbekcha | Русский */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => handleSend('🇺🇿 O‘zbekcha')}
                  className="py-2 px-2 bg-[#242f3d] hover:bg-[#2b5278] active:scale-[0.98] text-stone-200 hover:text-white text-[11px] font-medium rounded-xl border border-stone-700/50 flex items-center justify-center gap-1.5 transition-all"
                >
                  <span>🇺🇿</span>
                  <span>O‘zbekcha</span>
                </button>
                <button
                  onClick={() => handleSend('🇷🇺 Русский')}
                  className="py-2 px-2 bg-[#242f3d] hover:bg-[#2b5278] active:scale-[0.98] text-stone-200 hover:text-white text-[11px] font-medium rounded-xl border border-stone-700/50 flex items-center justify-center gap-1.5 transition-all"
                >
                  <span>🇷🇺</span>
                  <span>Русский</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Diagnostics & System Checks */}
        {activeTab === 'diagnostics' && (
          <div className="flex-1 p-4 overflow-y-auto bg-stone-950 space-y-4">
            <div className="bg-stone-900 rounded-2xl p-4 border border-stone-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-heading font-bold text-xs uppercase tracking-wider text-stone-400">
                  Tizim Tekshiruvi
                </span>
                <button
                  onClick={loadDiagnostics}
                  className="p-1 text-stone-400 hover:text-white rounded-md hover:bg-stone-800"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {diagnosticsData?.checks ? (
                <div className="space-y-2">
                  {diagnosticsData.checks.map((chk: any, idx: number) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2.5 p-2.5 rounded-xl bg-stone-800/50 border border-stone-800"
                    >
                      <CheckCircle2
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          chk.status === 'ok'
                            ? 'text-emerald-400'
                            : chk.status === 'warning'
                            ? 'text-amber-400'
                            : 'text-sky-400'
                        }`}
                      />
                      <div>
                        <div className="text-xs font-bold text-white">{chk.name}</div>
                        <div className="text-[11px] text-stone-400 mt-0.5">{chk.message}</div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-stone-500 italic">Tekshiruv ma’lumotlari yuklanmoqda...</div>
              )}
            </div>

            <div className="bg-stone-900 rounded-2xl p-4 border border-stone-800 text-xs space-y-2 text-stone-300">
              <div className="font-bold text-white mb-1">🔐 Xavfsizlik & Token Qoidasi:</div>
              <p className="text-[11px] text-stone-400">
                1. Token hech qachon mijoz brauzeriga uzatilmaydi va faqat serverdagi <code>process.env.TELEGRAM_BOT_TOKEN</code> orqali boshqariladi.
              </p>
              <p className="text-[11px] text-stone-400">
                2. Barcha narxlar va buyurtma summalari faqat serverdagi katalog bazasi asosida hisoblanadi.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
