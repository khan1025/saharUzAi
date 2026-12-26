/**
 * SAHAR.UZ Professional Accounting & Cashflow Telegram Bot Subsystem
 * Double-entry ledger, cash drawers, supplier payments with source attribution,
 * expense tracking, customer receivables, daily Z-report closing, and P&L financial reports.
 *
 * Super Admin verified dynamically via environment / RBAC config
 */

import { db } from '../services/database';
import { accountingEngine } from '../services/accountingEngine';
import { botService } from './botService';
import { keyboardService } from './keyboardService';
import {
  TelegramReplyKeyboardMarkup,
  TelegramInlineKeyboardMarkup,
  TelegramInlineKeyboardButton,
} from './types';
import {
  SupplierPaymentSource,
  AccountingPaymentMethod,
  DailyClosing,
} from '../types';
import {
  getTashkentDateString,
  formatTashkentDateTime,
} from '../utils/tashkentDate';

export const getAccountingSuperAdminId = (): string =>
  String(process.env.SUPER_ADMIN_ID || process.env.SUPER_ADMIN_TELEGRAM_ID || '').trim();

export interface AdminConversationState {
  step: string;
  data: Record<string, any>;
  updatedAt: number;
}

class AccountingBotService {
  private userStates: Map<string, AdminConversationState> = new Map();

  public isSuperAdmin(userId: number | string): boolean {
    const superId = getAccountingSuperAdminId();
    return Boolean(superId && String(userId).trim() === superId);
  }

  public getState(userId: number | string): AdminConversationState | undefined {
    return this.userStates.get(String(userId));
  }

  public setState(userId: number | string, step: string, data: Record<string, any> = {}): void {
    this.userStates.set(String(userId), {
      step,
      data,
      updatedAt: Date.now(),
    });
  }

  public clearState(userId: number | string): void {
    this.userStates.delete(String(userId));
  }

  /**
   * Main Accounting Reply Keyboard
   * Matches Section 28 exact UX
   */
  public getAccountingMenuKeyboard(): TelegramReplyKeyboardMarkup {
    return {
      keyboard: [
        [{ text: '📊 Kunlik savdo' }, { text: '➕ Tovar kirimi' }],
        [{ text: '📦 Ombor' }, { text: '💵 Kassa' }],
        [{ text: '📱 Click' }, { text: '💳 Terminal' }],
        [{ text: '🏢 Firmalar' }, { text: '👥 Mijoz qarzlari' }],
        [{ text: '💸 Xarajatlar' }, { text: '📈 Foyda' }],
        [{ text: '📊 Hisobotlar' }, { text: '📜 Operatsiyalar tarixi' }],
        [{ text: '🔒 Kunni yopish (Z-Otchyot)' }, { text: '🧪 8 ta Buxgalteriya Testi' }],
        [{ text: '🔙 Asosiy admin menyu' }],
      ],
      resize_keyboard: true,
      is_persistent: true,
      input_field_placeholder: 'Hisob-kitob buyrug‘ini tanlang...',
    };
  }

  /**
   * Send the Accounting Main Menu
   */
  public async sendAccountingMenu(chatId: number | string, userId: number | string): Promise<void> {
    this.clearState(userId);
    const today = getTashkentDateString();
    const closing = db.getDailyClosingByDate(today);
    const cashAccounts = db.getCashAccounts();

    const cashBal = (cashAccounts.find((a) => a.type === 'CASH')?.balance || 0).toLocaleString();
    const clickBal = (cashAccounts.find((a) => a.type === 'CLICK')?.balance || 0).toLocaleString();
    const termBal = (cashAccounts.find((a) => a.type === 'TERMINAL')?.balance || 0).toLocaleString();

    const isClosed = closing?.status === 'CLOSED';
    const statusEmoji = isClosed ? '🔒 YOPILGAN' : '🟢 OCHIQ';

    const text = `💰 <b>SAHAR.UZ — PROFESSIONAL DO‘KON HISOB-KITOBI</b>
<i>Buxgalteriya, Kassa va Ombor Balansi</i>

📅 <b>Sana:</b> ${today} (${statusEmoji})
💵 <b>Naqd kassa:</b> ${cashBal} so‘m
📱 <b>Click hisobi:</b> ${clickBal} so‘m
💳 <b>Bank terminali:</b> ${termBal} so‘m

${this.isSuperAdmin(userId) ? '⭐️ <i>Siz Tizim Super Admini sifatida tizimdasiz.</i>\n' : ''}
Quyidagi bo‘limlardan birini tanlang:`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: this.getAccountingMenuKeyboard(),
    });
  }

  // ==========================================
  // 1. 📊 KUNLIK SAVDO (DAILY SALES)
  // ==========================================
  public async showDailySales(chatId: number | string, userId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const sale = db.getDailySaleByDate(today);
    const closing = db.getDailyClosingByDate(today);

    const cash = (sale?.cashAmount || 0).toLocaleString();
    const click = (sale?.electronicAmount || 0).toLocaleString();
    const terminal = (sale?.cardAmount || 0).toLocaleString();
    const debt = (sale?.otherAmount || 0).toLocaleString();
    const total = (sale?.totalAmount || 0).toLocaleString();

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '➕ Savdoni kiritish / Yangilash', callback_data: 'acc_daily_sale_input' },
        ],
        [
          { text: '🔄 Yangilash', callback_data: 'acc_daily_sale_refresh' },
          { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    const text = `📊 <b>KUNLIK SAVDO HISOBOTI</b>
📅 <b>Sana:</b> ${today}
${closing?.status === 'CLOSED' ? '⚠️ <i>Bugungi kun Z-Otchyot bilan yopilgan!</i>\n' : ''}
💵 <b>Naqd pul savdosi:</b> ${cash} so‘m
📱 <b>Click savdosi:</b> ${click} so‘m
💳 <b>Terminal savdosi:</b> ${terminal} so‘m
📝 <b>Nasiyaga (qarzga) sotuv:</b> ${debt} so‘m
━━━━━━━━━━━━━━━━━
💰 <b>JAMI KUNLIK SAVDO:</b> <b>${total} so‘m</b>

<i>Savdoni kiritish yoki yangilash uchun quyidagi tugmani bosing:</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  public async startDailySaleInput(chatId: number | string, userId: number | string): Promise<void> {
    this.setState(userId, 'AWAITING_DAILY_SALE_TEXT', {});

    const text = `✍️ <b>BUGUNGI SAVDONI KIRITISH VA TEKSHIRISH</b>

Savdo summasini quyidagi tartibda probel bilan yuboring:
<code>Umumiy_Savdo Naqd Click Terminal Qarz</code>

Misol:
<code>12500000 5000000 2000000 4500000 1000000</code>

<i>(Yoki 4 ta raqam: Naqd Click Terminal Qarz)</i>
<i>(Bekor qilish uchun /cancel deb yozing)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    });
  }

  public async handleDailySaleInput(
    chatId: number | string,
    userId: number | string,
    userName: string,
    text: string
  ): Promise<boolean> {
    const parts = text.trim().split(/[\s,]+/);

    let declaredTotal: number | undefined = undefined;
    let cash = 0;
    let click = 0;
    let terminal = 0;
    let debt = 0;

    if (parts.length >= 5) {
      declaredTotal = parseInt(parts[0], 10);
      cash = parseInt(parts[1], 10);
      click = parseInt(parts[2], 10);
      terminal = parseInt(parts[3], 10);
      debt = parseInt(parts[4], 10);
    } else if (parts.length >= 4) {
      cash = parseInt(parts[0], 10);
      click = parseInt(parts[1], 10);
      terminal = parseInt(parts[2], 10);
      debt = parseInt(parts[3], 10);
      declaredTotal = cash + click + terminal + debt;
    } else {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Noto‘g‘ri format! Kamida 4 ta summa kiriting.\nMisol: <code>12500000 5000000 2000000 4500000 1000000</code> yoki <code>5000000 2000000 4500000 1000000</code>`,
      });
      return true;
    }

    if (
      isNaN(cash) ||
      isNaN(click) ||
      isNaN(terminal) ||
      isNaN(debt) ||
      (declaredTotal !== undefined && isNaN(declaredTotal)) ||
      cash < 0 ||
      click < 0 ||
      terminal < 0 ||
      debt < 0
    ) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Noto‘g‘ri raqam formati! Faqat musbat sonlar kiriting.`,
      });
      return true;
    }

    // Section 3 Validation: Naqd + Click + Terminal + Qarz === Umumiy savdo
    const sumCalculated = cash + click + terminal + debt;
    if (declaredTotal !== undefined && sumCalculated !== declaredTotal) {
      const diff = Math.abs(declaredTotal - sumCalculated);
      await botService.sendMessage({
        chat_id: chatId,
        text: `⚠️ <b>Hisoblar mos kelmayapti. Umumiy savdo va to‘lov turlarini tekshiring.</b>

• <b>Kiritilgan umumiy savdo:</b> <code>${declaredTotal.toLocaleString()}</code> so‘m
• <b>To‘lovlar yig‘indisi:</b> <code>${sumCalculated.toLocaleString()}</code> so‘m
  ├ 💵 Naqd: ${cash.toLocaleString()} so‘m
  ├ 📱 Click: ${click.toLocaleString()} so‘m
  ├ 💳 Terminal: ${terminal.toLocaleString()} so‘m
  └ 📝 Qarz: ${debt.toLocaleString()} so‘m
• <b>Farq:</b> <code>${diff.toLocaleString()}</code> so‘m

<i>Iltimos, to‘lov turlarini yoki umumiy savdoni to‘g‘rilab qaytadan yuboring:</i>
<code>${declaredTotal} ${cash} ${click} ${terminal} ${debt}</code>`,
        parse_mode: 'HTML',
      });
      return true;
    }

    const today = getTashkentDateString();
    const res = accountingEngine.recordDailySale({
      date: today,
      cash_amount: cash,
      click_amount: click,
      terminal_amount: terminal,
      debt_amount: debt,
      note: `Telegram bot orqali kiritildi (@${userName || userId})`,
      created_by: `Admin (@${userName || userId})`,
      branch: "Bosh do'kon (Chilonzor)",
    });

    this.clearState(userId);

    if (!res.success) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ <b>Xatolik yuz berdi:</b> ${res.message}`,
        parse_mode: 'HTML',
      });
      return true;
    }

    const total = sumCalculated.toLocaleString();
    await botService.sendMessage({
      chat_id: chatId,
      text: `✅ <b>Kunlik savdo muvaffaqiyatli saqlandi va tasdiqlandi!</b>

