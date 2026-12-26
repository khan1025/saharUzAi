/**
 * SAHAR.UZ Universal Latin & Cyrillic Product Name Normalizer & Transliteration Service
 *
 * Implements:
 * 1. Bi-directional Uzbek & Russian Latin <-> Cyrillic transliteration
 * 2. Brand name preservation (e.g., Натурелла -> Naturella, Кока-Кола -> Coca-Cola, etc.)
 * 3. Unit normalization (гр/г -> gr, кг -> kg, л/литр -> l, шт/штук -> dona, etc.)
 * 4. Canonical Latin product name generation (Database stores Latin canonical name)
 * 5. Bi-directional search variant generator for instant multi-script matching
 * 6. Multilingual display name formatting
 */

import { Product } from '../types/index';

export const CYRILLIC_CHAR_REGEX = /[\u0400-\u04FF]/;

/**
 * Checks whether the input string contains Cyrillic characters
 */
export function hasCyrillic(text: string): boolean {
  if (!text) return false;
  return CYRILLIC_CHAR_REGEX.test(text);
}

/**
 * Known grocery, household, and food brands dictionary.
 * Maps Cyrillic spellings to authoritative official Latin branding.
 */
const BRAND_PRESERVATION_MAP: Record<string, string> = {
  // Groceries & Canned Goods
  натурелла: 'Naturella',
  naturella: 'Naturella',
  бонподар: 'Bonpodar',
  бондюэль: 'Bonduelle',
  бондюель: 'Bonduelle',
  глобус: 'Globus',
  махеев: 'Maheev',
  махеевъ: 'Maheev',
  максма: 'Maxma',
  макфа: 'Makfa',
  щебекино: 'Shebekino',
  барилла: 'Barilla',
  хайнц: 'Heinz',
  чумак: 'Chumak',
  балтимор: 'Baltimor',
  кухмастер: 'Kuxmaster',
  дядяваня: 'Dyadya Vanya',
  'дядя ваня': 'Dyadya Vanya',

  // Beverages & Drinks
  кокакола: 'Coca-Cola',
  'кока кола': 'Coca-Cola',
  'кока-кола': 'Coca-Cola',
  кола: 'Cola',
  coca: 'Coca-Cola',
  cocacola: 'Coca-Cola',
  'coca-cola': 'Coca-Cola',
  пепси: 'Pepsi',
  pepsi: 'Pepsi',
  фанта: 'Fanta',
  fanta: 'Fanta',
  спрайт: 'Sprite',
  sprite: 'Sprite',
  монтелла: 'Montella',
  montella: 'Montella',
  липтон: 'Lipton',
  нескафе: 'Nescafe',
  якобс: 'Jacobs',
  чёрнаякарта: 'Chornaya Karta',
  'черная карта': 'Chornaya Karta',
  жардин: 'Jardin',
  монарх: 'Monarch',
  сок: 'Sok',
  добрый: 'Dobriy',
  добрая: 'Dobraya',
  'сочная долина': 'Sochnaya Dolina',
  сочнаядолина: 'Sochnaya Dolina',
  денек: 'Denek',
  блiss: 'Bliss',
  блисс: 'Bliss',
  гидролайф: 'Hydrolife',
  nestle: 'Nestle',
  нестле: 'Nestle',
  несквик: 'Nesquik',
  решайт: 'Reshait',
  flash: 'Flash',
  флеш: 'Flash',
  флэш: 'Flash',
  адреналин: 'Adrenaline Rush',
  редбулл: 'Red Bull',
  'ред булл': 'Red Bull',

  // Confectionery & Snacks
  сникers: 'Snickers',
  сникерс: 'Snickers',
  марси: 'Mars',
  марс: 'Mars',
  баунти: 'Bounty',
  твикс: 'Twix',
  киткат: 'KitKat',
  'кит кат': 'KitKat',
  киндер: 'Kinder',
  альпенгольд: 'Alpen Gold',
  'альпен гольд': 'Alpen Gold',
  альпен: 'Alpen Gold',
  милка: 'Milka',
  миллениум: 'Millennium',
  рошен: 'Roshen',
  чокопай: 'Choco Pie',
  'чоко пай': 'Choco Pie',
  орео: 'Oreo',
  лейс: 'Lays',
  лэйс: 'Lays',
  lays: 'Lays',
  читос: 'Cheetos',
  доритос: 'Doritos',
  хрустим: 'Xrusteam',
  сладок: 'Sladok',
  панки: 'Pankie',
  окейк: 'Okeyk',
  бодом: 'Bodom',
  тошқурт: 'Toshqurt',
  тошкурт: 'Toshqurt',
  рольфи: 'Rolfi',

  // Household & Hygiene
  фери: 'Fairy',
  фэйри: 'Fairy',
  фейри: 'Fairy',
  ариель: 'Ariel',
  ариэль: 'Ariel',
  тайд: 'Tide',
  персил: 'Persil',
  доместос: 'Domestos',
  комета: 'Comet',
  миф: 'Mif',
  колгейт: 'Colgate',
  аквафреш: 'Aquafresh',
  блендамед: 'Blend-a-med',
  памперс: 'Pampers',
  хаггис: 'Huggies',

  // Grocery brands
  роллтон: 'Rollton',
  доширак: 'Doshirak',
};

