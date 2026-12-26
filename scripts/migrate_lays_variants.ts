import fs from 'fs';
import path from 'path';

const DB_PATH = path.resolve('data/sahar_central_db.json');

const STANDARD_WEIGHTS = ['20 g', '50 g', '70 g', '140 g', '225 g'];

interface FlavorDef {
  key: string;
  nameUz: string;
  nameRu: string;
  keywords: string[];
}

const STANDARD_FLAVORS: FlavorDef[] = [
  {
    key: 'smetana_zelen',
    nameUz: 'Smetana-zelen',
    nameRu: 'Сметана и зелень',
    keywords: ['smetana', 'zelen', 'зелень', 'зелен']
  },
  {
    key: 'kok_piyoz',
    nameUz: 'Ko‘k piyoz',
    nameRu: 'Зеленый лук',
    keywords: ['kok piyoz', 'piyoz', 'лук', 'zeleny luk', 'zelyony']
  },
  {
    key: 'pishloq',
    nameUz: 'Pishloq',
    nameRu: 'Сыр',
    keywords: ['pishloq', 'sir', 'сыр', 'cheese']
  },
  {
    key: 'shashlik',
    nameUz: 'Shashlik',
    nameRu: 'Шашлык',
    keywords: ['shashlik', 'шашлык']
  },
  {
    key: 'smetana_piyoz',
    nameUz: 'Smetana-piyoz',
    nameRu: 'Сметана и лук',
    keywords: ['smetana-piyoz', 'smetana piyoz', 'сметана и лук', 'сметана лук']
  },
  {
    key: 'rifleniy_losos',
    nameUz: 'Rifleniy Losos v slivochnom souse',
    nameRu: 'Рифленый Лосось в сливочном соусе',
    keywords: ['losos', 'лосось', 'riflen', 'рифлен']
  }
];

function detectWeight(name: string): string | null {
  const lower = name.toLowerCase();
  if (lower.includes('20g') || lower.includes('20 g') || lower.includes('20gr') || lower.includes('20 gr') || lower.includes('20гр')) return '20 g';
  if (lower.includes('50g') || lower.includes('50 g') || lower.includes('50gr') || lower.includes('50 gr') || lower.includes('50гр')) return '50 g';
  if (lower.includes('70g') || lower.includes('70 g') || lower.includes('70gr') || lower.includes('70 gr') || lower.includes('70гр')) return '70 g';
  if (lower.includes('140g') || lower.includes('140 g') || lower.includes('140gr') || lower.includes('140 gr') || lower.includes('140гр')) return '140 g';
  if (lower.includes('225g') || lower.includes('225 g') || lower.includes('225gr') || lower.includes('225 gr') || lower.includes('225гр')) return '225 g';
  return null;
}

function detectFlavor(name: string): FlavorDef | null {
  const lower = name.toLowerCase();
  if (lower.includes('losos') || lower.includes('лосос') || lower.includes('riflen') || lower.includes('рифлен')) {
    return STANDARD_FLAVORS[5]; // rifleniy_losos
  }
  if (lower.includes('smetana') && (lower.includes('piyoz') || lower.includes('luk') || lower.includes('лук'))) {
    return STANDARD_FLAVORS[4]; // smetana_piyoz
  }
  if (lower.includes('shashlik') || lower.includes('шашлык')) {
    return STANDARD_FLAVORS[3]; // shashlik
  }
  if (lower.includes('sir') || lower.includes('pishloq') || lower.includes('сыр')) {
    return STANDARD_FLAVORS[2]; // pishloq
  }
  if (lower.includes('piyoz') || lower.includes('luk') || lower.includes('зелен') && lower.includes('лук')) {
    return STANDARD_FLAVORS[1]; // kok_piyoz
  }
  if (lower.includes('smetana') || lower.includes('zelen')) {
    return STANDARD_FLAVORS[0]; // smetana_zelen
  }
  return null;
}

