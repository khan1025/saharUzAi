import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  SsrfBlockedError,
  createPinnedLookup,
  isProhibitedIp,
  normalizeConnectedIp,
  resolveAndValidateOutboundTarget,
  ssrfSafeFetch,
  verifyConnectedSocketAddress,
} from '../src/lib/urlGuard.js';
import { AnthropicAdapter } from '../src/services/providers/adapters/anthropicAdapter.js';
import { CustomHttpAdapter } from '../src/services/providers/adapters/customHttpAdapter.js';
import { CustomOpenAiAdapter } from '../src/services/providers/adapters/customOpenAiAdapter.js';
import { DeepSeekAdapter } from '../src/services/providers/adapters/deepseekAdapter.js';
import { GroqAdapter } from '../src/services/providers/adapters/groqAdapter.js';
import { OpenAiAdapter } from '../src/services/providers/adapters/openaiAdapter.js';
import { OpenRouterAdapter } from '../src/services/providers/adapters/openrouterAdapter.js';

function createEphemeralTestTlsCert(hostname: string) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sahar-ai-ssrf-tls-'));
  const caKey = path.join(tmpDir, 'ca.key');
  const caCert = path.join(tmpDir, 'ca.crt');
  const srvKey = path.join(tmpDir, 'srv.key');
  const srvCsr = path.join(tmpDir, 'srv.csr');
  const srvCert = path.join(tmpDir, 'srv.crt');
  const extFile = path.join(tmpDir, 'srv.ext');

  try {
    execFileSync('openssl', ['genrsa', '-out', caKey, '2048'], { stdio: 'ignore' });
    execFileSync(
      'openssl',
      ['req', '-x509', '-new', '-nodes', '-key', caKey, '-sha256', '-days', '1', '-subj', '/CN=SAHAR-AI-Test-CA', '-out', caCert],
      { stdio: 'ignore' }
    );
    execFileSync('openssl', ['genrsa', '-out', srvKey, '2048'], { stdio: 'ignore' });
    execFileSync(
      'openssl',
      ['req', '-new', '-key', srvKey, '-subj', `/CN=${hostname}`, '-out', srvCsr],
      { stdio: 'ignore' }
    );
    fs.writeFileSync(
      extFile,
      `basicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:${hostname}\n`
    );
    execFileSync(
      'openssl',
      [
        'x509',
        '-req',
        '-in',
        srvCsr,
        '-CA',
        caCert,
        '-CAkey',
        caKey,
        '-CAcreateserial',
        '-out',
        srvCert,
        '-days',
        '1',
        '-sha256',
        '-extfile',
        extFile,
      ],
      { stdio: 'ignore' }
    );

    return {
      ca: fs.readFileSync(caCert),
      key: fs.readFileSync(srvKey),
      cert: fs.readFileSync(srvCert),
      cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
    };
  } catch (err) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
}

test('isProhibitedIp rejects all prohibited IPv4, IPv6, IPv4-mapped IPv6, and NAT64 addresses', () => {
  const blockedIps = [
    // IPv4
    '0.0.0.0',
    '0.10.20.30',
    '10.0.0.1',
    '100.64.0.1',
    '100.127.255.254',
    '127.0.0.1',
    '127.255.255.254',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.0.0.1',
    '192.0.2.1',
    '192.88.99.1',
    '192.168.1.10',
    '198.18.0.1',
    '198.19.255.255',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '239.255.255.255',
    '240.0.0.1',
    '255.255.255.255',
    // IPv6
    '::',
    '::1',
    '0:0:0:0:0:0:0:1',
    '::127.0.0.1',
    '::93.184.216.34',
    'fc00::1',
    'fd12:3456:789a::1',
    'fe80::1',
    'fe80::1%eth0',
    'fec0::1',
    'ff02::1',
    '100::1',
    '2001::1',
    '2001:2::1',
    '2001:db8::1',
    '2002:7f00:0001::',
    // IPv4-mapped IPv6
    '::ffff:127.0.0.1',
    '::ffff:93.184.216.34',
    '0:0:0:0:0:ffff:7f00:0001',
    '0000:0000:0000:0000:0000:FFFF:0a00:0001',
    // NAT64
    '64:ff9b::169.254.169.254',
    '64:ff9b::7f00:1',
    '0064:ff9b::a9fe:a9fe',
    '64:ff9b:1::1',
    // Malformed
    'not-an-ip',
  ];

  for (const ip of blockedIps) {
    assert.equal(isProhibitedIp(ip), true, `Expected IP to be blocked: ${ip}`);
  }

  const allowedIps = ['93.184.216.34', '1.1.1.1', '8.8.8.8', '2606:2800:220:1:248:1893:25c8:1946'];
  for (const ip of allowedIps) {
    assert.equal(isProhibitedIp(ip), false, `Expected public IP to be allowed: ${ip}`);
  }
});

