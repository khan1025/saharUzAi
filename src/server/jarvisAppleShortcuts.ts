/**
 * SAHAR.UZ — JARVIS iPhone & Apple Shortcuts Integration
 * Provides native Apple Shortcuts, Siri, and Action Button endpoints
 * "Sahardan arzon narxlar!"
 */

import { jarvisEngine } from './jarvisEngine';
import { db } from '../services/database';

export class JarvisAppleShortcutsService {
  /**
   * Generates step-by-step Apple Shortcuts setup instructions and configuration metadata
   */
  public getShortcutsSetupInfo(baseUrl: string) {
    const cleanUrl = baseUrl.replace(/\/$/, '');
    return {
      appName: 'SAHAR.UZ JARVIS Personal AI',
      webhookUrl: `${cleanUrl}/api/jarvis/shortcut`,
      actionButtonUrl: `${cleanUrl}/api/jarvis/voice-action`,
      supportedCommands: [
        'Bugungi savdo va foyda qancha?',
        'Kassadagi naqd pul holati qanday?',
        'Bugungi maqsad va o‘sish ko‘rsatkichlari',
        '150 000 so‘m tushlikka xarajat yoz',
        'Omborda kam qolgan tovarlar ro‘yxati',
        'Qarzdor firmalar va yetkazib beruvchilar',
      ],
      steps: [
        {
          step: 1,
          title: 'iPhone "Команды" (Shortcuts) ilovasini oching',
          instruction: 'Yangi buyruq (+) yarating va unga "Sahar Jarvis" deb nom bering.',
        },
        {
          step: 2,
          title: 'Matn kiritish yoki Ovoz yozish amali',
          instruction: '"Диктовать текст" (Dictate text - Uzbek) yoki "Запросить ввод" amalini qo‘shing.',
        },
        {
          step: 3,
          title: 'URL tarkibini olish (Get contents of URL)',
          instruction: `Amal turi: POST\nURL: ${cleanUrl}/api/jarvis/shortcut\nSarlavhalar: Content-Type: application/json\nBody (JSON): { "query": Dictated Text }`,
        },
        {
          step: 4,
          title: 'Matnni ovozli o‘qib berish (Speak Text)',
          instruction: 'Olingan javobdagi "text" maydonini "Произнести текст" (Speak Text) amali orqali Siri ovozida eshiting.',
        },
        {
          step: 5,
          title: 'Action Button yoki Home screenga ulash',
          instruction: 'iPhone 15 Pro / 16 Action Button sozlamalariga kirib, yaratilgan "Sahar Jarvis" buyrug‘ini tanlang.',
        },
      ],
      sampleCurl: `curl -X POST ${cleanUrl}/api/jarvis/shortcut -H "Content-Type: application/json" -d '{"query":"Bugungi savdo qancha?"}'`,
    };
  }
}

export const jarvisAppleShortcutsService = new JarvisAppleShortcutsService();
