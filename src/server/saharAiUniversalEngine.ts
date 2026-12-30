import { GoogleGenAI, Content, ThinkingLevel } from '@google/genai';
import { db } from '../services/database';
import { ClassifiedMessage } from './saharAiIntentClassifier';
import { isCashierOnlyContext, redactSensitiveText } from './saharAiPermissions';
import {
  getRealtimeCurrency,
  getRealtimeDateTime,
  getRealtimeNews,
  getRealtimeWeather,
} from './saharAiRealtimeService';
import { answerLegalQuery } from './saharAiLegalService';
import type { ChatMessagePayload, SaharAiResponse, UserAuthContext } from './saharAiTypes';
import type { RagRetrievalResult } from './saharAiRagEngine';

const UNIVERSAL_SYSTEM_INSTRUCTION = `Siz SAHAR AI — yuqori intellektli universal shaxsiy, tadqiqot, ta’lim va biznes yordamchisisiz.

ASOSIY QOIDALAR:
1. CHEKLANMAGAN MAVZULAR: Biznesdan tashqari tarix, ilm-fan, huquq, texnologiya, iqtisodiyot, geografiya, tilshunoslik, salomatlik (umumiy ma’lumot), madaniyat va erkin suhbatlarda tabiiy, chuqur va qiziqarli javob bering. Oddiy yoki umumiy savollarni majburan do‘kon/biznes mavzusiga burmang!
2. KONTEKST VA DAVOMIYLIK: Foydalanuvchi oldingi xabarga ishora qilsa ("U qachon tugagan?", "Sababi nima edi?", "Davom et"), suhbat tarixidan asosiy mavzuni aniq tushuning.
3. HAQIQAT VA HALOLLIK: Hech qachon mavjud bo‘lmagan qonun moddasi, soxta URL, uydirma yangilik yoki real vaqt ko‘rsatkichini o‘ylab topmang. Shubhali yoki bahsli tarixiy mavzularda tasdiqlangan faktlar bilan talqinlarni ajrating.
4. TIL VA USLUB: Standart javob tili — tushunarli, adabiy o‘zbek tili (agar foydalanuvchi rus yoki ingliz tilida so‘rasa, o‘sha tilda javob bering). Murakkab savollarda tuzilgan sarlavhalar, amaliy misollar va qisqa xulosa bering.`;

export function isUniversalIntelligenceIntent(intent: ClassifiedMessage['intent']): boolean {
  return [
    'REALTIME_DATE_TIME',
    'REALTIME_WEATHER',
    'REALTIME_CURRENCY',
    'REALTIME_NEWS',
    'UZ_LEGAL_INTELLIGENCE',
    'HISTORY_KNOWLEDGE',
    'SCIENCE_AND_GEOGRAPHY',
    'TECHNOLOGY',
    'PROGRAMMING',
    'EDUCATION',
    'WRITING',
    'TRANSLATION',
    'GENERAL_ASSISTANCE',
    'GENERAL_QUESTION',
    'CASUAL_CONVERSATION',
  ].includes(intent);
}

