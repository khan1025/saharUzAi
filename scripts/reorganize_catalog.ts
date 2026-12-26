import fs from 'fs';
import path from 'path';

interface Category {
  id: string;
  name_uz: string;
  name_ru: string;
  nameUz: string;
  nameRu: string;
  icon: string;
  image: string;
  slug: string;
  sort_order: number;
  order: number;
  is_active: boolean;
  isActive: boolean;
  description_uz: string;
  description_ru: string;
  parent_group?: string;
  created_at: string;
  updated_at: string;
}

interface ProductVariant {
  id: string;
  sku: string;
  variantName: string;
  barcode: string;
  price: number;
  oldPrice?: number;
  costPrice?: number;
  lastPurchaseCost?: number;
  lastPurchaseCostUpdatedAt?: string;
  stockQuantity: number;
  minStock?: number;
  image?: string;
  weight?: string;
  flavor?: string;
  flavorRu?: string;
  status?: 'active' | 'out_of_stock' | 'pending';
  isAvailable?: boolean;
  originalProductId?: string;
}

interface Product {
  id: string;
  category_id?: string;
  categoryId?: string;
  categorySlug?: string;
  name_uz?: string;
  nameUz?: string;
  name_ru?: string;
  nameRu?: string;
  name?: string;
  original_name?: string;
  originalName?: string;
  brand?: string;
  description_uz?: string;
  descriptionUz?: string;
  description_ru?: string;
  descriptionRu?: string;
  image?: string;
  images?: string[];
  price: number;
  cost_price?: number;
  costPrice?: number;
  last_purchase_cost?: number;
  lastPurchaseCost?: number;
  last_purchase_cost_updated_at?: string;
  lastPurchaseCostUpdatedAt?: string;
  unit: string;
  base_unit?: string;
  stock_quantity?: number;
  stockQuantity?: number;
  stock?: number;
  is_active?: boolean;
  isActive?: boolean;
  is_available?: boolean;
  inStock?: boolean;
  has_variants?: boolean;
  hasVariants?: boolean;
  is_parent_product?: boolean;
  isParentProduct?: boolean;
  is_variant_child?: boolean;
  isVariantChild?: boolean;
  parent_product_id?: string | null;
  parentProductId?: string | null;
  available_weights?: string[];
  availableWeights?: string[];
  available_flavors?: string[];
  availableFlavors?: string[];
  min_variant_price?: number;
  minVariantPrice?: number;
  max_variant_price?: number;
  maxVariantPrice?: number;
  variants?: ProductVariant[];
  lifecycle_status?: string;
  lifecycleStatus?: string;
  is_deleted?: boolean;
  isDeleted?: boolean;
  customer_visibility?: string;
  customerVisibility?: string;
  stock_status?: string;
  stockStatus?: string;
  status?: string;
  created_at?: string;
  updated_at?: string;
  low_stock_threshold?: number;
  lowStockThreshold?: number;
  sku?: string;
  barcode?: string;
  is_popular?: boolean;
  isPopular?: boolean;
  is_featured?: boolean;
  isFeatured?: boolean;
  rating?: number;
  reviewsCount?: number;
  [key: string]: any;
}

const DB_PATH = path.resolve('data/sahar_central_db.json');
const raw = fs.readFileSync(DB_PATH, 'utf8');
const db = JSON.parse(raw);

console.log('--- STARTING CATALOG REORGANIZATION ---');
console.log(`Original Products: ${db.products.length}`);
console.log(`Original Categories: ${db.categories.length}`);

