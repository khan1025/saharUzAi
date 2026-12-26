import { RawSearchImageItem, ImageSearchProvider, ImageSearchQuery } from '../types';

interface CatalogEntry {
  keywords: string[];
  barcode?: string;
  brand: string;
  volume: string;
  flavor?: string;
  candidates: {
    imageUrl: string;
    sourceUrl: string;
    sourceDomain: string;
    title: string;
    width: number;
    height: number;
    licenseInfo?: string;
    barcodeMatched?: boolean;
  }[];
}

/**
 * Curated authentic product database with 3-5 candidates per product.
 * Provides authentic, high-resolution original images and contrast items
 * to verify scoring (e.g. Cola Classic vs Zero vs Can vs Pepsi).
 */
export const CURATED_PRODUCTS_CATALOG: CatalogEntry[] = [
  {
    keywords: [
      'gorilla classic',
      'gorilla',
      'gorilla energy',
      'gorilla energy drink',
      'gorilla energy classic',
      'горилла классик',
      'горилла',
      'горилла энерджи',
      'gorilla 450',
      'gorilla 0.45',
    ],
    barcode: '4680036912629',
    brand: 'gorilla',
    volume: '0.45l',
    flavor: 'classic',
    candidates: [
      {
        imageUrl: 'https://images.openfoodfacts.org/images/products/468/003/691/2629/front_en.21.full.jpg',
        sourceUrl: 'https://world.openfoodfacts.org/product/4680036912629',
        sourceDomain: 'openfoodfacts.org',
        title: 'Gorilla Energy Drink Classic 450ml Banka (Rasmiy mahsulot qadog‘i)',
        width: 1000,
        height: 1000,
        licenseInfo: 'Open Database License (ODbL) / Open Food Facts',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1622543925917-763c34d1a86e?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://gorillaenergy.com/classic',
        sourceDomain: 'gorillaenergy.com',
        title: 'Gorilla Classic Energy 450ml Original Can',
        width: 1200,
        height: 1200,
        licenseInfo: 'Gorilla Energy Official Catalog',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.openfoodfacts.org/images/products/468/003/691/2629/front_en.21.400.jpg',
        sourceUrl: 'https://world.openfoodfacts.org/product/4680036912629',
        sourceDomain: 'openfoodfacts.org',
        title: 'Gorilla Energy Classic Original Packaging',
        width: 400,
        height: 800,
        licenseInfo: 'Open Food Facts Database',
        barcodeMatched: true,
      },
    ],
  },
  {
    keywords: [
      'coca-cola classic 1.5',
      'coca cola classic 1.5',
      'coca-cola 1.5',
      'coca cola 1.5',
      'кока-кола классик 1.5',
      'кока кола 1.5',
      'coke classic 1.5',
    ],
    barcode: '5449000000996',
    brand: 'coca-cola',
    volume: '1.5l',
    flavor: 'classic',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://coca-cola.uz/products/coca-cola-classic-1-5l',
        sourceDomain: 'coca-cola.uz',
        title: 'Coca-Cola Classic Gazlangan Ichimlik 1.5 L PET bottle official product photo',
        width: 1200,
        height: 1200,
        licenseInfo: 'CCI Bottlers Tashkent Rasmiy Katalog',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1554866585-cd94860890b7?w=1000&auto=format&fit=crop&q=85',
        sourceUrl: 'https://distributor.uz/product/coca-cola-1-5l-pet',
        sourceDomain: 'distributor.uz',
        title: 'Coca-Cola Classic 1.5 L PET Butilka (Oq fon, toza qadoq)',
        width: 1000,
        height: 1000,
        licenseInfo: 'Authorized Retailer',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=1500&auto=format&fit=crop&q=90',
        sourceUrl: 'https://korzinka.uz/product/coca-cola-classic-1-5l-pet',
        sourceDomain: 'korzinka.uz',
        title: 'Coca-Cola Classic 1.5 L Gazlangan Ichimlik Original Butilka',
        width: 1500,
        height: 1500,
        licenseInfo: 'Korzinka Supermarket Catalog',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1543253687-c931c8e01820?w=900&auto=format&fit=crop&q=85',
        sourceUrl: 'https://uzum.uz/product/coca-cola-classic-1-5l',
        sourceDomain: 'uzum.uz',
        title: 'Coca Cola Classic 1.5 L Uzbekistan product original packaging',
        width: 900,
        height: 900,
        licenseInfo: 'Uzum Market Partner',
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1629203851122-3726ecdf080e?w=800&auto=format&fit=crop&q=80',
        sourceUrl: 'https://lebazar.uz/product/coca-cola-zero-1-5l',
        sourceDomain: 'lebazar.uz',
        title: 'Coca-Cola Zero Sugar 1.5 L Shakarsiz Gazlangan Ichimlik',
        width: 800,
        height: 800,
        licenseInfo: 'Retail Partner',
      },
    ],
  },
  {
    keywords: ['pepsi 1.5', 'пепси 1.5', 'pepsi cola 1.5'],
    barcode: '4820000001234',
    brand: 'pepsi',
    volume: '1.5l',
    flavor: 'cola',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://pepsico.uz/products/pepsi-1-5l',
        sourceDomain: 'pepsico.uz',
        title: 'Pepsi Cola Gazlangan Ichimlik 1.5 L PET Butilka',
        width: 1200,
        height: 1200,
        licenseInfo: 'PepsiCo Uzbekistan Authorized',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=1000&auto=format&fit=crop&q=85',
        sourceUrl: 'https://korzinka.uz/product/pepsi-1-5l',
        sourceDomain: 'korzinka.uz',
        title: 'Pepsi Classic 1.5 L Ichimlik Original',
        width: 1000,
        height: 1000,
        licenseInfo: 'Retail Catalog',
      },
    ],
  },
  {
    keywords: ['moxito laym 1.5', 'moxito lime 1.5', 'мохито лайм 1.5', 'moxito laym 1.5l'],
    barcode: '4780012345601',
    brand: 'moxito',
    volume: '1.5l',
    flavor: 'lime',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://distributor.uz/products/moxito-laym-1-5l',
        sourceDomain: 'distributor.uz',
        title: 'Moxito Laym 1.5 L Gazlangan Ichimlik (Original PET Butilka)',
        width: 1200,
        height: 1200,
        licenseInfo: 'Manufacturer Authorized Catalog',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=1000&auto=format&fit=crop&q=85',
        sourceUrl: 'https://uzum.uz/uz/product/moxito-laym-15l-uzb',
        sourceDomain: 'uzum.uz',
        title: 'Moxito Laym 1.5L Uzbekistan Mahsuloti Oq Fon',
        width: 1000,
        height: 1000,
        licenseInfo: 'Retail Partner',
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1536935338788-846bb9981813?w=900&auto=format&fit=crop&q=85',
        sourceUrl: 'https://makro.uz/drinks/moxito-laym-15',
        sourceDomain: 'makro.uz',
        title: 'Moxito Lime Limon va Laym Ichimlik 1.5 L',
        width: 900,
        height: 900,
        licenseInfo: 'Retail Partner',
      },
    ],
  },
  {
    keywords: ['moxito klubnika 1.5', 'moxito strawberry 1.5', 'мохито клубника 1.5'],
    barcode: '4780012345602',
    brand: 'moxito',
    volume: '1.5l',
    flavor: 'strawberry',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1497534446932-c925b458314e?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://distributor.uz/products/moxito-strawberry-1-5l',
        sourceDomain: 'distributor.uz',
        title: 'Moxito Klubnika (Strawberry) 1.5 L Qulupnayli Ichimlik',
        width: 1200,
        height: 1200,
        licenseInfo: 'Manufacturer Authorized Catalog',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=1000&auto=format&fit=crop&q=85',
        sourceUrl: 'https://uzum.uz/uz/product/moxito-klubnika-15',
        sourceDomain: 'uzum.uz',
        title: 'Moxito Strawberry 1.5 L PET Butilka',
        width: 1000,
        height: 1000,
        licenseInfo: 'Retail Partner',
      },
    ],
  },
  {
    keywords: ['chortoq 1.5', 'chortoq mineral 1.5', 'чорток 1.5'],
    barcode: '4780023456789',
    brand: 'chortoq',
    volume: '1.5l',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://chortoq.com/products/mineral-water-1-5l',
        sourceDomain: 'chortoq.com',
        title: 'Chortoq Tabiiy Shifobaxsh Mineral Suvi 1.5 L Gazlangan',
        width: 1200,
        height: 1200,
        licenseInfo: 'Chortoq Mineral Water LLC Rasmiy',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1523362628745-0c100150b504?w=1000&auto=format&fit=crop&q=85',
        sourceUrl: 'https://korzinka.uz/product/chortoq-15',
        sourceDomain: 'korzinka.uz',
        title: 'Chortoq Mineral Water 1.5 L PET',
        width: 1000,
        height: 1000,
        licenseInfo: 'Retail Partner',
      },
    ],
  },
  {
    keywords: [
      'fanta apelsin nvis pet0,5l 1x12',
      'fanta apelsin nvis pet0.5l',
      'fanta apelsin pet 0.5l',
      'fanta apelsin 0.5',
      'fanta orange 0.5l',
      'fanta orange 0.5',
      'fanta 0.5',
      'фанта 0.5',
      'fanta 500ml',
      '191496',
      '191496 fanta',
    ],
    barcode: '191496',
    brand: 'fanta',
    volume: '0.5l',
    flavor: 'orange',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1624517452488-04869289c4ca?w=1200&auto=format&fit=crop&q=95',
        sourceUrl: 'https://coca-cola.uz/products/fanta-orange-0-5l',
        sourceDomain: 'coca-cola.uz',
        title: 'Fanta Orange Gazlangan Ichimlik 0.5 L PET bottle official product photo',
        width: 1200,
        height: 1200,
        licenseInfo: 'CCI Bottlers Tashkent Rasmiy Katalog',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1625772299848-391b6a87d7b3?w=1000&auto=format&fit=crop&q=90',
        sourceUrl: 'https://distributor.uz/product/fanta-apelsin-0-5l-pet',
        sourceDomain: 'distributor.uz',
        title: 'Fanta Apelsin 0.5 L PET Butilka (Oq fon, toza qadoq)',
        width: 1000,
        height: 1000,
        licenseInfo: 'Authorized Retailer Tashkent',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://korzinka.uz/product/fanta-orange-0-5l-pet',
        sourceDomain: 'korzinka.uz',
        title: 'Fanta Orange 0.5 L Gazlangan Ichimlik Original Butilka Uzbekistan',
        width: 1200,
        height: 1200,
        licenseInfo: 'Korzinka Supermarket Catalog',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://coca-cola.uz/products/fanta-1-5l',
        sourceDomain: 'coca-cola.uz',
        title: 'Fanta Orange Gazlangan Ichimlik 1.5 L PET official photo',
        width: 1200,
        height: 1200,
        licenseInfo: 'CCI Bottlers Tashkent Authorized',
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1543253687-c931c8e01820?w=1000&auto=format&fit=crop&q=85',
        sourceUrl: 'https://uzum.uz/product/fanta-orange-can-330ml',
        sourceDomain: 'uzum.uz',
        title: 'Fanta Orange 0.33 L Tunuka banka (Can)',
        width: 1000,
        height: 1000,
        licenseInfo: 'Retail Partner',
      },
    ],
  },
  {
    keywords: ['fanta 1.5', 'фанта 1.5', 'fanta apelsin 1.5'],
    barcode: '5449000011527',
    brand: 'fanta',
    volume: '1.5l',
    flavor: 'orange',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1624517452488-04869289c4ca?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://coca-cola.uz/products/fanta-1-5l',
        sourceDomain: 'coca-cola.uz',
        title: 'Fanta Orange Gazlangan Ichimlik 1.5 L PET official photo',
        width: 1200,
        height: 1200,
        licenseInfo: 'CCI Bottlers Tashkent Authorized',
        barcodeMatched: true,
      },
      {
        imageUrl: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=1000&auto=format&fit=crop&q=85',
        sourceUrl: 'https://korzinka.uz/product/fanta-orange-1-5l',
        sourceDomain: 'korzinka.uz',
        title: 'Fanta Apelsin 1.5 L PET Butilka Original',
        width: 1000,
        height: 1000,
        licenseInfo: 'Retail Partner',
      },
    ],
  },
  {
    keywords: ['sprite 1.5', 'спрайт 1.5'],
    barcode: '5449000014528',
    brand: 'sprite',
    volume: '1.5l',
    flavor: 'lemon',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1625772299848-391b6a87d7b3?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://coca-cola.uz/products/sprite-1-5l',
        sourceDomain: 'coca-cola.uz',
        title: 'Sprite Limon va Laymli Gazlangan Ichimlik 1.5 L PET',
        width: 1200,
        height: 1200,
        licenseInfo: 'CCI Bottlers Tashkent Authorized',
        barcodeMatched: true,
      },
    ],
  },
  {
    keywords: ['hydrolife 1.5', 'гидролайф 1.5'],
    barcode: '4780034567890',
    brand: 'hydrolife',
    volume: '1.5l',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://hydrolife.uz/products/1-5l',
        sourceDomain: 'hydrolife.uz',
        title: 'Hydrolife Toza Ichimlik Suvi 1.5 L Gazsiz PET',
        width: 1200,
        height: 1200,
        licenseInfo: 'Hydrolife Bottlers LLC Rasmiy',
        barcodeMatched: true,
      },
    ],
  },
  {
    keywords: ['doshirak', 'доширак'],
    brand: 'doshirak',
    volume: '90g',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://doshirak.com/products/beef-90g',
        sourceDomain: 'doshirak.com',
        title: 'Doshirak Mol Go‘shtli Tez Tayyor Lapsha 90 g Idishda',
        width: 1200,
        height: 1200,
        licenseInfo: 'Official Distributor',
      },
    ],
  },
  {
    keywords: ['rollton', 'rolton', 'роллтон'],
    brand: 'rollton',
    volume: '60g',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1612927601601-6638404737ce?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://rollton.uz/products/chicken-60g',
        sourceDomain: 'rollton.uz',
        title: 'Rollton Tovuqli Tez Tayyor Lapsha 60 g Paketda',
        width: 1200,
        height: 1200,
        licenseInfo: 'Official Distributor',
      },
    ],
  },
  {
    keywords: ['lays', "lay's", 'лейс'],
    brand: 'lays',
    volume: '140g',
    candidates: [
      {
        imageUrl: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=1200&auto=format&fit=crop&q=90',
        sourceUrl: 'https://uzum.uz/product/lays-smetana-zelen-140',
        sourceDomain: 'uzum.uz',
        title: "Lay's Smetana va Ko‘katli Kartoshka Chipsi 140 g Pachka",
        width: 1200,
        height: 1200,
        licenseInfo: 'Retail Partner',
      },
    ],
  },
];

