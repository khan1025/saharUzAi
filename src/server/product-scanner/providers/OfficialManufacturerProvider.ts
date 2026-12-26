import { ProductDataProvider, ProductProviderLookupResult } from './ProductDataProvider';
import { DataSourceType } from '../types';

interface OfficialProductSpec {
  barcodes: string[];
  name: string;
  brand: string;
  category: string;
  weight: string;
  unit: string;
  description: string;
  ingredients: string;
  allergens?: string;
  manufacturer: string;
  country: string;
  nutrition: {
    energy: string;
    proteins: string;
    fat: string;
    carbohydrates: string;
  };
  storageConditions: string;
  imageUrl: string;
  thumbUrl?: string;
  officialCatalogUrl?: string;
}

const OFFICIAL_MANUFACTURER_SPECS: OfficialProductSpec[] = [
  {
    barcodes: ['4011100977624', '40111000', '5000159483322', '4011100977617'],
    name: 'Bounty Shokolad Batonchigi',
    brand: 'Bounty (Mars Wrigley)',
    category: 'Shirinliklar',
    weight: '55 g',
    unit: 'dona',
    description: 'Qalin sutli shokolad bilan qoplangan mayin va sersuv kokos mag‘zi batonchigi.',
    ingredients: 'Quritilgan kokos mag‘zi (21%), shakar, glyukoza siropi, emulgator (soya lesitini), osh tuzi, vanilin xushbo‘ylantirgichi, sutli shokolad (kakao yog‘i, kakao massasi, quruq sut, laktoza, zardob kukuni).',
    allergens: 'Sut mahsulotlari, soya lesitini.',
    manufacturer: 'Mars Wrigley Confectionery Nederland B.V.',
    country: 'Niderlandiya',
    nutrition: {
      energy: '488 kcal / 2040 kJ',
      proteins: '3.7 g',
      fat: '26.0 g',
      carbohydrates: '59.0 g',
    },
    storageConditions: '+5°C dan +22°C gacha quruq va salqin joyda saqlang',
    imageUrl: 'https://images.openfoodfacts.org/images/products/401/110/097/7624/front_en.38.full.jpg',
    officialCatalogUrl: 'https://www.mars.com/brands/bounty',
  },
  {
    barcodes: ['5000159461122', '5000159459228'],
    name: 'Snickers Shokolad Batonchigi',
    brand: 'Snickers (Mars Wrigley)',
    category: 'Shirinliklar',
    weight: '50 g',
    unit: 'dona',
    description: 'Qovurilgan yeryong‘oq, cho‘ziluvchan karamel va nuga bilan qoplangan sutli shokolad.',
    ingredients: 'Yeryong‘oq, sutli shokolad (shakar, kakao moyi, kakao massasi, sut kukuni), glyukoza siropi, shakar, o‘simlik yog‘i, tuz, tuxum oqi kukuni.',
    allergens: 'Yeryong‘oq, sut, tuxum, soya.',
    manufacturer: 'Mars Incorporated',
    country: 'AQSH / Yevropa',
    nutrition: {
      energy: '480 kcal / 2018 kJ',
      proteins: '8.6 g',
      fat: '28.0 g',
      carbohydrates: '54.0 g',
    },
    storageConditions: '+5°C dan +20°C gacha saqlang',
    imageUrl: 'https://images.openfoodfacts.org/images/products/500/015/946/1122/front_en.114.full.jpg',
    officialCatalogUrl: 'https://www.snickers.com',
  },
  {
    barcodes: ['5449000000996', '5449000011527', '5449000267412'],
    name: 'Coca-Cola Classic Gazlangan Ichimlik',
    brand: 'The Coca-Cola Company',
    category: 'Ichimliklar',
    weight: '1.5 L',
    unit: 'dona',
    description: 'Klassik ta’mga ega original gazlangan ichimlik.',
    ingredients: 'Tozalangan gazlangan suv, shakar, tabiiy karamel bo‘yog‘i (E150d), ortofosfat kislotasi (E338), tabiiy xushbo‘ylantiruvchilar, kofein.',
    allergens: 'Mavjud emas',
    manufacturer: 'CCI Bottlers Tashkent MChJ (The Coca-Cola Company litsenziyasi asosida)',
    country: 'O‘zbekiston',
    nutrition: {
      energy: '42 kcal / 180 kJ (100 ml)',
      proteins: '0 g',
      fat: '0 g',
      carbohydrates: '10.6 g',
    },
    storageConditions: 'Quyosh nuri tushmaydigan salqin joyda +2°C dan +25°C gacha saqlang',
    imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=1200&auto=format&fit=crop&q=90',
    officialCatalogUrl: 'https://www.coca-cola.com/uz/uz',
  },
  {
    barcodes: ['4680036912629'],
    name: 'Gorilla Energy Drink Classic',
    brand: 'Gorilla Energy',
    category: 'Ichimliklar',
    weight: '450 ml',
    unit: 'dona',
    description: 'Taurin va L-karnitin bilan boyitilgan klassik tetiklantiruvchi energetik ichimlik.',
    ingredients: 'Tayyorlangan ichimlik suvi, shakar, ta’m-aromatli asos "Energiya", taurin, kofein, L-karnitin, vitaminlar premiksi (C, B3, B5, B6, B9).',
    allergens: 'Mavjud emas',
    manufacturer: 'Moskva Pivo Kompaniyasi (MPK) / O‘zbekistondagi rasmiy distribyutor',
    country: 'Rossiya',
    nutrition: {
      energy: '50 kcal / 210 kJ (100 ml)',
      proteins: '0 g',
      fat: '0 g',
      carbohydrates: '12.5 g',
    },
    storageConditions: '0°C dan +35°C gacha bo‘lgan haroratda saqlansin',
    imageUrl: 'https://images.openfoodfacts.org/images/products/468/003/691/2629/front_ru.6.full.jpg',
    officialCatalogUrl: 'https://gorillaenergy.com',
  },
  {
    barcodes: ['4780012345678'],
    name: 'Doshirak Achchiq Mol Go‘shti',
    brand: 'Doshirak',
    category: 'Snack va Tez Tayyor',
    weight: '90 g',
    unit: 'dona',
    description: 'Maxsus idishdagi achchiq mol go‘shti ta’mli tez tayyorlanadigan lapsha.',
    ingredients: 'Bug‘doy uni, palma yog‘i, kraxmal, tuz, quritilgan sabzavotlar (piyoz, qo‘ziqorin, sabzi), ziravorlar, mol go‘shti ekstrakti.',
    allergens: 'Kleykovina (glyuten), soya mahsulotlari.',
    manufacturer: 'Doshirak Rus MChJ',
    country: 'Rossiya / Janubiy Koreya',
    nutrition: {
      energy: '440 kcal',
      proteins: '9.0 g',
      fat: '19.0 g',
      carbohydrates: '58.0 g',
    },
    storageConditions: 'Xona haroratida +25°C gacha quruq joyda saqlang',
    imageUrl: 'https://images.openfoodfacts.org/images/products/880/104/315/7682/front_ru.10.full.jpg',
    officialCatalogUrl: 'https://doshirak.com',
  },
];

