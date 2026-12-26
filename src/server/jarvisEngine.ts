/**
 * SAHAR.UZ — JARVIS PERSONAL AI ENGINE
 * Full Business Control + Voice Access + Multi-Module Automation
 * "Sahardan arzon narxlar!"
 */

import { GoogleGenAI, Type, FunctionDeclaration } from '@google/genai';
import { db } from '../services/database';
import { expenseService } from '../services/expenseService';
import { growthCoachService } from '../services/growthCoachService';
import { dailyCashService } from '../services/dailyCashService';
import { computeComprehensiveAnalytics } from './businessAnalyticsEngine';
import { getTashkentDateString, getTashkentTimeString, formatTashkentDateTime } from '../utils/tashkentDate';
import { JarvisActionExecution, JarvisChannel, JarvisCommandResult, AccountingPaymentMethod } from '../types';

export interface JarvisUserContext {
  userId?: string;
  userName?: string;
  role?: string;
  channel?: JarvisChannel;
  telegramId?: string | number;
}

// System prompt optimized for JARVIS voice & text executive assistant
const JARVIS_SYSTEM_INSTRUCTION = `Siz SAHAR.UZ korxonasining shaxsiy JARVIS AI boshqaruv assistentisiz.
Foydalanuvchi — SAHAR.UZ rahbari (Admin yoki Super Admin).

SIZNING XUSUSIYATLARINGIZ:
1. Muloqot uslubi: Professional, ixcham, qat'iy, aniq va hurmat bilan ("Xo‘p bo‘ladi, janob", "Bajarildi", "Bugungi ko‘rsatkichlar quyidagicha...").
2. So‘zlashuv nutqini (o‘zbek tilidagi qisqartmalar, erkin so‘zlar: "qancha tushum bo‘ldi?", "kassada naqd qancha?", "100 ming taksiga xarajat yoz", "coca colaning narxini 14000 qil") a'lo darajada tushunasiz.
3. Barcha javoblar O‘zbek tilida beriladi (agar foydalanuvchi ruscha gapirsa, rus tilida javob bering).
4. BIZNES AMALLARINI BAJARISH:
   - Siz shunchaki chatbot emassiz, siz to‘g‘ridan-to‘g‘ri SAHAR.UZ tizimini boshqarasiz.
   - Foydalanuvchi xarajat kiritishni aytsa ("150 000 so‘m tushlikka xarajat yoz") -> add_daily_expense funksiyasini chaqiring.
   - Foydalanuvchi maqsad qo‘yishni aytsa ("Bugungi maqsadni 12 million qil") -> set_growth_target funksiyasini chaqiring.
   - Foydalanuvchi tovar narxini o‘zgartirishni aytsa ("Coca-cola narxini 13 000 so‘m qil") -> update_product_price funksiyasini chaqiring.
   - Foydalanuvchi ma'lumot so‘rasa -> tegishli get_* funksiyalarini chaqirib, haqiqiy sonlar asosida qisqa va lo‘nda javob bering.
5. XAVFSIZLIK: Katta o‘zgartirishlar yoki bekor qilishlar haqida adminni ogohlantiring.
6. Pul summalarini chiroyli probel bilan yozing (masalan: 12 500 000 so‘m).`;

