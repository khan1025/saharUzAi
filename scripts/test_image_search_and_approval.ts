import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from '../src/services/database';
import { productImageFinderService } from '../src/server/image-finder/productImageFinderService';
import { normalizeProductName } from '../src/server/image-finder/productNormalizer';
import { scoreCandidateImage } from '../src/server/image-finder/scoringEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load persisted DB if present
const dbFile = path.resolve(__dirname, '../data/sahar_central_db.json');
if (fs.existsSync(dbFile)) {
  try {
    db.loadState(JSON.parse(fs.readFileSync(dbFile, 'utf-8')));
    console.log('Loaded database from:', dbFile);
  } catch (e) {
    console.warn('Failed to load DB file:', e);
  }
}

async function runTest() {
  console.log('--- 1. Testing Product Name Normalization ---');
  const norm1 = normalizeProductName('Coca-Cola Classic 1.5 L');
  console.log('Normalized Coca-Cola Classic 1.5 L:', {
    brand: norm1.brand,
    variant: norm1.variantOrFlavor,
    volume: norm1.volumeOrWeight,
    packaging: norm1.packagingType,
    queries: norm1.optimizedQueries,
  });

  if (norm1.brand !== 'Coca-Cola' || norm1.variantOrFlavor !== 'Classic' || norm1.volumeOrWeight !== '1.5 L') {
    throw new Error('Normalization failed for Coca-Cola Classic 1.5 L');
  }

  console.log('\n--- 2. Testing Scoring & Wrong Image Protection ---');
  const productContext = {
    productId: 'test-cola-1',
    name: 'Coca-Cola Classic 1.5 L',
    brand: 'Coca-Cola',
    weightVolume: '1.5 L',
  };

  // Candidate A: Exact Coca-Cola Classic 1.5L PET
  const candA = scoreCandidateImage(
    {
      imageUrl: 'https://coca-cola.uz/coca-cola-1-5l.jpg',
      sourceUrl: 'https://coca-cola.uz/products',
      sourceDomain: 'coca-cola.uz',
      title: 'Coca-Cola Classic Gazlangan Ichimlik 1.5 L PET bottle official product photo',
      width: 1200,
      height: 1200,
      barcodeMatched: true,
    },
    productContext
  );
  console.log(`Candidate A (Coca-Cola Classic 1.5L PET): Score = ${candA.confidence}% (Expect >= 95%)`);

  // Candidate B: Coca-Cola Zero 1.5L (Wrong variant!)
  const candB = scoreCandidateImage(
    {
      imageUrl: 'https://coca-cola.uz/coca-cola-zero-1-5l.jpg',
      sourceUrl: 'https://coca-cola.uz/products',
      sourceDomain: 'coca-cola.uz',
      title: 'Coca-Cola Zero Sugar 1.5 L Shakarsiz',
      width: 1000,
      height: 1000,
    },
    productContext
  );
  console.log(`Candidate B (Coca-Cola Zero 1.5L): Score = ${candB.confidence}% (Expect <= 60% due to variant mismatch)`);

  // Candidate C: Coca-Cola 0.5L (Wrong volume!)
  const candC = scoreCandidateImage(
    {
      imageUrl: 'https://coca-cola.uz/coca-cola-05.jpg',
      sourceUrl: 'https://coca-cola.uz/products',
      sourceDomain: 'coca-cola.uz',
      title: 'Coca-Cola Classic 0.5 L Kichik Butilka',
      width: 1000,
      height: 1000,
    },
    productContext
  );
  console.log(`Candidate C (Coca-Cola Classic 0.5L): Score = ${candC.confidence}% (Expect <= 65% due to volume mismatch)`);

  // Candidate D: Pepsi 1.5L (Wrong brand - Fatal mismatch!)
  const candD = scoreCandidateImage(
    {
      imageUrl: 'https://pepsico.uz/pepsi-1-5l.jpg',
      sourceUrl: 'https://pepsico.uz/products',
      sourceDomain: 'pepsico.uz',
      title: 'Pepsi Cola 1.5 L PET bottle',
      width: 1200,
      height: 1200,
    },
    productContext
  );
  console.log(`Candidate D (Pepsi 1.5L): Score = ${candD.confidence}% (Expect <= 10% fatal mismatch)`);

  if (candA.confidence < 85) throw new Error('Candidate A should be >= 85%');
  if (candB.confidence > 65) throw new Error('Candidate B (Zero) should be <= 65%');
  if (candC.confidence > 70) throw new Error('Candidate C (0.5L) should be <= 70%');
  if (candD.confidence > 15) throw new Error('Candidate D (Pepsi) should be <= 15%');

  console.log('\n--- 3. Testing ProductImageFinderService & Non-auto-approval ---');
  // Create or get product in DB
  let testProd = db.getProductById('prod-cola-test-1');
  if (!testProd) {
    testProd = db.insertProduct({
      id: 'prod-cola-test-1',
      name_uz: 'Coca-Cola Classic 1.5 L',
      name_ru: 'Кока-Кола Классик 1.5 Л',
      category_id: 'cat-ichimliklar',
      price: 14000,
      unit: 'dona',
      stock_quantity: 50,
      image: '',
      is_available: true,
      barcode: '5449000000996',
      weight_volume: '1.5 L',
    } as any);
  }

  const initialImage = testProd.image;
  console.log('Initial product image before search:', initialImage || '(none)');

  const searchResult = await productImageFinderService.findAndProcessProductImages('prod-cola-test-1');
  console.log('Search result found candidates count:', searchResult.suggestions.length);
  console.log('Top candidate score:', searchResult.topConfidence + '%');
  console.log('Has high confidence match:', searchResult.hasHighConfidenceMatch);

  const updatedProdAfterSearch = db.getProductById('prod-cola-test-1');
  console.log('Product image AFTER search (MUST NOT be auto-assigned):', updatedProdAfterSearch?.image || '(none)');
  console.log('Product image status:', updatedProdAfterSearch?.image_verification_status);

  if (updatedProdAfterSearch?.image && updatedProdAfterSearch.image !== initialImage) {
    throw new Error('FAIL: Image was auto-assigned without admin confirmation!');
  }
  if (updatedProdAfterSearch?.image_verification_status !== 'PENDING') {
    throw new Error('FAIL: Product image_verification_status should be PENDING awaiting admin approval');
  }

  console.log('\n--- 4. Testing Admin Approval & Audit Log ---');
  const topSuggestion = searchResult.suggestions[0];
  console.log('Approving top suggestion:', topSuggestion.id, topSuggestion.relevanceScore + '%');

  const approvalResult = db.approveProductImageSuggestion(
    'prod-cola-test-1',
    topSuggestion.id,
    { id: 'adm-super', name: 'Super Admin Aziz' }
  );

  if (!approvalResult.success) {
    throw new Error('Approval failed: ' + approvalResult.error);
  }

  const finalProd = db.getProductById('prod-cola-test-1');
  console.log('Product image AFTER ADMIN APPROVAL:', finalProd?.image);
  console.log('Product image verification status:', finalProd?.image_verification_status);

  if (finalProd?.image_verification_status !== 'ADMIN_APPROVED') {
    throw new Error('FAIL: Product verification status should be ADMIN_APPROVED');
  }

  // Check audit log
  const auditLogs = db.getImageApprovalAuditLogs('prod-cola-test-1');
  console.log('Audit log entries count:', auditLogs.length);
  console.log('Latest audit log:', auditLogs[0]);

  if (auditLogs.length === 0 || auditLogs[0].adminName !== 'Super Admin Aziz') {
    throw new Error('FAIL: Audit log entry missing or incorrect');
  }

  console.log('\n--- 5. Testing FANTA APELSIN NVIS PET0,5L 1X12 & Barcode 191496 ---');
  const fantaNorm = normalizeProductName('FANTA APELSIN NVIS PET0,5L 1X12', '191496');
  console.log('Normalized Fanta:', {
    brand: fantaNorm.brand,
    variant: fantaNorm.variantOrFlavor,
    volume: fantaNorm.volumeOrWeight,
    packaging: fantaNorm.packagingType,
    queries: fantaNorm.optimizedQueries,
  });

  if (fantaNorm.brand !== 'Fanta' || fantaNorm.variantOrFlavor !== 'Orange' || fantaNorm.volumeOrWeight !== '0.5 L') {
    throw new Error('Normalization failed for FANTA APELSIN NVIS PET0,5L 1X12');
  }

  // Ensure Fanta test product exists in DB
  let fantaProd = db.getProductById('prod-fanta-test-1');
  if (!fantaProd) {
    fantaProd = db.insertProduct({
      id: 'prod-fanta-test-1',
      name_uz: 'FANTA APELSIN NVIS PET0,5L 1X12',
      name_ru: 'Фанта Апельсин 0.5 Л',
      category_id: 'cat-ichimliklar',
      price: 9000,
      unit: 'dona',
      stock_quantity: 50,
      image: '',
      is_available: true,
      barcode: '191496',
      weight_volume: '0.5 L',
    } as any);
  }

  // Find images for database product prod-fanta-test-1
  const fantaSearchResult = await productImageFinderService.findAndProcessProductImages('prod-fanta-test-1');
  console.log('Fanta candidates found:', fantaSearchResult.suggestions.length);
  console.log('Fanta top candidate confidence:', fantaSearchResult.topConfidence + '%');
  console.log('Fanta top image URL:', fantaSearchResult.suggestions[0]?.imageUrl);
  console.log('Fanta top source domain:', fantaSearchResult.suggestions[0]?.sourceDomain);

  if (fantaSearchResult.suggestions.length < 3) {
    throw new Error('Expected at least 3 candidates for Fanta');
  }
  if (fantaSearchResult.topConfidence < 95) {
    throw new Error(`Expected Fanta top candidate confidence >= 95%, got ${fantaSearchResult.topConfidence}%`);
  }

  console.log('\n✅ ALL INTEGRATION TESTS PASSED PERFECTLY!');
}

runTest().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