// 1. Comprehensive Standard 27 Categories
const now = new Date().toISOString();
export const COMPREHENSIVE_CATEGORIES: Category[] = [
  // Ichimliklar
  {
    id: 'cat-ichimliklar',
    name_uz: 'Gazlangan ichimliklar',
    name_ru: 'Газированные напитки',
    nameUz: 'Gazlangan ichimliklar',
    nameRu: 'Газированные напитки',
    icon: '🥤',
    image: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=600&auto=format&fit=crop&q=80',
    slug: 'gazlangan-ichimliklar',
    sort_order: 1,
    order: 1,
    is_active: true,
    isActive: true,
    description_uz: 'Coca-Cola, Fanta, Sprite, Pepsi va boshqa tetiklantiruvchi gazlangan ichimliklar',
    description_ru: 'Coca-Cola, Fanta, Sprite, Pepsi и другие освежающие газированные напитки',
    parent_group: 'Ichimliklar',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-suv',
    name_uz: 'Ichimlik suvi',
    name_ru: 'Питьевая вода',
    nameUz: 'Ichimlik suvi',
    nameRu: 'Питьевая вода',
    icon: '💧',
    image: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
    slug: 'ichimlik-suvi',
    sort_order: 2,
    order: 2,
    is_active: true,
    isActive: true,
    description_uz: 'Gazsiz va gazli toza tog‘ va mineral ichimlik suvlari (0.5L dan 18.9L gacha)',
    description_ru: 'Негазированная и газированная горная и минеральная питьевая вода',
    parent_group: 'Ichimliklar',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-sharbat',
    name_uz: 'Sharbatlar va nektarlar',
    name_ru: 'Соки и нектары',
    nameUz: 'Sharbatlar va nektarlar',
    nameRu: 'Соки и нектары',
    icon: '🧃',
    image: 'https://images.unsplash.com/photo-1613478223719-2ab802602423?w=600&auto=format&fit=crop&q=80',
    slug: 'sharbatlar-va-nektarlar',
    sort_order: 3,
    order: 3,
    is_active: true,
    isActive: true,
    description_uz: 'Tabiiy mevali sharbatlar, nektarlar, mors va kompotlar',
    description_ru: 'Натуральные фруктовые соки, нектары, морсы и компоты',
    parent_group: 'Ichimliklar',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-energetik',
    name_uz: 'Energetik ichimliklar',
    name_ru: 'Энергетические напитки',
    nameUz: 'Energetik ichimliklar',
    nameRu: 'Энергетические напитки',
    icon: '⚡',
    image: 'https://images.unsplash.com/photo-1622543925917-763c34d1a86e?w=600&auto=format&fit=crop&q=80',
    slug: 'energetik-ichimliklar',
    sort_order: 4,
    order: 4,
    is_active: true,
    isActive: true,
    description_uz: 'Flash, Gorilla, 18+, Rockstar, Red Bull kabi quvvat beruvchi energetiklar',
    description_ru: 'Энергетические напитки для бодрости и энергии: Flash, Gorilla, 18+ и др.',
    parent_group: 'Ichimliklar',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-choy-qahva',
    name_uz: 'Choy va qahva',
    name_ru: 'Чай и кофе',
    nameUz: 'Choy va qahva',
    nameRu: 'Чай и кофе',
    icon: '☕',
    image: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=600&auto=format&fit=crop&q=80',
    slug: 'choy-va-qahva',
    sort_order: 5,
    order: 5,
    is_active: true,
    isActive: true,
    description_uz: 'Qora va ko‘k choylar, muzdek choylar (Fuse Tea, Lipton), eruvchan qahvalar va 3v1',
    description_ru: 'Черный и зеленый чай, холодный чай, сублимированный кофе и напитки 3в1',
    parent_group: 'Ichimliklar',
    created_at: now,
    updated_at: now
  },

  // Oziq-ovqat & Shirinliklar
  {
    id: 'cat-snacks',
    name_uz: 'Chips va gazaklar',
    name_ru: 'Чипсы и снеки',
    nameUz: 'Chips va gazaklar',
    nameRu: 'Чипсы и снеки',
    icon: '🥔',
    image: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=600&auto=format&fit=crop&q=80',
    slug: 'chips-va-gazaklar',
    sort_order: 6,
    order: 6,
    is_active: true,
    isActive: true,
    description_uz: 'Lay’s, XrusTeam, kartoshka chipslari, krush, krakerlar va mazali qurtlar',
    description_ru: 'Картофельные чипсы Lay’s, сухарики XrusTeam, снеки и национальный курт',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-shirinliklar',
    name_uz: 'Shokoladlar va batonchiklar',
    name_ru: 'Шоколад и батончики',
    nameUz: 'Shokoladlar va batonchiklar',
    nameRu: 'Шоколад и батончики',
    icon: '🍫',
    image: 'https://images.unsplash.com/photo-1549007994-cb92caebd54b?w=600&auto=format&fit=crop&q=80',
    slug: 'shokoladlar-va-batonchiklar',
    sort_order: 7,
    order: 7,
    is_active: true,
    isActive: true,
    description_uz: 'Snickers, Mars, Twix, Alpen Gold shokoladlari, shokoladli kremlar va batonchiklar',
    description_ru: 'Шоколадные плитки, батончики Snickers, шоколадные пасты Chococream и др.',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-konfetlar',
    name_uz: 'Konfetlar va sharq shirinliklari',
    name_ru: 'Конфеты и восточные сладости',
    nameUz: 'Konfetlar va sharq shirinliklari',
    nameRu: 'Конфеты и восточные сладости',
    icon: '🍬',
    image: 'https://images.unsplash.com/photo-1582058091505-f87a2e55a40f?w=600&auto=format&fit=crop&q=80',
    slug: 'konfetlar-va-sharq-shirinliklari',
    sort_order: 8,
    order: 8,
    is_active: true,
    isActive: true,
    description_uz: 'Vafli konfetlar, karamel, sarik novvot, saqichlar va sharq holvalari',
    description_ru: 'Вафельные конфеты, карамель, восточный нават, жевательные резинки и сладости',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-pishiriqlar',
    name_uz: 'Pechenye, vafli va pishiriqlar',
    name_ru: 'Печенье, вафли и выпечка',
    nameUz: 'Pechenye, vafli va pishiriqlar',
    nameRu: 'Печенье, вафли и выпечка',
    icon: '🍪',
    image: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=600&auto=format&fit=crop&q=80',
    slug: 'pechenye-vafli-va-pishiriqlar',
    sort_order: 9,
    order: 9,
    is_active: true,
    isActive: true,
    description_uz: 'Kruassanlar, pechenye, vafli, ponchiklar, ruletlar va shirin piroglar',
    description_ru: 'Круассаны, печенье, хрустящие вафли, пончики, рулеты и пирожные',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-semechka',
    name_uz: 'Semechka va yong‘oqlar',
    name_ru: 'Семечки и орешки',
    nameUz: 'Semechka va yong‘oqlar',
    nameRu: 'Семечки и орешки',
    icon: '🌻',
    image: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
    slug: 'semechka-va-yongoqlar',
    sort_order: 10,
    order: 10,
    is_active: true,
    isActive: true,
    description_uz: 'ERMAK qovurilgan pista va semechkalari, bodom, funduk va xandon pistalar',
    description_ru: 'Жареные отборные семечки ERMAK, фисташки, миндаль, фундук и орехи',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-non',
    name_uz: 'Non va xamir mahsulotlari',
    name_ru: 'Хлеб и тесто',
    nameUz: 'Non va xamir mahsulotlari',
    nameRu: 'Хлеб и тесто',
    icon: '🥖',
    image: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80',
    slug: 'non-va-xamir-mahsulotlari',
    sort_order: 11,
    order: 11,
    is_active: true,
    isActive: true,
    description_uz: 'Mazzali qatlama non, lavash xamiri, pizza xamiri va yarim tayyor xamirlar',
    description_ru: 'Хлебные изделия, тесто для лаваша и пиццы, слоеное тесто',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-sut',
    name_uz: 'Sut va sut mahsulotlari',
    name_ru: 'Молочные продукты',
    nameUz: 'Sut va sut mahsulotlari',
    nameRu: 'Молочные продукты',
    icon: '🥛',
    image: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
    slug: 'sut-va-sut-mahsulotlari',
    sort_order: 12,
    order: 12,
    is_active: true,
    isActive: true,
    description_uz: 'Tabiiy sut (Lactel), tvorog (Lattico), smetana, kefir, quyultirilgan sut va muzqaymoqlar',
    description_ru: 'Молоко, творог, сметана, кефир, сгущенное молоко и мороженое',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-pishloq',
    name_uz: 'Pishloq va sariyog‘',
    name_ru: 'Сыр и масло',
    nameUz: 'Pishloq va sariyog‘',
    nameRu: 'Сыр и масло',
    icon: '🧀',
    image: 'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?w=600&auto=format&fit=crop&q=80',
    slug: 'pishloq-va-sariyog',
    sort_order: 13,
    order: 13,
    is_active: true,
    isActive: true,
    description_uz: 'Golland va rossiyskiy pishloqlar, tabiiy qaymoqli sariyog‘ va margarinlar',
    description_ru: 'Твердые и полутвердые сыры, сливочное масло и маргарин',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-gosht',
    name_uz: 'Kolbasa va go‘sht mahsulotlari',
    name_ru: 'Колбасы и мясные изделия',
    nameUz: 'Kolbasa va go‘sht mahsulotlari',
    nameRu: 'Колбасы и мясные изделия',
    icon: '🥩',
    image: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=600&auto=format&fit=crop&q=80',
    slug: 'kolbasa-va-gosht-mahsulotlari',
    sort_order: 14,
    order: 14,
    is_active: true,
    isActive: true,
    description_uz: 'Halol dudlangan kolbasalar, salyami, sosiskalar, tovuq go‘shti va chuchvaralar',
    description_ru: 'Колбасные изделия, салями, сосиски, куриное мясо и пельмени',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-baqqollik',
    name_uz: 'Makaron, lapsha va yormalar',
    name_ru: 'Макароны, лапша и крупы',
    nameUz: 'Makaron, lapsha va yormalar',
    nameRu: 'Макароны, лапша и крупы',
    icon: '🍝',
    image: 'https://images.unsplash.com/photo-1612927601601-6638404737ce?w=600&auto=format&fit=crop&q=80',
    slug: 'makaron-lapsha-va-yormalar',
    sort_order: 15,
    order: 15,
    is_active: true,
    isActive: true,
    description_uz: 'Makfa makaronlari, Bigbon, Hot Lunch tez lapshalar, grechka, manna va ovsyanka',
    description_ru: 'Макароны Makfa, лапша быстрого приготовления Bigbon, гречка, манка и крупы',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-un-shakar',
    name_uz: 'Guruch, un va shakar',
    name_ru: 'Мука, рис и сахар',
    nameUz: 'Guruch, un va shakar',
    nameRu: 'Мука, рис и сахар',
    icon: '🍚',
    image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&auto=format&fit=crop&q=80',
    slug: 'guruch-un-va-shakar',
    sort_order: 16,
    order: 16,
    is_active: true,
    isActive: true,
    description_uz: 'Oliy navli bug‘doy uni, shakar (Safia), tozalangan lazer guruch va osh tuzi',
    description_ru: 'Пшеничная мука высшего сорта, сахар-песок Safia, рис и пищевая соль',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-yog',
    name_uz: 'O‘simlik yog‘lari',
    name_ru: 'Растительные масла',
    nameUz: 'O‘simlik yog‘lari',
    nameRu: 'Растительные масла',
    icon: '🌻',
    image: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&auto=format&fit=crop&q=80',
    slug: 'osimlik-yoglari',
    sort_order: 17,
    order: 17,
    is_active: true,
    isActive: true,
    description_uz: 'Tozalangan pista yog‘i (Oren, Divniy, Oltin Kalit), paxta yog‘i va zaytun yog‘i',
    description_ru: 'Подсолнечное рафинированное масло, хлопковое и оливковое масло',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-ziravor-konserva',
    name_uz: 'Souslar, ziravorlar va konservalar',
    name_ru: 'Соусы, специи и консервы',
    nameUz: 'Souslar, ziravorlar va konservalar',
    nameRu: 'Соусы, специи и консервы',
    icon: '🥫',
    image: 'https://images.unsplash.com/photo-1589135233689-d56d11a7bb7d?w=600&auto=format&fit=crop&q=80',
    slug: 'souslar-ziravorlar-va-konservalar',
    sort_order: 18,
    order: 18,
    is_active: true,
    isActive: true,
    description_uz: 'Goroshek Naturella, makkajo‘xori, tomat pastasi, mayonez, ketchup va mevali djemlar',
    description_ru: 'Зеленый горошек, кукуруза, томатная паста, майонез, соусы и фруктовые джемы',
    parent_group: 'Oziq-ovqat',
    created_at: now,
    updated_at: now
  },

  // Maishiy kimyo
  {
    id: 'cat-kir-yuvish',
    name_uz: 'Kir yuvish vositalari va kapsulalar',
    name_ru: 'Средства для стирки и капсулы',
    nameUz: 'Kir yuvish vositalari va kapsulalar',
    nameRu: 'Средства для стирки и капсулы',
    icon: '🫧',
    image: 'https://images.unsplash.com/photo-1610557892470-55d9e80c0bce?w=600&auto=format&fit=crop&q=80',
    slug: 'kir-yuvish-vositalari-va-kapsulalar',
    sort_order: 19,
    order: 19,
    is_active: true,
    isActive: true,
    description_uz: 'Tide, Ariel kir yuvish poroshogi, gel avtomat va kir yuvish kapsulalari',
    description_ru: 'Стиральные порошки Tide, Ariel, гели для стирки и капсулы',
    parent_group: 'Maishiy kimyo',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-idish-yuvish',
    name_uz: 'Idish yuvish vositalari',
    name_ru: 'Средства для мытья посуды',
    nameUz: 'Idish yuvish vositalari',
    nameRu: 'Средства для мытья посуды',
    icon: '🍽️',
    image: 'https://images.unsplash.com/photo-1585670270608-b4be2f628ff3?w=600&auto=format&fit=crop&q=80',
    slug: 'idish-yuvish-vositalari',
    sort_order: 20,
    order: 20,
    is_active: true,
    isActive: true,
    description_uz: 'Fairy, Pril idish yuvish suyuqliklari va yog‘ ketkazuvchi konsentratlar',
    description_ru: 'Жидкости и гели для мытья посуды Fairy, Pril против жира',
    parent_group: 'Maishiy kimyo',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-tozalash',
    name_uz: 'Tozalash va dezinfeksiya',
    name_ru: 'Средства для уборки и дезинфекции',
    nameUz: 'Tozalash va dezinfeksiya',
    nameRu: 'Средства для уборки и дезинфекции',
    icon: '🧹',
    image: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?w=600&auto=format&fit=crop&q=80',
    slug: 'tozalash-va-dezinfeksiya',
    sort_order: 21,
    order: 21,
    is_active: true,
    isActive: true,
    description_uz: 'Domestos, xlor, oyna va pol tozalash vositalari hamda dezinfektorlar',
    description_ru: 'Чистящие средства Domestos, хлорные отбеливатели и средства для полов',
    parent_group: 'Maishiy kimyo',
    created_at: now,
    updated_at: now
  },

  // Shaxsiy gigiyena
  {
    id: 'cat-sovun',
    name_uz: 'Sovun va dush gellari',
    name_ru: 'Мыло и гели для душа',
    nameUz: 'Sovun va dush gellari',
    nameRu: 'Мыло и гели для душа',
    icon: '🧼',
    image: 'https://images.unsplash.com/photo-1607006314592-a169b007908b?w=600&auto=format&fit=crop&q=80',
    slug: 'sovun-va-dush-gellari',
    sort_order: 22,
    order: 22,
    is_active: true,
    isActive: true,
    description_uz: 'Duru, Safeguard xushbo‘y qattiq va suyuq qo‘l sovunlari hamda dush gellari',
    description_ru: 'Туалетное и жидкое мыло Duru, антибактериальное мыло и гели для душа',
    parent_group: 'Shaxsiy gigiyena',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-shampun',
    name_uz: 'Shampun va soch parvarishi',
    name_ru: 'Шампуни и уход за волосами',
    nameUz: 'Shampun va soch parvarishi',
    nameRu: 'Шампуни и уход за волосами',
    icon: '🧴',
    image: 'https://images.unsplash.com/photo-1535585209827-a15fcdbc4c2d?w=600&auto=format&fit=crop&q=80',
    slug: 'shampun-va-soch-parvarishi',
    sort_order: 23,
    order: 23,
    is_active: true,
    isActive: true,
    description_uz: 'Qazg‘oqqa qarshi va oziqlantiruvchi shampunlar, balzamlar va tabiiy bo‘yoqlar',
    description_ru: 'Шампуни против перхоти, восстанавливающие бальзамы и крем-краски для волос',
    parent_group: 'Shaxsiy gigiyena',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-tish',
    name_uz: 'Tish pastasi va cho‘tkalar',
    name_ru: 'Зубная паста и щетки',
    nameUz: 'Tish pastasi va cho‘tkalar',
    nameRu: 'Зубная паста и щетки',
    icon: '🪥',
    image: 'https://images.unsplash.com/photo-1559591937-e62fb330bc1f?w=600&auto=format&fit=crop&q=80',
    slug: 'tish-pastasi-va-chotkalar',
    sort_order: 24,
    order: 24,
    is_active: true,
    isActive: true,
    description_uz: 'Colgate Triple Action tish pastasi va oilaviy tish cho‘tkalari',
    description_ru: 'Зубные пасты Colgate, защита десен и эмали, зубные щетки',
    parent_group: 'Shaxsiy gigiyena',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-gigiyena',
    name_uz: 'Shaxsiy gigiyena va salfetkalar',
    name_ru: 'Личная гигиена и салфетки',
    nameUz: 'Shaxsiy gigiyena va salfetkalar',
    nameRu: 'Личная гигиена и салфетки',
    icon: '🧻',
    image: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
    slug: 'shaxsiy-gigiyena-va-salfetkalar',
    sort_order: 25,
    order: 25,
    is_active: true,
    isActive: true,
    description_uz: 'Nam salfetkalar (Ipak, Dafna), oshxona sochiqlari (Selpak), hojatxona qog‘ozi va tagliklar',
    description_ru: 'Влажные салфетки, бумажные полотенца Selpak, туалетная бумага и средства гигиены',
    parent_group: 'Shaxsiy gigiyena',
    created_at: now,
    updated_at: now
  },

  // Uy-ro‘zg‘or & Aksessuarlar
  {
    id: 'cat-xojalik',
    name_uz: 'Uy-ro‘zg‘or va xo‘jalik buyumlari',
    name_ru: 'Хозтовары и посуда',
    nameUz: 'Uy-ro‘zg‘or va xo‘jalik buyumlari',
    nameRu: 'Хозтовары и посуда',
    icon: '🏠',
    image: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?w=600&auto=format&fit=crop&q=80',
    slug: 'uy-rozgor-va-xojalik-buyumlari',
    sort_order: 26,
    order: 26,
    is_active: true,
    isActive: true,
    description_uz: 'Paketlar, bir martalik idishlar, folga, tish tozalagich, elim, batareyalar va kanselyariya',
    description_ru: 'Пакеты, одноразовая посуда, фольга, клей, батарейки и канцтовары',
    parent_group: 'Uy-ro‘zg‘or',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-elektronika',
    name_uz: 'Elektronika va aksessuarlar',
    name_ru: 'Электроника и аксессуары',
    nameUz: 'Elektronika va aksessuarlar',
    nameRu: 'Электроника и аксессуары',
    icon: '🔌',
    image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80',
    slug: 'elektronika-va-aksessuarlar',
    sort_order: 27,
    order: 27,
    is_active: true,
    isActive: true,
    description_uz: 'Simsiz va simli naushniklar, tezkor quvvatlagich bloklari, Type-C va Lightning kabellar, SIM-kartalar',
    description_ru: 'Наушники, кабели питания Type-C / Lightning, адаптеры и SIM-карты',
    parent_group: 'Uy-ro‘zg‘or',
    created_at: now,
    updated_at: now
  },
  {
    id: 'cat-kundalik',
    name_uz: 'Umumiy va boshqa tovarlar',
    name_ru: 'Прочие и общие товары',
    nameUz: 'Umumiy va boshqa tovarlar',
    nameRu: 'Прочие и общие товары',
    icon: '📦',
    image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&auto=format&fit=crop&q=80',
    slug: 'umumiy-va-boshqa-tovarlar',
    sort_order: 28,
    order: 28,
    is_active: true,
    isActive: true,
    description_uz: 'Boshqa turdagi mahsulotlar va sinov tovarlari',
    description_ru: 'Прочие товары и тестовая продукция',
    parent_group: 'Umumiy',
    created_at: now,
    updated_at: now
  }
];

