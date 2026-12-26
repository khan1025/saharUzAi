import fs from 'fs';
import path from 'path';

const DB_PATH = path.resolve('data/sahar_central_db.json');
const raw = fs.readFileSync(DB_PATH, 'utf-8');
const db = JSON.parse(raw);

console.log(`[STANDARDIZE] Auditing & standardizing all ${db.products.length} products...`);

// Mapping of legacy unit codes to standard 17 units
const UNIT_MAP: Record<string, string> = {
  dona: 'piece',
  sht: 'piece',
  pcs: 'piece',
  piece: 'piece',
  kg: 'kilogram',
  kilogram: 'kilogram',
  gramm: 'gram',
  gram: 'gram',
  g: 'gram',
  litr: 'liter',
  liter: 'liter',
  l: 'liter',
  ml: 'milliliter',
  milliliter: 'milliliter',
  pachka: 'pack',
  pack: 'pack',
  blok: 'block',
  block: 'block',
  quti: 'box',
  box: 'box',
  korobka: 'box',
  butilka: 'bottle',
  bottle: 'bottle',
  banka: 'can',
  can: 'can',
  qop: 'bag',
  bag: 'bag',
  paket: 'bag',
  boglam: 'bundle',
  bundle: 'bundle',
  onikitalik: 'dozen',
  dozen: 'dozen',
  metr: 'meter',
  meter: 'meter',
  santimetr: 'centimeter',
  centimeter: 'centimeter',
  rulon: 'roll',
  roll: 'roll',
  toplam: 'set',
  set: 'set',
};

// Check if benchmark fresh produce exists; if not, add them
const ensureProduce = [
  {
    id: 'prod-kartoshka-yangi-kg',
    category_id: 'cat-baqqollik',
    categoryId: 'cat-baqqollik',
    name_uz: 'Kartoshka (yangi saralangan)',
    name_ru: 'Картофель свежий отборный',
    nameUz: 'Kartoshka (yangi saralangan)',
    nameRu: 'Картофель свежий отборный',
    description_uz: 'O‘zbekiston dalalarida yetishtirilgan toza va sifatli saralangan kartoshka. Kilogramm bo‘yicha sotiladi.',
    description_ru: 'Свежий и качественный отборный картофель. Продается на развес в килограммах.',
    price: 6000,
    cost_price: 4500,
    costPrice: 4500,
    barcode: '4780010000018',
    sku: 'SKU-VEG-POTATO-01',
    unit: 'kg',
    sale_unit: 'kilogram',
    saleUnit: 'kilogram',
    base_unit: 'kilogram',
    baseUnit: 'kilogram',
    is_weighted: true,
    isWeighted: true,
    allow_fractional_quantity: true,
    allowFractionalQuantity: true,
    weight_volume: '1 kg',
    weightVolume: '1 kg',
    weight_volume_display: '1 kg',
    weightVolumeDisplay: '1 kg',
    brand: 'SAHAR Dehqon',
    stock_quantity: 450,
    stockQuantity: 450,
    inStock: true,
    is_active: true,
    status: 'active',
    image: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=800&auto=format&fit=crop&q=80',
    images: ['https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=800&auto=format&fit=crop&q=80'],
  },
  {
    id: 'prod-piyoz-sariq-kg',
    category_id: 'cat-baqqollik',
    categoryId: 'cat-baqqollik',
    name_uz: 'Piyoz sariq (saralangan)',
    name_ru: 'Лук репчатый желтый',
    nameUz: 'Piyoz sariq (saralangan)',
    nameRu: 'Лук репчатый желтый',
    description_uz: 'Hosilning eng yaxshi saralangan sariq piyozi. Kilogrammda o‘lchanadi.',
    description_ru: 'Отборный репчатый желтый лук. Продается на развес.',
    price: 4000,
    cost_price: 3000,
    costPrice: 3000,
    barcode: '4780010000025',
    sku: 'SKU-VEG-ONION-01',
    unit: 'kg',
    sale_unit: 'kilogram',
    saleUnit: 'kilogram',
    base_unit: 'kilogram',
    baseUnit: 'kilogram',
    is_weighted: true,
    isWeighted: true,
    allow_fractional_quantity: true,
    allowFractionalQuantity: true,
    weight_volume: '1 kg',
    weightVolume: '1 kg',
    weight_volume_display: '1 kg',
    weightVolumeDisplay: '1 kg',
    brand: 'SAHAR Dehqon',
    stock_quantity: 380,
    stockQuantity: 380,
    inStock: true,
    is_active: true,
    status: 'active',
    image: 'https://images.unsplash.com/photo-1580201092675-a0a6a6cafbb1?w=800&auto=format&fit=crop&q=80',
    images: ['https://images.unsplash.com/photo-1580201092675-a0a6a6cafbb1?w=800&auto=format&fit=crop&q=80'],
  },
  {
    id: 'prod-sabzi-qizil-kg',
    category_id: 'cat-baqqollik',
    categoryId: 'cat-baqqollik',
    name_uz: 'Sabzi qizil (shirin)',
    name_ru: 'Морковь красная сладкая',
    nameUz: 'Sabzi qizil (shirin)',
    nameRu: 'Морковь красная сладкая',
    description_uz: 'Shirin va shirador qizil sabzi. Kilogramm bo‘yicha sotiladi.',
    description_ru: 'Сладкая свежая красная морковь на развес.',
    price: 4500,
    cost_price: 3200,
    costPrice: 3200,
    barcode: '4780010000032',
    sku: 'SKU-VEG-CARROT-01',
    unit: 'kg',
    sale_unit: 'kilogram',
    saleUnit: 'kilogram',
    base_unit: 'kilogram',
    baseUnit: 'kilogram',
    is_weighted: true,
    isWeighted: true,
    allow_fractional_quantity: true,
    allowFractionalQuantity: true,
    weight_volume: '1 kg',
    weightVolume: '1 kg',
    weight_volume_display: '1 kg',
    weightVolumeDisplay: '1 kg',
    brand: 'SAHAR Dehqon',
    stock_quantity: 260,
    stockQuantity: 260,
    inStock: true,
    is_active: true,
    status: 'active',
    image: 'https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?w=800&auto=format&fit=crop&q=80',
    images: ['https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?w=800&auto=format&fit=crop&q=80'],
  },
];

