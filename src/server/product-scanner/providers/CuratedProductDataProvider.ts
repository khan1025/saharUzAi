import { ProductDataProvider, ProductProviderLookupResult } from './ProductDataProvider';
import { DataSourceType } from '../types';

interface CuratedItem {
  barcodes: string[];
  name: string;
  nameRu?: string;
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
}

const CURATED_RETAIL_ITEMS: CuratedItem[] = [
  {
    barcodes: ['4011100977624', '40111000', '5000159483322', '4011100977617'],
    name: 'Bounty Shokolad Batonchigi',
    nameRu: 'Шоколадный батончик Bounty с кокосовой стружкой',
    brand: 'Bounty (Mars)',
    category: 'Shirinliklar',
    weight: '55 g',
    unit: 'dona',
    description: 'Qalin sutli shokolad bilan qoplangan mayin va sersuv kokos mag‘zi batonchigi.',
    ingredients: 'Quritilgan kokos mag‘zi (21%), shakar, glyukoza siropi, emulgator (soya lesitini), osh tuzi, vanilin xushbo‘ylantirgichi, sutli shokolad (kakao yog‘i, kakao massasi, quruq sut, laktoza, zardob kukuni).',
    allergens: 'Sut mahsulotlari, soya lesitini. Yong‘oq izlari bo‘lishi mumkin.',
    manufacturer: 'Mars Wrigley Confectionery',
    country: 'Niderlandiya / Polsha',
    nutrition: {
      energy: '488 kcal / 2040 kJ',
      proteins: '3.7 g',
      fat: '26.0 g',
      carbohydrates: '59.0 g',
    },
    storageConditions: '+5°C dan +22°C gacha quruq va salqin joyda saqlang',
    imageUrl: 'https://images.openfoodfacts.org/images/products/401/110/097/7624/front_en.38.full.jpg',
    thumbUrl: 'https://images.openfoodfacts.org/images/products/401/110/097/7624/front_en.38.400.jpg',
  },
  {
    barcodes: ['5000159461122', '5000159459228'],
    name: 'Snickers Shokolad Batonchigi',
    nameRu: 'Шоколадный батончик Snickers с арахисом и карамелью',
    brand: 'Snickers (Mars)',
    category: 'Shirinliklar',
    weight: '50 g',
    unit: 'dona',
    description: 'Qovurilgan yeryong‘oq, cho‘ziluvchan karamel va nuga bilan qoplangan sutli shokolad.',
    ingredients: 'Yeryong‘oq, sutli shokolad (shakar, kakao moyi, kakao massasi, sut kukuni), glyukoza siropi, shakar, o‘simlik yog‘i, tuz, tuxum oqi kukuni.',
    allergens: 'Yeryong‘oq, sut, tuxum, soya.',
    manufacturer: 'Mars Incorporated',
    country: 'Rossiya / Germaniya',
    nutrition: {
      energy: '480 kcal / 2018 kJ',
      proteins: '8.6 g',
      fat: '28.0 g',
      carbohydrates: '54.0 g',
    },
    storageConditions: '+5°C dan +20°C gacha saqlang',
    imageUrl: 'https://images.openfoodfacts.org/images/products/500/015/946/1122/front_en.114.full.jpg',
  },
  {
    barcodes: ['5449000000996', '5449000011527'],
    name: 'Coca-Cola Classic Gazlangan Ichimlik',
    nameRu: 'Газированный напиток Coca-Cola Classic',
    brand: 'Coca-Cola',
    category: 'Ichimliklar',
    weight: '1.5 L',
    unit: 'dona',
    description: 'Klassik ta’mga ega original gazlangan ichimlik.',
    ingredients: 'Tozalangan gazlangan suv, shakar, tabiiy karamel bo‘yog‘i (E150d), ortofosfat kislotasi (E338), tabiiy xushbo‘ylantiruvchilar, kofein.',
    allergens: 'Yo‘q',
    manufacturer: 'CCI Bottlers Tashkent',
    country: 'O‘zbekiston',
    nutrition: {
      energy: '42 kcal / 180 kJ (100 ml)',
      proteins: '0 g',
      fat: '0 g',
      carbohydrates: '10.6 g',
    },
    storageConditions: 'Quyosh nuri tushmaydigan salqin joyda +2°C dan +25°C gacha saqlang',
    imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=1200&auto=format&fit=crop&q=90',
  },
  {
    barcodes: ['4680036912629'],
    name: 'Gorilla Energy Drink Classic',
    nameRu: 'Энергетический напиток Gorilla Energy Classic',
    brand: 'Gorilla Energy',
    category: 'Ichimliklar',
    weight: '450 ml',
    unit: 'dona',
    description: 'Taurin va L-karnitin bilan boyitilgan klassik energetik ichimlik.',
    ingredients: 'Suv, shakar, limon kislotasi, taurin, kofein, L-karnitin, vitaminlar kompleksi (B3, B5, B6, B7, B12).',
    allergens: 'Kofein miqdori yuqori. Bolalar va homilador ayollarga tavsiya etilmaydi.',
    manufacturer: 'Moscow Brewing Company',
    country: 'Rossiya',
    nutrition: {
      energy: '50 kcal / 210 kJ',
      proteins: '0 g',
      fat: '0 g',
      carbohydrates: '12.0 g',
    },
    storageConditions: '0°C dan +25°C gacha haroratda saqlang',
    imageUrl: 'https://images.openfoodfacts.org/images/products/468/003/691/2629/front_en.21.full.jpg',
  },
  {
    barcodes: ['8888045100019'],
    name: 'MacCoffee 3in1 Classic Kofe',
    nameRu: 'Кофейный напиток MacCoffee 3в1 Классический',
    brand: 'MacCoffee',
    category: 'Ichimliklar',
    weight: '20 g',
    unit: 'dona',
    description: 'Eritiluvchan qahva, o‘simlik qaymog‘i va shakar aralashmasi.',
    ingredients: 'Shakar, glyukoza siropi, o‘simlik yog‘i, eriydigan tabiiy kofe (10%), sut oqsili, stabilizatorlar.',
    allergens: 'Sut oqsili bor.',
    manufacturer: 'Food Empire Holdings',
    country: 'Singapur / Rossiya',
    nutrition: {
      energy: '430 kcal',
      proteins: '2.5 g',
      fat: '11.0 g',
      carbohydrates: '80.0 g',
    },
    storageConditions: 'Quruq joyda +20°C gacha saqlansin',
    imageUrl: 'https://images.openfoodfacts.org/images/products/888/804/510/0019/front_ru.3.full.jpg',
  },
  {
    barcodes: ['4780005551234'],
    name: 'Shakar Tozalangan Oq Qand',
    nameRu: 'Сахар белый очищенный свекловичный',
    brand: 'SAHAR.UZ Brend',
    category: 'Kundalik tovarlar',
    weight: '1 kg',
    unit: 'kg',
    description: 'Oliy toifali tozalangan oq shakar qandi. Choy va pishiriqlar uchun ideal.',
    ingredients: '100% tozalangan qand lavlagi shakari.',
    allergens: 'Yo‘q',
    manufacturer: 'Angren Shakar MChJ',
    country: 'O‘zbekiston',
    nutrition: {
      energy: '400 kcal / 1700 kJ',
      proteins: '0 g',
      fat: '0 g',
      carbohydrates: '99.8 g',
    },
    storageConditions: 'Nisbiy namligi 70% dan oshmaydigan quruq xonada saqlang',
    imageUrl: 'https://images.unsplash.com/photo-1581441363689-1f3c3c414635?w=1200&auto=format&fit=crop&q=90',
  },
];

