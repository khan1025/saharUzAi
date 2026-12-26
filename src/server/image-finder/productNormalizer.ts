/**
 * SAHAR.UZ Product Name Normalizer & Query Generator
 * Parses product names into brand, sub-brand/variant, flavor, volume/weight, packaging type,
 * and generates high-accuracy, search-optimized queries.
 */

export interface NormalizedProductSpec {
  rawName: string;
  brand: string | null;
  productName: string;
  variantOrFlavor: string | null;
  volumeOrWeight: string | null;
  rawVolume: string | null;
  packagingType: 'PET bottle' | 'Can' | 'Glass bottle' | 'Pouch/Pack' | 'Box' | null;
  packagingNameUz: string | null;
  optimizedQueries: string[];
}

const BRANDS = [
  { name: 'Coca-Cola', aliases: ['coca-cola', 'coca cola', 'cocacola', 'coke', 'кока-кола', 'кока кола'] },
  { name: 'Pepsi', aliases: ['pepsi', 'pepsico', 'пепси'] },
  { name: 'Fanta', aliases: ['fanta', 'фанта'] },
  { name: 'Sprite', aliases: ['sprite', 'спрайт'] },
  { name: 'Moxito', aliases: ['moxito', 'mojito', 'мохито'] },
  { name: 'Chortoq', aliases: ['chortoq', 'chortok', 'чорток'] },
  { name: 'Hydrolife', aliases: ['hydrolife', 'hydro life', 'гидролайф'] },
  { name: 'Montella', aliases: ['montella', 'монтелла'] },
  { name: 'Nestle', aliases: ['nestle', 'нестле'] },
  { name: 'Dinay', aliases: ['dinay', 'динай'] },
  { name: 'Doshirak', aliases: ['doshirak', 'доширак'] },
  { name: 'Rollton', aliases: ['rollton', 'rolton', 'роллтон'] },
  { name: "Lay's", aliases: ['lays', "lay's", 'лейс'] },
  { name: 'President', aliases: ['president', 'президент'] },
  { name: 'Musaffo', aliases: ['musaffo', 'мусаффо'] },
  { name: 'Tashkent Tea', aliases: ['tashkent tea', 'ташкентский чай'] },
  { name: 'Shedevr', aliases: ['shedevr', 'шедевр'] },
  { name: 'Borjomi', aliases: ['borjomi', 'боржоми'] },
  { name: 'Red Bull', aliases: ['red bull', 'ред булл', 'redbull'] },
  { name: 'Flash', aliases: ['flash up', 'flash', 'флеш'] },
  { name: 'Gorilla', aliases: ['gorilla', 'горилла'] },
  { name: 'Adrenaline Rush', aliases: ['adrenaline rush', 'adrenalin', 'адреналин'] },
];

const VARIANTS_AND_FLAVORS = [
  { canonical: 'Classic', keywords: ['classic', 'original', 'oddiy', 'классический', 'классик'] },
  { canonical: 'Zero', keywords: ['zero', 'sugar free', 'shakarsiz', 'зеро', 'без сахара'] },
  { canonical: 'Light', keywords: ['light', 'diet', 'лайт'] },
  { canonical: 'Lime', keywords: ['laym', 'lime', 'лайм', 'зеленый лимон'] },
  { canonical: 'Lemon', keywords: ['limon', 'lemon', 'лимон'] },
  { canonical: 'Strawberry', keywords: ['klubnika', 'strawberry', 'клубника', 'земляника', 'qulupnay'] },
  { canonical: 'Orange', keywords: ['apelsin', 'orange', 'апельсин'] },
  { canonical: 'Cherry', keywords: ['vishnya', 'cherry', 'вишня', 'gilos'] },
  { canonical: 'Apple', keywords: ['olma', 'apple', 'яблоко', 'яблочный'] },
  { canonical: 'Peach', keywords: ['shaftoli', 'peach', 'персик'] },
  { canonical: 'Mint', keywords: ['yalpiz', 'mint', 'мята'] },
  { canonical: 'Beef', keywords: ['mol', 'beef', 'говядина', 'говяжий'] },
  { canonical: 'Chicken', keywords: ['tovuq', 'chicken', 'курица', 'куриный'] },
  { canonical: 'Cheese', keywords: ['pishloq', 'cheese', 'сыр', 'сырный'] },
  { canonical: 'Sour Cream & Greens', keywords: ['smetana', 'sour cream', 'зелень', 'ko‘kat', 'kokat'] },
];