📅 <b>Sana:</b> ${today}
💵 <b>Naqd:</b> ${cash.toLocaleString()} so‘m
📱 <b>Click:</b> ${click.toLocaleString()} so‘m
💳 <b>Terminal:</b> ${terminal.toLocaleString()} so‘m
📝 <b>Qarz/Nasiya:</b> ${debt.toLocaleString()} so‘m
━━━━━━━━━━━━━━━━━
💰 <b>Jami savdo:</b> <b>${total} so‘m</b>

<i>Kassa hisoblari, Click va buxgalteriya balansi mos ravishda yangilandi.</i>`,
      parse_mode: 'HTML',
      reply_markup: this.getAccountingMenuKeyboard(),
    });

    return true;
  }

  // ==========================================
  // 2. 💵 KASSA HOLATI (CASHFLOW & ACCOUNTS)
  // ==========================================
  public async showCashStatus(chatId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const accounts = db.getCashAccounts();
    const suppliers = db.getSuppliers();
    const receivables = db.getCustomerReceivables();

    const cash = accounts.find((a) => a.type === 'CASH')?.balance || 0;
    const click = accounts.find((a) => a.type === 'CLICK')?.balance || 0;
    const terminal = accounts.find((a) => a.type === 'TERMINAL')?.balance || 0;
    const totalLiquid = cash + click + terminal;

    const totalSupplierDebt = suppliers.reduce((sum, s) => sum + (s.current_debt || 0), 0);
    const totalCustomerDebt = receivables.reduce((sum, c) => sum + (c.total_debt || 0), 0);

    const netWorth = totalLiquid + totalCustomerDebt - totalSupplierDebt;

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '🏢 Firmalar qarzdorligi', callback_data: 'acc_suppliers_list' },
          { text: '👥 Nasiya daftari', callback_data: 'acc_receivables_list' },
        ],
        [
          { text: '🔄 Yangilash', callback_data: 'acc_cash_refresh' },
          { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    const text = `💵 <b>REAL VAQT REJIMIDAGI KASSA HOLATI</b>
📅 <b>Sana:</b> ${today}

💰 <b>Mavjud pul mablag‘lari (Likvid):</b>
• 💵 <b>Naqd kassa:</b> <code>${cash.toLocaleString()}</code> so‘m
• 📱 <b>Click hisobi:</b> <code>${click.toLocaleString()}</code> so‘m
• 💳 <b>Bank terminali:</b> <code>${terminal.toLocaleString()}</code> so‘m
━━━━━━━━━━━━━━━━━
💎 <b>Jami mavjud pul:</b> <b>${totalLiquid.toLocaleString()} so‘m</b>

📊 <b>Majburiyatlar va Qarzdorliklar:</b>
• 🏢 <b>Firmalardan qarzimiz:</b> <code>${totalSupplierDebt.toLocaleString()}</code> so‘m
• 👥 <b>Mijozlarning bizdan qarzi:</b> <code>${totalCustomerDebt.toLocaleString()}</code> so‘m
━━━━━━━━━━━━━━━━━
⚖️ <b>Sof kassa balansi:</b> <b>${netWorth.toLocaleString()} so‘m</b>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  // ==========================================
  // 3. 🏢 FIRMALARGA TO‘LOV (SUPPLIER PAYMENTS)
  // ==========================================
  public async showSupplierPaymentsMenu(chatId: number | string): Promise<void> {
    const suppliers = db.getSuppliers();
    const rows: TelegramInlineKeyboardButton[][] = [];

    suppliers.forEach((s) => {
      rows.push([
        {
          text: `🏢 ${s.name} (${(s.current_debt || 0).toLocaleString()} so‘m)`,
          callback_data: `acc_pay_sup_${s.id}`,
        },
      ]);
    });

    rows.push([
      { text: '➕ Yangi ta’minotchi qo‘shish', callback_data: 'acc_add_supplier' },
      { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
    ]);

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: rows,
    };

    const totalDebt = suppliers.reduce((sum, s) => sum + (s.current_debt || 0), 0);

    const text = `🏢 <b>FIRMALARGA TO‘LOV VA QARZDORLIK</b>

Do‘konning distribyutor va ta’minotchilardan jami qarzi:
💰 <b>${totalDebt.toLocaleString()} so‘m</b>

<i>To‘lov qilish uchun kerakli firmani tanlang:</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  public async promptSupplierPaymentSource(
    chatId: number | string,
    userId: number | string,
    supplierId: string
  ): Promise<void> {
    const supplier = db.getSupplierById(supplierId);
    if (!supplier) {
      await botService.sendMessage({
        chat_id: chatId,
        text: '❌ Ta’minotchi topilmadi.',
      });
      return;
    }

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '🟢 Bugungi savdodan', callback_data: `acc_src_TODAY_SALES_${supplierId}` },
          { text: '🔵 Kechagi savdodan', callback_data: `acc_src_YESTERDAY_SALES_${supplierId}` },
        ],
        [
          { text: '🟡 Oldingi kunlar savdosidan', callback_data: `acc_src_PAST_SALES_${supplierId}` },
          { text: '🔴 Eski qarz / eski summa', callback_data: `acc_src_OLD_DEBT_${supplierId}` },
        ],
        [
          { text: '📱 Click orqali to‘lov', callback_data: `acc_src_CLICK_${supplierId}` },
          { text: '💳 Bank Terminali orqali', callback_data: `acc_src_TERMINAL_${supplierId}` },
        ],
        [
          { text: '⚪ Boshqa manbadan', callback_data: `acc_src_OTHER_${supplierId}` },
          { text: '🔙 Bekor qilish', callback_data: 'acc_suppliers_list' },
        ],
      ],
    };

    const text = `🏢 <b>FIRMAGA TO‘LOV MANBASINI TANLANG</b>

Firma: <b>${supplier.name}</b>
Hozirgi qarz: <b>${(supplier.current_debt || 0).toLocaleString()} so‘m</b>

⚠️ <b>MUHIM:</b> Pul aynan qaysi manbadan berilmoqda?`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  public async promptSupplierPaymentAmount(
    chatId: number | string,
    userId: number | string,
    supplierId: string,
    source: SupplierPaymentSource
  ): Promise<void> {
    const supplier = db.getSupplierById(supplierId);
    if (!supplier) return;

    this.setState(userId, 'AWAITING_SUPPLIER_PAYMENT_AMOUNT', {
      supplierId,
      source,
    });

    const sourceNames: Partial<Record<SupplierPaymentSource, string>> = {
      TODAY_CASH: '🟢 Bugungi savdo naqdi',
      PREVIOUS_CASH: '🟡 Oldingi kunlar kassa naqdi',
      CLICK: '📱 Click hisobi',
      TERMINAL: '💳 Terminal hisobi',
      OLD_DEBT: '🏛 Eski qarzni yopish',
      OTHER: '📦 Boshqa manba',
      TODAY_SALES: '🟢 Bugungi savdodan',
      YESTERDAY_SALES: '🔵 Kechagi savdodan',
      PAST_SALES: '🟡 Oldingi kunlar savdosidan',
    };

    const text = `💸 <b>TO‘LOV SUMMASINI KIRITING</b>

Firma: <b>${supplier.name}</b>
Manba: <b>${sourceNames[source] || source}</b>
Mavjud qarz: <b>${(supplier.current_debt || 0).toLocaleString()} so‘m</b>

Summani so‘mda yozib yuboring (misol: <code>500000</code>):
<i>(Yoki bekor qilish uchun /cancel)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    });
  }

  public async handleSupplierPaymentAmount(
    chatId: number | string,
    userId: number | string,
    userName: string,
    text: string,
    data: Record<string, any>
  ): Promise<boolean> {
    const amount = parseInt(text.replace(/\s+/g, ''), 10);
    if (isNaN(amount) || amount <= 0) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Noto‘g‘ri summa! Faqat musbat son kiriting.\nMisol: <code>500000</code>`,
        parse_mode: 'HTML',
      });
      return true;
    }

    const today = getTashkentDateString();
    const { supplierId, source } = data;

    const res = accountingEngine.recordSupplierPayment({
      date: today,
      supplier_id: supplierId,
      source: source as SupplierPaymentSource,
      amount,
      note: `Telegram bot orqali to‘landi (@${userName || userId})`,
      created_by: `Admin (@${userName || userId})`,
    });

    this.clearState(userId);

    if (!res.success) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ <b>To‘lov amalga oshmadi:</b> ${res.error || (res as any).message || 'Noma‘lum xatolik'}`,
        parse_mode: 'HTML',
      });
      return true;
    }

    const supplier = db.getSupplierById(supplierId);
    await botService.sendMessage({
      chat_id: chatId,
      text: `✅ <b>To‘lov muvaffaqiyatli qabul qilindi!</b>

🏢 <b>Firma:</b> ${supplier?.name || 'Firma'}
💰 <b>To‘langan summa:</b> ${amount.toLocaleString()} so‘m
🏷 <b>Manba:</b> ${source}
📉 <b>Qolgan qarz:</b> ${(supplier?.current_debt || 0).toLocaleString()} so‘m

<i>Tegishli kassa hisobi kamaytirildi va operatsiya buxgalteriya jurnaliga yozildi.</i>`,
      parse_mode: 'HTML',
      reply_markup: this.getAccountingMenuKeyboard(),
    });

    return true;
  }

  // ==========================================
  // 4. 💸 XARAJAT KIRITISH (EXPENSES & BREAD)
  // ==========================================
  public async showExpenseCategories(chatId: number | string): Promise<void> {
    const categories = db.getExpenseCategories();
    const rows: TelegramInlineKeyboardButton[][] = [];

    for (let i = 0; i < categories.length; i += 2) {
      const row: TelegramInlineKeyboardButton[] = [];
      const cat1 = categories[i];
      row.push({
        text: `${cat1.icon || '📌'} ${cat1.name}`,
        callback_data: `acc_exp_cat_${cat1.id}`,
      });
      if (i + 1 < categories.length) {
        const cat2 = categories[i + 1];
        row.push({
          text: `${cat2.icon || '📌'} ${cat2.name}`,
          callback_data: `acc_exp_cat_${cat2.id}`,
        });
      }
      rows.push(row);
    }

    rows.push([
      { text: '➕ Yangi kategoriya', callback_data: 'acc_add_exp_cat' },
      { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
    ]);

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: rows,
    };

    const today = getTashkentDateString();
    const todayExpenses = db.getExpensesByDate(today);
    const todayTotal = todayExpenses.reduce((sum, e) => sum + e.amount, 0);

    const text = `💸 <b>XARAJAT KIRITISH (NON VA BOSHQA XARAJATLAR)</b>
📅 <b>Bugungi jami xarajat:</b> <code>${todayTotal.toLocaleString()}</code> so‘m

<i>Xarajat toifasini tanlang:</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  public async promptExpenseAmount(
    chatId: number | string,
    userId: number | string,
    categoryId: string,
    forceExpense: boolean = false
  ): Promise<void> {
    const cat = db.getExpenseCategories().find((c) => c.id === categoryId);
    if (!cat) return;

    if (!forceExpense && (categoryId === 'cat-non' || cat.name.toLowerCase().includes('non'))) {
      const inlineKeyboard: TelegramInlineKeyboardMarkup = {
        inline_keyboard: [
          [
            { text: '🥖 Do‘kon xarajati (Expense → Non)', callback_data: `acc_exp_do_non_${categoryId}` },
          ],
          [
            { text: '📦 Sotiladigan tovar kirimi (Prixod)', callback_data: 'acc_new_purchase' },
          ],
          [
            { text: '🔙 Bekor qilish', callback_data: 'acc_back_to_menu' },
          ],
        ],
      };

      await botService.sendMessage({
        chat_id: chatId,
        text: `🥖 <b>NON HISOB-KITOBI</b>

Non qanday maqsadda olinmoqda?
1. <b>Do‘kon xarajati</b>: Do‘kon xodimlari yoki ehtiyoji uchun olingan non (Expense → Non).
2. <b>Sotiladigan tovar</b>: Do‘konda sotish uchun keltirilgan non partiyasi (Tovar kirimi / Prixod).`,
        parse_mode: 'HTML',
        reply_markup: inlineKeyboard,
      });
      return;
    }

    this.setState(userId, 'AWAITING_EXPENSE_AMOUNT', {
      categoryId,
      categoryName: cat.name,
    });

    const text = `💸 <b>${cat.icon || '📌'} ${cat.name.toUpperCase()} XARAJATI</b>

Summani va xohlasangiz izohni yuboring:
Format: <code>Summa [Izoh]</code>

Misollar:
• <code>120000 50 dona non olindi</code>
• <code>250000</code>

<i>(Bekor qilish: /cancel)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    });
  }

  public async startAddExpenseCategory(chatId: number | string, userId: number | string): Promise<void> {
    this.setState(userId, 'AWAITING_NEW_EXP_CATEGORY_NAME', {});

    const text = `➕ <b>YANGI XARAJAT KATEGORIYASI QO‘SHISH</b>

Yangi kategoriya nomini yuboring (Masalan: <code>Marketing</code>, <code>Kanselyariya</code>):

<i>(Bekor qilish: /cancel)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    });
  }

  public async handleNewExpenseCategoryInput(
    chatId: number | string,
    userId: number | string,
    text: string
  ): Promise<boolean> {
    const catName = text.trim();
    if (catName.length < 2) {
      await botService.sendMessage({
        chat_id: chatId,
        text: '❌ Kategoriya nomi kamida 2 ta belgidan iborat bo‘lishi kerak!',
      });
      return true;
    }

    const id = `cat-${Date.now()}`;
    db.insertExpenseCategory({
      id,
      name: catName,
      icon: '📌',
      is_system: false,
      sort_order: 99,
    });

    this.clearState(userId);

    await botService.sendMessage({
      chat_id: chatId,
      text: `✅ <b>"${catName}" xarajat kategoriyasi muvaffaqiyatli qo‘shildi!</b>`,
      parse_mode: 'HTML',
    });

    await this.showExpenseCategories(chatId);
    return true;
  }

  public async handleExpenseAmount(
    chatId: number | string,
    userId: number | string,
    userName: string,
    text: string,
    data: Record<string, any>
  ): Promise<boolean> {
    const match = text.trim().match(/^(\d+)(?:\s+(.*))?$/);
    if (!match) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Noto‘g‘ri format! Summa va ixtiyoriy izoh kiriting.\nMisol: <code>150000 Bozorlik</code>`,
        parse_mode: 'HTML',
      });
      return true;
    }

    const amount = parseInt(match[1], 10);
    const note = match[2] || `${data.categoryName} xarajati`;

    if (amount <= 0) {
      await botService.sendMessage({
        chat_id: chatId,
        text: '❌ Xarajat summasi 0 dan katta bo‘lishi kerak.',
      });
      return true;
    }

    const today = getTashkentDateString();
    const isBread = data.categoryId === 'cat-non' || data.categoryName.toLowerCase().includes('non');

    const res = accountingEngine.recordExpense({
      date: today,
      category: data.categoryName,
      payment_method: 'CASH',
      paymentMethod: 'CASH',
      amount,
      note,
      isBread,
      created_by: `Admin (@${userName || userId})`,
    });

    this.clearState(userId);

    if (!res.success) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ <b>Xatolik:</b> ${res.error || (res as any).message || 'Xatolik yuz berdi'}`,
        parse_mode: 'HTML',
      });
      return true;
    }

    await botService.sendMessage({
      chat_id: chatId,
      text: `✅ <b>Xarajat qayd etildi!</b>

