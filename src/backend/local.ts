// Demo data layer: everything lives in this browser's localStorage (keys pg-*, same as the old single-file page).
import type { Backend, Report } from '../types';
import { state, hooks } from '../state';
import { DEMO_PROFILES, DEMO_REVIEWS, seedDemo } from '../demo';
import { lsGet, lsSet, newId } from '../util';

const persistListings = () => lsSet('pg-local', state.listings);

export const localBackend: Backend = {
  async save(l) {
    state.listings = state.listings.filter((x) => x.id !== l.id).concat(l);
    persistListings();
    hooks.renderAll();
  },
  async remove(l) {
    state.listings = state.listings.filter((x) => x.id !== l.id);
    persistListings();
    hooks.renderAll();
  },
  async setPhotos(id, arr) {
    const m = lsGet<Record<string, string[]>>('pg-photos', {});
    if (arr.length) m[id] = arr; else delete m[id];
    lsSet('pg-photos', m);
  },
  async getPhotos(id) {
    return lsGet<Record<string, string[]>>('pg-photos', {})[id] || [];
  },
  async saveProfile(p) {
    state.profiles[state.myId] = p;
    lsSet('pg-profile', p);
    hooks.updateMe();
    hooks.renderAll();
  },
  async saveReview(sid, r) {
    const mine = { ...state.reviews[state.myId], [sid]: r };
    state.reviews[state.myId] = mine;
    lsSet('pg-reviews', { [state.myId]: mine });
  },
  async report(l, reason, detail) {
    const rep: Report = { id: newId('r'), listingId: l.id, model: l.model, sellerId: l.sellerId, reason, detail: (detail || '').slice(0, 300), by: state.myId, ts: Date.now() };
    const a = lsGet<Report[]>('pg-reports', []);
    a.push(rep);
    lsSet('pg-reports', a);
  },
  async hide(id) {
    state.hiddenIds.add(id);
    hooks.renderAll();
  },
  async clearReport() { /* the demo has no moderator inbox */ },
  async saveFavs(a) { lsSet('pg-favs', a); },
  async saveSearches(a) { lsSet('pg-searches', a); },
  async deleteMine() {
    state.listings = state.listings.filter((l) => l.sellerId !== state.myId);
    persistListings();
    delete state.profiles[state.myId];
    delete state.reviews[state.myId];
    state.favs = [];
    state.searches = [];
    for (const k of ['pg-profile', 'pg-favs', 'pg-searches', 'pg-photos', 'pg-reviews']) {
      try { localStorage.removeItem(k); } catch { /* ignore */ }
    }
    hooks.updateMe();
    hooks.updateFavBadge();
    hooks.renderAll();
  },
};

/** Load the demo world into `state` (seeded sample listings unless this browser already has its own). */
export function startLocal() {
  state.store = 'local';
  state.mode = 'local';
  state.seedMode = true;
  let listings = lsGet<typeof state.listings | null>('pg-local', null);
  if (!listings) { listings = seedDemo(); lsSet('pg-local', listings); }
  state.listings = listings;
  state.loaded = true;
  let me = lsGet<string | null>('pg-me', null);
  if (!me) { me = 'u' + Math.random().toString(36).slice(2); lsSet('pg-me', me); }
  state.myId = me;
  state.user = { id: me };
  const p = lsGet<typeof state.profiles[string] | null>('pg-profile', null);
  state.profiles = Object.assign({}, DEMO_PROFILES, p ? { [me]: p } : {});
  state.profilesReady = true;
  state.reviews = Object.assign({}, DEMO_REVIEWS, lsGet('pg-reviews', {}));
  state.favs = lsGet<string[]>('pg-favs', []);
  state.searches = lsGet('pg-searches', []);
}
