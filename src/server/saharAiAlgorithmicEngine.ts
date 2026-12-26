import { db } from '../services/database';
import { saharAiConversationService } from '../services/saharAiConversationService';
import { executeSaharAiTool, ToolResult } from './saharAiTools';
import { ClassifiedMessage } from './saharAiIntentClassifier';
import { ChatMessagePayload, SaharAiResponse, StructuredAiDataBlock, UserAuthContext } from './saharAiTypes';
import { isToolAllowedForUser, getToolSelectionReason } from './saharAiToolGuard';
import { isCashierOnlyContext } from './saharAiPermissions';
import { saharAiPersonalIntelligenceService } from './saharAiPersonalIntelligenceService';
import { findMatchingProductsNormalized, RagRetrievalResult } from './saharAiRagEngine';
import type { LearningAnalysisResult } from './saharAiLearningEngine';

function runGuardedTool(
  toolName: string,
  args: Record<string, any>,
  intent: ClassifiedMessage['intent'],
  toolsUsed: string[],
  authContext?: UserAuthContext,
  conversationId?: string
): ToolResult | null {
  const check = isToolAllowedForUser(toolName, intent, authContext);
  if (!check.allowed) {
    return {
      tool: toolName,
      timestamp: new Date().toISOString(),
      blocked: true,
      data: { error: check.reason },
      summary: check.reason || 'Ruxsat berilmagan.',
    };
  }
  const res = executeSaharAiTool(toolName, args, authContext, conversationId);
  if (!res.blocked) {
    toolsUsed.push(toolName);
  }
  return res;
}

function blockedResponse(reason: string, intent: ClassifiedMessage['intent'], isCashier: boolean): SaharAiResponse {
  return {
    success: true,
    reply: `🔒 **Kirish huquqi cheklangan:**\n\n${reason}\n\n${
      isCashier
        ? 'Kassir profili bilan siz faqat **shaxsiy smenangiz, o‘z cheklaringiz va mahsulot qoldig‘i/narxini** ko‘rishingiz mumkin. Moliyaviy foyda, tannarx va tizim boshqaruvi faqat Administrator uchun.'
        : 'Ushbu bo‘lim uchun tegishli rol ruxsati talab etiladi.'
    }`,
    toolsUsed: [],
    provider: 'security_guard',
    intent,
    reason,
    suggestions: isCashier
      ? ['Mening bugungi kassa smenam', 'Omborda kam qolgan tovarlar']
      : ['Bugungi savdo', 'Omborda kam qolgan tovarlar'],
  };
}