📌 <b>Toifa:</b> ${data.categoryName}
💰 <b>Summa:</b> ${amount.toLocaleString()} so‘m
💵 <b>To‘lov manbasi:</b> Naqd kassa
💬 <b>Izoh:</b> ${note}

<i>Kassa balansi yangilandi va moliyaviy hisobotga kiritildi.</i>`,
      parse_mode: 'HTML',
      reply_markup: this.getAccountingMenuKeyboard(),
    });

    return true;
  }

  // ==========================================
  // 5. ➕ TOVAR KIRIMI (PURCHASES / PRIXOD)
  // ==========================================
  public async showPurchasesMenu(chatId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const todayPurchases = db.getPurchasesByDate(today);

    const totalPurchasesAmount = todayPurchases.reduce((sum, p) => sum + p.total_amount, 0);

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '➕ Yangi faktura (Prixod kiritish)', callback_data: 'acc_new_purchase' },
        ],
        [
          { text: '📦 Ombor qoldig‘ini tekshirish', callback_data: 'acc_check_stock' },
          { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    let text = `➕ <b>TOVAR KIRIMI (PRIXOD VA FAKTURALAR)</b>
📅 <b>Sana:</b> ${today}
💰 <b>Bugungi jami kirim:</b> <code>${totalPurchasesAmount.toLocaleString()}</code> so‘m
📦 <b>Bugungi fakturalar soni:</b> ${todayPurchases.length} ta\n`;

    if (todayPurchases.length > 0) {
      text += `\n<b>Bugungi oxirgi fakturalar:</b>\n`;
      todayPurchases.slice(0, 5).forEach((p, idx) => {
        text += `${idx + 1}. <b>${p.supplier_name}</b> (№ ${p.invoice_number || 'Yo‘q'})\n   Summa: <b>${p.total_amount.toLocaleString()} so‘m</b> (${p.payment_status})\n`;
      });
    }

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  public async startNewPurchaseInput(chatId: number | string, userId: number | string): Promise<void> {
    const suppliers = db.getSuppliers();
    const rows: TelegramInlineKeyboardButton[][] = [];

    suppliers.forEach((s) => {
      rows.push([
        { text: `🏢 ${s.name}`, callback_data: `acc_purch_sup_${s.id}` },
      ]);
    });

    rows.push([{ text: '🔙 Bekor qilish', callback_data: 'acc_purchases_menu' }]);

    const text = `📦 <b>PRIXOD — TA’MINOTCHINI TANLANG</b>

Yangi tovar fakturasini kiritish uchun mahsulot qaysi firmadan kelganini tanlang:`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: rows },
    });
  }

  public async promptPurchaseDetails(
    chatId: number | string,
    userId: number | string,
    supplierId: string
  ): Promise<void> {
    const supplier = db.getSupplierById(supplierId);
    if (!supplier) return;

    this.setState(userId, 'AWAITING_PURCHASE_LINES', {
      supplierId,
      supplierName: supplier.name,
    });

    const text = `📦 <b>FAKTURA KIRITISH: ${supplier.name}</b>