test('createPinnedLookup and verifyConnectedSocketAddress prevent DNS rebinding between validation and connect', async () => {
  let lookupCalls = 0;
  const rebindingLookup = async () => {
    lookupCalls++;
    return lookupCalls === 1
      ? [{ address: '93.184.216.34', family: 4 }]
      : [{ address: '127.0.0.1', family: 4 }];
  };

  // Validate once — DNS resolver returns public IP on call #1, private IP on call #2+
  const target = await resolveAndValidateOutboundTarget('https://rebind.example.test/api', {
    isProduction: true,
    lookupImpl: rebindingLookup,
  });
  assert.equal(lookupCalls, 1);
  assert.deepEqual(target.addresses, [{ address: '93.184.216.34', family: 4 }]);

  // Pinned lookup MUST return only call #1 IP and NEVER call rebindingLookup again
  const pinnedLookup = createPinnedLookup(target.addresses);
  const singleResult = await new Promise<{ address: string; family: number }>((resolve, reject) => {
    pinnedLookup('rebind.example.test', { family: 0 }, (err, address, family) => {
      if (err) reject(err);
      else resolve({ address: String(address), family: Number(family) });
    });
  });
  assert.deepEqual(singleResult, { address: '93.184.216.34', family: 4 });
  assert.equal(lookupCalls, 1, 'Pinned lookup must never invoke DNS a second time');

  const allResult = await new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
    pinnedLookup('rebind.example.test', { all: true }, (err, addrs) => {
      if (err) reject(err);
      else resolve(addrs as unknown as Array<{ address: string; family: number }>);
    });
  });
  assert.deepEqual(allResult, [{ address: '93.184.216.34', family: 4 }]);

  // Family mismatch fails closed
  await assert.rejects(
    () =>
      new Promise<void>((resolve, reject) => {
        pinnedLookup('rebind.example.test', { family: 6 }, (err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
    SsrfBlockedError
  );

  // Post-connect verification accepts exact IP and dual-stack ::ffff:<validated-v4>
  assert.doesNotThrow(() => verifyConnectedSocketAddress('93.184.216.34', target.addresses, false));
  assert.doesNotThrow(() => verifyConnectedSocketAddress('::ffff:93.184.216.34', target.addresses, false));
  assert.equal(normalizeConnectedIp('::ffff:93.184.216.34'), '93.184.216.34');

  // Post-connect verification blocks mismatched IP (even if public) and prohibited IPs
  assert.throws(
    () => verifyConnectedSocketAddress('127.0.0.1', target.addresses, false),
    SsrfBlockedError
  );
  assert.throws(
    () => verifyConnectedSocketAddress('::ffff:127.0.0.1', target.addresses, false),
    SsrfBlockedError
  );
  assert.throws(
    () => verifyConnectedSocketAddress('1.1.1.1', target.addresses, false),
    SsrfBlockedError
  );
  assert.throws(
    () => verifyConnectedSocketAddress(undefined, target.addresses, false),
    SsrfBlockedError
  );
});

test('ssrfSafeFetch resolves and pins real TLS sockets, preserves SNI & Host header, and enforces hostname verification', async () => {
  const tlsBundle = createEphemeralTestTlsCert('pinned.example.test');
  const observedSni: string[] = [];
  const observedHosts: string[] = [];

  const server = https.createServer(
    {
      key: tlsBundle.key,
      cert: tlsBundle.cert,
      SNICallback: (servername, cb) => {
        observedSni.push(servername);
        cb(null, undefined);
      },
    },
    (req, res) => {
      observedHosts.push(String(req.headers.host ?? ''));
      if (req.url === '/ok') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (req.url === '/sse') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write('data: chunk-1\n\n');
        setTimeout(() => {
          res.end('data: chunk-2\n\n');
        }, 15);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    }
  );

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    // 1. Strict SSRF policy blocks loopback before any socket opens
    await assert.rejects(
      () =>
        ssrfSafeFetch(
          `https://pinned.example.test:${port}/ok`,
          { method: 'GET' },
          {
            isProduction: true,
            allowPrivate: false,
            tlsCa: tlsBundle.ca,
            lookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
          }
        ),
      SsrfBlockedError
    );
    assert.equal(observedHosts.length, 0);

    // 2. Pinned DNS returns 127.0.0.1 on call #1, would rebind to 169.254.169.254 on call #2
    let dnsCalls = 0;
    const res = await ssrfSafeFetch(
      `https://pinned.example.test:${port}/ok`,
      { method: 'GET' },
      {
        isProduction: true,
        allowPrivate: true,
        tlsCa: tlsBundle.ca,
        lookupImpl: async () => {
          dnsCalls++;
          return [{ address: dnsCalls === 1 ? '127.0.0.1' : '169.254.169.254', family: 4 }];
        },
      }
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(dnsCalls, 1, 'DNS must be resolved exactly once per request hop');
    assert.equal(observedSni[0], 'pinned.example.test', 'TLS SNI must preserve original hostname');
    assert.equal(observedHosts[0], `pinned.example.test:${port}`, 'HTTP Host header must preserve hostname:port');

    // 3. Streaming SSE response works over pinned TLS socket
    const sseRes = await ssrfSafeFetch(
      `https://pinned.example.test:${port}/sse`,
      { method: 'GET' },
      {
        isProduction: true,
        allowPrivate: true,
        tlsCa: tlsBundle.ca,
        lookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
      }
    );
    assert.equal(sseRes.status, 200);
    const sseText = await sseRes.text();
    assert.ok(sseText.includes('chunk-1'));
    assert.ok(sseText.includes('chunk-2'));

    // 4. Wrong hostname pinned to the SAME valid TLS server MUST fail certificate hostname verification
    await assert.rejects(
      () =>
        ssrfSafeFetch(
          `https://wrong-host.example.test:${port}/ok`,
          { method: 'GET' },
          {
            isProduction: true,
            allowPrivate: true,
            tlsCa: tlsBundle.ca,
            lookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
          }
        ),
      /ERR_TLS_CERT_ALTNAME_INVALID|Hostname\/IP does not match|altnames/i
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    tlsBundle.cleanup();
  }
});

test('ssrfSafeFetch re-validates every redirect hop, handles 303 POST->GET, and blocks rebinding/prohibited hops', async () => {
  const seenMethods: string[] = [];
  const server = http.createServer((req, res) => {
    seenMethods.push(`${req.method} ${req.url}`);
    if (req.url === '/redirect-same-origin') {
      res.writeHead(303, { Location: '/final' });
      res.end();
      return;
    }
    if (req.url === '/redirect-rebind') {
      res.writeHead(302, { Location: '/rebound' });
      res.end();
      return;
    }
    if (req.url === '/redirect-prohibited') {
      res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data' });
      res.end();
      return;
    }
    if (req.url === '/final') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ arrived: true }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  try {
    // Same-origin 303 converts POST -> GET and pins both hops independently
    let calls = 0;
    const okRes = await ssrfSafeFetch(
      `http://redir.example.test:${port}/redirect-same-origin`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"a":1}' },
      {
        allowPrivate: true,
        lookupImpl: async () => {
          calls++;
          return [{ address: '127.0.0.1', family: 4 }];
        },
      }
    );
    assert.equal(okRes.status, 200);
    assert.deepEqual(await okRes.json(), { arrived: true });
    assert.equal(calls, 2);
    assert.deepEqual(seenMethods, [`POST /redirect-same-origin`, `GET /final`]);

    // Redirect to explicit prohibited metadata address rejected even with allowPrivate:false DNS mocking
    await assert.rejects(
      () =>
        ssrfSafeFetch(
          `http://redir.example.test:${port}/redirect-prohibited`,
          { method: 'GET' },
          {
            allowPrivate: false,
            lookupImpl: async () => [{ address: '93.184.216.34', family: 4 }],
            fetchImpl: async () =>
              new Response(null, {
                status: 302,
                headers: { Location: 'http://169.254.169.254/latest/meta-data' },
              }),
          }
        ),
      SsrfBlockedError
    );

    // Public-to-private DNS rebinding on hop 2 rejected before connecting
    let rebindHop = 0;
    await assert.rejects(
      () =>
        ssrfSafeFetch(
          'https://pub.example.test/start',
          { method: 'GET' },
          {
            isProduction: true,
            allowPrivate: false,
            lookupImpl: async () => {
              rebindHop++;
              return rebindHop === 1
                ? [{ address: '93.184.216.34', family: 4 }]
                : [{ address: '10.0.0.5', family: 4 }];
            },
            fetchImpl: async () =>
              new Response(null, {
                status: 302,
                headers: { Location: 'https://pub.example.test/next' },
              }),
          }
        ),
      SsrfBlockedError
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('ssrfSafeFetch handles connection failure and AbortSignal timeouts cleanly', async () => {
  // Allocate and immediately close a local port to get a guaranteed refused port
  const probe = http.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const deadPort = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));

  await assert.rejects(
    () =>
      ssrfSafeFetch(
        `http://dead.example.test:${deadPort}/`,
        { method: 'GET' },
        {
          allowPrivate: true,
          lookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
        }
      ),
    /ECONNREFUSED|connect/i
  );

  // Slow server aborts cleanly on timeout without hanging
  const activeResponses: http.ServerResponse[] = [];
  const slowServer = http.createServer((_req, res) => {
    activeResponses.push(res);
    res.writeHead(200);
    // intentionally delay response body
  });
  await new Promise<void>((resolve) => slowServer.listen(0, '127.0.0.1', resolve));
  const slowPort = (slowServer.address() as AddressInfo).port;

  try {
    await assert.rejects(
      () =>
        ssrfSafeFetch(
          `http://slow.example.test:${slowPort}/`,
          { method: 'GET', signal: AbortSignal.timeout(80) },
          {
            allowPrivate: true,
            lookupImpl: async () => [{ address: '127.0.0.1', family: 4 }],
          }
        ),
      /abort|timeout/i
    );
  } finally {
    for (const r of activeResponses) r.destroy();
    await new Promise<void>((resolve) => slowServer.close(() => resolve()));
  }
});

test('All HTTP-based provider adapters enforce SSRF checks on prohibited URLs', async () => {
  const blockedUrls = [
    'http://127.0.0.1:8080',
    'https://169.254.169.254',
    'https://[::ffff:127.0.0.1]',
    'https://[64:ff9b::169.254.169.254]',
    'http://api.example.com', // HTTP blocked in production
  ];

  const adapters = [
    { name: 'custom_openai', create: () => new CustomOpenAiAdapter() },
    { name: 'custom_http', create: () => new CustomHttpAdapter() },
    { name: 'anthropic', create: () => new AnthropicAdapter() },
    { name: 'openai', create: () => new OpenAiAdapter() },
    { name: 'deepseek', create: () => new DeepSeekAdapter() },
    { name: 'groq', create: () => new GroqAdapter() },
    { name: 'openrouter', create: () => new OpenRouterAdapter() },
  ];

  for (const entry of adapters) {
    for (const badUrl of blockedUrls) {
      const adapter = entry.create();
      if (entry.name === 'custom_openai' || entry.name === 'custom_http' || entry.name === 'anthropic') {
        assert.throws(
          () =>
            adapter.init({
              slug: entry.name,
              displayName: entry.name,
              adapterType: adapter.adapterType,
              apiKey: 'test-only-key',
              baseUrl: badUrl,
              timeoutMs: 1000,
              allowPrivateUrls: false,
              isProduction: true,
            }),
          SsrfBlockedError,
          `${entry.name}.init must reject ${badUrl}`
        );
      } else {
        // Built-in OpenAI-compatible adapters reject bad custom baseUrl on outbound call via safeFetch
        adapter.init({
          slug: entry.name,
          displayName: entry.name,
          adapterType: adapter.adapterType,
          apiKey: 'test-only-key',
          baseUrl: badUrl,
          timeoutMs: 1000,
          allowPrivateUrls: false,
          isProduction: true,
        });
        await assert.rejects(
          () => adapter.discoverModels(),
          /SSRF|rejected|HTTPS is required/i,
          `${entry.name}.discoverModels must reject ${badUrl}`
        );
      }
    }
  }
});