// Helper to classify any product name into category ID
function classifyProduct(name: string, brand?: string): string {
  const text = `${name} ${brand || ''}`.toLowerCase();

  // 1. Water
  if (
    /suv|water|hydrolife|montella refresh|montella sweet|crystal|biolife|chortoq|borjomi|minerall|gazsiz suv|gazli suv|hayot suvi|silver water/.test(text) &&
    !/choy|tea|energetik|tropic|sok|sharbat|fairy|gel dlya/.test(text)
  ) {
    return 'cat-suv';
  }

  // 2. Energetics
  if (/energetik|energy|flash|gorilla|red bull|18\+|pitbull|adrenaline|monster energy|rockstar/.test(text)) {
    return 'cat-energetik';
  }

  // 3. Juices & Nectars
  if (
    /sharbat|sok|bliss|dena|sochnaya dolina|dolce|cappy|bravo|tropic|mors|nektar|kvas|kango sok|kompot/.test(text) &&
    !/muzqaymoq|morojen/.test(text)
  ) {
    return 'cat-sharbat';
  }

  // 4. Tea & Coffee
  if (
    /choy|tea|chay|kofe|coffee|nescafe|maccoffee|jacobs|cappuccino|lipton|fuse tea|ays|oltin vodiy.*choy|sahar.*choy|ft lem-hon|fus mngo|fuse peach/.test(text) &&
    !/non|salfetka/.test(text)
  ) {
    return 'cat-choy-qahva';
  }

  // 5. Carbonated drinks
  if (
    /cola|pepsi|fanta|sprite|rc cola|mirinda|7up|limonad|gazirov|gazli ichimlik|fresh drink|moxito|mojito|salqin ichimlik/.test(text)
  ) {
    return 'cat-ichimliklar';
  }

  // 6. Chips & Snacks
  if (
    /chips|lays|lay’s|lay's|xrusteam|xrus|suxarik|kraker snack|kango|bodom qurt|toshqurt|qurt|krush/.test(text) &&
    !/sok/.test(text)
  ) {
    return 'cat-snacks';
  }

  // 7. Seeds & Nuts
  if (/semechka|semichka|ermak|pista|yong'oq|yongoq|bodom|funduk|arahis|gretskiy|funduq/.test(text) && !/qurt|yog/.test(text)) {
    return 'cat-semechka';
  }

  // 8. Chocolate, Bars & Cocoa Sweets
  if (
    /shokolad|chocolate|choc|snickers|snikers|bounty|twix|mars|kitkat|alpen gold|kinder|nutella|chococream|chocotella|rolfi|strobar|batonchik|pasta shokolad|bonjour|desert|choco|dark|delice|krem shokolad|alpen|well nut|chok orex|pitcha moloko/.test(text)
  ) {
    return 'cat-shirinliklar';
  }

  // 9. Candies & Sweets
  if (
    /konfet|caramel|karamel|marmelad|novvot|navat|chups|freshbol|orbit|saqich|shrilka|lozenge|ledenes|draje|archa shirinligi|noyob upakovka|zefir|pastila|holva|xolva|iris|toffi|asali/.test(text)
  ) {
    return 'cat-konfetlar';
  }

  // 10. Bakery, Biscuits & Waffles
  if (
    /vafli|pechenye|pechene|kruassan|pankie|ponchik|faretti|sladok|sancho|rulet|pirog|biskvit|kekik|keks|muffin|pryanik|okeyk|timi|yashkino|bulochka|zizi test|oreo|padushka|palichka|gribochki|mimino|qarsildo|conla|bambuk|trubochki|sushka|kraker|tartaleka|korzh|sennik|medovik|napoleon|rondo kakao|bon star|bruni|moon kakao|lochira|bayram sfad/.test(text)
  ) {
    return 'cat-pishiriqlar';
  }

  // 11. Bread & Raw Dough
  if (
    /non|lavash|xamir|dough|yufka|somsa xamiri|pizza xamiri|qatlama/.test(text) &&
    !/pechenye|pirog/.test(text)
  ) {
    return 'cat-non';
  }

  // 12. Milk & Dairy Products
  if (
    /sut|milk|kefir|tvorog|smetana|sgushon|quyultirilgan sut|slivki|qaymoq|danone|yogurt|ayran|moo moo|lactel|lattico|morojen|muzqaymoq|plombir|rojok|frustick|protsess.*sir|nejniy|tuxum/.test(text) &&
    !/vafli|shokolad/.test(text)
  ) {
    return 'cat-sut';
  }

  // 13. Cheese & Butter
  if (/pishloq|syr|sir|cheese|sariyog|sari yog|sariyoq|margarin|maslo slivochnoye|maselko/.test(text) && !/lay|chip|lapsha/.test(text)) {
    return 'cat-pishloq';
  }

  // 14. Meat & Sausages
  if (/kolbasa|sosiska|sardelka|salyami|shodlik|barskaya|mazali|chimkentskaya|gusht|go'sht|gosht|vetchina|myaso|tovuq|okorochka|goleni|krilishki|file tovuq|zabiha|krakovskaya|chuchvara/.test(text)) {
    return 'cat-gosht';
  }

  // 15. Pasta, Noodles, Cereals & Groceries
  if (
    /makaron|spagetti|ugra|lapsha|bigbon|hot lunch|cheff|maccaldo|doshirak|rollton|grechka|manna|mannaya|ovsyanka|funchoza|mampar|jayma|vermishel|krupa|rojnitsa|perya|makfa/.test(text)
  ) {
    return 'cat-baqqollik';
  }

  // 16. Flour, Sugar & Salt
  if (
    /shakar|sugar|un |un\b|oliy navli un|un 50|safia|tuz|salt|guruch|rice|kraxmal|donak/.test(text) &&
    !/sovun/.test(text)
  ) {
    return 'cat-un-shakar';
  }

  // 17. Cooking Oils
  if (/yog'i|yogi|o‘simlik yog‘i|osimlik yog|maslo podsolnechnoye|kungaboqar|pista yog|paxta yog|zaytun yog|divniy|oren|oltin kalit|alenka.*yog|ideal/.test(text)) {
    return 'cat-yog';
  }

  // 18. Sauces, Spices & Canned foods
  if (
    /goroshek|makkajo'xori|makkajoxori|konserva|ketchup|mayonez|sous|sauce|tomat|pasta tomat|djem|jam|marinad|sirka|ziravor|bodring konserva|pomidor konserva/.test(text)
  ) {
    return 'cat-ziravor-konserva';
  }

  // 19. Laundry & Washing Capsules
  if (/kapsula|kapsul|poroshok|kir yuvish|avtomat 1|tide|ariel|persil|mif|omo|losk|konditsioner lenor|kir sovun|dielux/.test(text)) {
    return 'cat-kir-yuvish';
  }

  // 20. Dishwashing
  if (/fairy|pril|idish yuvish|dlya mitya posudi|posuda|posudomoy/.test(text)) {
    return 'cat-idish-yuvish';
  }

  // 21. Cleaning & Disinfection
  if (/domestos|xlor|belizna|tozalagich|tozalash|chist|sanita|mr muscle|cif|pol yuvish/.test(text)) {
    return 'cat-tozalash';
  }

  // 22. Tooth Care
  if (/tish|toothpaste|colgate|blend-a-med|oral-b|zubnaya|zubnoy/.test(text)) {
    return 'cat-tish';
  }

  // 23. Shampoo & Hair
  if (/shampun|shampoo|clear|head & shoulders|pantene|gliss kur|syoss|ryabina|balzam dlya volos|soch/.test(text)) {
    return 'cat-shampun';
  }

  // 24. Soap & Shower Gel
  if (/sovun|soap|duru|palmolive|safeguard|camay|dush geli|milo/.test(text)) {
    return 'cat-sovun';
  }

  // 25. Personal Hygiene & Napkins
  if (
    /salfetka|nam salfetka|hojatxona|tualet|sochiq|polotentsa|nilpak|selpak|podguznik|pampers|kotex|always|paxta diski|ipak.*salfetka|dafna.*salfetka|iz-w8|lalaku|prokladki|free style|taglik/.test(text)
  ) {
    return 'cat-gigiyena';
  }

  // 26. Electronics & Mobile Accessories
  if (
    /quloqchin|airbuds|naushnik|kabel|cable|adapter|charger|quvvatlagich|type-c|lightning|powerbank|wiwu|usb|fast charge|sim-karta/.test(text)
  ) {
    return 'cat-elektronika';
  }

  // 27. Household, Stationery & Toys
  if (
    /paket|paketlar|llk mini|folga|tarelka|qaychi|igla|kley|elim|gubka|latta|gugurt|zajigalka|batareya|stiker|myach|to‘p|albom|ruchka|daftar|ruchkalar|karandash|skotch|o‘yin|karta o‘yini|chiqindi|qoplar|cho‘tka|shchyotka|svetocopy|a4|nasos|paypoq|stakan|ping pong|prishipka/.test(text)
  ) {
    return 'cat-xojalik';
  }

  // 28. General / Uncategorized fallback
  return 'cat-kundalik';
}

