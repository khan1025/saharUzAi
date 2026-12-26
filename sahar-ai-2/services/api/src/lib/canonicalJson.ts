import crypto from 'node:crypto';

function isPlainObject(value: object): value is Record<string, unknown> {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function serializeCanonical(value: unknown, ancestors: WeakSet<object>, path: string): string {
  if (value === null) {
    return 'null';
  }

  const kind = typeof value;
  if (kind === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (kind === 'string') {
    return JSON.stringify(value);
  }
  if (kind === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError(`Unsupported non-finite number at ${path} for canonical JSON hashing`);
    }
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (kind === 'undefined' || kind === 'function' || kind === 'symbol' || kind === 'bigint') {
    throw new TypeError(`Unsupported value type "${kind}" at ${path} for canonical JSON hashing`);
  }

  const obj = value as object;
  if (ancestors.has(obj)) {
    throw new TypeError(`Circular reference detected at ${path} for canonical JSON hashing`);
  }

  if (Array.isArray(obj)) {
    ancestors.add(obj);
    try {
      const items = obj.map((item, idx) => serializeCanonical(item, ancestors, `${path}[${idx}]`));
      return `[${items.join(',')}]`;
    } finally {
      ancestors.delete(obj);
    }
  }

  if (!isPlainObject(obj)) {
    const ctorName = (obj as { constructor?: { name?: string } }).constructor?.name ?? 'Object';
    throw new TypeError(
      `Unsupported non-plain object (${ctorName}) at ${path} for canonical JSON hashing`
    );
  }

  ancestors.add(obj);
  try {
    const keys = Object.keys(obj).sort();
    const entries = keys.map((key) => {
      const entryVal = obj[key];
      return `${JSON.stringify(key)}:${serializeCanonical(entryVal, ancestors, `${path}.${key}`)}`;
    });
    return `{${entries.join(',')}}`;
  } finally {
    ancestors.delete(obj);
  }
}

/**
 * Deterministic recursive canonical JSON serialization:
 * - Sorts plain object keys at every nesting level (lexicographical code-unit order).
 * - Preserves array element order.
 * - Normalizes -0 to 0.
 * - Rejects undefined, NaN, Infinity, -Infinity, bigint, function, symbol,
 *   circular references, and non-plain objects (Date, Map, Set, RegExp, etc.).
 */
export function canonicalizeJson(value: unknown): string {
  return serializeCanonical(value, new WeakSet<object>(), '$');
}

/**
 * Computes SHA-256 hex digest of the canonical JSON representation.
 */
export function computeCanonicalSha256(value: unknown): string {
  return crypto.createHash('sha256').update(canonicalizeJson(value)).digest('hex');
}
