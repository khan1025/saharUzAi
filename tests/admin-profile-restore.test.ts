import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db } from '../src/services/database';
import {
  createAdminSession,
  validateSessionToken,
  createCustomerSessionToken,
  verifyCustomerSessionToken,
  normalizeRole,
  canRoleAccessAdminEngine,
  isAdminRole,
  getAuthoritativeSuperAdminTelegramId,
} from '../src/server/adminSecurity';
import { validateTelegramInitData } from '../src/telegram/initDataValidator';
import type { AdminUser } from '../src/types';

const DATA_FILE = path.resolve(process.cwd(), 'data', 'sahar_central_db.json');
const FALLBACK_FILE = path.resolve(process.cwd(), 'src', 'data', 'centralDbFallback.json');

let originalDataFile: string | null = null;
let originalFallbackFile: string | null = null;

function buildSignedInitData(userObj: Record<string, any>, botToken: string): string {
  const authDate = Math.floor(Date.now() / 1000);
  const params = new URLSearchParams();
  params.set('auth_date', String(authDate));
  params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc');
  params.set('user', JSON.stringify(userObj));

  const entries = Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

describe('SAHAR.UZ Admin Profile Restoration & 3-Role Isolation Suite', () => {
  before(() => {
    originalDataFile = fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE, 'utf-8') : null;
    originalFallbackFile = fs.existsSync(FALLBACK_FILE) ? fs.readFileSync(FALLBACK_FILE, 'utf-8') : null;
    db.resetToFactory();
  });

  after(() => {
    if (originalDataFile !== null) {
      fs.writeFileSync(DATA_FILE, originalDataFile, 'utf-8');
    } else if (fs.existsSync(DATA_FILE)) {
      fs.unlinkSync(DATA_FILE);
    }
    if (originalFallbackFile !== null) {
      fs.writeFileSync(FALLBACK_FILE, originalFallbackFile, 'utf-8');
    } else if (fs.existsSync(FALLBACK_FILE)) {
      fs.unlinkSync(FALLBACK_FILE);
    }
  });

  test('1. assignUserRole syncs db.admins on CUSTOMER -> ADMIN promotion without wildcard permissions', () => {
    const cust = db.insertOrUpdateCustomer({
      id: 'cust-promo-1',
      telegram_user_id: '777100100',
      telegramId: '777100100',
      username: 'promo_admin_user',
      name: 'Azizbek Admin',
      phone: '+998901112233',
      role: 'user',
    });

    const result = db.assignUserRole({
      targetCustomerId: cust.id,
      targetTelegramId: '777100100',
      newRole: 'ADMIN',
      actorAdminId: 'adm-super',
      reason: 'Operational admin assignment',
    });

    assert.equal(result.success, true);
    assert.equal(result.customer?.role, 'admin');

    const syncedAdmin = db.getAdmins().find((a) => String(a.telegram_id) === '777100100');
    assert.ok(syncedAdmin, 'Promoted customer must exist in db.admins');
    assert.equal(syncedAdmin?.role, 'admin');
    assert.equal(syncedAdmin?.is_active, true);
    assert.equal(syncedAdmin?.status, 'Faol');
    assert.equal(syncedAdmin?.permissions?.includes('*' as any), false, 'Regular ADMIN must never receive wildcard * permission');
    assert.equal(db.isRevokedAdmin('777100100'), false);
  });

  test('2. Regular ADMIN cannot promote users to ADMIN or SUPER_ADMIN (RBAC 403 boundary)', () => {
    const regularAdmin = db.getAdmins().find((a) => String(a.telegram_id) === '777100100');
    assert.ok(regularAdmin);

    const cust2 = db.insertOrUpdateCustomer({
      id: 'cust-target-2',
      telegram_user_id: '777200200',
      name: 'Oddiy Mijoz',
      phone: '+998902223344',
      role: 'user',
    });

    const promoteAdminRes = db.assignUserRole({
      targetCustomerId: cust2.id,
      targetTelegramId: '777200200',
      newRole: 'ADMIN',
      actorAdminId: regularAdmin.id,
    });
    assert.equal(promoteAdminRes.success, false);
    assert.ok(promoteAdminRes.error?.includes('403 Forbidden'));

    const promoteSuperRes = db.assignUserRole({
      targetCustomerId: cust2.id,
      targetTelegramId: '777200200',
      newRole: 'SUPER_ADMIN',
      actorAdminId: regularAdmin.id,
    });
    assert.equal(promoteSuperRes.success, false);
    assert.ok(promoteSuperRes.error?.includes('403 Forbidden'));
  });

  test('3. Demoting ADMIN -> CUSTOMER deactivates db.admins record and revokes Telegram ID, then re-promotion reactivates cleanly', () => {
    const demoteRes = db.assignUserRole({
      targetCustomerId: 'cust-promo-1',
      targetTelegramId: '777100100',
      newRole: 'CUSTOMER',
      actorAdminId: 'adm-super',
    });
    assert.equal(demoteRes.success, true);
    assert.equal(demoteRes.customer?.role, 'customer');

    const deactivated = db.getAdmins().find((a) => String(a.telegram_id) === '777100100');
    assert.ok(deactivated);
    assert.equal(deactivated?.is_active, false);
    assert.equal(deactivated?.status, 'Nofaol');
    assert.equal(db.isRevokedAdmin('777100100'), true);

    const beforeCount = db.getAdmins().filter((a) => String(a.telegram_id) === '777100100').length;
    assert.equal(beforeCount, 1);

    const repromoteRes = db.assignUserRole({
      targetCustomerId: 'cust-promo-1',
      targetTelegramId: '777100100',
      newRole: 'ADMIN',
      actorAdminId: 'adm-super',
    });
    assert.equal(repromoteRes.success, true);
    assert.equal(repromoteRes.customer?.role, 'admin');

    const matchesAfter = db.getAdmins().filter((a) => String(a.telegram_id) === '777100100');
    assert.equal(matchesAfter.length, 1, 'Re-promotion must reactivate existing record without duplicates');
    assert.equal(matchesAfter[0].is_active, true);
    assert.equal(matchesAfter[0].status, 'Faol');
    assert.equal(db.isRevokedAdmin('777100100'), false);
  });

  test('4. Super Admin protection prevents accidental deletion or demotion of adm-super', () => {
    const envSuperId = getAuthoritativeSuperAdminTelegramId();
    const superRec = db.getAdmins().find((a) => a.id === 'adm-super' || String(a.telegram_id) === envSuperId);
    if (superRec) {
      const delOk = db.deleteAdmin(superRec.id);
      assert.equal(delOk, false, 'Super Admin account must never be deleted');
      const upd = db.updateAdmin(superRec.id, { role: 'customer' as any, is_active: false });
      assert.equal(upd?.role, 'super_admin');
      assert.equal(upd?.is_active, true);
    }
  });

  test('5. Session tokens & Telegram initData HMAC signature keep 3 roles strictly separated', () => {
    const botToken = '123456:ABC-TEST-BOT-TOKEN';
    const signed = buildSignedInitData(
      { id: 777100100, first_name: 'Azizbek', username: 'promo_admin_user', language_code: 'uz' },
      botToken
    );
    const validCheck = validateTelegramInitData(signed, botToken);
    assert.equal(validCheck.valid, true);
    assert.equal(String(validCheck.user?.id), '777100100');

    const tamperedCheck = validateTelegramInitData(signed.replace('777100100', '999999999'), botToken);
    assert.equal(tamperedCheck.valid, false);

    const adminUser = db.getAdmins().find((a) => String(a.telegram_id) === '777100100') as AdminUser;
    const staffSess = createAdminSession(adminUser, '777100100');
    const verifiedStaff = validateSessionToken(staffSess.token);
    assert.equal(verifiedStaff.valid, true);
    assert.equal(normalizeRole(verifiedStaff.user?.role), 'admin');
    assert.equal(isAdminRole(verifiedStaff.user?.role), true);
    assert.equal(canRoleAccessAdminEngine(verifiedStaff.user?.role), true);

    const custTok = createCustomerSessionToken('cust-only-1', '888999000');
    const verifiedCust = verifyCustomerSessionToken(custTok);
    assert.equal(verifiedCust.valid, true);
    assert.equal(verifiedCust.customerId, 'cust-only-1');
    assert.equal(validateSessionToken(custTok).valid, false, 'Customer token must NEVER validate as Admin token');
  });

  test('6. SUPER_ADMIN BottomNav exact 5 items (Kassa | Bosh sahifa | Katalog | Savat | Admin Engine), Header PRO badge, and role isolation', () => {
    const bottomNavSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/common/BottomNav.tsx'), 'utf-8');
    const headerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/common/Header.tsx'), 'utf-8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    const profileScreenSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/ProfileScreen.tsx'), 'utf-8');
    const adminEngineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/AdminEngineScreen.tsx'), 'utf-8');
    const masterAdminSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/admin/master/MasterAdminView.tsx'), 'utf-8');
    const appCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf-8');
    const posSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/UniversalPosScreen.tsx'), 'utf-8');

    // Extract SUPER_ADMIN block from BottomNav.tsx and verify exact 5 tabs in exact order (no favorites/profile)
    const superBlockMatch = bottomNavSrc.match(/if\s*\(isSuperAdminMode\)\s*\{([\s\S]*?)\}\s*else if\s*\(isRegularAdminMode\)/);
    assert.ok(superBlockMatch, 'SUPER_ADMIN BottomNav branch must exist separately from regular ADMIN');
    const superBlock = superBlockMatch[1];
    const superIds = Array.from(superBlock.matchAll(/id:\s*'([^']+)'/g)).map((m) => m[1]);
    assert.deepEqual(superIds, ['pos', 'home', 'categories', 'cart', 'admin_engine']);
    assert.ok(superBlock.includes("label: 'Kassa'"));
    assert.ok(superBlock.includes("label: 'Admin Engine'"));
    assert.equal(superIds.includes('favorites'), false, 'SUPER_ADMIN BottomNav must never include favorites');
    assert.equal(superIds.includes('profile'), false, 'SUPER_ADMIN BottomNav must never replace Admin Engine with profile');

    // Extract ADMIN block and verify permission-based separation with Admin Profil
    const adminBlockMatch = bottomNavSrc.match(/else if\s*\(isRegularAdminMode\)\s*\{([\s\S]*?)\}\s*else if\s*\(isCashierMode\)/);
    assert.ok(adminBlockMatch, 'Regular ADMIN BottomNav branch must exist separately from SUPER_ADMIN');
    assert.ok(adminBlockMatch[1].includes("label: 'Admin Profil'"));
    assert.ok(adminBlockMatch[1].includes('adminUser?.permissions'));

    // Customer default BottomNav retains exact 5 tabs: home, catalog, cart, favorites, profile
    const custBlockMatch = bottomNavSrc.match(/let navItems:\s*BottomNavItem\[\]\s*=\s*\[([\s\S]*?)\];/);
    assert.ok(custBlockMatch);
    const custIds = Array.from(custBlockMatch[1].matchAll(/id:\s*'([^']+)'/g)).map((m) => m[1]);
    assert.deepEqual(custIds, ['home', 'catalog', 'cart', 'favorites', 'profile']);

    // Header shows PRO badge for SUPER_ADMIN on HomeScreen
    assert.ok(headerSrc.includes('showProBadge'));
    assert.ok(headerSrc.includes("userRole === 'super_admin'"));

    // AppContext does not trap SUPER_ADMIN on / -> pos (hiding BottomNav) and restores staff token/cookie sessions
    assert.ok(appCtxSrc.includes("staffAuth.role === 'cashier'"));
    assert.ok(appCtxSrc.includes('authService.getAdminToken()'));
    assert.equal(appCtxSrc.includes("if (screen === 'profile' && isSuperOrAdmin && appMode === 'ADMIN')"), false);

    // UniversalPosScreen logout/entry preserves SUPER_ADMIN and ADMIN roles instead of downgrading to customer/cashier
    const logout = posSrc.split('const handleLogout = async () => {')[1].split('\n  };')[0];
    assert.match(logout, /setCashier\(null\)/);
    assert.match(logout, /setActivePosSession\(null\)/);
    assert.doesNotMatch(posSrc, /setUserRole\(|authService\.logout\(/);

    // App.tsx and ProfileScreen render AdminProfileView for ADMIN / SUPER_ADMIN on profile
    assert.ok(appSrc.includes('<AdminProfileView'));
    assert.ok(profileScreenSrc.includes('<AdminProfileView'));

    // AdminEngineScreen renders AdminProfileView on case 'profile' and enforces RBAC
    assert.ok(adminEngineSrc.includes("case 'profile':"));
    assert.ok(adminEngineSrc.includes('<AdminProfileView'));
    assert.ok(adminEngineSrc.includes('hasAdminModuleAccess'));

    // MasterAdminView shows dynamic role badge and routes Profil tab to 'profile'
    assert.ok(masterAdminSrc.includes("isSuperAdmin ? 'Super Admin' : 'Administrator'"));
    assert.ok(masterAdminSrc.includes("onNavigateModule('profile')"));
  });
});