// 2. Standardize Units of Measurement
let standardizedUnitsCount = 0;
function standardizeUnit(rawUnit: string): string {
  const u = (rawUnit || '').trim().toLowerCase();
  let standardized = 'dona';
  if (['sht', 'sht.', 'dona', 'pcs', 'штук', 'шт', 'шт.'].includes(u)) standardized = 'dona';
  else if (['kg', 'кг'].includes(u)) standardized = 'kg';
  else if (['gr', 'g', 'gramm', 'грамм', 'г'].includes(u)) standardized = 'gramm';
  else if (['l', 'litr', 'л', 'литр'].includes(u)) standardized = 'litr';
  else if (['ml', 'мл'].includes(u)) standardized = 'ml';
  else if (['pachka', 'пачка', 'up', 'upakovka'].includes(u)) standardized = 'pachka';
  else if (['quti', 'korobka', 'karobka', 'box', 'коробка'].includes(u)) standardized = 'quti';
  else if (['blok', 'блок'].includes(u)) standardized = 'blok';
  else if (['qop', 'meshok', 'мешок'].includes(u)) standardized = 'qop';
  else standardized = 'dona';

  if (standardized !== rawUnit) {
    standardizedUnitsCount++;
  }
  return standardized;
}

// Standardize category slug mapping
const catMap = new Map<string, Category>();
COMPREHENSIVE_CATEGORIES.forEach(c => catMap.set(c.id, c));

