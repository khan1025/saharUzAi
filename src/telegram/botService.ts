/**
 * SAHAR.UZ Telegram Bot API Service
 * Handles outbound requests to Telegram Bot API (https://api.telegram.org/bot<TOKEN>)
 * Target Bot: @saharUz_bot
 */

import dns from 'node:dns';
import {
  BotSendMessageOptions,
  BotEditMessageOptions,
  TelegramMessage,
} from './types';

// Prioritize IPv4 for Telegram Bot API DNS resolution in container environments
try {
  if (typeof (dns as any).setDefaultResultOrder === 'function') {
    (dns as any).setDefaultResultOrder('ipv4first');
  }
} catch {
  // safe fallback
}

export class TelegramBotService {
  private simulationListeners: Array<(msg: BotSendMessageOptions) => void> = [];

  public onSimulatedMessage(listener: (msg: BotSendMessageOptions) => void): () => void {
    this.simulationListeners.push(listener);
    return () => {
      this.simulationListeners = this.simulationListeners.filter((l) => l !== listener);
    };
  }

  public getBotToken(): string | undefined {
    if (typeof process !== 'undefined' && process.env) {
      return process.env.TELEGRAM_BOT_TOKEN;
    }
    return undefined;
  }

  public isConfigured(): boolean {
    const token = this.getBotToken();
    return Boolean(token && token.trim().length > 10);
  }

  /**
   * Resilient Telegram Bot API caller with timeouts, exponential backoff, and sanitized error reporting
   */
  private async fetchTelegramApi<T = any>(
    endpoint: string,
    payload?: any,
    maxRetries: number = 3
  ): Promise<{ ok: boolean; result?: T; description?: string; error_code?: number }> {
    const token = this.getBotToken();
    if (!token) {
      return {
        ok: false,
        description: 'TELEGRAM_BOT_TOKEN environment variable is not configured',
      };
    }

    const url = `https://api.telegram.org/bot${token}/${endpoint}`;
    let lastError: any = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      let timeoutId: NodeJS.Timeout | null = null;
      try {
        const controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), 12000);

        const options: RequestInit = {
          method: payload ? 'POST' : 'GET',
          headers: {
            ...(payload ? { 'Content-Type': 'application/json' } : {}),
            Connection: 'keep-alive',
          },
          body: payload ? JSON.stringify(payload) : undefined,
          signal: controller.signal,
        };

        const response = await fetch(url, options);

        // Parse JSON response
        const data = (await response.json()) as any;

        // If Telegram returned 429 Too Many Requests, wait and retry
        if (response.status === 429 || data?.error_code === 429) {
          const retryAfter = (data?.parameters?.retry_after || attempt * 2) * 1000;
          if (attempt < maxRetries) {
            await new Promise((resolve) => setTimeout(resolve, retryAfter));
            continue;
          }
          return data;
        }

        // If Telegram 500, 502, 503, 504 server error, retry with backoff
        if (response.status >= 500 && attempt < maxRetries) {
          const delay = Math.min(1000 * Math.pow(1.5, attempt) + Math.random() * 300, 4000);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }

