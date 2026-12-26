import type { LookupAddress } from 'node:dns';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { AppError } from './errors.js';

export class SsrfBlockedError extends AppError {
  constructor(reason: string) {
    super(400, 'SSRF_BLOCKED', `Endpoint URL rejected by SSRF policy: ${reason}`);
  }
}

export interface DnsRecord {
  address: string;
  family: 4 | 6;
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '::',
  '::1',
]);

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums as [number, number, number, number];
}

function isProhibitedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip);
  if (!octets) return true;
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8 unspecified / "this network"
  if (a === 10) return true; // 10.0.0.0/8 RFC 1918 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC 1918 private
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 88 && c === 99) return true; // 192.88.99.0/24 deprecated 6to4 relay
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC 1918 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast
  return false;
}

/**
 * Expands any valid IPv6 literal (including compressed `::` and dotted-quad IPv4
 * tails such as `::ffff:127.0.0.1` or `64:ff9b::169.254.169.254`) into 8 numeric
 * 16-bit words so prefix checks cannot be bypassed by alternate text encodings.
 */
function expandIpv6ToWords(rawIp: string): number[] | null {
  const ip = rawIp.toLowerCase().split('%')[0] ?? '';
  if (!ip) return null;

  let working = ip;
  const lastColon = working.lastIndexOf(':');
  if (lastColon !== -1 && working.slice(lastColon + 1).includes('.')) {
    const octets = parseIpv4Octets(working.slice(lastColon + 1));
    if (!octets) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    working = `${working.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonParts = working.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseGroup = (part: string): number[] | null => {
    if (!part) return [];
    const tokens = part.split(':');
    const out: number[] = [];
    for (const tok of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
      out.push(parseInt(tok, 16));
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const words = parseGroup(doubleColonParts[0] ?? '');
    return words && words.length === 8 ? words : null;
  }

  const left = parseGroup(doubleColonParts[0] ?? '');
  const right = parseGroup(doubleColonParts[1] ?? '');
  if (!left || !right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isProhibitedIpv6(ip: string): boolean {
  const words = expandIpv6ToWords(ip);
  if (!words) return true; // Fail closed on unparseable addresses

  const [w0, w1, w2, w3, w4, w5, w6, w7] = words as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];

  // Unspecified ::/128 or loopback ::1/128
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0 && w6 === 0) {
    if (w7 === 0 || w7 === 1) return true;
  }
  // Deprecated IPv4-compatible IPv6 ::/96
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) return true;
  // IPv4-mapped IPv6 ::ffff:0:0/96 (always reject for outbound targets)
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0xffff) return true;
  // NAT64 well-known prefix 64:ff9b::/96 (reject embedded prohibited or arbitrary NAT64)
  if (w0 === 0x0064 && w1 === 0xff9b && w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) return true;
  // NAT64 local-use prefix 64:ff9b:1::/48
  if (w0 === 0x0064 && w1 === 0xff9b && w2 === 0x0001) return true;
  // Discard-only 100::/64
  if (w0 === 0x0100 && w1 === 0 && w2 === 0 && w3 === 0) return true;
  // Teredo 2001::/32
  if (w0 === 0x2001 && w1 === 0x0000) return true;
  // Benchmarking 2001:2::/48
  if (w0 === 0x2001 && w1 === 0x0002 && w2 === 0x0000) return true;
  // Documentation 2001:db8::/32
  if (w0 === 0x2001 && w1 === 0x0db8) return true;
  // 6to4 2002::/16 (embeds IPv4 in w1/w2)
  if (w0 === 0x2002) return true;
  // Unique local fc00::/7
  if ((w0 & 0xfe00) === 0xfc00) return true;
  // Link-local fe80::/10
  if ((w0 & 0xffc0) === 0xfe80) return true;
  // Deprecated site-local fec0::/10
  if ((w0 & 0xffc0) === 0xfec0) return true;
  // Multicast ff00::/8
  if ((w0 & 0xff00) === 0xff00) return true;
  // Only allow allocated global unicast 2000::/3 outside the special ranges above
  if (w0 < 0x2000 || w0 > 0x3fff) return true;

  return false;
}

/**
 * Returns true if the supplied IPv4/IPv6 address is prohibited for outbound
 * SSRF-guarded requests (private, loopback, link-local, CGNAT, multicast,
 * reserved, unspecified, IPv4-mapped IPv6, NAT64, Teredo, 6to4, doc ranges).
 */
export function isProhibitedIp(address: string): boolean {
  const cleaned = address.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0] ?? '';
  const family = net.isIP(cleaned);
  if (family === 4) return isProhibitedIpv4(cleaned);
  if (family === 6) return isProhibitedIpv6(cleaned);
  return true;
}

/**
 * Normalizes a kernel `socket.remoteAddress` strictly for equality comparison
 * against a pre-validated DNS record set. Unwraps dual-stack `::ffff:a.b.c.d`
 * ONLY when matching an already-validated IPv4 address.
 */
export function normalizeConnectedIp(remoteAddress: string | undefined): string | null {
  if (!remoteAddress) return null;
  const cleaned = remoteAddress.trim().toLowerCase().split('%')[0] ?? '';
  if (net.isIP(cleaned) === 4) return cleaned;
  if (net.isIP(cleaned) === 6) {
    const words = expandIpv6ToWords(cleaned);
    if (!words) return null;
    if (
      words[0] === 0 &&
      words[1] === 0 &&
      words[2] === 0 &&
      words[3] === 0 &&
      words[4] === 0 &&
      words[5] === 0xffff
    ) {
      const w6 = words[6]!;
      const w7 = words[7]!;
      return `${(w6 >> 8) & 0xff}.${w6 & 0xff}.${(w7 >> 8) & 0xff}.${w7 & 0xff}`;
    }
    return words.map((w) => w.toString(16)).join(':');
  }
  return null;
}

function canonicalIpKey(address: string): string | null {
  return normalizeConnectedIp(address);
}

/**
 * Validates that the actual socket-connected IP matches one of the pre-validated
 * pinned addresses and (unless allowPrivate is explicitly enabled) is not prohibited.
 */
export function verifyConnectedSocketAddress(
  remoteAddress: string | undefined,
  allowedRecords: readonly DnsRecord[],
  allowPrivate: boolean
): void {
  const actual = normalizeConnectedIp(remoteAddress);
  if (!actual) {
    throw new SsrfBlockedError('Connected socket missing valid remote IP address');
  }

  const allowedSet = new Set(
    allowedRecords
      .map((rec) => canonicalIpKey(rec.address))
      .filter((k): k is string => k !== null)
  );
  if (!allowedSet.has(actual)) {
    throw new SsrfBlockedError(
      `Connected IP "${actual}" does not match validated pinned address(es)`
    );
  }

  if (!allowPrivate && isProhibitedIp(actual)) {
    throw new SsrfBlockedError(`Connected IP "${actual}" is prohibited by SSRF policy`);
  }
}

/**
 * Validates outbound custom provider / custom HTTP URLs to block SSRF attacks.
 * By default, only public http/https endpoints without embedded credentials are allowed.
 */
export function validateOutboundUrl(
  rawUrl: string,
  options?: { allowPrivate?: boolean; requireHttpsInProd?: boolean; isProduction?: boolean }
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new SsrfBlockedError('Malformed URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new SsrfBlockedError(`Unsupported scheme "${parsed.protocol}"`);
  }

  if (options?.requireHttpsInProd && options.isProduction && parsed.protocol !== 'https:') {
    throw new SsrfBlockedError('HTTPS is required for custom provider endpoints in production');
  }

  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError('Embedded URL credentials are not permitted');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    throw new SsrfBlockedError('Missing hostname');
  }

  if (!options?.allowPrivate) {
    if (BLOCKED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
      throw new SsrfBlockedError(`Host "${host}" is not allowed`);
    }

    const ipVersion = net.isIP(host);
    if (ipVersion === 4 && isProhibitedIpv4(host)) {
      throw new SsrfBlockedError(`Private or reserved IPv4 "${host}" is blocked`);
    }
    if (ipVersion === 6 && isProhibitedIpv6(host)) {
      throw new SsrfBlockedError(`Private or reserved IPv6 "${host}" is blocked`);
    }
  }

  return parsed;
}

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  return dns.lookup(hostname, { all: true, verbatim: true });
};

/**
 * Validates URL syntax AND resolves DNS records once, returning both the parsed
 * URL and the exact validated IP records to pin at the socket layer.
 */
export async function resolveAndValidateOutboundTarget(
  rawUrl: string,
  options?: {
    allowPrivate?: boolean;
    requireHttpsInProd?: boolean;
    isProduction?: boolean;
    lookupImpl?: DnsLookupFn;
  }
): Promise<{ url: URL; addresses: DnsRecord[] }> {
  const parsed = validateOutboundUrl(rawUrl, options);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const literalFamily = net.isIP(host);

  if (literalFamily === 4 || literalFamily === 6) {
    return {
      url: parsed,
      addresses: [{ address: host, family: literalFamily }],
    };
  }

  const lookup = options?.lookupImpl ?? defaultDnsLookup;
  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(host);
  } catch {
    throw new SsrfBlockedError(`Unable to resolve host "${host}"`);
  }

  if (!records || records.length === 0) {
    throw new SsrfBlockedError(`Host "${host}" returned no DNS records`);
  }

  const validated: DnsRecord[] = [];
  for (const rec of records) {
    const cleaned = rec.address.trim().toLowerCase().replace(/^\[|\]$/g, '');
    const actualFamily = net.isIP(cleaned);
    if (actualFamily !== 4 && actualFamily !== 6) {
      throw new SsrfBlockedError(`Host "${host}" returned invalid IP address "${rec.address}"`);
    }
    if (!options?.allowPrivate) {
      if (actualFamily === 4 && isProhibitedIpv4(cleaned)) {
        throw new SsrfBlockedError(`Host "${host}" resolves to blocked IPv4 "${cleaned}"`);
      }
      if (actualFamily === 6 && isProhibitedIpv6(cleaned)) {
        throw new SsrfBlockedError(`Host "${host}" resolves to blocked IPv6 "${cleaned}"`);
      }
    }
    validated.push({ address: cleaned, family: actualFamily });
  }

  return { url: parsed, addresses: validated };
}

/**
 * Backward-compatible helper validating URL syntax and DNS records.
 */
export async function resolveAndValidateOutboundUrl(
  rawUrl: string,
  options?: {
    allowPrivate?: boolean;
    requireHttpsInProd?: boolean;
    isProduction?: boolean;
    lookupImpl?: DnsLookupFn;
  }
): Promise<URL> {
  const { url } = await resolveAndValidateOutboundTarget(rawUrl, options);
  return url;
}

/**
 * Creates a Node.js `net.LookupFunction` strictly pinned to pre-validated DNS
 * records. Never invokes OS DNS resolution, preventing DNS rebinding between
 * validation and TCP connect.
 */
export function createPinnedLookup(pinnedAddresses: readonly DnsRecord[]): net.LookupFunction {
  if (pinnedAddresses.length === 0) {
    throw new SsrfBlockedError('No validated DNS addresses available for socket pinning');
  }

  return (_hostname, opts, callback) => {
    const wantsAll = typeof opts === 'object' && opts !== null && Boolean(opts.all);
    const requestedFamily =
      typeof opts === 'number'
        ? opts
        : typeof opts === 'object' && opts !== null
          ? Number(opts.family ?? 0)
          : 0;

    const matching =
      requestedFamily === 4 || requestedFamily === 6
        ? pinnedAddresses.filter((rec) => rec.family === requestedFamily)
        : [...pinnedAddresses];

    if (matching.length === 0) {
      const err = new SsrfBlockedError(
        `No validated address matches requested IP family ${requestedFamily}`
      );
      if (wantsAll) {
        (callback as (e: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void)(
          err,
          []
        );
      } else {
        callback(err, '', 4);
      }
      return;
    }

    if (wantsAll) {
      (callback as (e: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void)(
        null,
        matching.map((r) => ({ address: r.address, family: r.family }))
      );
      return;
    }

    const chosen = matching[0]!;
    callback(null, chosen.address, chosen.family);
  };
}

function serializeRequestBody(body: RequestInit['body']): Buffer | null {
  if (body === undefined || body === null) return null;
  if (typeof body === 'string') return Buffer.from(body, 'utf8');
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (body instanceof URLSearchParams) return Buffer.from(body.toString(), 'utf8');
  throw new SsrfBlockedError('Unsupported request body type for pinned outbound transport');
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

export interface SsrfSafeFetchOptions {
  fetchImpl?: typeof fetch;
  allowPrivate?: boolean;
  requireHttpsInProd?: boolean;
  isProduction?: boolean;
  lookupImpl?: DnsLookupFn;
  maxRedirects?: number;
  /** Optional extra/custom CA certificate(s) while keeping rejectUnauthorized: true strictly enabled. */
  tlsCa?: string | Buffer | Array<string | Buffer>;
}

/**
 * Executes a single HTTP/HTTPS request via Node's native `http`/`https` modules
 * with socket-level DNS pinning (`agent: false` + custom `lookup`), strict TLS
 * verification (`rejectUnauthorized: true`, explicit SNI `servername`, explicit
 * `tls.checkServerIdentity`), and post-connect `socket.remoteAddress` assertion
 * BEFORE sending any HTTP headers or request body.
 */
async function pinnedNodeFetch(
  url: URL,
  init: RequestInit,
  pinnedAddresses: readonly DnsRecord[],
  options: { allowPrivate: boolean; tlsCa?: string | Buffer | Array<string | Buffer> }
): Promise<Response> {
  if (init.signal?.aborted) {
    const reason = init.signal.reason;
    throw reason instanceof Error ? reason : new DOMException('Request aborted', 'AbortError');
  }

  const isHttps = url.protocol === 'https:';
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isIpLiteral = net.isIP(hostname) !== 0;
  const port = url.port ? Number(url.port) : isHttps ? 443 : 80;
  const path = `${url.pathname || '/'}${url.search || ''}`;
  const method = (init.method ?? 'GET').toUpperCase();
  const bodyBuf = serializeRequestBody(init.body);

  const reqHeaders = new Headers(init.headers);
  // Always enforce the validated URL host header (never replace with pinned IP or allow override)
  reqHeaders.delete('host');
  const outHeaders: Record<string, string> = {};
  reqHeaders.forEach((value, key) => {
    outHeaders[key] = value;
  });
  outHeaders['host'] = url.host;
  if (bodyBuf !== null && !reqHeaders.has('content-length')) {
    outHeaders['content-length'] = String(bodyBuf.byteLength);
  }

  const pinnedLookup = isIpLiteral ? undefined : createPinnedLookup(pinnedAddresses);

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    let bodySent = false;
    let abortListener: (() => void) | null = null;
    let req: http.ClientRequest | null = null;

    const cleanupAbort = () => {
      if (abortListener && init.signal) {
        init.signal.removeEventListener('abort', abortListener);
        abortListener = null;
      }
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanupAbort();
      if (req && !req.destroyed) {
        req.destroy();
      }
      reject(err);
    };

    const baseOpts: http.RequestOptions = {
      protocol: url.protocol,
      hostname,
      port,
      method,
      path,
      headers: outHeaders,
      agent: false, // Never pool/reuse sockets across requests or DNS updates
      ...(pinnedLookup ? { lookup: pinnedLookup } : {}),
    };

    const handleResponse = (res: http.IncomingMessage) => {
      if (settled) {
        res.resume();
        res.destroy();
        return;
      }
      settled = true;

      const status = res.statusCode ?? 502;
      const statusText = res.statusMessage ?? '';
      const responseHeaders = new Headers();
      for (const [k, v] of Object.entries(res.headers)) {
        if (v === undefined) continue;
        if (Array.isArray(v)) {
          for (const item of v) responseHeaders.append(k, item);
        } else {
          responseHeaders.set(k, v);
        }
      }

      if (REDIRECT_STATUSES.has(status) || NULL_BODY_STATUSES.has(status) || method === 'HEAD') {
        cleanupAbort();
        res.resume();
        res.destroy();
        resolve(new Response(null, { status, statusText, headers: responseHeaders }));
        return;
      }

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          let closed = false;
          const finish = () => {
            if (closed) return;
            closed = true;
            cleanupAbort();
            try {
              controller.close();
            } catch {
              // stream already closed/cancelled
            }
          };
          const failStream = (err: unknown) => {
            if (closed) return;
            closed = true;
            cleanupAbort();
            try {
              controller.error(err);
            } catch {
              // stream already closed/cancelled
            }
          };

          res.on('data', (chunk: Buffer | string) => {
            if (closed) return;
            const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
            controller.enqueue(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
          });
          res.once('end', finish);
          res.once('close', finish);
          res.once('error', failStream);
        },
        cancel() {
          cleanupAbort();
          res.destroy();
          if (req && !req.destroyed) req.destroy();
        },
      });

      resolve(new Response(stream, { status, statusText, headers: responseHeaders }));
    };

    if (isHttps) {
      const httpsOpts: https.RequestOptions = {
        ...baseOpts,
        rejectUnauthorized: true,
        ...(isIpLiteral ? {} : { servername: hostname }),
        checkServerIdentity: (_host, cert) => tls.checkServerIdentity(hostname, cert),
        ...(options.tlsCa ? { ca: options.tlsCa } : {}),
      };
      req = https.request(httpsOpts, handleResponse);
    } else {
      req = http.request(baseOpts, handleResponse);
    }

    const sendBodyOnce = () => {
      if (bodySent || settled || !req || req.destroyed) return;
      bodySent = true;
      if (bodyBuf !== null && bodyBuf.byteLength > 0) {
        req.write(bodyBuf);
      }
      req.end();
    };

    req.once('error', fail);

    req.once('socket', (socket) => {
      const verifyAndThrow = (): boolean => {
        try {
          verifyConnectedSocketAddress(socket.remoteAddress, pinnedAddresses, options.allowPrivate);
          return true;
        } catch (err) {
          socket.destroy(err instanceof Error ? err : new SsrfBlockedError('Invalid connected IP'));
          fail(err);
          return false;
        }
      };

      if (isHttps) {
        const onTcpConnected = () => {
          verifyAndThrow();
        };
        const onTlsConnected = () => {
          if (verifyAndThrow()) sendBodyOnce();
        };
        if (socket.connecting) {
          socket.once('connect', onTcpConnected);
          socket.once('secureConnect', onTlsConnected);
        } else if (verifyAndThrow()) {
          sendBodyOnce();
        }
      } else {
        if (socket.connecting) {
          socket.once('connect', () => {
            if (verifyAndThrow()) sendBodyOnce();
          });
        } else if (verifyAndThrow()) {
          sendBodyOnce();
        }
      }
    });

    if (init.signal) {
      abortListener = () => {
        const reason = init.signal?.reason;
        fail(reason instanceof Error ? reason : new DOMException('Request aborted', 'AbortError'));
      };
      init.signal.addEventListener('abort', abortListener, { once: true });
    }
  });
}

/**
 * Executes an outbound HTTP/HTTPS request with:
 * - Strict URL + IP + DNS validation (blocking private, loopback, link-local,
 *   CGNAT, multicast, reserved, IPv4-mapped IPv6, NAT64, Teredo, 6to4, doc ranges)
 * - Socket-level DNS pinning via Node `http`/`https` with `agent: false` and
 *   post-connect `socket.remoteAddress` verification before sending any bytes
 * - Strict TLS hostname verification (`rejectUnauthorized: true`) and SNI
 * - Manual redirects (max 3 hops), independently re-validating and re-pinning
 *   every hop and blocking cross-origin redirects
 *
 * When a caller explicitly supplies `options.fetchImpl` (e.g., mocked unit tests),
 * URL/DNS/redirect guards still execute before delegating to `options.fetchImpl`.
 */
export async function ssrfSafeFetch(
  rawUrl: string,
  init: RequestInit,
  options?: SsrfSafeFetchOptions
): Promise<Response> {
  const maxRedirects = options?.maxRedirects ?? 3;
  const allowPrivate = Boolean(options?.allowPrivate);
  const initialTarget = await resolveAndValidateOutboundTarget(rawUrl, options);
  let currentUrl = initialTarget.url;
  let currentAddresses = initialTarget.addresses;
  const initialOrigin = initialTarget.url.origin;
  let currentInit: RequestInit = { ...init, headers: new Headers(init.headers) };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = options?.fetchImpl
      ? await options.fetchImpl(currentUrl.toString(), {
          ...currentInit,
          redirect: 'manual',
        })
      : await pinnedNodeFetch(currentUrl, currentInit, currentAddresses, {
          allowPrivate,
          tlsCa: options?.tlsCa,
        });

    if (!REDIRECT_STATUSES.has(res.status)) {
      return res;
    }

    const location = res.headers.get('location');
    if (!location) {
      throw new SsrfBlockedError(`Redirect status ${res.status} missing Location header`);
    }
    if (hop >= maxRedirects) {
      throw new SsrfBlockedError(`Too many redirects (max ${maxRedirects})`);
    }

    const nextUrl = new URL(location, currentUrl);
    const nextTarget = await resolveAndValidateOutboundTarget(nextUrl.toString(), options);
    if (nextTarget.url.origin !== initialOrigin) {
      throw new SsrfBlockedError(
        `Cross-origin redirect from "${initialOrigin}" to "${nextTarget.url.origin}" is blocked`
      );
    }

    // Standard Fetch redirect method handling on 303 (or POST on 301/302)
    const method = (currentInit.method ?? 'GET').toUpperCase();
    if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
      const nextHeaders = new Headers(currentInit.headers);
      nextHeaders.delete('content-type');
      nextHeaders.delete('content-length');
      currentInit = { ...currentInit, method: 'GET', body: undefined, headers: nextHeaders };
    }

    currentUrl = nextTarget.url;
    currentAddresses = nextTarget.addresses;
  }

  throw new SsrfBlockedError(`Too many redirects (max ${maxRedirects})`);
}
