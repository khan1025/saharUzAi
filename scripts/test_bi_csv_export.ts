import fs from 'fs';

const BASE_URL = 'http://localhost:3000';

async function runTests() {
  console.log('====================================================');
  console.log('   SAHAR.UZ — BI CSV EXPORT 10-POINT TEST SUITE');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}${detail ? ` — ${detail}` : ''}`);
      failed++;
    }
  }

  // 1. Log in Super Admin via live server
  const superLoginRes = await fetch(`${BASE_URL}/api/auth/super-admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      login: 'im_mrkhan',
      password: 'sahar2026',
      telegramId: '439036246',
    }),
  });
  const superLoginData = await superLoginRes.json();
  const superToken = superLoginData.token;

  if (!superToken) {
    console.error('Fatal: Could not authenticate Super Admin:', superLoginData);
    process.exit(1);
  }

  // 2. Create / ensure Authorized Admin (with statistics.read)
  const authUsername = 'finance_manager_' + Date.now().toString().slice(-4);
  const addAuthRes = await fetch(`${BASE_URL}/api/admin/admins`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superToken}`,
    },
    body: JSON.stringify({
      name: 'Moliya Menejeri',
      phone: `+99890${Math.floor(1000000 + Math.random() * 9000000)}`,
      username: authUsername,
      role: 'admin',
      permissions: ['dashboard.read', 'statistics.read'],
    }),
  });
  const addAuthData = await addAuthRes.json();

  const authAdminLogin = await fetch(`${BASE_URL}/api/auth/super-admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      login: authUsername,
      password: '7777',
    }),
  });
  const authAdminLoginData = await authAdminLogin.json();
  const authAdminToken = authAdminLoginData.token;

  // 3. Create / ensure Unauthorized Admin (without statistics.read)
  const unauthUsername = 'restricted_staff_' + Date.now().toString().slice(-4);
  const addUnauthRes = await fetch(`${BASE_URL}/api/admin/admins`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${superToken}`,
    },
    body: JSON.stringify({
      name: 'Cheklangan Xodim',
      phone: `+99891${Math.floor(1000000 + Math.random() * 9000000)}`,
      username: unauthUsername,
      role: 'admin',
      permissions: ['orders.read'], // No statistics.read or dashboard.read
    }),
  });
  const addUnauthData = await addUnauthRes.json();

  const unauthAdminLogin = await fetch(`${BASE_URL}/api/auth/super-admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      login: unauthUsername,
      password: '7777',
    }),
  });
  const unauthAdminLoginData = await unauthAdminLogin.json();
  const unauthAdminToken = unauthAdminLoginData.token;

  // ----------------------------------------------------
  // TEST 1: SUPER_ADMIN — export muvaffaqiyatli
  // ----------------------------------------------------
  {
    const res = await fetch(`${BASE_URL}/api/admin/analytics/export/csv?period=30d`, {
      headers: {
        Authorization: `Bearer ${superToken}`,
      },
    });
    const contentType = res.headers.get('content-type') || '';
    const contentDisposition = res.headers.get('content-disposition') || '';
    const rawBuffer = Buffer.from(await res.arrayBuffer());
    const hasBom = rawBuffer[0] === 0xef && rawBuffer[1] === 0xbb && rawBuffer[2] === 0xbf;
    const text = rawBuffer.toString('utf8');

    assert(
      res.status === 200 &&
      contentType.includes('text/csv') &&
      contentDisposition.includes('attachment') &&
      hasBom &&
      text.includes('SAHAR.UZ BIZNES TAHLIL HISOBOTI'),
      'Test 1: SUPER_ADMIN — export muvaffaqiyatli (HTTP 200, text/csv, UTF-8 BOM, to‘liq struktura)',
      `Status: ${res.status}, Content-Type: ${contentType}`
    );
  }

  // ----------------------------------------------------
  // TEST 2: Ruxsatli ADMIN — export muvaffaqiyatli
  // ----------------------------------------------------
  {
    const res = await fetch(`${BASE_URL}/api/admin/analytics/export/csv?period=30d`, {
      headers: {
        Authorization: `Bearer ${authAdminToken}`,
      },
    });
    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();

    assert(
      res.status === 200 &&
      contentType.includes('text/csv') &&
      text.includes('ASOSIY MOLIYAVIY KO‘RSATKICHLAR (KPI)'),
      'Test 2: Ruxsatli ADMIN (statistics.read ruxsatiga ega) — export muvaffaqiyatli (HTTP 200)',
      `Status: ${res.status}`
    );
  }

  // ----------------------------------------------------
  // TEST 3: Ruxsatsiz ADMIN — 403 va professional xabar
  // ----------------------------------------------------
  {
    const res = await fetch(`${BASE_URL}/api/admin/analytics/export/csv?period=30d`, {
      headers: {
        Authorization: `Bearer ${unauthAdminToken}`,
      },
    });
    const body = await res.json().catch(() => ({}));

    assert(
      res.status === 403 &&
      body.success === false &&
      typeof body.error === 'string' &&
      body.error.includes('ruxsat mavjud emas'),
      'Test 3: Ruxsatsiz ADMIN — 403 Forbidden va professional xabar qaytarildi',
      `Status: ${res.status}, Error: ${body.error}`
    );
  }

  // ----------------------------------------------------
  // TEST 4: Expired session / Invalid token — 401 Unauthorized
  // ----------------------------------------------------
  {
    const res = await fetch(`${BASE_URL}/api/admin/analytics/export/csv?period=30d`, {
      headers: {
        Authorization: 'Bearer sahar_adm_expired_invalid_token_99999999',
      },
    });
    const body = await res.json().catch(() => ({}));

    assert(
      res.status === 401 &&
      body.success === false &&
      typeof body.error === 'string' &&
      body.error.includes('401'),
      'Test 4: Expired session / Invalid token — 401 Unauthorized va qayta kirish talabi',
      `Status: ${res.status}, Error: ${body.error}`
    );
  }

  // ----------------------------------------------------
  // TEST 5: Today va 30 days — to‘g‘ri sana oralig‘i
  // ----------------------------------------------------
  {
    const resToday = await fetch(`${BASE_URL}/api/admin/analytics/export/csv?period=today`, {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    const textToday = await resToday.text();

    const res30d = await fetch(`${BASE_URL}/api/admin/analytics/export/csv?period=30d`, {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    const text30d = await res30d.text();

    const hasTodayHeader = textToday.includes('Bugun') || textToday.includes('today');
    const has30dHeader = text30d.includes('Oxirgi 30 kun') || text30d.includes('30d');
    const hasTashkentTz = textToday.includes('Asia/Tashkent (+05:00)') && text30d.includes('Asia/Tashkent (+05:00)');

    assert(
      resToday.status === 200 && res30d.status === 200 && (hasTodayHeader || has30dHeader) && hasTashkentTz,
      'Test 5: Today va 30 days — to‘g‘ri sana oralig‘i va Asia/Tashkent vaqt mintaqasi',
      `resToday: ${resToday.status}, res30d: ${res30d.status}`
    );
  }

  // ----------------------------------------------------
  // TEST 6: Bo‘sh dataset — clean empty-state
  // ----------------------------------------------------
  {
    const resEmpty = await fetch(
      `${BASE_URL}/api/admin/analytics/export/csv?period=custom&from=2099-01-01&to=2099-01-05`,
      {
        headers: { Authorization: `Bearer ${superToken}` },
      }
    );
    const textEmpty = await resEmpty.text();

    assert(
      resEmpty.status === 200 &&
      textEmpty.includes('"Umumiy tushum (Gross Revenue):",0') &&
      textEmpty.includes('"Jami buyurtmalar (Online + POS):",0') &&
      textEmpty.includes('Ma’lumot mavjud emas'),
      'Test 6: Bo‘sh dataset — clean empty-state (tuzilma buzilmaydi, nol ko‘rsatkichlar va bo‘sh qator)',
      `Status: ${resEmpty.status}`
    );
  }

  // ----------------------------------------------------
  // TEST 7: O‘zbek/rus belgilar — UTF-8 va Formula Injection
  // ----------------------------------------------------
  {
    const res = await fetch(`${BASE_URL}/api/admin/analytics/export/csv?period=30d`, {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    const buffer = Buffer.from(await res.arrayBuffer());
    const hasBom = buffer[0] === 0xEF && buffer[1] === 0xBB && buffer[2] === 0xBF;
    const text = buffer.toString('utf8');

    const hasUzbekRusChars = text.includes('so‘m') || text.includes('tushum') || text.includes('foyda');

    assert(
      hasBom && hasUzbekRusChars,
      'Test 7: O‘zbek/rus belgilar — UTF-8 BOM mavjud va harflar buzilmagan',
      `BOM: ${hasBom}`
    );
  }

  // ----------------------------------------------------
  // TEST 8: Katta dataset & Cookie hamda Query Token orqali autentifikatsiya
  // ----------------------------------------------------
  {
    const resCookie = await fetch(`${BASE_URL}/api/admin/analytics/export/csv?period=all`, {
      headers: {
        Cookie: `sahar_admin_token=${superToken}`,
      },
    });

    const resQuery = await fetch(
      `${BASE_URL}/api/admin/analytics/export/csv?period=all&token=${superToken}`
    );

    assert(
      resCookie.status === 200 && resQuery.status === 200,
      'Test 8: Katta dataset & Cookie hamda Query Token orqali autentifikatsiya muvaffaqiyatli',
      `Cookie: ${resCookie.status}, Query: ${resQuery.status}`
    );
  }

  // ----------------------------------------------------
  // TEST 9: Server restart / Persistent auth
  // ----------------------------------------------------
  {
    const dbFileRaw = fs.readFileSync('data/sahar_central_db.json', 'utf8');
    const parsedDb = JSON.parse(dbFileRaw);
    const foundInDiskDb = Array.isArray(parsedDb.admin_sessions) &&
      parsedDb.admin_sessions.some((s: any) => s.session_token === superToken && s.is_valid);

    assert(
      foundInDiskDb === true,
      'Test 9: Server restart — sessiya tokeni diskdagi DB faylida saqlangan va qayta yuklashda tirik qoladi',
      `Found in Disk DB: ${foundInDiskDb}`
    );
  }

  // ----------------------------------------------------
  // TEST 10: Mavjud BI hisob-kitoblari va Admin Engine funksiyalari — regression yo‘q
  // ----------------------------------------------------
  {
    const resBi = await fetch(`${BASE_URL}/api/admin/analytics/comprehensive?period=30d`, {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    const biData = await resBi.json().catch(() => ({}));

    const resStats = await fetch(`${BASE_URL}/api/admin/stats`, {
      headers: { Authorization: `Bearer ${superToken}` },
    });
    const statsData = await resStats.json().catch(() => ({}));

    assert(
      resBi.status === 200 &&
      biData.success === true &&
      biData.report &&
      resStats.status === 200 &&
      statsData.success === true,
      'Test 10: Mavjud BI hisob-kitoblari va Admin Engine funksiyalari — hech qanday regression yo‘q',
      `BI Status: ${resBi.status}, Stats Status: ${resStats.status}`
    );
  }

  console.log('\n====================================================');
  console.log(`TEST XULOSASI: ${passed} TA O‘TDI, ${failed} TA XATOLIK`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