export class OfficialManufacturerProvider implements ProductDataProvider {
  public readonly name = 'OfficialManufacturerProvider';
  public readonly sourceType: DataSourceType = 'OFFICIAL_MANUFACTURER';

  private cache = new Map<string, { data: ProductProviderLookupResult | null; expiresAt: number }>();
  private readonly CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

  public async searchByBarcode(barcode: string): Promise<ProductProviderLookupResult | null> {
    const clean = barcode.trim().replace(/\D/g, '');
    if (!clean) return null;

    const cached = this.cache.get(clean);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const match = OFFICIAL_MANUFACTURER_SPECS.find((spec) => spec.barcodes.includes(clean));
    if (!match) {
      this.cache.set(clean, { data: null, expiresAt: Date.now() + 60 * 60 * 1000 });
      return null;
    }

    const result: ProductProviderLookupResult = {
      source: this.sourceType,
      name: match.name,
      brand: match.brand,
      category: match.category,
      weight: match.weight,
      unit: match.unit,
      description: match.description,
      ingredients: match.ingredients,
      allergens: match.allergens,
      manufacturer: match.manufacturer,
      country: match.country,
      nutrition: match.nutrition,
      storageConditions: match.storageConditions,
      images: [
        {
          url: match.imageUrl,
          highResUrl: match.imageUrl,
          thumbUrl: match.thumbUrl || match.imageUrl,
          title: `${match.brand} - ${match.name}`,
        },
      ],
      sourceUrl: match.officialCatalogUrl,
      confidence: 'HIGH',
    };

    this.cache.set(clean, { data: result, expiresAt: Date.now() + this.CACHE_TTL_MS });
    return result;
  }
}
