/**
 * SAHAR.UZ — JARVIS Client Service
 * Frontend helper for voice recording, speech recognition, audio synthesis and backend API
 * "Sahardan arzon narxlar!"
 */

import { JarvisChatMessage, JarvisCommandResult } from '../types';
import { authService } from './authService';
import { telegramService } from './telegramService';
import { db } from './database';

class JarvisClientService {
  private speechSynth: SpeechSynthesis | null = null;
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private isReauthenticating = false;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.speechSynth = window.speechSynthesis;
    }
  }

  /**
   * Prepares authoritative headers for JARVIS requests
   */
  private getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    // 1. Authoritative Admin Token (from authService or localStorage/sessionStorage)
    const adminToken =
      authService.getAdminToken() ||
      (typeof window !== 'undefined'
        ? localStorage.getItem('sahar_admin_auth_token') ||
          localStorage.getItem('sahar_admin_token') ||
          sessionStorage.getItem('sahar_admin_auth_token') ||
          sessionStorage.getItem('sahar_admin_token')
        : null);

    if (adminToken && adminToken.trim()) {
      headers['Authorization'] = `Bearer ${adminToken.trim()}`;
    }

    // 2. Cryptographic Telegram InitData
    Object.assign(headers, telegramService.getInitDataHeaders());

    // 3. Telegram User ID & Username
    const tgUserId = telegramService.getTelegramUserId();
    if (tgUserId && tgUserId.trim()) {
      headers['X-Telegram-User-Id'] = tgUserId.trim();
    }

    const tgUsername = telegramService.getTelegramUsername();
    if (tgUsername && tgUsername.trim()) {
      headers['X-Telegram-Username'] = encodeURIComponent(tgUsername.trim());
    }

    // 4. Customer ID if available
    try {
      const activeCustomerId = db.getActiveCustomerId();
      if (activeCustomerId && activeCustomerId !== 'guest-local') {
        headers['X-Customer-Id'] = activeCustomerId;
      }
    } catch {}

    return headers;
  }

  /**
   * Formats error message with precise HTTP code classification
   */
  private formatErrorMessage(status: number, serverError?: string): string {
    if (status === 401) {
      return serverError || 'Autentifikatsiya talab qilinadi yoki sessiya muddati tugagan (401 Unauthorized)';
    }
    if (status === 403) {
      return serverError || 'Kechirasiz, ushbu ma’lumot va boshqaruv amallari faqat do‘kon ma’muriyati uchun ruxsat etilgan (403 Forbidden)';
    }
    if (status === 429) {
      return 'So‘rovlar soni me’yordan oshdi. Iltimos, birozdan so‘ng qayta urinib ko‘ring (429 Too Many Requests)';
    }
    if (status >= 500) {
      return serverError || 'Serverda vaqtinchalik xatolik yuz berdi. Iltimos, keyinroq qayta urinib ko‘ring';
    }
    return serverError || `Xatolik yuz berdi (Status: ${status})`;
  }

  /**
   * Attempt a safe one-time re-authentication without infinite retry loops
   */
  private async trySilentReauth(): Promise<boolean> {
    if (this.isReauthenticating) return false;
    this.isReauthenticating = true;
    try {
      const res = await authService.authenticateWithTelegram();
      return Boolean(res?.success);
    } catch {
      return false;
    } finally {
      this.isReauthenticating = false;
    }
  }

  /**
   * Send text prompt to JARVIS
   */
  public async sendCommand(
    prompt: string,
    history: JarvisChatMessage[] = [],
    isRetry = false
  ): Promise<JarvisCommandResult> {
    const formattedHistory = history.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

    const headers = this.getAuthHeaders();

    const res = await fetch('/api/jarvis/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt,
        history: formattedHistory,
        channel: 'web_jarvis',
      }),
    });

    if (!res.ok) {
      // If 401 and we haven't retried yet, attempt one-time re-authentication
      if (res.status === 401 && !isRetry) {
        const reauthed = await this.trySilentReauth();
        if (reauthed) {
          return this.sendCommand(prompt, history, true);
        }
      }

      const err = await res.json().catch(() => ({}));
      throw new Error(this.formatErrorMessage(res.status, err.error));
    }

    return await res.json();
  }

  /**
   * Send recorded audio blob to JARVIS
   */
  public async sendVoice(
    audioBlob: Blob,
    fallbackText: string = '',
    history: JarvisChatMessage[] = [],
    isRetry = false
  ): Promise<JarvisCommandResult & { transcribedText?: string }> {
    const reader = new FileReader();

    const base64Promise = new Promise<string>((resolve, reject) => {
      reader.onloadend = () => {
        const res = reader.result as string;
        const base64 = res.split(',')[1] || '';
        resolve(base64);
      };
      reader.onerror = reject;
    });

    reader.readAsDataURL(audioBlob);
    const audioBase64 = await base64Promise;

    const formattedHistory = history.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
    }));

    const headers = this.getAuthHeaders();

    const res = await fetch('/api/jarvis/voice', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        audioBase64,
        mimeType: audioBlob.type || 'audio/webm',
        fallbackText,
        history: formattedHistory,
      }),
    });

    if (!res.ok) {
      if (res.status === 401 && !isRetry) {
        const reauthed = await this.trySilentReauth();
        if (reauthed) {
          return this.sendVoice(audioBlob, fallbackText, history, true);
        }
      }

      const err = await res.json().catch(() => ({}));
      throw new Error(this.formatErrorMessage(res.status, err.error));
    }

    return await res.json();
  }

  /**
   * Prime / unlock speech synthesis on user gesture for iOS Safari
   */
  public primeSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
      } catch {}
    }
  }

  /**
   * Speaks out response text via Web Speech API
   */
  public speak(text: string, onEnd?: () => void): void {
    if (!this.speechSynth) {
      if (onEnd) onEnd();
      return;
    }

    this.stopSpeaking();

    // Clean text for natural speech
    const clean = text
      .replace(/[*#_`~>\[\]()]/g, '')
      .replace(/•/g, '')
      .replace(/\n+/g, '. ')
      .replace(/so‘m/gi, "so'm")
      .trim();

    if (!clean) {
      if (onEnd) onEnd();
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      // Prefer Uzbek voice, then Russian or English
      const voices = this.speechSynth.getVoices();
      const uzVoice = voices.find((v) => v.lang.startsWith('uz'));
      const ruVoice = voices.find((v) => v.lang.startsWith('ru'));
      const enVoice = voices.find((v) => v.lang.startsWith('en'));

      utterance.voice = uzVoice || ruVoice || enVoice || null;

      let called = false;
      const finish = () => {
        if (!called) {
          called = true;
          this.currentUtterance = null;
          if (onEnd) onEnd();
        }
      };

      utterance.onend = finish;
      utterance.onerror = finish;

      this.currentUtterance = utterance;

      if (this.speechSynth.paused) {
        this.speechSynth.resume();
      }

      this.speechSynth.speak(utterance);

      // Timeout safety: if utterance takes more than 30s
      setTimeout(() => {
        if (this.currentUtterance === utterance) {
          finish();
        }
      }, 30000);
    } catch (e) {
      console.warn('[JARVIS TTS Error]', e);
      if (onEnd) onEnd();
    }
  }

  public stopSpeaking(): void {
    if (this.speechSynth) {
      try {
        this.speechSynth.cancel();
      } catch {}
    }
    this.currentUtterance = null;
  }

  /**
   * Fetch Apple Shortcuts config
   */
  public async getShortcutConfig() {
    const res = await fetch('/api/jarvis/shortcut-config');
    return await res.json();
  }
}

export const jarvisClientService = new JarvisClientService();