// Update each product category & unit
db.products.forEach((p: Product) => {
  const name = p.name_uz || p.nameUz || p.name || '';
  const brand = p.brand;
  const targetCategory = classifyProduct(name, brand);
  const catObj = catMap.get(targetCategory);

  p.category_id = targetCategory;
  p.categoryId = targetCategory;
  if (catObj) {
    p.categorySlug = catObj.slug;
  }
  p.unit = standardizeUnit(p.unit);
  if (p.base_unit) p.base_unit = standardizeUnit(p.base_unit);
});

// 3. Multi-Variant Consolidation Configs
interface VariantRule {
  masterId: string;
  nameUz: string;
  nameRu: string;
  brand: string;
  categoryId: string;
  unit: string;
  image: string;
  descriptionUz: string;
  descriptionRu: string;
  variantMatcher: (p: Product) => boolean;
  extractVariant: (p: Product) => {
    variantName: string;
    weight?: string;
    flavor?: string;
    flavorRu?: string;
  };
}

const variantRules: VariantRule[] = [
  // 1. Coca-Cola Classic
  {
    masterId: 'prod-cocacola-classic-master',
    nameUz: 'Coca-Cola Classic',
    nameRu: 'Coca-Cola Classic',
    brand: 'Coca-Cola',
    categoryId: 'cat-ichimliklar',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Klassik tetiklantiruvchi Coca-Cola gazlangan ichimligi',
    descriptionRu: 'Классический освежающий газированный напиток Coca-Cola',
    variantMatcher: (p) => /coca[-\s]?cola/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/0\.5|500ml/i.test(name)) return { variantName: '0.5 L', weight: '0.5 L' };
      if (/1\.0/i.test(name)) return { variantName: '1.0 L', weight: '1.0 L' };
      if (/1\.5/i.test(name)) return { variantName: '1.5 L', weight: '1.5 L' };
      if (/2\.0/i.test(name)) return { variantName: '2.0 L', weight: '2.0 L' };
      return { variantName: name.trim() };
    }
  },

  // 2. Fanta Orange
  {
    masterId: 'prod-fanta-orange-master',
    nameUz: 'Fanta Orange',
    nameRu: 'Fanta Orange',
    brand: 'Coca-Cola',
    categoryId: 'cat-ichimliklar',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1624517452488-04869289c4ca?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Yorqin apelsin ta‘mli gazlangan ichimlik Fanta',
    descriptionRu: 'Освежающий газированный напиток Fanta со вкусом апельсина',
    variantMatcher: (p) => /fanta.*(0\.25|0\.5|1\.0|1\.5|2\.0|250ml|orange)/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/0\.25|250ml/i.test(name)) return { variantName: '0.25 L', weight: '0.25 L' };
      if (/0\.5/i.test(name)) return { variantName: '0.5 L', weight: '0.5 L' };
      if (/1\.0/i.test(name)) return { variantName: '1.0 L', weight: '1.0 L' };
      if (/1\.5/i.test(name)) return { variantName: '1.5 L', weight: '1.5 L' };
      if (/2\.0/i.test(name)) return { variantName: '2.0 L', weight: '2.0 L' };
      return { variantName: name.trim() };
    }
  },

  // 3. Sprite Limon-Laym
  {
    masterId: 'prod-sprite-limon-master',
    nameUz: 'Sprite Limon-Laym',
    nameRu: 'Sprite Лимон-Лайм',
    brand: 'Coca-Cola',
    categoryId: 'cat-ichimliklar',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1625772299848-391b6a87d7b3?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Tetiklantiruvchi limon va laym ta‘mli shaffof gazlangan ichimlik Sprite',
    descriptionRu: 'Прозрачный газированный напиток Sprite с ярким вкусом лимона и лайма',
    variantMatcher: (p) => /sprite.*(0\.5|1\.0|1\.5|2\.0)/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/0\.5/i.test(name)) return { variantName: '0.5 L', weight: '0.5 L' };
      if (/1\.0/i.test(name)) return { variantName: '1.0 L', weight: '1.0 L' };
      if (/1\.5/i.test(name)) return { variantName: '1.5 L', weight: '1.5 L' };
      if (/2\.0/i.test(name)) return { variantName: '2.0 L', weight: '2.0 L' };
      return { variantName: name.trim() };
    }
  },

  // 4. Pepsi Cola
  {
    masterId: 'prod-pepsi-cola-master',
    nameUz: 'Pepsi Cola',
    nameRu: 'Pepsi Cola',
    brand: 'PepsiCo',
    categoryId: 'cat-ichimliklar',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Mashhur muzdek va tetiklantiruvchi Pepsi Cola ichimligi',
    descriptionRu: 'Классический освежающий напиток Pepsi Cola',
    variantMatcher: (p) => /pepsi cola.*(0\.5|1\.0|1\.5|2\.0)/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/0\.5/i.test(name)) return { variantName: '0.5 L', weight: '0.5 L' };
      if (/1\.5/i.test(name)) return { variantName: '1.5 L', weight: '1.5 L' };
      if (/2\.0/i.test(name)) return { variantName: '2.0 L', weight: '2.0 L' };
      return { variantName: name.trim() };
    }
  },

  // 5. Energetik 18+
  {
    masterId: 'prod-energetik-18plus-master',
    nameUz: 'Energetik 18+',
    nameRu: 'Энергетик 18+',
    brand: '18+',
    categoryId: 'cat-energetik',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1622543925917-763c34d1a86e?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Tetiklantiruvchi va quvvat baxsh etuvchi 18+ energetik ichimligi',
    descriptionRu: 'Бодрящий энергетический напиток 18+',
    variantMatcher: (p) => /energetik 18\+/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/0\.25/i.test(name)) return { variantName: '0.25 L Classic', weight: '0.25 L', flavor: 'Classic', flavorRu: 'Классик' };
      if (/0\.33/i.test(name)) return { variantName: '0.33 L Classic', weight: '0.33 L', flavor: 'Classic', flavorRu: 'Классик' };
      if (/0\.45/i.test(name)) return { variantName: '0.45 L Gold', weight: '0.45 L', flavor: 'Gold', flavorRu: 'Золотой' };
      return { variantName: name.trim() };
    }
  },

  // 6. Fuse Tea
  {
    masterId: 'prod-fusetea-master',
    nameUz: 'Fuse Tea Muzdek Choy',
    nameRu: 'Fuse Tea Холодный Чай',
    brand: 'Fuse Tea',
    categoryId: 'cat-choy-qahva',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Tabiiy mevali va o‘tli ekstraktlarga boy tetiklantiruvchi Fuse Tea muzdek choyi',
    descriptionRu: 'Освежающий чай Fuse Tea с натуральными фруктовыми и травяными вкусами',
    variantMatcher: (p) => /(fuse tea|fus mngo|fuse peach|ft lem-hon)/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/ananas/i.test(name)) return { variantName: '0.5 L — Ananas', weight: '0.5 L', flavor: 'Ananas', flavorRu: 'Ананас' };
      if (/romashka.*1\.0/i.test(name)) return { variantName: '1.0 L — Romashka', weight: '1.0 L', flavor: 'Romashka', flavorRu: 'Ромашка' };
      if (/romashka.*1\.5/i.test(name)) return { variantName: '1.5 L — Romashka', weight: '1.5 L', flavor: 'Romashka', flavorRu: 'Ромашка' };
      if (/mango/i.test(name)) return { variantName: '0.5 L — Mango', weight: '0.5 L', flavor: 'Mango', flavorRu: 'Манго' };
      if (/peach/i.test(name)) return { variantName: '0.5 L — Shaftoli', weight: '0.5 L', flavor: 'Shaftoli', flavorRu: 'Персик' };
      if (/lem-hon/i.test(name)) return { variantName: '0.5 L — Limon & Asal', weight: '0.5 L', flavor: 'Limon & Asal', flavorRu: 'Лимон и Мед' };
      return { variantName: name.trim() };
    }
  },

  // 7. Lipton Muzdek Choy
  {
    masterId: 'prod-lipton-iced-tea-master',
    nameUz: 'Lipton Muzdek Choy',
    nameRu: 'Lipton Холодный Чай',
    brand: 'Lipton',
    categoryId: 'cat-choy-qahva',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Lipton serob mevali va tetiklantiruvchi salqin choyi',
    descriptionRu: 'Освежающий холодный чай Lipton',
    variantMatcher: (p) => /lipton muzdek choy/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/0\.5/i.test(name)) return { variantName: '0.5 L', weight: '0.5 L' };
      if (/1\.5/i.test(name)) return { variantName: '1.5 L', weight: '1.5 L' };
      return { variantName: name.trim() };
    }
  },

  // 8. Chococream
  {
    masterId: 'prod-chococream-master',
    nameUz: 'Chococream Shokoladli Pasta',
    nameRu: 'Шоколадная паста Chococream',
    brand: 'Chococream',
    categoryId: 'cat-shirinliklar',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Mazzali shokoladli va yong‘oqli non surtmasi Chococream',
    descriptionRu: 'Нежная шоколадно-ореховая паста Chococream',
    variantMatcher: (p) => /chococream\s*(200|300)/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/200/i.test(name)) return { variantName: '200 g', weight: '200 g' };
      if (/300/i.test(name)) return { variantName: '300 g', weight: '300 g' };
      return { variantName: name.trim() };
    }
  },

  // 9. Chocotella Duo
  {
    masterId: 'prod-chocotella-duo-master',
    nameUz: 'Chocotella Duo Ikki Rangli Pasta',
    nameRu: 'Chocotella Duo Двухцветная паста',
    brand: 'Chocotella',
    categoryId: 'cat-shirinliklar',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1549007994-cb92caebd54b?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Oq sutli va qora shokoladli ikki rangli Chocotella Duo pastasi',
    descriptionRu: 'Двухцветная шоколадно-молочная паста Chocotella Duo',
    variantMatcher: (p) => /chocotella duo/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/190/i.test(name)) return { variantName: '190 g', weight: '190 g' };
      if (/330/i.test(name)) return { variantName: '330 g', weight: '330 g' };
      return { variantName: name.trim() };
    }
  },

  // 10. Goroshek Naturella Ekstra
  {
    masterId: 'prod-goroshek-naturella-master',
    nameUz: 'Goroshek Naturella Ekstra',
    nameRu: 'Горошек Naturella Экстра',
    brand: 'Naturella',
    categoryId: 'cat-ziravor-konserva',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1589135233689-d56d11a7bb7d?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Shirin va mayin konservalangan yashil no‘xot Naturella',
    descriptionRu: 'Нежный консервированный зеленый горошек Naturella Экстра',
    variantMatcher: (p) => /goroshek naturella ekstra/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/400/i.test(name)) return { variantName: '400 g', weight: '400 g' };
      if (/800/i.test(name)) return { variantName: '800 g', weight: '800 g' };
      return { variantName: name.trim() };
    }
  },

  // 11. Colgate Triple Action
  {
    masterId: 'prod-colgate-triple-action-master',
    nameUz: 'Colgate Triple Action Tish Pastasi',
    nameRu: 'Зубная паста Colgate Triple Action',
    brand: 'Colgate',
    categoryId: 'cat-tish',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1559591937-e62fb330bc1f?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Kariesdan himoya, oqartirish va toza nafas beruvchi Colgate Triple Action',
    descriptionRu: 'Зубная паста Colgate Тройное Действие: защита от кариеса, белизна и свежесть',
    variantMatcher: (p) => /colgate triple action/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/50ml/i.test(name)) return { variantName: '50 ml', weight: '50 ml' };
      if (/125ml/i.test(name)) return { variantName: '125 ml', weight: '125 ml' };
      return { variantName: name.trim() };
    }
  },

  // 12. Lactel UHT Tabiiy Sut
  {
    masterId: 'prod-lactel-uht-sut-master',
    nameUz: 'Lactel UHT Tabiiy Sut',
    nameRu: 'Молоко натуральное Lactel UHT',
    brand: 'Lactel',
    categoryId: 'cat-sut',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Lactel tabiiy, to‘yimli va foydali ultra-pasterizatsiyalangan suti',
    descriptionRu: 'Натуральное пастеризованное молоко Lactel высшего качества',
    variantMatcher: (p) => /lactel.*sut/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/1%/i.test(name)) return { variantName: '1% Yog‘li 1 L', weight: '1 L', flavor: '1% Yog‘lilik', flavorRu: '1% Жирности' };
      if (/2%/i.test(name)) return { variantName: '2% Yog‘li 1 L', weight: '1 L', flavor: '2% Yog‘lilik', flavorRu: '2% Жирности' };
      if (/3\.2%.*200ml/i.test(name)) return { variantName: '3.2% Laktozasiz 200 ml', weight: '200 ml', flavor: 'Laktozasiz', flavorRu: 'Безлактозное' };
      if (/3\.2%/i.test(name)) return { variantName: '3.2% Yog‘li 1 L', weight: '1 L', flavor: '3.2% Yog‘lilik', flavorRu: '3.2% Жирности' };
      if (/6%/i.test(name)) return { variantName: '6% Qaymoqli 1 L', weight: '1 L', flavor: '6% Qaymoqli', flavorRu: '6% Отборное' };
      return { variantName: name.trim() };
    }
  },

  // 13. ERMAK Qora Pista & Semechka
  {
    masterId: 'prod-ermak-semechka-master',
    nameUz: 'ERMAK Qovurilgan Qora Semechka',
    nameRu: 'Семечки жареные черные ERMAK',
    brand: 'ERMAK',
    categoryId: 'cat-semechka',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'ERMAK saralangan va sifatli qovurilgan qora semechkalari',
    descriptionRu: 'Отборные жареные семечки ERMAK высшего качества',
    variantMatcher: (p) => /ermak.*pasta.*qora/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/150.*t\/diz/i.test(name)) return { variantName: '150 g — T/Diz', weight: '150 g', flavor: 'T/Diz', flavorRu: 'Т/Диз' };
      if (/200.*t\/diz/i.test(name)) return { variantName: '200 g — T/Diz', weight: '200 g', flavor: 'T/Diz', flavorRu: 'Т/Диз' };
      if (/200.*maxsus/i.test(name)) return { variantName: '200 g — Maxsus Qovurilgan', weight: '200 g', flavor: 'Maxsus', flavorRu: 'Особые' };
      return { variantName: name.trim() };
    }
  },

  // 14. Musa Go‘shtli Chuchvara
  {
    masterId: 'prod-musa-chuchvara-master',
    nameUz: 'Musa Go‘shtli Muzlatilgan Chuchvara',
    nameRu: 'Пельмени с мясом Musa',
    brand: 'Musa',
    categoryId: 'cat-gosht',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Toza mol go‘shtidan tayyorlangan mazali milliy chuchvara Musa',
    descriptionRu: 'Домашние пельмени Musa с отборной говядиной',
    variantMatcher: (p) => /musa go‘shtli chuchvara/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/200/i.test(name)) return { variantName: '200 g', weight: '200 g' };
      if (/300/i.test(name)) return { variantName: '300 g', weight: '300 g' };
      if (/500/i.test(name)) return { variantName: '500 g', weight: '500 g' };
      return { variantName: name.trim() };
    }
  },

  // 15. Djem Shisha 1kg
  {
    masterId: 'prod-djem-1kg-master',
    nameUz: 'Tabiiy Mevali Djem 1kg',
    nameRu: 'Фруктовый джем 1кг в стекле',
    brand: 'Sahar Nature',
    categoryId: 'cat-ziravor-konserva',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1589135233689-d56d11a7bb7d?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Shisha bankadagi shirin va tabiiy mevali djem 1kg',
    descriptionRu: 'Натуральный фруктовый джем в стеклянной банке 1кг',
    variantMatcher: (p) => /djem 1kg shisha/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/olcha|vishnya/i.test(name)) return { variantName: '1 kg — Olcha / Vishnya', weight: '1 kg', flavor: 'Olcha / Vishnya', flavorRu: 'Вишня' };
      if (/qulupnay/i.test(name)) return { variantName: '1 kg — Qulupnay', weight: '1 kg', flavor: 'Qulupnay', flavorRu: 'Клубника' };
      if (/malina/i.test(name)) return { variantName: '1 kg — Malina', weight: '1 kg', flavor: 'Malina', flavorRu: 'Малина' };
      if (/shaftoli/i.test(name)) return { variantName: '1 kg — Shaftoli', weight: '1 kg', flavor: 'Shaftoli', flavorRu: 'Персик' };
      return { variantName: name.trim() };
    }
  },

  // 16. SIM-Karta
  {
    masterId: 'prod-sim-karta-master',
    nameUz: 'Mobil Aloqa SIM-Kartalari',
    nameRu: 'SIM-Карты мобильных операторов',
    brand: 'Telecom',
    categoryId: 'cat-elektronika',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1544717305-2782549b5136?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'O‘zbekiston yetakchi mobil aloqa operatorlarining rasmiy SIM-kartalari',
    descriptionRu: 'Официальные SIM-карты ведущих мобильных операторов Узбекистана',
    variantMatcher: (p) => /sim-karta/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      const name = p.name_uz || p.nameUz || '';
      if (/beeline/i.test(name)) return { variantName: 'Beeline', flavor: 'Beeline', flavorRu: 'Beeline' };
      if (/oq/i.test(name)) return { variantName: 'OQ', flavor: 'OQ', flavorRu: 'OQ' };
      if (/ucell/i.test(name)) return { variantName: 'Ucell', flavor: 'Ucell', flavorRu: 'Ucell' };
      if (/uztelecom/i.test(name)) return { variantName: 'Uztelecom', flavor: 'Uztelecom', flavorRu: 'Uztelecom' };
      return { variantName: name.trim() };
    }
  },

  // 17. Hayot suvi 5L
  {
    masterId: 'prod-hayot-suvi-5l-master',
    nameUz: 'Hayot Suvi 5L',
    nameRu: 'Вода Hayot 5L',
    brand: 'Hayot',
    categoryId: 'cat-suv',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Toza va shifobaxsh tabiiy ichimlik suvi Hayot 5L',
    descriptionRu: 'Чистая питьевая артезианская вода Hayot 5L',
    variantMatcher: (p) => /hayot suvi\s*5l/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      return { variantName: '5 L Baklashka', weight: '5 L' };
    }
  },

  // 18. Shakar Safia
  {
    masterId: 'prod-shakar-safia-master',
    nameUz: 'Shakar Safia Oq Shakar 1kg',
    nameRu: 'Сахар белый Safia 1кг',
    brand: 'Safia',
    categoryId: 'cat-un-shakar',
    unit: 'kg',
    image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Tozalangan oq shakar Safia 1kg',
    descriptionRu: 'Сахар-песок высшего сорта Safia 1кг',
    variantMatcher: (p) => /shakar safia/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      return { variantName: '1 kg', weight: '1 kg' };
    }
  },

  // 19. Makaron Makfa
  {
    masterId: 'prod-makaron-makfa-master',
    nameUz: 'Makfa Bug‘doy Makaroni 500g',
    nameRu: 'Макароны Makfa 500г',
    brand: 'Makfa',
    categoryId: 'cat-baqqollik',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1612927601601-6638404737ce?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Qattiq bug‘doy navlaridan tayyorlangan Makfa makaronlari',
    descriptionRu: 'Макароны Makfa из твердых сортов пшеницы 500г',
    variantMatcher: (p) => /makaron makfa/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      return { variantName: '500 g', weight: '500 g' };
    }
  },

  // 20. Kungaboqar Yog‘i
  {
    masterId: 'prod-kungaboqar-yogi-master',
    nameUz: 'Kungaboqar Yog‘i Oltin Kalit 1L',
    nameRu: 'Подсолнечное масло Oltin Kalit 1L',
    brand: 'Oltin Kalit',
    categoryId: 'cat-yog',
    unit: 'litr',
    image: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Tozalangan va xidsizlantirilgan kungaboqar yog‘i',
    descriptionRu: 'Подсолнечное рафинированное дезодорированное масло 1л',
    variantMatcher: (p) => /kungaboqar yog/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      return { variantName: '1 L', weight: '1 L' };
    }
  },

  // 21. Oltin Vodiy Choy
  {
    masterId: 'prod-oltin-vodiy-choy-master',
    nameUz: 'Oltin Vodiy Qora Choy 250g',
    nameRu: 'Черный чай Oltin Vodiy 250г',
    brand: 'Oltin Vodiy',
    categoryId: 'cat-choy-qahva',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Oliy navli hushbo‘y qora bargli Oltin Vodiy choyi',
    descriptionRu: 'Отборный черный байховый чай Oltin Vodiy',
    variantMatcher: (p) => /oltin vodiy.*choy/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      return { variantName: '250 g', weight: '250 g' };
    }
  },

  // 22. Sahar Choyi
  {
    masterId: 'prod-sahar-choyi-master',
    nameUz: 'Sahar Premium Qora Choy',
    nameRu: 'Премиальный черный чай Sahar',
    brand: 'SAHAR',
    categoryId: 'cat-choy-qahva',
    unit: 'dona',
    image: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=600&auto=format&fit=crop&q=80',
    descriptionUz: 'Maxsus yig‘ilgan SAHAR.UZ premium qora choyi',
    descriptionRu: 'Премиальный отборный черный чай SAHAR.UZ',
    variantMatcher: (p) => /sahar.*choy/i.test(p.name_uz || p.nameUz || ''),
    extractVariant: (p) => {
      return { variantName: 'Qora Choy Standart' };
    }
  }
];

