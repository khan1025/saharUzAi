import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X,
  Sparkles,
  Bot,
  Smartphone,
  SendHorizonal,
  Zap,
  TrendingUp,
  DollarSign,
  Package,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Copy,
  ExternalLink,
  ChevronRight,
  Radio,
  Share2,
} from 'lucide-react';
import { jarvisClientService } from '../../../services/jarvisClientService';
import { JarvisChatMessage, JarvisActionExecution } from '../../../types';

interface JarvisAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  adminName?: string;
  onNavigateToModule?: (moduleId: string) => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const JarvisAssistantModal: React.FC<JarvisAssistantModalProps> = ({
  isOpen,
  onClose,
  adminName = 'Janob',
  onNavigateToModule,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<'assistant' | 'outside_access'>('assistant');
  const [messages, setMessages] = useState<JarvisChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `Salom, ${adminName}! Men JARVIS — sizning shaxsiy biznes assistentingizman. Qaysi buyruqni bajaramiz? Ovozli yoki matnli topshiriq berishingiz mumkin.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [shortcutConfig, setShortcutConfig] = useState<any>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const speechRecognitionRef = useRef<any>(null);

  // Auto scroll to bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen]);

  // Load Apple Shortcuts config
  useEffect(() => {
    if (isOpen && !shortcutConfig) {
      jarvisClientService.getShortcutConfig().then((res) => {
        if (res?.config) setShortcutConfig(res.config);
      }).catch(() => {});
    }
  }, [isOpen, shortcutConfig]);

  // Clean up on unmount or close
  useEffect(() => {
    if (!isOpen) {
      stopRecording();
      jarvisClientService.stopSpeaking();
      setIsSpeaking(false);
    }
  }, [isOpen]);

  // Fast suggestion queries based on SAHAR.UZ requirements
  const quickSuggestions = [
    { text: 'Bugungi savdo qancha?', icon: TrendingUp },
    { text: 'Bugungi maqsadimiz qancha?', icon: TrendingUp },
    { text: 'Hozir kassada qancha naqd pul bor?', icon: DollarSign },
    { text: 'Bugungi sof foyda qancha?', icon: DollarSign },
    { text: 'Qaysi mahsulotlar kam qoldi?', icon: Package },
    { text: 'Qaysi tovarlarni buyurtma qilish kerak?', icon: AlertTriangle },
    { text: 'Bugun savdoni oshirish uchun nima qilamiz?', icon: Zap },
    { text: 'Qaysi mahsulotlar ko‘p sotilmoqda?', icon: Sparkles },
    { text: 'Kechagi savdo bilan bugungi savdo o‘rtasida qanday farq bor?', icon: TrendingUp },
  ];

  // Handle Text Submission
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputValue).trim();
    if (!text || isLoading) return;

    // Prime iOS speech synthesis on user touch
    jarvisClientService.primeSpeech();

    setInputValue('');
    const userMsg: JarvisChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const result = await jarvisClientService.sendCommand(text, messages);

      const assistantMsg: JarvisChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: result.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        actionsExecuted: result.actions,
      };

      setMessages((prev) => [...prev, assistantMsg]);

      // Voice response
      if (!isMuted && result.spokenReply) {
        setIsSpeaking(true);
        jarvisClientService.speak(result.spokenReply, () => {
          setIsSpeaking(false);
        });
      }
    } catch (err: any) {
      const errorMsg: JarvisChatMessage = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content: `Xatolik: ${err.message || 'Server bilan bog‘lanib bo‘lmadi'}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  // Start Voice Recording (Optimized for iPhone Safari, Telegram Mini App & Android)
  const startRecording = async () => {
    try {
      setIsSpeaking(false);
      jarvisClientService.stopSpeaking();
      jarvisClientService.primeSpeech();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast?.('Qurilmangizda audio yozib olish imkoniyati topilmadi', 'error');
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      audioChunksRef.current = [];

      // Detect supported MIME type dynamically for iOS Safari / Chrome / Telegram
      let selectedMimeType = 'audio/webm';
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          selectedMimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/webm')) {
          selectedMimeType = 'audio/webm';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          selectedMimeType = 'audio/mp4';
        } else if (MediaRecorder.isTypeSupported('audio/aac')) {
          selectedMimeType = 'audio/aac';
        } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
          selectedMimeType = 'audio/ogg';
        }
      }

      const recorderOptions = selectedMimeType ? { mimeType: selectedMimeType } : undefined;
      const mediaRecorder = new MediaRecorder(stream, recorderOptions);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const actualMime = mediaRecorder.mimeType || selectedMimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: actualMime });
        stream.getTracks().forEach((track) => track.stop());

        // Process recorded audio if not empty
        if (audioBlob.size > 200) {
          await handleAudioRecorded(audioBlob);
        } else if (inputValue.trim()) {
          handleSendMessage(inputValue.trim());
        }
      };

      mediaRecorder.start(250); // Small slices ensure robust data collection on iOS
      setIsRecording(true);
      setRecordingSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      // Web Speech recognition in parallel for instant client-side speech preview
      if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
        try {
          const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
          const recognition = new SpeechRec();
          recognition.lang = 'uz-UZ';
          recognition.continuous = false;
          recognition.interimResults = true;

          recognition.onresult = (event: any) => {
            const transcript = Array.from(event.results)
              .map((res: any) => res[0].transcript)
              .join('');
            if (transcript) {
              setInputValue(transcript);
            }
          };

          recognition.start();
          speechRecognitionRef.current = recognition;
        } catch {
          // Ignore Web Speech API initialization errors
        }
      }
    } catch (err: any) {
      console.warn('Microphone permission error:', err);
      let errMsg = 'Mikrofonga ruxsat berilmadi';
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        errMsg = 'Mikrofon ruxsati rad etildi. Iltimos, qurilma yoki Telegram sozlamalarida mikrofonga ruxsat bering.';
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        errMsg = 'Qurilmangizda mikrofon topilmadi.';
      }
      showToast?.(errMsg, 'error');
    }
  };

  // Stop Recording
  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.stop();
      } catch (e) {}
      speechRecognitionRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  // Handle Recorded Audio
  const handleAudioRecorded = async (blob: Blob) => {
    setIsLoading(true);
    const fallbackText = inputValue.trim();

    try {
      const result = await jarvisClientService.sendVoice(blob, fallbackText, messages);
      const recognized = result.transcribedText || fallbackText || 'Ovozli buyruq';

      const userMsg: JarvisChatMessage = {
        id: `user-voice-${Date.now()}`,
        role: 'user',
        content: `🎙 ${recognized}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const assistantMsg: JarvisChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: result.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        actionsExecuted: result.actions,
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);

      if (!isMuted && result.spokenReply) {
        setIsSpeaking(true);
        jarvisClientService.speak(result.spokenReply, () => {
          setIsSpeaking(false);
        });
      }
    } catch (err: any) {
      // If voice upload fails, use fallback text if available
      if (fallbackText) {
        handleSendMessage(fallbackText);
      } else {
        showToast?.('Ovozli xabarni tanib bo‘lmadi', 'error');
      }
    } finally {
      setIsLoading(false);
      setInputValue('');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="bg-[#0B0F19] text-white w-full max-w-2xl h-[92vh] max-h-[820px] rounded-3xl border border-cyan-500/30 shadow-[0_0_50px_rgba(6,182,212,0.25)] flex flex-col overflow-hidden relative font-sans">
        {/* Holographic Glowing Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-gradient-to-r from-[#0F172A] via-[#1E1B4B] to-[#0F172A] border-b border-cyan-500/20 flex items-center justify-between relative z-10 shrink-0">
          <div className="flex items-center gap-3">
            {/* Spinning Neon Core Indicator */}
            <div className="relative w-10 h-10 rounded-2xl bg-cyan-950/80 border border-cyan-400/50 flex items-center justify-center shadow-[0_0_15px_rgba(34,211,238,0.5)]">
              <Bot className="w-5 h-5 text-cyan-400 animate-pulse" />
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-black animate-ping" />
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-teal-200 to-white">
                  JARVIS
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-cyan-950 text-cyan-300 border border-cyan-500/40">
                  AI Personal Coach
                </span>
              </div>
              <p className="text-[11px] text-cyan-300/70 font-mono">
                SAHAR.UZ Executive Voice & Business Intelligence
              </p>
            </div>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Mute / Unmute Voice Toggle */}
            <button
              type="button"
              onClick={() => {
                const nextMuted = !isMuted;
                setIsMuted(nextMuted);
                if (nextMuted) jarvisClientService.stopSpeaking();
              }}
              className={`p-2 rounded-xl transition-all cursor-pointer ${
                isMuted
                  ? 'bg-slate-800 text-slate-400 hover:text-white'
                  : 'bg-cyan-950/80 text-cyan-400 border border-cyan-500/30 shadow-[0_0_10px_rgba(34,211,238,0.2)]'
              }`}
              title={isMuted ? 'Ovozli javob yoqish' : 'Ovozli javobni o‘chirish'}
            >
              {isMuted ? <VolumeX className="w-4.5 h-4.5" /> : <Volume2 className="w-4.5 h-4.5" />}
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs (Assistant vs External iPhone/Telegram) */}
        <div className="flex items-center bg-[#070B14] px-4 py-1.5 border-b border-cyan-500/10 text-xs shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('assistant')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
              activeTab === 'assistant'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>JARVIS Konsoli</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('outside_access')}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
              activeTab === 'outside_access'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>SAHAR.UZ’dan Tashqarida (iPhone & Telegram)</span>
          </button>
        </div>

        {/* TAB 1: JARVIS AI ASSISTANT CONSOLE */}
        {activeTab === 'assistant' ? (
          <>
            {/* Holographic Glowing Orb Visualizer when speaking or listening */}
            <div className="py-2.5 px-4 bg-gradient-to-b from-[#0B0F19] to-[#080D1A] border-b border-cyan-950 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                {/* Visualizer Orb */}
                <div className="relative w-8 h-8 rounded-full flex items-center justify-center">
                  <div
                    className={`absolute inset-0 rounded-full transition-all duration-300 ${
                      isSpeaking
                        ? 'bg-cyan-500/40 animate-ping'
                        : isRecording
                        ? 'bg-red-500/40 animate-ping'
                        : 'bg-cyan-900/30'
                    }`}
                  />
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center border shadow-inner transition-colors ${
                      isSpeaking
                        ? 'bg-cyan-500 border-cyan-300 shadow-[0_0_15px_#22d3ee]'
                        : isRecording
                        ? 'bg-red-600 border-red-300 shadow-[0_0_15px_#ef4444]'
                        : 'bg-slate-900 border-cyan-700/50'
                    }`}
                  >
                    <Radio
                      className={`w-3.5 h-3.5 ${
                        isSpeaking || isRecording ? 'text-white animate-spin' : 'text-cyan-400'
                      }`}
                    />
                  </div>
                </div>

                <div className="text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-cyan-200">
                      {isSpeaking
                        ? 'JARVIS ovozli javob bermoqda...'
                        : isRecording
                        ? `Sizni tinglamoqdaman (${recordingSeconds}s)...`
                        : 'JARVIS buyruqqa tayyor'}
                    </span>
                    {isSpeaking && (
                      <button
                        type="button"
                        onClick={() => {
                          jarvisClientService.stopSpeaking();
                          setIsSpeaking(false);
                        }}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30 hover:bg-rose-500/40 cursor-pointer transition-colors"
                      >
                        To‘xtatish
                      </button>
                    )}
                  </div>
                  <span className="block text-[10px] text-slate-400 font-mono">
                    Model: Google Gemini 3.8 Flash & Live Engine
                  </span>
                </div>
              </div>

              {/* Soundwave Simulation Graphic */}
              <div className="flex items-center gap-1 h-5">
                {[4, 12, 18, 9, 14, 20, 8, 15, 6].map((h, i) => (
                  <div
                    key={i}
                    style={{
                      height: isSpeaking || isRecording ? `${h}px` : '4px',
                    }}
                    className={`w-1 rounded-full transition-all duration-150 ${
                      isSpeaking
                        ? 'bg-cyan-400'
                        : isRecording
                        ? 'bg-red-400'
                        : 'bg-slate-700'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Chat Messages Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 scrollbar-thin scrollbar-thumb-cyan-900">
              {messages.map((m) => {
                const isAssistant = m.role === 'assistant';
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isAssistant ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed shadow-md backdrop-blur-md ${
                        isAssistant
                          ? 'bg-gradient-to-br from-[#131C31] to-[#0F172A] border border-cyan-500/20 text-slate-100 rounded-tl-sm'
                          : 'bg-gradient-to-r from-red-600 to-rose-700 text-white rounded-tr-sm shadow-[0_0_15px_rgba(225,29,72,0.3)]'
                      }`}
                    >
                      {/* Message Content */}
                      <div className="whitespace-pre-line font-sans">{m.content}</div>

                      {/* Action Badges / Cards */}
                      {m.actionsExecuted && m.actionsExecuted.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-cyan-500/20 space-y-1.5">
                          {m.actionsExecuted.map((act, idx) => (
                            <div
                              key={idx}
                              className="bg-black/40 rounded-xl p-2.5 border border-cyan-400/30 flex items-center justify-between text-xs"
                            >
                              <div className="flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                <span className="font-bold text-cyan-200">{act.summary}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <span className="block text-[9px] text-right mt-1.5 text-slate-400 opacity-70">
                        {m.timestamp}
                      </span>
                    </div>
                  </div>
                );
              })}

              {isLoading && (
                <div className="flex items-center gap-2 text-xs text-cyan-300 p-2 rounded-xl bg-cyan-950/40 border border-cyan-500/20 w-fit">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>JARVIS o‘ylamoqda va SAHAR.UZ ma’lumotlarini tahlil qilmoqda...</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Fast Contextual Suggestion Chips */}
            <div className="px-3 sm:px-4 py-1.5 bg-[#070B14] border-t border-cyan-500/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              <span className="text-[10px] text-cyan-400 font-bold shrink-0">Tezkor:</span>
              {quickSuggestions.map((sug, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSendMessage(sug.text)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-cyan-950/80 text-[11px] text-slate-300 hover:text-cyan-200 border border-cyan-500/20 whitespace-nowrap transition-all cursor-pointer shrink-0"
                >
                  {sug.text}
                </button>
              ))}
            </div>

            {/* Bottom Controls: Microphone & Input Form */}
            <div className="p-3 sm:p-4 bg-[#0A0F1C] border-t border-cyan-500/20 shrink-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                {/* Voice Record Button */}
                <button
                  type="button"
                  onClick={isRecording ? stopRecording : startRecording}
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                    isRecording
                      ? 'bg-red-600 text-white animate-pulse shadow-[0_0_20px_#ef4444]'
                      : 'bg-gradient-to-br from-cyan-500 to-blue-600 text-white hover:scale-105 shadow-[0_0_15px_rgba(6,182,212,0.4)]'
                  }`}
                  title={isRecording ? 'Ovozni yakunlash' : 'Ovozli gapirish (Mikrofon)'}
                >
                  {isRecording ? (
                    <MicOff className="w-5 h-5 text-white" />
                  ) : (
                    <Mic className="w-5 h-5 text-white" />
                  )}
                </button>

                {/* Text Input */}
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder={
                      isRecording
                        ? 'Sizni eshityapman...'
                        : 'JARVIS’ga buyruq bering (masalan: "Bugungi savdo qancha?")...'
                    }
                    className="w-full bg-[#111827] text-white text-xs sm:text-sm rounded-2xl pl-4 pr-11 py-3 border border-cyan-500/30 focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 outline-hidden placeholder:text-slate-500 transition-all font-sans"
                  />
                  <button
                    type="submit"
                    disabled={!inputValue.trim() || isLoading}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-xl text-cyan-400 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>
          </>
        ) : (
          /* TAB 2: EXTERNAL ACCESS (IPHONE SHORTCUTS & TELEGRAM BOT) */
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 text-slate-200">
            {/* Telegram Bot Card */}
            <div className="bg-gradient-to-br from-[#111C38] to-[#0E1529] rounded-3xl p-5 border border-sky-500/30 shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/20 border border-sky-400/50 flex items-center justify-center text-sky-400 shadow-[0_0_15px_rgba(56,189,248,0.3)]">
                    <SendHorizonal className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-white">Telegram JARVIS Bot</h3>
                    <p className="text-xs text-sky-300">
                      Ilovani ochmasdan, Telegram orqali ovozli boshqaruv
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Faol 24/7
                </span>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                Siz SAHAR.UZ botiga to‘g‘ridan-to‘g‘ri ovozli xabar (voice note) yuborishingiz mumkin. JARVIS sizning ovozingizni tahlil qilib, kerakli amalni bajaradi va javobni ham matn, ham ovozli xabar ko‘rinishida Telegram’da qaytaradi.
              </p>

              <div className="bg-black/40 rounded-2xl p-3 border border-sky-500/20 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                    Rasmiy Telegram Bot:
                  </span>
                  <span className="text-sm font-bold text-sky-300">@saharUz_bot</span>
                </div>
                <a
                  href="https://t.me/saharUz_bot"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-md"
                >
                  <span>Botni ochish</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* iPhone Apple Shortcuts Card */}
            <div className="bg-gradient-to-br from-[#1A1A2E] to-[#121226] rounded-3xl p-5 border border-purple-500/30 shadow-lg space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-purple-500/20 border border-purple-400/50 flex items-center justify-center text-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.3)]">
                    <Smartphone className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-white">iPhone & Siri Integratsiyasi</h3>
                    <p className="text-xs text-purple-300">
                      Apple Shortcuts & Action Button orqali 1 bosishda chaqirish
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  Apple Intents
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <p className="text-slate-300 leading-relaxed">
                  iPhone 15 Pro / 16 Action Button tugmasiga yoki Siri’ga «Sahar Jarvis» buyrug‘ini biriktiring. Cho‘ntagingizdan telefonni olmasdan, AirPods orqali ham to‘liq nazorat qiling:
                </p>

                {shortcutConfig?.steps && (
                  <div className="space-y-2.5 pt-2">
                    {shortcutConfig.steps.map((st: any) => (
                      <div
                        key={st.step}
                        className="bg-black/30 p-3 rounded-xl border border-purple-500/20 flex gap-3 items-start"
                      >
                        <span className="w-5 h-5 rounded-full bg-purple-600 text-white font-black text-[10px] flex items-center justify-center shrink-0">
                          {st.step}
                        </span>
                        <div>
                          <p className="font-bold text-purple-200">{st.title}</p>
                          <p className="text-[11px] text-slate-400 whitespace-pre-line mt-0.5">
                            {st.instruction}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Webhook Endpoint Box with Copy Button */}
              <div className="bg-black/50 p-3 rounded-2xl border border-purple-500/30 flex items-center justify-between">
                <div className="min-w-0 pr-2">
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider block">
                    Apple Shortcuts Webhook URL:
                  </span>
                  <span className="text-xs font-mono text-purple-300 truncate block">
                    {shortcutConfig?.webhookUrl || '/api/jarvis/shortcut'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (shortcutConfig?.webhookUrl) {
                      navigator.clipboard.writeText(shortcutConfig.webhookUrl);
                      showToast?.('URL nusxalandi', 'success');
                    }
                  }}
                  className="p-2 rounded-xl bg-purple-950 hover:bg-purple-900 text-purple-300 border border-purple-500/40 shrink-0 cursor-pointer"
                  title="Nusxalash"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
