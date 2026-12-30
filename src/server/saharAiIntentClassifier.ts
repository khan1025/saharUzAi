import { AiIntent, AiReportType, ChatMessagePayload } from './saharAiTypes';

export interface ClassifiedMessage {
  intent: AiIntent;
  confidence: number;
  isSaharBusiness: boolean;
  needsTools: boolean;
  language: 'uz' | 'ru' | 'en';
  extractedEntities: {
    amount?: number;
    percentage?: number;
    orderId?: string;
    productQuery?: string;
    programmingTopic?: string;
    period?: string;
    reportType?: AiReportType;
    promoCode?: string;
    days?: number;
    invoiceFilter?: 'all' | 'new_products' | 'price_increased' | 'errors' | 'ambiguous';
    followUpSubject?: string;
    actionHint?:
      | 'CHANGE_PRICE'
      | 'CREATE_PRODUCT'
      | 'UPDATE_PRODUCT'
      | 'BULK_PRICE_UPDATE'
      | 'INVENTORY_INBOUND'
      | 'INVENTORY_WRITEOFF'
      | 'CHANGE_ORDER_STATUS'
      | 'CREATE_PROMO_CODE'
      | 'ADJUST_CASHBACK'
      | 'PREPARE_SUPPLIER_PO'
      | 'PREPARE_MARKETING_CAMPAIGN'
      | 'CREATE_BANNER'
      | 'UPDATE_BANNER'
      | 'DELETE_BANNER'
      | 'CREATE_FLASH_SALE'
      | 'SEND_TELEGRAM_BROADCAST'
      | 'CREATE_BUNDLE'
      | 'CREATE_CATEGORY'
      | 'UPDATE_CATEGORY'
      | 'TOGGLE_PRODUCT_AVAILABILITY'
      | 'ASSIGN_COURIER'
      | 'UPDATE_DELIVERY_CONFIG'
      | 'MODERATE_REVIEW'
      | 'CONFIGURE_DAILY_BRIEFING'
      | 'PAY_SUPPLIER_DEBT'
      | 'CREATE_EXPENSE_FROM_DOC'
      | 'FIND_PRODUCT_IMAGE_SUGGESTIONS'
      | 'UPDATE_CASHBACK_SETTINGS'
      | 'UPDATE_REFERRAL_SETTINGS'
      | 'CREATE_SYSTEM_BACKUP'
      | 'RECORD_RETURN_DOC'
      | 'SEND_DIRECT_TELEGRAM_MESSAGE'
      | 'UPDATE_STORE_SETTINGS'
      | 'TRIGGER_PRINT_JOB'
      | 'UPDATE_STAFF_STATUS'
      | 'CLEANUP_TEST_DATA'
      | 'SAVE_BUSINESS_RULE';
  };
  isFollowUp: boolean;
  suggestedFollowUps: string[];
}