export function normalizeProductName(name: string, barcode?: string, explicitBrand?: string, weightVolume?: string): NormalizedProductSpec {
  const raw = (name || '').trim();
  const lower = raw.toLowerCase();

  // 1. Detect Brand
  let detectedBrand: string | null = explicitBrand || null;
  if (!detectedBrand) {
    for (const b of BRANDS) {
      if (b.aliases.some((alias) => lower.includes(alias))) {
        detectedBrand = b.name;
        break;
      }
    }
  }

  // 2. Detect Variant or Flavor
  let detectedVariant: string | null = null;
  for (const v of VARIANTS_AND_FLAVORS) {
    if (v.keywords.some((kw) => lower.includes(kw))) {
      detectedVariant = v.canonical;
      break;
    }
  }

  // 3. Detect Volume / Weight
  let detectedVolume: string | null = weightVolume || null;
  let rawVol: string | null = null;
  const volMatch = (weightVolume ? `${raw} ${weightVolume}` : raw).match(
    /(\d+[\.,]?\d*)\s*(l|л|litr|литр|ml|мл|kg|кг|kilo|кило|g|г|gr|гр)\b/i
  );

  if (volMatch) {
    const val = volMatch[1].replace(',', '.');
    const unit = volMatch[2].toLowerCase();
    rawVol = `${val} ${unit}`;
    if (unit.startsWith('l') || unit.startsWith('л')) {
      detectedVolume = `${parseFloat(val)} L`;
    } else if (unit.startsWith('ml') || unit.startsWith('мл')) {
      detectedVolume = `${parseFloat(val)} ml`;
    } else if (unit.startsWith('k') || unit.startsWith('к')) {
      detectedVolume = `${parseFloat(val)} kg`;
    } else {
      detectedVolume = `${parseFloat(val)} g`;
    }
  }

  // 4. Detect Packaging Type
  let packagingType: 'PET bottle' | 'Can' | 'Glass bottle' | 'Pouch/Pack' | 'Box' | null = null;
  let packagingNameUz: string | null = null;

  if (lower.includes('pet') || lower.includes('butilka') || lower.includes('бутылка') || (detectedVolume && detectedVolume.endsWith('L'))) {
    packagingType = 'PET bottle';
    packagingNameUz = 'PET butilka';
  } else if (lower.includes('banka') || lower.includes('can') || lower.includes('банка') || lower.includes('tunuka')) {
    packagingType = 'Can';
    packagingNameUz = 'Tunuka banka';
  } else if (lower.includes('shisha') || lower.includes('стекло') || lower.includes('glass')) {
    packagingType = 'Glass bottle';
    packagingNameUz = 'Shisha butilka';
  } else if (lower.includes('pachka') || lower.includes('paket') || lower.includes('пачка') || lower.includes('пакет')) {
    packagingType = 'Pouch/Pack';
    packagingNameUz = 'Paket/Pachka';
  } else if (lower.includes('quti') || lower.includes('korobka') || lower.includes('коробка')) {
    packagingType = 'Box';
    packagingNameUz = 'Quti';
  }

  // Clean product name
  let cleanName = raw;
  if (detectedBrand) {
    // Strip brand from name for title if repeated
  }

  // 5. Generate Professional Queries (Requirements 1 & 9 & 13)
  const queries: string[] = [];

  const brandPart = detectedBrand || '';
  const variantPart = detectedVariant ? ` ${detectedVariant}` : '';
  const volPart = detectedVolume ? ` ${detectedVolume}` : '';
  const packPart = packagingType ? ` ${packagingType}` : '';

  // Barcode priority queries
  if (barcode && barcode.trim()) {
    const cleanBc = barcode.trim();
    if (brandPart && volPart) {
      queries.push(`${cleanBc} ${brandPart}${volPart}`.trim()); // e.g. "191496 Fanta 0.5L"
    }
    if (brandPart) {
      queries.push(`${cleanBc} ${brandPart}`.trim()); // e.g. "191496 Fanta"
    }
    queries.push(`${brandPart}${variantPart}${volPart}${packPart} ${cleanBc}`.trim()); // e.g. "Fanta Orange 0.5L PET bottle 191496"
    queries.push(`${cleanBc} product`);
  }

  // Query 1: Full structured official product image query (e.g. "Fanta Orange 0.5L PET bottle product image")
  if (brandPart) {
    queries.push(`${brandPart}${variantPart}${volPart}${packPart} product image`.trim());
    queries.push(`${brandPart}${variantPart}${volPart}${packPart} official product image`.trim());
    if (detectedVariant === 'Orange') {
      queries.push(`${brandPart} Apelsin${volPart} PET official product`.trim());
    }
    queries.push(`${brandPart}${variantPart}${volPart} product photo`.trim());
    queries.push(`${brandPart}${variantPart}${volPart} Uzbekistan product`.trim());
  }

  // Query 2: Direct raw clean name
  queries.push(`${raw} product image`);

  // Remove duplicates and empty queries
  const uniqueQueries = Array.from(new Set(queries.filter((q) => q && q.length >= 3)));

  return {
    rawName: raw,
    brand: detectedBrand,
    productName: cleanName,
    variantOrFlavor: detectedVariant,
    volumeOrWeight: detectedVolume,
    rawVolume: rawVol,
    packagingType,
    packagingNameUz,
    optimizedQueries: uniqueQueries,
  };
}