        return data;
      } catch (err: any) {
        lastError = err;
        const isAbort = err?.name === 'AbortError';
        const isNetwork =
          err?.code === 'ECONNRESET' ||
          err?.code === 'ETIMEDOUT' ||
          err?.code === 'ENOTFOUND' ||
          err?.message?.includes('fetch failed');

        if ((isAbort || isNetwork) && attempt < maxRetries) {
          const delay = Math.min(500 * attempt + Math.random() * 300, 3000);
          if (process.env.DEBUG_TELEGRAM) {
            console.debug(`[Telegram API Retry] Retrying ${endpoint} after ${isAbort ? 'timeout' : err?.message} in ${Math.round(delay)}ms (${attempt}/${maxRetries})...`);
          }
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }

        break;
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
      }
    }

    const safeErrorMsg = lastError instanceof Error ? lastError.message : 'Network error communicating with Telegram';
    return {
      ok: false,
      description: safeErrorMsg,
    };
  }

  /**
   * Send a text message with markup to a Telegram user / chat
   */
  public async sendMessage(
    options: BotSendMessageOptions
  ): Promise<{ ok: boolean; result?: TelegramMessage; description?: string }> {
    this.simulationListeners.forEach((listener) => {
      try {
        listener(options);
      } catch (e) {
        console.error('Error in simulation listener', e);
      }
    });

    const token = this.getBotToken();

    if (!token) {
      console.info(
        `[SAHAR.UZ Telegram Bot] (Preview Mode - Token not set) Outbound message to chat ${options.chat_id}:`,
        options.text.slice(0, 100) + (options.text.length > 100 ? '...' : '')
      );
      return {
        ok: true,
        result: {
          message_id: Math.floor(1000 + Math.random() * 9000),
          date: Math.floor(Date.now() / 1000),
          chat: { id: Number(options.chat_id) || 1, type: 'private' },
          text: options.text,
        },
      };
    }

    const res = await this.fetchTelegramApi<TelegramMessage>('sendMessage', {
      chat_id: options.chat_id,
      text: options.text,
      parse_mode: options.parse_mode || 'HTML',
      reply_markup: options.reply_markup,
      disable_web_page_preview: options.disable_web_page_preview ?? true,
      disable_notification: options.disable_notification ?? false,
    });

    if (!res.ok) {
      console.warn('[SAHAR.UZ Telegram Bot] sendMessage API error:', res.description);
    }
    return res;
  }

  /**
   * Send a photo with caption to a Telegram user / chat
   */
  public async sendPhoto(options: {
    chat_id: number | string;
    photo: string;
    caption?: string;
    parse_mode?: 'HTML' | 'Markdown' | 'MarkdownV2';
    reply_markup?: any;
  }): Promise<{ ok: boolean; result?: any; description?: string }> {
    const token = this.getBotToken();
    if (!token) {
      return { ok: true };
    }
    return await this.fetchTelegramApi('sendPhoto', {
      chat_id: options.chat_id,
      photo: options.photo,
      caption: options.caption,
      parse_mode: options.parse_mode || 'HTML',
      reply_markup: options.reply_markup,
    });
  }

  /**
   * Edit an existing message text and markup (used when admin clicks status buttons)
   */
  public async editMessageText(
    options: BotEditMessageOptions
  ): Promise<{ ok: boolean; result?: TelegramMessage; description?: string }> {
    const token = this.getBotToken();

    if (!token) {
      console.info(
        `[SAHAR.UZ Telegram Bot] (Preview Mode) Edit message ${options.message_id} in chat ${options.chat_id}`
      );
      return { ok: true };
    }

    return this.fetchTelegramApi<TelegramMessage>('editMessageText', {
      chat_id: options.chat_id,
      message_id: options.message_id,
      inline_message_id: options.inline_message_id,
      text: options.text,
      parse_mode: options.parse_mode || 'HTML',
      reply_markup: options.reply_markup,
      disable_web_page_preview: options.disable_web_page_preview ?? true,
    });
  }

  /**
   * Answer Callback Query (acknowledges button press in Telegram client)
   */
  public async answerCallbackQuery(
    callbackQueryId: string,
    text?: string,
    showAlert: boolean = false
  ): Promise<{ ok: boolean }> {
    const token = this.getBotToken();

    if (!token) {
      return { ok: true };
    }

    const res = await this.fetchTelegramApi('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text: text || '',
      show_alert: showAlert,
    });
    return { ok: Boolean(res.ok) };
  }

  /**
   * Test Telegram Bot connection
   */
  public async getMe(): Promise<{ ok: boolean; result?: any; description?: string }> {
    return this.fetchTelegramApi('getMe');
  }

  /**
   * Register Webhook URL with Telegram
   */
  public async setWebhook(
    webhookUrl: string,
    secretToken?: string
  ): Promise<{ ok: boolean; description?: string; result?: boolean }> {
    const payload: Record<string, any> = {
      url: webhookUrl,
      drop_pending_updates: false,
      allowed_updates: ['message', 'callback_query'],
    };
    if (secretToken) {
      payload.secret_token = secretToken;
    }

    return this.fetchTelegramApi('setWebhook', payload);
  }

  /**
   * Retrieve current webhook registration status from Telegram API
   */
  public async getWebhookInfo(): Promise<{
    ok: boolean;
    result?: {
      url: string;
      has_custom_certificate: boolean;
      pending_update_count: number;
      last_error_date?: number;
      last_error_message?: string;
      max_connections?: number;
      ip_address?: string;
    };
    description?: string;
  }> {
    return this.fetchTelegramApi('getWebhookInfo');
  }

  /**
   * Delete registered webhook from Telegram API
   */
  public async deleteWebhook(): Promise<{ ok: boolean; description?: string; result?: boolean }> {
    return this.fetchTelegramApi('deleteWebhook', { drop_pending_updates: false });
  }

  /**
   * Configure Telegram Chat Menu Button to directly open the Web App
   */
  public async setChatMenuButton(
    chatId?: number | string,
    webAppUrl?: string
  ): Promise<{ ok: boolean; description?: string }> {
    const payload: Record<string, any> = {};
    if (chatId) {
      payload.chat_id = chatId;
    }

    if (webAppUrl && webAppUrl.startsWith('http')) {
      payload.menu_button = {
        type: 'web_app',
        text: '🛍️ Buyurtma berish',
        web_app: { url: webAppUrl },
      };
    } else {
      payload.menu_button = { type: 'default' };
    }

    return this.fetchTelegramApi('setChatMenuButton', payload);
  }

  /**
   * Register standard bot command menu in Telegram
   */
  public async setMyCommands(): Promise<{ ok: boolean; description?: string }> {
    return this.fetchTelegramApi('setMyCommands', {
      commands: [
        { command: 'start', description: '🛍️ Buyurtma berish / Оформить заказ' },
        { command: 'orders', description: 'Mening buyurtmalarim / Мои заказы' },
        { command: 'admin', description: 'Administrator paneli / Панель администратора' },
        { command: 'lang', description: 'Tilni o‘zgartirish / Сменить язык' },
      ],
    });
  }
}

export const botService = new TelegramBotService();