let createdMasterProductsCount = 0;
let linkedChildrenCount = 0;

for (const rule of variantRules) {
  // Find matching products
  const matchingProducts = db.products.filter(
    (p: Product) => p.id !== rule.masterId && rule.variantMatcher(p)
  );

  if (matchingProducts.length <= 1) {
    continue;
  }

  console.log(`\nGrouped into Master: ${rule.nameUz} (${matchingProducts.length} child products)`);

  // Check if master product already exists
  let master = db.products.find((p: Product) => p.id === rule.masterId);
  if (!master) {
    master = {
      id: rule.masterId,
      category_id: rule.categoryId,
      categoryId: rule.categoryId,
      categorySlug: catMap.get(rule.categoryId)?.slug || 'umumiy',
      name_uz: rule.nameUz,
      nameUz: rule.nameUz,
      name_ru: rule.nameRu,
      nameRu: rule.nameRu,
      name: rule.nameUz,
      brand: rule.brand,
      description_uz: rule.descriptionUz,
      descriptionUz: rule.descriptionUz,
      description_ru: rule.descriptionRu,
      descriptionRu: rule.descriptionRu,
      image: rule.image,
      images: [rule.image],
      price: 0,
      unit: rule.unit,
      stock_quantity: 0,
      stockQuantity: 0,
      stock: 0,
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
      lifecycle_status: 'ACTIVE',
      lifecycleStatus: 'ACTIVE',
      customer_visibility: 'VISIBLE',
      customerVisibility: 'VISIBLE',
      status: 'active',
      is_deleted: false,
      isDeleted: false,
      variants: [],
      created_at: now,
      updated_at: now
    };
    db.products.unshift(master);
    createdMasterProductsCount++;
  }

  // Populate variants from child items
  const variants: ProductVariant[] = [];
  const weightsSet = new Set<string>();
  const flavorsSet = new Set<string>();
  let minPrice = Infinity;
  let maxPrice = 0;
  let totalStock = 0;

  matchingProducts.forEach((cp: Product, idx: number) => {
    // Mark child product
    cp.is_variant_child = true;
    cp.isVariantChild = true;
    cp.parent_product_id = master!.id;
    cp.parentProductId = master!.id;
    linkedChildrenCount++;

    const ext = rule.extractVariant(cp);
    if (ext.weight) weightsSet.add(ext.weight);
    if (ext.flavor) flavorsSet.add(ext.flavor);

    const price = cp.price || 0;
    if (price > 0 && price < minPrice) minPrice = price;
    if (price > maxPrice) maxPrice = price;

    const stock = cp.stock_quantity ?? cp.stockQuantity ?? 0;
    totalStock += stock;

    const variantId = `var-${master!.id.replace('prod-', '')}-${idx + 1}`;
    variants.push({
      id: variantId,
      sku: cp.sku || `SKU-${rule.brand.toUpperCase()}-${idx + 1}`,
      variantName: ext.variantName,
      weight: ext.weight,
      flavor: ext.flavor,
      flavorRu: ext.flavorRu,
      barcode: cp.barcode || '',
      price: price,
      costPrice: cp.cost_price || cp.costPrice || cp.last_purchase_cost || cp.lastPurchaseCost,
      lastPurchaseCost: cp.last_purchase_cost || cp.lastPurchaseCost,
      lastPurchaseCostUpdatedAt: cp.last_purchase_cost_updated_at || cp.lastPurchaseCostUpdatedAt,
      stockQuantity: stock,
      image: cp.image || rule.image,
      status: stock > 0 ? 'active' : 'out_of_stock',
      isAvailable: stock > 0,
      originalProductId: cp.id
    });
  });

  master.variants = variants;
  master.min_variant_price = minPrice === Infinity ? 0 : minPrice;
  master.minVariantPrice = master.min_variant_price;
  master.max_variant_price = maxPrice;
  master.maxVariantPrice = maxPrice;
  master.price = master.min_variant_price;
  master.stock_quantity = totalStock;
  master.stockQuantity = totalStock;
  master.stock = totalStock;
  master.inStock = totalStock > 0;
  master.available_weights = Array.from(weightsSet);
  master.availableWeights = master.available_weights;
  master.available_flavors = Array.from(flavorsSet);
  master.availableFlavors = master.available_flavors;
}

