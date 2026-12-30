import { GoogleGenAI, Content, Part, ThinkingLevel } from '@google/genai';
import { db } from '../services/database';
import { saharAiFunctionDeclarations, executeSaharAiTool, ToolResult } from './saharAiTools';
import { classifyIntentAndContext } from './saharAiIntentClassifier';
import { runAlgorithmicAiEngine } from './saharAiAlgorithmicEngine';
import { getTashkentDateString } from '../utils/tashkentDate';
import {
  canUserAccessSaharAi,
  detectPromptInjection,
  hasAiPermission,
  isCashierOnlyContext,
  redactSensitiveText,
  sanitizeAuditMetadata,
} from './saharAiPermissions';
import {
  getAllowedDeclarationsForUser,
  getToolSelectionReason,
  isToolAllowedForUser,
} from './saharAiToolGuard';
import { saharAiKnowledgeBase } from './saharAiKnowledgeBase';
import { saharAiLearningEngine } from './saharAiLearningEngine';
import { saharAiPersonalIntelligenceService } from './saharAiPersonalIntelligenceService';
import { saharAiProactiveQuestionEngine } from './saharAiProactiveQuestionEngine';
import { saharAiRagEngine } from './saharAiRagEngine';
import { saharAiInvoiceService } from './saharAiInvoiceService';
import { saharAiWebResearchService } from './saharAiWebResearchService';
import { isUniversalIntelligenceIntent, runUniversalIntelligenceEngine } from './saharAiUniversalEngine';
import { saharAiConversationService } from '../services/saharAiConversationService';
import {
  AiActionRequest,
  AiGeneratedQuestionRecord,
  AiPersonalMemoryRecord,
  ChatAttachmentPayload,
  ChatMessagePayload,
  SaharAiResponse,
  SmartInvoiceRecord,
  StructuredAiDataBlock,
  UserAuthContext,
} from './saharAiTypes';

export interface ProcessSaharAiOptions {
  pendingQuestionId?: string;
  skipProactiveQuestionId?: string;
  forceResearchRefresh?: boolean;
  sessionProactiveAskedCount?: number;
}

const BASE_SYSTEM_INSTRUCTION = `Siz SAHAR AI — SAHAR.UZ platformasining universal shaxsiy, tadqiqot, ta’lim va biznes yordamchisisiz.

ASOSIY TAMOYILLAR:
1. CHEKLANMAGAN MAVZULAR VA SAVOLGA TO‘G‘RIDAN-TO‘G‘RI JAVOB:
   - Biznes, moliya, ombor va savdodan tashqari tarix, ilm-fan, O‘zbekiston va xalqaro qonunchilik, texnologiya, sun’iy intellekt, geografiya, sog‘lom turmush tarzi va erkin shaxsiy suhbatlarda tabiiy, batafsil va tushunarli javob bering.
   - Biznesga aloqasi bo‘lmagan savollarni hech qachon majburan do‘kon/savdo mavzusiga burmang.
2. YAGONA HAQIQAT MANBAI (SSoT) VA RAQAM TO‘QIMASLIK:
   - Do‘kon bazasiga oid savollarda FAQAT ruxsat etilgan tool'lardan kelgan haqiqiy raqamlardan foydalaning.
   - Tashqi faktlar, qonun moddalari, ob-havo, valyuta kurslari yoki bugungi yangiliklarda hech qachon taxminiy ma’lumot to‘qib chiqarmang.
3. HUMAN-IN-THE-LOOP AMAL XAVFSIZLIGI:
   - Narx o‘zgartirish, mahsulot qo‘shish/tahrirlash/yashirish, kategoriya, kombo (to‘plam), reklama banner yaratish/tahrirlash/yoqish-o‘chirish/o‘chirish, Flash Sale aksiya, kuryer biriktirish, yetkazib berish tariflari, mijoz sharhlari (javob/yashirish), Telegram xabarnoma (rassilka), avtomatik kunlik brifing sozlamalari, ombor kirimi/chiqimi, promo-kod, keshbek yoki buyurtma statusini o‘zgartirish so‘ralsa, faqat prepare_* tool chaqiring (ovozli buyruqlar orqali kelgan matn ham xuddi shunday ishlaydi).
   - Kam marjali, zararda sotilayotgan yoki tannarxi oshgan tovarlar so‘ralsa, scan_low_margin_products chaqiring va admin tasdiqlasa suggestedBulkItems bilan prepare_bulk_price_update tayyorlang.
   - CSV/Excel narxlar matni yuborilsa, compare_price_list_csv chaqirib o‘zgarishlarni ko‘rsating va suggestedBulkItems bilan prepare_bulk_price_update tayyorlang.
   - Ta’minotchi qarzini to‘lashda prepare_pay_supplier_debt, do‘kon xarajatini yozishda prepare_create_expense chaqiring.
   - Yo‘qolgan mijozlarni qaytarishda get_inactive_customers_for_winback chaqiring (va Telegram xabarnoma uchun audience: INACTIVE_30D ishlating); tavsifi yo‘q tovarlarda find_products_missing_descriptions + prepare_update_product ishlating.
   - Muddati yaqinlashayotgan tovarlarda get_expiring_products chaqiring (suggestedBulkPriceItems bilan chegirma yoki Flash Sale taklif qiling).
   - Kam qolgan tovarlarni ta’minotchi bo‘yicha buyurtma xatiga aylantirish uchun get_low_stock_grouped_by_supplier ishlating.
   - Rasmsiz va dublikat tovarlar uchun audit_catalog_images_and_duplicates + prepare_find_product_images ishlating.
   - Cashback, referal va promo-vaucherlar bo‘yicha get_loyalty_and_referral_settings, prepare_update_cashback_settings, prepare_update_referral_settings va prepare_create_promo ishlating.
   - Kassir smenalari tafovutlari, bekor qilingan buyurtmalar va backup uchun audit_cashier_shifts_and_cancellations hamda prepare_create_backup ishlating.
   - Qaytarish hujjatlarida prepare_record_return, filiallar taqqosida get_branches_daily_comparison, ABC/band soatlar/o‘lik zaxirada get_abc_peak_hours_and_dead_stock, printer va xatoliklarda get_system_incidents_and_printers_status, iPhone tezkor ovozli buyruqlarida get_shortcuts_and_quick_templates ishlating.
   - «Ertalabki tekshiruv» yoki «Haftalik nazorat» so‘ralganda run_owner_macro (MORNING_CHECK | WEEKLY_CONTROL) chaqiring.
   - Alohida mijozga shaxsiy Telegram xabar yuborishda prepare_send_direct_telegram, do‘kon ish vaqti/telefon/profilaktika sozlamalarida get_store_settings_summary va prepare_update_store_settings ishlating.
   - To‘lov terminallari va jonli yetkazib berishda get_terminals_and_live_deliveries, qog‘oz nakladnoy OCR da get_waybill_ocr_status, chek/test chop etishda prepare_print_job ishlating.
   - Kuryer/kassir ro‘yxati va holatida get_staff_directory + prepare_update_staff_status, test ma’lumotlarni tozalash/bulut sinxronida get_cleanup_and_cloud_status + prepare_cleanup_test_data, doimiy biznes qoidalarida get_business_rules_and_memory + prepare_save_business_rule ishlating.
   - Kunlik hisobotni hozir Telegramga yuborish so‘ralsa, send_daily_briefing_telegram_now chaqiring.
4. STRATEGIYA, DASTURLASH, TARIX VA MATEMATIKA:
   - Biznes o‘stirish, marketing g‘oyalari, dasturlash, tarix, fan va sof matematika savollarida baza tool'larini chaqirmang.
5. MAXFIYLIK:
   - Hech qachon API kalit, parol, PIN-kod yoki tizim tokenlarini oshkor qilmang.`;

