import { preserveTelegramHash } from '../src/utils/navigationHistory';
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import express, { Request, Response, NextFunction } from 'express';
import { db } from '../src/services/database';
import {
  getAuthoritativeSuperAdminTelegramId,
  getAuthoritativeSuperAdminUsername,
  isSuperAdminUsername,
  createAdminSession,
  validateSessionToken,
  createCustomerSessionToken,
  verifyCustomerSessionToken,
  normalizeRole,
  canRoleAccessAdminEngine,
} from '../src/server/adminSecurity';
import { validateTelegramInitData } from '../src/telegram/initDataValidator';
import type { AdminUser } from '../src/types';

const DATA_FILE = path.resolve(process.cwd(), 'data', 'sahar_central_db.json');
const FALLBACK_FILE = path.resolve(process.cwd(), 'src', 'data', 'centralDbFallback.json');

const TEST_BOT_TOKEN = '987654:TEST-SAHAR-BOT-TOKEN';
const TEST_SUPER_ID = '900888777';
const TEST_ADMIN_ID = '900888111';
const TEST_USER_ID = '900888222';

let originalDataFile: string | null = null;
let originalFallbackFile: string | null = null;
let prevEnvSuperId: string | undefined;
let prevEnvSuperUser: string | undefined;
let prevEnvBotToken: string | undefined;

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

function startAuthTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  const app = express();
  app.use(express.json());

  const extractBearer = (req: Request): string | null => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) return authHeader.slice(7).trim();
    const xTok = req.headers['x-admin-token'] as string | undefined;
    if (xTok) return xTok.trim();
    const cookieHeader = req.headers.cookie || '';
    const match = cookieHeader.match(/(?:^|;\s*)sahar_admin_token=([^;]+)/);
    if (match?.[1]) return decodeURIComponent(match[1].trim());
    return null;
  };

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const tok = extractBearer(req);
    if (!tok) {
      res.status(401).json({ success: false, error: 'Unauthorized' });
      return;
    }
    const v = validateSessionToken(tok);
    if (!v.valid || !v.user) {
      res.status(401).json({ success: false, error: 'Invalid admin token' });
      return;
    }
    if (!canRoleAccessAdminEngine(v.user.role)) {
      res.status(403).json({ success: false, error: '403 Forbidden' });
      return;
    }
    (req as any).adminUser = v.user;
    next();
  };

  const requireSuper = (req: Request, res: Response, next: NextFunction) => {
    requireAdmin(req, res, () => {
      const u = (req as any).adminUser as AdminUser;
      if (normalizeRole(u.role) !== 'super_admin') {
        res.status(403).json({ success: false, error: '403 Forbidden: Super Admin required' });
        return;
      }
      next();
    });
  };

  app.post('/api/auth/telegram', (req: Request, res: Response) => {
    const { initData, telegramUser } = req.body || {};
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (!initData || typeof initData !== 'string') {
      res.status(401).json({ success: false, error: 'Signed initData required' });
      return;
    }
    const check = validateTelegramInitData(initData, botToken);
    if (!check.valid || !check.user) {
      res.status(401).json({ success: false, error: 'Invalid initData signature' });
      return;
    }

    // Intentionally ignore any spoofed role/isSuperAdmin flags in telegramUser or req.body
    void telegramUser;
    const tgIdStr = String(check.user.id);
    const authSuperId = getAuthoritativeSuperAdminTelegramId();
    const isSuper =
      !db.isRevokedAdmin(tgIdStr) &&
      ((authSuperId && tgIdStr === authSuperId) || isSuperAdminUsername(check.user.username));
    const matchedAdmin = !isSuper && !db.isRevokedAdmin(tgIdStr)
      ? db.getAdmins().find((a) => a.is_active !== false && String(a.telegram_id || '').trim() === tgIdStr)
      : null;

    let role: string = 'customer';
    let adminToken: string | undefined;
    let adminUser: AdminUser | undefined;

    if (isSuper) {
      role = 'super_admin';
      adminUser = {
        id: 'adm-super',
        username: check.user.username ? `@${check.user.username}` : '@super_admin',
        name: [check.user.first_name, check.user.last_name].filter(Boolean).join(' ') || 'Super Admin',
        phone: '',
        role: 'super_admin',
        status: 'Faol',
        is_active: true,
        telegram_id: tgIdStr,
        permissions: ['*'] as any,
      };
      adminToken = createAdminSession(adminUser, tgIdStr).token;
    } else if (matchedAdmin) {
      role = matchedAdmin.role.toLowerCase();
      adminUser = matchedAdmin;
      adminToken = createAdminSession(matchedAdmin, tgIdStr).token;
    }

    const cust = db.insertOrUpdateCustomer({
      id: `cust-tg-${tgIdStr}`,
      telegram_user_id: tgIdStr,
      telegramId: tgIdStr,
      username: check.user.username || '',
      name: [check.user.first_name, check.user.last_name].filter(Boolean).join(' ') || 'Foydalanuvchi',
      phone: '',
      role: isSuper ? 'super_admin' : matchedAdmin ? (matchedAdmin.role as any) : 'user',
    });

    const customerToken = createCustomerSessionToken(cust.id, tgIdStr);
    if (adminToken) {
      res.append('Set-Cookie', `sahar_admin_token=${adminToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);
    } else {
      res.append('Set-Cookie', 'sahar_admin_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({ success: true, role, customer: cust, adminUser, adminToken, customerToken });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const adminTok = extractBearer(req);
    const adminCheck = adminTok ? validateSessionToken(adminTok) : { valid: false };
    const initHeader = String(req.headers['x-telegram-init-data'] || '').trim();
    const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    let verifiedTgId = '';
    if (initHeader) {
      const check = validateTelegramInitData(initHeader, botToken);
      if (check.valid && check.user) verifiedTgId = String(check.user.id);
    }

    // Header x-telegram-user-id alone MUST NOT grant admin without signed initData or valid admin token
    if (!adminCheck.valid && !verifiedTgId) {
      const custAuth = req.headers['x-customer-token'] as string | undefined;
      if (custAuth) {
        const cCheck = verifyCustomerSessionToken(custAuth);
        if (cCheck.valid && cCheck.customerId) {
          const cust = db.getCustomerById(cCheck.customerId);
          return res.json({ success: true, role: 'CUSTOMER', profile: cust });
        }
      }
      res.status(401).json({ success: false, error: 'Auth required' });
      return;
    }

    if (adminCheck.valid && adminCheck.user) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.json({
        success: true,
        role: normalizeRole(adminCheck.user.role).toUpperCase(),
        adminUser: adminCheck.user,
      });
    }

    const authSuperId = getAuthoritativeSuperAdminTelegramId();
    const isSuper = Boolean(authSuperId && verifiedTgId === authSuperId);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.json({
      success: true,
      role: isSuper ? 'SUPER_ADMIN' : 'CUSTOMER',
    });
  });

  app.get('/api/admin/admins', requireSuper, (_req: Request, res: Response) => {
    res.json({ success: true, admins: db.getAdmins() });
  });

  app.get('/api/admin/audit-logs', requireSuper, (_req: Request, res: Response) => {
    res.json({ success: true, logs: [] });
  });

  app.post('/api/admin/security/pos-pin', requireSuper, (_req: Request, res: Response) => {
    res.json({ success: true });
  });

  app.post('/api/admin/users/assign-role', requireSuper, (_req: Request, res: Response) => {
    res.json({ success: true });
  });

  app.get('/api/admin/metrics/counters', requireAdmin, (_req: Request, res: Response) => {
    res.json({ success: true, badges: { orders: 0 } });
  });

  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('SAHAR.UZ SUPER_ADMIN Identity, RBAC & Profile Restoration Suite', () => {
  let server: http.Server;
  let baseUrl: string;
  let superAdminToken = '';
  let regularAdminToken = '';
  let regularUserToken = '';

  before(async () => {
    originalDataFile = fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE, 'utf-8') : null;
    originalFallbackFile = fs.existsSync(FALLBACK_FILE) ? fs.readFileSync(FALLBACK_FILE, 'utf-8') : null;
    prevEnvSuperId = process.env.SUPER_ADMIN_TELEGRAM_ID;
    prevEnvSuperUser = process.env.SUPER_ADMIN_TELEGRAM_USERNAME;
    prevEnvBotToken = process.env.TELEGRAM_BOT_TOKEN;

    process.env.SUPER_ADMIN_TELEGRAM_ID = TEST_SUPER_ID;
    process.env.SUPER_ADMIN_TELEGRAM_USERNAME = 'im_mrkhan_test';
    process.env.TELEGRAM_BOT_TOKEN = TEST_BOT_TOKEN;

    db.resetToFactory();

    const adminCust = db.insertOrUpdateCustomer({
      id: 'cust-reg-admin',
      telegram_user_id: TEST_ADMIN_ID,
      telegramId: TEST_ADMIN_ID,
      username: 'branch_admin',
      name: 'Branch Admin',
      phone: '+998901234567',
      role: 'user',
    });
    const assignRes = db.assignUserRole({
      targetCustomerId: adminCust.id,
      targetTelegramId: TEST_ADMIN_ID,
      newRole: 'ADMIN',
      actorAdminId: 'adm-super',
    });
    assert.equal(assignRes.success, true);

    const started = await startAuthTestServer();
    server = started.server;
    baseUrl = started.baseUrl;
  });

  after(async () => {
    await new Promise<void>((resolve) => {
      if (server) server.close(() => resolve());
      else resolve();
    });

    if (prevEnvSuperId === undefined) delete process.env.SUPER_ADMIN_TELEGRAM_ID;
    else process.env.SUPER_ADMIN_TELEGRAM_ID = prevEnvSuperId;
    if (prevEnvSuperUser === undefined) delete process.env.SUPER_ADMIN_TELEGRAM_USERNAME;
    else process.env.SUPER_ADMIN_TELEGRAM_USERNAME = prevEnvSuperUser;
    if (prevEnvBotToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = prevEnvBotToken;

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

  test('Test 1: SUPER_ADMIN login via signed Telegram initData resolves SUPER_ADMIN role, adminToken, and SuperAdminProfile', async () => {
    assert.equal(getAuthoritativeSuperAdminTelegramId(), TEST_SUPER_ID);
    assert.equal(getAuthoritativeSuperAdminUsername(), 'im_mrkhan_test');

    const initData = buildSignedInitData(
      { id: Number(TEST_SUPER_ID), first_name: 'Im', last_name: 'Mrkhan', username: 'im_mrkhan_test', language_code: 'uz' },
      TEST_BOT_TOKEN
    );

    const res = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });
    assert.equal(res.status, 200);
    assert.ok(String(res.headers.get('cache-control') || '').includes('no-store'));
    const setCookie = res.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('sahar_admin_token='));

    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.role, 'super_admin');
    assert.ok(data.adminToken);
    assert.equal(data.adminUser?.role, 'super_admin');
    assert.equal(String(data.adminUser?.telegram_id), TEST_SUPER_ID);
    superAdminToken = data.adminToken;
  });

  test('Test 2: Regular Telegram USER login resolves customer role without adminToken', async () => {
    const initData = buildSignedInitData(
      { id: Number(TEST_USER_ID), first_name: 'Oddiy', last_name: 'Mijoz', username: 'oddiy_mijoz', language_code: 'uz' },
      TEST_BOT_TOKEN
    );

    const res = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initData,
        // Even if client attempts to inject admin flags, backend ignores them
        telegramUser: { id: Number(TEST_USER_ID), role: 'super_admin', isSuperAdmin: true },
      }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.role, 'customer');
    assert.equal(data.adminToken, undefined);
    assert.equal(data.adminUser, undefined);
    regularUserToken = data.customerToken;
  });

  test('Test 3: ADMIN user login grants admin role without super_admin privileges or wildcard permissions', async () => {
    const initData = buildSignedInitData(
      { id: Number(TEST_ADMIN_ID), first_name: 'Branch', last_name: 'Admin', username: 'branch_admin', language_code: 'uz' },
      TEST_BOT_TOKEN
    );

    const res = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.role, 'admin');
    assert.ok(data.adminToken);
    assert.equal(data.adminUser?.role, 'admin');
    assert.equal(data.adminUser?.permissions?.includes('*'), false);
    regularAdminToken = data.adminToken;
  });

  test('Test 4: USER opening Super Admin endpoints gets 401/403 & frontend /admin renders Access Denied', async () => {
    const r1 = await fetch(`${baseUrl}/api/admin/admins`, {
      headers: { 'x-customer-token': regularUserToken },
    });
    assert.equal(r1.status, 401);

    const r2 = await fetch(`${baseUrl}/api/admin/metrics/counters`, {
      headers: { Authorization: `Bearer ${regularUserToken}` },
    });
    assert.equal(r2.status, 401);

    const appCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf-8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    assert.ok(appCtxSrc.includes("if (pathname === '/admin' || pathname.startsWith('/admin/'))"));
    assert.ok(appSrc.includes('data-testid="access-denied"'));
    assert.ok(appSrc.includes('403 — Access Denied'));
  });

  test('Test 5: Regular ADMIN attempting SUPER_ADMIN actions receives 403 Forbidden (SUPER_ADMIN succeeds 200)', async () => {
    const superEndpoints = [
      { method: 'GET', url: '/api/admin/admins' },
      { method: 'GET', url: '/api/admin/audit-logs' },
      { method: 'POST', url: '/api/admin/security/pos-pin' },
      { method: 'POST', url: '/api/admin/users/assign-role' },
    ];

    for (const ep of superEndpoints) {
      const adminRes = await fetch(`${baseUrl}${ep.url}`, {
        method: ep.method,
        headers: { Authorization: `Bearer ${regularAdminToken}` },
      });
      assert.equal(adminRes.status, 403, `${ep.method} ${ep.url} must return 403 for regular ADMIN`);

      const superRes = await fetch(`${baseUrl}${ep.url}`, {
        method: ep.method,
        headers: { Authorization: `Bearer ${superAdminToken}` },
      });
      assert.equal(superRes.status, 200, `${ep.method} ${ep.url} must succeed for SUPER_ADMIN`);
    }
  });

  test('Test 6: Spoofed initData, forged headers, and client role flags cannot escalate privileges', async () => {
    const validSuperInit = buildSignedInitData(
      { id: Number(TEST_SUPER_ID), first_name: 'Im', username: 'im_mrkhan_test' },
      TEST_BOT_TOKEN
    );
    const tamperedInit = validSuperInit.replace(TEST_SUPER_ID, TEST_USER_ID);

    const tamperedRes = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: tamperedInit }),
    });
    assert.equal(tamperedRes.status, 401);

    // Forged x-telegram-user-id header without signed initData or admin token must be rejected
    const forgedMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { 'x-telegram-user-id': TEST_SUPER_ID },
    });
    assert.equal(forgedMe.status, 401);

    // Server /api/sync sanitizer must strip super_admin_telegram_id from settings payload
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8');
    assert.ok(serverSrc.includes('super_admin_telegram_id: undefined'));
    assert.ok(serverSrc.includes('super_admin_telegram_username: undefined'));
  });

  test('Test 7: Session persistence across reload (/api/auth/me) & Mini App reopen keeps SUPER_ADMIN intact', async () => {
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: `sahar_admin_token=${superAdminToken}` },
    });
    assert.equal(meRes.status, 200);
    assert.ok(String(meRes.headers.get('cache-control') || '').includes('no-store'));
    const meData = await meRes.json();
    assert.equal(meData.success, true);
    assert.equal(meData.role, 'SUPER_ADMIN');
    assert.equal(meData.adminUser?.role, 'super_admin');

    // Reopen Mini App with fresh signed initData
    const reopenInit = buildSignedInitData(
      { id: Number(TEST_SUPER_ID), first_name: 'Im', username: 'im_mrkhan_test' },
      TEST_BOT_TOKEN
    );
    const reopenRes = await fetch(`${baseUrl}/api/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: reopenInit }),
    });
    assert.equal(reopenRes.status, 200);
    const reopenData = await reopenRes.json();
    assert.equal(reopenData.role, 'super_admin');
    assert.ok(reopenData.adminToken);
  });

  test('Test 8: Frontend has zero hardcoded Super Admin Telegram IDs, uses zero-flash guard, and restores SuperAdminProfile with all 14 pages', () => {
    const srcDir = path.resolve(process.cwd(), 'src');
    const collectFiles = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...collectFiles(full));
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };

    const allSrcFiles = collectFiles(srcDir);
    for (const filePath of allSrcFiles) {
      const content = fs.readFileSync(filePath, 'utf-8');
      assert.equal(
        content.includes('VITE_SUPER_ADMIN_TELEGRAM_ID'),
        false,
        `Frontend file ${filePath} must NOT read VITE_SUPER_ADMIN_TELEGRAM_ID`
      );
      if (TEST_SUPER_ID) {
        assert.equal(
          content.includes(TEST_SUPER_ID),
          false,
          `Source file ${filePath} must NOT contain test Super Admin ID`
        );
      }
    }

    const typesSrc = fs.readFileSync(path.join(srcDir, 'types/index.ts'), 'utf-8');
    assert.ok(typesSrc.includes("export const SUPER_ADMIN_TELEGRAM_ID = ''"));

    const appSrc = fs.readFileSync(path.join(srcDir, 'App.tsx'), 'utf-8');
    const profileSrc = fs.readFileSync(path.join(srcDir, 'screens/ProfileScreen.tsx'), 'utf-8');
    const adminEngineSrc = fs.readFileSync(path.join(srcDir, 'screens/AdminEngineScreen.tsx'), 'utf-8');
    const superProfileSrc = fs.readFileSync(path.join(srcDir, 'components/admin/SuperAdminProfile.tsx'), 'utf-8');

    // Zero-flash guard before rendering CustomerProfile
    assert.ok(appSrc.includes("lifecyclePhase !== 'READY' || !isRoleResolved"));
    assert.ok(appSrc.includes('<SuperAdminProfile'));
    assert.ok(profileSrc.includes('if (!isRoleResolved)'));
    assert.ok(profileSrc.includes('<SuperAdminProfile'));
    assert.ok(adminEngineSrc.includes('<SuperAdminProfile'));

    // Required SuperAdminProfile branding, metadata, Logout, and all 14 pages
    const requiredSuperProfileItems = [
      'Sahar.uz',
      'Created by Im_Mrkhan',
      'SUPER ADMIN',
      'Logout',
      'Dashboard',
      'Admin Engine',
      'Orders',
      'Products',
      'Categories',
      'Inventory',
      'Cash Register',
      'Customers',
      'Delivery',
      'Statistics',
      'Admin Management',
      'Settings',
      'AI Assistant',
      'Security & Access Control',
    ];
    for (const item of requiredSuperProfileItems) {
      assert.ok(superProfileSrc.includes(item), `SuperAdminProfile must include "${item}"`);
    }

    // SuperAdminProfile must NEVER contain customer-only profile widgets
    assert.equal(superProfileSrc.includes('Cashback balansim'), false);
    assert.equal(superProfileSrc.includes('Mening QR kodim'), false);
    assert.equal(superProfileSrc.includes('Mijoz ko‘rinishi'), false);
  });

  test('Test 9: SUPER_ADMIN BottomNav exact 5-tab order (Kassa | Bosh sahifa | Katalog | Savat | Admin Engine) strictly separated from CUSTOMER & ADMIN', () => {
    const bottomNavSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/common/BottomNav.tsx'), 'utf-8');

    // Verify SUPER_ADMIN exact tab sequence: Kassa -> Bosh sahifa -> Katalog -> Savat -> Admin Engine
    const superBlockStart = bottomNavSrc.indexOf('if (isSuperAdminMode)');
    const superBlockEnd = bottomNavSrc.indexOf('} else if (isRegularAdminMode)');
    assert.ok(superBlockStart > 0 && superBlockEnd > superBlockStart);
    const superBlock = bottomNavSrc.slice(superBlockStart, superBlockEnd);

    const kassaIdx = superBlock.indexOf("id: 'pos'");
    const homeIdx = superBlock.indexOf("id: 'home'");
    const katalogIdx = superBlock.indexOf("id: 'categories'");
    const savatIdx = superBlock.indexOf("id: 'cart'");
    const engineIdx = superBlock.indexOf("id: 'admin_engine'");

    assert.ok(kassaIdx > -1 && homeIdx > kassaIdx && katalogIdx > homeIdx && savatIdx > katalogIdx && engineIdx > savatIdx,
      'SUPER_ADMIN BottomNav must strictly follow Kassa | Bosh sahifa | Katalog | Savat | Admin Engine');
    assert.ok(superBlock.includes("label: 'Kassa'"));
    assert.ok(superBlock.includes("label: 'Admin Engine'"));
    assert.equal(superBlock.includes("id: 'favorites'"), false);
    assert.equal(superBlock.includes("id: 'profile'"), false);

    // Verify CUSTOMER BottomNav excludes Kassa and Admin Engine
    const custBlockStart = bottomNavSrc.indexOf('let navItems: BottomNavItem[] = [');
    const custBlock = bottomNavSrc.slice(custBlockStart, superBlockStart);
    assert.ok(custBlock.includes("id: 'home'"));
    assert.ok(custBlock.includes("id: 'catalog'"));
    assert.ok(custBlock.includes("id: 'cart'"));
    assert.ok(custBlock.includes("id: 'favorites'"));
    assert.ok(custBlock.includes("id: 'profile'"));
    assert.equal(custBlock.includes("id: 'pos'"), false);
    assert.equal(custBlock.includes("id: 'admin_engine'"), false);

    // Verify ADMIN/CASHIER scoping block exists
    assert.ok(bottomNavSrc.includes('else if (isRegularAdminMode)'));
    assert.ok(bottomNavSrc.includes('else if (isCashierMode)'));
  });

  test('Test 10: Anti-downgrade protections: StrictMode cancellation, stale guest token handling, POS exit role preservation & direct URL RBAC', () => {
    const appCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf-8');
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8');
    const posSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/UniversalPosScreen.tsx'), 'utf-8');
    const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/AdminEngineScreen.tsx'), 'utf-8');

    // StrictMode unmount sets isCancelled = true
    assert.ok(appCtxSrc.includes('isCancelled = true;'));
    // Post-reload always checks server /api/auth/me before guest bootstrap
    assert.ok(appCtxSrc.includes('ALWAYS verify existing staff token or HttpOnly cookie session BEFORE guest bootstrap'));
    // server.ts resolveUserContext checks initData before customer guest token and prevents cust-web-* shadowing staff
    assert.ok(serverSrc.includes('ALWAYS takes precedence over any leftover browser guest (cust-web-*) session token'));
    assert.ok(serverSrc.includes('if (!(isStaff && isAnonymousGuestToken) && !isMismatchedTelegramRequest)'));
    // POS auth does not downgrade SUPER_ADMIN cookie or localStorage role
    assert.ok(serverSrc.includes('wouldDowngradeCookie'));
    assert.equal(posSrc.includes("localStorage.setItem('sahar_user_role', 'customer')"), false);
    // AdminEngineScreen blocks unauthorized modules with data-testid="access-denied"
    assert.ok(engineSrc.includes('if (!hasAdminModuleAccess(currentModuleDef.id))'));
    assert.ok(engineSrc.includes('data-testid="access-denied"'));
  });

  test('Test 11: Unicode/non-Latin1 Telegram names produce Fetch-safe Base64 initData headers and validate cryptographically', async () => {
    const { telegramService } = await import('../src/services/telegramService');
    const unicodeUser = {
      id: Number(TEST_SUPER_ID),
      first_name: 'O‘ktam 👑',
      last_name: 'A+B',
      username: 'im_mrkhan_test',
      language_code: 'uz',
    };
    const signedRaw = buildSignedInitData(unicodeUser, TEST_BOT_TOKEN);
    // Construct an unencoded non-Latin1 variant as some WebView clients produce when reading decoded tgWebAppData
    const parsedForUnencoded = new URLSearchParams(signedRaw);
    const dataCheckUnencoded = Array.from(parsedForUnencoded.entries())
      .filter(([k]) => k !== 'hash')
      .map(([k, v]) => `${k}=${k === 'user' ? JSON.stringify(unicodeUser) : v}`)
      .join('&') + `&hash=${parsedForUnencoded.get('hash')}`;

    const check = validateTelegramInitData(signedRaw, TEST_BOT_TOKEN);
    assert.equal(check.valid, true);
    assert.equal(String(check.user?.id), TEST_SUPER_ID);
    assert.equal(check.user?.first_name, 'O‘ktam 👑');

    // Non-Latin1 raw string MUST omit raw X-Telegram-Init-Data (to avoid fetch TypeError) and emit X-Telegram-Init-Data-B64
    const unsafeRawHeaders = telegramService.getInitDataHeaders(
      `auth_date=${parsedForUnencoded.get('auth_date')}&user=${JSON.stringify(unicodeUser)}&hash=${parsedForUnencoded.get('hash')}`
    );
    assert.equal(unsafeRawHeaders['X-Telegram-Init-Data'], undefined);
    assert.ok(unsafeRawHeaders['X-Telegram-Init-Data-B64']);
    assert.equal(/^[\x20-\x7E]*$/.test(unsafeRawHeaders['X-Telegram-Init-Data-B64']), true);

    const decodedRoundTrip = Buffer.from(unsafeRawHeaders['X-Telegram-Init-Data-B64'], 'base64').toString('utf8');
    assert.ok(decodedRoundTrip.includes('O‘ktam 👑'));
    void dataCheckUnencoded;

    const safeHeaders = telegramService.getInitDataHeaders(signedRaw);
    assert.equal(safeHeaders['X-Telegram-Init-Data'], signedRaw);
    assert.ok(safeHeaders['X-Telegram-Init-Data-B64']);

    const tgServiceSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/telegramService.ts'), 'utf-8');
    const authServiceSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/authService.ts'), 'utf-8');
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8');
    assert.ok(tgServiceSrc.includes('getInitDataHeaders('));
    assert.ok(tgServiceSrc.includes('X-Telegram-Init-Data-B64'));
    assert.equal(authServiceSrc.includes('sanitizeHeaderValue(telegramService.getTelegramInitData())'), false);
    assert.ok(serverSrc.includes('extractTelegramInitData'));
    assert.ok(serverSrc.includes('x-telegram-init-data-b64'));
  });

  test('Test 12: Stale cust-web-* guest cookie cannot impersonate Telegram user or downgrade SUPER_ADMIN on reload/navigation', () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8');
    const appCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf-8');
    const dbSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/database.ts'), 'utf-8');

    // server.ts blocks mismatched cust-web-* cookie when telegramId is explicitly requested
    assert.ok(serverSrc.includes('isMismatchedTelegramRequest'));
    assert.ok(serverSrc.includes('!isMismatchedTelegramRequest'));

    // AppContext.tsx refuses anonymous cust-web-* fallback downgrade and preserves tgWebAppData hash across navigation
    assert.ok(appCtxSrc.includes('returnedIsAnonymousGuest'));
    assert.ok(appCtxSrc.includes('meIsAnonymousGuest'));
    assert.ok(appCtxSrc.includes('preserveTelegramHash(window.location.hash)'));
    assert.equal(preserveTelegramHash('#tgWebAppData=a%2Bb'), '#tgWebAppData=a%2Bb');
    assert.equal(preserveTelegramHash('#unrelated'), '');

    // database.ts stops retaining stale super_admin on non-matching accounts when env ID/username is configured
    assert.ok(dbSrc.includes('matchesAuthoritativeSuper'));
    assert.ok(dbSrc.includes('hasServerSuperConfig'));
  });

  test('Test 13: validateTelegramInitData validates Telegram v8+ signature field, literal + characters, and returns safe reasonCode telemetry', () => {
    const userObj = {
      id: Number(TEST_SUPER_ID),
      first_name: 'Im',
      last_name: 'Mrkhan',
      username: 'im_mrkhan_test',
      language_code: 'uz',
    };
    const authDate = Math.floor(Date.now() / 1000);
    const sigValue = 'AbCdEf+GhIjKl/MnOpQr==';
    const rawPairs: Array<[string, string]> = [
      ['auth_date', String(authDate)],
      ['query_id', 'AAHdF6IQAAAAAN0XohDhrOrc'],
      ['signature', sigValue],
      ['user', JSON.stringify(userObj)],
    ];
    rawPairs.sort(([a], [b]) => a.localeCompare(b));
    const dataCheckString = rawPairs.map(([k, v]) => `${k}=${v}`).join('\n');
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(TEST_BOT_TOKEN).digest();
    const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    // Standard URLSearchParams encoding (%2B)
    const encoded = new URLSearchParams([...rawPairs, ['hash', hash]]).toString();
    const resEncoded = validateTelegramInitData(encoded, TEST_BOT_TOKEN);
    assert.equal(resEncoded.valid, true);
    assert.equal(resEncoded.reasonCode, 'ok');
    assert.equal(String(resEncoded.user?.id), TEST_SUPER_ID);

    // Pre-decoded literal '+' (as produced when URL parser converts %2B -> + before reaching backend)
    const withLiteralPlus = `auth_date=${authDate}&query_id=AAHdF6IQAAAAAN0XohDhrOrc&signature=${sigValue}&user=${encodeURIComponent(JSON.stringify(userObj))}&hash=${hash}`;
    const resPlus = validateTelegramInitData(withLiteralPlus, TEST_BOT_TOKEN);
    assert.equal(resPlus.valid, true);
    assert.equal(resPlus.reasonCode, 'ok');
    assert.ok(resPlus.paramKeys?.includes('signature'));

    // Invalid signature emits reasonCode='hmac_mismatch'
    const badHashRes = validateTelegramInitData(encoded.replace(hash, '0'.repeat(64)), TEST_BOT_TOKEN);
    assert.equal(badHashRes.valid, false);
    assert.equal(badHashRes.reasonCode, 'hmac_mismatch');

    // Empty / missing hash emits safe reasonCode
    assert.equal(validateTelegramInitData('', TEST_BOT_TOKEN).reasonCode, 'empty_init_data');
    assert.equal(validateTelegramInitData('user=%7B%22id%22%3A1%7D', TEST_BOT_TOKEN).reasonCode, 'missing_hash');
  });

  test('Test 14: Server live initData username resolution and safe 401 diagnostics', () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8');
    // UserContext stores verified live telegramUsername and passes it to /api/auth/me super admin check
    assert.ok(serverSrc.includes('telegramUsername?: string'));
    assert.ok(serverSrc.includes('ctx.telegramUsername || customer.username'));
    // /api/auth/telegram logs non-secret reason/keys diagnostics on HMAC rejection
    assert.ok(serverSrc.includes('reason: validation.reasonCode'));
    assert.ok(serverSrc.includes('hasBotToken: Boolean(botToken)'));
    // /api/admin/quick-access/admins dynamically calls getAuthoritativeSuperAdminTelegramId()
    assert.equal(serverSrc.includes('TELEGRAM_SUPER_ADMIN_ID'), false);
  });

  test('Test 15: Frontend zero-poisoning fallback, tgWebAppData literal + extraction, late WebApp polling, and AdminEngine hash preservation', () => {
    const indexHtmlSrc = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
    const tgServiceSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/telegramService.ts'), 'utf-8');
    const appCtxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf-8');
    const authServiceSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/authService.ts'), 'utf-8');
    const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/AdminEngineScreen.tsx'), 'utf-8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');

    // index.html & telegramService.ts use extractParamExact (never corrupting %2B/+ via URLSearchParams) and index.html shell has no Customer nav
    assert.ok(indexHtmlSrc.includes('function extractParamExact'));
    assert.equal(indexHtmlSrc.includes('Bosh sahifa'), false);
    assert.ok(tgServiceSrc.includes('const extractParamExact'));

    // AppContext.tsx polls for late WebApp initData, retries auth once, and uses non-persisting fallback (persist=false)
    assert.ok(appCtxSrc.includes('Wait briefly for late Telegram WebApp initData injection'));
    assert.ok(appCtxSrc.includes("setUserRole('customer', false)"));
    assert.ok(appCtxSrc.includes('!res.success || !res.role || returnedIsAnonymousGuest'));

    // authService.authenticateWithTelegram failure object does not assert role: 'customer'
    const authFailIdx = authServiceSrc.indexOf("error: 'Telegram authentication failed'");
    assert.ok(authFailIdx > -1);
    const failSnippet = authServiceSrc.slice(Math.max(0, authFailIdx - 180), authFailIdx + 50);
    assert.equal(failSnippet.includes("role: 'customer'"), false);

    // AdminEngineScreen.tsx and App.tsx preserve window.location.hash when containing tgWebAppData
    assert.ok(engineSrc.includes("navigate('admin_engine', { module: cleanKey })"));
    assert.ok(appCtxSrc.includes('preserveTelegramHash(window.location.hash)'));
    assert.doesNotMatch(engineSrc, /window\.history\.(pushState|replaceState)/);
    assert.ok(appSrc.includes("window.location.hash.includes('tgWebAppData')"));
  });
});



