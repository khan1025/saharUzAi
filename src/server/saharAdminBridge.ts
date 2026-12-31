/**
 * SAHAR.UZ — Sahar Admin 9.3.7 Bridge & Live Data Adapter
 *
 * Mounts the full updated Sahar Admin 9.3.7 React/Tailwind dashboard & Kassa/Smena/KPI/Watch937
 * bundle (sahar-admin/src/main/resources/static/index.html) directly inside Express at:
 *   - /sahar-admin          (Boshqaruv paneli)
 *   - /sahar-admin/kassa    (Kassa POS — Kassaga kirish va savdo)
 *   - /sahar-admin/pos      (Kassa POS alias)
 *   - /sahar-admin/kassirlar (Kassirlar savdosi jadvali)
 *   - /sahar-admin/kpi      (KPI va rejalar)
 *   - /sahar-admin/nazorat  (Kassa xavfsizligi / Watch937)
 *   - /sahar-admin/smena    (Smena ochish / yopish / kupyura sanash)
 *
 * Implements the /api/auth/login and /api/v1/* endpoints expected by Sahar Admin 9.3.7,
 * backed directly by the live SAHAR.UZ database (sahar_central_db.json + Firestore sync)
 * plus an atomic bridge state file (data/sahar_admin937_state.json).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response, NextFunction } from 'express';

export interface SaharAdminBridgeDeps {
  db: any;
  authenticateStaffRequest: (req: Request) => { valid: boolean; user?: any };
  verifyPassword: (plain: string, stored: string) => boolean;
  getSuperAdminLogin: () => string;
  getSuperAdminTelegramId: () => string;
  getSuperAdminPasswordHash: () => string;
}

interface BridgeUser {
  username: string;
  role: 'ADMIN' | 'VIEWER' | 'MANAGER' | 'CASHIER';
  enabled: boolean;
  passwordHash?: string;
  version?: number;
  employeeId?: number;
  siteId?: number;
  fullName?: string;
  discountLimit: number;
}

interface BridgeLease {
  actor: string;
  sessionId: string;
  expiresAt: number;
}

interface BridgeAuditEvent {
  id: number;
  actor: string;
  action: string;
  detail: string;
  at_time: number;
}

interface BridgeState {
  revision: number;
  saved_by: string;
  changed_at: string;
  snapshot: Record<string, any>;
  history: Array<{ revision: number; saved_by: string; changed_at: string; data: string }>;
  users: BridgeUser[];
  leases: Record<string, BridgeLease>;
  events: BridgeAuditEvent[];
  sales: Array<any>;
  shifts: Array<any>;
  approvals: Array<any>;
  refunds: Array<any>;
  nextEventId: number;
}

const STATE_FILE = path.join(process.cwd(), 'data', 'sahar_admin937_state.json');
const STATIC_HTML_PATH = path.join(process.cwd(), 'sahar-admin', 'src', 'main', 'resources', 'static', 'index.html');
const TOKEN_TTL_SECONDS = 900; // 15 minutes matching AuthController.java
const LEASE_TTL_MS = 60_000;
const MAX_SNAPSHOT_BYTES = 2_000_000;
const VALID_SNAPSHOT_KEY = /^(SaharCatalog30|SaharDispatch30|saharAI29|sahar30-\d{2}\.\d{2}\.\d{4}|saharCatalogPOS25-POS-\d{2,})$/;

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
function getSigningSecret(): string {
  return (process.env.SAHAR_ADMIN_JWT_SECRET || '').trim() || EPHEMERAL_SECRET;
}

// Per-IP login rate limiter (10 attempts per 5 minutes)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60_000 });
    return true;
  }
  if (entry.count >= 10) return false;
  entry.count++;
  return true;
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signToken(payload: { sub: string; role: string; jti: string; exp: number }): string {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token: string): { sub: string; role: string; jti: string; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', getSigningSecret())
      .update(`${header}.${body}`)
      .digest('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    if (!payload?.sub || !payload?.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function tashkentDay(ms = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function createEmptyState(): BridgeState {
  return {
    revision: 0,
    saved_by: 'system',
    changed_at: new Date().toISOString(),
    snapshot: {},
    history: [],
    users: [],
    leases: {},
    events: [],
    sales: [],
    shifts: [],
    approvals: [],
    refunds: [],
    nextEventId: 1,
  };
}

let cachedState: BridgeState | null = null;
function loadState(): BridgeState {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.sales) && Array.isArray(parsed.shifts)) {
        cachedState = { ...createEmptyState(), ...parsed };
        return cachedState!;
      }
      throw Error("Invalid state");
    }
  } catch {
    throw Error("Admin state unavailable. Restore backup before continuing.")
  }
  cachedState = createEmptyState();
  return cachedState;
}

function saveState(state: BridgeState): void {
  cachedState = state;
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    const tmp = `${STATE_FILE}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(state), {mode:0o600, flush:true});
    fs.renameSync(tmp, STATE_FILE);
  } catch (err) {
    cachedState = null;
    throw Error('Admin state was not saved');
  }
}

function appendAudit(state: BridgeState, actor: string, action: string, detail: string): void {
  state.events.unshift({
    id: state.nextEventId++,
    actor,
    action,
    detail,
    at_time: Date.now(),
  });
  if (state.events.length > 250) state.events.length = 250;
}

function safeHashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(plain, salt, 32).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function verifyBridgePassword(plain: string, stored: string): boolean {
  if (!stored) return false;
  if (stored.startsWith('scrypt:')) {
    const [, salt, hex] = stored.split(':');
    if (!salt || !hex) return false;
    const derived = crypto.scryptSync(plain, salt, 32);
    const target = Buffer.from(hex, 'hex');
    return derived.length === target.length && crypto.timingSafeEqual(derived, target);
  }
  return false;
}

function mapRoleToSaharAdmin(role: string): 'ADMIN' | 'VIEWER' | 'MANAGER' | 'CASHIER' {
  const r = String(role || '').toLowerCase();
  if (r === 'super_admin' || r === 'admin') return 'ADMIN';
  if (r === 'branch_manager' || r === 'manager' || r === 'accountant' || r === 'warehouse_manager') return 'MANAGER';
  if (r === 'cashier') return 'CASHIER';
  return 'VIEWER';
}

function refundable(state: BridgeState, sale: any, amount: number, cash: number) {
  let remainingCash = sale.cash, other = sale.amount - sale.cash;
  for (const r of state.refunds) {
    if (r.sale_id !== sale.sale_id) continue;
    remainingCash -= r.cash;
    other -= r.amount - r.cash;
  }
  return remainingCash >= cash && other >= amount - cash;
}

function validRefund(r: any) {
  return Number.isSafeInteger(r?.amount) && r.amount > 0 && Number.isSafeInteger(r.cash) &&
    r.cash >= 0 && r.cash <= r.amount && typeof r.reason === 'string' &&
    r.reason.trim().length > 0 && r.reason.length <= 500;
}

// Operate on a private copy until every approval and payment split is validated.
function applyRefunds(state: BridgeState, shift: any, rows: any[], closed: boolean) {
  for (const r of rows) {
    if (!validRefund(r) || !Number.isSafeInteger(r.occurred) || r.occurred < shift.started ||
        (shift.ended != null && r.occurred > shift.ended)) return 400;
    const old = state.refunds.find(x => x.id === r.id);
    if (old) {
      if (old.actor !== shift.actor || old.started !== shift.started || old.sale_id !== r.saleId ||
          old.amount !== r.amount || old.cash !== r.cash || old.occurred !== r.occurred ||
          old.reason !== r.reason) return 409;
      continue;
    }
    if (closed) return 409;
    const approval = state.approvals.find(a => a.id === r.id && a.used_at == null &&
      a.actor === shift.actor && a.sale_id === r.saleId && a.amount === r.amount &&
      a.cash === r.cash && a.reason === r.reason);
    if (!approval) return 403;
    const sale = state.sales.find(x => x.sale_id === r.saleId && x.site_id === shift.site_id);
    if (!sale || !refundable(state, sale, r.amount, r.cash)) return 409;
    approval.used_at = Date.now();
    state.refunds.push({id:r.id, actor:shift.actor, started:shift.started, sale_id:r.saleId,
      amount:r.amount, cash:r.cash, reason:r.reason, occurred:r.occurred, received_at:approval.used_at});
    appendAudit(state, shift.actor, 'Qaytarish', r.amount+' · '+r.id);
  }
  return 0;
}

export function bridgeDay(day: string) {
  try {
    const state = loadState();
    const sales = state.sales.filter(x => tashkentDay(x.received_at) === day);
    const refunds = state.refunds.filter(x => tashkentDay(x.received_at ?? x.occurred) === day);
    const differences = state.shifts.filter(x => x.ended && tashkentDay(x.ended) === day && Number(x.difference)).length;
    const sum = (rows:any[]) => rows.reduce((n,x) => {
      if (!Number.isSafeInteger(x.amount) || x.amount <= 0 || !Number.isSafeInteger(n+x.amount))
        throw Error('Invalid POS amount');
      return n+x.amount;
    },0);
    return {checks:sales.length, gross:sum(sales), returned:sum(refunds), differences};
  } catch {
    return null;
  }
}

export function bridgeAlerts() {
  try {
    return loadState().shifts.filter(x => x.ended && Number(x.difference)).map(x => ({
      createdAt:new Date(x.last_seen ?? x.ended).toISOString(), priority:'HIGH',
      data:{audience:'ADMIN',eventKey:'POS937_DIFFERENCE'}
    }));
  } catch { return []; }
}

function buildLiveData(db: any, state: BridgeState, day?: string) {
  const targetDay = day || tashkentDay();
  const branchesRaw: any[] = typeof db.getBranches === 'function' ? db.getBranches() : [];
  const branches = branchesRaw.length > 0 ? branchesRaw : [{ id: 'MAIN', name: 'Bosh do‘kon' }];
  const branchIdxById = new Map<string, number>();
  branches.forEach((b, i) => {
    branchIdxById.set(String(b.id), i);
    if (b.name) branchIdxById.set(String(b.name).toLowerCase(), i);
  });
  const resolveSite = (branchId?: string, branchName?: string) => {
    if (branchId && branchIdxById.has(String(branchId))) return branchIdxById.get(String(branchId))!;
    if (branchName && branchIdxById.has(String(branchName).toLowerCase())) return branchIdxById.get(String(branchName).toLowerCase())!;
    return 0;
  };

  const employeesRaw: any[] = typeof db.getPosEmployees === 'function' ? db.getPosEmployees() : [];
  const staff = employeesRaw.map((emp, idx) => {
    const site = resolveSite(emp.branch_id, emp.branch_name);
    const username = String(emp.phone_number || emp.employee_id || `cashier_${idx + 1}`).replace(/\s+/g, '');
    const bridgeUser = state.users.find((u) => u.username === username || u.employeeId === idx);
    const lease = state.leases[username];
    const active = Boolean(lease && lease.expiresAt > Date.now());
    return {
      idx,
      id: emp.employee_id || String(idx),
      name: emp.full_name || emp.name || username,
      b: site,
      username,
      status: emp.status || 'ACTIVE',
      discount_limit: bridgeUser?.discountLimit ?? 5,
      active,
    };
  });

  // Ensure every bridge-created cashier is also visible
  const seenUsernames = new Set(staff.map((s) => s.username));
  for (const u of state.users) {
    if (u.role === 'CASHIER' && !seenUsernames.has(u.username)) {
      const lease = state.leases[u.username];
      staff.push({
        idx: staff.length,
        id: String(u.employeeId ?? staff.length),
        name: u.fullName || u.username,
        b: u.siteId ?? 0,
        username: u.username,
        status: u.enabled ? 'ACTIVE' : 'DISABLED',
        discount_limit: u.discountLimit ?? 5,
        active: Boolean(lease && lease.expiresAt > Date.now()),
      });
    }
  }

  const now = Date.now();
  const offlineSales: any[] = typeof db.getOfflineSales === 'function' ? db.getOfflineSales() : [];
  const dbShifts: any[] = typeof db.getPosShifts === 'function' ? db.getPosShifts() : [];

  const saleGroups = new Map<string, any[]>();
  for (const s of offlineSales) {
    const createdMs = Date.parse(s.createdAt || s.created_at || s.timestamp || '') || 0;
    const key = String(s.shift_id || s.cashier_id || s.cashierName || 'general');
    const arr = saleGroups.get(key) || [];
    arr.push({
      time: createdMs || now,
      ref: String(s.receipt_number || s.receiptNumber || s.id || 'S-0'),
      total: Number(s.total_amount ?? s.totalAmount ?? s.total ?? 0),
      cash:
        String(s.payment_method || s.paymentMethod || '').toUpperCase() === 'CASH'
          ? Number(s.total_amount ?? s.totalAmount ?? s.total ?? 0)
          : Number(s.cash_amount ?? s.cashAmount ?? 0),
      position925: 'Kassir',
      day: createdMs ? tashkentDay(createdMs) : targetDay,
      raw: s,
    });
    saleGroups.set(key, arr);
  }

  const sampleShifts: any[] = [];
  for (const sh of dbShifts) {
    const startMs = Date.parse(sh.opened_at || sh.openedAt || sh.started_at || '') || now;
    const endMs = sh.closed_at || sh.closedAt ? Date.parse(sh.closed_at || sh.closedAt) : null;
    const empIdx = staff.findIndex(
      (st) => st.id === String(sh.cashier_id || sh.employee_id || '') || st.name === (sh.cashier_name || sh.cashierName)
    );
    const id = empIdx >= 0 ? empIdx : 0;
    const worker = sh.cashier_name || sh.cashierName || staff[id]?.name || 'Kassir';
    const site = resolveSite(sh.branch_id, sh.branch_name);
    const opening = Number(sh.opening_cash ?? sh.openingCash ?? 0);
    const sales = saleGroups.get(String(sh.id)) || [];
    const expected = opening + sales.reduce((sum, x) => sum + (x.cash || 0), 0);
    const counted = endMs ? Number(sh.closing_cash ?? sh.closingCash ?? expected) : undefined;
    const diff = endMs && counted !== undefined ? counted - expected : undefined;
    sampleShifts.push({
      plan: sampleShifts.length + 1,
      goal: 0,
      id,
      b: site,
      worker,
      start: startMs,
      end: endMs,
      sales,
      ops: [],
      opening,
      ...(endMs ? { counted, diff, reason: sh.notes || '' } : {}),
    });
  }

  // Merge offline sales that weren't attached to a shift record (grouped by day & cashier)
  if (sampleShifts.length === 0 && offlineSales.length > 0) {
    const byCashierDay = new Map<string, any[]>();
    for (const s of offlineSales.slice(-150)) {
      const createdMs = Date.parse(s.createdAt || s.created_at || s.timestamp || '') || now;
      const dayKey = tashkentDay(createdMs);
      const worker = String(s.cashierName || s.cashier_name || 'Kassir');
      const k = `${dayKey}::${worker}`;
      const list = byCashierDay.get(k) || [];
      list.push(s);
      byCashierDay.set(k, list);
    }
    for (const [k, items] of byCashierDay.entries()) {
      const [, worker] = k.split('::');
      const times = items.map((i) => Date.parse(i.createdAt || i.created_at || i.timestamp || '') || now);
      const start = Math.min(...times);
      const end = Math.max(...times);
      const empIdx = staff.findIndex((st) => st.name === worker);
      const id = empIdx >= 0 ? empIdx : 0;
      const sales = items.map((s) => ({
        time: Date.parse(s.createdAt || s.created_at || s.timestamp || '') || now,
        ref: String(s.receipt_number || s.receiptNumber || s.id || 'S-0'),
        total: Number(s.total_amount ?? s.totalAmount ?? s.total ?? 0),
        cash:
          String(s.payment_method || s.paymentMethod || '').toUpperCase() === 'CASH'
            ? Number(s.total_amount ?? s.totalAmount ?? s.total ?? 0)
            : Number(s.cash_amount ?? s.cashAmount ?? 0),
        position925: 'Kassir',
      }));
      sampleShifts.push({
        plan: sampleShifts.length + 1,
        goal: 0,
        id,
        b: resolveSite(items[0]?.branch_id || items[0]?.branchId, items[0]?.branch || items[0]?.branchName),
        worker,
        start,
        end: tashkentDay(end) === tashkentDay(now) ? null : end,
        sales,
        ops: [],
        opening: 0,
      });
    }
  }

  // Merge shifts created directly inside Sahar Admin 9.3.7
  const monitorShifts = [
    ...state.shifts
      .filter((s) => s.ended == null || tashkentDay(s.ended) === targetDay)
      .map((s) => {
        const sSales = state.sales.filter((x) => x.actor === s.actor && x.shift_start === s.started);
        const sRefunds = state.refunds.filter((r) => r.actor === s.actor && r.started === s.started);
        return {
          ...s,
          age_seconds: Math.max(0, Math.floor((now - (s.last_seen || s.started)) / 1000)),
          checks: sSales.length,
          gross: sSales.reduce((n, x) => n + Number(x.amount || 0), 0),
          returned: sRefunds.reduce((n, r) => n + Number(r.amount || 0), 0),
        };
      }),
    ...sampleShifts
      .filter((s) => s.end == null || tashkentDay(s.end) === targetDay)
      .map((s) => ({
        actor: staff[s.id]?.username || s.worker,
        full_name: s.worker,
        site_id: s.b,
        started: s.start,
        ended: s.end ?? null,
        opening: s.opening || 0,
        counted: s.counted ?? null,
        difference: s.diff ?? 0,
        age_seconds: Math.max(0, Math.floor((now - (s.end || s.start)) / 1000)),
        checks: s.sales.length,
        gross: s.sales.reduce((n: number, x: any) => n + Number(x.total || 0), 0),
        returned: s.ops.reduce((n: number, o: any) => n + Math.abs(Number(o.amount || 0)), 0),
      })),
  ];

  // Combine audit logs from bridge + main DB
  const mainAuditRaw: any[] = typeof db.getAuditLogs === 'function' ? db.getAuditLogs(40) : [];
  const mainEvents: BridgeAuditEvent[] = mainAuditRaw.map((l, i) => ({
    id: 1_000_000 + i,
    actor: String(l.admin_name || l.actor || 'admin'),
    action: String(l.action || 'Amal'),
    detail: String(l.details || ''),
    at_time: Date.parse(l.timestamp || '') || now,
  }));
  const events = [...state.events, ...mainEvents]
    .sort((a, b) => b.at_time - a.at_time)
    .slice(0, 100);

  const dayBridgeSales = state.sales.filter((s) => tashkentDay(s.received_at || now) === targetDay);
  const dayOfflineSales = offlineSales.filter((s) => {
    const ms = Date.parse(s.createdAt || s.created_at || s.timestamp || '');
    return ms && tashkentDay(ms) === targetDay;
  });
  const dayRefunds = state.refunds.filter((r) => tashkentDay(r.received_at ?? r.occurred) === targetDay);

  const summary = {
    checks: dayBridgeSales.length + dayOfflineSales.length,
    gross:
      dayBridgeSales.reduce((n, s) => n + Number(s.amount || 0), 0) +
      dayOfflineSales.reduce((n, s) => n + Number(s.total_amount ?? s.totalAmount ?? s.total ?? 0), 0),
    returned: dayRefunds.reduce((n, r) => n + Number(r.amount || 0), 0),
    warnings: 0,
    discrepancies: monitorShifts.filter((s) => s.ended != null && Number(s.difference || 0) !== 0).length,
  };

  const accounts = staff.map((s) => ({
    employee_id: s.idx,
    site_id: s.b,
    full_name: s.name,
    username: s.username,
    discount_limit: s.discount_limit,
    active: s.active,
  }));

  return {
    branches: branches.map((b, i) => ({ id: i, rawId: b.id, name: b.name || `Filial ${i + 1}` })),
    staff: staff.map((s) => ({ name: s.name, b: s.b })),
    shifts: sampleShifts,
    monitorShifts,
    accounts,
    events,
    summary,
    at: now,
  };
}

type SaharAdminMode = 'home' | 'kassa' | 'kassirlar' | 'kpi' | 'nazorat' | 'smena';

function buildBootstrapScript(routeMode: SaharAdminMode): string {
  const modeJson = JSON.stringify(routeMode);
  return `<script id="sahar-bridge-bootstrap">(function(){
var MODE=${modeJson};
try{document.documentElement.dataset.saharMode=MODE;}catch(e){}
var inFrame=false;
try{inFrame=window.self!==window.top;}catch(e){inFrame=true;}
if(!inFrame){
  var back=document.createElement('a');
  back.href='/';
  back.textContent='← Do‘kon';
  back.style.cssText='position:fixed;right:14px;bottom:76px;z-index:9999;background:rgba(23,31,48,.88);backdrop-filter:blur(8px);color:#fff;font:600 11.5px/1 system-ui,sans-serif;padding:8px 12px;border-radius:999px;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.22);border:1px solid rgba(255,255,255,.16);opacity:.86;transition:opacity .15s';
  back.onmouseenter=function(){back.style.opacity='1';};
  back.onmouseleave=function(){back.style.opacity='.86';};
  document.addEventListener('DOMContentLoaded',function(){document.body.appendChild(back);});
}

function navigateToMode(){
  if(MODE==='home')return;
  var steps=0;
  var timer=setInterval(function(){
    if(++steps>80)return clearInterval(timer);
    var q=function(s){return document.querySelector(s);};
    if(MODE==='kassa'){
      if(q('.stage931')||q('iframe[title="Sahar POS"]'))return clearInterval(timer);
      var posBtn=q('[data-entry$="-pos_workstation"]');
      if(posBtn){posBtn.click();return;}
      if(!q('html[data-nav69=open]')){var hp=q('.hamb');if(hp)hp.click();}
      else {var ep=q('.mini61 .collapse61')||q('.expandAll61[aria-pressed=false]');if(ep)ep.click();}
    }else if(MODE==='kassirlar'||MODE==='kpi'){
      if(q('.report925')){clearInterval(timer);q('.report925').scrollIntoView();return;}
      var t1=[].slice.call(document.querySelectorAll('.firms>.tabs button')).find(function(x){return x.textContent==='Kassirlar savdosi';});
      if(t1)t1.click();
      else {
        var empBtn=q('[data-entry$="-pos_employees"]');
        if(empBtn)empBtn.click();
        else if(!q('html[data-nav69=open]')){var h1=q('.hamb');if(h1)h1.click();}
        else {var e1=q('.mini61 .collapse61')||q('.expandAll61[aria-pressed=false]');if(e1)e1.click();}
      }
    }else if(MODE==='nazorat'){
      if(q('.watch937')){clearInterval(timer);q('.watch937').scrollIntoView();return;}
      var t2=[].slice.call(document.querySelectorAll('.firms>.tabs button')).find(function(x){return x.textContent==='Kassa xavfsizligi';});
      if(t2)t2.click();
      else {
        var empBtn2=q('[data-entry$="-pos_employees"]');
        if(empBtn2)empBtn2.click();
        else if(!q('html[data-nav69=open]')){var h2=q('.hamb');if(h2)h2.click();}
        else {var e2=q('.mini61 .collapse61')||q('.expandAll61[aria-pressed=false]');if(e2)e2.click();}
      }
    }else if(MODE==='smena'){
      if(q('.hand934'))return clearInterval(timer);
      if(q('.closeShift')){q('.closeShift').click();return clearInterval(timer);}
      var cashBtn=q('[data-entry$="-cashiers"]');
      if(cashBtn)cashBtn.click();
      else if(!q('html[data-nav69=open]')){var h3=q('.hamb');if(h3)h3.click();}
      else {var e3=q('.mini61 .collapse61')||q('.expandAll61[aria-pressed=false]');if(e3)e3.click();}
    }
  },120);
}

var adminToken='';
try{
  adminToken=localStorage.getItem('sahar_admin_auth_token')||localStorage.getItem('sahar_admin_token')||sessionStorage.getItem('sahar_admin_auth_token')||sessionStorage.getItem('sahar_admin_token')||'';
}catch(e){}

if(adminToken){
  fetch('/api/auth/sahar-exchange',{
    method:'POST',
    headers:{'Content-Type':'application/json','Authorization':'Bearer '+adminToken,'X-Admin-Token':adminToken}
  }).then(function(r){return r.ok?r.json():null;}).then(function(auth){
    if(!auth||!auth.access_token)return;
    var hdr={'Authorization':'Bearer '+auth.access_token};
    // Wire global helpers directly to the live Express bridge token
    window.control929=function(body){
      return fetch(body?'/api/v1/pos/control/limit':'/api/v1/pos/control',{
        method:body?'POST':'GET',
        headers:body?Object.assign({'Content-Type':'application/json'},hdr):hdr,
        body:body?JSON.stringify(body):undefined
      }).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();});
    };
    window.monitor928=function(day){
      return fetch('/api/v1/pos/shifts?day='+encodeURIComponent(day),{headers:hdr})
        .then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();});
    };
    window.lookup926=function(code){
      return fetch('/api/v1/pos/sales?code='+encodeURIComponent(code),{headers:hdr})
        .then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();});
    };
    window.manager929=function(body){
      return fetch('/api/v1/users',{
        method:'POST',
        headers:Object.assign({'Content-Type':'application/json'},hdr),
        body:JSON.stringify(body)
      }).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();});
    };
    return fetch('/api/v1/live-bootstrap',{headers:hdr}).then(function(r){return r.ok?r.json():null;}).then(function(live){
      if(!live)return;
      if(MODE==='kpi')window.kpi936=true;
      if(live.shifts&&live.shifts.length>0||live.staff&&live.staff.length>0){
        window.sample935={staff:live.staff,shifts:live.shifts,now:live.at};
      }
      window.watch937={
        accounts:live.accounts||[],
        shifts:live.monitorShifts||[],
        events:live.events||[],
        at:live.at||Date.now(),
        warnings:(live.summary&&live.summary.warnings)||0
      };
    });
  }).catch(function(){}).finally(function(){
    if(document.readyState==='complete')navigateToMode();
    else window.addEventListener('load',navigateToMode);
  });
}else{
  window.addEventListener('load',navigateToMode);
}
})();</script>`;
}

export function mountSaharAdminBridge(app: Express, deps: SaharAdminBridgeDeps): void {
  const {
    db,
    authenticateStaffRequest,
    verifyPassword,
    getSuperAdminLogin,
    getSuperAdminTelegramId,
    getSuperAdminPasswordHash,
  } = deps;

  let cachedHtml: string | null = null;
  const loadStaticHtml = (): string | null => {
    if (cachedHtml) return cachedHtml;
    try {
      if (fs.existsSync(STATIC_HTML_PATH)) {
        cachedHtml = fs.readFileSync(STATIC_HTML_PATH, 'utf8');
        return cachedHtml;
      }
    } catch {}
    return null;
  };

  const serveSaharAdmin = (mode: SaharAdminMode) => (req: Request, res: Response) => {
    const html = loadStaticHtml();
    if (!html) {
      res.status(404).type('text/plain').send('Sahar Admin 9.3.7 index.html not found');
      return;
    }
    const script = buildBootstrapScript(mode);
    const injected = html.includes('<body><div id=root>')
      ? html.replace('<body><div id=root>', () => `<body>${script}<div id=root>`)
      : html.replace('<body>', () => `<body>${script}`);
    res
      .status(200)
      .set({
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      })
      .send(injected);
  };

  // Serve updated Sahar Admin 9.3.7 dashboards & Kassa (POS) views
  app.get('/sahar-admin', serveSaharAdmin('home'));
  app.get('/sahar-admin/', serveSaharAdmin('home'));
  app.get('/sahar-admin/kassa', serveSaharAdmin('kassa'));
  app.get('/sahar-admin/pos', serveSaharAdmin('kassa'));
  app.get('/sahar-admin/kassirlar', serveSaharAdmin('kassirlar'));
  app.get('/sahar-admin/kpi', serveSaharAdmin('kpi'));
  app.get('/sahar-admin/nazorat', serveSaharAdmin('nazorat'));
  app.get('/sahar-admin/smena', serveSaharAdmin('smena'));

  // Auth middleware for /api/v1/* (accepts bridge JWT OR existing SAHAR.UZ staff session)
  const requireBridgeAuth = (req: Request, res: Response, next: NextFunction) => {
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (bearer) {
      const payload = verifyToken(bearer);
      if (payload) {
        if (payload.jti.startsWith('local-') && !loadState().users.some(u =>
            u.enabled && u.username === payload.sub && u.role === payload.role &&
            payload.jti.startsWith('local-' + (u.version || 0) + '-'))) {
          res.sendStatus(401); return;
        }
        (req as any).bridgeUser = { username: payload.sub, role: payload.role, jti: payload.jti };
        return next();
      }
    }
    // Also accept an authenticated root SAHAR.UZ staff/admin request directly
    const staff = authenticateStaffRequest(req);
    if (staff.valid && staff.user && mapRoleToSaharAdmin(staff.user.role) !== 'VIEWER') {
      const mappedRole = mapRoleToSaharAdmin(staff.user.role);
      (req as any).bridgeUser = {
        username: String(staff.user.username || staff.user.name || staff.user.id || 'admin'),
        role: mappedRole,
        jti: `staff-${staff.user.id || 'session'}`,
      };
      return next();
    }
    res.status(401).json({ error: 'Unauthorized' });
  };

  const requireBridgeAdmin = (req: Request, res: Response, next: NextFunction) => {
    requireBridgeAuth(req, res, () => {
      const u = (req as any).bridgeUser;
      if (u?.role === 'ADMIN' || (u?.role === 'MANAGER' && !req.path.startsWith('/api/v1/users'))) return next();
      res.status(403).json({ error: 'Forbidden' });
    });
  };

  const requireReports = (req: Request, res: Response, next: NextFunction) =>
    requireBridgeAuth(req, res, () => {
      if ((req as any).bridgeUser.role === 'CASHIER') return res.sendStatus(403);
      next();
    });

  const requireOperator = (req: Request, res: Response, next: NextFunction) =>
    requireBridgeAuth(req, res, () => {
      const {role, username} = (req as any).bridgeUser;
      if (!['CASHIER','ADMIN','MANAGER'].includes(role)) return res.sendStatus(403);
      if (role === 'CASHIER') {
        const worker = loadState().users.find(u => u.username === username && u.role === 'CASHIER');
        const account = worker ? null : buildLiveData(db, loadState()).accounts.find(a => a.username === username);
        if (!worker && !account) return res.sendStatus(403);
        if (Number(req.body?.site) !== (worker?.siteId ?? account?.site_id) ||
            (req.path.endsWith('/sales') && Number(req.body?.employee) !== (worker?.employeeId ?? account?.employee_id))) return res.sendStatus(403);
        (req as any).workerName = worker?.fullName ?? account?.full_name;
      }
      next();
    });

  // Exchange an existing authenticated root SAHAR.UZ session for a Sahar Admin 9.3.7 Bearer token
  app.post('/api/auth/sahar-exchange', (req: Request, res: Response) => {
    const staff = authenticateStaffRequest(req);
    if (!staff.valid || !staff.user || mapRoleToSaharAdmin(staff.user.role) === 'VIEWER') {
      res.status(401).json({ error: 'Invalid session' });
      return;
    }
    const role = mapRoleToSaharAdmin(staff.user.role);
    const username = String(staff.user.username || staff.user.name || staff.user.id || 'admin');
    const jti = crypto.randomUUID();
    const token = signToken({
      sub: username,
      role,
      jti,
      exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
    });
    res.json({
      access_token: token,
      expires_in: TOKEN_TTL_SECONDS,
      role,
      token_type: 'Bearer',
    });
  });

  // Standard Sahar Admin 9.3.7 login endpoint (verified against real SAHAR.UZ credentials)
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Too many login attempts' });
      return;
    }

    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!username || !password || Buffer.byteLength(password, 'utf8') > 72) {
      res.status(400).json({ error: 'Invalid credentials format' });
      return;
    }

    const lower = username.toLowerCase();
    let matchedRole: 'ADMIN' | 'VIEWER' | 'MANAGER' | 'CASHIER' | null = null;
    let matchedSub = username;
    let localPrefix = '';

    // 1. Check authoritative Super Admin
    const superLogin = (getSuperAdminLogin() || '').toLowerCase();
    const superTg = (getSuperAdminTelegramId() || '').toLowerCase();
    const superHash = getSuperAdminPasswordHash();
    if (
      superHash &&
      ((superLogin && lower === superLogin) || (superTg && lower === superTg) || lower === 'admin') &&
      verifyPassword(password, superHash)
    ) {
      matchedRole = 'ADMIN';
      matchedSub = username;
    }

    // 2. Check regular admins in live DB
    if (!matchedRole) {
      const admins: any[] = typeof db.getAdmins === 'function' ? db.getAdmins() : [];
      const admin = admins.find(
        (a) =>
          a.is_active !== false &&
          a.status !== 'Nofaol' &&
          (String(a.username || '').toLowerCase() === lower ||
            (a.phone && String(a.phone).replace(/\s+/g, '').toLowerCase() === lower.replace(/\s+/g, '')))
      );
      const hash = admin?.password_hash || admin?.pin;
      if (admin && mapRoleToSaharAdmin(admin.role) !== 'VIEWER' && hash && verifyPassword(password, String(hash))) {
        matchedRole = mapRoleToSaharAdmin(admin.role);
        matchedSub = String(admin.username || admin.name);
      }
    }

    // 3. Check bridge-created users (e.g. cashiers/managers added inside Sahar Admin 9.3.7)
    if (!matchedRole) {
      const state = loadState();
      const bUser = state.users.find((u) => u.username.toLowerCase() === lower && u.enabled);
      if (bUser && bUser.passwordHash && verifyBridgePassword(password, bUser.passwordHash)) {
        matchedRole = bUser.role;
        localPrefix = 'local-' + (bUser.version || 0) + '-';
        matchedSub = bUser.username;
      }
    }

    if (!matchedRole) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    loginAttempts.delete(ip);
    const token = signToken({
      sub: matchedSub,
      role: matchedRole,
      jti: localPrefix + crypto.randomUUID(),
      exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
    });
    res.json({
      access_token: token,
      expires_in: TOKEN_TTL_SECONDS,
      role: matchedRole,
      token_type: 'Bearer',
    });
  });

  // Live bootstrap endpoint (authenticated)
  app.get('/api/v1/live-bootstrap', requireReports, (_req: Request, res: Response) => {
    const state = loadState();
    res.json(buildLiveData(db, state, tashkentDay()));
  });

  // Snapshot sync endpoints (SyncController.java parity)
  app.get('/api/v1/snapshot', requireReports, (_req: Request, res: Response) => {
    const state = loadState();
    res.json({
      revision: state.revision,
      saved_by: state.saved_by,
      changed_at: state.changed_at,
      data: JSON.stringify(state.snapshot || {}),
    });
  });

  app.get('/api/v1/snapshot/history', requireReports, (_req: Request, res: Response) => {
    const state = loadState();
    res.json(
      state.history
        .slice(0, 30)
        .map((h) => ({
          revision: h.revision,
          saved_by: h.saved_by,
          changed_at: h.changed_at,
          archived_at: h.changed_at,
        }))
    );
  });

  app.get('/api/v1/snapshot/history/:revision', requireReports, (req: Request, res: Response) => {
    const rev = Number(req.params.revision);
    const state = loadState();
    const hit = state.history.find((h) => h.revision === rev);
    if (!hit) {
      res.status(404).json({ error: 'Snapshot revision not found' });
      return;
    }
    res.json(hit);
  });

  app.put('/api/v1/snapshot', requireBridgeAdmin, (req: Request, res: Response) => {
    const state = loadState();
    const rev = Number(req.body?.revision);
    const data = req.body?.data;
    if (!Number.isInteger(rev) || rev !== state.revision) {
      res.status(409).json({ error: 'Snapshot changed' });
      return;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length === 0) {
      res.status(400).json({ error: 'Invalid snapshot' });
      return;
    }
    const serialized = JSON.stringify(data);
    if (serialized.length > MAX_SNAPSHOT_BYTES) {
      res.status(400).json({ error: 'Snapshot too large' });
      return;
    }
    for (const [k, v] of Object.entries(data)) {
      if (!VALID_SNAPSHOT_KEY.test(k) || !v || typeof v !== 'object' || Array.isArray(v)) {
        res.status(400).json({ error: 'Invalid key or value' });
        return;
      }
    }
    if (state.revision > 0 && Object.keys(state.snapshot || {}).length > 0) {
      state.history.unshift({
        revision: state.revision,
        saved_by: state.saved_by,
        changed_at: state.changed_at,
        data: JSON.stringify(state.snapshot),
      });
      if (state.history.length > 30) state.history.length = 30;
    }
    state.snapshot = data;
    state.revision += 1;
    state.saved_by = (req as any).bridgeUser.username;
    state.changed_at = new Date().toISOString();
    saveState(state);
    res.json({ revision: state.revision });
  });

  // Users endpoints (UserController.java parity)
  app.get('/api/v1/users', requireBridgeAdmin, (_req: Request, res: Response) => {
    const state = loadState();
    const dbAdmins: any[] = typeof db.getAdmins === 'function' ? db.getAdmins() : [];
    const list = [
      ...dbAdmins.map((a) => ({
        username: String(a.username || a.name),
        role: mapRoleToSaharAdmin(a.role),
        enabled: a.is_active !== false && a.status !== 'Nofaol',
      })),
      ...state.users.map((u) => ({
        username: u.username,
        role: u.role,
        enabled: u.enabled,
      })),
    ];
    res.json(list);
  });

  app.post('/api/v1/users', requireBridgeAdmin, (req: Request, res: Response) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || '').toUpperCase();
    if (!/^[a-zA-Z0-9_.-]{3,100}$/.test(username) || password.length < 12 || Buffer.byteLength(password) > 72 || !['ADMIN', 'VIEWER', 'MANAGER'].includes(role)) {
      res.status(400).json({ error: 'Invalid user parameters' });
      return;
    }
    const state = loadState();
    if (state.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({ error: 'Username exists' });
      return;
    }
    state.users.push({
      username,
      role: role as 'ADMIN' | 'VIEWER' | 'MANAGER',
      enabled: true,
      passwordHash: safeHashPassword(password),
      discountLimit: 0,
    });
    appendAudit(state, (req as any).bridgeUser.username, 'Akkaunt yaratildi', `${username} · ${role}`);
    saveState(state);
    res.status(201).json({ username, role, enabled: true });
  });

  app.post('/api/v1/users/cashier', requireBridgeAdmin, (req: Request, res: Response) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const employeeId = Number(req.body?.employeeId ?? 0);
    const siteId = Number(req.body?.siteId ?? 0);
    const fullName = String(req.body?.fullName || '').trim();
    if (!/^[a-zA-Z0-9_.-]{3,100}$/.test(username) || password.length < 12 || Buffer.byteLength(password) > 72 || !fullName) {
      res.status(400).json({ error: 'Invalid cashier parameters' });
      return;
    }
    const state = loadState();
    if (state.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({ error: 'Username exists' });
      return;
    }
    state.users.push({
      username,
      role: 'CASHIER',
      enabled: true,
      passwordHash: safeHashPassword(password),
      employeeId,
      siteId,
      fullName,
      discountLimit: 5,
    });
    appendAudit(state, (req as any).bridgeUser.username, 'Kassir yaratildi', username);
    saveState(state);
    res.status(201).json({ username, employeeId });
  });

  app.get('/api/v1/users/cashier/me', requireBridgeAuth, (req: Request, res: Response) => {
    const username = (req as any).bridgeUser.username;
    const state = loadState();
    const found = state.users.find((u) => u.username === username);
    if (found && found.role === 'CASHIER') {
      res.json({
        username: found.username,
        employee_id: found.employeeId ?? 0,
        site_id: found.siteId ?? 0,
        full_name: found.fullName || found.username,
      });
      return;
    }
    const live = buildLiveData(db, state);
    const emp = live.accounts.find((a) => a.username === username);
    if (!emp) {
      res.status(403).json({ error: 'Not a cashier account' });
      return;
    }
    res.json({
      username: emp.username,
      employee_id: emp.employee_id,
      site_id: emp.site_id,
      full_name: emp.full_name,
    });
  });

  app.patch('/api/v1/users/:username/enabled', requireBridgeAdmin, (req: Request, res: Response) => {
    const username = String(req.params.username || '');
    if (username === 'admin') {
      res.status(400).json({ error: 'Bootstrap administrator is protected' });
      return;
    }
    const state = loadState();
    const user = state.users.find((u) => u.username === username);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (typeof req.body?.enabled !== 'boolean') { res.sendStatus(400); return; }
    user.version = (user.version || 0) + 1;
    user.enabled = req.body.enabled;
    saveState(state);
    res.json({ username, enabled: user.enabled });
  });

  app.put('/api/v1/users/:username/password', requireBridgeAdmin, (req: Request, res: Response) => {
    const username = String(req.params.username || '');
    const password = String(req.body?.password || '');
    if (password.length < 12 || Buffer.byteLength(password) > 72) {
      res.status(400).json({ error: 'Invalid password length' });
      return;
    }
    const state = loadState();
    const user = state.users.find((u) => u.username === username);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    user.version = (user.version || 0) + 1;
    user.passwordHash = safeHashPassword(password);
    saveState(state);
    res.json({ username, updated: true });
  });

  // POS control endpoints (PosControl.java parity)
  app.get('/api/v1/pos/control', requireReports, (_req: Request, res: Response) => {
    const state = loadState();
    const live = buildLiveData(db, state);
    res.json({
      accounts: live.accounts,
      events: live.events,
    });
  });

  app.post('/api/v1/pos/control/enter', requireBridgeAuth, (req: Request, res: Response) => {
    const actor = (req as any).bridgeUser.username;
    const jti = (req as any).bridgeUser.jti;
    const state = loadState();
    const existing = state.leases[actor];
    if (existing && existing.expiresAt > Date.now() && existing.sessionId !== jti) {
      appendAudit(state, actor, 'Takroriy kirish bloklandi', 'Akkaunt boshqa kassada ochiq');
      saveState(state);
      res.status(409).json({ error: 'Active session exists on another register' });
      return;
    }
    state.leases[actor] = { actor, sessionId: jti, expiresAt: Date.now() + LEASE_TTL_MS };
    appendAudit(state, actor, 'Kassaga kirish', 'Sessiya ochildi');
    saveState(state);
    const u = state.users.find((x) => x.username === actor);
    res.json({ discount_limit: u?.discountLimit ?? 5, campaigns: [] });
  });

  app.post('/api/v1/pos/control/renew', requireBridgeAuth, (req: Request, res: Response) => {
    const actor = (req as any).bridgeUser.username;
    const jti = (req as any).bridgeUser.jti;
    const state = loadState();
    const lease = state.leases[actor];
    if (!lease || lease.sessionId !== jti || lease.expiresAt <= Date.now()) {
      res.status(403).json({ error: 'No active lease' });
      return;
    }
    lease.expiresAt = Date.now() + LEASE_TTL_MS;
    saveState(state);
    const u = state.users.find((x) => x.username === actor);
    res.json({ discount_limit: u?.discountLimit ?? 5, campaigns: [] });
  });

  app.post('/api/v1/pos/control/leave', requireBridgeAuth, (req: Request, res: Response) => {
    const actor = (req as any).bridgeUser.username;
    const jti = (req as any).bridgeUser.jti;
    const state = loadState();
    if (state.leases[actor]?.sessionId === jti) {
      delete state.leases[actor];
      appendAudit(state, actor, 'Kassadan chiqish', 'Sessiya yopildi');
      saveState(state);
    }
    res.json({ ok: true });
  });

  app.post('/api/v1/pos/control/limit', requireBridgeAdmin, (req: Request, res: Response) => {
    const employee = Number(req.body?.employee);
    const percent = Number(req.body?.percent);
    if (!Number.isInteger(employee) || employee < 0 || !Number.isInteger(percent) || percent < 0 || percent > 100) {
      res.status(400).json({ error: 'Invalid limit' });
      return;
    }
    const state = loadState();
    let user = state.users.find((u) => u.employeeId === employee);
    if (!user) {
      const live = buildLiveData(db, state);
      const emp = live.accounts.find((a) => a.employee_id === employee);
      if (!emp) {
        res.status(404).json({ error: 'Employee not found' });
        return;
      }
      user = {
        username: emp.username,
        role: 'CASHIER',
        enabled: true,
        employeeId: emp.employee_id,
        siteId: 0,
        fullName: emp.full_name,
        discountLimit: percent,
      };
      state.users.push(user);
    } else {
      user.discountLimit = percent;
    }
    appendAudit(state, (req as any).bridgeUser.username, 'Chegirma limiti', `${user.username} · ${percent}%`);
    saveState(state);
    res.json({ percent });
  });

  app.post('/api/v1/pos/control/approve', requireBridgeAdmin, (req: Request, res: Response) => {
    const { saleId, actor, amount, cash, reason } = req.body || {};
    if (!saleId || !actor || !validRefund(req.body)) {
      res.status(400).json({ error: 'Invalid approval payload' });
      return;
    }
    const state = loadState();
    const sale = state.sales.find(x => x.sale_id === saleId);
    const worker = state.users.find(u => u.username === actor && u.role === 'CASHIER' && u.enabled);
    if (!sale || (worker ? worker.siteId !== sale.site_id : sale.actor !== actor) ||
        !refundable(state,sale,amount,cash)) { res.sendStatus(409); return; }
    const id = crypto.randomUUID();
    state.approvals.push({
      id,
      sale_id: String(saleId),
      actor: String(actor),
      approver: (req as any).bridgeUser.username,
      amount: Number(amount),
      cash: Number(cash),
      reason: String(reason),
      used_at: null,
    });
    appendAudit(state, (req as any).bridgeUser.username, 'Qaytarishga ruxsat', `${actor} · ${amount} · ${id}`);
    saveState(state);
    res.json({ id, approver: (req as any).bridgeUser.username });
  });

  // POS sales endpoints (PosController.java parity)
  app.get('/api/v1/pos/sales', requireBridgeAuth, (req: Request, res: Response) => {
    const code = String(req.query.code || '').trim().toLowerCase();
    const state = loadState();
    const offlineSales: any[] = typeof db.getOfflineSales === 'function' ? db.getOfflineSales() : [];
    const combined = [
      ...state.sales,
      ...offlineSales.slice(-100).map((s) => ({
        sale_id: String(s.id || s.receipt_number || ''),
        receipt: String(s.receipt_number || s.receiptNumber || s.id || ''),
        actor: String(s.cashierName || s.cashier_name || 'kassir'),
        employee_id: 0,
        site_id: 0,
        full_name: String(s.cashierName || s.cashier_name || 'Kassir'),
        amount: Number(s.total_amount ?? s.totalAmount ?? s.total ?? 0),
        cash:
          String(s.payment_method || s.paymentMethod || '').toUpperCase() === 'CASH'
            ? Number(s.total_amount ?? s.totalAmount ?? s.total ?? 0)
            : Number(s.cash_amount ?? s.cashAmount ?? 0),
        received_at: s.createdAt || s.created_at || new Date().toISOString(),
        warning: null,
        position: 'Kassir',
        shift_number: s.shift_id || '',
      })),
    ];
    const filtered = code
      ? combined.filter(
          (s) =>
            String(s.receipt || '').toLowerCase() === code ||
            String(s.sale_id || '').toLowerCase().startsWith(code)
        )
      : combined;
    const principal = (req as any).bridgeUser;
    const visible = principal.role === 'CASHIER'
      ? filtered.filter(s => s.actor === principal.username && state.sales.includes(s))
      : filtered;
    res.json(visible.slice(0, 100));
  });

  app.post('/api/v1/pos/sales', requireOperator, (req: Request, res: Response) => {
    const { saleId, employee, site, shiftStart, receipt, amount, cash, detail } = req.body || {};
    if (!saleId || !receipt || !Number.isSafeInteger(Number(amount)) || Number(amount) <= 0 ||
        !Number.isSafeInteger(Number(cash ?? 0)) || Number(cash ?? 0) < 0 || Number(cash ?? 0) > Number(amount) || !detail || typeof detail !== 'object') {
      res.status(400).json({ error: 'Invalid sale payload' });
      return;
    }
    const state = loadState();
    const existing = state.sales.find((s) => s.sale_id === String(saleId));
    if (existing) {
      if (existing.actor !== (req as any).bridgeUser.username || existing.receipt !== String(receipt) ||
          existing.amount !== Number(amount) || existing.cash !== Number(cash ?? 0) ||
          existing.employee_id !== Number(employee ?? 0) || existing.site_id !== Number(site ?? 0) ||
          JSON.stringify(existing.detail) !== JSON.stringify(detail)) {
        res.status(409).json({error:'Sale ID conflict'}); return;
      }
      res.json({ saleId, created: false });
      return;
    }
    const actor = (req as any).bridgeUser.username;
    state.sales.unshift({
      sale_id: String(saleId),
      receipt: String(receipt),
      actor,
      employee_id: Number(employee ?? 0),
      site_id: Number(site ?? 0),
      shift_start: Number(shiftStart ?? Date.now()),
      full_name: (req as any).workerName || actor,
      amount: Number(amount),
      cash: Number(cash ?? 0),
      received_at: new Date().toISOString(),
      detail,
      warning: null,
      position: String(detail.position || 'Kassir'),
      shift_number: String(detail.shift || ''),
    });
    appendAudit(state, actor, 'Savdo', `${receipt} · ${amount} · ${saleId}`);
    saveState(state);
    res.json({ saleId, created: true });
  });

  // Shifts monitoring & saving (ShiftController.java parity)
  app.get('/api/v1/pos/shifts', requireReports, (req: Request, res: Response) => {
    const day = String(req.query.day || tashkentDay());
    const state = loadState();
    const live = buildLiveData(db, state, day);
    res.json({
      shifts: live.monitorShifts,
      summary: live.summary,
    });
  });

  app.post('/api/v1/pos/shifts', requireOperator, (req: Request, res: Response) => {
    const { started, site, opening, ended, counted, difference, refunds } = req.body || {};
    if (!Number.isSafeInteger(Number(started)) || Number(started) <= 0 ||
        !Number.isSafeInteger(Number(opening ?? 0)) || Number(opening ?? 0) < 0 ||
        (ended != null && (!Number.isSafeInteger(Number(ended)) || Number(ended) < Number(started)))) {
      res.status(400).json({ error: 'Invalid shift payload' });
      return;
    }
    const actor = (req as any).bridgeUser.username;
    if (!Array.isArray(refunds ?? []) || (refunds?.length ?? 0) > 2000 ||
        !Number.isSafeInteger(site) || site < 0 || !Number.isSafeInteger(started) ||
        (ended == null ? counted != null || difference != null :
         !Number.isSafeInteger(ended) || !Number.isSafeInteger(counted) || counted < 0 || !Number.isSafeInteger(difference))) {
      res.sendStatus(400); return;
    }
    const original = loadState();
    const state = {...original, shifts:original.shifts.map(x=>({...x})), events:[...original.events],
      approvals:original.approvals.map(x=>({...x})), refunds:[...original.refunds]};
    let shift = state.shifts.find((s) => s.actor === actor && s.started === Number(started));
    const closed = shift?.ended != null;
    if (shift && (shift.site_id !== site || shift.opening !== Number(opening ?? 0) ||
        (closed && (shift.ended !== ended || shift.counted !== counted || shift.difference !== difference)))) {
      res.sendStatus(409); return;
    }
    if (!shift) {
      shift = {
        actor,
        started: Number(started),
        site_id: Number(site ?? 0),
        full_name: (req as any).workerName || actor,
        opening: Number(opening ?? 0),
        ended: ended ?? null,
        counted: counted ?? null,
        difference: difference ?? null,
        last_seen: Date.now(),
      };
      state.shifts.push(shift);
      appendAudit(state, actor, 'Smena ochildi', `${started} · ${opening}`);
    } else if (shift.ended == null) {
      shift.ended = ended ?? null;
      shift.counted = counted ?? null;
      shift.difference = difference ?? null;
      shift.last_seen = Date.now();
      if (ended != null) {
        appendAudit(state, actor, 'Smena yopildi', `${started} · Farq ${difference ?? 0}`);
      }
    }
    const failure = applyRefunds(state, shift, refunds ?? [], closed);
    if (failure) { res.sendStatus(failure); return; }
    saveState(state);
    res.json({
      started: shift.started,
      refunds: Array.isArray(refunds) ? refunds.length : 0,
      closed: shift.ended != null,
    });
  });

  app.post('/api/v1/pos/campaigns/reserve', requireBridgeAuth, (_req: Request, res: Response) => {
    res.status(409).json({ error: 'No active owner campaign in Express mode' });
  });
}