Tovar kirimini bir qatorda yuboring:
Format:
<code>[Shtrixkod/MahsulotNomi] | [Miqdor] | [Tannarx] | [SotishNarxi] | [To'lovHolati: QARZ yoki NAQD]</code>

Misol 1 (Qarzga):
<code>Coca-Cola 1.5L | 100 | 11000 | 14000 | QARZ</code>

Misol 2 (Naqdga):
<code>Nestle Sut 1L | 50 | 9500 | 12000 | NAQD</code>

<i>(Yoki bekor qilish uchun /cancel)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    });
  }

  public async handlePurchaseLinesInput(
    chatId: number | string,
    userId: number | string,
    userName: string,
    text: string,
    data: Record<string, any>
  ): Promise<boolean> {
    const parts = text.split('|').map((p) => p.trim());
    if (parts.length < 4) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Noto‘g‘ri format!\nFormat: <code>Nomi | Miqdor | Tannarx | SotishNarxi | QARZ/NAQD</code>\nMisol: <code>Coca-Cola 1.5L | 100 | 11000 | 14000 | QARZ</code>`,
        parse_mode: 'HTML',
      });
      return true;
    }

    const prodName = parts[0];
    const qty = parseFloat(parts[1]);
    const costPrice = parseFloat(parts[2]);
    const salePrice = parseFloat(parts[3]);
    const payType = (parts[4] || 'QARZ').toUpperCase();

    if (isNaN(qty) || isNaN(costPrice) || isNaN(salePrice) || qty <= 0 || costPrice <= 0 || salePrice <= 0) {
      await botService.sendMessage({
        chat_id: chatId,
        text: '❌ Miqdor, tannarx va sotish narxi musbat son bo‘lishi kerak.',
      });
      return true;
    }

    const today = getTashkentDateString();
    const totalAmount = Math.round(qty * costPrice);
    const isPaid = payType.includes('NAQD');
    const paidAmount = isPaid ? totalAmount : 0;

    // Find existing product or create
    let product = db.getProducts().find(
      (p) =>
        (p.name_uz && p.name_uz.toLowerCase() === prodName.toLowerCase()) ||
        (p.nameUz && p.nameUz.toLowerCase() === prodName.toLowerCase()) ||
        p.barcode === prodName
    );

    let productId = product?.id;
    if (!productId) {
      // Create new product in catalog
      const newProd = db.insertProduct({
        nameUz: prodName,
        nameRu: prodName,
        name_uz: prodName,
        price: salePrice,
        costPrice: costPrice,
        cost_price: costPrice,
        unit: 'dona',
        stockQuantity: 0,
        stock_quantity: 0,
        categoryId: 'cat-ichimliklar',
        is_available: true,
      });
      productId = newProd.id;
    }

    const res = accountingEngine.recordPurchase({
      date: today,
      supplier_id: data.supplierId,
      invoice_number: `FAK-${Date.now().toString().slice(-6)}`,
      payment_method: isPaid ? 'CASH' : 'DEBT',
      paid_amount: paidAmount,
      created_by: `Admin (@${userName || userId})`,
      items: [
        {
          product_id: productId!,
          product_name: prodName,
          quantity: qty,
          cost_price: costPrice,
          sale_price: salePrice,
          total: totalAmount,
        },
      ],
    });

    this.clearState(userId);

    if (!res.success) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Kirim saqlanmadi: ${res.error || (res as any).message || 'Xatolik yuz berdi'}`,
      });
      return true;
    }

    await botService.sendMessage({
      chat_id: chatId,
      text: `✅ <b>Tovar kirimi (Prixod) muvaffaqiyatli saqlandi!</b>

🏢 <b>Firma:</b> ${data.supplierName}
📦 <b>Mahsulot:</b> ${prodName}
🔢 <b>Miqdor:</b> ${qty} dona
💵 <b>Tannarx:</b> ${costPrice.toLocaleString()} so‘m
🏷 <b>Sotish narxi:</b> ${salePrice.toLocaleString()} so‘m
💰 <b>Faktura summasi:</b> ${totalAmount.toLocaleString()} so‘m
📊 <b>To‘lov holati:</b> ${isPaid ? '🟢 To‘landi (Kassadan)' : '🔴 Qarzga yozildi'}

<i>Ombor zaxirasi oshirildi va vaznli o‘rtacha tannarx qayta hisoblandi.</i>`,
      parse_mode: 'HTML',
      reply_markup: this.getAccountingMenuKeyboard(),
    });

    return true;
  }

  // ==========================================
  // 6. 👥 MIJOZ QARZLARI (NASIYA DAFTARI)
  // ==========================================
  public async showReceivablesMenu(chatId: number | string): Promise<void> {
    const receivables = db.getCustomerReceivables();
    const totalDebt = receivables.reduce((sum, r) => sum + r.total_debt, 0);

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '➕ Nasiyaga savdo kiritish', callback_data: 'acc_add_cust_debt' },
          { text: '✅ Qarzni qabul qilish (yopish)', callback_data: 'acc_pay_cust_debt' },
        ],
        [
          { text: '🔄 Yangilash', callback_data: 'acc_receivables_refresh' },
          { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    let text = `👥 <b>MIJOZ QARZLARI (NASIYA DAFTARI)</b>
💰 <b>Mijozlarning jami qarzi:</b> <b>${totalDebt.toLocaleString()} so‘m</b>
👤 <b>Qarzdor mijozlar soni:</b> ${receivables.length} nafar\n`;

    if (receivables.length === 0) {
      text += `\n<i>Hozircha faol qarzlar mavjud emas.</i>`;
    } else {
      text += `\n<b>Qarzdorlar ro‘yxati:</b>\n`;
      receivables.forEach((r, idx) => {
        text += `${idx + 1}. <b>${r.customer_name}</b> (${r.phone || 'Tel yo‘q'})\n   Qarz: <b>${r.total_debt.toLocaleString()} so‘m</b> (Oxirgi: ${r.last_debt_date})\n`;
      });
    }

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  public async startCustomerDebtInput(chatId: number | string, userId: number | string): Promise<void> {
    this.setState(userId, 'AWAITING_CUSTOMER_DEBT_INPUT', {});

    const text = `👥 <b>NASIYAGA (QARZGA) SAVDO KIRITISH</b>

Mijoz ma’lumotlarini quyidagi tartibda yuboring:
<code>MijozIsmi Summa [Telefon] [Izoh]</code>

Misollar:
• <code>Ali 200000 +998901112233 Oziq-ovqat</code>
• <code>Vali 150000</code>

<i>(Bekor qilish uchun: /cancel)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    });
  }

  public async handleCustomerDebtInput(
    chatId: number | string,
    userId: number | string,
    userName: string,
    text: string
  ): Promise<boolean> {
    const parts = text.trim().split(/[\s,]+/);
    if (parts.length < 2) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Noto‘g‘ri format! Kamida ism va summani kiriting.\nMisol: <code>Ali 200000</code>`,
        parse_mode: 'HTML',
      });
      return true;
    }

    const name = parts[0];
    const amount = parseInt(parts[1], 10);
    if (isNaN(amount) || amount <= 0) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Noto‘g‘ri summa! Faqat musbat son kiriting.\nMisol: <code>Ali 200000</code>`,
        parse_mode: 'HTML',
      });
      return true;
    }

    let phone = '';
    let note = '';
    if (parts.length >= 3) {
      if (parts[2].startsWith('+') || /^\d+$/.test(parts[2])) {
        phone = parts[2];
        note = parts.slice(3).join(' ');
      } else {
        note = parts.slice(2).join(' ');
      }
    }

    const customerId = `cust-${name.toLowerCase().replace(/[^a-z0-9]/g, '') || Date.now()}`;
    const res = accountingEngine.recordCustomerDebt({
      customerId,
      customerName: name,
      phone,
      amount,
      note: note || 'Nasiyaga savdo',
      createdBy: `Admin (@${userName || userId})`,
    });

    this.clearState(userId);

    if (!res.success) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Xatolik yuz berdi: ${res.error}`,
      });
      return true;
    }

    const rec = res.receivable!;
    await botService.sendMessage({
      chat_id: chatId,
      text: `✅ <b>Mijoz qarzi muvaffaqiyatli qayd etildi!</b>

👤 <b>Mijoz:</b> ${rec.customer_name} ${rec.phone ? `(${rec.phone})` : ''}
➕ <b>Yangi qarz:</b> <code>+${amount.toLocaleString()}</code> so‘m
📊 <b>Umumiy qarzi:</b> <b>${rec.total_debt.toLocaleString()} so‘m</b>
📝 <b>Izoh:</b> ${note || 'Nasiyaga savdo'}

<i>Qarz harakati buxgalteriya balansi va Mijoz qarzlari daftariga kiritildi.</i>`,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '👥 Qarzdorlar ro‘yxati', callback_data: 'acc_receivables_list' }],
          [{ text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' }],
        ],
      },
    });

    return true;
  }

  public async startCustomerPaymentInput(chatId: number | string, userId: number | string): Promise<void> {
    const receivables = db.getCustomerReceivables().filter((r) => r.total_debt > 0);
    if (receivables.length === 0) {
      await botService.sendMessage({
        chat_id: chatId,
        text: 'ℹ️ Hozirda qarzdor mijozlar yo‘q. Barcha mijoz qarzlar to‘langan!',
      });
      return;
    }

    this.setState(userId, 'AWAITING_CUSTOMER_PAYMENT_INPUT', {});

    let text = `✅ <b>MIJOZDAN QARZ QABUL QILISH (TO‘LOV)</b>

Mijoz to‘lovini quyidagi tartibda yuboring:
<code>MijozIsmi Summa [usul: naqd/click/terminal]</code>

Misol:
• <code>Ali 100000 naqd</code>
• <code>Vali 50000 click</code>

<b>Amaldagi qarzdorlar:</b>\n`;
    receivables.forEach((r) => {
      text += `• <b>${r.customer_name}</b>: ${r.total_debt.toLocaleString()} so‘m\n`;
    });
    text += `\n<i>(Bekor qilish uchun: /cancel)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    });
  }

  public async handleCustomerPaymentInput(
    chatId: number | string,
    userId: number | string,
    userName: string,
    text: string
  ): Promise<boolean> {
    const parts = text.trim().split(/[\s,]+/);
    if (parts.length < 2) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Noto‘g‘ri format! Format: <code>Ism Summa [naqd/click/terminal]</code>\nMisol: <code>Ali 100000</code>`,
        parse_mode: 'HTML',
      });
      return true;
    }

    const name = parts[0].toLowerCase();
    const amount = parseInt(parts[1], 10);
    if (isNaN(amount) || amount <= 0) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Noto‘g‘ri summa! Faqat musbat son kiriting.`,
      });
      return true;
    }

    let method: AccountingPaymentMethod = 'CASH';
    if (parts.length >= 3) {
      const m = parts[2].toLowerCase();
      if (m.includes('click')) method = 'CLICK';
      else if (m.includes('term') || m.includes('karta')) method = 'TERMINAL';
    }

    const receivables = db.getCustomerReceivables();
    const found = receivables.find(
      (r) => r.customer_name.toLowerCase().includes(name) || r.customer_id.toLowerCase().includes(name)
    );

    if (!found) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ "${parts[0]}" ismli qarzdor mijoz topilmadi! Iltimos, ismni to‘g‘ri yozing.`,
      });
      return true;
    }

    const res = accountingEngine.recordCustomerPayment({
      customerId: found.customer_id,
      amount,
      paymentMethod: method,
      note: `Telegram orqali qarz to‘lovi (@${userName || userId})`,
      createdBy: `Admin (@${userName || userId})`,
    });

    this.clearState(userId);

    if (!res.success) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ To‘lovni qabul qilib bo‘lmadi: ${res.error}`,
      });
      return true;
    }

    const rec = res.receivable!;
    await botService.sendMessage({
      chat_id: chatId,
      text: `✅ <b>Mijoz qarz to‘lovi muvaffaqiyatli qabul qilindi!</b>

👤 <b>Mijoz:</b> ${rec.customer_name}
💵 <b>To‘langan summa:</b> <code>${amount.toLocaleString()}</code> so‘m (${method === 'CLICK' ? '📱 Click' : method === 'TERMINAL' ? '💳 Terminal' : '💵 Naqd'})
⚖️ <b>Qoldiq qarz:</b> <b>${rec.total_debt.toLocaleString()} so‘m</b>

<i>Kassa hisoblari va mijozning qarz balansi mos ravishda yangilandi.</i>`,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '👥 Qarzdorlar ro‘yxati', callback_data: 'acc_receivables_list' }],
          [{ text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' }],
        ],
      },
    });

    return true;
  }

  // ==========================================
  // 7. 🔒 KUNNI YOPISH (Z-OTCHYOT / CLOSING)
  // ==========================================
  public async showDailyClosingMenu(chatId: number | string, userId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const closing = db.getDailyClosingByDate(today);
    const theoretical = accountingEngine.calculateTheoreticalCash(today);

    const isSuper = this.isSuperAdmin(userId);

    const inlineButtons: TelegramInlineKeyboardButton[][] = [];

    if (!closing || closing.status === 'OPEN') {
      inlineButtons.push([
        { text: '🔒 Z-Otchyot: Kunni yopish', callback_data: 'acc_close_day_start' },
      ]);
    } else {
      if (isSuper) {
        inlineButtons.push([
          { text: '🔓 Kunni qayta ochish (Super Admin)', callback_data: 'acc_reopen_day' },
        ]);
      }
    }

    inlineButtons.push([
      { text: '🔄 Yangilash', callback_data: 'acc_closing_refresh' },
      { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
    ]);

    let text = `🔒 <b>KUNNI YOPISH (Z-OTCHYOT) RECONCILIATION</b>
