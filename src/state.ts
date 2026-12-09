import type { Filters, Listing, Profile, Report, Reviews, SavedSearch } from './types';

export const CYCLE_MS = 8000;
export const EXP_MS = 30 * 864e5;

export const F0 = (): Filters => ({ min: '', max: '', conds: [], batt: '', unlocked: false, tested: false, photos: false, storage: '', brand: '', sort: 'new' });

export interface PanelState { brand: string | null; page: number; t0: number; hold: number }

/** All mutable app data lives here so modules can share it (ES module bindings are read-only for importers). */
export const state = {
  listings: [] as Listing[],
  loaded: false,
  seen: false,
  prevIds: new Set<string>(),
  store: null as null | 'local' | 'supabase',
  /** The signed-in person, or null for a visitor who is only browsing. The local demo always has one. */
  user: null as null | { id: string; email?: string },
  myId: '',
  mode: 'connecting' as 'connecting' | 'local' | 'live',
  isAdmin: false,
  profiles: {} as Record<string, Profile>,
  profilesReady: false,
  reviews: {} as Reviews,
  hiddenIds: new Set<string>(),
  reports: [] as Report[],
  favs: [] as string[],
  searches: [] as SavedSearch[],
  seedMode: false,
};

/** What the board is showing: search text, held brands, search page, filters, and the two platforms' own state. */
export const gate = {
  q: '',
  pins: [] as string[],
  sp: 0,
  paused: false,
  f: F0(),
  pn: [
    { brand: null, page: 0, t0: Date.now(), hold: 0 },
    { brand: null, page: 0, t0: Date.now() - 4000, hold: 0 },
  ] as [PanelState, PanelState],
};

export const photoCache: Record<string, string[]> = {};

/** Filled in by main.ts so data layers can refresh the UI without importing it (avoids import cycles). */
export const hooks = {
  renderAll: () => {},
  updateMe: () => {},
  updateFavBadge: () => {},
  updateAdmin: () => {},
};

export const live = (l: Listing) => l.status !== 'sold' && !state.hiddenIds.has(l.id) && (l.demo || Date.now() - l.createdAt < EXP_MS);
export const active = () => state.listings.filter(live);
export const expired = (l: Listing) => l.status !== 'sold' && !l.demo && Date.now() - l.createdAt >= EXP_MS;
export const myProfile = (): Profile | null => state.profiles[state.myId] || null;
export const sellerName = (l: Listing) => state.profiles[l.sellerId]?.name || l.seller || 'Seller';
export const sellerCity = (l: Listing) => l.city || state.profiles[l.sellerId]?.city || '';

export function ratingOf(id: string) {
  let s = 0, n = 0;
  for (const rv in state.reviews) {
    const r = state.reviews[rv]?.[id];
    if (r) { s += r.stars; n++; }
  }
  return { n, avg: n ? s / n : 0 };
}
