import { emptyShop } from './shop';
import type { Filters, Listing, Message, Profile, SavedSearch, Thread } from './types';

export const CYCLE_MS = 8000;
/** How long a removed phone can still be restored. */
export const REMOVED_KEEP_MS = 30 * 24 * 3600 * 1000;

export const F0 = (): Filters => ({ min: '', max: '', conds: [], batt: '', unlocked: false, tested: false, photos: false, storage: '', brand: '', sort: 'new' });

export interface PanelState { brand: string | null; page: number; t0: number; hold: number }

/** All mutable app data lives here so modules can share it (ES module bindings are read-only for importers). */
export const state = {
  listings: [] as Listing[],
  /** Phones the team removed in the last 30 days (admins only; customers' stock never includes them). */
  removed: [] as Listing[],
  /** The store's public details; empty until the team fills them in. */
  shop: emptyShop(),
  loaded: false,
  seen: false,
  prevIds: new Set<string>(),
  store: null as null | 'local' | 'supabase',
  /** The signed-in person, or null for a visitor who is only browsing. The local demo always has one. */
  user: null as null | { id: string; email?: string },
  myId: '',
  mode: 'connecting' as 'connecting' | 'local' | 'live',
  isAdmin: false,
  /** An admin with owner rights. Staff are admins who are not owners: no cost prices, no removing phones, no team changes. */
  isOwner: false,
  /** Signed in with a password, but this account uses an authenticator app and the code has not been entered yet. */
  mfaPending: false,
  /** My own profile, and (for admins) every customer's, by user id. */
  profiles: {} as Record<string, Profile>,
  profilesReady: false,
  /** The team's user ids. Only admins can read this; a customer's copy stays empty. */
  admins: new Set<string>(),
  favs: [] as string[],
  searches: [] as SavedSearch[],
  seedMode: false,
  threads: [] as Thread[],
  messages: {} as Record<string, Message[]>,
  /** Thread currently open on screen, so a new message in it does not also raise a toast. */
  viewingThread: null as string | null,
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
  updateMsgBadge: () => {},
};

export const live = (l: Listing) => l.status !== 'sold';
/** A hold that has run out no longer counts: the phone is for sale again. Returns how many changed. */
export function expireHolds(now = Date.now()): number {
  let n = 0;
  for (const l of state.listings) if (l.status === 'reserved' && l.holdUntil && l.holdUntil <= now) { l.status = 'active'; delete l.holdUntil; n++; }
  return n;
}
export const active = () => state.listings.filter(live);
export const myProfile = (): Profile | null => state.profiles[state.myId] || null;

/** Who is looking: lets message code tell "mine" from "the other side" for customers and admins alike. */
export const viewer = () => ({ me: state.myId, staff: state.isAdmin, admins: state.admins });
/** Was this message written by the store (any admin)? A customer only knows their own messages from the rest. */
export const fromStore = (m: Message) => (state.isAdmin ? state.admins.has(m.senderId) : m.senderId !== state.myId);
/** Is this message on my side of the conversation? Admins speak for the store as a whole. */
export const isMine = (m: Message) => (state.isAdmin ? state.admins.has(m.senderId) : m.senderId === state.myId);

export const unreadTotal = () => state.threads.reduce((n, t) => n + t.unread, 0);
