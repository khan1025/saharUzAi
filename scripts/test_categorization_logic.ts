import fs from 'fs';

interface Product {
  id: string;
  name_uz?: string;
  nameUz?: string;
  name_ru?: string;
  nameRu?: string;
  brand?: string;
  unit?: string;
  price: number;
  category_id?: string;
  categoryId?: string;
  is_variant_child?: boolean;
}

const db = JSON.parse(fs.readFileSync('data/sahar_central_db.json', 'utf8'));
const products: Product[] = db.products;

console.log(`Auditing ${products.length} products...`);

// Test classification function
function classifyProduct(name: string, brand?: string): { categoryId: string; subGroup?: string } {
  const text = `${name} ${brand || ''}`.toLowerCase();

  // 1. Water
  if (
    /suv|water|hydrolife|montella refresh|montella sweet|crystal|biolife|chortoq|borjomi|minerall|gazsiz suv|gazli suv|hayot suvi|silver water/.test(text) &&
    !/choy|tea|energetik|tropic|sok|sharbat|fairy|gel dlya/.test(text)
  ) {
    return { categoryId: 'cat-suv' };
  }

  // 2. Energetics
  if (/energetik|energy|flash|gorilla|red bull|18\+|pitbull|adrenaline|monster energy/.test(text)) {
    return { categoryId: 'cat-energetik' };
  }

  // 3. Juices & Nectars
  if (
    /sharbat|sok|bliss|dena|sochnaya dolina|dolce|cappy|bravo|tropic|mors|nektar|kvas|kango sok|kompot/.test(text) &&
    !/muzqaymoq|morojen/.test(text)
  ) {
    return { categoryId: 'cat-sharbat' };
  }

  // 4. Tea & Coffee
  if (
    /choy|tea|chay|kofe|coffee|nescafe|maccoffee|jacobs|cappuccino|lipton|fuse tea|ays|oltin vodiy.*choy|sahar.*choy/.test(text) &&
    !/non|salfetka/.test(text)
  ) {
    return { categoryId: 'cat-choy-qahva' };
  }

  // 5. Carbonated drinks
  if (
    /cola|pepsi|fanta|sprite|rc cola|mirinda|7up|limonad|gazirov|gazli ichimlik|fresh drink|moxito|mojito|salqin ichimlik/.test(text)
  ) {
    return { categoryId: 'cat-ichimliklar' };
  }

  // 6. Chips & Snacks
  if (
    /chips|lays|lay’s|lay's|xrusteam|xrus|suxarik|kraker snack|kango|bodom qurt|toshqurt|qurt|krush/.test(text) &&
    !/sok/.test(text)
  ) {
    return { categoryId: 'cat-snacks' };
  }

  // 7. Seeds & Nuts
  if (/semechka|semichka|ermak|pista|yong'oq|yongoq|bodom|funduk|arahis|gretskiy|funduq/.test(text) && !/qurt|yog/.test(text)) {
    return { categoryId: 'cat-semechka' };
  }

  // 8. Chocolate, Bars & Cocoa Sweets
  if (
    /shokolad|chocolate|choc|snickers|snikers|bounty|twix|mars|kitkat|alpen gold|kinder|nutella|chococream|chocotella|rolfi|strobar|batonchik|pasta shokolad|bonjour|desert|choco|dark|delice|krem shokolad|alpen/.test(text)
  ) {
    return { categoryId: 'cat-shirinliklar' };
  }

  // 9. Candies & Sweets
  if (
    /konfet|caramel|karamel|marmelad|novvot|navat|chups|freshbol|orbit|saqich|shrilka|lozenge|ledenes|draje|archa shirinligi|noyob upakovka|zefir|pastila|holva|xolva|iris|toffi/.test(text)
  ) {
    return { categoryId: 'cat-konfetlar' };
  }

  // 10. Bakery, Biscuits & Waffles
  if (
    /vafli|pechenye|pechene|kruassan|pankie|ponchik|faretti|sladok|sancho|rulet|pirog|biskvit|kekik|keks|muffin|pryanik|okeyk|timi|yashkino|bulochka|zizi test|oreo|padushka|palichka|gribochki|mimino|qarsildo|conla|bambuk|trubochki|sushka|kraker|tartaleka|korzh/.test(text)
  ) {
    return { categoryId: 'cat-pishiriqlar' };
  }

  // 11. Bread & Raw Dough
  if (
    /non|lavash|xamir|dough|yufka|somsa xamiri|pizza xamiri|qatlama/.test(text) &&
    !/pechenye|pirog/.test(text)
  ) {
    return { categoryId: 'cat-non' };
  }

  // 12. Milk & Dairy Products
  if (
    /sut|milk|kefir|tvorog|smetana|sgushon|quyultirilgan sut|slivki|qaymoq|danone|yogurt|ayran|moo moo|lactel|lattico|morojen|muzqaymoq|plombir|rojok|frustick|protsess.*sir/.test(text) &&
    !/vafli|shokolad/.test(text)
  ) {
    return { categoryId: 'cat-sut' };
  }

  // 13. Cheese & Butter
  if (/pishloq|syr|sir|cheese|sariyog|sari yog|margarin|maslo slivochnoye/.test(text) && !/lay|chip|lapsha/.test(text)) {
    return { categoryId: 'cat-pishloq' };
  }

  // 14. Meat & Sausages
  if (/kolbasa|sosiska|sardelka|salyami|shodlik|barskaya|mazali|chimkentskaya|gusht|go'sht|gosht|vetchina|myaso|tovuq|okorochka|goleni|krilishki|file tovuq|zabiha/.test(text)) {
    return { categoryId: 'cat-gosht' };
  }

  // 15. Pasta, Noodles, Cereals & Groceries
  if (
    /makaron|spagetti|ugra|lapsha|bigbon|hot lunch|cheff|maccaldo|doshirak|rollton|grechka|manna|mannaya|ovsyanka|funchoza|mampar|jayma|vermishel|krupa|rojnitsa|perya|makfa/.test(text)
  ) {
    return { categoryId: 'cat-baqqollik' };
  }

  // 16. Flour, Sugar & Salt
  if (
    /shakar|sugar|un |un\b|oliy navli un|un 50|safia|tuz|salt|guruch|rice|kraxmal|donak/.test(text) &&
    !/sovun/.test(text)
  ) {
    return { categoryId: 'cat-un-shakar' };
  }

  // 17. Cooking Oils
  if (/yog'i|yogi|o‘simlik yog‘i|osimlik yog|maslo podsolnechnoye|kungaboqar|pista yog|paxta yog|zaytun yog|divniy|oren|oltin kalit|alenka.*yog/.test(text)) {
    return { categoryId: 'cat-yog' };
  }

  // 18. Sauces, Spices & Canned foods
  if (
    /goroshek|makkajo'xori|makkajoxori|konserva|ketchup|mayonez|sous|sauce|tomat|pasta tomat|djem|jam|marinad|sirka|ziravor|bodring konserva|pomidor konserva/.test(text)
  ) {
    return { categoryId: 'cat-ziravor-konserva' };
  }

  // 19. Laundry & Washing Capsules
  if (/kapsula|kapsul|poroshok|kir yuvish|avtomat 1|tide|ariel|persil|mif|omo|losk|konditsioner lenor|kir sovun/.test(text)) {
    return { categoryId: 'cat-kir-yuvish' };
  }

  // 20. Dishwashing
  if (/fairy|pril|idish yuvish|dlya mitya posudi|posuda|posudomoy/.test(text)) {
    return { categoryId: 'cat-idish-yuvish' };
  }

  // 21. Cleaning & Disinfection
  if (/domestos|xlor|belizna|tozalagich|tozalash|chist|sanita|mr muscle|cif|pol yuvish/.test(text)) {
    return { categoryId: 'cat-tozalash' };
  }

  // 22. Tooth Care
  if (/tish|toothpaste|colgate|blend-a-med|oral-b|zubnaya|zubnoy/.test(text)) {
    return { categoryId: 'cat-tish' };
  }

  // 23. Shampoo & Hair
  if (/shampun|shampoo|clear|head & shoulders|pantene|gliss kur|syoss|ryabina|balzam dlya volos|soch/.test(text)) {
    return { categoryId: 'cat-shampun' };
  }

  // 24. Soap & Shower Gel
  if (/sovun|soap|duru|palmolive|safeguard|camay|dush geli|milo/.test(text)) {
    return { categoryId: 'cat-sovun' };
  }

  // 25. Personal Hygiene & Napkins
  if (
    /salfetka|nam salfetka|hojatxona|tualet|sochiq|polotentsa|nilpak|selpak|podguznik|pampers|kotex|always|paxta diski|ipak.*salfetka|dafna.*salfetka|iz-w8/.test(text)
  ) {
    return { categoryId: 'cat-gigiyena' };
  }

  // 26. Electronics & Mobile Accessories
  if (
    /quloqchin|airbuds|naushnik|kabel|cable|adapter|charger|quvvatlagich|type-c|lightning|powerbank|wiwu|usb|fast charge/.test(text)
  ) {
    return { categoryId: 'cat-elektronika' };
  }

  // 27. Household, Stationery & Toys
  if (
    /paket|paketlar|llk mini|folga|tarelka|qaychi|igla|kley|elim|gubka|latta|gugurt|zajigalka|batareya|stiker|myach|to‘p|albom|ruchka|daftar|ruchkalar|karandash|skotch|o‘yin|karta o‘yini|chiqindi|qoplar|cho‘tka|shchyotka|svetocopy|a4|nasos/.test(text)
  ) {
    return { categoryId: 'cat-xojalik' };
  }

  // 28. General / Uncategorized fallback
  return { categoryId: 'cat-kundalik' };
}

const stats: Record<string, number> = {};
const unclassified: { id: string; name: string }[] = [];

products.forEach(p => {
  const name = p.name_uz || p.nameUz || '';
  const brand = p.brand;
  const result = classifyProduct(name, brand);
  stats[result.categoryId] = (stats[result.categoryId] || 0) + 1;
  if (result.categoryId === 'cat-kundalik') {
    unclassified.push({ id: p.id, name });
  }
});

console.log('\n--- Classification Results ---');
console.table(stats);
console.log(`\nRemaining in cat-kundalik: ${unclassified.length} items:`);
unclassified.forEach((u, i) => console.log(`${i+1}. [${u.id}] "${u.name}"`));