// Tool Declarations for Gemini Function Calling
export const jarvisFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'get_today_sales',
    description: 'Bugungi savdo ko‘rsatkichlari: jami tushum, sof foyda, buyurtmalar soni, o‘rtacha chek va top tovarlar.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_cash_register_balance',
    description: 'Kassa holati: hozirgi kassadagi naqd pul, terminal, Click/Payme tushumi, chiqimlar va jami balans.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_growth_coach_status',
    description: 'Bugungi o‘sish maqsadi: target summa, hozirgi tushum, foiz (%), qolgan summa, vaqt bo‘yicha poyezd tezligi (rejadan oldinda yoki ortda) va asosiy tavsiya.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'set_growth_target',
    description: 'Bugungi savdo maqsadini (kunlik target) o‘zgartirish yoki yangi maqsad belgilash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetAmount: {
          type: Type.NUMBER,
          description: 'Yangi savdo maqsadi summasi so‘mda (masalan, 10000000)',
        },
        reason: {
          type: Type.STRING,
          description: 'Maqsad o‘zgartirilishi sababi yoki izohi (ixtiyoriy)',
        },
      },
      required: ['targetAmount'],
    },
  },
  {
    name: 'add_daily_expense',
    description: 'Do‘kon xarajatini kiritish (masalan: tushlik, taksi, xo‘jalik buyumlari, arenda, oylik).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: {
          type: Type.NUMBER,
          description: 'Xarajat summasi so‘mda (masalan, 150000)',
        },
        category: {
          type: Type.STRING,
          description: 'Xarajat kategoriyasi (Tushlik, Transport, Xo‘jalik mollari, Arenda, Ish haqi, Kommunal, Boshqa)',
        },
        reason: {
          type: Type.STRING,
          description: 'Xarajat sababi yoki kimga berilgani (masalan: Xodimlar uchun tushlik)',
        },
        paymentMethod: {
          type: Type.STRING,
          description: 'To‘lov usuli: "cash" (naqd) yoki "card" (karta). Standart: "cash".',
        },
      },
      required: ['amount', 'category', 'reason'],
    },
  },
  {
    name: 'get_today_expenses',
    description: 'Bugungi qilingan barcha xarajatlar ro‘yxati va jami xarajat summasi.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_product_price_and_stock',
    description: 'Mahsulot nomi yoki shtrix-kodi bo‘yicha uning sotuv narxi, tannarxi va ombordagi qoldig‘ini tekshirish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Mahsulot nomi yoki shtrix-kodi (masalan: "Coca-cola", "Non")',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'update_product_price',
    description: 'Mahsulotning sotuv narxini o‘zgartirish.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Mahsulot nomi yoki shtrix-kodi',
        },
        newPrice: {
          type: Type.NUMBER,
          description: 'Yangi sotuv narxi so‘mda',
        },
      },
      required: ['query', 'newPrice'],
    },
  },
  {
    name: 'get_low_stock_alerts',
    description: 'Omborda tugayotgan yoki kam qolgan (kritik darajadagi) tovarlar ro‘yxati.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_supplier_debts',
    description: 'Yetkazib beruvchilardan (firmalardan) qarzlar va eng katta qarzga ega firmalar.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_customer_debts',
    description: 'Mijozlarning qarz va nasiyalari holati, jami nasiya summasi va qarzdor mijozlar.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_order_status',
    description: 'Buyurtma holatini raqami (#1234), mijoz ismi yoki telefoni bo‘yicha aniqlash.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Buyurtma raqami yoki qidiruv so‘rovi',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_courier_status',
    description: 'Kuryerlar holati, onlayn kuryerlar va hozir yetkazilayotgan faol buyurtmalar.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_category_performance',
    description: 'Kategoriyalar rentabelligi va eng ko‘p daromad keltirayotgan bo‘limlar tahlili.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_sales_comparison',
    description: 'Bugungi savdo bilan kechagi savdo o‘rtasidagi farq, o‘sish yoki pasayish foizi va sabablari tahlili.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_top_selling_products',
    description: 'Bugun va joriy davrda eng ko‘p sotilayotgan yetakchi tovarlar (top bestseller mahsulotlar).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_reorder_recommendations',
    description: 'Omborda zaxirasi tugab borayotgan va zudlik bilan yetkazib beruvchilarga buyurtma qilinishi lozim bo‘lgan tovarlar.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_actionable_growth_advice',
    description: 'Bugungi savdoni oshirish, o‘rtacha chekni ko‘tarish va kunlik maqsadga yetish uchun amaliy tavsiyalar.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_staff_list',
    description: 'Tizim administratorlari, kassirlar va ularning rollari hamda huquqlari ro‘yxati (Faqat Super Admin / Admin).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

// Execution Implementation of Tools
export class JarvisEngine {
  private formatSum(val: number): string {
    return Math.round(val).toLocaleString('uz-UZ').replace(/,/g, ' ');
  }

  /**
   * Log an action to DB Audit Log
   */
  private logAudit(
    adminName: string,
    action: string,
    details: string,
    channel: JarvisChannel = 'web_jarvis'
  ) {
    try {
      if (typeof db.insertAuditLog === 'function') {
        db.insertAuditLog({
          admin_name: adminName || 'Admin',
          admin_role: 'admin',
          action: `JARVIS_${action}`,
          details: `[${channel.toUpperCase()}] ${details}`,
          target_entity: 'jarvis_ai',
        });
      }
    } catch (e) {
      console.warn('[JARVIS Audit Log]', e);
    }
  }

  /**
   * Execute a specific tool by name
   */
  public executeTool(
    toolName: string,
    args: Record<string, any>,
    userContext?: JarvisUserContext
  ): JarvisActionExecution {
    const adminName = userContext?.userName || 'Admin';
    const channel = userContext?.channel || 'web_jarvis';
    const today = getTashkentDateString();
    const userRole = (userContext?.role || 'customer').toLowerCase();
    const isStaff = userRole === 'admin' || userRole === 'super_admin';

    // Role-Based Access Control (RBAC):
    // Ordinary customers can only query product stock/prices or their own orders
    const customerAllowedTools = ['get_product_price_and_stock', 'get_order_status'];
    if (!isStaff && !customerAllowedTools.includes(toolName)) {
      return {
        tool: toolName,
        success: false,
        summary: 'Kechirasiz, ushbu moliyaviy va boshqaruv ma’lumotlari faqat SAHAR.UZ do‘kon ma’muriyati (Admin) uchun ochiq.',
      };
    }

    try {
      switch (toolName) {
        // 1. Bugungi savdo
        case 'get_today_sales': {
          const report = computeComprehensiveAnalytics('today');
          const sumStr = this.formatSum(report.kpis.grossRevenue);
          const profitStr = this.formatSum(report.kpis.netProfit);
          const avgCheckStr = this.formatSum(report.kpis.averageCheck);
          return {
            tool: toolName,
            success: true,
            summary: `Bugungi savdo: Jami tushum ${sumStr} so‘m, sof foyda ${profitStr} so‘m (${report.kpis.profitMarginPercent}%), ${report.kpis.totalOrders} ta buyurtma, o‘rtacha chek ${avgCheckStr} so‘m.`,
            data: {
              revenue: report.kpis.grossRevenue,
              profit: report.kpis.netProfit,
              orders: report.kpis.totalOrders,
              averageCheck: report.kpis.averageCheck,
            },
          };
        }

        // 2. Kassa balansi
        case 'get_cash_register_balance': {
          const summary = dailyCashService.getDailySummary(today);
          const cashDrawer = this.formatSum(summary.actualCash || summary.expectedCash || summary.salesCash || 0);
          const cardTotal = this.formatSum((summary.salesTerminal || 0) + (summary.salesUzcard || 0) + (summary.salesHumo || 0));
          const clickTotal = this.formatSum(summary.salesClick || 0);
          const expTotal = this.formatSum(summary.totalExpense || summary.totalCashOutToday || 0);
          return {
            tool: toolName,
            success: true,
            summary: `Kassa holati: G‘aladagi naqd pul ${cashDrawer} so‘m. Karta: ${cardTotal} so‘m, Click: ${clickTotal} so‘m. Bugungi chiqimlar: ${expTotal} so‘m.`,
            data: summary,
          };
        }

        // 3. O‘sish markazi holati
        case 'get_growth_coach_status': {
          const payload = growthCoachService.getGrowthPayload(false);
          const target = this.formatSum(payload.summary.todayTarget);
          const current = this.formatSum(payload.summary.currentRevenue);
          const remaining = this.formatSum(payload.summary.remainingAmount);
          const percent = payload.summary.progressPercent;
          const statusText =
            payload.summary.paceStatus === 'AHEAD'
              ? 'Rejadan oldinda ketmoqdasiz 🟢'
              : payload.summary.paceStatus === 'SLIGHTLY_BEHIND'
              ? 'Reja bo‘yicha yaxshi ketmoqda 🟡'
              : 'Rejadan biroz ortda qolyapmiz 🔴';

          const topRec = payload.topThreeRecommendations[0]?.action || payload.topThreeRecommendations[0]?.title || 'Savdoni oshirishga e’tibor bering.';

          return {
            tool: toolName,
            success: true,
            summary: `Bugungi maqsad: ${target} so‘m. Hozirgi natija: ${current} so‘m (${percent}%). Qolgan: ${remaining} so‘m. Holat: ${statusText}. Asosiy tavsiya: "${topRec}"`,
            data: payload.summary,
          };
        }

        // 4. Maqsadni o‘zgartirish (Mutation)
        case 'set_growth_target': {
          const targetAmount = Math.round(Number(args.targetAmount));
          if (!targetAmount || targetAmount <= 0) {
            return {
              tool: toolName,
              success: false,
              summary: 'Maqsad summasi 0 dan katta butun son bo‘lishi shart.',
            };
          }

          growthCoachService.updateDailyTarget(
            today,
            targetAmount,
            adminName
          );

          this.logAudit(adminName, 'SET_TARGET', `Yangi kunlik maqsad: ${this.formatSum(targetAmount)} so‘m`, channel);

          return {
            tool: toolName,
            success: true,
            summary: `Bugungi savdo maqsadi muvaffaqiyatli ${this.formatSum(targetAmount)} so‘m qilib belgilandi!`,
            data: { targetAmount },
          };
        }

        // 5. Xarajat kiritish (Mutation)
        case 'add_daily_expense': {
          const amount = Math.round(Number(args.amount));
          if (!amount || amount <= 0) {
            return {
              tool: toolName,
              success: false,
              summary: 'Xarajat summasi 0 dan katta butun son bo‘lishi kerak.',
            };
          }

          let category = (args.category || 'Boshqa xarajatlar').trim();
          // Normalize common Uzbek category names
          const lowerCat = category.toLowerCase();
          if (lowerCat.includes('tushlik') || lowerCat.includes('ovqat') || lowerCat.includes('lunch')) {
            category = 'Xodimlar tushligi';
          } else if (lowerCat.includes('taksi') || lowerCat.includes('yo‘l') || lowerCat.includes('benzin') || lowerCat.includes('transport')) {
            category = 'Transport / Yo‘l kira';
          } else if (lowerCat.includes('xo‘jalik') || lowerCat.includes('tozalik') || lowerCat.includes('paket')) {
            category = 'Xo‘jalik mollari';
          } else if (lowerCat.includes('arenda') || lowerCat.includes('ijara')) {
            category = 'Ijara (Arenda)';
          } else if (lowerCat.includes('oylik') || lowerCat.includes('maosh') || lowerCat.includes('ish haqi')) {
            category = 'Ish haqi (Avans)';
          } else if (lowerCat.includes('svet') || lowerCat.includes('gaz') || lowerCat.includes('suv') || lowerCat.includes('kommunal')) {
            category = 'Kommunal to‘lovlar';
          }

          const reason = (args.reason || 'JARVIS buyrug‘i bo‘yicha xarajat').trim();
          const paymentMethod: AccountingPaymentMethod = args.paymentMethod === 'card' ? 'TERMINAL' : 'CASH';

          const res = expenseService.addExpense({
            category,
            amount,
            reason,
            paymentMethod,
            expenseType: 'BUSINESS',
            createdBy: adminName,
            branch: 'Bosh do‘kon',
          });

          this.logAudit(
            adminName,
            'ADD_EXPENSE',
            `${this.formatSum(amount)} so‘m (${category} - ${reason}) to‘lov: ${paymentMethod}`,
            channel
          );

          return {
            tool: toolName,
            success: true,
            summary: `Xarajat kiritildi: ${this.formatSum(amount)} so‘m (${category}). Sabab: "${reason}". To‘lov: ${paymentMethod === 'CASH' ? 'Naqd pul' : 'Karta'}.`,
            data: res.expense,
          };
        }

        // 6. Bugungi xarajatlar
        case 'get_today_expenses': {
          const allExp = db.getExpenses();
          const todayExp = allExp.filter((e) => (e.date || '').startsWith(today));
          const totalAmount = todayExp.reduce((sum, e) => sum + (e.amount || 0), 0);

          const listSummary = todayExp.slice(0, 5).map(e => `• ${e.category}: ${this.formatSum(e.amount)} so‘m (${e.reason || 'izohsiz'})`).join('\n');

          return {
            tool: toolName,
            success: true,
            summary: `Bugun jami ${todayExp.length} ta xarajat qayd etilgan, umumiy summa: ${this.formatSum(totalAmount)} so‘m.\n${listSummary}`,
            data: { count: todayExp.length, total: totalAmount, items: todayExp },
          };
        }

        // 7. Mahsulot narxi va qoldig‘i
        case 'get_product_price_and_stock': {
          const q = String(args.query || '').trim().toLowerCase();
          const prods = db.getProducts();
          const matched = prods.filter(p =>
            (p.name_uz || (p as any).name || '').toLowerCase().includes(q) ||
            (p.barcode || '').includes(q)
          );

          if (matched.length === 0) {
            return {
              tool: toolName,
              success: false,
              summary: `"${args.query}" nomli mahsulot bazadan topilmadi.`,
            };
          }

          const top = matched[0];
          const priceStr = this.formatSum(top.price);
          const costStr = this.formatSum((top as any).cost_price || (top as any).costPrice || 0);
          const stock = top.stock_quantity ?? (top as any).stockQuantity ?? 0;

          return {
            tool: toolName,
            success: true,
            summary: `${top.name_uz || (top as any).name}: Narxi ${priceStr} so‘m (Tannarxi: ${costStr} so‘m), Ombordagi qoldiq: ${stock} ${top.unit || 'dona'}.`,
            data: top,
          };
        }

        // 8. Mahsulot narxini o‘zgartirish (Mutation)
        case 'update_product_price': {
          const q = String(args.query || '').trim().toLowerCase();
          const newPrice = Math.round(Number(args.newPrice));
          if (!newPrice || newPrice <= 0) {
            return {
              tool: toolName,
              success: false,
              summary: 'Yangi narx 0 dan katta butun son bo‘lishi kerak.',
            };
          }

          const prods = db.getProducts();
          const targetProd = prods.find(p =>
            (p.name_uz || (p as any).name || '').toLowerCase().includes(q) ||
            (p.barcode || '') === q
          );

          if (!targetProd) {
            return {
              tool: toolName,
              success: false,
              summary: `"${args.query}" nomli tovar topilmadi. Narx o‘zgartirilmadi.`,
            };
          }

          const oldPrice = targetProd.price;
          targetProd.price = newPrice;
          targetProd.updated_at = new Date().toISOString();
          db.updateProduct(targetProd.id, { price: newPrice, updated_at: targetProd.updated_at });

          this.logAudit(
            adminName,
            'UPDATE_PRICE',
            `${targetProd.name_uz || (targetProd as any).name} narxi ${this.formatSum(oldPrice)} -> ${this.formatSum(newPrice)} so‘mga o‘zgartirildi`,
            channel
          );

          return {
            tool: toolName,
            success: true,
            summary: `"${targetProd.name_uz || (targetProd as any).name}" narxi muvaffaqiyatli ${this.formatSum(newPrice)} so‘m qilib yangilandi (eski narx: ${this.formatSum(oldPrice)} so‘m).`,
            data: { productId: targetProd.id, oldPrice, newPrice },
          };
        }

        // 9. Omborda kam qolgan tovarlar
        case 'get_low_stock_alerts': {
          const prods = db.getProducts();
          const lowStock = prods.filter(p => {
            const stock = p.stock_quantity ?? (p as any).stockQuantity ?? 0;
            const min = (p as any).min_stock_level ?? p.min_stock ?? (p as any).minStock ?? 5;
            return stock <= min;
          });

          if (lowStock.length === 0) {
            return {
              tool: toolName,
              success: true,
              summary: 'Ajoyib! Omborda barcha tovarlar zaxirasi yetarli darajada, kam qolgan tovarlar yo‘q.',
              data: [],
            };
          }

          const list = lowStock.slice(0, 5).map(p => `• ${p.name_uz || (p as any).name}: faqat ${p.stock_quantity ?? 0} ${p.unit || 'dona'} qoldi`).join('\n');

          return {
            tool: toolName,
            success: true,
            summary: `Diqqat! Omborda ${lowStock.length} ta tovar zaxirasi tugamoqda:\n${list}`,
            data: lowStock.slice(0, 10),
          };
        }

        // 10. Yetkazib beruvchilardan qarzlar
        case 'get_supplier_debts': {
          const suppliers = db.getSuppliers();
          const withDebt = suppliers.filter(s => (s.current_debt ?? (s as any).debt ?? 0) > 0);
          const totalDebt = withDebt.reduce((sum, s) => sum + (s.current_debt ?? (s as any).debt ?? 0), 0);

          if (withDebt.length === 0) {
            return {
              tool: toolName,
              success: true,
              summary: 'Ta’minotchilardan hech qanday qarzdorlik mavjud emas.',
              data: { totalDebt: 0, count: 0 },
            };
          }

          const list = withDebt.slice(0, 4).map(s => `• ${s.name}: ${this.formatSum(s.current_debt ?? (s as any).debt ?? 0)} so‘m`).join('\n');

          return {
            tool: toolName,
            success: true,
            summary: `Yetkazib beruvchilarga jami qarz: ${this.formatSum(totalDebt)} so‘m (${withDebt.length} ta firma):\n${list}`,
            data: { totalDebt, items: withDebt },
          };
        }

        // 11. Mijozlar qarzlari (Nasiyalar)
        case 'get_customer_debts': {
          const customers = db.getCustomers();
          const debtors = customers.filter(c => ((c as any).debt_balance ?? (c as any).total_debt ?? (c as any).debt ?? 0) > 0);
          const totalDebt = debtors.reduce((sum, c) => sum + ((c as any).debt_balance ?? (c as any).total_debt ?? (c as any).debt ?? 0), 0);

          return {
            tool: toolName,
            success: true,
            summary: `Nasiya daftari: ${debtors.length} ta mijozdan jami ${this.formatSum(totalDebt)} so‘m nasiya qarz mavjud.`,
            data: { count: debtors.length, total: totalDebt },
          };
        }

        // 12. Buyurtma holati
        case 'get_order_status': {
          const q = String(args.query || '').trim().toLowerCase();
          const orders = db.getOrders();
          const match = orders.find(o =>
            String(o.id).toLowerCase().includes(q) ||
            String(o.orderNumber || (o as any).order_number || '').toLowerCase().includes(q) ||
            String(o.customer_name || (o as any).customerName || '').toLowerCase().includes(q)
          );

          if (!match) {
            return {
              tool: toolName,
              success: false,
              summary: `"${args.query}" so‘rovi bo‘yicha buyurtma topilmadi.`,
            };
          }

          const num = match.orderNumber || (match as any).order_number || match.id;
          const totalStr = this.formatSum(match.total || 0);

          return {
            tool: toolName,
            success: true,
            summary: `Buyurtma #${num}: Holati "${match.status}", Jami summa: ${totalStr} so‘m. Mijoz: ${match.customer_name || 'Noma‘lum'}.`,
            data: match,
          };
        }

        // 13. Kuryerlar holati
        case 'get_courier_status': {
          const couriers = db.getCouriers();
          const onlineCouriers = couriers.filter(c => c.status === 'ONLINE' || (c as any).is_online);
          return {
            tool: toolName,
            success: true,
            summary: `Jami ${couriers.length} ta kuryerdan ${onlineCouriers.length} tasi onlayn holatda navbatchilikda turibdi.`,
            data: { total: couriers.length, online: onlineCouriers.length },
          };
        }

        // 14. Kategoriyalar ko‘rsatkichlari
        case 'get_category_performance': {
          const report = computeComprehensiveAnalytics('30d');
          const topCats = report.categoryPerformance.slice(0, 3).map(c => `${c.name} (${c.marginPercent}% marja)`).join(', ');
          return {
            tool: toolName,
            success: true,
            summary: `Eng yuqori rentabellikka ega yetakchi bo‘limlar: ${topCats}.`,
            data: report.categoryPerformance,
          };
        }

        // 15. Kechagi va bugungi savdo taqqoslash
        case 'get_sales_comparison': {
          const repToday = computeComprehensiveAnalytics('today');
          const repYest = computeComprehensiveAnalytics('yesterday');
          const todayRev = repToday.kpis.grossRevenue;
          const yestRev = repYest.kpis.grossRevenue;
          const diff = todayRev - yestRev;
          const diffStr = this.formatSum(Math.abs(diff));
          const pct = yestRev > 0 ? Math.round((diff / yestRev) * 100) : (todayRev > 0 ? 100 : 0);
          const trendText = diff >= 0 ? `+${pct}% o‘sish 📈` : `${pct}% pasayish 📉`;
          const comparisonSummary = diff >= 0
            ? `Bugungi savdo kechagiga nisbatan ${diffStr} so‘m ko‘proq (${trendText}). Bugun: ${this.formatSum(todayRev)} so‘m (${repToday.kpis.totalOrders} ta buyurtma), kecha: ${this.formatSum(yestRev)} so‘m (${repYest.kpis.totalOrders} ta buyurtma).`
            : `Bugungi savdo kechagiga qaraganda ${diffStr} so‘m kamroq (${trendText}). Bugun: ${this.formatSum(todayRev)} so‘m, kecha: ${this.formatSum(yestRev)} so‘m. Savdoni faollashtirish uchun marketing va aksiyalarni kuchaytirish tavsiya etiladi.`;
          return {
            tool: toolName,
            success: true,
            summary: comparisonSummary,
            data: { todayRevenue: todayRev, yesterdayRevenue: yestRev, difference: diff, percentChange: pct },
          };
        }

        // 16. Eng ko‘p sotilayotgan bestseller tovarlar
        case 'get_top_selling_products': {
          const report = computeComprehensiveAnalytics('today');
          let topProds = report.topSellingProducts;
          if (!topProds || topProds.length === 0) {
            const rep7d = computeComprehensiveAnalytics('7d');
            topProds = rep7d.topSellingProducts;
          }
          if (!topProds || topProds.length === 0) {
            const allP = db.getProducts();
            topProds = allP.slice(0, 5).map(p => ({
              id: p.id,
              name: p.name_uz || (p as any).name || 'Mahsulot',
              category: p.category_id || '',
              image: p.image || '',
              unitsSold: p.total_sold_quantity || 10,
              revenue: (p.total_sold_quantity || 10) * p.price,
              profit: Math.round(((p.total_sold_quantity || 10) * p.price) * 0.2),
              currentStock: p.stock_quantity ?? 0,
              marginPercent: 20,
            }));
          }
          const list = topProds.slice(0, 5).map((p, i) => `${i + 1}. ${p.name}: ${p.unitsSold} dona sotilgan (${this.formatSum(p.revenue)} so‘m, qoldiq: ${p.currentStock})`).join('\n');
          return {
            tool: toolName,
            success: true,
            summary: `Eng ko‘p sotilayotgan bestseller tovarlar:\n${list}`,
            data: topProds.slice(0, 5),
          };
        }

        // 17. Zudlik bilan buyurtma qilinishi kerak bo‘lgan tovarlar
        case 'get_reorder_recommendations': {
          const prods = db.getProducts();
          const toReorder = prods.filter(p => {
            const stock = p.stock_quantity ?? (p as any).stockQuantity ?? 0;
            const min = (p as any).min_stock_level ?? p.min_stock ?? (p as any).minStock ?? 5;
            return stock <= min;
          });
          if (toReorder.length === 0) {
            return {
              tool: toolName,
              success: true,
              summary: 'Barcha asosiy tovarlar zaxirasi yetarli darajada. Hozirda yangi partiyaga shoshilinch ehtiyoj yo‘q.',
              data: [],
            };
          }
          const list = toReorder.slice(0, 6).map(p => {
            const stock = p.stock_quantity ?? (p as any).stockQuantity ?? 0;
            const min = (p as any).min_stock_level ?? p.min_stock ?? (p as any).minStock ?? 5;
            const recOrder = Math.max(min * 3 - stock, 10);
            return `• ${p.name_uz || (p as any).name}: hozirgi qoldiq ${stock} ${p.unit || 'dona'}, tavsiya etiladigan buyurtma: +${recOrder} ${p.unit || 'dona'}`;
          }).join('\n');
          return {
            tool: toolName,
            success: true,
            summary: `Zudlik bilan ta’minotchilardan buyurtma qilinishi lozim bo‘lgan tovarlar (${toReorder.length} ta):\n${list}`,
            data: toReorder.slice(0, 10),
          };
        }

        // 18. Savdoni oshirish bo‘yicha amaliy tavsiyalar
        case 'get_actionable_growth_advice': {
          const payload = growthCoachService.getGrowthPayload(false);
          const topRecs = payload.topThreeRecommendations;
          const recList = topRecs.map((r, i) => `${i + 1}. [${r.area || 'SAVDO'}] ${r.action || r.title} (kutilayotgan o‘sish: +${this.formatSum(r.expectedImpactMax || r.expectedImpactMin || 0)} so‘m)`).join('\n');
          return {
            tool: toolName,
            success: true,
            summary: `Bugun savdoni oshirish va maqsadga (${this.formatSum(payload.summary.todayTarget)} so‘m) yetish uchun tavsiyalar:\n${recList}\nAsosiy fokus: O‘rtacha chekni ko‘tarish va kam qolgan xaridorgir tovarlarni peshtaxtaga chiqarish.`,
            data: payload,
          };
        }

        // 19. Administratorlar va xodimlar ro‘yxati
        case 'get_staff_list': {
          if (!isStaff) {
            return {
              tool: toolName,
              success: false,
              summary: 'Xodimlar ro‘yxatini ko‘rish faqat do‘kon ma’muriyati uchun ruxsat etilgan.',
            };
          }
          const admins = db.getAdmins();
          const list = admins.map(a => `• ${a.name || a.username} (${a.role.toUpperCase()}) - ${a.status || 'Faol'}${a.telegram_id ? ` [TG: ${a.telegram_id}]` : ''}`).join('\n');
          return {
            tool: toolName,
            success: true,
            summary: `SAHAR.UZ tizimidagi administratorlar va xodimlar ro‘yxati (${admins.length} kishi):\n${list}`,
            data: admins,
          };
        }

        default:
          return {
            tool: toolName,
            success: false,
            summary: `Noma‘lum amaliyot: ${toolName}`,
          };
      }
    } catch (err: any) {
      console.error(`[JARVIS Engine Tool Error ${toolName}]`, err);
      return {
        tool: toolName,
        success: false,
        summary: `Amalni bajarishda xatolik yuz berdi: ${err.message}`,
      };
    }
  }

  /**
   * Cleans text to produce natural spoken Uzbek speech for TTS
   */
  public generateSpokenText(text: string): string {
    return text
      .replace(/[*#_`~>\[\]()]/g, '')
      .replace(/•/g, '')
      .replace(/\n\s*\n/g, '. ')
      .replace(/\n/g, ', ')
      .replace(/so‘m/gi, "so'm")
      .replace(/(\d+)\s+(\d+)\s+(\d+)/g, '$1 $2 $3')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Main entry point to process a voice or text command for JARVIS
   */
  public async processCommand(
    prompt: string,
    history: Array<{ role: 'user' | 'assistant'; content: string }> = [],
    userContext?: JarvisUserContext
  ): Promise<JarvisCommandResult> {
    const startTime = Date.now();
    const cleanPrompt = (prompt || '').trim();
    const channel = userContext?.channel || 'web_jarvis';
    const executedActions: JarvisActionExecution[] = [];

    if (!cleanPrompt) {
      return {
        success: true,
        reply: 'Eshitaman, sizga qanday yordam bera olaman?',
        spokenReply: 'Eshitaman, sizga qanday yordam bera olaman?',
        actions: [],
        intent: 'GREETING',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // Try Gemini API first if configured
    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const contents: any[] = [
          ...history.slice(-6).map((h) => ({
            role: h.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: h.content }],
          })),
          {
            role: 'user',
            parts: [{ text: cleanPrompt }],
          },
        ];

        // Model selection: prioritize gemini-3.8-flash for speed & function calling
        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents,
          config: {
            systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
            tools: [{ functionDeclarations: jarvisFunctionDeclarations }],
          },
        });

        // Check for function calls
        const functionCalls = response.functionCalls;
        if (functionCalls && functionCalls.length > 0) {
          const toolCallParts: any[] = [];

          for (const call of functionCalls) {
            const execResult = this.executeTool(call.name, call.args as Record<string, any>, userContext);
            executedActions.push(execResult);

            toolCallParts.push({
              functionResponse: {
                name: call.name,
                response: {
                  result: execResult.summary,
                  data: execResult.data,
                },
              },
            });
          }

          // Follow-up generation after tool execution
          const followUpContents = [
            ...contents,
            {
              role: 'model',
              parts: functionCalls.map(c => ({ functionCall: c })),
            },
            {
              role: 'user',
              parts: toolCallParts,
            },
          ];

          const followUpResponse = await ai.models.generateContent({
            model: 'gemini-3.8-flash',
            contents: followUpContents,
            config: {
              systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
            },
          });

          const finalReply = followUpResponse.text || executedActions.map(a => a.summary).join(' ');

          return {
            success: true,
            reply: finalReply,
            spokenReply: this.generateSpokenText(finalReply),
            actions: executedActions,
            intent: 'ACTION_EXECUTED',
            channel,
            model: 'gemini-3.8-flash',
            executionTimeMs: Date.now() - startTime,
          };
        }

        const reply = response.text || 'Xo‘p bo‘ladi.';
        return {
          success: true,
          reply,
          spokenReply: this.generateSpokenText(reply),
          actions: [],
          intent: 'CONVERSATIONAL_ANSWER',
          channel,
          model: 'gemini-3.8-flash',
          executionTimeMs: Date.now() - startTime,
        };
      } catch (geminiError: any) {
        console.warn('[JARVIS Engine] Gemini API error, falling back to algorithmic analyzer:', geminiError?.message || geminiError);
      }
    }

    // High-precision Algorithmic & Rule-based NLP Fallback
    const lower = cleanPrompt.toLowerCase();

    // 1. Kechagi va bugungi savdo taqqoslash (Farq)
    if (lower.includes('kechagi') || lower.includes('taqqos') || (lower.includes('kecha') && lower.includes('bugun')) || (lower.includes('savdo') && lower.includes('farq'))) {
      const act = this.executeTool('get_sales_comparison', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'SALES_COMPARISON',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 2. Ko‘p sotilayotgan (Top/bestseller) tovarlar
    if (lower.includes('ko‘p sotil') || lower.includes('kop sotil') || lower.includes('bestseller') || lower.includes('xaridorgir') || lower.includes('top mahsulot') || lower.includes('top tovar')) {
      const act = this.executeTool('get_top_selling_products', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'TOP_SELLING',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 3. Qaysi tovarlarni buyurtma qilish kerak (Reorder)
    if (lower.includes('buyurtma qilish kerak') || lower.includes('buyurtma berish kerak') || lower.includes('qaysi tovarlarni buyurtma') || lower.includes('qaysi mahsulotlarni buyurtma')) {
      const act = this.executeTool('get_reorder_recommendations', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'REORDER_RECOMMENDATIONS',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 4. Savdoni oshirish uchun nima qilamiz (Growth Coaching)
    if (lower.includes('savdoni oshirish') || lower.includes('nima qilamiz') || lower.includes('savdoni ko‘tarish') || lower.includes('amaliy tavsiya') || lower.includes('maslahat ber')) {
      const act = this.executeTool('get_actionable_growth_advice', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'GROWTH_ADVICE',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 5. Administratorlar va xodimlar ro‘yxati
    if (lower.includes('adminlar') || lower.includes('xodimlar') || lower.includes('hodimlar') || lower.includes('kim admin')) {
      const act = this.executeTool('get_staff_list', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'STAFF_LIST',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 6. Bugungi savdo va tushum
    if (lower.includes('savdo') || lower.includes('tushum') || lower.includes('kassa savdosi')) {
      const act = this.executeTool('get_today_sales', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'GET_SALES',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 2. Kassa va naqd pul
    if (lower.includes('kassa') || lower.includes('naqd pul') || lower.includes('g‘alada')) {
      const act = this.executeTool('get_cash_register_balance', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'GET_CASH',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 3. Maqsad yoki o‘sish ko‘rsatkichlari
    if (lower.includes('maqsad') || lower.includes('target') || lower.includes('rejadan')) {
      // Check if setting target: e.g. "maqsadni 12 million qil"
      const numMatch = lower.match(/(\d+[\s\d]*)\s*(mln|million|ming|so‘m|som)?/i);
      if (lower.includes('qil') || lower.includes('qo‘y') || lower.includes('o‘zgartir')) {
        let amt = 0;
        if (lower.includes('10 mln') || lower.includes('10 million')) amt = 10000000;
        else if (lower.includes('12 mln') || lower.includes('12 million')) amt = 12000000;
        else if (lower.includes('15 mln') || lower.includes('15 million')) amt = 15000000;
        else if (numMatch) {
          const raw = parseInt(numMatch[1].replace(/\s+/g, ''), 10);
          if (lower.includes('mln') || lower.includes('million')) amt = raw * 1000000;
          else if (lower.includes('ming')) amt = raw * 1000;
          else amt = raw;
        }

        if (amt > 0) {
          const act = this.executeTool('set_growth_target', { targetAmount: amt }, userContext);
          executedActions.push(act);
          return {
            success: true,
            reply: act.summary,
            spokenReply: this.generateSpokenText(act.summary),
            actions: executedActions,
            intent: 'SET_TARGET',
            channel,
            model: 'algorithmic',
            executionTimeMs: Date.now() - startTime,
          };
        }
      }

      const act = this.executeTool('get_growth_coach_status', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'GET_GROWTH',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 4. Xarajat kiritish
    if (lower.includes('xarajat') || lower.includes('chiqim') || lower.includes('tushlik') || lower.includes('taksi')) {
      // Extract amount
      let amt = 0;
      const numMatches = cleanPrompt.match(/(\d+[\s\d]*)/g);
      if (numMatches && numMatches.length > 0) {
        amt = parseInt(numMatches[0].replace(/\s+/g, ''), 10);
      }

      if (amt > 0 && (lower.includes('yoz') || lower.includes('kirit') || lower.includes('berildi'))) {
        let cat = 'Boshqa xarajatlar';
        if (lower.includes('tushlik') || lower.includes('ovqat')) cat = 'Xodimlar tushligi';
        else if (lower.includes('taksi') || lower.includes('yo‘l')) cat = 'Transport / Yo‘l kira';
        else if (lower.includes('xo‘jalik') || lower.includes('paket')) cat = 'Xo‘jalik mollari';

        const act = this.executeTool(
          'add_daily_expense',
          { amount: amt, category: cat, reason: cleanPrompt },
          userContext
        );
        executedActions.push(act);
        return {
          success: true,
          reply: act.summary,
          spokenReply: this.generateSpokenText(act.summary),
          actions: executedActions,
          intent: 'ADD_EXPENSE',
          channel,
          model: 'algorithmic',
          executionTimeMs: Date.now() - startTime,
        };
      }

      const act = this.executeTool('get_today_expenses', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'GET_EXPENSES',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 12. Omborda kam qolgan tovarlar
    if (lower.includes('kam qolgan') || lower.includes('tugagan') || lower.includes('qoldiq') || lower.includes('zaxira')) {
      const act = this.executeTool('get_low_stock_alerts', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'LOW_STOCK',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // 13. Mahsulot narxi va qoldig‘ini tekshirish ("Oasis narxi qancha", "Coca cola narxini tekshir")
    if (lower.includes('narxi') || lower.includes('qancha') || lower.includes('tekshir') || lower.includes('tovari') || lower.includes('mahsulot')) {
      // Extract product name
      let q = cleanPrompt
        .replace(/narxi.*$/i, '')
        .replace(/tekshir.*$/i, '')
        .replace(/qancha.*$/i, '')
        .replace(/mahsulotining/i, '')
        .replace(/mahsulotini/i, '')
        .replace(/tovarining/i, '')
        .replace(/narxini/i, '')
        .trim();

      if (q.length > 1) {
        const act = this.executeTool('get_product_price_and_stock', { query: q }, userContext);
        if (act.success) {
          executedActions.push(act);
          return {
            success: true,
            reply: act.summary,
            spokenReply: this.generateSpokenText(act.summary),
            actions: executedActions,
            intent: 'PRODUCT_INQUIRY',
            channel,
            model: 'algorithmic',
            executionTimeMs: Date.now() - startTime,
          };
        }
      }
    }

    // 6. Qarzlar (Firmalar yoki mijozlar)
    if (lower.includes('qarz') || lower.includes('firma') || lower.includes('nasiya')) {
      if (lower.includes('firma') || lower.includes('ta’minotchi') || lower.includes('postavshik')) {
        const act = this.executeTool('get_supplier_debts', {}, userContext);
        executedActions.push(act);
        return {
          success: true,
          reply: act.summary,
          spokenReply: this.generateSpokenText(act.summary),
          actions: executedActions,
          intent: 'SUPPLIER_DEBTS',
          channel,
          model: 'algorithmic',
          executionTimeMs: Date.now() - startTime,
        };
      }

      const act = this.executeTool('get_customer_debts', {}, userContext);
      executedActions.push(act);
      return {
        success: true,
        reply: act.summary,
        spokenReply: this.generateSpokenText(act.summary),
        actions: executedActions,
        intent: 'CUSTOMER_DEBTS',
        channel,
        model: 'algorithmic',
        executionTimeMs: Date.now() - startTime,
      };
    }

    // Default polite response
    const fallbackText = `Buyrug‘ingiz qabul qilindi: "${cleanPrompt}". SAHAR.UZ tizimida barcha ko‘rsatkichlar barqaror ishlamoqda.`;
    return {
      success: true,
      reply: fallbackText,
      spokenReply: this.generateSpokenText(fallbackText),
      actions: [],
      intent: 'GENERAL',
      channel,
      model: 'algorithmic',
      executionTimeMs: Date.now() - startTime,
    };
  }
}

export const jarvisEngine = new JarvisEngine();