ensureProduce.forEach((item) => {
  const existingIdx = db.products.findIndex((p: any) => p.id === item.id);
  if (existingIdx >= 0) {
    db.products[existingIdx] = { ...db.products[existingIdx], ...item };
  } else {
    db.products.push(item);
  }
});

// Process every product
db.products.forEach((p: any) => {
  const name = (p.name_uz || p.nameUz || p.name || '').trim();
  const lower = name.toLowerCase();

  // 1. Correct false weighted chips/snacks
  if (/chips|chuchvara|quti|karobka|sladok|chok orex|pitcha|djem|bambuk|trubochki|shirinlik|vafli|rulet|pirog|konfeti|krakovskaya|salyami|shodlik|barskaya|mazali|safia|makfa|lapsha|hot lunch/i.test(lower)) {
    p.is_weighted = false;
    p.isWeighted = false;
    p.allow_fractional_quantity = false;
    p.allowFractionalQuantity = false;
    if (p.unit === 'kg') {
      p.unit = 'dona';
    }
  }

  // 2. Normalize sale_unit to 17 standard English codes
  const rawUnit = (p.sale_unit || p.saleUnit || p.unit || 'piece').toLowerCase().trim();
  const normalizedSaleUnit = UNIT_MAP[rawUnit] || (p.is_weighted ? 'kilogram' : 'piece');
  p.sale_unit = normalizedSaleUnit;
  p.saleUnit = normalizedSaleUnit;

  // 3. Keep p.unit as legacy Uzbek representation
  if (!p.unit || p.unit === 'piece') p.unit = 'dona';
  if (p.unit === 'kilogram') p.unit = 'kg';
  if (p.unit === 'liter') p.unit = 'litr';
  if (p.unit === 'gram') p.unit = 'gramm';
  if (p.unit === 'milliliter') p.unit = 'ml';
  if (p.unit === 'pack') p.unit = 'pachka';
  if (p.unit === 'block') p.unit = 'blok';
  if (p.unit === 'box') p.unit = 'quti';

  // 4. Volume parsing (e.g. 1.5 L -> net_volume: 1500, net_volume_unit: 'ml')
  const volMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(l|litr|л|мл|ml)\b/);
  if (volMatch) {
    const val = parseFloat(volMatch[1].replace(',', '.'));
    const isL = volMatch[2].startsWith('l') || volMatch[2].startsWith('л') || volMatch[2] === 'litr';
    const mlValue = isL ? Math.round(val * 1000) : Math.round(val);
    p.net_volume = mlValue;
    p.netVolume = mlValue;
    p.net_volume_unit = 'ml';
    p.netVolumeUnit = 'ml';
    p.weight_volume_display = isL ? `${val} L` : `${mlValue} ml`;
    p.weightVolumeDisplay = p.weight_volume_display;
  }

  // 5. Weight parsing (e.g. 90g -> net_weight: 90, net_weight_unit: 'g')
  const wtMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(kg|кг|g|gr|gramm|г|гр)\b/);
  if (wtMatch && !volMatch) {
    const val = parseFloat(wtMatch[1].replace(',', '.'));
    const isKg = wtMatch[2].startsWith('k') || wtMatch[2].startsWith('к');
    const gValue = isKg ? Math.round(val * 1000) : val;
    p.net_weight = gValue;
    p.netWeight = gValue;
    p.net_weight_unit = isKg ? 'kg' : 'g';
    p.netWeightUnit = p.net_weight_unit;
    p.weight_volume_display = isKg ? `${val} kg` : `${gValue} g`;
    p.weightVolumeDisplay = p.weight_volume_display;
  }

  // 6. Packaging count (e.g. 24*60gr -> items_per_package: 24)
  const pkgCountMatch = lower.match(/(\d+)\s*[*xX]\s*\d+|(\d+)\s*(?:sht|dona|pcs|donolik|talik)/);
  if (pkgCountMatch) {
    const itemsCount = parseInt(pkgCountMatch[1] || pkgCountMatch[2], 10);
    if (itemsCount > 0 && itemsCount < 500) {
      p.items_per_package = itemsCount;
      p.itemsPerPackage = itemsCount;
    }
  }

  // 7. Master product variant integrity
  if (p.is_master || p.has_variants) {
    p.variant_count = Array.isArray(p.variants) ? p.variants.length : 0;
    p.variantCount = p.variant_count;
    if (Array.isArray(p.variants)) {
      p.variants.forEach((v: any) => {
        v.sale_unit = p.sale_unit || 'piece';
        v.saleUnit = v.sale_unit;
        v.is_weighted = false;
        v.isWeighted = false;
        v.allow_fractional_quantity = false;
        v.allowFractionalQuantity = false;
      });
    }
  }
});

fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
console.log(`[STANDARDIZE] Successfully saved updated database with ${db.products.length} products!`);
