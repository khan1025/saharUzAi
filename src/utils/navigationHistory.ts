/**
 * Unified Navigation History Helpers (Single Source of Truth)
 * Supports SPA screens, Admin Engine sub-modules, and Branch Profile sub-views
 * without creating parallel routers or breaking Telegram WebApp hash data.
 */

export interface NavHistoryEntry<TScreen extends string = string> {
  index: number;
  screen: TScreen;
  params: Record<string, any>;
  scrollY?: number;
}

export interface BrowserNavState<TScreen extends string = string> {
  __saharNav: true;
  index: number;
  screen: TScreen;
  params: Record<string, any>;
}

export function normalizeAdminModuleSlug(raw?: string | null): string {
  const clean = String(raw || '').trim().replace(/^\/+|\/+$/g, '');
  if (!clean || clean === 'dashboard' || clean === 'engine' || clean === 'hub' || clean === 'admin-engine' || clean === 'admin_engine') {
    return 'dashboard';
  }
  return clean;
}

export function parseAdminEnginePath(pathname: string): { module: string; branchId: string | null } {
  const clean = String(pathname || '').replace(/\/+$/, '');
  const sub = clean.replace(/^\/admin-engine\/?/i, '').trim();
  if (!sub) {
    return { module: 'dashboard', branchId: null };
  }
  const parts = sub.split('/').filter(Boolean);
  const first = parts[0].toLowerCase();
  if (
    (first === 'branches' || first === 'filiallar' || first === 'locations' || first === 'addresses' || first === 'branch-management' || first === 'branch_management') &&
    parts.length >= 2
  ) {
    return {
      module: 'branches',
      branchId: decodeURIComponent(parts[1]),
    };
  }
  return {
    module: normalizeAdminModuleSlug(first),
    branchId: null,
  };
}

export function buildAdminEnginePath(module?: string | null, branchId?: string | null): string {
  const mod = normalizeAdminModuleSlug(module);
  if (mod === 'dashboard') return '/admin-engine';
  if (mod === 'branches' && branchId && String(branchId).trim()) {
    return `/admin-engine/branches/${encodeURIComponent(String(branchId).trim())}`;
  }
  return `/admin-engine/${encodeURIComponent(mod)}`;
}

export function preserveTelegramHash(hash?: string | null): string {
  const h = String(hash || '');
  return h.includes('tgWebAppData') ? h : '';
}

export function getNavRouteKey(screen: string, params: Record<string, any> = {}): string {
  if (screen === 'admin_engine') {
    const mod = normalizeAdminModuleSlug(params?.module);
    const branchId = params?.branchId ? String(params.branchId).trim() : '';
    return `admin_engine::${mod}::${branchId}`;
  }
  if (screen === 'catalog') {
    return `catalog::${String(params?.categoryId || '')}`;
  }
  if (screen === 'order_confirmation') {
    return `order_confirmation::${String(params?.orderId || '')}`;
  }
  return screen;
}

export function isBrowserNavState(state: any): state is BrowserNavState {
  return Boolean(
    state &&
      typeof state === 'object' &&
      state.__saharNav === true &&
      typeof state.index === 'number' &&
      typeof state.screen === 'string'
  );
}

/**
 * Pure stack transitions (tested independently in Node).
 */
export function pushHistoryEntry<TScreen extends string>(
  stack: NavHistoryEntry<TScreen>[],
  nextIndex: number,
  screen: TScreen,
  params: Record<string, any>,
  currentScrollY = 0
): { stack: NavHistoryEntry<TScreen>[]; pushed: boolean; entry: NavHistoryEntry<TScreen> } {
  const nextKey = getNavRouteKey(screen, params);
  const current = stack[stack.length - 1];

  // Reset to home root cleanly when navigating explicitly to home (avoid duplicate home push)
  if (screen === 'home') {
    if (current && current.screen === 'home') {
      return { stack: [current], pushed: false, entry: current };
    }
    const rootEntry: NavHistoryEntry<TScreen> = {
      index: nextIndex,
      screen,
      params: {},
      scrollY: 0,
    };
    return { stack: [rootEntry], pushed: true, entry: rootEntry };
  }

  // Deduplicate identical consecutive route keys (update params in place)
  if (current && getNavRouteKey(current.screen, current.params) === nextKey) {
    const updated: NavHistoryEntry<TScreen> = {
      ...current,
      params: { ...params },
    };
    return {
      stack: [...stack.slice(0, -1), updated],
      pushed: false,
      entry: updated,
    };
  }

  const savedPrev = current
    ? [...stack.slice(0, -1), { ...current, scrollY: currentScrollY }]
    : [];
  const nextEntry: NavHistoryEntry<TScreen> = {
    index: nextIndex,
    screen,
    params: { ...params },
    scrollY: 0,
  };
  return {
    stack: [...savedPrev, nextEntry],
    pushed: true,
    entry: nextEntry,
  };
}