📅 <b>Sana:</b> ${today}
📍 <b>Holat:</b> <b>${closing?.status === 'CLOSED' ? '🔒 YOPILGAN VA QULFLANGAN' : '🟢 OCHIQ'}</b>

📊 <b>KUNLIK KASSA HARAKATLARI:</b>
• Boshlang‘ich qoldiq: <code>${theoretical.openingCash.toLocaleString()}</code> so‘m
• Bugungi naqd savdo: <code>+${theoretical.todayCashSales.toLocaleString()}</code> so‘m
• Naqd firma to‘lovlari: <code>-${theoretical.todaySupplierCashPaid.toLocaleString()}</code> so‘m
• Naqd xarajatlar: <code>-${theoretical.todayExpensesCash.toLocaleString()}</code> so‘m
━━━━━━━━━━━━━━━━━
🎯 <b>NAZARIY KASSA QOLDIG‘I:</b> <b>${theoretical.theoreticalCash.toLocaleString()} so‘m</b>\n`;

    if (closing?.status === 'CLOSED') {
      const diff = closing.cash_drawer?.difference ?? closing.cash_difference ?? 0;
      const diffLabel = diff === 0 ? '✅ 0 (Mos keldi)' : diff > 0 ? `🟢 +${diff.toLocaleString()} (Ortiqcha)` : `🔴 ${diff.toLocaleString()} (Kamomad)`;

      text += `\n<b>Haqiqiy sanalgan kassa:</b> <b>${(closing.cash_drawer?.actual_cash ?? closing.actual_cash ?? 0).toLocaleString()} so‘m</b>
<b>Tafovut:</b> ${diffLabel}
<b>Yopgan shaxs:</b> ${closing.closed_by || 'Admin'} (${closing.closed_at?.split('T')[1]?.slice(0, 5)})`;
    } else {
      text += `\n<i>Kunni yopish uchun haqiqiy kassa pulini sanab, "Z-Otchyot: Kunni yopish" tugmasini bosing:</i>`;
    }

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: inlineButtons },
    });
  }

  public async startDailyClosingInput(chatId: number | string, userId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const theoretical = accountingEngine.calculateTheoreticalCash(today);

    this.setState(userId, 'AWAITING_ACTUAL_CASH_AMOUNT', {
      theoreticalCash: theoretical.theoreticalCash,
    });

    const text = `🔒 <b>Z-OTCHYOT: HAQIQIY KASSANI SANASH</b>

Nazariy jihatdan kassada <b>${theoretical.theoreticalCash.toLocaleString()} so‘m</b> bo‘lishi kerak.

Kassadagi haqiqiy sanalgan naqd pul summasini yozing:
Misol: <code>${theoretical.theoreticalCash}</code>