// 4. Update Database Categories
db.categories = COMPREHENSIVE_CATEGORIES;

// Calculate stats for reporting
const categoryDistribution: Record<string, { nameUz: string; count: number }> = {};
COMPREHENSIVE_CATEGORIES.forEach(c => {
  categoryDistribution[c.id] = { nameUz: c.nameUz, count: 0 };
});

let totalActiveInCatalog = 0;
let totalChildren = 0;
let pendingAdminReviewCount = 0;
const pendingItems: string[] = [];

db.products.forEach((p: Product) => {
  const cat = p.category_id || p.categoryId || 'cat-kundalik';
  if (categoryDistribution[cat]) {
    categoryDistribution[cat].count++;
  }
  if (p.is_variant_child || p.isVariantChild) {
    totalChildren++;
  } else {
    totalActiveInCatalog++;
  }

  // Flag test/unclear items as pending admin review
  if (cat === 'cat-kundalik' && /sinov|test/i.test(p.name_uz || p.nameUz || '')) {
    p.pending_admin_approval = true;
    pendingAdminReviewCount++;
    pendingItems.push(`[${p.id}] ${p.name_uz || p.nameUz}`);
  }
});

// Write central database atomically
const tmpFile = `${DB_PATH}.tmp.${Date.now()}`;
fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
fs.renameSync(tmpFile, DB_PATH);
console.log('\n Central Database saved successfully!');