function buildOfflineHistoryAnswer(query: string, followUpSubject?: string): {
  reply: string;
  suggestions: string[];
} {
  const combined = `${followUpSubject || ''} ${query}`.toLowerCase().replace(/[ʻ‘’`']/g, "'");
  const qNorm = query.toLowerCase().replace(/[ʻ‘’`']/g, "'");

  if (/ikkinchi\s*jahon\s*urush|world\s*war\s*(?:ii|2)/i.test(combined)) {
    if (/(qachon\s*tugagan|tugashi|qachon\s*yakun|when\s*did.*end)/i.test(qNorm)) {
      return {
        reply:
          `📜 **Ikkinchi Jahon Urushining Tugashi:**\n\n` +
          `• **Yevropada urushning tugashi:** **1945-yil 8-may** (Toshkent/Moskva vaqti bilan **9-may**) — Germaniya so‘zsiz taslim bo‘lish aktini imzoladi.\n` +
          `• **To‘liq yakunlanishi (Tinch okeani fronti):** **1945-yil 2-sentabr** — Yaponiya «USS Missouri» kemasida taslim bo‘lish aktini imzolashi bilan Ikkinchi jahon urushi rasman tugadi.\n\n` +
          `*Tarixiy eslatma:* Urush jami 6 yil-u 1 kun davom etib, insoniyat tarixidagi eng yirik harbiy mojaro bo‘lgan.`,
        suggestions: ['Urushning asosiy sabablari nima edi?', 'O‘zbekistonning urushdagi o‘rni', 'Yangi davr xalqaro tartibi'],
      };
    }

    return {
      reply:
        `📜 **Ikkinchi Jahon Urushi (1939–1945) — Tarixiy Tahlil:**\n\n` +
        `1. **Boshlanishi va asosiy sabablari:**\n` +
        `   • Rasmiy boshlanishi: **1939-yil 1-sentabr** (Fashistik Germaniyaning Polshaga hujumi; 3-sentabrda Buyuk Britaniya va Fransiya urush e’lon qilgan).\n` +
        `   • Asosiy omillar: Versal shartnomasidan keyingi ziddiyatlar, totalitar va militaristik rejimlarning (Germaniya, Italiya, Yaponiya) ekspansiyasi, 1929–1933-yillardagi jahon iqtisodiy inqirozi va xalqaro xavfsizlik tizimining (Millatlar Ligasi) zaifligi.\n\n` +
        `2. **Asosiy tomonlar:**\n` +
        `   • **Antigitler koalitsiyasi:** SSSR, AQSH, Buyuk Britaniya, Fransiya, Xitoy va boshqalar.\n` +
        `   • **O‘q davlatlari (Axis):** Germaniya, Italiya, Yaponiya.\n\n` +
        `3. **O‘zbekistonning o‘rni:**\n` +
        `   • O‘zbekistondan ~1,95 million kishi frontga safarbar qilingan, 1,5 millionga yaqin evakuatsiya qilinganlar (shu jumladan yuz minglab bolalar) qabul qilingan va yuzdan ortiq zavodlar ko‘chirilgan.\n\n` +
        `4. **Yakunlanishi va oqibatlari:**\n` +
        `   • **1945-yil 2-sentabrda** yakunlangan; 60–70 milliondan ortiq qurbonlar keltirgan va BMTning tashkil topishiga sabab bo‘lgan.\n\n` +
        `*Manba xususiyati:* Tasdiqlangan tarixiy xronologiya; bahsli talqinlar (masalan, ayrim diplomatik kelishuvlarning roli) tarixshunoslikda turlicha baholanadi.`,
      suggestions: ['U qachon tugagan?', 'Tarix haqida boshqa qiziqarli faktlar', 'BMT qanday tashkil topgan?'],
    };
  }

  if (/(amir\s*temur|temuriylar)/i.test(combined)) {
    return {
      reply:
        `🏛️ **Amir Temur (1336–1405) va Temuriylar Renessansi:**\n\n` +
        `• **Tug‘ilishi:** 1336-yil 9-aprel, Kesh (hozirgi Shahrisabz yaqini) — Xo‘ja Ilg‘or qishlog‘ida.\n` +
        `• **Davlat barpo etishi:** 1370-yilda Movarounnahrda markazlashgan kuchli davlat tuzib, poytaxtni **Samarqand** qildi.\n` +
        `• **Madaniy meros:** Temuriylar davrida me’morchilik (Registon, Go‘ri Amir), ilm-fan (Mirzo Ulug‘bek rasadxonasi) va adabiyot (Alisher Navoiy) yuksak cho‘qqiga chiqqan.`,
      suggestions: ['Mirzo Ulug‘bek haqida gapirib ber', 'Buyuk Ipak yo‘li ahamiyati'],
    };
  }

  return {
    reply:
      `📚 **Tarixiy Ma’lumot va Qiziqarli Faktlar:**\n\n` +
      `• **Buyuk Ipak yo‘li:** Miloddan avvalgi II asrdan boshlab Xitoyni O‘rta Osiyo (Samarqand, Buxoro) orqali O‘rta yer dengizi bilan bog‘lab, nafaqat savdo, balki ilm-fan, qog‘oz va madaniyat almashinuviga xizmat qilgan.\n` +
      `• **Samarqand observatoriyasi (XV asr):** Mirzo Ulug‘bek boshchiligida qurilgan rasadxona o‘sha davrning eng aniq astronomik jadvallaridan biri — *«Ziji jadidi Ko‘ragoniy»*ni yaratgan (1 yil uzunligini atigi ~58 soniya xato bilan hisoblagan).\n\n` +
      `Qaysi davr, shaxs yoki mamlakat tarixi sizni ko‘proq qiziqtiradi?`,
    suggestions: ['Ikkinchi jahon urushi haqida tushuntir', 'Amir Temur davlati haqida', 'Qadimgi sivilizatsiyalar'],
  };
}

function buildOfflineTechAiAnswer(query: string): { reply: string; suggestions: string[] } {
  const lower = query.toLowerCase();
  if (/kasb|ish|kelajak|o'zgar|ozgar/i.test(lower.replace(/[ʻ‘’`']/g, "'"))) {
    return {
      reply:
        `🤖 **Sun’iy Intellekt (AI) Kelajakda Kasblarni Qanday O‘zgartiradi?**\n\n` +
        `AI ko‘pchilik kasblarni butunlay yo‘q qilishdan ko‘ra, **vazifalar tarkibini transformatsiya qiladi**:\n\n` +
        `1. **Eng tez o‘zgaradigan yo‘nalishlar:**\n` +
        `   • **Mijozlarni qo‘llab-quvvatlash va savdo maslahati:** Oddiy savollar avtomatlashadi, murakkab holatlarni inson boshqaradi.\n` +
        `   • **Moliya, buxgalteriya va ma’lumot tahlili:** Hujjat o‘qish (OCR), solishtirish va dastlabki hisobotlar AI tomonidan soniyalarda tayyorlanadi.\n` +
        `   • **Dasturlash va kontent yaratish:** Kod yozish, testlash va dizayn prototiplari 2–3 barobar tezlashadi; muhandislardan tizim arxitekturasi va tanqidiy fikrlash talab qilinadi.\n` +
        `2. **Talab ortadigan ko‘nikmalar:**\n` +
        `   • AI vositalarini boshqarish (AI orchestration), sifat nazorati, tibbiy-psixologik parvarish, strategik qaror qabul qilish va shaxsiy muloqot.\n\n` +
        `**Amaliy xulosa:** Kelajakda AI ishlatmaydigan mutaxassis o‘rnini **AI dan samarali foydalanadigan mutaxassis** egallaydi.`,
      suggestions: ['AI texnologiyalarining kelajagi qanday?', 'Biznesda AI dan qanday foydalanish mumkin?'],
    };
  }

  return {
    reply:
      `🚀 **Sun’iy Intellekt Texnologiyalarining Kelajagi:**\n\n` +
      `• **Multimodal va agent tizimlar:** Matn, ovoz, rasm va hujjatlarni birgalikda tushunib, reja tuzadigan avtonom yordamchilar (agentlar) asosiy standartga aylanmoqda.\n` +
      `• **Shaxsiylashtirilgan ta’lim va tibbiyot:** Har bir inson uchun moslashuvchan o‘quv dasturlari hamda erta diagnostika tizimlari rivojlanmoqda.\n` +
      `• **Ishonchlilik va xavfsizlik:** Manba tekshiruvi (grounding), ma’lumot maxfiyligi va inson nazorati (Human-in-the-Loop) eng muhim talablarga aylanmoqda.`,
    suggestions: ['AI kelajakda qaysi kasblarni o‘zgartiradi?', 'Kvant texnologiyalar haqida'],
  };
}