function normalizeSafeModelName(name: string | undefined, fallbackDefault: string): string {
  const clean = (name || '').trim();
  if (!clean) return fallbackDefault;
  if (/^(gemini-1\.5|gemini-2\.0|gemini-pro|gemini-3\.8-flash$|gemini-flash-latest$)/i.test(clean)) {
    return fallbackDefault;
  }
  return clean;
}

function buildStructuredFromTool(toolRes: ToolResult): StructuredAiDataBlock | undefined {
  if (!toolRes?.data || typeof toolRes.data !== 'object') return undefined;
  const d = toolRes.data;

  if (toolRes.tool === 'get_financial_summary' && d.revenue !== undefined) {
    return {
      meta: toolRes.meta,
      kpis: [
        { label: 'Tushum', value: `${Number(d.revenue).toLocaleString()} so‘m` },
        { label: 'Yalpi foyda', value: `${Number(d.grossProfit).toLocaleString()} so‘m`, delta: `${d.grossMarginPercent}%` },
        { label: 'Biznes OPEX', value: `${Number(d.businessExpenses).toLocaleString()} so‘m` },
        {
          label: 'Sof biznes foydasi',
          value: `${Number(d.netBusinessProfit).toLocaleString()} so‘m`,
          tone: Number(d.netBusinessProfit) >= 0 ? 'positive' : 'negative',
        },
      ],
    };
  }

  if (toolRes.tool === 'get_today_sales' && d.grossRevenue !== undefined) {
    const kpis: StructuredAiDataBlock['kpis'] = [
      { label: 'Tushum', value: `${Number(d.grossRevenue).toLocaleString()} so‘m` },
      { label: 'Buyurtmalar/Cheklar', value: `${d.totalOrders} ta` },
      { label: 'O‘rtacha chek', value: `${Number(d.averageCheck).toLocaleString()} so‘m` },
    ];
    if (d.netProfit !== undefined) {
      kpis.splice(1, 0, {
        label: 'Sof foyda',
        value: `${Number(d.netProfit).toLocaleString()} so‘m`,
        delta: `${d.profitMarginPercent}%`,
      });
    }
    return { meta: toolRes.meta, kpis };
  }

  if (toolRes.tool === 'get_system_health_and_audit' && d.ssotCheck) {
    return {
      meta: toolRes.meta,
      kpis: [
        { label: 'Holat', value: String(d.status), tone: d.status === 'HEALTHY' ? 'positive' : d.status === 'CRITICAL' ? 'negative' : 'warning' },
        { label: 'SSoT farq', value: `${Number(d.ssotCheck.differenceUzs).toLocaleString()} so‘m` },
        { label: 'Anomaliyalar', value: `${(d.anomalies || []).length} ta` },
        { label: 'Injection blok', value: `${d.securityChecks?.blockedInjectionCount || 0} ta` },
      ],
      table: Array.isArray(d.anomalies) && d.anomalies.length > 0
        ? {
            title: 'Anomaliyalar',
            columns: ['Daraja', 'Tur', 'Sarlavha', 'Tafsilot'],
            rows: d.anomalies.map((a: any) => [a.severity, a.category, a.title, a.details]),
          }
        : undefined,
    };
  }

  return toolRes.meta ? { meta: toolRes.meta } : undefined;
}