// 5. Update src/data/mockData.ts INITIAL_CATEGORIES
const mockDataPath = path.resolve('src/data/mockData.ts');
let mockDataContent = fs.readFileSync(mockDataPath, 'utf8');

const categoriesExportStr = `export const INITIAL_CATEGORIES: Category[] = ${JSON.stringify(
  COMPREHENSIVE_CATEGORIES,
  null,
  2
)};`;

// Replace INITIAL_CATEGORIES in mockData.ts
const startMarker = 'export const INITIAL_CATEGORIES: Category[] = [';
const startIndex = mockDataContent.indexOf(startMarker);
if (startIndex !== -1) {
  // Find matching closing bracket
  let bracketDepth = 0;
  let endIndex = -1;
  for (let i = startIndex + startMarker.length - 1; i < mockDataContent.length; i++) {
    if (mockDataContent[i] === '[') bracketDepth++;
    else if (mockDataContent[i] === ']') {
      bracketDepth--;
      if (bracketDepth === 0) {
        endIndex = i + 1; // including semicolon if present
        if (mockDataContent[i + 1] === ';') endIndex++;
        break;
      }
    }
  }

  if (endIndex !== -1) {
    mockDataContent =
      mockDataContent.substring(0, startIndex) +
      categoriesExportStr +
      mockDataContent.substring(endIndex);
    fs.writeFileSync(mockDataPath, mockDataContent, 'utf8');
    console.log('src/data/mockData.ts updated with COMPREHENSIVE_CATEGORIES!');
  }
}

console.log('\n--- MIGRATION & REORGANIZATION SUMMARY ---');
console.log(`Total Products in DB: ${db.products.length}`);
console.log(`Categories Created: ${COMPREHENSIVE_CATEGORIES.length}`);
console.log(`Master Products Created: ${createdMasterProductsCount}`);
console.log(`Child Variants Linked: ${linkedChildrenCount}`);
console.log(`Standardized Units Count: ${standardizedUnitsCount}`);
console.log(`Customer Catalog Visible Products (non-children): ${totalActiveInCatalog}`);
console.log(`Pending Admin Review Items: ${pendingAdminReviewCount}`);

console.log('\nCategory Distribution:');
console.table(
  Object.entries(categoryDistribution).map(([id, data]) => ({
    ID: id,
    Nomi: data.nameUz,
    Mahsulotlar: data.count
  }))
);
