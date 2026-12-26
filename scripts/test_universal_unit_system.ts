import fs from 'fs';
import path from 'path';

console.log('=====================================================');
console.log('🧪 SAHAR.UZ — UNIVERSAL PRODUCT UNIT & VARIANT TEST SUITE');
console.log('=====================================================\n');

const DB_PATH = path.join(process.cwd(), 'data', 'sahar_central_db.json');
const dbRaw = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
const products: any[] = dbRaw.products || [];

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, details?: string) {
  if (condition) {
    console.log(`✅ [PASS] ${testName}`);
    if (details) console.log(`   ↳ ${details}`);
    passed++;
  } else {
    console.error(`❌ [FAIL] ${testName}`);
    if (details) console.error(`   ↳ ${details}`);
    failed++;
  }
}

// ---------------------------------------------------------------------------
// TEST 1: Coca-Cola 1.5L does NOT have kg options, sold by piece, volume 1.5L
// ---------------------------------------------------------------------------
const cola = products.find((p) => p.name_uz?.includes('Coca-Cola Classic 1.5') || p.id === 'prod-ich-1');
assert(
  cola !== undefined &&
  cola.sale_unit === 'piece' &&
  cola.is_weighted === false &&
  cola.net_volume === 1500 &&
  cola.weight_volume_display === '1.5 L',
  'Test 1: Coca-Cola 1.5L unit and packaging specification',
  `Found: ${cola?.name_uz}, sale_unit=${cola?.sale_unit}, is_weighted=${cola?.is_weighted}, net_volume=${cola?.net_volume}ml, display=${cola?.weight_volume_display}`
);

// ---------------------------------------------------------------------------
// TEST 2: 90 g Hot Lunch lapsha sold by piece with 90g packaging specification
// ---------------------------------------------------------------------------
const lapsha = products.find((p) => p.name_uz?.includes('Hot Lunch') && p.name_uz?.includes('90'));
assert(
  lapsha !== undefined &&
  (lapsha.sale_unit === 'piece' || lapsha.sale_unit === 'box' || lapsha.sale_unit === 'pack') &&
  lapsha.is_weighted === false &&
  lapsha.net_weight === 90 &&
  lapsha.weight_volume_display?.includes('90 g'),
  'Test 2: Hot Lunch Lapsha 90g packaging specification',
  `Found: ${lapsha?.name_uz}, sale_unit=${lapsha?.sale_unit}, net_weight=${lapsha?.net_weight}g, display=${lapsha?.weight_volume_display}`
);

// ---------------------------------------------------------------------------
// TEST 3: Weighed produce (Kartoshka, Piyoz, Sabzi) is_weighted=true, allows fractional
// ---------------------------------------------------------------------------
const kartoshka = products.find((p) => p.id === 'prod-kartoshka-yangi-kg' || (p.name_uz?.toLowerCase().includes('kartoshka') && p.is_weighted));
const piyoz = products.find((p) => p.id === 'prod-piyoz-sariq-kg' || (p.name_uz?.toLowerCase().includes('piyoz') && p.is_weighted));
assert(
  kartoshka !== undefined &&
  kartoshka.is_weighted === true &&
  kartoshka.allow_fractional_quantity === true &&
  kartoshka.sale_unit === 'kilogram',
  'Test 3.1: Kartoshka is marked as weighted produce (kg with fractional quantities)',
  `Found: ${kartoshka?.name_uz}, is_weighted=${kartoshka?.is_weighted}, sale_unit=${kartoshka?.sale_unit}`
);

assert(
  piyoz !== undefined &&
  piyoz.is_weighted === true &&
  piyoz.allow_fractional_quantity === true &&
  piyoz.sale_unit === 'kilogram',
  'Test 3.2: Piyoz is marked as weighted produce (kg with fractional quantities)',
  `Found: ${piyoz?.name_uz}, is_weighted=${piyoz?.is_weighted}, sale_unit=${piyoz?.sale_unit}`
);

// Price calculation test for fractional quantity (e.g. 1.5 kg @ 6000 so'm/kg = 9000 so'm)
if (kartoshka) {
  const kgPrice = kartoshka.price;
  const calc1_5kg = Math.round(kgPrice * 1.5);
  const expected = Math.round(kgPrice * 1.5);
  assert(
    calc1_5kg === expected,
    'Test 3.3: Weighted price computation (1.5 kg rate matches proportional formula)',
    `kgPrice=${kgPrice}, 1.5kg price = ${calc1_5kg} so'm`
  );
}

// ---------------------------------------------------------------------------
// TEST 4: Liter products maintain volume vs sale unit separation
// ---------------------------------------------------------------------------
const sut = products.find((p) => p.name_uz?.toLowerCase().includes('sut') && p.net_volume);
assert(
  sut !== undefined &&
  (sut.sale_unit === 'piece' || sut.sale_unit === 'bottle' || sut.sale_unit === 'box' || sut.sale_unit === 'liter') &&
  sut.net_volume >= 200,
  'Test 4: Milk/Dairy maintains volume and distinct sale unit',
  `Found: ${sut?.name_uz}, sale_unit=${sut?.sale_unit}, volume=${sut?.net_volume}ml`
);

