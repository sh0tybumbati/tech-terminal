// Demo data layer: everything lives in this browser's localStorage (keys pg-*, same as the old single-file page).
import type { Backend, Message, Report, Thread } from '../types';
import { state, hooks } from '../state';
import { refreshModal } from '../modal';
import { buildThreads, groupMessages } from './mapping';
import { DEMO_PROFILES, DEMO_REVIEWS, seedDemo } from '../demo';
import { lsGet, lsSet, newId } from '../util';

const persistListings = () => lsSet('pg-local', state.listings);

// The demo keeps chats in this browser only. Demo sellers are samples, so nobody writes back.
const persistChat = () => { lsSet('pg-threads', state.threads.map((t) => ({ id: t.id, listing_id: t.listingId, buyer_id: t.buyerId, seller_id: t.sellerId, created_at: new Date(t.createdAt).toISOString() }))); lsSet('pg-messages', Object.values(state.messages).flat()); };
const rebuildThreads = () => {
  state.threads = buildThreads(
    state.threads.map((t) => ({ id: t.id, listing_id: t.listingId, buyer_id: t.buyerId, seller_id: t.sellerId, created_at: new Date(t.createdAt).toISOString() })),
    state.messages, state.myId);
};
const chatChanged = () => { persistChat(); hooks.updateMsgBadge(); refreshModal(); };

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
  async unhide(id) { state.hiddenIds.delete(id); hooks.renderAll(); },
  async dismissReports() { /* the demo has no moderator inbox */ },
  async suspend() { /* the demo has no moderators */ },
  async saveFavs(a) { lsSet('pg-favs', a); },
  async saveSearches(a) { lsSet('pg-searches', a); },
  async openThread(listingId) {
    const l = state.listings.find((x) => x.id === listingId);
    if (!l) throw new Error('That listing is no longer available.');
    if (l.sellerId === state.myId) throw new Error('That’s your own listing.');
    const have = state.threads.find((t) => t.listingId === listingId && t.buyerId === state.myId);
    if (have) return have.id;
    const t: Thread = { id: newId('t'), listingId, buyerId: state.myId, sellerId: l.sellerId, createdAt: Date.now(), lastAt: Date.now(), last: '', lastBy: '', unread: 0, sellerReplied: false };
    state.threads.push(t);
    persistChat();
    return t.id;
  },
  async loadMessages() { /* everything is already in memory */ },
  async sendMessage(threadId, body) {
    const m: Message = { id: String(Date.now()), threadId, senderId: state.myId, body: body.trim(), ts: Date.now(), read: false };
    (state.messages[threadId] ??= []).push(m);
    rebuildThreads();
    chatChanged();
  },
  async markRead(threadId) {
    for (const m of state.messages[threadId] ?? []) if (m.senderId !== state.myId) m.read = true;
    rebuildThreads();
    chatChanged();
  },
  async setBlocked(userId, blocked) {
    if (blocked) state.blocked.add(userId); else state.blocked.delete(userId);
    lsSet('pg-blocked', [...state.blocked]);
    refreshModal();
  },
  async deleteMine() {
    state.listings = state.listings.filter((l) => l.sellerId !== state.myId);
    persistListings();
    delete state.profiles[state.myId];
    delete state.reviews[state.myId];
    state.favs = [];
    state.searches = [];
    state.threads = []; state.messages = {}; state.blocked = new Set();
    hooks.updateMsgBadge();
    for (const k of ['pg-profile', 'pg-favs', 'pg-searches', 'pg-photos', 'pg-reviews', 'pg-threads', 'pg-messages', 'pg-blocked']) {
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
  state.messages = groupMessages(lsGet<Message[]>('pg-messages', []));
  state.threads = buildThreads(lsGet('pg-threads', []), state.messages, me);
  state.blocked = new Set(lsGet<string[]>('pg-blocked', []));
}
