// Demo data layer: everything lives in this browser's localStorage. There is no second person to talk to, so the
// demo lets you flip between seeing the store as a customer and as an admin (header button) and answers yourself.
import type { ActivityEntry, Backend, Claim, Message, PrivateInfo, ShopInfo, Slip, Thread } from '../types';
import { cleanShop } from '../shop';
import { state, hooks, viewer } from '../state';
import { refreshModal } from '../modal';
import { buildThreads, groupMessages, threadToRow } from './mapping';
import { seedDemo } from '../demo';
import { lsGet, lsSet, newId } from '../util';
import { REMOVED_KEEP_MS, expireHolds } from '../state';

/** The demo's one admin, as seen by customers' threads. */
export const DEMO_ADMIN = 'demo-admin';

const persistListings = () => { lsSet('pg-local', state.listings); lsSet('pg-removed', state.removed); };
const persistChat = () => { lsSet('pg-threads', state.threads.map(threadToRow)); lsSet('pg-messages', Object.values(state.messages).flat()); };
const rebuildThreads = () => { state.threads = buildThreads(state.threads.map(threadToRow), state.messages, viewer()); };
const chatChanged = () => { persistChat(); hooks.updateMsgBadge(); refreshModal(); };

export type DemoRole = 'customer' | 'owner' | 'staff';
/** Switch the demo between the customer view and the owner or staff view of the team. */
export function setDemoRole(role: DemoRole) {
  state.isAdmin = role !== 'customer';
  state.isOwner = role === 'owner';
  lsSet('pg-role', role);
  rebuildThreads();
  hooks.updateAdmin(); hooks.updateMe(); hooks.updateMsgBadge(); hooks.renderAll(); refreshModal();
}

/** The demo keeps the same kind of activity log the database keeps for the live store. */
function logActivity(action: string, subject: string, detail?: string) {
  const log = lsGet<ActivityEntry[]>('pg-activity', []);
  log.unshift({ id: newId('a'), at: Date.now(), who: state.profiles[state.myId]?.name || 'You (demo admin)', action, subject, detail });
  lsSet('pg-activity', log.slice(0, 100));
}

/** Sample details so the demo shows what the page looks like. The live store starts empty. */
const DEMO_SHOP: ShopInfo = {
  address: 'Unit 12, Example Mall, Sample City (demo address)', mapUrl: '', phone: '0900 000 0000',
  hours: { mon: ['10:00', '19:00'], tue: ['10:00', '19:00'], wed: ['10:00', '19:00'], thu: ['10:00', '19:00'], fri: ['10:00', '19:00'], sat: ['10:00', '20:00'] },
  payments: ['Cash', 'GCash', 'Maya'], note: 'This is a demo. The real store fills in its own details.',
};