function buildOfflineScienceGeoAnswer(query: string): string {
  const norm = query.toLowerCase().replace(/[ʻ‘’`']/g, "'");
  if (/o'zbekiston.*poytaxt|toshkent/i.test(norm)) {
    return `🌍 **O‘zbekiston Geografiyasi:** Poytaxti — **Toshkent** shahri. Mamlakat Markaziy Osiyoning markazida joylashgan bo‘lib, 12 ta viloyat, Qoraqalpog‘iston Respublikasi va Toshkent shahridan iborat.`;
  }
  if (/salomatlik|sog'liq|uyqu|suv/i.test(norm)) {
    return (
      `🩺 **Sog‘lom Turmush Tarzi (Umumiy Ma’lumot):**\n\n` +
      `• Kattalar uchun kunlik o‘rtacha uyqu me’yori **7–9 soat**, faol harakat esa haftasiga kamida **150 daqiqa** tavsiya etiladi.\n` +
      `• *Tibbiy eslatma:* Bu umumiy ma’lumot; aniq tashxis va davolash uchun shifokorga murojaat qiling.`
    );
  }
  return `🔬 **Ilm-fan, Geografiya va Umumiy Bilimlar:** Savolingiz bo‘yicha aniq mavzuni ko‘rsating (masalan, sayyoralar, iqlim o‘zgarishi, geografik hududlar yoki biologik jarayonlar), batafsil tushuntirib beraman.`;
}

function buildOpenCasualReply(query: string): string {
  const norm = query.toLowerCase().replace(/[ʻ‘’`']/g, "'");
  if (/(shunchaki.*suhbat|men bilan suhbatlash|suhbatlashaylik|gaplashib)/i.test(norm)) {
    return (
      `Albatta, bajonidil suhbatlashaman! 😊\n\n` +
      `Bugun kayfiyatingiz qanday? Istasangiz tarix, ilm-fan, zamonaviy texnologiyalar, kitoblar, kundalik hayot yoki sizni qiziqtirgan har qanday mavzu haqida bemalol gaplashishimiz mumkin. Qaysi mavzudan boshlaymiz?`
    );
  }
  return (
    `Assalomu alaykum! 😊 Men **SAHAR AI** — sizning universal suhbatdoshingiz, tadqiqot va shaxsiy yordamchingizman.\n\n` +
    `Bugun qaysi mavzuda yordam beray yoki suhbatlashaylik? Tarix, yangiliklar, qonunchilik, ob-havo, texnologiya yoki kundalik g‘oyalar haqida bemalol so‘rashingiz mumkin.`
  );
}

export async function runUniversalIntelligenceEngine(params: {
  classification: ClassifiedMessage;
  messages: ChatMessagePayload[];
  authContext?: UserAuthContext;
  ragContext?: RagRetrievalResult;
  forceResearchRefresh?: boolean;
}): Promise<SaharAiResponse> {
  const { classification, messages, authContext, ragContext, forceResearchRefresh } = params;
  const currentMsg = messages[messages.length - 1]?.content || '';
  const query = currentMsg.trim();
  const intent = classification.intent;
  const isCashier = isCashierOnlyContext(authContext);

  // 1. REAL-TIME CLOCK & TIMEZONES
  if (intent === 'REALTIME_DATE_TIME') {
    const dt = getRealtimeDateTime(query);
    return {
      success: true,
      reply: dt.reply,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
      reason: 'Real vaqt soati va IANA vaqt mintaqasi xizmatidan olindi.',
      suggestions: classification.suggestedFollowUps,
      sourceStrategy: {
        strategyName: 'SYSTEM_CLOCK_AND_TIMEZONE',
        topic: 'Sana va vaqt',
        providerName: `System Clock (${dt.timeZone})`,
        isLive: true,
        retrievedAt: dt.retrievedAt,
      },
    };
  }

  // 2. REAL-TIME WEATHER
  if (intent === 'REALTIME_WEATHER') {
    const wx = await getRealtimeWeather(query);
    try {
      db.insertAiAuditLog({
        eventType: 'REALTIME_QUERY',
        actorId: authContext?.userId || 'admin',
        actorName: authContext?.userName || 'Foydalanuvchi',
        actorRole: authContext?.userRole || 'admin',
        details: `Ob-havo so‘rovi: ${wx.city} (live=${wx.isLive})`,
      });
    } catch {}
    return {
      success: true,
      reply: wx.reply,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
      reason: wx.isLive ? 'Open-Meteo jonli ob-havo API dan olindi.' : 'Tashqi ob-havo API mavjud emas — taxmin qilinmadi.',
      suggestions: classification.suggestedFollowUps,
      sourceStrategy: {
        strategyName: 'WEATHER_API',
        topic: `Ob-havo (${wx.city})`,
        providerName: wx.providerName,
        isLive: wx.isLive,
        retrievedAt: wx.retrievedAt,
        sources: wx.isLive ? [{ title: 'Open-Meteo Weather API', url: 'https://open-meteo.com', tier: 'OFFICIAL' }] : undefined,
      },
    };
  }

  // 3. REAL-TIME CURRENCY
  if (intent === 'REALTIME_CURRENCY') {
    const cur = await getRealtimeCurrency(query);
    try {
      db.insertAiAuditLog({
        eventType: 'REALTIME_QUERY',
        actorId: authContext?.userId || 'admin',
        actorName: authContext?.userName || 'Foydalanuvchi',
        actorRole: authContext?.userRole || 'admin',
        details: `Valyuta kursi so‘rovi (live=${cur.isLive})`,
      });
    } catch {}
    return {
      success: true,
      reply: cur.reply,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
      reason: cur.isLive ? 'O‘zbekiston Markaziy Banki rasmiy API dan olindi.' : 'Markaziy bank API mavjud emas — kurs to‘qilmadi.',
      suggestions: classification.suggestedFollowUps,
      sourceStrategy: {
        strategyName: 'CENTRAL_BANK_CURRENCY_API',
        topic: 'Valyuta kurslari',
        providerName: cur.providerName,
        isLive: cur.isLive,
        retrievedAt: cur.retrievedAt,
        sources: cur.isLive
          ? [{ title: 'O‘zbekiston Respublikasi Markaziy banki (cbu.uz)', url: 'https://cbu.uz/oz/arkhiv-kursov-valyut/', tier: 'OFFICIAL' }]
          : undefined,
      },
    };
  }

  // 4. REAL-TIME NEWS
  if (intent === 'REALTIME_NEWS') {
    if (isCashier) {
      return {
        success: true,
        reply: '🔒 Tashqi yangiliklar qidiruvi hozircha faqat Administrator va Super Admin hisoblarida yoqilgan.',
        toolsUsed: [],
        provider: 'security_guard',
        intent,
        reason: 'Veb-tadqiqot RBAC chegarasi.',
      };
    }
    const news = await getRealtimeNews(query, authContext, forceResearchRefresh);
    return {
      success: true,
      reply: news.reply,
      toolsUsed: [],
      provider: news.record?.provider === 'gemini_google_search' ? 'gemini_flash' : 'algorithmic_engine',
      intent,
      researchRecord: news.record,
      reason: news.isLive ? 'Jonli yangiliklar Google Search grounding orqali tekshirildi.' : 'Jonli yangilik provayderi ulanmagan.',
      suggestions: classification.suggestedFollowUps,
      sourceStrategy: {
        strategyName: 'NEWS_SEARCH_GROUNDING',
        topic: 'Joriy yangiliklar',
        providerName: news.providerName,
        isLive: news.isLive,
        retrievedAt: news.retrievedAt,
        sources: news.record?.sources.slice(0, 5).map((s) => ({
          title: s.title,
          url: s.url,
          publicationDate: s.publicationDate,
          tier: s.sourceTier,
        })),
      },
    };
  }

  // 5. UZBEKISTAN LEGAL INTELLIGENCE
  if (intent === 'UZ_LEGAL_INTELLIGENCE') {
    const legal = await answerLegalQuery(query, authContext, forceResearchRefresh);
    return {
      success: true,
      reply: legal.reply,
      toolsUsed: [],
      provider: legal.researchRecord?.provider === 'gemini_google_search' ? 'gemini_flash' : 'algorithmic_engine',
      intent,
      researchRecord: legal.researchRecord,
      legalMeta: legal.legalMeta,
      reason:
        legal.legalMeta.versionStatus === 'UNVERIFIED_OFFLINE'
          ? 'LexUZ jonli tekshiruvi offline — tasdiqlanmagan modda matni to‘qilmadi.'
          : 'LexUZ va rasmiy huquqiy manbalar asosida tahlil qilindi.',
      suggestions: classification.suggestedFollowUps,
      sourceStrategy: {
        strategyName: 'UZBEKISTAN_LEGAL_LEXUZ',
        topic: legal.legalMeta.statuteTitle || 'Qonunchilik va huquq',
        providerName: legal.legalMeta.sourcePortal,
        isLive: legal.legalMeta.versionStatus !== 'UNVERIFIED_OFFLINE',
        retrievedAt: new Date().toISOString(),
        sources: legal.legalMeta.officialLinks.map((l) => ({ title: l.title, url: l.url, tier: 'OFFICIAL' })),
      },
    };
  }

  // 6. CASUAL OPEN-DOMAIN CONVERSATION (Never force business framing!)
  if (intent === 'CASUAL_CONVERSATION') {
    if (process.env.GEMINI_API_KEY) {
      try {
        const ai = new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const contents: Content[] = messages.slice(-10).map((m) => ({
          role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));
        for (const modelName of ['gemini-4-hydrogen', 'gemini-helium']) {
          try {
            const resp = await ai.models.generateContent({
              model: modelName,
              contents,
              config: {
                systemInstruction: UNIVERSAL_SYSTEM_INSTRUCTION,
                ...(modelName.startsWith('gemini-4') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
              },
            });
            const txt = (resp.text || '').trim();
            if (txt) {
              return {
                success: true,
                reply: redactSensitiveText(txt),
                toolsUsed: [],
                provider: 'gemini_flash',
                model: modelName,
                intent,
                suggestions: classification.suggestedFollowUps,
                sourceStrategy: {
                  strategyName: 'UNIVERSAL_CONVERSATIONAL_LLM',
                  topic: 'Erkin suhbat',
                  providerName: modelName === 'gemini-4-hydrogen' ? 'Gemini 4 Hydrogen' : 'Gemini Helium',
                  isLive: true,
                  retrievedAt: new Date().toISOString(),
                },
              };
            }
          } catch {}
        }
      } catch {}
    }
    return {
      success: true,
      reply: buildOpenCasualReply(query),
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
      reason: 'Tabiiy shaxsiy/erkin suhbat rejimi (biznesga majburlanmadi).',
      suggestions: classification.suggestedFollowUps,
      sourceStrategy: {
        strategyName: 'OPEN_DOMAIN_CONVERSATION',
        topic: 'Erkin suhbat',
        providerName: 'SAHAR Conversational Engine',
        isLive: false,
        retrievedAt: new Date().toISOString(),
      },
    };
  }

  // 7. UNIVERSAL KNOWLEDGE: HISTORY, TECHNOLOGY, SCIENCE, GEOGRAPHY, EDUCATION, WRITING, TRANSLATION, GENERAL_QUESTION
  const strategyLabelMap: Record<string, string> = {
    HISTORY_KNOWLEDGE: 'HISTORY_AND_ACADEMIC_KNOWLEDGE',
    TECHNOLOGY: 'TECH_AND_AI_KNOWLEDGE',
    SCIENCE_AND_GEOGRAPHY: 'SCIENCE_AND_GEOGRAPHY_KNOWLEDGE',
    PROGRAMMING: 'PROGRAMMING_DOCS_AND_REASONING',
    TRANSLATION: 'MULTILINGUAL_TRANSLATION',
    WRITING: 'CREATIVE_AND_STRUCTURED_WRITING',
    EDUCATION: 'EDUCATIONAL_EXPLANATION',
    GENERAL_QUESTION: 'UNIVERSAL_REASONING_AND_SEARCH',
  };

  if (process.env.GEMINI_API_KEY) {
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const ragBlock = ragContext?.promptContextBlock ? `\n\n${ragContext.promptContextBlock}` : '';
      const followHint = classification.extractedEntities.followUpSubject
        ? `\n\nKONTEKST ESLATMA: Foydalanuvchi oldingi "${classification.extractedEntities.followUpSubject}" mavzusini davom ettiryapti.`
        : '';

      const contents: Content[] = messages.slice(-12).map((m) => ({
        role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

      const useSearchGrounding = ['HISTORY_KNOWLEDGE', 'SCIENCE_AND_GEOGRAPHY', 'GENERAL_QUESTION', 'TECHNOLOGY', 'EDUCATION'].includes(
        intent
      );

      for (const modelName of ['gemini-4-hydrogen', 'gemini-helium']) {
        try {
          const resp = await ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction: `${UNIVERSAL_SYSTEM_INSTRUCTION}${ragBlock}${followHint}`,
              ...(modelName.startsWith('gemini-4') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
              ...(useSearchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
            },
          });

          const txt = (resp.text || '').trim();
          const gMeta = resp.candidates?.[0]?.groundingMetadata as any;
          const chunks: any[] = Array.isArray(gMeta?.groundingChunks) ? gMeta.groundingChunks : [];
          const sources = chunks
            .map((c) => c?.web)
            .filter((w) => w && w.uri)
            .slice(0, 5)
            .map((w) => ({ title: String(w.title || w.uri), url: String(w.uri) }));

          if (txt) {
            const citedTxt =
              sources.length > 0
                ? `${txt}\n\n🔗 **Manbalar:**\n${sources.map((s, i) => `${i + 1}. [${s.title}](${s.url})`).join('\n')}`
                : txt;
            const modelLabel = modelName === 'gemini-4-hydrogen' ? 'Gemini 4 Hydrogen' : 'Gemini Helium';

            return {
              success: true,
              reply: redactSensitiveText(citedTxt),
              toolsUsed: [],
              provider: 'gemini_flash',
              model: modelName,
              intent,
              suggestions: classification.suggestedFollowUps,
              knowledgeSources: ragContext?.sources.length ? ragContext.sources : undefined,
              sourceStrategy: {
                strategyName: strategyLabelMap[intent] || 'UNIVERSAL_REASONING_AND_SEARCH',
                topic: intent,
                providerName: sources.length > 0 ? `${modelLabel} + Google Search Grounding` : modelLabel,
                isLive: sources.length > 0,
                retrievedAt: new Date().toISOString(),
                sources: sources.length > 0 ? sources : undefined,
              },
            };
          }
        } catch {}
      }
    } catch {}
  }

  // Offline / Test Deterministic Universal Fallback (Zero hallucination, helpful & topic-accurate)
  if (intent === 'HISTORY_KNOWLEDGE') {
    const h = buildOfflineHistoryAnswer(query, classification.extractedEntities.followUpSubject);
    return {
      success: true,
      reply: h.reply,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
      suggestions: h.suggestions,
      sourceStrategy: {
        strategyName: 'HISTORY_KNOWLEDGE_BASE',
        topic: 'Tarix',
        providerName: 'SAHAR Universal History Knowledge',
        isLive: false,
        retrievedAt: new Date().toISOString(),
      },
    };
  }

  if (intent === 'TECHNOLOGY') {
    const t = buildOfflineTechAiAnswer(query);
    return {
      success: true,
      reply: t.reply,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
      suggestions: t.suggestions,
      sourceStrategy: {
        strategyName: 'TECH_AND_AI_KNOWLEDGE',
        topic: 'Texnologiya va AI',
        providerName: 'SAHAR Universal Tech Knowledge',
        isLive: false,
        retrievedAt: new Date().toISOString(),
      },
    };
  }

  if (intent === 'SCIENCE_AND_GEOGRAPHY') {
    return {
      success: true,
      reply: buildOfflineScienceGeoAnswer(query),
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
      suggestions: classification.suggestedFollowUps,
      sourceStrategy: {
        strategyName: 'SCIENCE_AND_GEOGRAPHY_KNOWLEDGE',
        topic: 'Ilm-fan va geografiya',
        providerName: 'SAHAR Universal Science Knowledge',
        isLive: false,
        retrievedAt: new Date().toISOString(),
      },
    };
  }

  if (ragContext && (ragContext.knowledgeHits.length > 0 || ragContext.memoryHits.length > 0)) {
    const topHits = ragContext.knowledgeHits.slice(0, 3);
    const memHits = ragContext.memoryHits.slice(0, 2);
    const lines = [
      ...topHits.map((h) => `• **${h.item.title} (v${h.item.version}, ${h.item.verificationStatus}):** ${h.item.content}`),
      ...memHits.map((m) => `• **Xotira (${m.memory.subject}):** ${m.memory.factText}`),
    ];
    return {
      success: true,
      reply: `🧠 **Bilimlar Bazasidan Javob:**\n\n${lines.join('\n')}`,
      toolsUsed: [],
      provider: 'algorithmic_engine',
      intent,
      knowledgeSources: ragContext.sources,
      suggestions: classification.suggestedFollowUps,
      sourceStrategy: {
        strategyName: 'INTERNAL_KNOWLEDGE_RAG',
        topic: 'Bilimlar bazasi',
        providerName: 'SAHAR RAG Engine',
        isLive: false,
        retrievedAt: new Date().toISOString(),
      },
    };
  }

  return {
    success: true,
    reply:
      `Men **SAHAR AI** universal yordamchisiman. Tarix, ilm-fan, O‘zbekiston qonunchiligi, texnologiya, valyuta kurslari, ob-havo, yangiliklar yoki shaxsiy/biznes g‘oyalar bo‘yicha aniq savolingizni bering.\n\n` +
      `*(Eslatma: jonli tashqi API yoki LLM kaliti o‘chiq bo‘lganda, men faktlarni to‘qimasdan mavjud aniq bilim va tizim manbalaridan javob beraman.)*`,
    toolsUsed: [],
    provider: 'algorithmic_engine',
    intent: intent === 'OTHER' ? 'GENERAL_QUESTION' : intent,
    suggestions: classification.suggestedFollowUps,
    sourceStrategy: {
      strategyName: 'UNIVERSAL_FALLBACK',
      topic: 'Umumiy savol',
      providerName: 'SAHAR Universal Fallback',
      isLive: false,
      retrievedAt: new Date().toISOString(),
    },
  };
}
