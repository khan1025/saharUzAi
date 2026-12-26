/**
 * SAHAR.UZ Telegram Bot Simulation & Diagnostic Service
 * Enables interactive live testing of the Telegram Bot & Webhook in development
 * Slogan: "Sahardan arzon narxlar!"
 */

import { TelegramUpdate, BotSimulationResult } from './types';
import { webhookService } from './webhookService';
import { adminBotService } from './adminBotService';
import { botService } from './botService';
import { db } from '../services/database';

export class TelegramSimulationService {
  /**
   * Simulates a user typing a message to @saharUz_bot
   */
  public async simulateMessage(
    text: string,
    user: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    }
  ): Promise<BotSimulationResult> {
    const captured: Array<{
      type: 'message' | 'edit' | 'alert';
      chatId: number | string;
      text: string;
      parseMode?: string;
      replyMarkup?: any;
    }> = [];
    const unsubscribe = botService.onSimulatedMessage((msg) => {
      captured.push({
        type: 'message',
        chatId: msg.chat_id,
        text: msg.text,
        parseMode: msg.parse_mode,
        replyMarkup: msg.reply_markup,
      });
    });

    const update: TelegramUpdate = {
      update_id: Math.floor(100000 + Math.random() * 900000),
      message: {
        message_id: Math.floor(1000 + Math.random() * 9000),
        date: Math.floor(Date.now() / 1000),
        chat: {
          id: user.id,
          type: 'private',
          first_name: user.first_name,
          username: user.username,
        },
        from: user,
        text,
      },
    };

    let success = false;
    try {
      const result = await webhookService.processUpdate(update);
      success = result.success;
    } finally {
      unsubscribe();
    }

    return {
      success,
      incomingText: text,
      responses: captured,
    };
  }

  /**
   * Simulates an inline button callback click
   */
  public async simulateCallback(
    callbackData: string,
    user: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
    },
    messageId: number = 1001
  ): Promise<BotSimulationResult> {
    const captured: Array<{
      type: 'message' | 'edit' | 'alert';
      chatId: number | string;
      text: string;
      parseMode?: string;
      replyMarkup?: any;
    }> = [];
    const unsubscribe = botService.onSimulatedMessage((msg) => {
      captured.push({
        type: 'message',
        chatId: msg.chat_id,
        text: msg.text,
        parseMode: msg.parse_mode,
        replyMarkup: msg.reply_markup,
      });
    });

    const update: TelegramUpdate = {
      update_id: Math.floor(100000 + Math.random() * 900000),
      callback_query: {
        id: `cq_${Date.now()}`,
        from: user,
        message: {
          message_id: messageId,
          date: Math.floor(Date.now() / 1000),
          chat: {
            id: user.id,
            type: 'private',
            first_name: user.first_name,
          },
        },
        data: callbackData,
      },
    };

    let success = false;
    try {
      const result = await webhookService.processUpdate(update);
      success = result.success;
    } finally {
      unsubscribe();
    }

    return {
      success,
      incomingText: `[Button Click: ${callbackData}]`,
      responses: captured,
    };
  }

  /**
   * Runs a complete diagnostic verification of Telegram bot workflows
   */
  public runDiagnostics(): {
    configured: boolean;
    botUsername: string;
    adminIds: string[];
    customersCount: number;
    ordersCount: number;
    checks: Array<{ name: string; status: 'ok' | 'warning' | 'info'; message: string }>;
  } {
    const adminIds = adminBotService.getAdminIds();
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const webAppUrl = process.env.TELEGRAM_WEBAPP_URL || process.env.APP_URL;

    const checks: Array<{ name: string; status: 'ok' | 'warning' | 'info'; message: string }> = [];

    // 1. Bot Token
    if (token && token.trim().length > 10) {
      checks.push({
        name: 'Telegram Bot Token',
        status: 'ok',
        message: 'Bot token mavjud va yuklangan (@saharUz_bot)',
      });
    } else {
      checks.push({
        name: 'Telegram Bot Token',
        status: 'info',
        message: 'TELEGRAM_BOT_TOKEN sozlanmagan (Preview/Simulyatsiya rejimida ishlamoqda)',
      });
    }

    // 2. WebApp URL
    if (webAppUrl) {
      checks.push({
        name: 'Telegram WebApp URL',
        status: 'ok',
        message: `WebApp URL faol: ${webAppUrl}`,
      });
    } else {
      checks.push({
        name: 'Telegram WebApp URL',
        status: 'warning',
        message: 'TELEGRAM_WEBAPP_URL aniqlanmagan, joriy host manzili ishlatiladi',
      });
    }

    // 3. Admin Authorization
    if (adminIds.length > 0) {
      checks.push({
        name: 'Administrator IDlari',
        status: 'ok',
        message: `${adminIds.length} ta administrator Telegram ID biriktirilgan`,
      });
    } else {
      checks.push({
        name: 'Administrator IDlari',
        status: 'info',
        message: 'TELEGRAM_ADMIN_IDS bo‘sh. Preview rejimida barcha foydalanuvchilar /admin ni tekshirishi mumkin',
      });
    }

    // 4. Database Entities Check
    const customers = db.getCustomers();
    const orders = db.getOrders();
    const products = db.getProducts();
    const categories = db.getCategories();

    checks.push({
      name: 'Relyatsion ma’lumotlar bazasi',
      status: 'ok',
      message: `${categories.length} ta kategoriya, ${products.length} ta mahsulot, ${customers.length} ta mijoz va ${orders.length} ta buyurtma bog‘langan`,
    });

    return {
      configured: Boolean(token),
      botUsername: '@saharUz_bot',
      adminIds,
      customersCount: customers.length,
      ordersCount: orders.length,
      checks,
    };
  }
}

export const simulationService = new TelegramSimulationService();
