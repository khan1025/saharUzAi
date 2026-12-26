import fs from 'fs';
import path from 'path';

const DB_PATH = path.join(process.cwd(), 'data/sahar_central_db.json');
const MOCKDATA_PATH = path.join(process.cwd(), 'src/data/mockData.ts');

function syncMockData() {
  const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  const realProducts = db.products || [];
  const realCategories = db.categories || [];

  console.log(`Bazada haqiqiy mahsulotlar: ${realProducts.length} ta`);
  console.log(`Bazada haqiqiy kategoriyalar: ${realCategories.length} ta`);

  // Pick top 20 representative real products for INITIAL_PRODUCTS
  const sampleProducts = realProducts.slice(0, 30);

  const categoriesTs = JSON.stringify(realCategories, null, 2);
  const productsTs = JSON.stringify(sampleProducts, null, 2);

  const mockDataContent = `import { Category, Product, DeliveryAddress, Customer, Order } from '../types';

export const INITIAL_CATEGORIES: Category[] = ${categoriesTs};

export const INITIAL_PRODUCTS: Product[] = ${productsTs};

export const INITIAL_ADDRESSES: DeliveryAddress[] = [
  {
    id: 'addr-demo-1',
    label: 'Uy',
    address: 'Amir Temur ko‘chasi, 45-uy, 12-xonadon',
    landmark: 'Minor metro bekati yonida',
    phone: '+998 90 123 45 67',
    recipientName: 'Bekzod Aliyev',
    isDefault: true,
  },
  {
    id: 'addr-demo-2',
    label: 'Ishxona',
    address: 'Navoiy ko‘chasi, 18-uy, 3-qavat',
    landmark: 'Aloqa bank ro‘parasi',
    phone: '+998 90 123 45 67',
    recipientName: 'Bekzod Aliyev',
    isDefault: false,
  },
];

export const INITIAL_CUSTOMER: Customer = {
  id: 'cust-demo-1',
  telegramId: 74829104,
  name: 'Bekzod Aliyev',
  phone: '+998 90 123 45 67',
  bonusBalance: 12500,
  cashbackTier: 'kumush',
  totalOrders: 14,
  totalSpent: 890000,
  savedAddresses: INITIAL_ADDRESSES,
  favoriteProductIds: ['${sampleProducts[0]?.id || ''}', '${sampleProducts[1]?.id || ''}'],
  isBlocked: false,
  createdAt: '2026-08-01T10:00:00Z',
};

export const INITIAL_ORDERS: Order[] = [
  {
    id: 'ord-demo-1',
    orderNumber: 'SHR-10001',
    order_number: 'SHR-10001',
    customerId: 'cust-demo-1',
    customer_id: 'cust-demo-1',
    customerName: 'Bekzod Aliyev',
    customerPhone: '+998 90 123 45 67',
    items: [
      {
        productId: '${sampleProducts[0]?.id || 'prod-sample-1'}',
        nameUz: '${sampleProducts[0]?.nameUz || 'Coca-Cola Classic 1.5 L'}',
        nameRu: '${sampleProducts[0]?.nameRu || 'Coca-Cola Классическая 1.5 л'}',
        unit: 'dona',
        price: ${sampleProducts[0]?.price || 13500},
        quantity: 2,
        total: ${(sampleProducts[0]?.price || 13500) * 2},
        image: '${sampleProducts[0]?.image || ''}',
      },
      {
        productId: '${sampleProducts[1]?.id || 'prod-sample-2'}',
        nameUz: '${sampleProducts[1]?.nameUz || 'Chococream 200'}',
        nameRu: '${sampleProducts[1]?.nameRu || 'Chococream 200'}',
        unit: 'dona',
        price: ${sampleProducts[1]?.price || 25800},
        quantity: 1,
        total: ${sampleProducts[1]?.price || 25800},
        image: '${sampleProducts[1]?.image || ''}',
      },
    ],
    subtotal: 52800,
    deliveryFee: 15000,
    total: 67800,
    deliveryMethod: 'standard',
    deliveryAddress: INITIAL_ADDRESSES[0],
    comment: 'Iltimos, eshik qo‘ng‘irog‘ini bosmang.',
    paymentMethod: 'cash_or_card_on_delivery',
    paymentStatus: 'paid',
    status: 'Yetkazildi',
    statusHistory: [
      {
        status: 'Yangi',
        timestamp: '2026-08-25T14:30:00Z',
        noteUz: 'Buyurtma qabul qilindi',
        noteRu: 'Заказ принят',
      },
      {
        status: 'Yetkazildi',
        timestamp: '2026-08-25T15:20:00Z',
        noteUz: 'Muvaffaqiyatli yetkazildi',
        noteRu: 'Успешно доставлен',
      },
    ],
    createdAt: '2026-08-25T14:30:00Z',
    telegramNotified: true,
  },
];
`;

  fs.writeFileSync(MOCKDATA_PATH, mockDataContent, 'utf8');
  console.log('✅ src/data/mockData.ts to‘liq haqiqiy nakladnoy tovarlari bilan yangilandi!');
}

syncMockData();