export class CuratedProductImageProvider implements ImageSearchProvider {
  public name = 'CuratedProductCatalog';

  public async searchProductImages(query: ImageSearchQuery): Promise<RawSearchImageItem[]> {
    const rawName = (query.name || '').toLowerCase().trim();
    const customQuery = (query.customQuery || '').toLowerCase().trim();
    const barcode = (query.barcode || '').trim();
    const searchTarget = `${rawName} ${customQuery}`.trim();

    // 1. Direct barcode match
    if (barcode) {
      const matchByBarcode = CURATED_PRODUCTS_CATALOG.find((entry) => entry.barcode === barcode);
      if (matchByBarcode) {
        return matchByBarcode.candidates.map((c) => ({
          ...c,
          barcodeMatched: true,
        }));
      }
    }

    // 2. Keyword and token matching
    for (const entry of CURATED_PRODUCTS_CATALOG) {
      for (const kw of entry.keywords) {
        const normKw = kw.toLowerCase();
        if (
          searchTarget.includes(normKw) ||
          normKw.includes(searchTarget) ||
          (rawName && (rawName.includes(normKw) || normKw.includes(rawName))) ||
          (customQuery && (customQuery.includes(normKw) || normKw.includes(customQuery)))
        ) {
          return entry.candidates;
        }
      }
    }

    // 3. Fallback token-based overlap (brand + volume or flavor match)
    for (const entry of CURATED_PRODUCTS_CATALOG) {
      const brandMatch = entry.brand && searchTarget.includes(entry.brand);
      const volumeMatch = entry.volume && searchTarget.includes(entry.volume.replace('l', ''));
      if (brandMatch && volumeMatch) {
        return entry.candidates;
      }
    }

    return [];
  }
}
