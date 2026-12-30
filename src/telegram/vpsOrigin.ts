// Opt-in server-side pin. Only an operator-controlled HTTPS origin may be used.
export function vpsOrigin(env = typeof process === 'undefined' ? {} : process.env) {
  const vars = env as Record<string, string | undefined>;
  if (vars.SAHAR_VPS !== 'yes') return '';
  const value = vars.TELEGRAM_WEBAPP_URL?.trim() || '';
  const bad = () => { throw new Error('SAHAR_VPS needs a dedicated HTTPS origin in TELEGRAM_WEBAPP_URL'); };
  if (!/^https:\/\/[a-zA-Z0-9.-]+\/?$/.test(value)) return bad();
  const url = new URL(value);
  const host = url.hostname;
  if (!host.includes('.') || host.endsWith('.') || host.includes('..') ||
      /(^|\.)(sahar\.uz|trycloudflare\.com|localhost|local|internal)$/.test(host) ||
      /^ais-(dev|pre)-/.test(host) || /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host))
    return bad();
  return url.origin;
}
