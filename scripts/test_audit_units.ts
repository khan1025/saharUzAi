import fs from 'fs';
import path from 'path';

const DB_PATH = path.resolve('data/sahar_central_db.json');
const raw = fs.readFileSync(DB_PATH, 'utf8');
const db = JSON.parse(raw);

console.log(`Starting audit of ${db.products.length} products...`);

let weightedCount = 0;
let pieceWithWeightCount = 0;
let pieceWithVolumeCount = 0;
let pieceCount = 0;
let packBlockBoxCount = 0;
let needsReviewCount = 0;
let fixedVariantsCount = 0;

// Test produce keywords for weighted produce
const WEIGHTED_PRODUCE_REGEX = /^(kartoshka|piyoz|sabzi|lavlagi|sholg‘om|sholgom|turp|bodring|pomidor|karam|olma|nok|banan|shaftoli|o‘rik|orik|gilos|uzum|tarvuz|qovun|go‘sht|gosht|qiyma|mol go‘shti)\b|tarozili|kiloli\s*\d*kg/i;

db.products.forEach((p: any) => {
  const name = (p.name_uz || p.nameUz || p.name || '').trim();
  const lower = name.toLowerCase();

  // 1. Check if truly bulk weighted produce
  const isBulkWeighted =
    (WEIGHTED_PRODUCE_REGEX.test(lower) || p.unit === 'kg') &&
    !/lays|chuchvara|quti|karobka|sladok|chok orex|pitcha|djem|bambuk|trubochki|shirinlik|vafli|rulet|pirog|konfeti|krakovskaya|salyami|shodlik|barskaya|mazali/i.test(lower);

  // 2. Extract volume if any (e.g. 1.5L, 0.5 L, 500ml, 250ml)
  const volMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(l|litr|л|мл|ml)\b/);
  // 3. Extract weight if any (e.g. 90g, 50gr, 1.5kg, 500g)
  const wtMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(kg|кг|g|gr|gramm|г|гр)\b/);
  // 4. Extract package count if any (e.g. 24*60gr, 12 dona, 30sht, 24sht)
  const pkgCountMatch = lower.match(/(\d+)\s*[*xX]\s*\d+|(\d+)\s*(?:sht|dona|pcs|donolik|talik)/);

  if (isBulkWeighted) {
    weightedCount++;
    p.is_weighted = true;
    p.isWeighted = true;
    p.allow_fractional_quantity = true;
    p.allowFractionalQuantity = true;
    p.sale_unit = 'kg';
    p.saleUnit = 'kg';
    p.base_unit = 'kg';
    p.baseUnit = 'kg';
    p.unit = 'kg';
    p.weight_volume_display = '1 kg';
    p.weightVolumeDisplay = '1 kg';
  } else {
    p.is_weighted = false;
    p.isWeighted = false;
    p.allow_fractional_quantity = false;
    p.allowFractionalQuantity = false;

    // Check volume
    if (volMatch) {
      pieceWithVolumeCount++;
      const val = parseFloat(volMatch[1].replace(',', '.'));
      const unit = volMatch[2].startsWith('м') || volMatch[2] === 'ml' ? 'ml' : 'l';
      p.net_volume = val;
      p.netVolume = val;
      p.net_volume_unit = unit;
      p.netVolumeUnit = unit;
      p.weight_volume_display = `${val} ${unit.toUpperCase()}`;
      p.weightVolumeDisplay = p.weight_volume_display;
    } else if (wtMatch) {
      pieceWithWeightCount++;
      const val = parseFloat(wtMatch[1].replace(',', '.'));
      const unit = wtMatch[2].startsWith('k') || wtMatch[2].startsWith('к') ? 'kg' : 'g';
      p.net_weight = val;
      p.netWeight = val;
      p.net_weight_unit = unit;
      p.netWeightUnit = unit;
      p.weight_volume_display = `${val} ${unit}`;
      p.weightVolumeDisplay = p.weight_volume_display;
    }

    if (pkgCountMatch) {
      const itemsCount = parseInt(pkgCountMatch[1] || pkgCountMatch[2], 10);
      if (itemsCount > 0 && itemsCount < 500) {
        p.items_per_package = itemsCount;
        p.itemsPerPackage = itemsCount;
      }
    }

    // Set sale_unit
    if (['blok', 'quti', 'pachka', 'qop'].includes(p.unit)) {
      packBlockBoxCount++;
      p.sale_unit = p.unit;
      p.saleUnit = p.unit;
      p.package_type = p.unit;
      p.packageType = p.unit;
    } else {
      pieceCount++;
      p.sale_unit = 'dona';
      p.saleUnit = 'dona';
      p.package_type = 'piece';
      p.packageType = 'piece';
    }
  }

  // Audit master products and variants
  if (p.has_variants && Array.isArray(p.variants)) {
    p.variants.forEach((v: any) => {
      // If NOT Lay's master, remove any accidental Lay's chip flavors
      if (p.id !== 'prod-lays-master' && v.flavor && /smetana|piyoz|pishloq|shashlik|losos/i.test(v.flavor)) {
        if (!/lays|chip/i.test(p.name_uz || p.nameUz || '')) {
          delete v.flavor;
          delete v.flavorRu;
          fixedVariantsCount++;
        }
      }

      if (!v.sale_unit) {
        v.sale_unit = p.sale_unit || 'dona';
        v.saleUnit = v.sale_unit;
      }
    });
  }

  // Flag test or ambiguous products
  if (/sinov|test\b|9999/i.test(name)) {
    needsReviewCount++;
    p.needs_review = true;
    p.needsReview = true;
    p.pending_admin_approval = true;
  }
});

console.log('--- AUDIT RESULTS ---');
console.log(`Bulk Weighted Products (kartoshka, sabzi, etc.): ${weightedCount}`);
console.log(`Packaged Products with Net Volume (Coca-Cola, etc.): ${pieceWithVolumeCount}`);
console.log(`Packaged Products with Net Weight (Hot Lunch, Snickers, etc.): ${pieceWithWeightCount}`);
console.log(`Pack/Block/Box/Qop Products: ${packBlockBoxCount}`);
console.log(`Piece/Dona Products: ${pieceCount}`);
console.log(`Needs Review / Test Products: ${needsReviewCount}`);
console.log(`Variants Cleaned Up: ${fixedVariantsCount}`);