export const localBackend: Backend = {
  async save(l) {
    const old = state.listings.find((x) => x.id === l.id), subj = l.brand + ' ' + l.model;
    if (!old) logActivity('added', subj, 'PHP ' + l.price);
    else if (old.status !== l.status) logActivity(l.status === 'sold' ? 'marked sold' : l.status === 'reserved' ? 'put on hold' : 'put back on sale', subj);
    else if (old.price !== l.price) logActivity('changed the price', subj, `PHP ${old.price} to ${l.price}`);
    else if (old.createdAt !== l.createdAt) logActivity('moved to the top', subj);
    else logActivity('edited', subj);
    state.listings = state.listings.filter((x) => x.id !== l.id).concat(l);
    persistListings();
    hooks.renderAll();
    refreshModal();
  },
  async remove(l) {
    logActivity('removed', l.brand + ' ' + l.model, 'PHP ' + l.price);
    state.listings = state.listings.filter((x) => x.id !== l.id);
    state.removed = [{ ...l, removedAt: Date.now() }, ...state.removed.filter((x) => x.id !== l.id)];
    persistListings();
    hooks.renderAll();
    refreshModal();
  },
  async restore(l) {
    logActivity('restored', l.brand + ' ' + l.model, 'PHP ' + l.price);
    state.removed = state.removed.filter((x) => x.id !== l.id);
    const back = { ...l }; delete back.removedAt;
    state.listings = state.listings.filter((x) => x.id !== l.id).concat(back);
    persistListings();
    hooks.renderAll();
    refreshModal();
  },
  async purgeRemoved(ids) {
    const gone = state.removed.filter((x) => (ids ? ids.includes(x.id) : Date.now() - (x.removedAt ?? 0) > REMOVED_KEEP_MS));
    if (!gone.length) return;
    for (const l of gone) logActivity('deleted for good', l.brand + ' ' + l.model, 'PHP ' + l.price);
    state.removed = state.removed.filter((x) => !gone.includes(x));
    const m = lsGet<Record<string, string[]>>('pg-photos', {});
    for (const l of gone) delete m[l.id];
    lsSet('pg-photos', m);
    persistListings();
    refreshModal();
  },
  async refresh() { /* everything is already in this browser */ },
  async setPhotos(id, arr) {
    const m = lsGet<Record<string, string[]>>('pg-photos', {});
    if (arr.length) m[id] = arr; else delete m[id];
    lsSet('pg-photos', m);
  },
  async getPrivate(id) { return lsGet<Record<string, PrivateInfo>>('pg-private', {})[id] || {}; },
  async privateAll() { return lsGet<Record<string, PrivateInfo>>('pg-private', {}); },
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
  async slips() {
    const all = lsGet<Slip[]>('pg-slips', []);
    return (state.isAdmin ? all : all.filter((s) => s.customerId === state.myId)).sort((a, b) => b.soldAt - a.soldAt);
  },
  async issueSlip(s) {
    const l = state.listings.find((x) => x.id === s.listingId);
    if (!l) throw new Error('That phone is no longer in the stock');
    if (l.status === 'sold') throw new Error('That phone is already sold');
    const mine = s.customerId ? state.profiles[s.customerId] : undefined;
    const name = (mine?.name ?? s.name ?? '').trim();
    if (!name) throw new Error('Enter the buyer’s name');
    const priv = lsGet<Record<string, PrivateInfo>>('pg-private', {})[l.id];
    const now = Date.now();
    const slip: Slip = {
      id: newId('s'), code: 'TT-' + Math.random().toString(16).slice(2, 6).toUpperCase().padEnd(4, '0') + '-' + Math.random().toString(16).slice(2, 6).toUpperCase().padEnd(4, '0'),
      listingId: l.id, customerId: s.customerId, name, email: s.email?.trim() || undefined, brand: l.brand, model: l.model, storage: l.storage, color: l.color,
      imei: priv?.imei, price: l.price, soldAt: now, label: s.label || s.days + '-day store warranty', days: s.days, expiresAt: now + s.days * 86400000,
    };
    lsSet('pg-slips', [slip, ...lsGet<Slip[]>('pg-slips', [])]);
    await localBackend.save({ ...l, status: 'sold', soldAt: now });
    logActivity('issued a warranty pass', l.brand + ' ' + l.model, slip.code + ' for ' + name);
    return slip;
  },
  async voidSlip(id, reason, note, relist) {
    const all = lsGet<Slip[]>('pg-slips', []);
    const s = all.find((x) => x.id === id);
    if (!s) throw new Error('Pass not found');
    if (s.voidedAt) throw new Error('This pass is already void');
    if (!state.isOwner && Date.now() - s.soldAt > 24 * 3600_000) throw new Error('Only an owner can void a sale that is more than 24 hours old');
    s.voidedAt = Date.now(); s.voidReason = reason; s.voidNote = note.trim().slice(0, 300) || undefined; s.voidedBy = state.profiles[state.myId]?.name || 'You (demo admin)';
    lsSet('pg-slips', all);
    const l = s.listingId ? state.listings.find((x) => x.id === s.listingId) : undefined;
    if (relist && l && l.status === 'sold' && !all.some((o) => o.listingId === s.listingId && o.id !== s.id && !o.voidedAt)) await localBackend.save({ ...l, status: 'active', soldAt: undefined, holdUntil: undefined });
    logActivity('voided a warranty pass', s.brand + ' ' + s.model, s.code + ' (' + reason + ')');
    return s;
  },
  async claims(slipId) { return lsGet<Claim[]>('pg-claims', []).filter((c) => c.slipId === slipId).sort((a, b) => b.at - a.at); },
  async claimCounts() { const out: Record<string, number> = {}; for (const c of lsGet<Claim[]>('pg-claims', [])) out[c.slipId] = (out[c.slipId] ?? 0) + 1; return out; },
  async addClaim(slipId, note) {
    const s = lsGet<Slip[]>('pg-slips', []).find((x) => x.id === slipId);
    lsSet('pg-claims', [{ id: newId('c'), slipId, note: note.trim().slice(0, 500), by: state.profiles[state.myId]?.name || 'You (demo admin)', at: Date.now() }, ...lsGet<Claim[]>('pg-claims', [])]);
    if (s) logActivity('logged a warranty claim', s.brand + ' ' + s.model, s.code);
  },
  async shopInfo() { return state.shop; },
  async saveShopInfo(s) { state.shop = cleanShop(s); lsSet('pg-shop', state.shop); logActivity('changed the store details', 'Store information'); },
  async quickReplies() { const q = lsGet<[string, string][]>('pg-quick', []); return q.length ? q : null; },
  async saveQuickReplies(list) { lsSet('pg-quick', list); },
  async alertsStatus() { return { supported: false, on: false }; },
  async setAlerts() { throw new Error('Email alerts need the live store.'); },
  async mfaStatus() { return { supported: false, enabled: false, stepNeeded: false }; },
  async mfaEnroll() { throw new Error('Two-step sign-in is not available in the offline demo.'); },
  async mfaActivate() { /* demo */ },
  async mfaVerify() { /* demo */ },
  async mfaDisable() { /* demo */ },
  async mfaRecoveryCodes() { throw new Error('Two-step sign-in is not available in the offline demo.'); },
  async mfaRecoveryLeft() { return 0; },
  async mfaRecover() { return false; },
  async resetMfa() { throw new Error('Two-step sign-in is not available in the offline demo.'); },
  async emailSlip() { return { sent: false, reason: 'Email is not available in the demo. On the live store it sends the pass to the buyer.' }; },
  async activity() { return lsGet<ActivityEntry[]>('pg-activity', []); },
  async team() { return [{ id: DEMO_ADMIN, email: 'you (demo)', name: state.profiles[state.myId]?.name, role: state.isOwner ? 'owner' as const : 'staff' as const }]; },
  async setAdmin() { throw new Error('The offline demo has a single team member: you.'); },
  async deleteMine() {
    delete state.profiles[state.myId];
    state.favs = [];
    state.searches = [];
    state.threads = []; state.messages = {};
    hooks.updateMsgBadge();
    lsSet('pg-slips', lsGet<Slip[]>('pg-slips', []).filter((s) => s.customerId !== state.myId));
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
  state.removed = lsGet<typeof state.listings>('pg-removed', []);
  expireHolds();
  state.shop = cleanShop(lsGet<ShopInfo | null>('pg-shop', null) ?? DEMO_SHOP);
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
  const role = lsGet<string>('pg-role', lsGet<boolean>('pg-admin', false) ? 'owner' : 'customer');
  state.isAdmin = role === 'owner' || role === 'staff';
  state.isOwner = role === 'owner';
  state.messages = groupMessages(lsGet<Message[]>('pg-messages', []));
  state.threads = buildThreads(lsGet('pg-threads', []), state.messages, viewer());
}