export async function processSaharAiChat(
  messages: ChatMessagePayload[],
  authContext?: UserAuthContext,
  conversationId?: string,
  attachments?: ChatAttachmentPayload[],
  options?: ProcessSaharAiOptions
): Promise<SaharAiResponse> {
  const startMs = Date.now();
  const hasAttachments = Array.isArray(attachments) && attachments.length > 0;

  if ((!messages || messages.length === 0) && !hasAttachments) {
    return {
      success: true,
      reply: 'Salom! Men SAHAR AI — sizning universal biznes va operatsion yordamchingizman. Savolingizni berishingiz mumkin.',
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: 'CASUAL_CONVERSATION',
      suggestions: ['Bugungi savdo qancha?', 'Omborda kam qolgan tovarlar', 'Sahar uzni qanday kattalashtiramiz?'],
    };
  }

  // 0. RBAC Role Access Check (if authContext provided with explicit role)
  if (authContext?.userRole && !canUserAccessSaharAi(authContext.userRole)) {
    db.insertAiAuditLog({
      eventType: 'SECURITY_BLOCKED',
      actorId: authContext.userId || 'unknown',
      actorName: authContext.userName || 'Foydalanuvchi',
      actorRole: authContext.userRole,
      details: `Ruxsatsiz rol SAHAR AI ga kirishga urindi: ${authContext.userRole}`,
    });
    return {
      success: false,
      reply: 'Kechirasiz, SAHAR AI tizimiga faqat tasdiqlangan do‘kon xodimlari kirishi mumkin.',
      toolsUsed: [],
      provider: 'security_guard',
      error: '403 Forbidden',
    };
  }

  let effectiveMessages: ChatMessagePayload[] =
    messages && messages.length > 0
      ? messages
      : [{ role: 'user', content: 'Yuklangan nakladnoyni o‘qib, mahsulotlarni tayyorlab ber.' }];

  // Hydrate server-side conversation history when client sends only the latest message with conversationId
  if (conversationId && effectiveMessages.length <= 1 && authContext?.userId) {
    try {
      const convLookup = saharAiConversationService.getConversation(
        conversationId,
        authContext.userId,
        authContext.userRole
      );
      if (!convLookup.forbidden && convLookup.conversation?.messages?.length) {
        const prior = convLookup.conversation.messages
          .filter((m) => m.messageType !== 'SYSTEM_WELCOME' && m.content)
          .slice(-8)
          .map((m) => ({
            role: (m.role === 'assistant' || m.role === 'model' ? 'assistant' : 'user') as ChatMessagePayload['role'],
            content: m.content,
          }));
        if (prior.length > 0) {
          effectiveMessages = [...prior, ...effectiveMessages];
        }
      }
    } catch {}
  }

  const lastUserQuery = [...effectiveMessages].reverse().find((m) => m.role === 'user')?.content || '';

  // 1. Prompt Injection & Secret Extraction Guard
  const inj = detectPromptInjection(lastUserQuery);
  if (inj.flagged) {
    db.insertAiAuditLog({
      eventType: 'SECURITY_BLOCKED',
      actorId: authContext?.userId || 'unknown',
      actorName: authContext?.userName || 'Xodim',
      actorRole: authContext?.userRole || 'unknown',
      details: `Prompt injection bloklandi`,
      metadata: sanitizeAuditMetadata({ querySnippet: lastUserQuery.slice(0, 140) }),
    });
    db.upsertAiSystemAlert({
      id: `aialert-sec-${Date.now()}`,
      severity: 'WARNING',
      category: 'SECURITY',
      title: 'Shubhali AI so‘rov bloklandi',
      message: `${authContext?.userName || 'Xodim'} (${authContext?.userRole || 'unknown'}) so‘rovi xavfsizlik filtri tomonidan to‘xtatildi.`,
      acknowledged: false,
      createdAt: new Date().toISOString(),
    });
    return {
      success: true,
      reply: `🛡️ ${inj.reason}`,
      toolsUsed: [],
      provider: 'security_guard',
      reason: inj.reason,
    };
  }

  // 1B. Smart Invoice Multimodal Processing (if files uploaded in chat!)
  if (hasAttachments && attachments) {
    if (isCashierOnlyContext(authContext) || (authContext?.userRole && !hasAiPermission(authContext, 'ai.inventory.adjust'))) {
      db.insertAiAuditLog({
        eventType: 'SECURITY_BLOCKED',
        actorId: authContext?.userId || 'unknown',
        actorName: authContext?.userName || 'Xodim',
        actorRole: authContext?.userRole || 'unknown',
        details: 'Ruxsatsiz rol chat orqali nakladnoy yuklashga urindi',
      });
      return {
        success: true,
        reply: '🔒 Nakladnoyni o‘qish va omborga kirim qilish huquqi faqat Administrator yoki Ombor ruxsati bor xodimlar uchun.',
        toolsUsed: [],
        provider: 'security_guard',
        intent: 'INVOICE_PROCESSING',
        reason: 'ai.inventory.adjust ruxsati yo‘q',
      };
    }

    try {
      const processedInvoices = await saharAiInvoiceService.processAttachments(
        attachments,
        authContext || { userRole: 'admin', userId: 'admin', userName: 'Administrator' },
        conversationId,
        authContext?.branch
      );

      const summaryBlocks = processedInvoices.map((inv, idx) => {
        const prefix = processedInvoices.length > 1 ? `### ${idx + 1}. ` : '### ';
        const dupWarn = inv.duplicateCheck.isDuplicate
          ? `\n> 🔴 **DUBLIKAT OGOHLANTIRISH:** ${inv.duplicateCheck.duplicateReason}`
          : '';
        const errList =
          inv.validationSummary.criticalIssues.length > 0
            ? `\n- ⚠️ **Muhim tekshiruv:** ${inv.validationSummary.criticalIssues.join('; ')}`
            : '';
        const priceWarns = inv.lines
          .filter((l) => l.priceDirection === 'INCREASED' || l.salePriceWarning)
          .slice(0, 4)
          .map(
            (l) =>
              `  - **${l.rawName}**: ${l.previousCostPrice ? `${l.previousCostPrice.toLocaleString()} → ` : ''}**${l.newCostPrice.toLocaleString()} so‘m** (${l.costDiffPercent > 0 ? '+' : ''}${l.costDiffPercent}%)`
          )
          .join('\n');

        return (
          `${prefix}📄 ${inv.invoiceNumber || inv.fileName} (${inv.matchedSupplierName || inv.supplierName || 'Noma‘lum yetkazib beruvchi'} · \`${inv.supplierMatchStatus}\`)` +
          dupWarn +
          `\n- **Qatorlar:** ${inv.validationSummary.totalLines} ta (${inv.validationSummary.totalQuantity} birlik) · **Umumiy summa:** **${inv.calculatedGrandTotal.toLocaleString()} so‘m**` +
          `\n- **Moslik:** ✅ Mos: **${inv.validationSummary.exactMatchCount}** · 🔍 Noaniq: **${inv.validationSummary.ambiguousCount}** · 🆕 Yangi mahsulot: **${inv.validationSummary.newProductsCount}** · ✏️ Past ishonch: **${inv.validationSummary.lowConfidenceCount}**` +
          (inv.validationSummary.unitWarningsCount > 0 ? `\n- ⚖️ **Birlik ogohlantirishi:** ${inv.validationSummary.unitWarningsCount} ta qatorda qadoq qoidasi tasdiqlanmagan` : '') +
          errList +
          (priceWarns ? `\n- 📈 **Tannarx o‘zgarishlari:**\n${priceWarns}` : '')
        );
      });

      const totalVal = processedInvoices.reduce((s, inv) => s + inv.calculatedGrandTotal, 0);
      const totalNew = processedInvoices.reduce((s, inv) => s + inv.validationSummary.newProductsCount, 0);
      const totalAmb = processedInvoices.reduce((s, inv) => s + inv.validationSummary.ambiguousCount, 0);
      const totalUp = processedInvoices.reduce((s, inv) => s + inv.validationSummary.priceIncreaseCount, 0);

      const replyText =
        `📦 **${processedInvoices.length} ta nakladnoy avtomatik tahlil qilindi va kirim loyihasi tayyorlandi:**\n\n` +
        summaryBlocks.join('\n\n') +
        `\n\n⚠️ *Xavfsizlik qoidasi:* Hozircha ombor qoldig‘i o‘zgartirilmadi. Pastdagi interaktiv jadvalda maydonlarni tekshirib/tahrirlab **«Omborga kirimni tasdiqlash»** tugmasini bosing.`;

      const latencyMs = Date.now() - startMs;
      db.insertAiUsageLog({
        userId: authContext?.userId || 'admin',
        userRole: authContext?.userRole || 'admin',
        intent: 'INVOICE_PROCESSING',
        provider: 'smart_invoice_ocr',
        model: processedInvoices[0]?.ocrModel || 'gemini-flash',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs,
        toolsCount: 1,
        success: true,
      });

      return {
        success: true,
        reply: replyText,
        toolsUsed: ['smart_invoice_ocr'],
        provider: 'algorithmic_engine',
        model: processedInvoices[0]?.ocrModel,
        intent: 'INVOICE_PROCESSING',
        invoices: processedInvoices,
        structuredData: {
          kpis: [
            { label: 'Nakladnoylar', value: `${processedInvoices.length} ta` },
            { label: 'Jami kirim summasi', value: `${totalVal.toLocaleString()} so‘m` },
            { label: 'Yangi / Noaniq', value: `${totalNew} / ${totalAmb}`, tone: totalAmb > 0 ? 'warning' : 'neutral' },
            { label: 'Narx oshishi', value: `${totalUp} ta`, tone: totalUp > 0 ? 'warning' : 'positive' },
          ],
          meta: {
            period: getTashkentDateString(),
            calculatedAt: new Date().toISOString(),
            source: 'SAHAR AI Smart Invoice Engine',
            methodology: 'OCR + Katalog moslashtirish + Tannarx & Dublikat tekshiruvi (kirim tasdiqdan keyin)',
            completeness: 'COMPLETE',
          },
        },
        suggestions: [
          'Narxi oshgan mahsulotlarni ko‘rsat',
          'Faqat yangi mahsulotlarni ajratib ber',
          'Narxlarni oldingi kirim bilan solishtir',
          'Xatolarni tekshir va menga hisobot ber',
        ],
        usage: { latencyMs, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      };
    } catch (invErr: any) {
      return {
        success: false,
        reply: `❌ Nakladnoyni o‘qishda xatolik yuz berdi: ${invErr?.message || 'Faylni qayta yuklang.'}`,
        toolsUsed: ['smart_invoice_ocr'],
        provider: 'algorithmic_engine',
        intent: 'INVOICE_PROCESSING',
        error: invErr?.message,
      };
    }
  }

  // 1C. Handle Inline Proactive Question Answer if submitted from chat
  if (options?.pendingQuestionId) {
    const pqAns = saharAiProactiveQuestionEngine.processQuestionAnswer(
      options.pendingQuestionId,
      lastUserQuery,
      authContext || { userId: 'admin', userName: 'Administrator', userRole: 'admin' }
    );
    if (pqAns.success) {
      const followNote = pqAns.nextAdaptiveQuestion
        ? `\n\n💡 **Keyingi aniqlashtiruvchi savol ham tayyorlandi:** *${pqAns.nextAdaptiveQuestion.questionText}*`
        : '';
      return {
        success: true,
        reply:
          `✅ **Javobingiz qabul qilindi va doimiy bilimga saqlandi!**\n\n` +
          `• **Mavzu:** ${pqAns.question?.topic || 'Umumiy'}\n` +
          `• **Saqlangan ma’lumot:** "${lastUserQuery}"${followNote}`,
        toolsUsed: ['proactive_question_answer'],
        provider: 'algorithmic_engine',
        intent: 'PROACTIVE_QUESTION_ANSWER',
        proactiveQuestion: pqAns.nextAdaptiveQuestion,
        reason: 'Proaktiv savolga javob asosida bilim bo‘shlig‘i yopildi.',
      };
    }
  }

  // 2. Self-Learning Extraction, Personal Intelligence Extraction & Intent Classification
  const personalResult = saharAiPersonalIntelligenceService.extractAndStorePersonalIntelligence({
    message: lastUserQuery,
    authContext,
    conversationId,
  });

  if (personalResult.pendingConfirmation) {
    const pc = personalResult.pendingConfirmation;
    return {
      success: true,
      reply:
        `🔒 **Shaxsiy ma’lumotni saqlash uchun ruxsat:**\n\n` +
        `Siz nozik shaxsiy ma’lumot yozdingiz: *"${pc.content.slice(0, 140)}"*.\n\n` +
        `Buni sizning shaxsiy maxfiy xotirangizga doimiy saqlab qo‘yaymi? Pastdagi tugma orqali tasdiqlang yoki rad eting.`,
      toolsUsed: ['personal_intelligence_guard'],
      provider: 'algorithmic_engine',
      intent: 'PERSONAL_MEMORY_QUERY',
      pendingPersonalConfirmation: pc,
      reason: 'Nozik shaxsiy ma’lumot tasdiqsiz faollashtirilmaydi.',
    };
  }

  let adaptivePersonalQuestion: AiGeneratedQuestionRecord | undefined;
  if (personalResult.needsWarehouseFollowUp) {
    adaptivePersonalQuestion = saharAiProactiveQuestionEngine.generateAdaptiveFollowUp({
      triggerTopic: 'expansion_warehouse',
      contextText: lastUserQuery,
      authContext,
    });
  }

  const learningResult = saharAiLearningEngine.analyzeAndLearnFromMessage({
    message: lastUserQuery,
    previousMessages: effectiveMessages.slice(0, -1),
    authContext,
    conversationId,
  });

  const classification = classifyIntentAndContext(effectiveMessages);
  const toolsUsed: string[] = [];

  // 2B. Fast Deterministic Historical Recall & Personal Memory Query (Zero LLM hallucination!)
  if (classification.intent === 'HISTORICAL_RECALL' || classification.intent === 'PERSONAL_MEMORY_QUERY') {
    const recallResp = runAlgorithmicAiEngine(
      classification,
      effectiveMessages,
      authContext,
      conversationId,
      undefined,
      learningResult
    );
    const latencyMs = Date.now() - startMs;
    db.insertAiUsageLog({
      userId: authContext?.userId || 'admin',
      userRole: authContext?.userRole || 'admin',
      intent: classification.intent,
      provider: recallResp.provider,
      model: 'memory-recall-v2',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      latencyMs,
      toolsCount: recallResp.toolsUsed.length,
      success: recallResp.success,
    });
    return {
      ...recallResp,
      reply: redactSensitiveText(recallResp.reply),
      usage: { latencyMs, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    };
  }

  // 3. Dual Intent + RBAC Tool Selection Guard
  const filteredDeclarations = classification.needsTools
    ? getAllowedDeclarationsForUser(saharAiFunctionDeclarations, classification.intent, authContext)
    : [];

  const toolsConfig = filteredDeclarations.length > 0 ? [{ functionDeclarations: filteredDeclarations }] : undefined;

  // 4. Hybrid RAG Context (Live DB + Semantic Vector + Memory + Personal + Research + Scoped Chat)
  const ragContext = saharAiRagEngine.retrieveContextForQuery(lastUserQuery, authContext, {
    limit: 5,
    skipCache: learningResult.learnedItems.length > 0 || personalResult.updates.length > 0,
  });

  // 4B. Autonomous Web Research Trigger (Admin & Super Admin only)
  const isStaffAdmin = saharAiPersonalIntelligenceService.isAuthorizedAdmin(authContext);
  if (classification.intent === 'WEB_RESEARCH' && !isStaffAdmin) {
    return {
      success: true,
      reply: '🔒 Internet tadqiqoti va tashqi ma’lumot tahlili faqat Administrator va Super Admin uchun ruxsat etilgan.',
      toolsUsed: [],
      provider: 'security_guard',
      intent: 'WEB_RESEARCH',
      reason: 'RBAC: Kassir/operator tashqi tadqiqot boshlay olmaydi.',
    };
  }

  if (
    isStaffAdmin &&
    (classification.intent === 'WEB_RESEARCH' ||
      (!isUniversalIntelligenceIntent(classification.intent) &&
        saharAiWebResearchService.shouldTriggerWebResearch(lastUserQuery, ragContext.confidence, classification.intent)))
  ) {
    const resOut = await saharAiWebResearchService.researchOrRecall({
      query: lastUserQuery,
      forceRefresh: Boolean(options?.forceResearchRefresh),
      authContext: authContext || { userId: 'admin', userName: 'Administrator', userRole: 'admin' },
    });
    if (resOut.success && resOut.record) {
      const rec = resOut.record;
      const srcBlock =
        rec.sources.length > 0
          ? `\n\n🔗 **Tekshirilgan manbalar (${rec.sources.length} ta):**\n` +
            rec.sources
              .slice(0, 5)
              .map(
                (s, i) =>
                  `${i + 1}. [${s.title}](${s.url}) — \`${s.sourceTier}\` (${Math.round(s.reliabilityScore * 100)}%)`
              )
              .join('\n')
          : '';
      const conflictNote =
        rec.conflictingClaims.length > 0
          ? `\n\n⚠️ **Manbalararo farqlar:**\n${rec.conflictingClaims.map((c) => `• ${c}`).join('\n')}`
          : '';
      const diffNote = rec.whatChangedSummary ? `\n\n🔄 **Yangilanish:** ${rec.whatChangedSummary}` : '';
      const cacheBadge = resOut.reusedFromCache
        ? ' *(Tadqiqot kutubxonasidan dolzarb yozuv olindi)*'
        : resOut.wasExpiredRefreshed
        ? ' *(Muddati tugagan yozuv qayta tekshirildi va yangilandi)*'
        : ' *(Yangi avtonom tadqiqot)*';
      const latencyMs = Date.now() - startMs;

      return {
        success: true,
        reply: `🌐 **Avtonom Veb-Tadqiqot Natijasi**${cacheBadge}\n\n${rec.findingsMarkdown}${conflictNote}${diffNote}${srcBlock}\n\n📅 *Amal qilish muddati:* ${rec.expiresAt.slice(0, 10)} | *Holat:* \`${rec.verificationStatus}\``,
        toolsUsed: ['autonomous_web_research'],
        provider: rec.provider === 'gemini_google_search' ? 'gemini_flash' : 'algorithmic_engine',
        intent: 'WEB_RESEARCH',
        researchRecord: rec,
        knowledgeSources: ragContext.sources.length > 0 ? ragContext.sources : undefined,
        suggestions: ['Manbalarni qayta tekshirish', 'Tadqiqot kutubxonasini ko‘rish'],
        usage: { latencyMs, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
      };
    }
  }

  // 4C. V3 Universal Knowledge, Real-Time Info, Uzbekistan Legal Intelligence & Open Conversation
  if (isUniversalIntelligenceIntent(classification.intent) && learningResult.learnedItems.length === 0) {
    const uniResp = await runUniversalIntelligenceEngine({
      classification,
      messages: effectiveMessages,
      authContext,
      ragContext,
      forceResearchRefresh: options?.forceResearchRefresh,
    });
    const latencyMs = Date.now() - startMs;
    db.insertAiUsageLog({
      userId: authContext?.userId || 'admin',
      userRole: authContext?.userRole || 'admin',
      intent: uniResp.intent || classification.intent,
      provider: uniResp.provider,
      model: uniResp.model || 'universal-engine-v3',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      latencyMs,
      toolsCount: 0,
      success: uniResp.success,
    });
    return {
      ...uniResp,
      reply: redactSensitiveText(uniResp.reply),
      personalMemoryUpdates: personalResult.updates.length > 0 ? personalResult.updates : uniResp.personalMemoryUpdates,
      usage: { latencyMs, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    };
  }

  const kbContext = ragContext.promptContextBlock
    ? ragContext.promptContextBlock
    : (() => {
        const kbSnippets = saharAiKnowledgeBase.searchRelevant(lastUserQuery, 3);
        return kbSnippets.length > 0
          ? `\n\nSAHAR.UZ ICHKI QOIDALARI VA FORMULALAR:\n${kbSnippets.map((k) => `- [${k.title}]: ${k.content}`).join('\n')}`
          : '';
      })();

  const learningHintBlock =
    learningResult.replyHint
      ? `\n\nHOZIRGI SUHBATDA O‘RGANILGAN BILIM:\n- ${learningResult.replyHint}\nJavobingizda buni albatta tasdiqlab o‘ting.`
      : personalResult.updates.length > 0
      ? `\n\nSHAXSIY XOTIRA YANGILANDI:\n- ${personalResult.updates.map((u) => `${u.title}: ${u.content}`).join('; ')}\nJavobingizda maqsad/uslubni eslab qolganingizni qisqacha tasdiqlang.`
      : '';

  const roleContext = isCashierOnlyContext(authContext)
    ? `\n\nJORIY FOYDALANUVCHI ROLI: CASHIER (Kassir ID: ${authContext?.userId || 'unknown'}). Siz faqat ushbu kassirning shaxsiy smenasi/savdosi va mahsulot qoldig‘ini ko‘rsatishingiz mumkin. Foyda, tannarx, marja va admin amallari QAT’IYAN TAQIQLANGAN.`
    : `\n\nJORIY FOYDALANUVCHI ROLI: ${authContext?.userRole || 'admin'} (${authContext?.userName || 'Administrator'}).`;

  const fullSystemInstruction = `${BASE_SYSTEM_INSTRUCTION}${roleContext}${kbContext}${learningHintBlock}`;

  // Helper to finalize any V2 response cleanly (proactive question trigger + personal memory badges)
  const attachAutonomousMeta = (resp: SaharAiResponse): SaharAiResponse => {
    const out: SaharAiResponse = { ...resp };
    if (personalResult.updates.length > 0) {
      out.personalMemoryUpdates = personalResult.updates;
    }
    if (
      isStaffAdmin &&
      !out.approval &&
      !(out.invoices && out.invoices.length > 0) &&
      !out.pendingPersonalConfirmation
    ) {
      try {
        saharAiProactiveQuestionEngine.detectAndScoreGaps(authContext);
        const pq =
          adaptivePersonalQuestion ||
          saharAiProactiveQuestionEngine.selectNextProactiveQuestionForChat(
            authContext,
            options?.sessionProactiveAskedCount || 0
          );
        if (pq) {
          out.proactiveQuestion = pq;
        }
        out.activeGapsCount = db
          .getAiKnowledgeGaps()
          .filter((g) => g.status === 'OPEN' || g.status === 'ASKED').length;
      } catch {}
    }
    return out;
  };

  // Fast deterministic handling when admin explicitly taught knowledge, submitted discount proposal, or corrected AI
  if (
    learningResult.learnedItems.length > 0 &&
    (classification.intent === 'KNOWLEDGE_LEARNING' || classification.intent === 'KNOWLEDGE_CORRECTION')
  ) {
    const deterministicLearning = runAlgorithmicAiEngine(
      classification,
      effectiveMessages,
      authContext,
      conversationId,
      ragContext,
      learningResult
    );
    const latencyMs = Date.now() - startMs;
    db.insertAiUsageLog({
      userId: authContext?.userId || 'admin',
      userRole: authContext?.userRole || 'admin',
      intent: classification.intent,
      provider: 'algorithmic_engine',
      model: 'self-learning-engine-v1',
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      latencyMs,
      toolsCount: 0,
      success: true,
    });
    return attachAutonomousMeta({
      ...deterministicLearning,
      reply: redactSensitiveText(deterministicLearning.reply),
      usage: { latencyMs, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    });
  }

  // 5. Try Gemini Models with Model Config + Fallback
  const modelCfg = db.getAiModelConfig();
  const primaryModel = normalizeSafeModelName(modelCfg?.primaryModel, 'gemini-4-hydrogen');
  const fallbackModel = normalizeSafeModelName(modelCfg?.fallbackModel, 'gemini-helium');
  const maxIter = Math.min(8, Math.max(2, modelCfg?.maxToolIterations || 5));

  let capturedApproval: AiActionRequest | undefined;
  let capturedReport: SaharAiResponse['report'];
  let capturedStructured: StructuredAiDataBlock | undefined;
  let capturedPricePreview: SaharAiResponse['pricePreview'];
  let capturedSearchResult: SaharAiResponse['searchResult'];
  let capturedReconciliation: SaharAiResponse['reconciliation'];
  let capturedDailyBriefing: SaharAiResponse['dailyBriefing'];
  let capturedTasks: SaharAiResponse['tasks'];

  if (process.env.GEMINI_API_KEY) {
    const candidateModels = primaryModel === fallbackModel ? [primaryModel] : [primaryModel, fallbackModel];

    for (const modelName of candidateModels) {
      try {
        const ai = new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const contents: Content[] = messages.map((m) => ({
          role: m.role === 'assistant' || (m as any).role === 'model' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));

        let currentIteration = 0;
        let finalReply = '';
        let promptTokens = 0;
        let completionTokens = 0;
        let totalTokens = 0;

        while (currentIteration < maxIter) {
          currentIteration++;

          const response = await ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction: fullSystemInstruction,
              ...(modelName.startsWith('gemini-4') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
              ...(toolsConfig ? { tools: toolsConfig } : {}),
            },
          });

          const usageMeta = response.usageMetadata;
          if (usageMeta) {
            promptTokens += usageMeta.promptTokenCount || 0;
            completionTokens += usageMeta.candidatesTokenCount || 0;
            totalTokens += usageMeta.totalTokenCount || 0;
          }

          const functionCalls = response.functionCalls;

          if (functionCalls && functionCalls.length > 0 && toolsConfig) {
            const candidateContent = response.candidates?.[0]?.content;
            if (candidateContent) {
              contents.push(candidateContent);
            }

            const responseParts: Part[] = [];

            for (const call of functionCalls) {
              const callName = call.name || '';
              const check = isToolAllowedForUser(callName, classification.intent, authContext);

              if (!check.allowed) {
                db.insertAiAuditLog({
                  eventType: 'TOOL_BLOCKED',
                  actorId: authContext?.userId || 'unknown',
                  actorName: authContext?.userName || 'Xodim',
                  actorRole: authContext?.userRole || 'unknown',
                  intent: classification.intent,
                  toolName: callName,
                  details: check.reason || 'Ruxsat berilmagan vosita bloklandi',
                });
                responseParts.push({
                  functionResponse: {
                    ...(call.id ? { id: call.id } : {}),
                    name: callName,
                    response: { blocked: true, error: check.reason || 'Ruxsat berilmagan' },
                  },
                });
                continue;
              }

              if (!toolsUsed.includes(callName)) {
                toolsUsed.push(callName);
              }

              const toolResult = executeSaharAiTool(
                callName,
                (call.args as Record<string, any>) || {},
                authContext,
                conversationId
              );

              if (toolResult.actionRequest) {
                capturedApproval = toolResult.actionRequest;
              }
              if (toolResult.pricePreview) capturedPricePreview = toolResult.pricePreview;
              if (toolResult.searchResult) capturedSearchResult = toolResult.searchResult;
              if (toolResult.reconciliation) capturedReconciliation = toolResult.reconciliation;
              if (toolResult.dailyBriefing) capturedDailyBriefing = toolResult.dailyBriefing;
              if (toolResult.tasks) capturedTasks = toolResult.tasks;
              if (toolResult.reportRecord) {
                capturedReport = {
                  id: toolResult.reportRecord.id,
                  reportType: toolResult.reportRecord.reportType,
                  title: toolResult.reportRecord.title,
                  period: toolResult.reportRecord.period,
                  rowsCount: toolResult.reportRecord.rows.length,
                };
              }
              const sData = buildStructuredFromTool(toolResult);
              if (sData) capturedStructured = sData;

              db.insertAiAuditLog({
                eventType: toolResult.blocked ? 'TOOL_BLOCKED' : 'TOOL_EXECUTED',
                actorId: authContext?.userId || 'admin',
                actorName: authContext?.userName || 'Administrator',
                actorRole: authContext?.userRole || 'admin',
                intent: classification.intent,
                toolName: callName,
                details: toolResult.summary,
                metadata: sanitizeAuditMetadata({ args: call.args }),
              });

              responseParts.push({
                functionResponse: {
                  ...(call.id ? { id: call.id } : {}),
                  name: callName,
                  response: toolResult as unknown as Record<string, unknown>,
                },
              });
            }

            if (responseParts.length > 0) {
              contents.push({
                role: 'user',
                parts: responseParts,
              });
              continue;
            }
          }

          finalReply = response.text || '';
          break;
        }

        if (finalReply && finalReply.trim().length > 0) {
          const latencyMs = Date.now() - startMs;
          const sanitizedReply = redactSensitiveText(finalReply.trim());

          db.insertAiUsageLog({
            userId: authContext?.userId || 'admin',
            userRole: authContext?.userRole || 'admin',
            intent: classification.intent,
            provider: modelName === primaryModel ? 'gemini_flash' : 'gemini_fallback',
            model: modelName,
            promptTokens,
            completionTokens,
            totalTokens,
            latencyMs,
            toolsCount: toolsUsed.length,
            success: true,
          });

          db.insertAiAuditLog({
            eventType: 'CHAT_QUERY',
            actorId: authContext?.userId || 'admin',
            actorName: authContext?.userName || 'Administrator',
            actorRole: authContext?.userRole || 'admin',
            intent: classification.intent,
            details: `So‘rov bajarildi (${modelName}, ${toolsUsed.length} ta vosita, ${latencyMs}ms)`,
          });

          return attachAutonomousMeta({
            success: true,
            reply: sanitizedReply,
            toolsUsed,
            provider: modelName === primaryModel ? 'gemini_flash' : 'gemini_fallback',
            model: modelName,
            intent: classification.intent,
            reason: getToolSelectionReason(classification.intent, toolsUsed),
            suggestions: classification.suggestedFollowUps,
            structuredData: capturedStructured,
            approval: capturedApproval,
            pricePreview: capturedPricePreview,
            searchResult: capturedSearchResult,
            reconciliation: capturedReconciliation,
            dailyBriefing: capturedDailyBriefing,
            tasks: capturedTasks,
            report: capturedReport,
            knowledgeSources: ragContext.sources.length > 0 ? ragContext.sources : undefined,
            learnedItems: learningResult.learnedItems.length > 0 ? learningResult.learnedItems : undefined,
            pendingKnowledgeApproval: learningResult.pendingApproval,
            usage: { latencyMs, promptTokens, completionTokens, totalTokens },
          });
        }
      } catch (geminiError: any) {
        const errMsg = String(geminiError?.message || 'Gemini error').slice(0, 180);
        console.warn(`[SaharAiEngine] Model ${modelName} unavailable (${errMsg}), trying fallback...`);
        db.insertAiUsageLog({
          userId: authContext?.userId || 'admin',
          userRole: authContext?.userRole || 'admin',
          intent: classification.intent,
          provider: 'gemini_error',
          model: modelName,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          latencyMs: Date.now() - startMs,
          toolsCount: toolsUsed.length,
          success: false,
          error: redactSensitiveText(errMsg),
        });
      }
    }
  }

  // 6. Algorithmic Fallback Engine (Full RBAC + SSoT + Action Engine Parity)
  if (modelCfg?.enableAlgorithmicFallback === false) {
    return {
      success: false,
      reply: 'AI model xizmati vaqtincha mavjud emas va zaxira dvigateli o‘chirilgan.',
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: classification.intent,
      error: 'AI unavailable',
    };
  }

  const algResult = runAlgorithmicAiEngine(
    classification,
    effectiveMessages,
    authContext,
    conversationId,
    ragContext,
    learningResult
  );
  const latencyMs = Date.now() - startMs;

  db.insertAiUsageLog({
    userId: authContext?.userId || 'admin',
    userRole: authContext?.userRole || 'admin',
    intent: classification.intent,
    provider: algResult.provider,
    model: 'algorithmic-ssot-v1',
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    latencyMs,
    toolsCount: algResult.toolsUsed.length,
    success: algResult.success,
  });

  db.insertAiAuditLog({
    eventType: 'CHAT_QUERY',
    actorId: authContext?.userId || 'admin',
    actorName: authContext?.userName || 'Administrator',
    actorRole: authContext?.userRole || 'admin',
    intent: classification.intent,
    details: `Algorithmic SSoT javobi (${algResult.toolsUsed.length} ta vosita, ${latencyMs}ms)`,
  });

  let finalAlgReply = redactSensitiveText(algResult.reply);
  if (personalResult.updates.length > 0 && !finalAlgReply.includes('Shaxsiy xotiraga saqlandi')) {
    finalAlgReply =
      `👤 **Shaxsiy xotiraga saqlandi:** ${personalResult.updates.map((u) => `**${u.title}**`).join(', ')}\n\n` +
      finalAlgReply;
  }

  return attachAutonomousMeta({
    ...algResult,
    reply: finalAlgReply,
    usage: { latencyMs, promptTokens: 0, completionTokens: 0, totalTokens: 0 },
  });
}
