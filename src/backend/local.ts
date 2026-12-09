// Demo data layer: everything lives in this browser's localStorage. There is no second person to talk to, so the
// demo lets you flip between seeing the store as a customer and as an admin (header button) and answers yourself.
import type { Backend, Message, PrivateInfo, Thread } from '../types';
import { state, hooks, viewer } from '../state';
import { refreshModal } from '../modal';
import { buildThreads, groupMessages, threadToRow } from './mapping';
import { seedDemo } from '../demo';
import { lsGet, lsSet, newId } from '../util';

/** The demo's one admin, as seen by customers' threads. */
export const DEMO_ADMIN = 'demo-admin';

const persistListings = () => lsSet('pg-local', state.listings);
const persistChat = () => { lsSet('pg-threads', state.threads.map(threadToRow)); lsSet('pg-messages', Object.values(state.messages).flat()); };
const rebuildThreads = () => { state.threads = buildThreads(state.threads.map(threadToRow), state.messages, viewer()); };
const chatChanged = () => { persistChat(); hooks.updateMsgBadge(); refreshModal(); };

/** Switch the demo between customer and admin view. */
export function setDemoRole(admin: boolean) {
  state.isAdmin = admin;
  lsSet('pg-admin', admin);
  rebuildThreads();
  hooks.updateAdmin(); hooks.updateMe(); hooks.updateMsgBadge(); hooks.renderAll(); refreshModal();
}

export const localBackend: Backend = {
  async save(l) {
    state.listings = state.listings.filter((x) => x.id !== l.id).concat(l);
    persistListings();
    hooks.renderAll();
    refreshModal();
  },
  async remove(l) {
    state.listings = state.listings.filter((x) => x.id !== l.id);
    persistListings();
    hooks.renderAll();
    refreshModal();
  },
  async setPhotos(id, arr) {
    const m = lsGet<Record<string, string[]>>('pg-photos', {});
    if (arr.length) m[id] = arr; else delete m[id];
    lsSet('pg-photos', m);
  },
  async getPrivate(id) { return lsGet<Record<string, PrivateInfo>>('pg-private', {})[id] || {}; },
  async savePrivate(id, p) {
    const m = lsGet<Record<string, PrivateInfo>>('pg-private', {});
    if (p.imei || p.cost != null || p.note) m[id] = p; else delete m[id];
    lsSet('pg-private', m);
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
  async saveFavs(a) { lsSet('pg-favs', a); },
  async saveSearches(a) { lsSet('pg-searches', a); },
  async openThread(listingId) {
    if (!state.listings.some((x) => x.id === listingId)) throw new Error('That phone is no longer available.');
    const have = state.threads.find((t) => t.listingId === listingId && t.customerId === state.myId);
    if (have) return have.id;
    const t: Thread = { id: newId('t'), listingId, customerId: state.myId, createdAt: Date.now(), lastAt: Date.now(), last: '', lastFromStore: false, unread: 0 };
    state.threads.push(t);
    persistChat();
    return t.id;
  },
  async loadMessages() { /* everything is already in memory */ },
  async sendMessage(threadId, body) {
    const m: Message = { id: String(Date.now()), threadId, senderId: state.isAdmin ? DEMO_ADMIN : state.myId, body: body.trim(), ts: Date.now(), read: false };
    (state.messages[threadId] ??= []).push(m);
    rebuildThreads();
    chatChanged();
  },
  async markRead(threadId) {
    for (const m of state.messages[threadId] ?? []) if (state.isAdmin ? m.senderId !== DEMO_ADMIN : m.senderId === DEMO_ADMIN) m.read = true;
    rebuildThreads();
    chatChanged();
  },
  async deleteThread(threadId) {
    state.threads = state.threads.filter((t) => t.id !== threadId);
    delete state.messages[threadId];
    chatChanged();
  },
  async team() { return [{ id: DEMO_ADMIN, email: 'you (demo admin)', name: state.profiles[state.myId]?.name }]; },
  async setAdmin() { throw new Error('The offline demo has a single admin: you.'); },
  async deleteMine() {
    delete state.profiles[state.myId];
    state.favs = [];
    state.searches = [];
    state.threads = []; state.messages = {};
    hooks.updateMsgBadge();
    for (const k of ['pg-profile', 'pg-favs', 'pg-searches', 'pg-threads', 'pg-messages']) {
      try { localStorage.removeItem(k); } catch { /* ignore */ }
    }
    hooks.updateMe();
    hooks.updateFavBadge();
    hooks.renderAll();
  },
};

/** Load the demo world into `state` (seeded sample stock unless this browser already has its own). */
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
  state.profiles = p ? { [me]: p } : {};
  state.profilesReady = true;
  state.favs = lsGet<string[]>('pg-favs', []);
  state.searches = lsGet('pg-searches', []);
  state.admins = new Set([DEMO_ADMIN]);
  state.isAdmin = lsGet<boolean>('pg-admin', false);
  state.messages = groupMessages(lsGet<Message[]>('pg-messages', []));
  state.threads = buildThreads(lsGet('pg-threads', []), state.messages, viewer());
}