/**
 * Cyrillic to Latin character mappings
 */
const CYRILLIC_TO_LATIN_MAP: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'x',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  // Uzbek Cyrillic specific characters
  ў: "o'",
  ғ: "g'",
  қ: 'q',
  ҳ: 'h',
};

/**
 * Latin to Cyrillic multi-char mapping
 */
const LATIN_MULTI_TO_CYRILLIC: [RegExp, string][] = [
  [/sh/gi, 'ш'],
  [/ch/gi, 'ч'],
  [/yo/gi, 'ё'],
  [/yu/gi, 'ю'],
  [/ya/gi, 'я'],
  [/ts/gi, 'ц'],
  [/ye/gi, 'е'],
  [/o['`‘ʼʻ]/gi, 'ў'],
  [/g['`‘ʼʻ]/gi, 'ғ'],
];

/**
 * Latin single char to Cyrillic mapping
 */
const LATIN_TO_CYRILLIC_MAP: Record<string, string> = {
  a: 'а',
  b: 'б',
  v: 'в',
  w: 'в',
  g: 'г',
  d: 'д',
  e: 'е',
  j: 'ж',
  z: 'з',
  i: 'и',
  y: 'й',
  k: 'к',
  q: 'қ',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о',
  p: 'п',
  r: 'р',
  s: 'с',
  t: 'т',
  u: 'у',
  f: 'ф',
  x: 'х',
  h: 'ҳ',
  c: 'к',
};

/**
 * Common unit abbreviations standardization
 */
function normalizeUnitsInText(text: string): string {
  if (!text) return '';
  let str = text;

  // Standardize weight/quantity units:
  // "400 гр", "400гр", "400 г.", "400г" -> "400 gr"
  str = str.replace(/(\d+)\s*(?:гр|г\.|гр\.|г)\b/gi, '$1 gr');
  // "1.5 кг", "1.5кг", "1.5 кг." -> "1.5 kg"
  str = str.replace(/(\d+(?:[.,]\d+)?)\s*(?:кг|кг\.)\b/gi, '$1 kg');
  // "0.45 л", "0.45л", "0.45 л." -> "0.45 l"
  str = str.replace(/(\d+(?:[.,]\d+)?)\s*(?:л|л\.|литр|литров)\b/gi, '$1 l');
  // "500 мл", "500мл" -> "500 ml"
  str = str.replace(/(\d+)\s*(?:мл|мл\.)\b/gi, '$1 ml');
  // "24 шт", "24шт", "24 шт." -> "24 dona"
  str = str.replace(/(\d+)\s*(?:шт|шт\.|штук)\b/gi, '$1 dona');
  // "3 кор", "3 кор." -> "3 karobka"
  str = str.replace(/(\d+)\s*(?:кор|кор\.|коробка)\b/gi, '$1 karobka');
  // "5 пач", "5 пач." -> "5 pachka"
  str = str.replace(/(\d+)\s*(?:пач|пач\.|пачка)\b/gi, '$1 pachka');

  return str;
}

/**
 * Converts Cyrillic word to Latin with contextual rules (e.g. Е/е at word boundary)
 */
function transliterateCyrillicWord(word: string): string {
  if (!word) return '';

  const lowerWord = word.toLowerCase();
  // Check known brand mapping first
  if (BRAND_PRESERVATION_MAP[lowerWord]) {
    const brand = BRAND_PRESERVATION_MAP[lowerWord];
    return matchCase(word, brand);
  }

  const isUpper = word === word.toUpperCase() && word.length > 1;
  const isTitle = word[0] === word[0].toUpperCase() && word.slice(1) === word.slice(1).toLowerCase();

  let result = '';
  const len = word.length;
  const vowels = new Set(['а', 'е', 'ё', 'и', 'о', 'у', 'э', 'ю', 'я', 'ў', 'ы']);

  for (let i = 0; i < len; i++) {
    const char = word[i];
    const lower = char.toLowerCase();
    const prevChar = i > 0 ? word[i - 1].toLowerCase() : '';
    const nextChar = i < len - 1 ? word[i + 1].toLowerCase() : '';

    // Contextual Е / е
    if (lower === 'е') {
      if (i === 0 || vowels.has(prevChar) || prevChar === 'ъ' || prevChar === 'ь') {
        result += char === 'Е' ? 'Ye' : 'ye';
      } else {
        result += char === 'Е' ? 'E' : 'e';
      }
      continue;
    }

    // Contextual Ь before vowels (e.g. печенье -> pechenye)
    if (lower === 'ь' && vowels.has(nextChar)) {
      result += 'y';
      continue;
    }

    // Standard lookup
    if (CYRILLIC_TO_LATIN_MAP[lower] !== undefined) {
      const mapped = CYRILLIC_TO_LATIN_MAP[lower];
      if (char === char.toUpperCase()) {
        result += isUpper ? mapped.toUpperCase() : mapped.charAt(0).toUpperCase() + mapped.slice(1);
      } else {
        result += mapped;
      }
    } else {
      result += char;
    }
  }

  if (isTitle && result.length > 0) {
    return result.charAt(0).toUpperCase() + result.slice(1);
  }
  return result;
}

function matchCase(source: string, target: string): string {
  if (source === source.toUpperCase()) return target.toUpperCase();
  if (source[0] === source[0].toUpperCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target.toLowerCase();
}

/**
 * Converts any Cyrillic or mixed text into pure Latin.
 * Preserves recognized international brands (Naturella, Coca-Cola, etc.)
 */
export function toLatin(text: string): string {
  if (!text) return '';

  // 1. First, check full-text brand overrides (e.g. "Натурелла Экстра" or "Кока-Кола")
  let normalized = normalizeUnitsInText(text);

  // Split into tokens preserving whitespace and punctuation
  const tokens = normalized.split(/([A-Za-zА-Яа-яЁёЎўҒғҚқҲҳ0-9_]+|[^A-Za-zА-Яа-яЁёЎўҒғҚқҲҳ0-9_]+)/g).filter(Boolean);

  let result = '';
  for (const token of tokens) {
    if (CYRILLIC_CHAR_REGEX.test(token)) {
      result += transliterateCyrillicWord(token);
    } else {
      // Check if it's already a brand in Latin but needs nice casing
      const lower = token.toLowerCase();
      if (BRAND_PRESERVATION_MAP[lower] && !token.includes('-')) {
        result += matchCase(token, BRAND_PRESERVATION_MAP[lower]);
      } else {
        result += token;
      }
    }
  }

  // Clean up any remaining double spaces
  return result.replace(/\s+/g, ' ').trim();
}

/**
 * Converts Latin text to Cyrillic for Russian UI display & query generation
 */
export function toCyrillic(text: string): string {
  if (!text) return '';

  let str = text;

  // Handle multi-character sequences first
  for (const [pattern, cyr] of LATIN_MULTI_TO_CYRILLIC) {
    str = str.replace(pattern, cyr);
  }

  // Handle single characters
  let result = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const lower = ch.toLowerCase();
    if (LATIN_TO_CYRILLIC_MAP[lower]) {
      const cyrChar = LATIN_TO_CYRILLIC_MAP[lower];
      result += ch === ch.toUpperCase() ? cyrChar.toUpperCase() : cyrChar;
    } else {
      result += ch;
    }
  }

  return result.replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes text for search indexing and comparison.
 * Collapses whitespace, removes punctuation, normalizes units (400 гр -> 400gr).
 */
export function normalizeForSearch(text: string): string {
  if (!text) return '';

  let s = text.toLowerCase().trim();

  // Strip apostrophe variants
  s = s.replace(/['`‘ʼʻ]/g, '');

  // Normalize units
  s = s.replace(/(\d+)\s*(?:gr|g|гр|г|гр\.|г\.)\b/gi, '$1gr');
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*(?:kg|кг|кг\.)\b/gi, '$1kg');
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*(?:l|л|литр|litr)\b/gi, '$1l');
  s = s.replace(/(\d+)\s*(?:ml|мл)\b/gi, '$1ml');
  s = s.replace(/(\d+)\s*(?:dona|sht|шт|штук)\b/gi, '$1dona');

  // Strip non-alphanumeric except spaces
  s = s.replace(/[^a-z0-9а-яёўғқҳ\s]/gi, ' ');

  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Generates all possible search query variants across Latin & Cyrillic alphabets.
 * Full phrase variants are always generated; single-word tokens are only included
 * if the query itself is a single word or explicitly requested.
 */
export function generateSearchVariants(query: string, includeTokens: boolean = false): string[] {
  if (!query) return [];

  const raw = query.trim();
  const variants = new Set<string>();

  // 1. Raw query normalized
  const normRaw = normalizeForSearch(raw);
  if (normRaw) variants.add(normRaw);

  // 2. Latin version
  const latin = toLatin(raw);
  const normLatin = normalizeForSearch(latin);
  if (normLatin) variants.add(normLatin);

  // 3. Cyrillic version
  const cyrillic = toCyrillic(latin);
  const normCyrillic = normalizeForSearch(cyrillic);
  if (normCyrillic) variants.add(normCyrillic);

  // 4. Token-level variants: only include if query is single-token or explicitly requested
  const isSingleWord = !raw.includes(' ');
  if (includeTokens || isSingleWord) {
    const latinTokens = normLatin.split(' ').filter(Boolean);
    const cyrTokens = normCyrillic.split(' ').filter(Boolean);

    for (const t of latinTokens) {
      if (t.length >= 2) variants.add(t);
    }
    for (const t of cyrTokens) {
      if (t.length >= 2) variants.add(t);
    }
  }

  // 5. Unit variations (e.g. 400gr vs 400g vs 400)
  for (const v of Array.from(variants)) {
    if (v.includes('gr')) {
      variants.add(v.replace(/(\d+)gr/g, '$1g'));
      variants.add(v.replace(/(\d+)gr/g, '$1 гр'));
      variants.add(v.replace(/(\d+)gr/g, '$1г'));
    }
    if (v.includes('kg')) {
      variants.add(v.replace(/(\d+)kg/g, '$1 кг'));
    }
  }

  return Array.from(variants).filter((v) => v.length > 0);
}

/**
 * Canonicalizes any incoming product name (from manual form, Excel, or OCR).
 * Guarantees that canonical name is ALWAYS Latin, while storing Russian/original.
 */
export function canonicalizeProductName(rawName: string): {
  canonicalNameUz: string;
  nameRu: string;
  originalName: string;
  isTransliterated: boolean;
} {
  const originalName = (rawName || '').trim();
  if (!originalName) {
    return {
      canonicalNameUz: 'Yangi mahsulot',
      nameRu: 'Новый продукт',
      originalName: '',
      isTransliterated: false,
    };
  }

  const isCyr = hasCyrillic(originalName);

  if (isCyr) {
    // Input is Cyrillic (e.g., "Горошек Натурелла Экстра 400 гр")
    // Canonical name MUST be Latin (e.g., "Goroshek Naturella Ekstra 400 gr")
    const canonicalNameUz = toLatin(originalName);
    const nameRu = originalName;

    return {
      canonicalNameUz,
      nameRu,
      originalName,
      isTransliterated: true,
    };
  } else {
    // Input is Latin (e.g., "Goroshek Naturella Ekstra 400 gr")
    const canonicalNameUz = originalName;
    const nameRu = toCyrillic(originalName);

    return {
      canonicalNameUz,
      nameRu,
      originalName,
      isTransliterated: false,
    };
  }
}

/**
 * Universal matcher for search: checks if a product matches a user search query
 * in either Latin, Cyrillic, barcode, SKU, brand, or category.
 */
export function matchesProductSearch(product: Product, query: string): boolean {
  if (!query || !query.trim()) return true;
  if (!product) return false;

  const rawQ = query.trim().toLowerCase();

  // 1. Exact Barcode & SKU match
  const barcode = (product.barcode || '').trim().toLowerCase();
  const cleanQ = rawQ.replace(/\s+/g, '');
  if (barcode && (barcode === cleanQ || barcode.includes(cleanQ))) return true;

  const sku = (product.sku || '').trim().toLowerCase();
  if (sku && (sku === cleanQ || sku.includes(cleanQ))) return true;

  // 1.5 Variant barcodes & SKUs match
  if (Array.isArray(product.variants)) {
    for (const v of product.variants) {
      const vBarcode = (v.barcode || '').trim().toLowerCase();
      if (vBarcode && (vBarcode === cleanQ || vBarcode.includes(cleanQ))) return true;
      const vSku = (v.sku || '').trim().toLowerCase();
      if (vSku && (vSku === cleanQ || vSku.includes(cleanQ))) return true;
    }
  }

  // 2. Build full searchable string for the product
  const nameUz = (product.name_uz || product.nameUz || '').trim();
  const nameRu = (product.name_ru || product.nameRu || '').trim();
  const originalName = ((product as any).original_name || '').trim();
  const brand = (product.brand || '').trim();
  const catSlug = ((product as any).categorySlug || product.category_id || '').trim();
  const variantText = (product.variants || [])
    .map((v) => `${v.weight || ''} ${v.flavor || ''} ${v.flavorRu || ''} ${v.variantName || ''}`)
    .join(' ');

  // Normalized product texts
  const prodLatinNorm = normalizeForSearch(`${nameUz} ${toLatin(nameRu)} ${toLatin(originalName)} ${brand} ${catSlug} ${toLatin(variantText)}`);
  const prodCyrillicNorm = normalizeForSearch(`${toCyrillic(nameUz)} ${nameRu} ${originalName} ${toCyrillic(variantText)}`);

  // Combined product search corpus
  const prodCorpus = `${prodLatinNorm} ${prodCyrillicNorm}`;

  // 3. Generate search tokens and variants from query
  const queryVariants = generateSearchVariants(query);

  // Check if any multi-word query variant matches as substring
  for (const v of queryVariants) {
    if (v.length >= 2 && prodCorpus.includes(v)) {
      return true;
    }
  }

  // 4. Check token-level containment: each word in the query must match something in the product
  const queryTokens = normalizeForSearch(query).split(' ').filter((w) => w.length > 1);
  if (queryTokens.length > 1) {
    const allTokensMatch = queryTokens.every((token) => {
      const tokenVariants = generateSearchVariants(token);
      return tokenVariants.some((tv) => tv.length >= 2 && prodCorpus.includes(tv));
    });
    if (allTokensMatch) return true;
  }

  return false;
}

/**
 * Returns localized display name:
 * If language is 'ru', prefers `name_ru` or Cyrillic transliteration.
 * If language is 'uz' (or default), returns canonical Latin `name_uz`.
 */
export function getProductDisplayName(product: Product, lang: 'uz' | 'ru' = 'uz'): string {
  if (!product) return '';
  const nameUz = product.name_uz || product.nameUz || '';
  const nameRu = product.name_ru || product.nameRu || '';

  if (lang === 'ru') {
    if (nameRu && hasCyrillic(nameRu)) {
      return nameRu;
    }
    return toCyrillic(nameUz);
  }

  // Canonical Latin for Uzbek
  if (nameUz && !hasCyrillic(nameUz)) {
    return nameUz;
  }
  return toLatin(nameUz || nameRu);
}
