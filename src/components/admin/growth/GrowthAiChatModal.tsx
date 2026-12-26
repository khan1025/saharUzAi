import React, { useState } from 'react';
import { Send, Bot, User, Sparkles, RefreshCw, AlertCircle } from 'lucide-react';
import { saharAiClient, SaharChatMessage } from '../../../services/saharAiClient';
import { DailyPerformanceSummary, GrowthRecommendation } from '../../../types';

export interface GrowthAiChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  summary: DailyPerformanceSummary;
  recommendations: GrowthRecommendation[];
}

export const GrowthAiChatModal: React.FC<GrowthAiChatModalProps> = ({
  isOpen,
  onClose,
  summary,
  recommendations,
}) => {
  const [messages, setMessages] = useState<SaharChatMessage[]>([
    {
      role: 'assistant',
      content: `Salom! Men sizning **SAHAR.UZ Growth & Performance Coach** yordamchingizman. 
Bugungi savdo maqsadimiz **${(summary.todayTarget / 1000000).toFixed(1)} mln so‘m**, hozirgi ko‘rsatkich **${(summary.currentRevenue / 1000000).toFixed(1)} mln so‘m** (${summary.progressPercent}%).

"Bugun savdoni qanday oshiramiz?", "Qaysi tovarlar birga eng ko‘p sotilmoqda?" yoki "O‘rtacha chekni qanday ko‘taraylik?" kabi savollarni berishingiz mumkin.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleSend = async (textToSend?: string) => {
    const q = (textToSend || input).trim();
    if (!q || isLoading) return;

    const userMsg: SaharChatMessage = { role: 'user', content: q };
    const newHistory = [...messages, userMsg];
    setMessages(newHistory);
    setInput('');
    setIsLoading(true);

    try {
      // Inject real context as hidden context prompt
      const contextPrompt: SaharChatMessage = {
        role: 'user',
        content: `[SAHAR_DATA_CONTEXT]
Sana: ${summary.date}
Bugungi maqsad: ${summary.todayTarget} so'm
Hozirgi savdo: ${summary.currentRevenue} so'm
Progress: ${summary.progressPercent}%
Qolgan summa: ${summary.remainingAmount} so'm
Kechagi savdo: ${summary.yesterdayRevenue} so'm
Kechagi avg check: ${summary.yesterdayAverageCheck} so'm
Bugungi avg check: ${summary.currentAverageCheck} so'm
Bugungi xaridorlar: ${summary.currentCustomerCount}
TOP TAVSIYALAR: ${recommendations.slice(0, 3).map((r) => r.title + ': ' + r.action).join(' | ')}
[SAVOL]: ${q}`,
      };

      const res = await saharAiClient.sendMessage([contextPrompt]);
      if (res && res.reply) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.reply,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              'Kechirasiz, javob olishda uzilish bo‘ldi. Tarixiy ma’lumotlarga ko‘ra, o‘rtacha chekni oshirish va lokomotiv tovarlar zaxirasini to‘ldirish eng samarali usul hisoblanadi.',
          },
        ]);
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Xatolik: ${err.message || 'Tarmoq xatosi'}. Iltimos qaytadan urinib ko‘ring.`,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const quickPrompts = [
    'Bugun savdoni qanday oshiramiz?',
    'Kassada qaysi tovarlarni birga taklif qilaylik?',
    'O‘rtacha chek nega pasaygan?',
    'Qoldig‘i kam mahsulotlar nimalar?',
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full h-[85vh] max-h-[640px] flex flex-col shadow-2xl border border-slate-200 dark:border-stone-800 overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 dark:border-stone-800 flex items-center justify-between bg-slate-50 dark:bg-stone-900">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-linear-to-tr from-rose-500 to-red-600 text-white flex items-center justify-center font-bold shadow-xs">
              <Bot className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="font-heading font-black text-sm text-slate-900 dark:text-stone-100 flex items-center gap-1.5">
                <span>AI Business Growth Coach</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              </h3>
              <p className="text-[10px] text-slate-500 dark:text-stone-400">
                Faqat SAHAR.UZ real ma’lumotlari asosida maslahat beradi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-stone-800 hover:bg-slate-300 text-slate-600 dark:text-stone-300 flex items-center justify-center cursor-pointer transition-colors text-xs font-bold"
          >
            ✕
          </button>
        </div>

        {/* Messages Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex gap-2 ${
                m.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {m.role === 'assistant' && (
                <div className="w-7 h-7 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                  🤖
                </div>
              )}
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-red-600 text-white rounded-tr-xs font-medium'
                    : 'bg-slate-100 dark:bg-stone-800 text-slate-800 dark:text-stone-200 rounded-tl-xs border border-slate-200/50 dark:border-stone-700/50'
                }`}
              >
                {m.content}
              </div>
              {m.role === 'user' && (
                <div className="w-7 h-7 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                  <User className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-2 text-slate-400 text-xs py-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-rose-500" />
              <span>AI tahlil qilmoqda...</span>
            </div>
          )}
        </div>

        {/* Quick Prompts Bar */}
        <div className="px-3 py-2 bg-slate-50 dark:bg-stone-900 border-t border-slate-100 dark:border-stone-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {quickPrompts.map((qp, i) => (
            <button
              key={i}
              type="button"
              onClick={() => handleSend(qp)}
              className="px-2.5 py-1 rounded-xl bg-white dark:bg-stone-800 border border-slate-200 dark:border-stone-700 text-[11px] font-medium text-slate-700 dark:text-stone-300 hover:bg-slate-100 whitespace-nowrap cursor-pointer transition-colors"
            >
              {qp}
            </button>
          ))}
        </div>

        {/* Input Bar */}
        <div className="p-3 bg-white dark:bg-stone-900 border-t border-slate-200 dark:border-stone-800 flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSend();
            }}
            placeholder="AI coach'ga savol bering..."
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-stone-700 bg-slate-50 dark:bg-stone-800 text-xs font-medium text-slate-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-red-500/30"
          />
          <button
            type="button"
            onClick={() => handleSend()}
            disabled={!input.trim() || isLoading}
            className="w-10 h-10 rounded-xl bg-linear-to-tr from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer transition-all shadow-xs active:scale-95"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
