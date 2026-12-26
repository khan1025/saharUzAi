import fs from 'fs';
import path from 'path';

const DB_PATH = path.join(process.cwd(), 'data/sahar_central_db.json');
const BACKUP_PATH = path.join(process.cwd(), `data/backups/sahar_backup_pre_mock_removal_${Date.now()}.json`);

const MOCK_PRODUCT_IDS = new Set([
  'prod-non-1',
  'prod-non-2',
  'prod-non-3',
  'prod-non-4',
  'prod-sabz-pomidor',
  'prod-kart-1',
  'prod-kart-2',
  'prod-kart-3',
  'prod-mev-1',
  'prod-mev-2',
  'prod-mev-3',
  'prod-gosht-mol-1kg',
  'prod-tuxum-10',
  'prod-sut-1l',
  'prod-asal-500',
  'prod-salfetka-vlaj',
  'prod-xoj-azelit',
  'prod-xoj-1',
  'prod-xoj-2',
  'prod-xoj-3',
  'prod-shir-1',
  'prod-shir-2',
  'prod-shir-3',
  'prod-shir-rondo',
  'prod-pish-1',
  'prod-pish-2',
  'prod-pish-3',
  'prod-sem-1',
  'prod-sem-2',
  'prod-kap-1',
  'prod-kap-2'
]);

const DUMMY_CATEGORY_IDS = new Set([
  'cat-non',
  'cat-kartoshka',
  'cat-piyoz',
  'cat-mevalar'
]);

function cleanDatabase() {
  console.log('================================================================');
  console.log('SAHAR.UZ — NAKLADNOYDA BO‘LMAGAN SOXTA MOCK TOVARLARNI TOZALASH');
  console.log('================================================================\n');

  if (!fs.existsSync(DB_PATH)) {
    throw new Error('Database fayli topilmadi: ' + DB_PATH);
  }

  const raw = fs.readFileSync(DB_PATH, 'utf8');
  fs.writeFileSync(BACKUP_PATH, raw, 'utf8');
  console.log(`🛡️ Zaxira olindi: ${BACKUP_PATH}`);

  const db = JSON.parse(raw);
  const beforeCount = (db.products || []).length;

  const removedProducts: string[] = [];
  db.products = (db.products || []).filter((p: any) => {
    if (MOCK_PRODUCT_IDS.has(p.id)) {
      removedProducts.push(`${p.nameUz || p.name_uz || p.name} (ID: ${p.id})`);
      return false;
    }
    return true;
  });

  console.log(`\n🗑️ Olib tashlangan mock tovarlar (${removedProducts.length} ta):`);
  removedProducts.forEach((name, i) => console.log(`   ${i + 1}. ${name}`));

  // Clean categories
  const beforeCatCount = (db.categories || []).length;
  db.categories = (db.categories || []).filter((c: any) => !DUMMY_CATEGORY_IDS.has(c.id));
  console.log(`\n📁 Kategoriyalar tozalandi: ${beforeCatCount} ta -> ${db.categories.length} ta (cat-non, cat-kartoshka, cat-piyoz, cat-mevalar o‘chirildi)`);

  const tempPath = `${DB_PATH}.tmp.${Date.now()}`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tempPath, DB_PATH);

  console.log(`\n✅ Natija: Jami mahsulotlar ${beforeCount} ta dan ${db.products.length} ta ga tozalandi.`);
  console.log('Bazada faqat va faqat haqiqiy nakladnoydagi tovarlar qoldi!');
  console.log('================================================================');
}

cleanDatabase();