<i>(Bekor qilish: /cancel)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    });
  }

  public async handleDailyClosingInput(
    chatId: number | string,
    userId: number | string,
    userName: string,
    text: string
  ): Promise<boolean> {
    const actualCash = parseInt(text.replace(/\s+/g, ''), 10);
    if (isNaN(actualCash) || actualCash < 0) {
      await botService.sendMessage({
        chat_id: chatId,
        text: '❌ Noto‘g‘ri summa! Faqat musbat son kiriting.',
      });
      return true;
    }

    const today = getTashkentDateString();
    const theoretical = accountingEngine.calculateTheoreticalCash(today);
    const diff = actualCash - theoretical.theoreticalCash;

    if (diff !== 0) {
      // Discrepancy flow (Section 4: Kassa farqi aniqlanganda)
      this.setState(userId, 'AWAITING_CASH_DISCREPANCY_REASON', {
        actualCash,
        diff,
        theoreticalCash: theoretical.theoreticalCash,
      });

      const diffSign = diff > 0 ? `+${diff.toLocaleString()}` : `${diff.toLocaleString()}`;
      const inlineKeyboard: TelegramInlineKeyboardMarkup = {
        inline_keyboard: [
          [
            { text: '❌ Xato', callback_data: `acc_diff_reason_Xato_${actualCash}` },
            { text: '🔴 Kamomad', callback_data: `acc_diff_reason_Kamomad_${actualCash}` },
          ],
          [
            { text: '💸 Qo‘shimcha xarajat', callback_data: `acc_diff_reason_QoshimchaXarajat_${actualCash}` },
            { text: '⚪ Boshqa sabab', callback_data: `acc_diff_reason_Boshqa_${actualCash}` },
          ],
          [
            { text: '🔙 Bekor qilish', callback_data: 'acc_back_to_menu' },
          ],
        ],
      };

      await botService.sendMessage({
        chat_id: chatId,
        text: `⚠️ <b>KASSA FARQI ANIQLANDI!</b>

🎯 <b>Nazariy (kutilayotgan) kassa:</b> <code>${theoretical.theoreticalCash.toLocaleString()}</code> so‘m
💵 <b>Real (sanalgan) kassa:</b> <code>${actualCash.toLocaleString()}</code> so‘m
⚖️ <b>Farq (Tafovut):</b> <b>${diffSign} so‘m</b>

<i>Iltimos, farq sababini tanlang:</i>`,
        parse_mode: 'HTML',
        reply_markup: inlineKeyboard,
      });
      return true;
    }

    // When diff === 0
    const res = accountingEngine.submitCashClosing({
      date: today,
      actualCash,
      closedBy: `Super Admin (@${userName || userId})`,
      note: 'Telegram orqali kun yopildi (Tafovutsiz 0)',
    });

    this.clearState(userId);

    if (!res.success) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Kunni yopib bo‘lmadi: ${res.error || (res as any).message || 'Xatolik yuz berdi'}`,
      });
      return true;
    }

    const closing = res.closing!;
    await botService.sendMessage({
      chat_id: chatId,
      text: `🔒 <b>KUN MUVAFFAQIYATLI YOPILDI (Z-OTCHYOT)</b>

📅 <b>Sana:</b> ${today}
🎯 <b>Nazariy kassa:</b> ${(closing.cash_drawer?.theoretical_cash ?? closing.expected_cash ?? 0).toLocaleString()} so‘m
💵 <b>Haqiqiy sanalgan:</b> ${actualCash.toLocaleString()} so‘m
⚖️ <b>Tafovut:</b> ✅ To‘liq mos keldi (0)

🔒 <i>Kun holati "CLOSED" deb qulflanadi. Barcha operatsiyalar yakunlandi.</i>`,
      parse_mode: 'HTML',
      reply_markup: this.getAccountingMenuKeyboard(),
    });

    return true;
  }

  public async handleDiscrepancyReasonSelected(
    chatId: number | string,
    userId: number | string,
    reason: string,
    actualCash: number
  ): Promise<void> {
    this.setState(userId, 'AWAITING_CASH_DISCREPANCY_NOTE', {
      actualCash,
      reason,
    });

    const text = `📝 Sababi: <b>${reason}</b> tanlandi.

Iltimos, kassa farqi bo‘yicha qisqa izoh yozing:
<i>(Izohsiz davom etish uchun shunchaki <code>-</code> deb yuboring)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    });
  }

  public async handleDiscrepancyNoteInput(
    chatId: number | string,
    userId: number | string,
    userName: string,
    noteText: string,
    data: Record<string, any>
  ): Promise<boolean> {
    const today = getTashkentDateString();
    const actualCash = data.actualCash || 0;
    const reason = data.reason || 'Kassa farqi';
    const cleanNote = noteText.trim() === '-' ? reason : `${reason}: ${noteText.trim()}`;

    const res = accountingEngine.submitCashClosing({
      date: today,
      actualCash,
      closedBy: `Super Admin (@${userName || userId})`,
      note: cleanNote,
    });

    this.clearState(userId);

    if (!res.success) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Kunni yopib bo‘lmadi: ${res.error || (res as any).message || 'Xatolik yuz berdi'}`,
      });
      return true;
    }

    const closing = res.closing!;
    const diff = closing.cash_drawer?.difference ?? closing.cash_difference ?? 0;
    const diffLabel = diff === 0 ? '✅ To‘liq mos keldi (0)' : diff > 0 ? `🟢 +${diff.toLocaleString()} so‘m (Ortiqcha)` : `🔴 ${diff.toLocaleString()} so‘m (Kamomad)`;

    await botService.sendMessage({
      chat_id: chatId,
      text: `🔒 <b>KUN MUVAFFAQIYATLI YOPILDI (Z-OTCHYOT)</b>

📅 <b>Sana:</b> ${today}
🎯 <b>Nazariy kassa:</b> ${(closing.cash_drawer?.theoretical_cash ?? closing.expected_cash ?? 0).toLocaleString()} so‘m
💵 <b>Haqiqiy sanalgan:</b> ${actualCash.toLocaleString()} so‘m
⚖️ <b>Tafovut:</b> ${diffLabel}
📝 <b>Sabab/Izoh:</b> <i>${cleanNote}</i>

🔒 <i>Kun holati "CLOSED" deb qulflanadi. Barcha operatsiyalar yakunlandi.</i>`,
      parse_mode: 'HTML',
      reply_markup: this.getAccountingMenuKeyboard(),
    });

    return true;
  }

  // ==========================================
  // 8. 📦 OMBOR VA TOVAR QOLDIG‘I (STOCK)
  // ==========================================
  public async showOmborStatus(chatId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const products = db.getProducts();
    const stockMovements = db.getStockMovements();
    const todayMovements = stockMovements.filter((m) => (m.created_at || '').startsWith(today));

    const todayIn = todayMovements
      .filter((m) => m.type === 'PURCHASE_IN')
      .reduce((sum, m) => sum + m.quantity, 0);

    const todayOut = todayMovements
      .filter((m) => m.type === 'SALE_OUT')
      .reduce((sum, m) => sum + m.quantity, 0);

    const totalCostValue = products.reduce((sum, p) => {
      const qty = p.stock_quantity ?? p.stockQuantity ?? 0;
      const cost = p.cost_price ?? p.costPrice ?? Math.round(p.price * 0.75);
      return sum + qty * cost;
    }, 0);

    const totalRetailValue = products.reduce((sum, p) => {
      const qty = p.stock_quantity ?? p.stockQuantity ?? 0;
      return sum + qty * p.price;
    }, 0);

    const lowStock = products.filter((p) => (p.stock_quantity ?? p.stockQuantity ?? 0) <= 5);

    let lowStockText = '';
    if (lowStock.length === 0) {
      lowStockText = '✅ Hozirda zaxirasi tugayotgan tovarlar yo‘q.';
    } else {
      lowStockText = lowStock
        .slice(0, 8)
        .map(
          (p, idx) =>
            `${idx + 1}. <b>${p.name_uz || p.nameUz}</b>: <code>${p.stock_quantity ?? p.stockQuantity ?? 0} ${p.unit}</code> (Tannarx: ${(p.cost_price ?? p.costPrice ?? Math.round(p.price * 0.75)).toLocaleString()} so‘m)`
        )
        .join('\n');
    }

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '➕ Tovar kirimi (Prixod)', callback_data: 'acc_new_purchase' },
          { text: '📷 AI Nakladnoy OCR', callback_data: 'acc_ocr_nakladnoy' },
        ],
        [
          { text: '🔄 Yangilash', callback_data: 'acc_ombor_refresh' },
          { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    const text = `📦 <b>SAHAR.UZ • OMBOR VA TOVAR QOLDIG‘I</b>
📅 <b>Sana:</b> ${today}

📊 <b>Tovar harakati (Bugun):</b>
• 📥 Bugungi kirim: <b>+${todayIn} dona</b>
• 📤 Bugungi sotuv (chiqim): <b>-${todayOut} dona</b>
• 🏷 Jami tovar turlari: <b>${products.length} ta</b>

💎 <b>Ombor moliyaviy qiymati:</b>
• 🏭 <b>Tannarx bo‘yicha jami:</b> <code>${totalCostValue.toLocaleString()}</code> so‘m
• 🏷 <b>Sotish narxi bo‘yicha:</b> <code>${totalRetailValue.toLocaleString()}</code> so‘m
• 📈 <b>Kutilayotgan potensial foyda:</b> <b>${(totalRetailValue - totalCostValue).toLocaleString()} so‘m</b>

⚠️ <b>Kam qolgan tovarlar (<= 5 dona):</b>
${lowStockText}

<i>Weighted Average (o‘rtacha tortilgan tannarx) usulida avtomatik hisoblanadi.</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  // ==========================================
  // 9. 📱 CLICK HISOBI
  // ==========================================
  public async showClickAccount(chatId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const accounts = db.getCashAccounts();
    const clickBalance = accounts.find((a) => a.type === 'CLICK')?.balance || 0;

    const todaySale = db.getDailySaleByDate(today);
    const todayClickSale = todaySale?.electronicAmount || 0;

    const supplierPayments = db.getSupplierPaymentsByDate(today).filter((p) => p.payment_method === 'CLICK');
    const todayClickToSupplier = supplierPayments.reduce((sum, p) => sum + p.amount, 0);

    const expenses = db.getExpensesByDate(today).filter((e) => e.account_type === 'CLICK' || e.payment_method === 'CLICK');
    const todayClickExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);

    const txs = db.getAccountingTransactions()
      .filter((t) => t.account_type === 'CLICK' || t.details?.accountType === 'CLICK')
      .slice(0, 5);

    let txText = '<i>Oxirgi tranzaksiyalar mavjud emas</i>';
    if (txs.length > 0) {
      txText = txs
        .map((t, idx) => {
          const sign = t.type.includes('IN') || t.type === 'SALE' ? '+' : '-';
          return `${idx + 1}. ${sign}${t.amount.toLocaleString()} so‘m | ${t.description}`;
        })
        .join('\n');
    }

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '🏢 Clickdan firmaga to‘lov', callback_data: 'acc_suppliers_list' },
          { text: '💸 Clickdan xarajat', callback_data: 'acc_exp_cat_cat-boshqa' },
        ],
        [
          { text: '🔄 Yangilash', callback_data: 'acc_click_refresh' },
          { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    const text = `📱 <b>CLICK HISOBI VA BALANSI</b>
📅 <b>Sana:</b> ${today}

📱 <b>Bugungi Click savdo:</b> <code>${todayClickSale.toLocaleString()}</code> so‘m
🏢 <b>Clickdan firmaga berilgan:</b> <code>${todayClickToSupplier.toLocaleString()}</code> so‘m
💸 <b>Clickdan boshqa xarajat:</b> <code>${todayClickExpenses.toLocaleString()}</code> so‘m
━━━━━━━━━━━━━━━━━
💎 <b>Click qoldig‘i:</b> <b>${clickBalance.toLocaleString()} so‘m</b>

📜 <b>Oxirgi Click operatsiyalari:</b>
${txText}`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  // ==========================================
  // 10. 💳 TERMINAL HISOBI
  // ==========================================
  public async showTerminalAccount(chatId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const accounts = db.getCashAccounts();
    const terminalBalance = accounts.find((a) => a.type === 'TERMINAL')?.balance || 0;

    const todaySale = db.getDailySaleByDate(today);
    const todayTerminalSale = todaySale?.cardAmount || 0;

    const txs = db.getAccountingTransactions()
      .filter((t) => t.account_type === 'TERMINAL' || t.details?.accountType === 'TERMINAL')
      .slice(0, 5);

    let txText = '<i>Oxirgi tranzaksiyalar mavjud emas</i>';
    if (txs.length > 0) {
      txText = txs
        .map((t, idx) => {
          const sign = t.type.includes('IN') || t.type === 'SALE' ? '+' : '-';
          return `${idx + 1}. ${sign}${t.amount.toLocaleString()} so‘m | ${t.description}`;
        })
        .join('\n');
    }

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '🔄 Yangilash', callback_data: 'acc_terminal_refresh' },
          { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    const text = `💳 <b>BANK TERMINALI HISOBI VA BALANSI</b>
📅 <b>Sana:</b> ${today}

💳 <b>Bugungi terminal savdo:</b> <code>${todayTerminalSale.toLocaleString()}</code> so‘m
🏦 <b>Terminaldan chiqarilgan pul:</b> <code>0</code> so‘m
━━━━━━━━━━━━━━━━━
💎 <b>Terminal qoldig‘i:</b> <b>${terminalBalance.toLocaleString()} so‘m</b>

<i>Bank inkassatsiya va hisob-kitoblar avtomatik sinxronlanadi.</i>

📜 <b>Oxirgi Terminal operatsiyalari:</b>
${txText}`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  // ==========================================
  // 11. 📈 FOYDA VA ZARAR HISOBOTI (P&L)
  // ==========================================
  public async showProfitReport(chatId: number | string, period: string = 'today'): Promise<void> {
    const rep = accountingEngine.getReportForPeriod(period);

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '📅 Bugun', callback_data: 'acc_rep_today' },
          { text: '📅 Kecha', callback_data: 'acc_rep_yesterday' },
        ],
        [
          { text: '📅 7 kun', callback_data: 'acc_rep_7days' },
          { text: '📅 30 kun', callback_data: 'acc_rep_30days' },
        ],
        [
          { text: '📅 Joriy oy', callback_data: 'acc_rep_this_month' },
          { text: '📅 O‘tgan oy', callback_data: 'acc_rep_last_month' },
        ],
        [
          { text: '🏆 Top Analitika', callback_data: 'acc_top_analytics' },
          { text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    const isSingleDay = period === 'today' || period === 'yesterday';
    const displayTitle = isSingleDay
      ? `📊 <b>${rep.startDate} KUNLIK HISOBOT</b>`
      : `📊 <b>${rep.periodLabel.toUpperCase()} HISOBOTI (${rep.startDate} — ${rep.endDate})</b>`;

    const diffVal = rep.cash.difference || 0;
    const diffText = diffVal === 0 ? '0' : diffVal > 0 ? `+${diffVal.toLocaleString()}` : `${diffVal.toLocaleString()}`;

    const text = `${displayTitle}

<b>SAVDO</b>
Jami savdo:
<b>${rep.sales.total.toLocaleString()} so‘m</b>
Naqd:
${rep.sales.cash.toLocaleString()} so‘m
Click:
${rep.sales.click.toLocaleString()} so‘m
Terminal:
${rep.sales.terminal.toLocaleString()} so‘m
Qarz:
${rep.sales.debt.toLocaleString()} so‘m

<b>TOVAR KIRIMI</b>
${isSingleDay ? 'Bugungi kirim' : 'Jami kirim'}:
<b>${rep.purchases.total.toLocaleString()} so‘m</b> (${rep.purchases.count} ta nakladnoy)

<b>FIRMALARGA TO‘LOV</b>
Bugungi tovar uchun:
${rep.supplier_payments.today_sales.toLocaleString()} so‘m
Oldingi qarz uchun:
${(rep.supplier_payments.past_sales + rep.supplier_payments.old_debt).toLocaleString()} so‘m
Click orqali:
${rep.supplier_payments.click.toLocaleString()} so‘m
Naqd:
${rep.supplier_payments.cash.toLocaleString()} so‘m
Jami to‘lov:
<b>${rep.supplier_payments.total.toLocaleString()} so‘m</b>

<b>XARAJATLAR</b>
Non:
${rep.expenses.bread.toLocaleString()} so‘m
Elektr:
${rep.expenses.electricity.toLocaleString()} so‘m
Transport:
${rep.expenses.transport.toLocaleString()} so‘m
Boshqa:
${rep.expenses.other.toLocaleString()} so‘m
Jami xarajat:
<b>${rep.expenses.total.toLocaleString()} so‘m</b>

<b>KASSA</b>
Kutilayotgan:
${rep.cash.expected.toLocaleString()} so‘m
Real:
${rep.cash.actual.toLocaleString()} so‘m
Farq:
<b>${diffText} so‘m</b>

<b>QARZLAR</b>
Mijozlar qarzi:
<b>+${rep.accounts.customer_debt_total.toLocaleString()} so‘m</b>
Firmalarga qarz:
<b>-${rep.accounts.supplier_debt_total.toLocaleString()} so‘m</b>

<b>FOYDA</b>
Savdo:
${rep.profit.sales.toLocaleString()} so‘m
Tannarx:
-${rep.profit.cost_of_goods.toLocaleString()} so‘m
Yalpi foyda:
<b>${rep.profit.gross_profit.toLocaleString()} so‘m</b>
Xarajat:
-${rep.profit.expenses.toLocaleString()} so‘m
━━━━━━━━━━━━━━━━━
🚀 <b>SOF FOYDA:</b>
<b>${rep.profit.net_profit.toLocaleString()} so‘m</b>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  public async showTopAnalytics(chatId: number | string): Promise<void> {
    const analytics = accountingEngine.getTopAnalytics();

    let topSoldText = analytics.top10Sold.length > 0
      ? analytics.top10Sold.slice(0, 5).map((p, i) => `${i + 1}. <b>${p.name}</b>: ${p.soldCount} dona (Tushum: ${p.revenue.toLocaleString()} so‘m)`).join('\n')
      : '<i>Ma’lumotlar to‘planmoqda</i>';

    let topProfitText = analytics.top10Profit.length > 0
      ? analytics.top10Profit.slice(0, 5).map((p, i) => `${i + 1}. <b>${p.name}</b>: +${p.profit.toLocaleString()} so‘m (${p.soldCount} dona)`).join('\n')
      : '<i>Ma’lumotlar to‘planmoqda</i>';

    let topDebtorsText = analytics.topDebtorSuppliers.length > 0
      ? analytics.topDebtorSuppliers.slice(0, 5).map((s, i) => `${i + 1}. <b>${s.name}</b>: ${s.currentDebt.toLocaleString()} so‘m`).join('\n')
      : '<i>Qarzdorlik yo‘q</i>';

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '🔙 Foyda hisobotiga', callback_data: 'acc_rep_today' },
          { text: '🔙 Asosiy menyuga', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    const text = `🏆 <b>SAHAR.UZ • TOP BIZNES ANALITIKA</b>

🔥 <b>Eng ko‘p sotilgan mahsulotlar:</b>
${topSoldText}

💰 <b>Eng ko‘p foyda keltirgan mahsulotlar:</b>
${topProfitText}

🏢 <b>Eng katta qarz bo‘lgan firmalar:</b>
${topDebtorsText}`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  // ==========================================
  // 12. 📷 AI NAKLADNOY OCR SIMULATSIYASI
  // ==========================================
  public async startOcrNakladnoySimulation(chatId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const suppliers = db.getSuppliers();
    const supplier = suppliers[0] || { id: 'sup-coca-cola', name: 'Toshkent Oziq-Ovqat Baza' };

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '✅ Tasdiqlash va kirim qilish', callback_data: 'acc_ocr_confirm' },
        ],
        [
          { text: '✏️ Tahrirlash', callback_data: 'acc_new_purchase' },
          { text: '❌ Bekor qilish', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    const text = `📷 <b>AI NAKLADNOY SCANNER (OCR)</b>
<i>Kelajak AI OCR arxitekturasi integratsiyasi</i>

Foydalanuvchi nakladnoy rasmini yubordi.
AI quyidagi ma’lumotlarni aniqladi:

📄 <b>Nakladnoy raqami:</b> NAK-2026/8941
📅 <b>Sana:</b> ${today}
🏢 <b>Yetkazib beruvchi:</b> ${supplier.name}
📦 <b>Mahsulot:</b> Kungaboqar yog‘i 'Zolotoye Solnyshko' 1L
🔢 <b>Soni:</b> 20 dona
💰 <b>Kelish narxi (tannarx):</b> 14 500 so‘m
🏷 <b>Tavsiya etilgan sotish narxi:</b> 17 500 so‘m
━━━━━━━━━━━━━━━━━
💵 <b>Jami faktura summasi:</b> <b>290 000 so‘m</b>

<b>Topilgan ma’lumotlarni tasdiqlaysizmi?</b>
<i>(Tasdiqlaganingizdan so‘ng tovar omborga kirim qilinadi va hisob-kitob bazasiga yoziladi)</i>`;

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  public async handleOcrConfirm(chatId: number | string, userId: number | string): Promise<void> {
    const today = getTashkentDateString();
    const suppliers = db.getSuppliers();
    const supplier = suppliers[0] || { id: 'sup-coca-cola', name: 'Toshkent Oziq-Ovqat Baza' };

    const res = accountingEngine.recordPurchase({
      supplier_id: supplier.id,
      date: today,
      invoice_number: `NAK-2026/8941`,
      items: [
        {
          product_name: "Kungaboqar yog‘i 'Zolotoye Solnyshko' 1L",
          barcode: '4780001234567',
          quantity: 20,
          unit: 'dona',
          cost_price: 14500,
          selling_price: 17500,
        },
      ],
      payment_status: 'UNPAID',
      paid_amount: 0,
      payment_method: 'CASH',
      note: 'AI OCR Nakladnoy orqali kiritildi',
      created_by: `Admin (@${userId})`,
    });

    if (!res.success) {
      await botService.sendMessage({
        chat_id: chatId,
        text: `❌ Xatolik yuz berdi: ${res.error || 'Noma’lum xatolik'}`,
      });
      return;
    }

    await botService.sendMessage({
      chat_id: chatId,
      text: `✅ <b>NAKLADNOY MUVAFFARIYATLI TASDIQLANDI VA KIRIM QILINDI!</b>

📄 <b>Faktura:</b> NAK-2026/8941
🏢 <b>Ta’minotchi:</b> ${supplier.name}
📦 <b>Mahsulot:</b> Kungaboqar yog‘i 'Zolotoye Solnyshko' 1L (+20 dona)
💰 <b>Tannarx:</b> 14 500 so‘m
💵 <b>Jami summa:</b> 290 000 so‘m

<i>Ombor zaxirasi oshirildi, firma qarzi hisoblandi va Weighted Average tannarx yangilandi.</i>`,
      parse_mode: 'HTML',
      reply_markup: this.getAccountingMenuKeyboard(),
    });
  }

  // ==========================================
  // 13. 🧪 8 TA BUXGALTERIYA TESTLARI
  // ==========================================
  public async runAndDisplayTests(chatId: number | string): Promise<void> {
    const results = accountingEngine.runAccountingTestSuite();
    const passedCount = results.filter((r) => r.passed).length;
    const failedCount = results.length - passedCount;

    let text = `🧪 <b>8 TA PROFESSIONAL BUXGALTERIYA TESTLARI</b>
<i>(Section 33 Buxgalteriya talablari asosida)</i>\n\n`;

    results.forEach((r, idx) => {
      const badge = r.passed ? '✅' : '❌';
      text += `${badge} <b>TEST ${idx + 1}: ${r.name || r.testName}</b>\n`;
      text += `• <b>Kutilgan:</b> <code>${r.expected}</code>\n`;
      text += `• <b>Haqiqiy:</b> <code>${r.actual}</code>\n`;
      text += `• <b>Natija:</b> <i>${r.details}</i>\n\n`;
    });

    text += `━━━━━━━━━━━━━━━━━\n`;
    text += `📊 <b>XULOSA:</b>\n`;
    text += `✅ O‘tdi: <b>${passedCount} / ${results.length} ta</b>\n`;
    if (failedCount === 0) {
      text += `🎉 <b>Barcha 8 ta buxgalteriya testi 100% YASHIL! Double-entry ledger va kassa to‘liq himoyalangan.</b>`;
    } else {
      text += `⚠️ <b>${failedCount} ta testda tafovut aniqlandi.</b>`;
    }

    const inlineKeyboard: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          { text: '🔄 Qayta test qilish', callback_data: 'acc_run_tests' },
          { text: '🔙 Asosiy menyu', callback_data: 'acc_back_to_menu' },
        ],
      ],
    };

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: inlineKeyboard,
    });
  }

  // ==========================================
  // 14. 📈 MOLIYAVIY HISOBOT (P&L REPORT)
  // ==========================================
  public async showFinancialReport(chatId: number | string): Promise<void> {
    await this.showProfitReport(chatId, 'today');
  }

  // ==========================================
  // 15. 📜 AUDIT & TRANZAKSIYALAR (LEDGER)
  // ==========================================
  public async showAuditTransactions(chatId: number | string): Promise<void> {
    const txs = db.getAccountingTransactions().slice(0, 8);

    if (txs.length === 0) {
      await botService.sendMessage({
        chat_id: chatId,
        text: '📜 <i>Hozircha audit tranzaksiyalari mavjud emas.</i>',
        parse_mode: 'HTML',
      });
      return;
    }

    let text = `📜 <b>OXIRGI AUDIT TRANZAKSIYALARI (LEDGER)</b>\n\n`;

    txs.forEach((tx, idx) => {
      const typeLabel =
        tx.type === 'DAILY_SALE'
          ? '📊 Savdo'
          : tx.type === 'SUPPLIER_PAYMENT'
          ? '🏢 Firma to‘lovi'
          : tx.type === 'PURCHASE'
          ? '➕ Prixod'
          : tx.type === 'EXPENSE'
          ? '💸 Xarajat'
          : tx.type === 'REVERSAL'
          ? '🔄 Storno'
          : tx.type;

      text += `${idx + 1}. <b>${typeLabel}</b> — ${tx.amount.toLocaleString()} so‘m\n   ${tx.debit_account} ➡️ ${tx.credit_account}\n   <i>${tx.description}</i> (${formatTashkentDateTime(tx.created_at, { timeOnly: true })})\n`;
    });

    await botService.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🔄 Yangilash', callback_data: 'acc_audit_refresh' }],
          [{ text: '🔙 Menyuga', callback_data: 'acc_back_to_menu' }],
        ],
      },
    });
  }

  // ==========================================
  // MAIN ROUTERS
  // ==========================================

  public async handleAccountingMessage(
    chatId: number | string,
    text: string,
    userId: number | string,
    userName?: string
  ): Promise<boolean> {
    const cleanText = text.trim();

    // Cancel command
    if (cleanText === '/cancel' || cleanText === '🔙 Asosiy admin menyu') {
      this.clearState(userId);
      await botService.sendMessage({
        chat_id: chatId,
        text: '🔙 Asosiy admin boshqaruv paneliga qaytildi.',
        reply_markup: keyboardService.getAdminMenuKeyboard(),
      });
      return true;
    }

    // Active state handling
    const state = this.getState(userId);
    if (state) {
      if (state.step === 'AWAITING_DAILY_SALE_TEXT') {
        return await this.handleDailySaleInput(chatId, userId, userName || '', cleanText);
      }
      if (state.step === 'AWAITING_SUPPLIER_PAYMENT_AMOUNT') {
        return await this.handleSupplierPaymentAmount(chatId, userId, userName || '', cleanText, state.data);
      }
      if (state.step === 'AWAITING_EXPENSE_AMOUNT') {
        return await this.handleExpenseAmount(chatId, userId, userName || '', cleanText, state.data);
      }
      if (state.step === 'AWAITING_PURCHASE_LINES') {
        return await this.handlePurchaseLinesInput(chatId, userId, userName || '', cleanText, state.data);
      }
      if (state.step === 'AWAITING_ACTUAL_CASH_AMOUNT') {
        return await this.handleDailyClosingInput(chatId, userId, userName || '', cleanText);
      }
      if (state.step === 'AWAITING_CASH_DISCREPANCY_NOTE') {
        return await this.handleDiscrepancyNoteInput(chatId, userId, userName || '', cleanText, state.data);
      }
      if (state.step === 'AWAITING_NEW_EXP_CATEGORY_NAME') {
        return await this.handleNewExpenseCategoryInput(chatId, userId, cleanText);
      }
      if (state.step === 'AWAITING_CUSTOMER_DEBT_INPUT') {
        return await this.handleCustomerDebtInput(chatId, userId, userName || '', cleanText);
      }
      if (state.step === 'AWAITING_CUSTOMER_PAYMENT_INPUT') {
        return await this.handleCustomerPaymentInput(chatId, userId, userName || '', cleanText);
      }
    }

    // Direct Menu Navigation
    if (cleanText === '💰 Hisob-kitob' || cleanText === '/hisob' || cleanText === '/accounting') {
      await this.sendAccountingMenu(chatId, userId);
      return true;
    }

    if (cleanText === '📊 Kunlik savdo' || cleanText === '/savdo') {
      await this.showDailySales(chatId, userId);
      return true;
    }

    if (cleanText === '➕ Tovar kirimi' || cleanText === '➕ Tovar kirimi (Prixod)' || cleanText === '/prixod') {
      await this.showPurchasesMenu(chatId);
      return true;
    }

    if (cleanText === '📦 Ombor' || cleanText === '/ombor') {
      await this.showOmborStatus(chatId);
      return true;
    }

    if (cleanText === '💵 Kassa' || cleanText === '💵 Kassa holati' || cleanText === '/kassa') {
      await this.showCashStatus(chatId);
      return true;
    }

    if (cleanText === '📱 Click' || cleanText === '📱 Click hisobi' || cleanText === '/click') {
      await this.showClickAccount(chatId);
      return true;
    }

    if (cleanText === '💳 Terminal' || cleanText === '💳 Terminal hisobi' || cleanText === '/terminal') {
      await this.showTerminalAccount(chatId);
      return true;
    }

    if (cleanText === '🏢 Firmalar' || cleanText === '🏢 Firmalarga to‘lov' || cleanText === '/firmalar') {
      await this.showSupplierPaymentsMenu(chatId);
      return true;
    }

    if (cleanText === '👥 Mijoz qarzlari' || cleanText === '/qarz') {
      await this.showReceivablesMenu(chatId);
      return true;
    }

    if (cleanText === '💸 Xarajatlar' || cleanText === '💸 Xarajat kiritish' || cleanText === '/xarajat') {
      await this.showExpenseCategories(chatId);
      return true;
    }

    if (cleanText === '📈 Foyda' || cleanText === '📈 Moliyaviy hisobot' || cleanText === '/foyda') {
      await this.showProfitReport(chatId, 'today');
      return true;
    }

    if (cleanText === '📊 Hisobotlar' || cleanText === '/hisobot') {
      await this.showProfitReport(chatId, 'today');
      return true;
    }

    if (cleanText === '📜 Operatsiyalar tarixi' || cleanText === '📜 Audit & Tranzaksiyalar' || cleanText === '/audit') {
      await this.showAuditTransactions(chatId);
      return true;
    }

    if (cleanText === '🔒 Kunni yopish (Z-Otchyot)' || cleanText === '/zreport') {
      await this.showDailyClosingMenu(chatId, userId);
      return true;
    }

    if (cleanText === '🧪 8 ta Buxgalteriya Testi' || cleanText === '🧪 Buxgalteriya Testlari' || cleanText === '/test' || cleanText === '/test_accounting') {
      await this.runAndDisplayTests(chatId);
      return true;
    }

    if (cleanText === '📷 Nakladnoy' || cleanText === '/nakladnoy') {
      await this.startOcrNakladnoySimulation(chatId);
      return true;
    }

    return false;
  }

  public async handleAccountingCallback(
    chatId: number | string,
    messageId: number | undefined,
    callbackData: string,
    userId: number | string,
    queryId: string
  ): Promise<boolean> {
    await botService.answerCallbackQuery(queryId);

    if (callbackData === 'acc_back_to_menu') {
      await this.sendAccountingMenu(chatId, userId);
      return true;
    }

    if (callbackData === 'acc_daily_sale_input') {
      await this.startDailySaleInput(chatId, userId);
      return true;
    }

    if (callbackData === 'acc_daily_sale_refresh') {
      await this.showDailySales(chatId, userId);
      return true;
    }

    if (callbackData === 'acc_cash_refresh') {
      await this.showCashStatus(chatId);
      return true;
    }

    if (callbackData === 'acc_ombor_refresh' || callbackData === 'acc_check_stock') {
      await this.showOmborStatus(chatId);
      return true;
    }

    if (callbackData === 'acc_click_refresh') {
      await this.showClickAccount(chatId);
      return true;
    }

    if (callbackData === 'acc_terminal_refresh') {
      await this.showTerminalAccount(chatId);
      return true;
    }

    if (callbackData === 'acc_suppliers_list') {
      await this.showSupplierPaymentsMenu(chatId);
      return true;
    }

    if (callbackData.startsWith('acc_pay_sup_')) {
      const supplierId = callbackData.replace('acc_pay_sup_', '');
      await this.promptSupplierPaymentSource(chatId, userId, supplierId);
      return true;
    }

    if (callbackData.startsWith('acc_src_')) {
      // Format: acc_src_<SOURCE>_<SUPPLIER_ID>
      const raw = callbackData.replace('acc_src_', '');
      const firstUnderscore = raw.indexOf('_');
      const source = raw.slice(0, firstUnderscore) as SupplierPaymentSource;
      const supplierId = raw.slice(firstUnderscore + 1);
      await this.promptSupplierPaymentAmount(chatId, userId, supplierId, source);
      return true;
    }

    if (callbackData.startsWith('acc_exp_cat_')) {
      const categoryId = callbackData.replace('acc_exp_cat_', '');
      await this.promptExpenseAmount(chatId, userId, categoryId);
      return true;
    }

    if (callbackData === 'acc_exp_categories') {
      await this.showExpenseCategories(chatId);
      return true;
    }

    if (callbackData === 'acc_add_exp_cat') {
      await this.startAddExpenseCategory(chatId, userId);
      return true;
    }

    if (callbackData.startsWith('acc_exp_do_non_')) {
      const categoryId = callbackData.replace('acc_exp_do_non_', '');
      await this.promptExpenseAmount(chatId, userId, categoryId, true);
      return true;
    }

    if (callbackData === 'acc_purchases_menu') {
      await this.showPurchasesMenu(chatId);
      return true;
    }

    if (callbackData === 'acc_new_purchase') {
      await this.startNewPurchaseInput(chatId, userId);
      return true;
    }

    if (callbackData.startsWith('acc_purch_sup_')) {
      const supplierId = callbackData.replace('acc_purch_sup_', '');
      await this.promptPurchaseDetails(chatId, userId, supplierId);
      return true;
    }

    if (callbackData === 'acc_receivables_list' || callbackData === 'acc_receivables_refresh') {
      await this.showReceivablesMenu(chatId);
      return true;
    }

    if (callbackData === 'acc_add_cust_debt') {
      await this.startCustomerDebtInput(chatId, userId);
      return true;
    }

    if (callbackData === 'acc_pay_cust_debt') {
      await this.startCustomerPaymentInput(chatId, userId);
      return true;
    }

    if (callbackData === 'acc_close_day_start') {
      await this.startDailyClosingInput(chatId, userId);
      return true;
    }

    if (callbackData.startsWith('acc_diff_reason_')) {
      // Format: acc_diff_reason_<Reason>_<actualCash>
      const parts = callbackData.replace('acc_diff_reason_', '').split('_');
      const reasonKey = parts[0] || 'Boshqa';
      const actualCash = parseInt(parts[1] || '0', 10);
      const reasonLabels: Record<string, string> = {
        Xato: 'Kassa xatosi / Adashish',
        Kamomad: 'Kamomad',
        QoshimchaXarajat: 'Qo‘shimcha kutilmagan xarajat',
        Boshqa: 'Boshqa sabab',
      };
      await this.handleDiscrepancyReasonSelected(chatId, userId, reasonLabels[reasonKey] || reasonKey, actualCash);
      return true;
    }

    if (callbackData === 'acc_closing_refresh') {
      await this.showDailyClosingMenu(chatId, userId);
      return true;
    }

    if (callbackData === 'acc_reopen_day') {
      if (!this.isSuperAdmin(userId)) {
        await botService.sendMessage({
          chat_id: chatId,
          text: '⛔️ Faqat Super Admin kunni qayta ochishi mumkin!',
        });
        return true;
      }
      const today = getTashkentDateString();
      accountingEngine.reopenDailyClosing(today, `Super Admin (@${userId})`);
      await botService.sendMessage({
        chat_id: chatId,
        text: `🔓 Bugungi kun (${today}) qayta ochildi! Z-Otchyot qulfi bekor qilindi.`,
      });
      await this.showDailyClosingMenu(chatId, userId);
      return true;
    }

    if (callbackData === 'acc_report_refresh' || callbackData === 'acc_rep_today') {
      await this.showProfitReport(chatId, 'today');
      return true;
    }

    if (callbackData === 'acc_rep_yesterday') {
      await this.showProfitReport(chatId, 'yesterday');
      return true;
    }

    if (callbackData === 'acc_rep_7days') {
      await this.showProfitReport(chatId, '7days');
      return true;
    }

    if (callbackData === 'acc_rep_30days') {
      await this.showProfitReport(chatId, '30days');
      return true;
    }

    if (callbackData === 'acc_rep_this_month') {
      await this.showProfitReport(chatId, 'this_month');
      return true;
    }

    if (callbackData === 'acc_rep_last_month') {
      await this.showProfitReport(chatId, 'last_month');
      return true;
    }

    if (callbackData === 'acc_top_analytics') {
      await this.showTopAnalytics(chatId);
      return true;
    }

    if (callbackData === 'acc_ocr_nakladnoy') {
      await this.startOcrNakladnoySimulation(chatId);
      return true;
    }

    if (callbackData === 'acc_ocr_confirm') {
      await this.handleOcrConfirm(chatId, userId);
      return true;
    }

    if (callbackData === 'acc_run_tests') {
      await this.runAndDisplayTests(chatId);
      return true;
    }

    if (callbackData === 'acc_audit_refresh') {
      await this.showAuditTransactions(chatId);
      return true;
    }

    return false;
  }
}

export const accountingBotService = new AccountingBotService();