export function resolvePopStateStack<TScreen extends string>(
  stack: NavHistoryEntry<TScreen>[],
  eventState: any,
  fallbackScreen: TScreen,
  fallbackParams: Record<string, any>
): { stack: NavHistoryEntry<TScreen>[]; restored: NavHistoryEntry<TScreen> } {
  // 1. Exact index match from our tagged browser history state
  if (isBrowserNavState(eventState)) {
    const matchIdx = stack.findIndex((item) => item.index === eventState.index);
    if (matchIdx >= 0) {
      const nextStack = stack.slice(0, matchIdx + 1);
      return { stack: nextStack, restored: nextStack[nextStack.length - 1] };
    }
    // Check if current top already represents the exact same route key (prevents stale duplicate push)
    const eventKey = getNavRouteKey(eventState.screen, eventState.params || {});
    const sameRouteIdx = stack.findIndex(
      (item) => getNavRouteKey(item.screen, item.params) === eventKey
    );
    if (sameRouteIdx >= 0) {
      const nextStack = stack.slice(0, sameRouteIdx + 1);
      const updated = { ...nextStack[nextStack.length - 1], index: eventState.index };
      nextStack[nextStack.length - 1] = updated;
      return { stack: nextStack, restored: updated };
    }
    // Forward button or reloaded history entry with valid tag
    const forwardEntry: NavHistoryEntry<TScreen> = {
      index: eventState.index,
      screen: eventState.screen as TScreen,
      params: { ...(eventState.params || {}) },
      scrollY: 0,
    };
    return { stack: [...stack, forwardEntry], restored: forwardEntry };
  }

  // 2. Untagged popstate: never blindly jump out of admin_engine to home!
  const current = stack[stack.length - 1];
  const fallbackKey = getNavRouteKey(fallbackScreen, fallbackParams);

  // If URL still points inside admin_engine, stay inside admin_engine
  if (fallbackScreen === 'admin_engine') {
    // Check if an earlier stack item matches this exact admin sub-route
    for (let i = stack.length - 2; i >= 0; i--) {
      if (getNavRouteKey(stack[i].screen, stack[i].params) === fallbackKey) {
        const nextStack = stack.slice(0, i + 1);
        return { stack: nextStack, restored: nextStack[nextStack.length - 1] };
      }
    }
    // Otherwise update current admin_engine entry without dropping to home
    const nextEntry: NavHistoryEntry<TScreen> = {
      index: current ? current.index : 0,
      screen: fallbackScreen,
      params: { ...fallbackParams },
      scrollY: 0,
    };
    const nextStack = stack.length > 0 ? [...stack.slice(0, -1), nextEntry] : [nextEntry];
    return { stack: nextStack, restored: nextEntry };
  }

  // 3. No previous internal entry: stay on current screen instead of forcing home
  if (stack.length <= 1) {
    const stay = current || {
      index: 0,
      screen: fallbackScreen,
      params: { ...fallbackParams },
      scrollY: 0,
    };
    return { stack: [stay], restored: stay };
  }

  // 4. Match previous item if available
  const prev = stack[stack.length - 2];
  if (prev && prev.screen === fallbackScreen) {
    const nextStack = stack.slice(0, -1);
    return { stack: nextStack, restored: nextStack[nextStack.length - 1] };
  }

  const nextEntry: NavHistoryEntry<TScreen> = {
    index: current ? current.index : 0,
    screen: fallbackScreen,
    params: { ...fallbackParams },
    scrollY: 0,
  };
  return { stack: [...stack.slice(0, -1), nextEntry], restored: nextEntry };
}