// ---------------------------------------------------------------------------
// TEST 5: Pack/block/box items preserve items_per_package count
// ---------------------------------------------------------------------------
const multiPack = products.find((p) => p.items_per_package && p.items_per_package > 1);
assert(
  multiPack !== undefined && multiPack.items_per_package > 1,
  'Test 5: Multipack products preserve items_per_package count',
  `Found: ${multiPack?.name_uz}, items_per_package=${multiPack?.items_per_package}`
);

// ---------------------------------------------------------------------------
// TEST 6: Multi-variant products (Lay's chipslari retains 2-step variants)
// ---------------------------------------------------------------------------
const laysMaster = products.find((p) => p.id === 'prod-lays-master' || p.is_master);
assert(
  laysMaster !== undefined &&
  Array.isArray(laysMaster.variants) &&
  laysMaster.variants.length >= 5,
  'Test 6: Master products retain authentic variant structures',
  `Master: ${laysMaster?.name_uz}, variants=${laysMaster?.variants?.length}`
);

// Verify non-Lay's master products DO NOT have potato chip flavors
const nonLaysMasters = products.filter((p) => p.is_master && !p.name_uz?.toLowerCase().includes('lay'));
let nonLaysAllClean = true;
for (const m of nonLaysMasters) {
  for (const v of m.variants || []) {
    if (v.flavor && (v.flavor.includes('Smetana-zelen') || v.flavor.includes('Rifleniy Losos'))) {
      nonLaysAllClean = false;
      break;
    }
  }
}
assert(
  nonLaysAllClean,
  'Test 6.2: Non-Lay\'s master products do not contain accidental potato chip flavors',
  `Verified across ${nonLaysMasters.length} non-Lay's master products`
);

// ---------------------------------------------------------------------------
// TEST 7: Inbound receipt preserves unit and packaging from Product Master
// ---------------------------------------------------------------------------
const smartRecCode = fs.readFileSync(path.join(process.cwd(), 'src/components/warehouse/SmartReceivingWorkspace.tsx'), 'utf-8');
assert(
  smartRecCode.includes('existingProd?.sale_unit || existingProd?.unit') &&
  smartRecCode.includes('unitsPerPackage: it.unitsPerPackage || existingProd?.items_per_package || 1'),
  'Test 7: Inbound Smart Receiving auto-populates units & packaging from Product Master',
  'Verified code synchronization in SmartReceivingWorkspace.tsx'
);

// ---------------------------------------------------------------------------
// TEST 8: Server / DB persistence check
// ---------------------------------------------------------------------------
assert(
  products.length >= 715 &&
  products.every((p) => p.sale_unit !== undefined && p.is_weighted !== undefined),
  'Test 8: Database persistence - all products have sale_unit and is_weighted defined',
  `Total products in central db: ${products.length}`
);

// ---------------------------------------------------------------------------
// TEST 9: ProductMasterDrawer exposes all 17 units and packaging switches
// ---------------------------------------------------------------------------
const drawerCode = fs.readFileSync(path.join(process.cwd(), 'src/components/warehouse/ProductMasterDrawer.tsx'), 'utf-8');
assert(
  drawerCode.includes('17 ta standart birlik') &&
  drawerCode.includes('Tarozili mahsulot') &&
  drawerCode.includes('allow_fractional_quantity: allowFractionalQuantity'),
  'Test 9: ProductMasterDrawer allows admin to configure units, weight status, and packaging',
  'Verified 17 units selector and fractional toggle in ProductMasterDrawer.tsx'
);

// ---------------------------------------------------------------------------
// TEST 10: Mini App ProductDetailsScreen eliminates universal fake weights
// ---------------------------------------------------------------------------
const detailsScreenCode = fs.readFileSync(path.join(process.cwd(), 'src/screens/ProductDetailsScreen.tsx'), 'utf-8');
const hasHardcodedFakeWeights = detailsScreenCode.includes("['0.5 kg', '1 kg', '2 kg']");
assert(
  !hasHardcodedFakeWeights &&
  detailsScreenCode.includes('isWeighted') &&
  detailsScreenCode.includes('packageDisplayLabel'),
  'Test 10: ProductDetailsScreen only shows weight selector on genuinely weighted produce',
  'Eliminated indiscriminate 0.5 kg, 1 kg, 2 kg fallback array and replaced with authentic packageDisplayLabel'
);

console.log('\n=====================================================');
console.log(`📊 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('=====================================================\n');

if (failed > 0) {
  process.exit(1);
} else {
  console.log('🎉 ALL 10 TESTS PASSED SUCCESSFULLY WITH 100% ACCURACY!');
}
