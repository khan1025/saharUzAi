import { db } from '../services/database';
import { saharAiWebResearchService } from './saharAiWebResearchService';
import type { AiResearchRecord, UserAuthContext } from './saharAiTypes';

export interface LegalAnswerResult {
  reply: string;
  researchRecord?: AiResearchRecord;
  legalMeta: {
    jurisdiction: string;
    sourcePortal: string;
    statuteTitle?: string;
    articleNumber?: string;
    effectiveDate?: string;
    versionStatus: 'CURRENT' | 'HISTORICAL' | 'UNVERIFIED_OFFLINE';
    disclaimer: string;
    officialLinks: Array<{ title: string; url: string }>;
  };
}

function detectStatuteAndArticle(query: string): {
  jurisdiction: string;
  statuteTitle?: string;
  articleNumber?: string;
  officialPortalUrl: string;
} {
  const lower = query.toLowerCase().replace(/[ʻ‘’`']/g, "'");
  const artMatch = query.match(/(\d+(?:-\d+)?)\s*-?\s*(?:modda|модда|article)/i);
  const articleNumber = artMatch ? `${artMatch[1]}-modda` : undefined;

  const isInternational = /(xalqaro\s*huquq|international\s*law|bmt|un\s*charter|konvensiya|yevropa\s*ittifoq)/i.test(lower);
  const jurisdiction = isInternational ? 'Xalqaro huquq (umumiy ma’lumot)' : 'O‘zbekiston Respublikasi qonunchiligi';

  let statuteTitle: string | undefined;
  let officialPortalUrl = 'https://lex.uz';

  if (/(mehnat\s*kodeks|ishdan\s*bo'shat|ish\s*vaqti|ta'til|mehnat\s*shartnoma)/i.test(lower)) {
    statuteTitle = 'O‘zbekiston Respublikasi Mehnat kodeksi (O‘RQ-798, 28.10.2022; kuchga kirgan: 30.04.2023)';
    officialPortalUrl = 'https://lex.uz/docs/6257288';
  } else if (/(soliq\s*kodeks|qqs|aylanma\s*soliq|daromad\s*solig|foyda\s*solig)/i.test(lower)) {
    statuteTitle = 'O‘zbekiston Respublikasi Soliq kodeksi';
    officialPortalUrl = 'https://lex.uz/docs/4674902';
  } else if (/(fuqarolik\s*kodeks|shartnoma\s*majburiyat|mulk\s*huquq)/i.test(lower)) {
    statuteTitle = 'O‘zbekiston Respublikasi Fuqarolik kodeksi';
    officialPortalUrl = 'https://lex.uz/docs/111189';
  } else if (/(yakka\s*tartibdagi\s*tadbirkor|yatt|tadbirkorlik\s*faoliyat)/i.test(lower)) {
    statuteTitle = 'Tadbirkorlik faoliyati erkinligining kafolatlari va YaTT tartibi to‘g‘risidagi qonunchilik';
    officialPortalUrl = 'https://lex.uz/docs/2006789';
  } else if (/(konstitutsiya|asosiy\s*qonun)/i.test(lower)) {
    statuteTitle = 'O‘zbekiston Respublikasi Konstitutsiyasi (2023-yil tahriri)';
    officialPortalUrl = 'https://lex.uz/docs/6445145';
  } else if (/(iste'molchi|reklama|elektron\s*tijorat|raqamli\s*savdo)/i.test(lower)) {
    statuteTitle = 'Iste’molchilarning huquqlarini himoya qilish va elektron tijorat qonunchiligi';
    officialPortalUrl = 'https://lex.uz/docs/4704';
  }

  return { jurisdiction, statuteTitle, articleNumber, officialPortalUrl };
}

export async function answerLegalQuery(
  query: string,
  authContext?: UserAuthContext,
  forceRefresh = false
): Promise<LegalAnswerResult> {
  const { jurisdiction, statuteTitle, articleNumber, officialPortalUrl } = detectStatuteAndArticle(query);
  const disclaimer =
    'Huquqiy eslatma: Ushbu javob axborot xarakteriga ega. Rasmiy va yuridik jihatdan majburiy talqin uchun LexUZ dagi amaldagi tahrirni tekshiring yoki malakali yurist/advokat bilan maslahatlashing.';

  // Build targeted LexUZ query so Google Search / adapter prioritizes official sources
  const targetedQuery = [
    query,
    statuteTitle ? `(${statuteTitle})` : '',
    articleNumber ? `${articleNumber}` : '',
    'site:lex.uz OR site:gov.uz OR site:norma.uz amaldagi tahrir kuchga kirgan sana o‘zgartirishlar',
  ]
    .filter(Boolean)
    .join(' ');

  const res = await saharAiWebResearchService.researchOrRecall({
    query: targetedQuery,
    topic: statuteTitle ? `${statuteTitle}${articleNumber ? ` — ${articleNumber}` : ''}` : `Huquqiy tahlil: ${query.slice(0, 70)}`,
    researchCategory: 'LEGAL',
    ttlDays: 7,
    forceRefresh,
    authContext: authContext || { userId: 'admin', userName: 'Administrator', userRole: 'admin' },
  });

  const rec = res.record;
  const hasLiveOfficialSources = Boolean(rec && rec.sources.length > 0 && rec.provider === 'gemini_google_search');

  try {
    db.insertAiAuditLog({
      eventType: 'LEGAL_RESEARCH',
      actorId: authContext?.userId || 'admin',
      actorName: authContext?.userName || 'Administrator',
      actorRole: authContext?.userRole || 'admin',
      details: `Huquqiy so‘rov: ${statuteTitle || 'umumiy'} ${articleNumber || ''} | live=${hasLiveOfficialSources}`,
    });
  } catch {}

  const linksFromRec =
    rec?.sources.slice(0, 5).map((s) => ({ title: s.title, url: s.url })) || [];
  const officialLinks =
    linksFromRec.length > 0
      ? linksFromRec
      : [{ title: statuteTitle ? `${statuteTitle} — LexUZ` : 'O‘zbekiston Qonunchiligi Milliy Bazasi (LexUZ)', url: officialPortalUrl }];

  const isOldLabor100Mentioned = /mehnat\s*kodeks/i.test(query) && /\b100\b/.test(query);
  const laborTransitionNote = isOldLabor100Mentioned
    ? `\n\n📌 **Muhim tahrir o‘zgarishi eslatmasi:**\n` +
      `• **1995-yilgi eski Mehnat kodeksida** 100-modda *«Mehnat shartnomasini ish beruvchining tashabbusi bilan bekor qilish»*ni tartibga solar edi.\n` +
      `• **2023-yil 30-apreldan kuchga kirgan yangi Mehnat kodeksida (O‘RQ-798)** bu normalar qayta raqamlangan (masalan, ish beruvchi tashabbusi bilan bekor qilish **161-modda**da, boshqa 100-modda esa yangi kodeksda o‘zga bandda joylashgan). Qaysi tahrir nazarda tutilayotganini doimo tekshirish zarur.`
    : '';

  if (hasLiveOfficialSources && rec) {
    const findingsNorm = rec.findingsMarkdown.toLowerCase().replace(/[ʻ‘’`']/g, "'");
    const isHistoricalOnly =
      /(o'z\s*kuchini\s*yo'qotgan|eski\s*tahrir\s*sifatida)/i.test(findingsNorm) &&
      !/(amaldagi|kuchga\s*kirgan)/i.test(findingsNorm);
    const versionStatus: 'CURRENT' | 'HISTORICAL' = isHistoricalOnly ? 'HISTORICAL' : 'CURRENT';

    const reply =
      `⚖️ **Huquqiy Tahlil va Rasmiy Qonunchilik Ma’lumoti**\n\n` +
      `• **Yurisdiksiya:** ${jurisdiction}\n` +
      (statuteTitle ? `• **Hujjat:** ${statuteTitle}\n` : '') +
      (articleNumber ? `• **Modda:** ${articleNumber}\n` : '') +
      `• **Tahrir holati:** \`${versionStatus === 'CURRENT' ? 'AMALDAGI TAHRIR TEKSHIRILDI' : 'TARIXIY / AMALDAGI TAHRIR FARQLANDI'}\`\n\n` +
      `📜 **Rasmiy manbalardan olingan ma’lumot va AI tushuntirishi:**\n${rec.findingsMarkdown}` +
      laborTransitionNote +
      `\n\n🔗 **Rasmiy hujjat havolalari:**\n` +
      officialLinks.map((l, i) => `${i + 1}. [${l.title}](${l.url})`).join('\n') +
      `\n\n⚠️ *${disclaimer}*`;

    return {
      reply,
      researchRecord: rec,
      legalMeta: {
        jurisdiction,
        sourcePortal: 'LexUZ / Rasmiy davlat portallari',
        statuteTitle,
        articleNumber,
        effectiveDate: /mehnat\s*kodeks/i.test(query) ? '2023-04-30' : undefined,
        versionStatus,
        disclaimer,
        officialLinks,
      },
    };
  }

  // Honest offline legal response: NEVER fabricate verbatim article text or fake amendment dates!
  const reply =
    `⚖️ **Huquqiy Ma’lumot (LexUZ Rasmiy Tekshiruvi Cheklangan Rejimda)**\n\n` +
    `• **Yurisdiksiya:** ${jurisdiction}\n` +
    (statuteTitle ? `• **Tegishli asosiy hujjat:** ${statuteTitle}\n` : '') +
    (articleNumber ? `• **So‘ralgan modda:** ${articleNumber}\n` : '') +
    `• **Tekshiruv holati:** Jonli internet / LexUZ hujjat qidiruvi hozir ulanmagan (\`UNVERIFIED_OFFLINE\`). Moddaning aniq so‘zma-so‘z rasmiy matni va eng oxirgi o‘zgartirish sanasi **to‘qib chiqarilmadi**.\n` +
    laborTransitionNote +
    `\n\n🔎 **Rasmiy manbadan tekshirish:**\n` +
    officialLinks.map((l, i) => `${i + 1}. [${l.title}](${l.url})`).join('\n') +
    `\n\n⚠️ *${disclaimer}*`;

  return {
    reply,
    researchRecord: rec,
    legalMeta: {
      jurisdiction,
      sourcePortal: 'lex.uz',
      statuteTitle,
      articleNumber,
      effectiveDate: /mehnat\s*kodeks/i.test(query) ? '2023-04-30' : undefined,
      versionStatus: 'UNVERIFIED_OFFLINE',
      disclaimer,
      officialLinks,
    },
  };
}