export function runAlgorithmicAiEngine(
  classification: ClassifiedMessage,
  messages: ChatMessagePayload[],
  authContext?: UserAuthContext,
  conversationId?: string,
  ragContext?: RagRetrievalResult,
  learningResult?: LearningAnalysisResult
): SaharAiResponse {
  const toolsUsed: string[] = [];
  const currentMsg = messages[messages.length - 1]?.content || '';
  const text = currentMsg.trim();
  const lower = text.toLowerCase();
  const { intent, extractedEntities } = classification;
  const isCashier = isCashierOnlyContext(authContext);

  const attachLearningMeta = (resp: SaharAiResponse): SaharAiResponse => {
    const out: SaharAiResponse = { ...resp };
    if (ragContext && ragContext.sources.length > 0) {
      out.knowledgeSources = ragContext.sources;
    }
    if (learningResult && learningResult.learnedItems.length > 0) {
      out.learnedItems = learningResult.learnedItems;
    }
    if (learningResult?.pendingApproval) {
      out.pendingKnowledgeApproval = learningResult.pendingApproval;
    }
    return out;
  };

  const previousTurns = messages.slice(0, -1);
  const lastAssistantMsg =
    [...previousTurns].reverse().find((m) => m.role === 'assistant' || (m as any).role === 'model')?.content || '';
  const lastUserMsg = [...previousTurns].reverse().find((m) => m.role === 'user')?.content || '';
  const prevSalesNumbers =
    (lastAssistantMsg + ' ' + lastUserMsg)
      .match(/(\d[\d\s,._]{2,}\d|\d{4,})/g)
      ?.map((s) => Number(s.replace(/[\s,._]/g, '')))
      .filter((n) => n > 1000) || [];

  // =========================================================================
  // 0. HISTORICAL CONVERSATION RECALL & PERSONAL MEMORY QUERY
  // =========================================================================
  if (intent === 'HISTORICAL_RECALL') {
    let dateFrom: string | undefined;
    if (/o'tgan\s*oy|otgan\s*oy|last\s+month/i.test(lower.replace(/[ʻ‘’`']/g, "'"))) {
      dateFrom = new Date(Date.now() - 60 * 86_400_000).toISOString();
    } else if (/kecha|yesterday/i.test(lower)) {
      dateFrom = new Date(Date.now() - 3 * 86_400_000).toISOString();
    }

    const isReferringToCurrentTopic = /(shu\s*mavzu|bu\s*mavzu|shu\s*haqda)/i.test(lower.replace(/[ʻ‘’`']/g, "'"));
    const contextualQuery =
      isReferringToCurrentTopic && (lastUserMsg || lastAssistantMsg)
        ? `${lastUserMsg} ${lastAssistantMsg.slice(0, 120)}`
        : text;
    const priorText = previousTurns.map((m) => m.content || '').join(' ').toLowerCase();
    const topicProbe = `${lower} ${isReferringToCurrentTopic ? priorText : ''}`;

    let topic: string | undefined;
    if (/keshbek|cashback/i.test(topicProbe)) topic = 'cashback';
    else if (/yetkazib|ta.?minotchi|supplier/i.test(topicProbe)) topic = 'suppliers';
    else if (/narx|marja|tannarx/i.test(topicProbe)) topic = 'pricing';
    else if (/ombor|qoldiq/i.test(topicProbe)) topic = 'inventory';
    else if (/jahon\s*urush|tarix|amir\s*temur/i.test(topicProbe)) topic = 'history';
    else if (/mehnat\s*kodeks|qonun|modda/i.test(topicProbe)) topic = 'legal';
    else if (/sun.?iy\s*intellekt|\bai\b|texnologiy/i.test(topicProbe)) topic = 'technology';

    const matches = saharAiConversationService.searchConversationHistory({
      query: isReferringToCurrentTopic && topic ? '' : contextualQuery,
      dateFrom,
      topic,
      semantic: true,
      includeArchived: true,
      excludeConversationId: isReferringToCurrentTopic ? undefined : conversationId,
      userId: authContext?.userId || 'admin',
      userRole: authContext?.userRole || 'admin',
      limit: 6,
    });

    db.insertAiAuditLog({
      eventType: 'HISTORICAL_RECALL_EXECUTED',
      actorId: authContext?.userId || 'admin',
      actorName: authContext?.userName || 'Administrator',
      actorRole: authContext?.userRole || 'admin',
      details: `Tarixiy suhbat qidiruvi: "${text.slice(0, 80)}" -> ${matches.length} ta moslik`,
    });

    if (matches.length === 0) {
      return attachLearningMeta({
        success: true,
        reply:
          `🔍 **Suhbatlar Arxividan Tekshiruv:**\n\n` +
          `Arxivdagi oldingi suhbatlaringiz orasida ushbu mavzu yoki sanaga mos yozuv **topilmadi**.\n\n` +
          `*(Aniq tamoyil: mavjud bo‘lmagan oldingi savol yoki qaror hech qachon to‘qib chiqarilmaydi.)*`,
        toolsUsed: ['conversation_archive_search'],
        provider: 'algorithmic_engine',
        intent,
        historicalMatches: [],
        reason: 'Arxivda mos yozuv topilmadi — halol javob.',
      });
    }

    const formatted = matches
      .map((m, idx) => {
        const dt = m.timestamp.slice(0, 16).replace('T', ' ');
        const qLine = m.pairedQuestion ? `\n  • *Savol:* "${m.pairedQuestion.slice(0, 180)}"` : '';
        const aLine = m.pairedAnswer ? `\n  • *Javob / Qaror:* "${m.pairedAnswer.slice(0, 220)}"` : '';
        return `**${idx + 1}. [${dt}] — ${m.conversationTitle}** *(mavzu: ${m.topic || 'umumiy'})*${qLine}${aLine}`;
      })
      .join('\n\n');

    return attachLearningMeta({
      success: true,
      reply: `🗂️ **Oldingi Suhbatlar Arxividan Topilgan Yozuvlar (${matches.length} ta):**\n\n${formatted}`,
      toolsUsed: ['conversation_archive_search'],
      provider: 'algorithmic_engine',
      intent,
      historicalMatches: matches,
      reason: 'Doimiy suhbatlar arxividan aniq sana va matnlar bilan tiklandi.',
      suggestions: classification.suggestedFollowUps,
    });
  }

  if (intent === 'PERSONAL_MEMORY_QUERY') {
    if (isCashier || !saharAiPersonalIntelligenceService.isAuthorizedAdmin(authContext)) {
      return blockedResponse(
        'Shaxsiy maqsadlar va xotira faqat Administrator va Super Admin uchun.',
        intent,
        isCashier
      );
    }
    const memories = saharAiPersonalIntelligenceService.listForOwner(
      String(authContext?.userId || 'admin'),
      authContext?.userRole,
      { includeUnconfirmed: false }
    );
    if (memories.length === 0) {
      return attachLearningMeta({
        success: true,
        reply:
          `👤 **Shaxsiy Xotira Bo‘sh:**\n\nHozircha sizning shaxsiy maqsadlaringiz, hisobot uslubingiz yoki uzoq muddatli loyihalaringiz haqida tasdiqlangan yozuv saqlanmagan.\n` +
          `Masalan: *"2 yil ichida 10 ta filial ochmoqchiman"* yoki *"Menga hisobotlarni qisqa jadval ko‘rinishida ber"* deb yozing.`,
        toolsUsed: ['personal_memory_read'],
        provider: 'algorithmic_engine',
        intent,
      });
    }
    const listText = memories
      .map(
        (m, idx) =>
          `${idx + 1}. **${m.title}** \`[${m.category} · ${m.factOrAssumption}]\`\n   ${m.content}`
      )
      .join('\n\n');
    return attachLearningMeta({
      success: true,
      reply: `👤 **Siz Haqingizdagi Shaxsiy Xotira (${memories.length} ta yozuv):**\n\n${listText}`,
      toolsUsed: ['personal_memory_read'],
      provider: 'algorithmic_engine',
      intent,
      personalMemoryUpdates: memories,
      reason: 'Faqat sizning admin profilingiz uchun izolyatsiyalangan shaxsiy xotira.',
    });
  }

  // =========================================================================
  // 1-4. STRATEGY / GROWTH / EXPANSION / ACQUISITION (NO DB TOOLS!)
  // =========================================================================
  if (intent === 'BUSINESS_GROWTH') {
    return {
      success: true,
      reply: `Sahar.uzni kattalashtirish uchun birinchi navbatda bitta do‘konning iqtisodiy modelini kuchaytirib, keyin filiallashni tizimlashtirish kerak.

Men buni 5 asosiy yo‘nalishga bo‘lardim:

1. **Savdo hajmi va o‘rtacha chekni oshirish:**
• **Assortiment lokomotivlari:** eng ko‘p sotiladigan kundalik mahsulotlar (un, yog‘, shakar, go‘sht, sut) zaxirasini uzluksiz ta’minlash.
• **Komplekt takliflar (Combo):** 'Nonushta to‘plami', 'Kechki ro‘zg‘or savati'. Bu o‘rtacha chekni kamida 15-20% ga oshiradi.
• **Dinamik keshbek va sodiqlik tizimi:** har bir xariddan 1-3% keshbek berib, takroriy xaridlar ulushini ko‘paytirish.

2. **Mijozlar oqimini ko‘paytirish (Trafik):**
• **Telegram Mini App:** buyurtma berish jarayonini 3 qadamgacha osonlashtirish.
• **Instagram Reels:** yangi kelgan sara mahsulotlar, tezkor kuryerlar va arzon narxlar aks etgan jonli videolar.
• **Referral dastur:** 'Do‘stingizga 10 000 so‘m bering, o‘zingiz ham 10 000 so‘m keshbek oling'.

3. **Yetkazib berish va logistika kuchini oshirish:**
• 30-45 daqiqada yetkazib berish standartini joriy qilish.
• Kuryerlarni buyurtma hovuziga avtomatik biriktirish va mijozga jonli xaritada kuzatuv berish.

4. **Ombor va zaxiralarni optimallashtirish:**
• **ABC-tahlil:** omborda muzlab yotgan tovarlarni kamaytirib, aylanmasi tez mahsulotlarga aylanma mablag‘ni yo‘naltirish.
• **Low-stock alert:** tovar tugab qolib, savdo to‘xtab qolishining oldini olish.

5. **Filiallash va tizimlashtirish:**
• Birinchi filial KPI'larini standartlashtirish va yagona POS + ombor + CRM infratuzilmasi orqali yangi filial ochish.`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: 'BUSINESS_GROWTH',
      reason: getToolSelectionReason('BUSINESS_GROWTH', []),
      suggestions: ['Yangi filial ochish rejasi', 'Telegram orqali mijoz jalb qilish', 'Instagramni rivojlantirish'],
    };
  }

  if (intent === 'BUSINESS_EXPANSION') {
    return {
      success: true,
      reply: `SAHAR.UZ uchun yangi filial ochishda 5 ta asosiy omilni yo‘lga qo‘yish zarur:

1. **Lokatsiya va yetkazib berish radiusi:** mavjud filialdan 4–7 km uzoqlikda, aholi zich hududda joylashish.
2. **Yagona IT infratuzilmasi:** markaziy SAHAR.UZ POS, ombor va keshbek tizimiga ulanish.
3. **Kuryerlar va xodimlar:** har filialga 2–3 kuryer va 1–2 kassir/omborchi.
4. **Lokal marketing starti:** yangi tuman aholisiga geolokatsiyali reklama va ilk xaridga bonus.
5. **Rentabellik nuqtasi (Break-even):** kunlik 25–35 ta buyurtmadan so‘ng sof foydaga chiqish.`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: 'BUSINESS_EXPANSION',
      reason: getToolSelectionReason('BUSINESS_EXPANSION', []),
      suggestions: ['Filial ochish nazorat ro‘yxati', 'Ombor logistikasi'],
    };
  }

  if (intent === 'CUSTOMER_ACQUISITION') {
    return {
      success: true,
      reply: `Yangi mijozlarni jalb qilishning 4 ta eng samarali usuli:

1. **Referral dasturi:** Do‘stingizni taklif qilganingiz uchun ikkalangizga ham 10 000 so‘m keshbek.
2. **Birinchi buyurtmaga Welcome Bonus:** Ilk xaridga bepul yetkazib berish yoki promo-kod.
3. **Mahalliy Telegram kanallarda Mini App integratsiyasi.**
4. **Yaqin ofislarga korporativ yetkazib berish paketlari.**`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: 'CUSTOMER_ACQUISITION',
      reason: getToolSelectionReason('CUSTOMER_ACQUISITION', []),
      suggestions: ['Yangi promo-kod yaratish', 'Telegram e’lon matni'],
    };
  }

  if (intent === 'SOCIAL_MEDIA_GROWTH') {
    return {
      success: true,
      reply: `Instagramda SAHAR.UZ akkauntini rivojlantirish bo‘yicha 4 ta qadam:

1. **Reels formati (80%):** Tezkor yetkazib berish roliklari, bozor vs do‘kon narxlari solishtirmasi, sifat nazorati.
2. **Bio va Telegram Mini App havolasi:** Akkaunt nomida kalit so‘zlar va to‘g‘ridan-to‘g‘ri buyurtma havolasi.
3. **Mahalliy mikro-blogerlar (5k–25k)** bilan barter savatlari.
4. **Kunlik interaktiv storislar** orqali tayyor ro‘zg‘or to‘plamlarini sotish.`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: 'SOCIAL_MEDIA_GROWTH',
      reason: getToolSelectionReason('SOCIAL_MEDIA_GROWTH', []),
      suggestions: ['Instagram uchun post yoz', 'Telegram reklama matni'],
    };
  }

  // =========================================================================
  // 5. CALCULATION
  // =========================================================================
  if (intent === 'CALCULATION' || intent === 'FINANCIAL_CALCULATION') {
    if (extractedEntities.amount !== undefined && extractedEntities.percentage !== undefined) {
      const amt = extractedEntities.amount;
      const pct = extractedEntities.percentage;
      const result = Math.round((amt * pct) / 100);
      return {
        success: true,
        reply:
          `🔢 **Hisob-kitob natijasi:**\n\n` +
          `**${amt.toLocaleString()} so‘mning ${pct}% miqdori = ${result.toLocaleString()} so‘m**\n\n` +
          `• **Formula:** ${amt.toLocaleString()} × ${pct} / 100 = **${result.toLocaleString()} so‘m**\n` +
          `• **Chegirilganda (qoldiq):** ${(amt - result).toLocaleString()} so‘m\n` +
          `• **Ustama qo‘shilganda (jami):** ${(amt + result).toLocaleString()} so‘m`,
        toolsUsed: [],
        provider: 'algorithmic_engine',
        intent: 'CALCULATION',
        reason: getToolSelectionReason('CALCULATION', []),
      };
    }

    if (lower.includes('foiz') && prevSalesNumbers.length >= 2) {
      const n1 = prevSalesNumbers[0];
      const n2 = prevSalesNumbers[1];
      const diff = Math.abs(n1 - n2);
      const base = Math.min(n1, n2);
      const pctGrowth = base > 0 ? ((diff / base) * 100).toFixed(1) : '0';
      return {
        success: true,
        reply: `📈 **Foizdagi o‘zgarish:** ${n1.toLocaleString()} va ${n2.toLocaleString()} o‘rtasidagi farq **${diff.toLocaleString()} so‘m (${pctGrowth}%)**.`,
        toolsUsed: [],
        provider: 'algorithmic_engine',
        intent: 'CALCULATION',
        reason: getToolSelectionReason('CALCULATION', []),
      };
    }
  }

  // =========================================================================
  // 6. PROGRAMMING & COPYWRITING
  // =========================================================================
  if (intent === 'PROGRAMMING' || intent === 'TECHNOLOGY') {
    if (lower.includes('java') && lower.includes('interface')) {
      return {
        success: true,
        reply: `☕ **Java'da Interface (Interfeys):** Klass qanday metodlarni amalga oshirishi kerakligini belgilovchi shartnoma.\n\`\`\`java\npublic interface DeliveryService {\n  void assignCourier(String orderId, String courierId);\n}\n\`\`\``,
        toolsUsed: [],
        provider: 'algorithmic_engine',
        intent: 'PROGRAMMING',
        reason: getToolSelectionReason('PROGRAMMING', []),
      };
    }
    return {
      success: true,
      reply: `💻 **Dasturlash va Texnologik Yordamchi:** Java, Python, TypeScript, SQL, React va API arxitekturasi bo‘yicha aniq savolingizni yuboring.`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: 'PROGRAMMING',
      reason: getToolSelectionReason('PROGRAMMING', []),
    };
  }

  if (intent === 'INSTAGRAM_CONTENT') {
    return {
      success: true,
      reply: `📸 **Instagram Uchun Tayyor Sotuvchi Post:**\n\n🛒 **UYDAN CHIQMASDAN SARA RO‘ZG‘OR QILING!** ✨\n\n**SAHAR.UZ** bilan barcha kundalik mahsulotlar 30 daqiqada eshigingiz tagida! 🛵\n✅ Yangi mahsulotlar va hamyonbop narxlar\n✅ Har bir xariddan **keshbek bonusi**\n\n👉 Profildagi havola orqali buyurtma bering!\n*#saharuz #yetkazibberish #oziqovqat #keshbek*`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: 'INSTAGRAM_CONTENT',
      reason: getToolSelectionReason('INSTAGRAM_CONTENT', []),
    };
  }

  if (intent === 'TELEGRAM_MARKETING') {
    return {
      success: true,
      reply: `📢 **Telegram Reklama E’loni:**\n\n🔥 **Sahardan arzon narxlar endi smartfoningizda!**\n🤖 **@SaharUz_Bot** orqali:\n🔹 Tezkor yetkazib berish\n🔹 Keshbek bonuslari\n🔹 Naqd, Uzcard, Humo va Click to‘lovlari\n\n👉 Buyurtma bering: **@SaharUz_Bot**`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: 'TELEGRAM_MARKETING',
      reason: getToolSelectionReason('TELEGRAM_MARKETING', []),
    };
  }

  // =========================================================================
  // 7. SYSTEM AUDIT
  // =========================================================================
  if (intent === 'SYSTEM_AUDIT') {
    const res = runGuardedTool('get_system_health_and_audit', {}, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const a = res!.data;
    const structuredData: StructuredAiDataBlock = {
      meta: res!.meta,
      kpis: [
        { label: 'Tizim holati', value: a.status, tone: a.status === 'HEALTHY' ? 'positive' : a.status === 'CRITICAL' ? 'negative' : 'warning' },
        { label: 'SSoT farq', value: `${a.ssotCheck.differenceUzs.toLocaleString()} so‘m`, tone: a.ssotCheck.consistent ? 'positive' : 'warning' },
        { label: 'Anomaliyalar', value: `${a.anomalies.length} ta`, tone: a.anomalies.length === 0 ? 'positive' : 'warning' },
        { label: 'Bloklangan injection', value: `${a.securityChecks.blockedInjectionCount} ta` },
      ],
      table: {
        title: 'Aniqlangan anomaliyalar va tekshiruvlar',
        columns: ['Daraja', 'Kategoriya', 'Sarlavha', 'Tafsilotlar'],
        rows: (a.anomalies || []).map((it: any) => [it.severity, it.category, it.title, it.details]),
      },
    };
    return {
      success: true,
      reply: `🛡️ **SAHAR.UZ Tizim Auditi (${a.status}):**\n\n` +
        `• **SSoT tekshiruvi:** Analytics bugun **${a.ssotCheck.analyticsTodayRevenue.toLocaleString()} so‘m**, POS bugun **${a.ssotCheck.posReportTodayRevenue.toLocaleString()} so‘m** (farq: ${a.ssotCheck.differenceUzs.toLocaleString()} so‘m).\n` +
        `• **Ombor:** Manfiy qoldiq **${a.inventoryChecks.negativeStockProducts}** ta | Tannarxsiz faol tovar **${a.inventoryChecks.zeroCostActiveProducts}** ta | Muddati o‘tgan partiya **${a.inventoryChecks.expiredBatchesWithQty}** ta.\n` +
        `• **POS smena:** Ochiq smenalar **${a.posShiftChecks.openShiftsCount}** ta | 24h+ ochiq **${a.posShiftChecks.staleOpenShiftsOver24h}** ta.\n` +
        (a.anomalies.length > 0
          ? `\n⚠️ **E’tibor talab holatlar:**\n` + a.anomalies.map((it: any) => `• **[${it.severity}] ${it.title}:** ${it.details}`).join('\n')
          : `\n✅ Hozircha kritik anomaliya aniqlanmadi.`),
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, toolsUsed),
      structuredData,
      suggestions: classification.suggestedFollowUps,
    };
  }

  // =========================================================================
  // 7B. SMART INVOICE PROCESSING FOLLOW-UPS
  // =========================================================================
  if (intent === 'INVOICE_PROCESSING') {
    const filter = extractedEntities.invoiceFilter || 'all';
    const res = runGuardedTool(
      'get_smart_invoice_analysis',
      { conversationId, filter },
      intent,
      toolsUsed,
      authContext,
      conversationId
    );
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const d = res!.data;

    if (!d || d.found === 0) {
      return {
        success: true,
        reply: `📄 **Smart Nakladnoy Tahlili:** Hozircha ushbu suhbatda yoki bazada yuklangan nakladnoylar topilmadi.\n\nChatdagi 📎 (fayl yuklash) tugmasi orqali **JPG, PNG, WEBP yoki ko‘p sahifali PDF** nakladnoyni yuboring — men mahsulotlarni bazaga solishtirib, kirim loyihasini tayyorlayman.`,
        toolsUsed,
        provider: 'algorithmic_engine',
        intent,
        reason: getToolSelectionReason(intent, toolsUsed),
        suggestions: ['Ombor qoldig‘i', 'Yetkazib beruvchilar'],
      };
    }

    const lines: any[] = d.lines || [];
    const invoices: any[] = d.invoices || [];
    const headerTitle =
      filter === 'new_products'
        ? '🆕 **Nakladnoydagi Yangi Mahsulotlar**'
        : filter === 'price_increased'
        ? '📈 **Tannarxi O‘zgargan Mahsulotlar (Oldingi Kirim Bilan Solishtirma)**'
        : filter === 'errors'
        ? '⚠️ **Nakladnoy Xatolari, Tafovutlar va Dublikat Tekshiruvi**'
        : filter === 'ambiguous'
        ? '🔍 **Noaniq Moslikdagi Mahsulotlar (Tanlov Talab Etiladi)**'
        : '📄 **Yuklangan Nakladnoylar Tahlili**';

    const invSummaryBullets = invoices
      .map(
        (inv) =>
          `• **${inv.invoiceNumber || inv.fileName}** (${inv.supplierName} · \`${inv.status}\`) — **${inv.totalLines} qator**, jami **${Number(inv.calculatedGrandTotal).toLocaleString()} so‘m**` +
          (inv.isDuplicate ? ` · 🔴 **DUBLIKAT:** ${inv.duplicateReason}` : '')
      )
      .join('\n');

    const lineBullets =
      lines.length > 0
        ? lines
            .slice(0, 15)
            .map((l) => {
              const prevStr = l.previousCostPrice ? `${Number(l.previousCostPrice).toLocaleString()} → ` : '';
              const diffStr =
                l.costDiffPercent !== 0 && l.previousCostPrice
                  ? ` (${l.costDiffPercent > 0 ? '+' : ''}${l.costDiffPercent}%)`
                  : '';
              const warnStr = l.validationIssues?.length > 0 ? ` — ⚠️ ${l.validationIssues[0]}` : '';
              const noteStr = l.supplierPriceVarianceNote ? ` — 💡 ${l.supplierPriceVarianceNote}` : '';
              return `• **${l.rawName}** (${l.quantity} ${l.unit}): ${prevStr}**${Number(l.newCostPrice).toLocaleString()} so‘m**${diffStr} [${l.matchStatus}]${warnStr}${noteStr}`;
            })
            .join('\n')
        : '✅ Tanlangan filtr bo‘yicha muammoli yoki qo‘shimcha qatorlar topilmadi.';

    const totalSum = invoices.reduce((s, i) => s + Number(i.calculatedGrandTotal || 0), 0);
    const totalNew = invoices.reduce((s, i) => s + Number(i.newProductsCount || 0), 0);
    const totalPriceUp = invoices.reduce((s, i) => s + Number(i.priceIncreaseCount || 0), 0);
    const totalMathErr = invoices.reduce((s, i) => s + Number(i.mathErrorsCount || 0), 0);

    return {
      success: true,
      reply: `${headerTitle}\n\n${invSummaryBullets}\n\n**Batafsil qatorlar (${lines.length} ta):**\n${lineBullets}\n\nℹ️ *Barcha tasdiqlash, tahrirlash va omborga kirim qilish pastdagi interaktiv jadval orqali amalga oshiriladi.*`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      invoices: res!.invoices,
      structuredData: {
        meta: res!.meta,
        kpis: [
          { label: 'Nakladnoylar', value: `${invoices.length} ta` },
          { label: 'Jami summa', value: `${totalSum.toLocaleString()} so‘m` },
          { label: 'Yangi mahsulot', value: `${totalNew} ta`, tone: totalNew > 0 ? 'warning' : 'neutral' },
          { label: 'Narx oshgan / Xato', value: `${totalPriceUp} / ${totalMathErr}`, tone: totalMathErr > 0 ? 'negative' : 'neutral' },
        ],
        table:
          lines.length > 0
            ? {
                title: 'Nakladnoy qatorlari tahlili',
                columns: ['Mahsulot', 'Miqdor', 'Eski tannarx', 'Yangi tannarx', 'Farq %', 'Holat'],
                rows: lines.slice(0, 12).map((l) => [
                  l.rawName,
                  `${l.quantity} ${l.unit}`,
                  l.previousCostPrice ? Number(l.previousCostPrice).toLocaleString() : '-',
                  Number(l.newCostPrice).toLocaleString(),
                  l.previousCostPrice ? `${l.costDiffPercent > 0 ? '+' : ''}${l.costDiffPercent}%` : 'Yangi',
                  l.matchStatus,
                ]),
              }
            : undefined,
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  // =========================================================================
  // 8. ACTION REQUESTS (Human-in-the-Loop Preparation!)
  // =========================================================================
  if (intent === 'ACTION_REQUEST') {
    const hint = extractedEntities.actionHint;
    let toolName = 'prepare_change_price';
    let payload: Record<string, any> = {};

    if (hint === 'CREATE_PROMO_CODE') {
      toolName = 'prepare_create_promo';
      payload = {
        code: extractedEntities.promoCode || `SAHAR${Math.floor(10 + Math.random() * 89)}`,
        discountType: extractedEntities.percentage ? 'PERCENTAGE' : 'FIXED_AMOUNT',
        discountValue: extractedEntities.percentage || extractedEntities.amount || 10,
      };
    } else if (hint === 'CHANGE_PRICE') {
      toolName = 'prepare_change_price';
      const normLower = lower.replace(/[ʻ‘’`']/g, "'");
      const isCostPrice = /(sotib olish|kelish|xarid|tannarx)/i.test(normLower);
      let query = extractedEntities.productQuery || '';
      if (!query) {
        const matched = findMatchingProductsNormalized(text);
        if (matched.length > 0) {
          query = matched[0].id;
        } else {
          const words = text
            .replace(/(\d[\d\s,._]*)/g, ' ')
            .split(/\s+/)
            .filter(
              (w) =>
                w.length > 2 &&
                !/(narx|narxi|narxini|sotib|olish|kelish|xarid|tannarx|o'zgartir|o‘zgartir|ozgartir|qil|som|so'm|so‘m|tushir|ko'tar|ko‘tar|kotar|yangila|uchun|litr|mahsulot)/i.test(
                  w
                )
            );
          query = words[0] || '';
        }
      }
      payload = isCostPrice
        ? {
            query,
            priceType: 'COST',
            newCostPrice: extractedEntities.amount || 0,
            reason: 'SAHAR AI orqali sotib olish narxi (tannarx) yangilash so‘rovi',
          }
        : {
            query,
            priceType: 'SELLING',
            newPrice: extractedEntities.amount || 0,
            reason: 'SAHAR AI orqali narx yangilash so‘rovi',
          };
    } else if (hint === 'CHANGE_ORDER_STATUS') {
      toolName = 'prepare_order_status_change';
      payload = {
        orderId: extractedEntities.orderId || '',
        targetStatus: lower.includes('yetkazildi') ? 'Yetkazib berildi' : lower.includes('bekor') ? 'Bekor qilindi' : 'Qadoqlanmoqda',
      };
    } else if (hint === 'INVENTORY_WRITEOFF') {
      toolName = 'prepare_inventory_writeoff';
      payload = {
        query: extractedEntities.productQuery || text,
        quantity: extractedEntities.amount || 1,
        reason: 'EXPIRED',
      };
    } else if (hint === 'INVENTORY_INBOUND') {
      toolName = 'prepare_inventory_inbound';
      payload = {
        query: extractedEntities.productQuery || text,
        quantity: extractedEntities.amount || 1,
      };
    } else if (hint === 'ADJUST_CASHBACK') {
      toolName = 'prepare_cashback_adjustment';
      payload = {
        query: extractedEntities.productQuery || text,
        amount: extractedEntities.amount || 0,
        reason: 'SAHAR AI orqali keshbek tuzatish',
      };
    } else if (hint === 'PREPARE_SUPPLIER_PO') {
      toolName = 'prepare_supplier_po';
      payload = {
        supplierName: extractedEntities.productQuery || '',
        items: [],
      };
    } else {
      toolName = 'prepare_create_product';
      payload = {
        name_uz: extractedEntities.productQuery || '',
        price: extractedEntities.amount || 0,
      };
    }

    const res = runGuardedTool(toolName, payload, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);

    if (res?.actionRequest) {
      return {
        success: true,
        reply: `📝 **Amal Tasdiqlash Uchun Tayyorlandi (Pending):**\n\n` +
          `• **Amal:** ${res.actionRequest.title}\n` +
          `• **Tafsilot:** ${res.actionRequest.summary}\n\n` +
          `⚠️ *Xavfsizlik qoidasi:* Ushbu o‘zgarish hali bazaga yozilmadi. Pastdagi kartadan **Tasdiqlash** tugmasini bossangizgina tranzaksiya bajariladi.`,
        toolsUsed,
        provider: 'algorithmic_engine',
        intent,
        approval: res.actionRequest,
        reason: getToolSelectionReason(intent, toolsUsed),
        suggestions: classification.suggestedFollowUps,
      };
    }

    return {
      success: true,
      reply: `⚠️ **Amal tayyorlanmadi:** ${res?.data?.error || res?.summary}\n\nIltimos, aniq mahsulot nomi/ID va miqdor/narxni yozing (masalan: *"Coca Cola narxini 14000 so‘m qil"* yoki *"BAHOR15 15% promo-kod yarat"*).`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: res?.summary,
    };
  }

  // =========================================================================
  // 8B. SELF-LEARNING KNOWLEDGE & CORRECTION INTENTS
  // =========================================================================
  if (intent === 'KNOWLEDGE_LEARNING' || intent === 'KNOWLEDGE_CORRECTION') {
    if (isCashier) {
      return attachLearningMeta({
        success: true,
        reply: '🔒 Bilimlar bazasi va biznes qoidalarini kiritish yoki tuzatish faqat Administrator va Super Admin uchun ruxsat etilgan.',
        toolsUsed: [],
        provider: 'security_guard',
        intent,
        reason: 'Bilim o‘rgatish huquqi faqat Admin/Super Admin uchun.',
      });
    }

    if (learningResult?.pendingApproval) {
      return attachLearningMeta({
        success: true,
        reply:
          `📝 **Yangi Qoida Tasdiqlash Uchun Tayyorlandi (Pending):**\n\n` +
          `• **Sarlavha:** ${learningResult.pendingApproval.title}\n` +
          `• **Mazmuni:** ${learningResult.pendingApproval.proposedContent}\n\n` +
          `⚠️ *Xavfsizlik qoidasi:* Ushbu qoida **Bilim Markazi → Kutilayotgan tasdiqlar** bo‘limida Administrator tasdig‘idan so‘ng faollashadi.`,
        toolsUsed: [],
        provider: 'algorithmic_engine',
        intent,
        reason: 'Yangi biznes qoidasi tasdiqlash navbatiga qo‘shildi.',
        suggestions: ['Bilim Markazini ochish', 'Tasdiqlash navbati'],
      });
    }

    if (learningResult?.learnedItems && learningResult.learnedItems.length > 0) {
      return attachLearningMeta({
        success: true,
        reply: `🧠 **Bilimlar Bazasiga Saqlandi:**\n\n${learningResult.replyHint || 'Yangi ma’lumot muvaffaqiyatli eslab qolindi.'}`,
        toolsUsed: [],
        provider: 'algorithmic_engine',
        intent,
        reason: learningResult.isCorrection
          ? 'Foydalanuvchi tuzatishi asosida bilim yangilandi va tarix saqlandi.'
          : 'Suhbatdan yangi biznes bilimi avtomatik ajratib olindi.',
        suggestions: classification.suggestedFollowUps,
      });
    }

    return attachLearningMeta({
      success: true,
      reply:
        'ℹ️ Ma’lumotni bilimlar bazasiga saqlash uchun aniq fakt, mahsulot nomi/narxi yoki qoidani yozing (masalan: *"Biz Coca-Cola 1.5L mahsulotini 9 000 so‘mga sotib olamiz"*).',
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
    });
  }

  if (intent === 'KNOWLEDGE_QUERY') {
    if (ragContext && (ragContext.knowledgeHits.length > 0 || ragContext.liveDbFacts.length > 0)) {
      const lines: string[] = [];
      for (const f of ragContext.liveDbFacts.slice(0, 3)) {
        lines.push(`• **Baza:** ${f.summary}`);
      }
      for (const h of ragContext.knowledgeHits.slice(0, 3)) {
        lines.push(`• **${h.item.title} (v${h.item.version}, ${h.item.verificationStatus}):** ${h.item.content}`);
      }
      return attachLearningMeta({
        success: true,
        reply: `🧠 **Bilimlar Bazasi va Tizim Javobi:**\n\n${lines.join('\n')}`,
        toolsUsed: [],
        provider: 'algorithmic_engine',
        intent,
        reason: 'Gibrid RAG bilimlar bazasi va live ma’lumotlar asosida javob berildi.',
      });
    }
  }

  // =========================================================================
  // 9. REPORT GENERATION
  // =========================================================================
  if (intent === 'REPORT_GENERATION') {
    const reportType = extractedEntities.reportType || 'KUNLIK';
    const res = runGuardedTool('generate_business_report', { reportType, period: extractedEntities.period }, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const rep = res!.reportRecord!;
    return {
      success: true,
      reply: `${rep.summaryMarkdown}\n\n📥 Hisobot **${rep.rows.length} qator** bilan yaratildi. Pastdagi tugmalar orqali **CSV**, **Excel (.xls)** yoki **Chop etish/PDF** formatida yuklab olishingiz mumkin.`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      report: {
        id: rep.id,
        reportType: rep.reportType,
        title: rep.title,
        period: rep.period,
        rowsCount: rep.rows.length,
      },
      structuredData: {
        meta: rep.meta,
        kpis: rep.kpis.map((k) => ({ label: k.label, value: String(k.value), delta: k.hint })),
        table: { title: rep.title, columns: rep.columns, rows: rep.rows.slice(0, 12) },
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  // =========================================================================
  // 10. FORECAST
  // =========================================================================
  if (intent === 'BUSINESS_FORECAST') {
    const daysAhead = extractedEntities.days || 7;
    const res = runGuardedTool('get_sales_and_demand_forecast', { daysAhead }, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const d = res!.data;
    return {
      success: true,
      reply: `🔮 **[PROGNOZ] Keyingi ${d.daysAhead} kun uchun savdo va talab bahosi:**\n\n` +
        (!d.historySufficient
          ? `⚠️ *Ma’lumot cheklovi:* Bazada faqat **${d.activeHistoryDaysCount} kunlik** faol savdo tarixi topildi (ishonchli prognoz uchun kamida 7 kun kerak).\n\n`
          : '') +
        `• **Kunlik o‘rtacha tushum:** ${d.avgDailyRevenue.toLocaleString()} so‘m (~${d.avgDailyOrders} buyurtma/kun)\n` +
        `• **Kutilayotgan ${d.daysAhead} kunlik tushum:** ~**${d.projectedRevenue.toLocaleString()} so‘m**\n\n` +
        (d.stockoutRisks.length > 0
          ? `📦 **Tugash xavfi bor tovarlar:**\n` +
            d.stockoutRisks.slice(0, 6).map((x: any) => `• **${x.name}**: qoldiq ${x.currentStock} dona (~${x.estimatedDaysLeft} kunga yetadi)`).join('\n')
          : `✅ Yaqin kunlarda tezkor tugab qolish xavfi yo‘q.`),
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      structuredData: {
        meta: res!.meta,
        kpis: [
          { label: 'Tarix kunlari', value: `${d.activeHistoryDaysCount} kun`, tone: d.historySufficient ? 'positive' : 'warning' },
          { label: 'Kunlik o‘rtacha', value: `${d.avgDailyRevenue.toLocaleString()} so‘m` },
          { label: `${d.daysAhead} kun [PROGNOZ]`, value: `${d.projectedRevenue.toLocaleString()} so‘m` },
          { label: 'Tugash xavfi', value: `${d.stockoutRisks.length} ta tovar` },
        ],
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  // =========================================================================
  // 11. FINANCIAL ANALYSIS / PROFIT / EXPENSES (Blocked for Cashiers!)
  // =========================================================================
  if (intent === 'FINANCIAL_ANALYSIS' || intent === 'EXPENSE_ANALYSIS' || intent === 'PROFIT_ANALYSIS') {
    const period = extractedEntities.period || (intent === 'PROFIT_ANALYSIS' && lower.includes('bugun') ? 'today' : 'this_month');
    const res = runGuardedTool('get_financial_summary', { period }, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const d = res!.data;
    return {
      success: true,
      reply: `💰 **SAHAR.UZ Moliyaviy Tahlil (${d.period}):**\n\n` +
        `• **Jami tushum:** ${d.revenue.toLocaleString()} so‘m\n` +
        `• **Tannarx (COGS):** ${d.cogs.toLocaleString()} so‘m\n` +
        `• **Yalpi foyda:** **${d.grossProfit.toLocaleString()} so‘m** (${d.grossMarginPercent}% marja)\n` +
        `• **Biznes xarajatlari (OPEX):** ${d.businessExpenses.toLocaleString()} so‘m\n` +
        `• **Sof biznes foydasi:** **${d.netBusinessProfit.toLocaleString()} so‘m** (${d.netProfitMarginPercent}%)\n` +
        `• **Shaxsiy/oilaviy chiqimlar (alohida):** ${d.familyExpenses.toLocaleString()} so‘m`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      structuredData: {
        meta: res!.meta,
        kpis: [
          { label: 'Tushum', value: `${d.revenue.toLocaleString()} so‘m` },
          { label: 'Yalpi foyda', value: `${d.grossProfit.toLocaleString()} so‘m`, delta: `${d.grossMarginPercent}%` },
          { label: 'Biznes OPEX', value: `${d.businessExpenses.toLocaleString()} so‘m` },
          { label: 'Sof biznes foydasi', value: `${d.netBusinessProfit.toLocaleString()} so‘m`, tone: d.netBusinessProfit >= 0 ? 'positive' : 'negative' },
        ],
        table: {
          title: 'Xarajat kategoriyalari (Top)',
          columns: ['Kategoriya', 'Soni', 'Summa (so‘m)', 'Ulush %'],
          rows: (d.topExpenseCategories || []).map((c: any) => [c.name, c.count, Math.round(c.totalAmount).toLocaleString(), `${c.percentageOfTotal}%`]),
        },
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  // =========================================================================
  // 12. POS SHIFTS & CASH REGISTER ANALYSIS
  // =========================================================================
  if (intent === 'POS_ANALYSIS') {
    const res = runGuardedTool('get_pos_shift_analytics', {}, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const d = res!.data;
    return {
      success: true,
      reply: `🖥️ **Kassa (POS) va Smenalar Holati (${d.date}):**\n\n` +
        `• **${isCashier ? 'Shaxsiy kassa savdongiz' : 'Jami realizatsiya'}:** **${d.totalRealizedRevenue.toLocaleString()} so‘m**\n` +
        `• **Offline POS cheklar:** ${d.offlineTxCount} ta (${d.offlineRevenue.toLocaleString()} so‘m)\n` +
        `• **Naqd:** ${d.paymentBreakdown.cash.toLocaleString()} so‘m | **Karta:** ${d.paymentBreakdown.card.toLocaleString()} so‘m | **Click/Payme:** ${(d.paymentBreakdown.click + d.paymentBreakdown.payme).toLocaleString()} so‘m\n` +
        `• **Ochiq smenalar:** ${d.openShiftsCount} ta | **Yopilgan:** ${d.closedShiftsCount} ta`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      structuredData: {
        meta: res!.meta,
        kpis: [
          { label: isCashier ? 'Shaxsiy savdo' : 'Jami tushum', value: `${d.totalRealizedRevenue.toLocaleString()} so‘m` },
          { label: 'Offline cheklar', value: `${d.offlineTxCount} ta` },
          { label: 'Ochiq smenalar', value: `${d.openShiftsCount} ta` },
          { label: 'Yopilgan smenalar', value: `${d.closedShiftsCount} ta` },
        ],
        table: {
          title: 'Oxirgi kassa smenalari',
          columns: ['Smena #', 'Kassir', 'Holat', 'Savdo (so‘m)', 'Farq'],
          rows: (d.recentShifts || []).slice(0, 6).map((s: any) => [s.shiftNumber, s.cashierName, s.status, s.totalSales.toLocaleString(), s.variance.toLocaleString()]),
        },
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  // =========================================================================
  // 13. SUPPLIER ANALYSIS
  // =========================================================================
  if (intent === 'SUPPLIER_ANALYSIS') {
    const res = runGuardedTool('get_supplier_analytics', {}, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const d = res!.data;
    return {
      success: true,
      reply: `🚚 **Yetkazib Beruvchilar va Kreditor Qarzlari:**\n\n` +
        `• **Jami hamkorlar:** ${d.suppliersCount} ta\n` +
        `• **Jami qarz:** **${d.totalDebtUzs.toLocaleString()} so‘m** | **Avans:** ${d.totalAdvanceUzs.toLocaleString()} so‘m\n` +
        `• **Ochiq xarid buyurtmalari (PO):** ${d.openPurchaseOrdersCount} ta\n\n` +
        (d.suppliers || []).slice(0, 6).map((s: any) => `• **${s.name}** (${s.phone || '-'}) — Qarz: **${s.currentDebt.toLocaleString()} so‘m**, Avans: ${s.advanceBalance.toLocaleString()} so‘m`).join('\n'),
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      structuredData: {
        meta: res!.meta,
        kpis: [
          { label: 'Hamkorlar', value: `${d.suppliersCount} ta` },
          { label: 'Kreditor qarzi', value: `${d.totalDebtUzs.toLocaleString()} so‘m`, tone: d.totalDebtUzs > 0 ? 'warning' : 'positive' },
          { label: 'Avans', value: `${d.totalAdvanceUzs.toLocaleString()} so‘m` },
          { label: 'Ochiq PO', value: `${d.openPurchaseOrdersCount} ta` },
        ],
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  // =========================================================================
  // 14. DAILY SALES / COMPARISON / SALES ANALYSIS
  // =========================================================================
  if (intent === 'DAILY_SALES') {
    const res = runGuardedTool('get_today_sales', {}, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const d = res!.data;

    if (isCashier) {
      return {
        success: true,
        reply: `🧾 **Sizning Bugungi Kassa Savdongiz (${d.date}):**\n\n` +
          `• **Shaxsiy tushum:** **${d.grossRevenue.toLocaleString()} so‘m**\n` +
          `• **Cheklar soni:** ${d.totalOrders} ta\n` +
          `• **O‘rtacha chek:** ${d.averageCheck.toLocaleString()} so‘m\n` +
          `💳 **Naqd:** ${d.paymentBreakdown.cash.toLocaleString()} | **Karta:** ${d.paymentBreakdown.card.toLocaleString()} | **Elektron:** ${d.paymentBreakdown.electronic.toLocaleString()} so‘m.`,
        toolsUsed,
        provider: 'algorithmic_engine',
        intent,
        structuredData: {
          meta: res!.meta,
          kpis: [
            { label: 'Shaxsiy tushum', value: `${d.grossRevenue.toLocaleString()} so‘m` },
            { label: 'Cheklar soni', value: `${d.totalOrders} ta` },
            { label: 'O‘rtacha chek', value: `${d.averageCheck.toLocaleString()} so‘m` },
          ],
        },
        reason: getToolSelectionReason(intent, toolsUsed),
        suggestions: ['Mening kassa smenam', 'Kam qolgan tovarlar'],
      };
    }

    return {
      success: true,
      reply: `📊 **Bugungi SAHAR.UZ savdo ko‘rsatkichlari (${d.date}):**\n\n` +
        `• **Yalpi tushum:** **${d.grossRevenue.toLocaleString()} so‘m**\n` +
        `• **Sof foyda:** **${d.netProfit.toLocaleString()} so‘m** (${d.profitMarginPercent}% marja)\n` +
        `• **Buyurtmalar soni:** ${d.totalOrders} ta (Yetkazildi: ${d.deliveredOrders}, Jarayonda: ${d.pendingOrders})\n` +
        `• **O‘rtacha chek:** ${d.averageCheck.toLocaleString()} so‘m\n\n` +
        `💳 **To‘lovlar:** Naqd: ${d.paymentBreakdown.cash.toLocaleString()} so‘m | Karta: ${d.paymentBreakdown.card.toLocaleString()} so‘m | Elektron: ${d.paymentBreakdown.electronic.toLocaleString()} so‘m.`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      structuredData: {
        meta: res!.meta,
        kpis: [
          { label: 'Yalpi tushum', value: `${d.grossRevenue.toLocaleString()} so‘m` },
          { label: 'Sof foyda', value: `${d.netProfit.toLocaleString()} so‘m`, delta: `${d.profitMarginPercent}%` },
          { label: 'Buyurtmalar', value: `${d.totalOrders} ta` },
          { label: 'O‘rtacha chek', value: `${d.averageCheck.toLocaleString()} so‘m` },
        ],
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  if (intent === 'SALES_COMPARISON') {
    const todayRes = runGuardedTool('get_today_sales', {}, intent, toolsUsed, authContext, conversationId);
    const yesterdayRes = runGuardedTool('get_sales_by_period', { period: 'yesterday' }, intent, toolsUsed, authContext, conversationId);
    if (todayRes?.blocked || yesterdayRes?.blocked) {
      return blockedResponse(yesterdayRes?.data?.error || todayRes?.data?.error || 'Ruxsat yo‘q', intent, isCashier);
    }
    const t = todayRes!.data;
    const y = yesterdayRes!.data;
    const diff = (t.grossRevenue || 0) - (y.grossRevenue || 0);
    const pct = (y.grossRevenue || 0) > 0 ? Math.round((diff / y.grossRevenue) * 100) : 0;

    return {
      success: true,
      reply: `📅 **Bugun va Kechagi Savdo Solishtirmasi:**\n\n` +
        `| Ko‘rsatkich | Kecha | Bugun | O‘zgarish |\n| :--- | :--- | :--- | :--- |\n` +
        `| **Tushum** | ${(y.grossRevenue || 0).toLocaleString()} so‘m | ${(t.grossRevenue || 0).toLocaleString()} so‘m | **${diff >= 0 ? '+' : ''}${diff.toLocaleString()} so‘m (${pct >= 0 ? '+' : ''}${pct}%)** |\n` +
        `| **Buyurtmalar** | ${y.totalOrders || 0} ta | ${t.totalOrders || 0} ta | ${(t.totalOrders || 0) - (y.totalOrders || 0)} ta |`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  if (intent === 'SALES_ANALYSIS') {
    const period = extractedEntities.period && extractedEntities.period !== 'today' ? extractedEntities.period : '7d';
    const weekRes = runGuardedTool('get_sales_by_period', { period }, intent, toolsUsed, authContext, conversationId);
    if (weekRes?.blocked) return blockedResponse(weekRes.data?.error || weekRes.summary, intent, isCashier);
    const w = weekRes!.data;
    return {
      success: true,
      reply: `📊 **${w.period} Savdo Tahlili:**\n\n` +
        `• **Yalpi tushum:** **${w.grossRevenue.toLocaleString()} so‘m** (${w.grossRevenueTrend === 'up' ? '+' : ''}${w.grossRevenueChangePercent}%)\n` +
        `• **Sof foyda:** **${w.netProfit.toLocaleString()} so‘m** (${w.profitMarginPercent}% marja)\n` +
        `• **Jami buyurtmalar:** ${w.totalOrders} ta (O‘rtacha chek: ${w.averageCheck.toLocaleString()} so‘m)`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      structuredData: {
        meta: weekRes!.meta,
        kpis: [
          { label: 'Tushum', value: `${w.grossRevenue.toLocaleString()} so‘m`, delta: `${w.grossRevenueChangePercent}%` },
          { label: 'Sof foyda', value: `${w.netProfit.toLocaleString()} so‘m`, delta: `${w.profitMarginPercent}%` },
          { label: 'Buyurtmalar', value: `${w.totalOrders} ta` },
          { label: 'O‘rtacha chek', value: `${w.averageCheck.toLocaleString()} so‘m` },
        ],
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  // =========================================================================
  // 15. LOW STOCK & INVENTORY
  // =========================================================================
  if (intent === 'LOW_STOCK' || intent === 'OUT_OF_STOCK') {
    const res = runGuardedTool('get_low_stock_products', { threshold: 5 }, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const items = res!.data.items || [];
    return {
      success: true,
      reply: `⚠️ **Omborda Kam Qolgan Mahsulotlar (${res!.data.totalLowStockFound} ta):**\n\n` +
        (items.length > 0
          ? items.slice(0, 8).map((p: any) => `• **${p.name}**: qoldiq **${p.stockQuantity} ${p.unit}** [${p.status}] — ${p.price.toLocaleString()} so‘m`).join('\n')
          : '✅ Hozircha kritik kam qolgan tovarlar yo‘q.'),
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      structuredData: {
        meta: res!.meta,
        table: {
          title: 'Kam qolgan tovarlar',
          columns: ['Mahsulot', 'Qoldiq', 'Holat', 'Narx'],
          rows: items.slice(0, 10).map((p: any) => [p.name, `${p.stockQuantity} ${p.unit}`, p.status, `${p.price.toLocaleString()} so‘m`]),
        },
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  if (intent === 'INVENTORY_ANALYSIS') {
    const sumRes = runGuardedTool('get_inventory_summary', {}, intent, toolsUsed, authContext, conversationId);
    const expRes = runGuardedTool('get_inventory_movements_and_expiry', { daysToExpire: 14 }, intent, toolsUsed, authContext, conversationId);
    if (sumRes?.blocked) return blockedResponse(sumRes.data?.error || sumRes.summary, intent, isCashier);
    const d = sumRes!.data;
    const e = expRes?.data;
    return {
      success: true,
      reply: `🏭 **Ombor Zaxirasi va Partiyalar Holati:**\n\n` +
        `• **Jami tovar birligi:** ${d.totalStockItems.toLocaleString()} dona (Kam: ${d.lowStockCount}, Tugagan: ${d.outOfStockCount})\n` +
        (d.totalInventoryValueRetail !== undefined
          ? `• **Sotuv qiymati:** ${d.totalInventoryValueRetail.toLocaleString()} so‘m | **Tannarx:** ${d.totalInventoryValueCost.toLocaleString()} so‘m\n`
          : '') +
        (e ? `• **Muddati o‘tgan partiyalar:** ${e.expiredBatchesCount} ta | **14 kunda tugaydigan:** ${e.expiringSoonCount} ta` : ''),
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  // =========================================================================
  // 16. TOP SELLING & PRODUCT ANALYSIS
  // =========================================================================
  if (intent === 'TOP_SELLING_PRODUCTS') {
    const res = runGuardedTool('get_top_selling_products', { limit: 5 }, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const items = res!.data.products || [];
    return {
      success: true,
      reply: `🏆 **Eng Ko‘p Sotilgan Mahsulotlar:**\n\n` +
        items.map((p: any) => `**${p.rank}. ${p.name}** — **${p.unitsSold} dona** (${p.revenue.toLocaleString()} so‘m, qoldiq: ${p.currentStock})`).join('\n'),
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      structuredData: {
        meta: res!.meta,
        table: {
          title: 'Top mahsulotlar',
          columns: ['#', 'Mahsulot', 'Sotildi', 'Tushum', 'Qoldiq'],
          rows: items.map((p: any) => [p.rank, p.name, p.unitsSold, `${p.revenue.toLocaleString()} so‘m`, p.currentStock]),
        },
      },
      reason: getToolSelectionReason(intent, toolsUsed),
      suggestions: classification.suggestedFollowUps,
    };
  }

  if (intent === 'PRODUCT_ANALYSIS') {
    if (lower.includes('kategoriya')) {
      const res = runGuardedTool('get_category_statistics', {}, intent, toolsUsed, authContext, conversationId);
      if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
      return attachLearningMeta({
        success: true,
        reply: res!.summary,
        toolsUsed,
        provider: 'algorithmic_engine',
        intent,
        reason: getToolSelectionReason(intent, toolsUsed),
      });
    }
    const matched = findMatchingProductsNormalized(text);
    const cleanedQuery = text
      .replace(/(sotib olish|kelish|xarid|tannarx|tannarxi|narxi|qancha|necha|shtrix-kod|mahsulot|haqida|litr|\?)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const query = extractedEntities.productQuery || matched[0]?.name_uz || cleanedQuery || text;
    const res = runGuardedTool('get_product_info', { query }, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);

    let extraKbNote = '';
    if (!isCashier && res?.data?.items?.[0]) {
      const topItem = res.data.items[0];
      const costHit = ragContext?.knowledgeHits.find(
        (h) => h.item.knowledgeKey === `COST_PRICE:${topItem.id}`
      );
      if (costHit) {
        extraKbNote = `\n\n🧠 **O‘rganilgan bilim (v${costHit.item.version}):** ${costHit.item.content}`;
      }
    }

    return attachLearningMeta({
      success: true,
      reply: `📦 **Mahsulot Ma’lumoti:**\n\n${res!.summary}${extraKbNote}`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, toolsUsed),
    });
  }

  // =========================================================================
  // 17. CUSTOMERS & CASHBACK & ORDERS & COURIERS
  // =========================================================================
  if (intent === 'CASHBACK_ANALYSIS') {
    const res = runGuardedTool('get_cashback_statistics', {}, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const d = res!.data;
    const cbRule = db.getAiKnowledgeItemByKey('CASHBACK_RULE:DEFAULT');
    const cbSettings = db.getCashbackSettings();
    const activePercent =
      cbRule?.structuredData?.percent !== undefined
        ? Number(cbRule.structuredData.percent)
        : cbSettings?.defaultEarnPercent ?? 1.5;
    return attachLearningMeta({
      success: true,
      reply:
        `🎁 **Keshbek va Sodiqlik Tahlili:**\n\n` +
        `• **Standart keshbek foizi:** **${activePercent}%**` +
        (cbRule ? ` *(v${cbRule.version}, ${cbRule.verificationStatus})*` : '') +
        `\n• **Mijozlardagi jami faol balans:** **${d.totalCashbackInCirculation.toLocaleString()} so‘m**` +
        `\n• **Keshbekka ega mijozlar:** ${d.usersWithActiveCashback} ta` +
        `\n• **Jami keshbek operatsiyalari:** ${d.totalTransactionsCount} ta`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, toolsUsed),
    });
  }

  if (intent === 'CUSTOMER_ANALYSIS') {
    const res = runGuardedTool('get_customer_statistics', {}, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const d = res!.data;
    return {
      success: true,
      reply: `👥 **Mijozlar Bazasi:**\n\n• **Ro‘yxatdan o‘tgan:** ${d.totalRegistered} ta\n• **Faol xaridorlar:** ${d.activeCustomersWithOrders} ta | **Takroriy xarid foizi:** ${d.repeatCustomerRatePercent}%`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, toolsUsed),
    };
  }

  if (intent === 'ORDER_LOOKUP') {
    const query = extractedEntities.orderId || text;
    const res = runGuardedTool('get_order_status', { query }, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    if (!res?.data || res.data.found === 0) {
      return {
        success: true,
        reply: `🔍 "${query}" bo‘yicha buyurtma topilmadi.`,
        toolsUsed,
        provider: 'algorithmic_engine',
        intent,
        reason: getToolSelectionReason(intent, toolsUsed),
      };
    }
    const o = res.data.orders[0];
    return {
      success: true,
      reply: `📦 **Buyurtma #${o.orderNumber}:** Status **${o.status}** | Jami **${o.total.toLocaleString()} so‘m** | Manzil: ${o.deliveryAddress}.`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, toolsUsed),
    };
  }

  if (intent === 'ORDER_ANALYSIS') {
    const res = runGuardedTool('get_orders_summary', { period: extractedEntities.period || '30d' }, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    return {
      success: true,
      reply: `📦 **Buyurtmalar Statistikasi:**\n\n${res!.summary}`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, toolsUsed),
    };
  }

  if (intent === 'COURIER_ANALYSIS') {
    const res = runGuardedTool('get_courier_assignments', {}, intent, toolsUsed, authContext, conversationId);
    if (res?.blocked) return blockedResponse(res.data?.error || res.summary, intent, isCashier);
    const d = res!.data;
    return {
      success: true,
      reply: `🛵 **Kuryerlar Holati:** ${d.totalCouriers} ta kuryer (${d.onlineCouriers} onlayn), faol buyurtmalar: ${d.totalActiveDeliveringOrders} ta.`,
      toolsUsed,
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, toolsUsed),
    };
  }

  // =========================================================================
  // 18. CASUAL & GENERAL FALLBACK
  // =========================================================================
  if (intent === 'CASUAL_CONVERSATION') {
    return {
      success: true,
      reply: `Assalomu alaykum! Men **SAHAR AI** — sizning biznes va operatsion yordamchingizman.\n\nBugun sizga qanday yordam beray?`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
      reason: getToolSelectionReason(intent, []),
      suggestions: isCashier
        ? ['Mening bugungi kassa smenam', 'Omborda kam qolgan tovarlar']
        : ['Bugungi savdo qancha?', 'Moliyaviy tahlil', 'Tizim auditi', 'Kunlik hisobot yaratish'],
    };
  }

  if (ragContext && (ragContext.knowledgeHits.length > 0 || ragContext.memoryHits.length > 0)) {
    const topHits = ragContext.knowledgeHits.slice(0, 3);
    const memHits = ragContext.memoryHits.slice(0, 2);
    const lines = [
      ...topHits.map((h) => `• **${h.item.title} (v${h.item.version}, ${h.item.verificationStatus}):** ${h.item.content}`),
      ...memHits.map((m) => `• **Xotira (${m.memory.subject}):** ${m.memory.factText}`),
    ];
    return attachLearningMeta({
      success: true,
      reply: `🧠 **SAHAR AI Bilimlar Bazasidan Javob:**\n\n${lines.join('\n')}`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent: 'GENERAL_QUESTION',
      reason: 'Bilimlar bazasi va doimiy xotira asosida javob berildi.',
      suggestions: isCashier
        ? ['Mening bugungi kassa smenam', 'Omborda kam qolgan tovarlar']
        : ['Bugungi savdoni ko‘rish', 'Moliyaviy tahlil', 'Bilim Markazi'],
    });
  }

  try {
    db.recordAiUnansweredQuery(text, 'GENERAL_QUESTION', authContext?.userRole || 'admin');
  } catch {}

  return attachLearningMeta({
    success: true,
    reply: `Assalomu alaykum! **SAHAR AI** biznes tahlillari, moliya, ombor, kassa, hisobotlar va boshqaruv amallarini bajarishga tayyor. Aniq savolingizni yozing.`,
    toolsUsed: [],
    provider: 'algorithmic_engine',
    intent: 'GENERAL_QUESTION',
    reason: getToolSelectionReason('GENERAL_QUESTION', []),
    suggestions: isCashier
      ? ['Mening bugungi kassa smenam', 'Omborda kam qolgan tovarlar']
      : ['Bugungi savdoni ko‘rish', 'Moliyaviy tahlil', 'Tizim auditi'],
  });
}
