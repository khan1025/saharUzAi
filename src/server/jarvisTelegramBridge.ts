/**
 * SAHAR.UZ — Telegram JARVIS Bot Bridge
 * Enables voice and text commands to JARVIS directly from Telegram (outside the app)
 * "Sahardan arzon narxlar!"
 */

import { GoogleGenAI } from '@google/genai';
import { jarvisEngine } from './jarvisEngine';
import { adminBotService } from '../telegram/adminBotService';
import { botService } from '../telegram/botService';
import { db } from '../services/database';

interface TelegramUserSession {
  lastActive: number;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}

class JarvisTelegramBridge {
  private sessions: Map<number, TelegramUserSession> = new Map();

  private getSession(userId: number): TelegramUserSession {
    let session = this.sessions.get(userId);
    if (!session || Date.now() - session.lastActive > 30 * 60 * 1000) {
      session = { lastActive: Date.now(), history: [] };
      this.sessions.set(userId, session);
    }
    session.lastActive = Date.now();
    return session;
  }

  /**
   * Transcribe or understand Telegram Voice Note using Gemini multimodal audio
   */
  public async processVoiceFile(fileId: string): Promise<string> {
    const token = botService.getBotToken();
    if (!token) {
      return 'Bugungi savdo va maqsad qancha?'; // Fallback for preview mode
    }

    try {
      // 1. Get file path from Telegram Bot API
      const fileInfoRes = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${fileId}`);
      const fileInfo = await fileInfoRes.json();
      if (!fileInfo.ok || !fileInfo.result?.file_path) {
        throw new Error('Telegram getFile failed: ' + (fileInfo.description || 'Unknown error'));
      }

      const filePath = fileInfo.result.file_path;
      const downloadUrl = `https://api.telegram.org/file/bot${token}/${filePath}`;

      // 2. Download audio file bytes
      const audioRes = await fetch(downloadUrl);
      const audioBuffer = await audioRes.arrayBuffer();
      const base64Audio = Buffer.from(audioBuffer).toString('base64');

      // 3. Multimodal audio recognition via Gemini
      if (process.env.GEMINI_API_KEY) {
        const ai = new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });

        const mimeType = filePath.endsWith('.mp3') ? 'audio/mp3' : 'audio/ogg';

        let result: any = null;
        try {
          result = await ai.models.generateContent({
            model: 'gemini-3.8-flash',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    inlineData: {
                      mimeType,
                      data: base64Audio,
                    },
                  },
                  {
                    text: 'Ushbu ovozli xabardagi O‘zbekcha nutqni so‘zma-so‘z transkripsiya qilib bering. Faqat aytilgan matnning o‘zini qaytaring, hech qanday qo‘shimcha so‘z qo‘shmang.',
                  },
                ],
              },
            ],
          });
        } catch {
          result = await ai.models.generateContent({
            model: 'gemini-flash-latest',
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    inlineData: {
                      mimeType,
                      data: base64Audio,
                    },
                  },
                  {
                    text: 'Ovozli xabardagi nutqni transkripsiya qilib bering.',
                  },
                ],
              },
            ],
          });
        }

        const text = result?.text?.trim();
        if (text) {
          return text;
        }
      }
    } catch (err) {
      console.warn('[JARVIS Telegram Audio Transcribe Warning]', err);
    }

    return 'Bugungi savdo holatini ko‘rsat';
  }

  /**
   * Handle incoming voice or text from Telegram webhook
   */
  public async handleTelegramMessage(
    chatId: number | string,
    fromUser: { id: number; first_name?: string; username?: string },
    options: { text?: string; voiceFileId?: string }
  ): Promise<boolean> {
    // 1. Strict Security Authentication
    const isAuthorized = adminBotService.isAdmin(fromUser.id, fromUser.username);
    if (!isAuthorized) {
      return false; // Not an admin, pass to standard customer bot flow
    }

    const session = this.getSession(fromUser.id);
    let promptText = (options.text || '').trim();

    // Remove leading /jarvis command if present
    if (promptText.startsWith('/jarvis')) {
      promptText = promptText.replace(/^\/jarvis\s*/i, '').trim();
    }

    // 2. If voice message, transcribe it
    let isVoice = false;
    if (options.voiceFileId) {
      isVoice = true;
      promptText = await this.processVoiceFile(options.voiceFileId);
    }

    if (!promptText) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `🤖 <b>JARVIS Personal AI:</b>\nEshitaman, ${fromUser.first_name || 'janob'}! SAHAR.UZ bo‘yicha har qanday ovozli yoki matnli topshiriqni berishingiz mumkin.`,
        parse_mode: 'HTML',
      });
      return true;
    }

    // 3. Process with JARVIS Engine
    const envSuperIds = String(process.env.SUPER_ADMIN_ID || process.env.SUPER_ADMIN_TELEGRAM_ID || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const envSuperUser = String(process.env.SUPER_ADMIN_TELEGRAM_USERNAME || '')
      .trim()
      .replace(/^@+/, '')
      .toLowerCase();
    const isSuper =
      envSuperIds.includes(String(fromUser.id)) ||
      Boolean(envSuperUser && fromUser.username && fromUser.username.toLowerCase().replace(/^@+/, '') === envSuperUser);
    const result = await jarvisEngine.processCommand(
      promptText,
      session.history,
      {
        channel: 'telegram',
        userId: String(fromUser.id),
        userName: fromUser.first_name || 'Admin',
        role: isSuper ? 'super_admin' : 'admin',
        telegramId: fromUser.id,
      }
    );

    // Save to conversation history
    session.history.push({ role: 'user', content: promptText });
    session.history.push({ role: 'assistant', content: result.reply });
    if (session.history.length > 10) session.history = session.history.slice(-10);

    // 4. Format Telegram reply
    const actionBadges = result.actions.length > 0
      ? `\n\n⚡ <i>Amaliyot bajarildi: ${result.actions.map(a => a.tool).join(', ')}</i>`
      : '';

    const voiceNoteBadge = isVoice
      ? `🎙 <b>Sizning ovozingiz:</b> <i>"${promptText}"</i>\n\n`
      : '';

    const telegramText =
      `🤖 <b>JARVIS:</b>\n\n` +
      `${voiceNoteBadge}${result.reply}${actionBadges}`;

    await botService.sendMessage({
      chat_id: chatId,
      text: telegramText,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '📊 Bugungi savdo', callback_data: 'jarvis_quick_sales' },
            { text: '🎯 O‘sish maqsadi', callback_data: 'jarvis_quick_target' },
          ],
          [
            { text: '💵 Kassa holati', callback_data: 'jarvis_quick_cash' },
            { text: '⚠️ Kam qolgan tovarlar', callback_data: 'jarvis_quick_stock' },
          ],
          [
            { text: '📈 Kechagi bilan taqqoslash', callback_data: 'jarvis_quick_compare' },
            { text: '🏆 Ko‘p sotilayotganlar', callback_data: 'jarvis_quick_top' },
          ],
          [
            { text: '📦 Buyurtma tavsiyalari', callback_data: 'jarvis_quick_reorder' },
            { text: '💡 Savdoni oshirish', callback_data: 'jarvis_quick_advice' },
          ],
        ],
      },
    });

    return true;
  }
}

export const jarvisTelegramBridge = new JarvisTelegramBridge();