export function classifyIntentAndContext(messages: ChatMessagePayload[]): ClassifiedMessage {
  const currentMsg = messages[messages.length - 1]?.content || '';
  const text = currentMsg.trim();
  const lower = text.toLowerCase();
  const normLower = lower.replace(/[ʻ‘’`']/g, "'");

  const previousTurns = messages.slice(0, -1);
  const lastUserMsg = [...previousTurns].reverse().find((m) => m.role === 'user')?.content || '';

  // 1. Language detection
  let language: 'uz' | 'ru' | 'en' = 'uz';
  if (/[а-яё]/i.test(lower) && !/[oʻo'g'gʻ]/i.test(lower)) {
    if (/(сколько|продажи|прибыль|заказ|привет|подскажи|товар|склад|напиши|как|масштабировать|филиал|клиенты|отчет|аудит|касса|поставщик)/i.test(lower)) {
      language = 'ru';
    }
  } else if (/^(what|how|why|tell me|write|explain|calculate|where is|sales|profit|who|scale|audit|report|forecast)/i.test(lower)) {
    language = 'en';
  }

  // 2. Extract Entities
  let amount: number | undefined;
  const cleanedAmountText = text.replace(/(\d+(?:[.,]\d+)?)\s*(?:litr|l\b|kg|g|ml)\b/gi, ' ');
  const numMatches = [...cleanedAmountText.matchAll(/(\d[\d\s,._]{2,}\d|\d{4,})/g)].map((m) =>
    Number(m[1].replace(/[\s,._]/g, ''))
  ).filter((n) => isFinite(n) && n > 0);
  if (numMatches.length > 0) {
    amount = numMatches[numMatches.length - 1];
  }

  let percentage: number | undefined;
  const percentMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:%|foiz|процент)/i);
  if (percentMatch) {
    const cleanP = parseFloat(percentMatch[1].replace(',', '.'));
    if (!isNaN(cleanP)) percentage = cleanP;
  }

  let orderId: string | undefined;
  const orderMatch = text.match(/(?:#\s*([a-z0-9-]+)|shr-([0-9]+)|\b(?:buyurtma|заказ)\s*#?\s*([0-9]{3,}|shr-[0-9]+))/i);
  if (orderMatch) {
    orderId = (orderMatch[1] || orderMatch[2] || orderMatch[3] || '').trim();
  } else if (/^\s*#?\d{4,8}\s*$/.test(text)) {
    orderId = text.replace(/[^0-9]/g, '');
  }

  let period: string | undefined;
  if (lower.includes('o‘tgan oy') || lower.includes('otgan oy') || lower.includes('прошлый месяц')) period = 'last_month';
  else if (lower.includes('shu oy') || lower.includes('oylik') || lower.includes('bu oy') || lower.includes('за месяц')) period = 'this_month';
  else if (lower.includes('7 kun') || lower.includes('hafta') || lower.includes('недел')) period = '7d';
  else if (lower.includes('30 kun')) period = '30d';
  else if (lower.includes('kecha') || lower.includes('вчера')) period = 'yesterday';
  else if (lower.includes('bugun') || lower.includes('сегодня')) period = 'today';

  const daysMatch = lower.match(/(\d+)\s*(?:kun|kunga|kunlik|days?|дн)/i);
  const days = daysMatch ? Math.min(90, Math.max(1, Number(daysMatch[1]))) : undefined;

  const promoCodeMatch = text.match(/(?:promo[\s-]*kod|kod|промокод)\s*(?:yarat|och|nomi|:)?\s*([A-Z0-9_-]{3,16})/i);
  const promoCode = promoCodeMatch ? promoCodeMatch[1].toUpperCase() : undefined;

  let reportType: AiReportType | undefined;
  if (lower.includes('sof foyda') || lower.includes('moliyaviy')) reportType = 'SOF_FOYDA';
  else if (lower.includes('ombor') || lower.includes('zaxira')) reportType = 'OMBOR';
  else if (lower.includes('mahsulot')) reportType = 'MAHSULOTLAR';
  else if (lower.includes('kassir') || lower.includes('smena') || lower.includes('kassa')) reportType = 'KASSIRLAR';
  else if (lower.includes('yetkazib') || lower.includes('ta’minotchi') || lower.includes('taminotchi')) reportType = 'YETKAZIB_BERUVCHILAR';
  else if (lower.includes('mijoz')) reportType = 'MIJOZLAR';
  else if (lower.includes('cashback') || lower.includes('keshbek')) reportType = 'CASHBACK';
  else if (lower.includes('audit')) reportType = 'SYSTEM_AUDIT';
  else if (lower.includes('hafta') || lower.includes('7 kun')) reportType = 'HAFTALIK';
  else if (lower.includes('oylik') || lower.includes('shu oy')) reportType = 'OYLIK';
  else if (lower.includes('kunlik') || lower.includes('bugun')) reportType = 'KUNLIK';

  // Detect product query in quoted text (exclude ASCII apostrophe so Uzbek o'/g' words never act as quotes)
  let productQuery: string | undefined;
  const quotedMatch = text.match(/["«»]([^"«»]{2,50})["«»]/);
  if (quotedMatch) {
    productQuery = quotedMatch[1].trim();
  }

  // 3. Follow-up detection
  const isFollowUp =
    /^(kecha-chi|kechagisi-chi|kecha|farqi-chi|farqi qancha|farqi|foizda-chi|foizdachi|necha foiz|bunga nima deysan|ana o'sha|ana o‘sha|yana-chi|yana qanday|yana qaysi|ikkinchisi-chi|ikkinchisi|eng avval nimadan boshlay|boshlash kerak|birinchi qadam)\b/i.test(
      lower
    ) ||
    (lower.length <= 35 && /^(kecha|farq|foiz|yana|natija|sababi|bunga|nimadan|qayerdan)\b/i.test(lower));

  let intent: AiIntent = 'OTHER';
  let isSaharBusiness = false;
  let needsTools = false;
  let suggestedFollowUps: string[] = [];
  let actionHint: ClassifiedMessage['extractedEntities']['actionHint'];
  let followUpSubject: string | undefined;

  // Context-aware multi-turn universal topic detection from prior messages
  const priorHistoryBlob = previousTurns
    .slice(-4)
    .map((m) => m.content || '')
    .join(' ')
    .toLowerCase()
    .replace(/[ʻ‘’`']/g, "'");

  const isPronounOrContextFollowUp =
    previousTurns.length > 0 &&
    text.length <= 65 &&
    (/^(u|bu|ular|o'sha|osha|unda|shunda|u\s+qachon|u\s+qayerda|u\s+kim|u\s+nima|qachon\s+tugagan|qachon\s+boshlangan|sabablari|natijasi|oqibatlari|batafsil|ko'proq\s+ayt|yana\s+qiziq)/i.test(
      normLower
    ) ||
      (/^(when did it|how did it|why did it|tell me more)/i.test(normLower)));

  // =========================================================================
  // Follow-up context resolution (both business & universal knowledge)
  // =========================================================================
  if (isFollowUp && !/(shu\s*mavzu|avval\s*gaplash)/i.test(normLower)) {
    if (lower.includes('kecha') || lower.includes('solishtir')) {
      intent = 'SALES_COMPARISON';
      isSaharBusiness = true;
      needsTools = true;
      suggestedFollowUps = ['Farqi qancha?', 'Foizda-chi?', 'Haftalik natija', 'Top mahsulotlar'];
    } else if (lower.includes('farq') || lower.includes('farqi')) {
      intent = 'SALES_COMPARISON';
      isSaharBusiness = true;
      needsTools = true;
      suggestedFollowUps = ['Foizda-chi?', 'Kechagi sof foyda', 'Haftalik o‘rtacha'];
    } else if (lower.includes('foiz') || lower.includes('foizda')) {
      intent = 'CALCULATION';
      isSaharBusiness = false;
      needsTools = false;
      suggestedFollowUps = ['Sof foyda qancha?', 'Oylik marja', 'Eng ko‘p sotilgan tovarlar'];
    } else if (lower.includes('bunga nima deysan') || lower.includes('qanday natija')) {
      intent = 'SALES_ANALYSIS';
      isSaharBusiness = true;
      needsTools = true;
      suggestedFollowUps = ['Kecha bilan solishtir', 'Sof foydani hisobla', 'Top mahsulotlar'];
    } else if (lower.includes('nimadan') || lower.includes('qadam') || lower.includes('boshlay')) {
      intent = 'BUSINESS_GROWTH';
      isSaharBusiness = true;
      needsTools = false;
      suggestedFollowUps = ['Telegram Mini App strategiyasi', 'Instagram kampaniyasi', 'Filial ochish'];
    }
  } else if (intent === 'OTHER' && isPronounOrContextFollowUp) {
    if (/(ikkinchi jahon urushi|jahon urushi|amir temur|tarix|urush|imperiya|sivilizatsiya|world war)/i.test(priorHistoryBlob)) {
      intent = 'HISTORY_KNOWLEDGE';
      followUpSubject = lastUserMsg || 'oldingi tarixiy mavzu';
      suggestedFollowUps = ['Asosiy sabablari nima edi?', 'O‘zbekistonning o‘rni qanday bo‘lgan?', 'Asosiy natijalari'];
    } else if (/(mehnat kodeks|qonun|modda|soliq kodeks|yatt|lex\.uz)/i.test(priorHistoryBlob)) {
      intent = 'UZ_LEGAL_INTELLIGENCE';
      followUpSubject = lastUserMsg || 'oldingi huquqiy mavzu';
      suggestedFollowUps = ['Kuchga kirgan sanasi', 'Amaldagi tahrir farqlari', 'LexUZ havolasi'];
    } else if (/(sun'iy intellekt|\bai\b|texnologiya|dasturlash|python|javascript)/i.test(priorHistoryBlob)) {
      intent = 'TECHNOLOGY';
      followUpSubject = lastUserMsg || 'oldingi texnologik mavzu';
      suggestedFollowUps = ['Qaysi sohalarda ko‘proq qo‘llanadi?', 'Amaliy misollar'];
    } else if (/(yangilik|xabar|voqea)/i.test(priorHistoryBlob)) {
      intent = 'REALTIME_NEWS';
      followUpSubject = lastUserMsg;
    } else if (/(ob-havo|harorat|yomg'ir)/i.test(priorHistoryBlob)) {
      intent = 'REALTIME_WEATHER';
      followUpSubject = lastUserMsg;
    }
  }

  // =========================================================================
  // 0. Historical Conversation Recall, Personal Memory Query & Real-Time / Legal / Web Research
  // =========================================================================
  if (
    intent === 'OTHER' &&
    (/(what\s+did\s+i\s+ask|have\s+i\s+asked\s+(?:this|that)\s+before|what\s+did\s+we\s+discuss|what\s+decision\s+did\s+we\s+make)/i.test(
      normLower
    ) ||
      (/(avval|oldin|oldingi|o'tgan\s*oy|otgan\s*oy|kecha)\b/i.test(normLower) &&
        /(nima\s*so'ra|so'ragan|soragan|muhokama\s*qil|gaplashgan|gaplashdik|qaror(?:\s*qabul)?\s*qilgan|kelishgan|suhbatlashgan|yozgan\s*edim)/i.test(
          normLower
        )) ||
      /(buni\s*avval\s*so'raganmidim|oldingi\s*suhbatda|suhbat\s*tarixidan\s*top|avvalgi\s*suhbat|shu\s*mavzuda\s*nima\s*gaplash)/i.test(
        normLower
      ))
  ) {
    intent = 'HISTORICAL_RECALL';
    isSaharBusiness = false;
    needsTools = false;
    followUpSubject = lastUserMsg;
    suggestedFollowUps = ['Bilim Markazi suhbat arxivi', 'Avvalgi qarorlarni ko‘rish'];
  } else if (
    intent === 'OTHER' &&
    (/(mening\s*maqsad|shaxsiy\s*maqsad|shaxsiy\s*xotira|men\s*haqimda\s*nima\s*(?:bilasan|eslaysan)|qanday\s*maqsadlarim|qanday\s*uslubim)/i.test(
      normLower
    ) ||
      /(what\s+are\s+my\s+goals|what\s+do\s+you\s+remember\s+about\s+me|my\s+personal\s+preferences)/i.test(normLower))
  ) {
    intent = 'PERSONAL_MEMORY_QUERY';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Shaxsiy xotira bo‘limini ochish', 'Filiallarni kengaytirish rejam'];
  } else if (
    intent === 'OTHER' &&
    (/(bugun\s*(?:sana|kun)\s*(?:nechanchi|nima|qaysi)|bugungi\s*sana|hozir\s*soat\s*nech|soat\s*necha|vaqt\s*necha|qaysi\s*vaqt\s*mintaqa|current\s*time|what\s*time\s*is\s*it|today'?s?\s*date|keyingi\s*bayram)/i.test(
      normLower
    ))
  ) {
    intent = 'REALTIME_DATE_TIME';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Londonda hozir soat nechchi?', 'Bugun Chirchiqda ob-havo qanday?', 'Dollar kursi qancha?'];
  } else if (
    intent === 'OTHER' &&
    /(ob-havo|ob havo|havo\s*harorat|harorat\s*qancha|yomg'ir|yog'in|shamol\s*tezligi|weather|forecast\s+in)/i.test(normLower)
  ) {
    intent = 'REALTIME_WEATHER';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Toshkentda ob-havo qanday?', 'Ertaga havo qanday bo‘ladi?'];
  } else if (
    intent === 'OTHER' &&
    (/(dollar\s*kurs|valyuta\s*kurs|yevro\s*kurs|rubl\s*kurs|markaziy\s*bank\s*kurs|exchange\s*rate|usd\s*to\s*uzs|necha\s*so'm.*(?:dollar|yevro|rubl)|(?:dollar|yevro|rubl).*qancha)/i.test(
      normLower
    ))
  ) {
    intent = 'REALTIME_CURRENCY';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['100 dollar necha so‘m?', 'Yevro va rubl kursi', 'Bugun O‘zbekistonda qanday yangiliklar bor?'];
  } else if (
    intent === 'OTHER' &&
    (/(bugun.*yangilik|qanday\s*yangiliklar|so'nggi\s*yangilik|oxirgi\s*xabar|jahon\s*yangilik|o'zbekiston\s*yangilik|latest\s*news|today'?s?\s*news)/i.test(
      normLower
    ))
  ) {
    intent = 'REALTIME_NEWS';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Iqtisodiy yangiliklar', 'Texnologiya yangiliklari', 'Dollar kursi qancha?'];
  } else if (
    intent === 'OTHER' &&
    (/(mehnat\s*kodeks|soliq\s*kodeks|fuqarolik\s*kodeks|konstitutsiya|lex\.uz|\d+\s*-?\s*modda|yangi\s*qonun|qonunchilik|qachondan\s*kuchga\s*kirgan|yakka\s*tartibdagi\s*tadbirkor|ishdan\s*bo'shat|xalqaro\s*huquq|legal\s+basis)/i.test(
      normLower
    ))
  ) {
    intent = 'UZ_LEGAL_INTELLIGENCE';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Yangi Mehnat kodeksi qachondan kuchga kirgan?', 'YaTT uchun talablar', 'LexUZ havolasi'];
  } else if (
    intent === 'OTHER' &&
    (/(internetdan\s*(?:qidir|top|tekshir|o'rgan)|veb\s*tadqiqot|web\s*research|research\s+online|google\s*search)/i.test(
      normLower
    ) ||
      (/(yangilangan\s*qoida|soliq\s*o'zgar|bozor\s*trend)\b/i.test(normLower) &&
        /(tekshir|tadqiq|qidir|o'rgan)/i.test(normLower)))
  ) {
    intent = 'WEB_RESEARCH';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Manbalarni qayta tekshirish', 'Tadqiqot kutubxonasini ko‘rish'];
  } else if (
    intent === 'OTHER' &&
    (/(jahon\s*urush|ikkinchi\s*jahon|birinchi\s*jahon|tarix|amir\s*temur|buyuk\s*ipak|sivilizatsiya|imperiya|world\s*war|history|historical)/i.test(
      normLower
    ) && !normLower.includes('narx tarix') && !normLower.includes('buyurtma tarix'))
  ) {
    intent = 'HISTORY_KNOWLEDGE';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['U qachon tugagan?', 'Tarixda O‘zbekistonning o‘rni', 'Qiziqarli tarixiy faktlar'];
  } else if (
    intent === 'OTHER' &&
    /(sun'iy\s*intellekt|\bai\b|machine\s*learning|kelajakda\s*qaysi\s*kasb|ai\s*texnologiy|neyron\s*tarmoq|kvant\s*kompyuter|blokcheyn)/i.test(
      normLower
    ) &&
    !/(biznes\s*qoida|doimiy\s*qoida|ai\s*xotira|xotirasidagi|xotiradagi|tizim\s*siyosat|eslab\s*qol)/i.test(normLower)
  ) {
    intent = 'TECHNOLOGY';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Biznesda AI qanday qo‘llanadi?', 'Kelajak kasblari qanday o‘zgaradi?'];
  } else if (
    intent === 'OTHER' &&
    (/(geografiya|poytaxt|qit'a|okean|sayyora|kosmos|fizika|kimyo|biologiya|iqlim|salomatlik|sog'liq|uyqu|ta'lim|ilm-fan)/i.test(
      normLower
    ))
  ) {
    intent = 'SCIENCE_AND_GEOGRAPHY';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Qiziqarli ilmiy faktlar', 'Sog‘lom turmush tarzi tavsiyalari'];
  }

  // =========================================================================
  // 1. Mathematical / Percentage Calculations (Strictly NO DB tools!)
  // =========================================================================
  if (
    intent === 'OTHER' &&
    !lower.includes('narx') &&
    !lower.includes('promo') &&
    !lower.includes('keshbek') &&
    !lower.includes('savdo') &&
    ((amount !== undefined && percentage !== undefined) ||
      /^(\d+[\s+\-*/x%]+[\d\s+\-*/x%]+|\d+\s*(?:qo'sh|ayir|ko'paytir|bo'l)\s*\d+)/i.test(lower))
  ) {
    intent = 'CALCULATION';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Qolgan summa qancha?', 'Marja formulasi', 'Bugungi savdodan hisobla'];
  }

  // =========================================================================
  // 2. Social Media / Customer Acquisition / Expansion / Growth (NO DB tools!)
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('instagram') || lower.includes('инстаграм') || lower.includes('insta')) &&
    (lower.includes('rivojlantir') ||
      lower.includes('o‘stir') ||
      lower.includes('ostir') ||
      lower.includes('kattalashtir') ||
      lower.includes('strategiya') ||
      lower.includes('reja') ||
      lower.includes('obunachi') ||
      lower.includes('kontent reja'))
  ) {
    intent = 'SOCIAL_MEDIA_GROWTH';
    isSaharBusiness = true;
    needsTools = false;
    suggestedFollowUps = ['Reels uchun 3 ta g‘oya', 'Instagram post matni', 'Bio uchun matn', 'Telegramga trafik o‘tkazish'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('mijoz') || lower.includes('klient') || lower.includes('клиент')) &&
    (lower.includes('yangi') ||
      lower.includes('ko‘proq') ||
      lower.includes('koproq') ||
      lower.includes('olib kel') ||
      lower.includes('jalb qilish') ||
      lower.includes('jalb etish') ||
      lower.includes('topamiz') ||
      lower.includes('topish') ||
      lower.includes('ko‘paytir') ||
      lower.includes('kopaytir'))
  ) {
    intent = 'CUSTOMER_ACQUISITION';
    isSaharBusiness = true;
    needsTools = false;
    suggestedFollowUps = ['Referral keshbek mexanizmi', 'Telegram Mini App aksiyasi', 'Lokatsiyali target reklama'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('filial') || lower.includes('филиал') || lower.includes('yangi do‘kon') || lower.includes('yangi dokon')) &&
    !lower.includes('statistika') &&
    !lower.includes('savdo')
  ) {
    intent = 'BUSINESS_EXPANSION';
    isSaharBusiness = true;
    needsTools = false;
    suggestedFollowUps = ['Filial ochish nazorat ro‘yxati', 'Ombor logistikasi', 'Xarajatlarni hisoblash'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('kattalashtir') ||
      lower.includes('masshtab') ||
      lower.includes('масштаб') ||
      lower.includes('razvit') ||
      lower.includes('развит') ||
      ((lower.includes('sahar') || lower.includes('biznes') || lower.includes('loyihani') || lower.includes('do‘kon')) &&
        (lower.includes('rivojlantir') ||
          lower.includes('o‘stir') ||
          lower.includes('ostir') ||
          lower.includes('kengaytir') ||
          lower.includes('qanday o‘sish') ||
          lower.includes('qanday oshirish'))))
  ) {
    intent = 'BUSINESS_GROWTH';
    isSaharBusiness = true;
    needsTools = false;
    suggestedFollowUps = ['Yangi filial ochish rejasi', 'Telegram orqali mijoz jalb qilish', 'Instagramni rivojlantirish', 'O‘rtacha chekni oshirish'];
  }

  // =========================================================================
  // 3. Programming & Technology (Strictly NO DB tools!)
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (/\b(java|python|javascript|typescript|sql|join|interface|api|react|database|backend|frontend|html|css|docker|git|webhook|polling)\b/i.test(lower) ||
      /\b(bug|buglar)\b/i.test(lower) ||
      lower.includes('dasturlash') ||
      lower.includes('kod yoz') ||
      lower.includes('funksiya') ||
      (lower.includes('bot') && lower.includes('ishlaydi')) ||
      (lower.includes('telegram') && lower.includes('ishlaydi')) ||
      lower.includes('texnologiya'))
  ) {
    intent = 'PROGRAMMING';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Misol kod ko‘rsat', 'Amaliyotda qayerda ishlatiladi?', 'Eng yaxshi amaliyotlar'];
  }

  // =========================================================================
  // 4. Marketing Copywriting (NO DB tools unless promo/action requested)
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('telegram') || lower.includes('tg bot')) &&
    (lower.includes('reklama') || lower.includes('matn') || lower.includes('e‘lon') || lower.includes('elon') || lower.includes('post yoz'))
  ) {
    intent = 'TELEGRAM_MARKETING';
    isSaharBusiness = true;
    needsTools = false;
    suggestedFollowUps = ['Kechki aksiya matni', 'Keshbek taklifi e’loni', 'Yangi promo-kod yaratish'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('instagram') || lower.includes('reels') || lower.includes('story') || lower.includes('post yoz') || lower.includes('post yozib ber'))
  ) {
    intent = 'INSTAGRAM_CONTENT';
    isSaharBusiness = true;
    needsTools = false;
    suggestedFollowUps = ['Reels uchun ssenariy', 'Chegirmalar haqida post', 'Keshbek haqida post'];
  } else if (
    intent === 'OTHER' &&
    /(youtube|ssenariy|сценарий|video\s*reja|script\s+for|kontent\s*reja|marketing\s*maslahat|marketing\s*strategiya)/i.test(lower)
  ) {
    intent = 'WRITING';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Qisqaroq hook varianti', 'Call-to-action qo‘shish', '3 ta sarlavha g‘oyasi'];
  }

  // =========================================================================
  // 5. System Audit & Anomalies (SYSTEM_AUDIT)
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('tizim audit') ||
      lower.includes('tizim sog') ||
      lower.includes('anomaliya') ||
      lower.includes('ssot') ||
      lower.includes('xavfsizlik tekshir') ||
      lower.includes('system audit') ||
      lower.includes('system health') ||
      (lower.includes('audit') && !lower.includes('kassir')))
  ) {
    intent = 'SYSTEM_AUDIT';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Audit hisobotini yuklab olish', 'Kam qolgan tovarlar', 'Kassa smenalari holati'];
  }

  // =========================================================================
  // 5B. Smart Invoice / Nakladnoy Analysis & Follow-Ups
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('nakladnoy') ||
      lower.includes('faktura') ||
      lower.includes('schyot') ||
      lower.includes('narxi oshgan') ||
      lower.includes('oldingi kirim bilan solishtir') ||
      lower.includes('narxlarni oldingi') ||
      lower.includes('yangi mahsulotlarni ajrat') ||
      lower.includes('xatolarni tekshir') ||
      lower.includes('yangi kirim tayyorla') ||
      lower.includes('kirim loyiha') ||
      lower.includes('noaniq moslik') ||
      (lower.includes('tahlil') && (lower.includes('hujjat') || lower.includes('kirim'))))
  ) {
    intent = 'INVOICE_PROCESSING';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = [
      'Narxi oshgan mahsulotlarni ko‘rsat',
      'Faqat yangi mahsulotlarni ajratib ber',
      'Narxlarni oldingi kirim bilan solishtir',
      'Xatolarni tekshir va menga hisobot ber',
    ];
  }

  // =========================================================================
  // 5C. Digital Administrator 2.0 & Module 24 Smart Price Manager Intents
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('command center') ||
      lower.includes('boshqaruv markaz') ||
      lower.includes('bugun nimalar kut') ||
      lower.includes('diqqat talab holat'))
  ) {
    intent = 'COMMAND_CENTER';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Kunlik brifing', 'Tizim reconciliation', 'Kutilayotgan amallar'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('brifing') ||
      lower.includes('ertalabki hisobot') ||
      lower.includes('daily briefing') ||
      lower.includes('kechagi yakun') ||
      lower.includes('kunlik xulosa'))
  ) {
    intent = 'DAILY_BRIEFING';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Boshqaruv markazi', 'Zaxira rejasi', 'Reconciliation'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('reconciliation') ||
      lower.includes('solishtirish tekshir') ||
      lower.includes('tafovut') ||
      lower.includes('nomuvofiqlik') ||
      (lower.includes('solishtir') && (lower.includes('kassa') || lower.includes('moliya') || lower.includes('ombor') || lower.includes('baza'))))
  ) {
    intent = 'RECONCILIATION';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Tizim auditi', 'Kassa yakuni', 'Boshqaruv markazi'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('vazifa') ||
      (lower.includes('eslatma') && !/(qoida|eslab\s*qol|biznes\s*qoida|xotira)/i.test(normLower)) ||
      lower.includes('zadacha') ||
      lower.includes('напомни') ||
      lower.includes('создай задачу'))
  ) {
    intent = 'TASK_MANAGEMENT';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Ochiq vazifalar', 'Boshqaruv markazi', 'Kunlik brifing'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('zaxira reja') ||
      lower.includes('qayta buyurtma') ||
      lower.includes('reorder') ||
      lower.includes('nimani zakaz') ||
      lower.includes('nima olish kerak'))
  ) {
    intent = 'SMART_REORDERING';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Kam qolgan tovarlar', 'Yetkazib beruvchilar', '7 kunlik prognoz'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('smena topshir') || lower.includes('handover') || lower.includes('smena yakuni'))
  ) {
    intent = 'SHIFT_HANDOVER';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Kassa yakuni', 'Ochiq vazifalar', 'Reconciliation'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('kassa yop') || lower.includes('z-hisobot') || lower.includes('z report') || lower.includes('kassa yakun') || lower.includes('naqd farq'))
  ) {
    intent = 'POS_CLOSING';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Smena topshirish', 'Bugungi savdo', 'Reconciliation'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('biznes maslahat') || lower.includes('biznes tavsiya') || lower.includes('advisor') || lower.includes('nima tavsiya qilasan'))
  ) {
    intent = 'BUSINESS_ADVICE';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Zaxira rejasi', 'Marja tahlili', '7 kunlik prognoz'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('smart qidir') ||
      lower.includes('hamma joydan qidir') ||
      lower.includes('barcha bo‘limdan') ||
      /^(qidir|izla|top|найди)\s*:/i.test(lower))
  ) {
    intent = 'SMART_SEARCH';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Boshqaruv markazi', 'Reconciliation', 'Kam qolgan tovarlar'];
  } else if (
    intent === 'OTHER' &&
    ((lower.includes('narx') || lower.includes('yaxlit') || lower.includes('marja') || lower.includes('ustama')) &&
      (lower.includes('brend') ||
        lower.includes('kategoriya') ||
        lower.includes('bo‘lim') ||
        lower.includes('yaxlit') ||
        lower.includes('barcha') ||
        lower.includes('hamma') ||
        lower.includes('tannarx asosida') ||
        lower.includes('marja bo‘yicha') ||
        lower.includes('ustama bo‘yicha') ||
        lower.includes('narx tarix') ||
        lower.includes('narxni tikla') ||
        lower.includes('narxni qaytar') ||
        lower.includes('kam marja') ||
        lower.includes('past marja') ||
        lower.includes('zararda') ||
        lower.includes('tannarxi oshgan') ||
        lower.includes('marja tekshir') ||
        percentage !== undefined))
  ) {
    intent = 'PRICE_MANAGER';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Narx tarixi', 'Kam marjali tovarlar', 'Kutilayotgan tasdiqlashlar'];
  }

  // =========================================================================
  // 6. Action Requests (Human-in-the-Loop Approve Workflow!)
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    ((normLower.includes('narx') && (normLower.includes("o'zgartir") || normLower.includes('ozgartir') || normLower.includes('qil') || normLower.includes('tushir') || normLower.includes("ko'tar") || normLower.includes('kotar') || normLower.includes('yangila'))) ||
      ((normLower.includes('promo') || normLower.includes('promokod')) && (normLower.includes('yarat') || normLower.includes('och') || normLower.includes("qo'sh") || normLower.includes('qosh'))) ||
      ((normLower.includes('mahsulot') || normLower.includes('tovar')) && (normLower.includes('yangi') && (normLower.includes("qo'sh") || normLower.includes('qosh') || normLower.includes('yarat')))) ||
      ((normLower.includes('kirim') || normLower.includes('nakladnoy') || normLower.includes('prihod')) && (normLower.includes("qo'sh") || normLower.includes('qosh') || normLower.includes('yarat') || normLower.includes('yoz'))) ||
      ((normLower.includes('hisobdan chiqar') || normLower.includes('write-off') || normLower.includes('writeoff') || normLower.includes('spisaniye')) && amount !== undefined) ||
      ((normLower.includes('keshbek') || normLower.includes('cashback')) && (normLower.includes("qo'sh") || normLower.includes('qosh') || normLower.includes('ber') || normLower.includes('ayir') || normLower.includes('tuzat'))) ||
      (normLower.includes('buyurtma') && (normLower.includes('status') || normLower.includes('holat')) && (normLower.includes("o'zgartir") || normLower.includes('ozgartir') || normLower.includes('qil'))) ||
      ((normLower.includes('yetkazib beruvchi') || normLower.includes("ta'minotchi") || normLower.includes('taminotchi')) && (normLower.includes('buyurtma') || normLower.includes('po ')) && (normLower.includes('yarat') || normLower.includes('tayyorla'))) ||
      ((normLower.includes('banner') || normLower.includes('баннер')) && (normLower.includes('yarat') || normLower.includes("qo'sh") || normLower.includes('qosh') || normLower.includes('tayyorla') || normLower.includes('qil') || normLower.includes('создай') || normLower.includes('yangila') || normLower.includes('tahrirla') || normLower.includes("o'zgartir") || normLower.includes('ozgartir') || normLower.includes('yoq') || normLower.includes("o'chir") || normLower.includes('ochir') || normLower.includes('yop') || normLower.includes('faol') || normLower.includes("ro'yxat") || normLower.includes('royxat') || normLower.includes('удали') || normLower.includes('обнови'))) ||
      ((normLower.includes('flash sale') || normLower.includes('flash-sale') || normLower.includes('tezkor aksiya') || normLower.includes('flesh seyl') || normLower.includes('флеш сейл')) && (normLower.includes('yarat') || normLower.includes("qo'sh") || normLower.includes('qosh') || normLower.includes('boshla') || normLower.includes('yoq') || normLower.includes('qil') || normLower.includes('tayyorla') || normLower.includes('создай'))) ||
      ((normLower.includes('telegram') || normLower.includes('rassilka') || normLower.includes('xabarnoma') || normLower.includes('рассылк')) && (normLower.includes('yubor') || normLower.includes("jo'nat") || normLower.includes('jonat') || normLower.includes('tarqat') || normLower.includes('tayyorla') || normLower.includes('отправ'))) ||
      ((normLower.includes('kombo') || normLower.includes("to'plam") || normLower.includes('toplam') || normLower.includes('bundle') || normLower.includes('komplekt') || normLower.includes('комбо')) && (normLower.includes('yarat') || normLower.includes("qo'sh") || normLower.includes('qosh') || normLower.includes('qil') || normLower.includes('tayyorla') || normLower.includes("ro'yxat") || normLower.includes('royxat') || normLower.includes('создай'))) ||
      ((normLower.includes('kategoriya') || normLower.includes("bo'lim") || normLower.includes('bolim') || normLower.includes('категори')) && (normLower.includes('yarat') || normLower.includes("qo'sh") || normLower.includes('qosh') || normLower.includes('tahrirla') || normLower.includes("o'zgartir") || normLower.includes('ozgartir') || normLower.includes('yashir') || normLower.includes('создай'))) ||
      ((normLower.includes('mahsulot') || normLower.includes('tovar')) && (normLower.includes('yashir') || normLower.includes('sotuvdan ol') || normLower.includes('sotuvga chiqar') || normLower.includes('sotuvga qaytar') || normLower.includes('спрячь') || normLower.includes('скрой'))) ||
      ((normLower.includes('kuryer') || normLower.includes('курьер')) && (normLower.includes('biriktir') || normLower.includes('tayinla') || normLower.includes('ber') || normLower.includes('topshir') || normLower.includes('назнач') || normLower.includes("ro'yxat") || normLower.includes('royxat'))) ||
      ((normLower.includes('yetkazib berish') || normLower.includes('dostavka') || normLower.includes('доставк')) && (normLower.includes('narx') || normLower.includes('tarif') || normLower.includes('bepul') || normLower.includes('chegara') || normLower.includes("o'zgartir") || normLower.includes('ozgartir') || normLower.includes('qil'))) ||
      ((normLower.includes('sharh') || normLower.includes('otziv') || normLower.includes('izoh') || normLower.includes('отзыв')) && (normLower.includes('yomon') || normLower.includes('javob') || normLower.includes('yashir') || normLower.includes("o'chir") || normLower.includes('spam') || normLower.includes('tekshir') || normLower.includes("ko'rsat") || normLower.includes('korsat') || normLower.includes('javobsiz'))) ||
      ((normLower.includes('brifing') || normLower.includes('hisobot')) && (normLower.includes('telegram') || normLower.includes('har kuni') || normLower.includes('ertalab') || normLower.includes('kechqurun') || normLower.includes('avtomatik'))) ||
      ((normLower.includes("ta'minotchi") || normLower.includes('taminotchi') || normLower.includes('yetkazib beruvchi') || normLower.includes('firma')) && (normLower.includes('qarz') || normLower.includes("to'la") || normLower.includes('tola') || normLower.includes('yop'))) ||
      ((normLower.includes('xarajat') || normLower.includes('svet') || normLower.includes('elektr') || normLower.includes('ijara') || normLower.includes('arenda') || normLower.includes('kommunal')) && (normLower.includes("to'la") || normLower.includes('tola') || normLower.includes('yoz') || normLower.includes('kirit') || normLower.includes("qo'sh") || normLower.includes('qosh') || amount !== undefined)) ||
      ((normLower.includes("yo'qolgan") || normLower.includes('yoqolgan') || normLower.includes('uxlab qolgan') || normLower.includes('qaytarish kampaniya') || normLower.includes('win-back') || normLower.includes('xarid qilmagan')) && normLower.includes('mijoz')) ||
      ((normLower.includes('tavsif') || normLower.includes('opisanie') || normLower.includes('seo')) && (normLower.includes("yo'q") || normLower.includes('yoq') || normLower.includes('kam') || normLower.includes("to'ldir") || normLower.includes('toldir') || normLower.includes('yoz'))) ||
      (normLower.includes('csv') || (normLower.includes('excel') && normLower.includes('narx'))) ||
      (normLower.includes('zaxira nusxa') || normLower.includes('backup') || normLower.includes('bekap') || normLower.includes('бэкап')) ||
      (normLower.includes('referal') || normLower.includes('referral') || normLower.includes("do'stini taklif") || normLower.includes('реферал')) ||
      (normLower.includes('rasm qidir') || normLower.includes('rasmsiz') || normLower.includes('rasm top') || normLower.includes('dublikat') || normLower.includes('duplikat')) ||
      ((normLower.includes('vaucher') || normLower.includes('voucher') || normLower.includes('ваучер')) && (normLower.includes('yarat') || normLower.includes('och') || normLower.includes("qo'sh") || normLower.includes('qosh') || normLower.includes("ro'yxat") || normLower.includes('holat'))) ||
      ((normLower.includes('buyurtma xat') || normLower.includes('po ')) && (normLower.includes('tayyorla') || normLower.includes('guruh') || normLower.includes('ta\'minotchi') || normLower.includes('taminotchi'))) ||
      ((normLower.includes('kassir') || normLower.includes('smena') || normLower.includes('kassa')) && (normLower.includes('tafovut') || normLower.includes('bekor') || normLower.includes('audit') || normLower.includes('tekshir'))) ||
      ((normLower.includes('qaytar') || normLower.includes('vozvrat') || normLower.includes('возврат')) && (normLower.includes('buyurtma') || normLower.includes('chek') || normLower.includes('nuqson') || normLower.includes('hujjat') || amount !== undefined)) ||
      ((normLower.includes('filial') || normLower.includes('branch')) && (normLower.includes('solishtir') || normLower.includes('taqqos') || normLower.includes('hisobot'))) ||
      (normLower.includes('abc') || normLower.includes("o'lik zaxira") || normLower.includes('olik zaxira') || normLower.includes('eng band soat') || normLower.includes('pik soat') || normLower.includes('dead stock')) ||
      (normLower.includes('printer') || normLower.includes('incident') || normLower.includes('apple shortcut') || normLower.includes('siri') || normLower.includes('iphone ovoz')) ||
      (normLower.includes('ertalabki tekshiruv') || normLower.includes('haftalik nazorat') || normLower.includes('makro')) ||
      ((normLower.includes('ish vaqti') || normLower.includes('profilaktika') || normLower.includes("do'kon sozlama") || normLower.includes('dokon sozlama') || normLower.includes('telefon raqam')) && (normLower.includes("o'zgartir") || normLower.includes('ozgartir') || normLower.includes('qil') || normLower.includes('yoq') || normLower.includes("o'chir") || normLower.includes('ochir') || normLower.includes("ko'rsat") || normLower.includes('korsat'))) ||
      (normLower.includes('shaxsiy telegram') || (normLower.includes('mijoz') && (normLower.includes('deb yoz') || normLower.includes('xabar yubor')))) ||
      (normLower.includes('terminal') || normLower.includes('waybill') || normLower.includes('ocr')) ||
      (normLower.includes('chop et') || normLower.includes('test chek') || normLower.includes('print qil')) ||
      (normLower.includes('test ma') && (normLower.includes('tozala') || normLower.includes('uchir') || normLower.includes("o'chir") || normLower.includes('tekshir'))) ||
      (normLower.includes('bulut sinxron') || normLower.includes('cloud sync')) ||
      ((normLower.includes('kuryer') || normLower.includes('kassir') || normLower.includes('xodim')) && (normLower.includes("ro'yxat") || normLower.includes('royxat') || normLower.includes('blokla') || normLower.includes('faol') || normLower.includes('ishdan'))) ||
      ((normLower.includes('qoida') || normLower.includes('eslatma')) && (normLower.includes('saqla') || normLower.includes('eslab qol') || normLower.includes("ko'rsat") || normLower.includes('korsat') || normLower.includes('past qilma'))))
  ) {
    intent = 'ACTION_REQUEST';
    isSaharBusiness = true;
    needsTools = true;
    if (normLower.includes('banner') || normLower.includes('баннер')) {
      if (normLower.includes("o'chir") || normLower.includes('ochir') || normLower.includes('удали')) {
        actionHint = normLower.includes('butunlay') || normLower.includes('удали') ? 'DELETE_BANNER' : 'UPDATE_BANNER';
      } else if (normLower.includes('yangila') || normLower.includes('tahrirla') || normLower.includes("o'zgartir") || normLower.includes('ozgartir') || normLower.includes('yoq') || normLower.includes('yop') || normLower.includes('faol') || normLower.includes('обнови')) {
        actionHint = 'UPDATE_BANNER';
      } else {
        actionHint = 'CREATE_BANNER';
      }
    } else if (normLower.includes('flash sale') || normLower.includes('flash-sale') || normLower.includes('tezkor aksiya') || normLower.includes('flesh seyl') || normLower.includes('флеш сейл')) {
      actionHint = 'CREATE_FLASH_SALE';
    } else if ((normLower.includes("ta'minotchi") || normLower.includes('taminotchi') || normLower.includes('yetkazib beruvchi') || normLower.includes('firma')) && (normLower.includes('qarz') || normLower.includes("to'la") || normLower.includes('tola') || normLower.includes('yop'))) {
      actionHint = 'PAY_SUPPLIER_DEBT';
    } else if (normLower.includes('xarajat') || normLower.includes('svet') || normLower.includes('elektr') || normLower.includes('ijara') || normLower.includes('arenda') || normLower.includes('kommunal')) {
      actionHint = 'CREATE_EXPENSE_FROM_DOC';
    } else if (normLower.includes('kombo') || normLower.includes("to'plam") || normLower.includes('toplam') || normLower.includes('bundle') || normLower.includes('komplekt') || normLower.includes('комбо')) {
      actionHint = 'CREATE_BUNDLE';
    } else if (normLower.includes('kategoriya') || normLower.includes("bo'lim") || normLower.includes('bolim') || normLower.includes('категори')) {
      actionHint = normLower.includes('tahrirla') || normLower.includes("o'zgartir") || normLower.includes('ozgartir') || normLower.includes('yashir') ? 'UPDATE_CATEGORY' : 'CREATE_CATEGORY';
    } else if (normLower.includes('kuryer') || normLower.includes('курьер')) {
      actionHint = 'ASSIGN_COURIER';
    } else if (normLower.includes('yetkazib berish') || normLower.includes('dostavka') || normLower.includes('доставк')) {
      actionHint = 'UPDATE_DELIVERY_CONFIG';
    } else if (normLower.includes('sharh') || normLower.includes('otziv') || normLower.includes('отзыв')) {
      actionHint = 'MODERATE_REVIEW';
    } else if ((normLower.includes('brifing') || normLower.includes('hisobot')) && (normLower.includes('telegram') || normLower.includes('har kuni') || normLower.includes('ertalab') || normLower.includes('kechqurun') || normLower.includes('avtomatik'))) {
      actionHint = 'CONFIGURE_DAILY_BRIEFING';
    } else if (normLower.includes('telegram') || normLower.includes('rassilka') || normLower.includes('xabarnoma') || normLower.includes("yo'qolgan mijoz") || normLower.includes('xarid qilmagan') || normLower.includes('win-back') || normLower.includes('рассылк')) {
      actionHint = 'SEND_TELEGRAM_BROADCAST';
    } else if (normLower.includes('ish vaqti') || normLower.includes('profilaktika') || normLower.includes("do'kon sozlama") || normLower.includes('dokon sozlama')) {
      actionHint = 'UPDATE_STORE_SETTINGS';
    } else if (normLower.includes('shaxsiy telegram') || (normLower.includes('mijoz') && (normLower.includes('deb yoz') || normLower.includes('xabar yubor')))) {
      actionHint = 'SEND_DIRECT_TELEGRAM_MESSAGE';
    } else if (normLower.includes('chop et') || normLower.includes('test chek') || normLower.includes('print qil')) {
      actionHint = 'TRIGGER_PRINT_JOB';
    } else if (normLower.includes('test ma') && (normLower.includes('tozala') || normLower.includes("o'chir"))) {
      actionHint = 'CLEANUP_TEST_DATA';
    } else if ((normLower.includes('qoida') || normLower.includes('eslab qol')) && (normLower.includes('saqla') || normLower.includes('past qilma') || normLower.includes('eslab qol'))) {
      actionHint = 'SAVE_BUSINESS_RULE';
    } else if ((normLower.includes('kuryer') || normLower.includes('kassir') || normLower.includes('xodim')) && (normLower.includes('blokla') || normLower.includes('faol') || normLower.includes('ishdan'))) {
      actionHint = 'UPDATE_STAFF_STATUS';
    } else if (normLower.includes('zaxira nusxa') || normLower.includes('backup') || normLower.includes('bekap') || normLower.includes('бэкап')) {
      actionHint = 'CREATE_SYSTEM_BACKUP';
    } else if ((normLower.includes('qaytar') || normLower.includes('vozvrat') || normLower.includes('возврат')) && (normLower.includes('buyurtma') || normLower.includes('chek') || normLower.includes('nuqson') || normLower.includes('hujjat'))) {
      actionHint = 'RECORD_RETURN_DOC';
    } else if (normLower.includes('referal') || normLower.includes('referral') || normLower.includes("do'stini taklif") || normLower.includes('реферал')) {
      actionHint = 'UPDATE_REFERRAL_SETTINGS';
    } else if (normLower.includes('rasm qidir') || normLower.includes('rasmsiz') || normLower.includes('rasm top') || normLower.includes('dublikat') || normLower.includes('duplikat')) {
      actionHint = 'FIND_PRODUCT_IMAGE_SUGGESTIONS';
    } else if ((normLower.includes('cashback') || normLower.includes('keshbek') || normLower.includes('bonus')) && (normLower.includes('foiz') || normLower.includes('sozlama') || normLower.includes('qoida') || normLower.includes("o'zgartir") || normLower.includes('ozgartir'))) {
      actionHint = 'UPDATE_CASHBACK_SETTINGS';
    } else if (normLower.includes('muddati') || normLower.includes('yaroqlilik') || normLower.includes('markdown') || normLower.includes('срок годности')) {
      actionHint = 'BULK_PRICE_UPDATE';
    } else if (normLower.includes('tavsif') || normLower.includes('seo') || normLower.includes('описани')) {
      actionHint = 'UPDATE_PRODUCT';
    } else if (normLower.includes('yashir') || normLower.includes('sotuvdan ol') || normLower.includes('sotuvga chiqar') || normLower.includes('sotuvga qaytar') || normLower.includes('спрячь') || normLower.includes('скрой')) {
      actionHint = 'TOGGLE_PRODUCT_AVAILABILITY';
    } else if (normLower.includes('narx')) actionHint = 'CHANGE_PRICE';
    else if (normLower.includes('promo') || normLower.includes('vaucher') || normLower.includes('voucher') || normLower.includes('ваучер')) actionHint = 'CREATE_PROMO_CODE';
    else if (normLower.includes('hisobdan chiqar') || normLower.includes('write')) actionHint = 'INVENTORY_WRITEOFF';
    else if (normLower.includes('kirim') || normLower.includes('nakladnoy')) actionHint = 'INVENTORY_INBOUND';
    else if (normLower.includes('keshbek') || normLower.includes('cashback')) actionHint = 'ADJUST_CASHBACK';
    else if (normLower.includes('status') || normLower.includes('holat')) actionHint = 'CHANGE_ORDER_STATUS';
    else if (normLower.includes('yetkazib') || normLower.includes("ta'minotchi") || normLower.includes('taminotchi') || normLower.includes('buyurtma xati') || normLower.includes('po ')) actionHint = 'PREPARE_SUPPLIER_PO';
    else actionHint = 'CREATE_PRODUCT';
    suggestedFollowUps = ['Kutilayotgan amallarni ko‘rish', 'Bugungi savdo', 'Ombor qoldig‘i'];
  }

  // =========================================================================
  // 6B. Self-Learning Knowledge Corrections & Admin Teaching
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (/(bu noto'g'ri|noto'g'ri|xato aytding|tuzatib qo'y)/i.test(normLower) ||
      (/(aslida|to'g'risi)/i.test(normLower) && !normLower.endsWith('?')))
  ) {
    intent = 'KNOWLEDGE_CORRECTION';
    isSaharBusiness = true;
    needsTools = false;
    suggestedFollowUps = ['Bilim Markazini ko‘rish', 'Keshbek qoidasini tekshir'];
  } else if (
    intent === 'OTHER' &&
    (((normLower.includes('chegirma') || normLower.includes('aksiya') || normLower.includes('skidka')) &&
      !normLower.endsWith('?') &&
      !normLower.includes('qancha') &&
      !normLower.includes('necha') &&
      !normLower.includes('qanday') &&
      /(qoidasini qo'sh|qoidasini kirit|qoida qo'sh|qoida yarat|chegirma berish|agar mijoz|olsa \d+)/i.test(normLower)) ||
      (/(sotib olamiz|sotib olaman|kelish narxi|xarid narxi)/i.test(normLower) &&
        !normLower.endsWith('?') &&
        !normLower.includes('qancha') &&
        !normLower.includes('necha')) ||
      /^(eslab qol|qoida:|bizning qoida|har doim|esda tut)/i.test(normLower) ||
      (/(ta'minotchi|yetkazib beruvchi|ish vaqti|yetkazib berish)/i.test(normLower) &&
        text.length >= 20 &&
        !normLower.endsWith('?') &&
        !normLower.includes('statistika') &&
        !normLower.includes('qarz') &&
        !normLower.includes('holati')))
  ) {
    intent = 'KNOWLEDGE_LEARNING';
    isSaharBusiness = true;
    needsTools = false;
    suggestedFollowUps = ['Bilim Markazini ko‘rish', 'Tasdiqlash navbatini tekshir'];
  } else if (
    intent === 'OTHER' &&
    (normLower.includes('chegirma') ||
      normLower.includes('qoida') ||
      normLower.includes('aksiya') ||
      normLower.includes('skidka')) &&
    (normLower.endsWith('?') ||
      normLower.includes('qancha') ||
      normLower.includes('necha') ||
      normLower.includes('qanday') ||
      normLower.includes('bormi') ||
      normLower.includes('beriladi'))
  ) {
    intent = 'KNOWLEDGE_QUERY';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Bilim Markazini ko‘rish', 'Mahsulot narxlari'];
  }

  // =========================================================================
  // 7. Report Generation (REPORT_GENERATION)
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('hisobot') || lower.includes('отчет') || lower.includes('report') || lower.includes('excel') || lower.includes('csv')) &&
    (lower.includes('yarat') || lower.includes('tayyorla') || lower.includes('tuz') || lower.includes('yukla') || lower.includes('chiqar') || lower.includes('ber') || lower.includes('kunlik') || lower.includes('haftalik') || lower.includes('oylik') || lower.includes('excel') || lower.includes('csv'))
  ) {
    intent = 'REPORT_GENERATION';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Oylik moliyaviy hisobot', 'Ombor qoldiqlari hisoboti', 'Kassa smenalari hisoboti'];
  }

  // =========================================================================
  // 8. Forecast & Demand Prediction (BUSINESS_FORECAST)
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('prognoz') || lower.includes('bashorat') || lower.includes('forecast') || lower.includes('прогноз') || lower.includes('qachon tugaydi') || lower.includes('kelgusi 7 kun'))
  ) {
    intent = 'BUSINESS_FORECAST';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Kam qolgan tovarlar', 'Oxirgi 30 kun dinamikasi', 'Yetkazib beruvchilar qarzi'];
  }

  // =========================================================================
  // 9. Courier Tracking & Delivery Assignments
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('kuryer') || lower.includes('курьер') || lower.includes('yetkazish statistikasi') || lower.includes('yetkazib berish holati'))
  ) {
    intent = 'COURIER_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Faol kuryerlar ro‘yxati', 'Kechikayotgan buyurtmalar', 'Bugungi savdo'];
  }

  // =========================================================================
  // 10. Order Lookup & Order Stats
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (orderId || (lower.includes('buyurtma') && (lower.includes('qayerda') || lower.includes('holati') || /\d+/.test(lower))))
  ) {
    intent = 'ORDER_LOOKUP';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Kuryer qayerda?', 'Buyurtmalar statistikasi', 'Bugungi savdo'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('buyurtmalar') || lower.includes('nechta buyurtma') || lower.includes('bekor qilingan'))
  ) {
    intent = 'ORDER_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Kuryerlar holati', 'O‘rtacha chek', 'Bugungi savdo'];
  }

  // =========================================================================
  // 11. POS & Cash Register Shifts
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('smena') || lower.includes('kassa') || lower.includes('kassir') || lower.includes('pos') || lower.includes('naqd va karta') || lower.includes('shaxsiy savdo'))
  ) {
    intent = 'POS_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Bugungi cheklar soni', 'Kam qolgan mahsulotlar', 'Kassir hisoboti yaratish'];
  }

  // =========================================================================
  // 12. Suppliers & Debts
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('yetkazib beruvchi') || lower.includes('ta’minotchi') || lower.includes('taminotchi') || lower.includes('postavshik') || lower.includes('поставщик') || lower.includes('supplier') || lower.includes('kreditor qarz'))
  ) {
    intent = 'SUPPLIER_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Yetkazib beruvchilar hisoboti', 'Kam qolgan mahsulotlar', 'Yangi xarid buyurtmasi (PO)'];
  }

  // =========================================================================
  // 13. Low Stock / Expiry / Inventory Valuation
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    ((lower.includes('kam') && (lower.includes('mahsulot') || lower.includes('tovar') || lower.includes('ombor') || lower.includes('qoldiq'))) ||
      lower.includes('kam qolgan') ||
      lower.includes('tugayotgan') ||
      lower.includes('defitsit') ||
      lower.includes('qoldiq kam') ||
      lower.includes('tugagan'))
  ) {
    intent = 'LOW_STOCK';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Muddati o‘tayotgan partiyalar', 'Ombor qiymati', 'Top mahsulotlar zaxirasi'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('ombor') || lower.includes('partiya') || lower.includes('yaroqlilik') || lower.includes('muddati') || lower.includes('sklad') || lower.includes('склад'))
  ) {
    intent = 'INVENTORY_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Kam qolgan tovarlar', 'Ombor hisobotini yuklab olish', 'Tizim auditi'];
  }

  // =========================================================================
  // 14. Top Selling & Product Analysis
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('eng ko‘p sotil') || lower.includes('eng kop sotil') || lower.includes('top sotil') || lower.includes('top mahsulot') || lower.includes('xit mahsulot') || lower.includes('ko‘p sotilgan') || lower.includes('kop sotilgan'))
  ) {
    intent = 'TOP_SELLING_PRODUCTS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Ularning ombor qoldig‘i', 'Kategoriyalar marjasi', 'Kam sotilayotgan tovarlar'];
  } else if (
    intent === 'OTHER' &&
    !normLower.includes('foyda') &&
    !normLower.includes('marja') &&
    !normLower.includes('daromad') &&
    (productQuery ||
      lower.includes('eng kam sotil') ||
      lower.includes('eng ko‘p qidir') ||
      lower.includes('eng kop qidir') ||
      lower.includes('kategoriya') ||
      ((normLower.includes('narxi') || normLower.includes('tannarxi') || normLower.includes('sotib olish')) &&
        (normLower.includes('qancha') || normLower.includes('necha'))) ||
      lower.includes('shtrix'))
  ) {
    intent = 'PRODUCT_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Top sotilgan mahsulotlar', 'Kam qolgan tovarlar', 'Kategoriyalar bo‘yicha foyda'];
  }

  // =========================================================================
  // 15. Cashback & Customers
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('keshbek') || lower.includes('cashback') || lower.includes('кешбэк') || lower.includes('sodiqlik'))
  ) {
    intent = 'CASHBACK_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['VIP mijozlar ro‘yxati', 'Keshbek hisobotini yaratish', 'Mijozlar statistikasi'];
  } else if (
    intent === 'OTHER' &&
    !normLower.includes('chegirma') &&
    !normLower.includes('qoida') &&
    !normLower.includes('aksiya') &&
    (lower.includes('mijoz') || lower.includes('vip') || lower.includes('botga kir') || lower.includes('konversiya') || lower.includes('клиент'))
  ) {
    intent = 'CUSTOMER_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Keshbek statistikasi', 'Mijozlar hisoboti', 'Takroriy xarid foizi'];
  }

  // =========================================================================
  // 16. Financial Summary / Profit / Expenses
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('xarajat') || lower.includes('rasxod') || lower.includes('opex') || lower.includes('oilaviy'))
  ) {
    intent = 'EXPENSE_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Sof biznes foydasi', 'Moliyaviy hisobot yaratish', 'Yetkazib beruvchi qarzlari'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('moliyaviy') || lower.includes('moliya') || lower.includes('kassa oqim') || lower.includes('p&l') || lower.includes('balans'))
  ) {
    intent = 'FINANCIAL_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Xarajatlar tahlili', 'Sof foyda hisobotini yukla', 'Oylik marja'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('foyda') || lower.includes('sof foyda') || lower.includes('marja') || lower.includes('daromad') || lower.includes('cogs') || lower.includes('прибыль'))
  ) {
    intent = 'PROFIT_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['To‘liq moliyaviy tahlil', 'Xarajatlar tahlili', 'Bugungi savdo'];
  }

  // =========================================================================
  // 17. Sales Comparison, Analysis & Daily/Period Sales
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower.includes('solishtir') || (lower.includes('kecha') && (lower.includes('savdo') || lower.includes('tushum'))))
  ) {
    intent = 'SALES_COMPARISON';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Farqi qancha?', 'Foizda-chi?', 'Sof foydani hisobla', 'Haftalik natija'];
  } else if (
    intent === 'OTHER' &&
    ((amount !== undefined && (lower.includes('savdo') || lower.includes('tushum')) && (lower.includes('nima deysan') || lower.includes('qanday') || lower.includes('yomon') || lower.includes('yaxshi'))) ||
      lower.includes('savdo yomon') ||
      lower.includes('savdo yaxshi') ||
      lower.includes('savdo tahlil') ||
      (period && period !== 'today' && (lower.includes('savdo') || lower.includes('tushum') || lower.includes('dinamika'))))
  ) {
    intent = 'SALES_ANALYSIS';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Kecha bilan solishtir', 'Sof foydani ko‘rish', '7 kunlik prognoz', 'Top mahsulotlar'];
  } else if (
    intent === 'OTHER' &&
    (lower.includes('bugun') || lower.includes('savdo') || lower.includes('tushum') || lower.includes('chek') || lower.includes('продаж')) &&
    (lower.includes('savdo') || lower.includes('tushum') || lower.includes('kassa') || lower.includes('chek') || lower.includes('buyurtma') || lower.includes('продаж'))
  ) {
    intent = 'DAILY_SALES';
    isSaharBusiness = true;
    needsTools = true;
    suggestedFollowUps = ['Kecha bilan solishtirish', 'Bugungi sof foyda', 'Eng ko‘p sotilganlar', 'Omborda kam qolganlar'];
  }

  // =========================================================================
  // 18. Greetings, Open-Domain Conversation & Universal GENERAL_QUESTION (NO DB tools!)
  // =========================================================================
  else if (
    intent === 'OTHER' &&
    (lower === 'salom' ||
      lower.startsWith('salom') ||
      lower.includes('qalaysan') ||
      lower.includes('assalomu alaykum') ||
      lower.includes('privet') ||
      lower.includes('hello') ||
      /(shunchaki.*suhbat|men bilan suhbatlash|gaplashib o'tir|zerikdim|suhbatlashaylik|do'stona suhbat)/i.test(normLower))
  ) {
    intent = 'CASUAL_CONVERSATION';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = [
      'Qiziqarli tarixiy voqea aytib ber',
      'Bugun Chirchiqda ob-havo qanday?',
      'Sun’iy intellekt kelajagi haqida gaplashamiz',
    ];
  }

  if (intent === 'OTHER') {
    intent = 'GENERAL_QUESTION';
    isSaharBusiness = false;
    needsTools = false;
    suggestedFollowUps = ['Tarixiy faktlar', 'Bugungi yangiliklar', 'O‘zbekiston qonunchiligi'];
  }

  let invoiceFilter: ClassifiedMessage['extractedEntities']['invoiceFilter'];
  if (intent === 'INVOICE_PROCESSING') {
    if (lower.includes('yangi mahsulot') || lower.includes('ajrat')) {
      invoiceFilter = 'new_products';
    } else if (lower.includes('oshgan') || lower.includes('solishtir') || lower.includes('narx')) {
      invoiceFilter = 'price_increased';
    } else if (lower.includes('xato') || lower.includes('tekshir') || lower.includes('dublikat')) {
      invoiceFilter = 'errors';
    } else if (lower.includes('noaniq')) {
      invoiceFilter = 'ambiguous';
    } else {
      invoiceFilter = 'all';
    }
  }

  return {
    intent,
    confidence: 0.95,
    isSaharBusiness,
    needsTools,
    language,
    extractedEntities: {
      amount,
      percentage,
      orderId,
      productQuery: productQuery || (lastUserMsg ? undefined : undefined),
      period,
      reportType,
      promoCode,
      days,
      invoiceFilter,
      followUpSubject,
      actionHint,
    },
    isFollowUp,
    suggestedFollowUps,
  };
}
