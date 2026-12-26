import type {
  WorkflowConditionExpr,
  WorkflowTransformMapping,
} from '@sahar-ai/contracts';
import { ForbiddenError } from '../../lib/errors.js';

const BLOCKED_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_EXPR_DEPTH = 10;
const MAX_TEMPLATE_LEN = 4_000;

/**
 * Safely reads a dotted property path (e.g. "input.order.total" or "nodes.rag1.answer")
 * from a plain data context while strictly blocking prototype-chain traversal.
 */
export function readSafePath(root: Record<string, unknown>, rawPath?: string): unknown {
  if (!rawPath || typeof rawPath !== 'string') return undefined;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 200) return undefined;
  const segments = trimmed.split('.');
  let current: unknown = root;
  for (const seg of segments) {
    if (!seg || BLOCKED_PATH_SEGMENTS.has(seg)) {
      throw new ForbiddenError(`Blocked unsafe property path segment: "${seg}"`);
    }
    if (current === null || typeof current !== 'object') return undefined;
    if (!Object.prototype.hasOwnProperty.call(current, seg)) return undefined;
    current = (current as Record<string, unknown>)[seg];
  }
  return current;
}

/**
 * Pure, side-effect-free declarative condition evaluator (zero eval / new Function).
 * Supports: eq, neq, gt, gte, lt, lte, in, contains, exists, and, or, not.
 */
export function evaluateSafeCondition(
  expr: WorkflowConditionExpr | undefined,
  context: Record<string, unknown>,
  depth = 0
): boolean {
  if (!expr) return true;
  if (depth > MAX_EXPR_DEPTH) {
    throw new ForbiddenError('Condition expression exceeded maximum nesting depth.');
  }

  switch (expr.op) {
    case 'and':
      return (expr.args ?? []).every((child) => evaluateSafeCondition(child, context, depth + 1));
    case 'or':
      return (expr.args ?? []).some((child) => evaluateSafeCondition(child, context, depth + 1));
    case 'not':
      return expr.args && expr.args[0]
        ? !evaluateSafeCondition(expr.args[0], context, depth + 1)
        : false;
    case 'exists': {
      const val = readSafePath(context, expr.path);
      return val !== undefined && val !== null && val !== '';
    }
    case 'eq':
      return readSafePath(context, expr.path) === expr.value;
    case 'neq':
      return readSafePath(context, expr.path) !== expr.value;
    case 'gt': {
      const a = Number(readSafePath(context, expr.path));
      const b = Number(expr.value);
      return Number.isFinite(a) && Number.isFinite(b) && a > b;
    }
    case 'gte': {
      const a = Number(readSafePath(context, expr.path));
      const b = Number(expr.value);
      return Number.isFinite(a) && Number.isFinite(b) && a >= b;
    }
    case 'lt': {
      const a = Number(readSafePath(context, expr.path));
      const b = Number(expr.value);
      return Number.isFinite(a) && Number.isFinite(b) && a < b;
    }
    case 'lte': {
      const a = Number(readSafePath(context, expr.path));
      const b = Number(expr.value);
      return Number.isFinite(a) && Number.isFinite(b) && a <= b;
    }
    case 'in': {
      const actual = readSafePath(context, expr.path);
      return Array.isArray(expr.value) && expr.value.includes(actual);
    }
    case 'contains': {
      const actual = readSafePath(context, expr.path);
      if (typeof actual === 'string' && typeof expr.value === 'string') {
        return actual.toLowerCase().includes(expr.value.toLowerCase());
      }
      if (Array.isArray(actual)) {
        return actual.includes(expr.value);
      }
      return false;
    }
    default:
      throw new ForbiddenError(`Unsupported condition operator: "${String((expr as { op: unknown }).op)}"`);
  }
}

/**
 * Safely interpolates `{{dotted.path}}` placeholders using plain property lookup.
 * Zero expression execution, zero code evaluation.
 */
export function renderSafeTemplate(
  template: string | undefined,
  context: Record<string, unknown>
): string {
  if (!template) return '';
  const bounded = template.slice(0, MAX_TEMPLATE_LEN);
  return bounded.replace(/\{\{\s*([a-zA-Z0-9_.-]{1,128})\s*\}\}/g, (_match, rawPath: string) => {
    const val = readSafePath(context, rawPath);
    if (val === undefined || val === null) return '';
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      return String(val);
    }
    try {
      return JSON.stringify(val).slice(0, 1000);
    } catch {
      return '';
    }
  });
}

/**
 * Applies safe declarative transform mappings to build a structured output object.
 */
export function applySafeMappings(
  mappings: WorkflowTransformMapping[] | undefined,
  context: Record<string, unknown>
): Record<string, unknown> {
  if (!mappings || mappings.length === 0) return {};
  const out: Record<string, unknown> = {};
  for (const m of mappings.slice(0, 64)) {
    const key = m.targetKey?.trim();
    if (!key || BLOCKED_PATH_SEGMENTS.has(key)) {
      throw new ForbiddenError(`Blocked unsafe transform targetKey: "${String(m.targetKey)}"`);
    }
    if (m.template !== undefined) {
      out[key] = renderSafeTemplate(m.template, context);
    } else if (m.sourcePath !== undefined) {
      out[key] = readSafePath(context, m.sourcePath) ?? null;
    } else if (m.literal !== undefined) {
      out[key] = m.literal;
    } else {
      out[key] = null;
    }
  }
  return out;
}

/**
 * Resolves `{{path}}` placeholders inside an object argument map (for MCP/agent args).
 */
export function resolveArgsTemplate(
  argsTemplate: Record<string, unknown> | undefined,
  context: Record<string, unknown>,
  depth = 0
): Record<string, unknown> {
  if (!argsTemplate || depth > 6) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(argsTemplate)) {
    if (BLOCKED_PATH_SEGMENTS.has(k)) {
      throw new ForbiddenError(`Blocked unsafe argument key: "${k}"`);
    }
    if (typeof v === 'string') {
      const exactMatch = v.match(/^\{\{\s*([a-zA-Z0-9_.-]{1,128})\s*\}\}$/);
      if (exactMatch) {
        out[k] = readSafePath(context, exactMatch[1]) ?? null;
      } else {
        out[k] = renderSafeTemplate(v, context);
      }
    } else if (Array.isArray(v)) {
      out[k] = v.map((item) =>
        typeof item === 'string'
          ? renderSafeTemplate(item, context)
          : item && typeof item === 'object'
            ? resolveArgsTemplate(item as Record<string, unknown>, context, depth + 1)
            : item
      );
    } else if (v && typeof v === 'object') {
      out[k] = resolveArgsTemplate(v as Record<string, unknown>, context, depth + 1);
    } else {
      out[k] = v;
    }
  }
  return out;
}