export class CuratedProductDataProvider implements ProductDataProvider {
  public readonly name = 'CuratedRetailCatalog';
  public readonly sourceType: DataSourceType = 'CURATED_CATALOG';

  public async searchByBarcode(barcode: string): Promise<ProductProviderLookupResult | null> {
    const clean = barcode.trim().replace(/\D/g, '');
    if (!clean) return null;

    const matched = CURATED_RETAIL_ITEMS.find((item) =>
      item.barcodes.some((b) => b === clean || b.endsWith(clean) || clean.endsWith(b))
    );

    if (!matched) return null;

    return {
      source: this.sourceType,
      name: matched.name,
      brand: matched.brand,
      category: matched.category,
      weight: matched.weight,
      unit: matched.unit,
      description: matched.description,
      ingredients: matched.ingredients,
      allergens: matched.allergens,
      manufacturer: matched.manufacturer,
      country: matched.country,
      nutrition: matched.nutrition,
      storageConditions: matched.storageConditions,
      images: [
        {
          url: matched.imageUrl,
          highResUrl: matched.imageUrl,
          thumbUrl: matched.thumbUrl || matched.imageUrl,
          title: matched.name,
        },
      ],
      sourceUrl: 'https://sahar.uz/catalog/curated',
      confidence: 'HIGH',
    };
  }
}