function main() {
  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  const db = JSON.parse(raw);

  const products: any[] = db.products || [];

  // Find all Lay's products (excluding master if already exists)
  const laysProducts = products.filter(p => {
    const name = (p.name_uz || p.name || p.name_ru || '').toLowerCase();
    const brand = (p.brand || '').toLowerCase();
    return (name.includes('lay') || brand.includes('lay')) && p.id !== 'prod-lays-master';
  });

  console.log(`Found ${laysProducts.length} Lay's child products to consolidate.`);

  // Choose the best image among existing products
  const productWithImage = laysProducts.find(p => p.image && !p.image.includes('placeholder') && p.image.length > 5);
  const masterImage = productWithImage ? productWithImage.image : 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?auto=format&fit=crop&w=800&q=80';

  // Build grid of 5 weights x 6 flavors = 30 variants
  const variants: any[] = [];
  let minVariantPrice = 999999999;
  let maxVariantPrice = 0;

  for (const weight of STANDARD_WEIGHTS) {
    for (const flavor of STANDARD_FLAVORS) {
      const variantKey = `${weight.replace(' ', '')}_${flavor.key}`;
      const variantId = `var-lays-${variantKey}`;

      // Check if any existing product matches this combination
      const matchedProducts = laysProducts.filter(p => {
        const pName = (p.name_uz || p.name || p.name_ru || '');
        const pWeight = detectWeight(pName);
        const pFlavor = detectFlavor(pName);
        return pWeight === weight && pFlavor && pFlavor.key === flavor.key;
      });

      if (matchedProducts.length > 0) {
        // Aggregate stock, use verified price and barcode
        const primary = matchedProducts[0];
        const totalStock = matchedProducts.reduce((sum, p) => sum + (p.stock_quantity ?? p.stockQuantity ?? p.stock ?? 0), 0);
        const price = primary.price || primary.sellingPrice || 10000;
        const costPrice = primary.cost_price || primary.costPrice || primary.last_purchase_cost || undefined;
        const barcode = primary.barcode || '';
        const image = primary.image || masterImage;

        if (price < minVariantPrice) minVariantPrice = price;
        if (price > maxVariantPrice) maxVariantPrice = price;

        variants.push({
          id: variantId,
          sku: `SKU-LAYS-${weight.replace(' ', '').toUpperCase()}-${flavor.key.toUpperCase()}`,
          variantName: `${weight} — ${flavor.nameUz}`,
          weight,
          flavor: flavor.nameUz,
          flavorRu: flavor.nameRu,
          barcode,
          price,
          costPrice,
          lastPurchaseCost: primary.last_purchase_cost || costPrice,
          lastPurchaseCostUpdatedAt: primary.last_purchase_cost_updated_at || undefined,
          stockQuantity: totalStock,
          image,
          status: totalStock > 0 ? 'active' : 'out_of_stock',
          isAvailable: totalStock > 0,
          originalProductId: primary.id
        });
      } else {
        // Unstocked / pending variant - strictly NO fake prices or fake barcodes
        variants.push({
          id: variantId,
          sku: `SKU-LAYS-${weight.replace(' ', '').toUpperCase()}-${flavor.key.toUpperCase()}`,
          variantName: `${weight} — ${flavor.nameUz}`,
          weight,
          flavor: flavor.nameUz,
          flavorRu: flavor.nameRu,
          barcode: '',
          price: 0,
          stockQuantity: 0,
          image: masterImage,
          status: 'pending',
          isAvailable: false
        });
      }
    }
  }

  if (minVariantPrice === 999999999) minVariantPrice = 6000;

  // Mark all 19 products as variant children
  laysProducts.forEach(p => {
    p.is_variant_child = true;
    p.isVariantChild = true;
    p.parent_product_id = 'prod-lays-master';
    p.parentProductId = 'prod-lays-master';
  });

  // Create or update Master Lay's product
  const masterProductIndex = products.findIndex(p => p.id === 'prod-lays-master');
  const masterProduct = {
    id: 'prod-lays-master',
    category_id: 'cat-snacks',
    categoryId: 'cat-snacks',
    name_uz: "Lay’s chipslari",
    name_ru: 'Чипсы Lay’s',
    nameUz: "Lay’s chipslari",
    nameRu: 'Чипсы Lay’s',
    name: "Lay’s chipslari",
    brand: "Lay's",
    description_uz: "Mazali, nozik va qarsildoq Lay's kartoshka chipslari. Barcha o'lcham va lazzatli ta'mlar assortimentda mavjud.",
    description_ru: 'Вкусные, хрустящие картофельные чипсы Lay’s. Все размеры и вкусы в едином ассортименте.',
    descriptionUz: "Mazali, nozik va qarsildoq Lay's kartoshka chipslari. Barcha o'lcham va lazzatli ta'mlar assortimentda mavjud.",
    descriptionRu: 'Вкусные, хрустящие картофельные чипсы Lay’s. Все размеры и вкусы в едином ассортименте.',
    image: masterImage,
    images: [masterImage],
    price: minVariantPrice,
    cost_price: 5000,
    unit: 'dona',
    base_unit: 'dona',
    stock_quantity: variants.reduce((sum, v) => sum + (v.stockQuantity || 0), 0),
    stockQuantity: variants.reduce((sum, v) => sum + (v.stockQuantity || 0), 0),
    stock: variants.reduce((sum, v) => sum + (v.stockQuantity || 0), 0),
    is_active: true,
    isActive: true,
    is_available: true,
    inStock: true,
    has_variants: true,
    hasVariants: true,
    is_parent_product: true,
    isParentProduct: true,
    is_variant_child: false,
    isVariantChild: false,
    available_weights: STANDARD_WEIGHTS,
    availableWeights: STANDARD_WEIGHTS,
    available_flavors: STANDARD_FLAVORS.map(f => f.nameUz),
    availableFlavors: STANDARD_FLAVORS.map(f => f.nameUz),
    min_variant_price: minVariantPrice,
    minVariantPrice: minVariantPrice,
    max_variant_price: maxVariantPrice,
    maxVariantPrice: maxVariantPrice,
    variants: variants,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  if (masterProductIndex >= 0) {
    products[masterProductIndex] = masterProduct;
  } else {
    products.unshift(masterProduct);
  }

  db.products = products;
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');

  console.log(`Migration complete! Created master Lay's product with ${variants.length} variants (${variants.filter(v => v.isAvailable).length} available).`);
}

main();
