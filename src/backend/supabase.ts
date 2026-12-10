// Live data layer on Supabase: the store's stock is public; customers' private data and the admins' writes need sign-in.
import { photoExt } from '../photo';
import type { Session } from '@supabase/supabase-js';
import type { Backend, Listing, PrivateInfo, Profile, ShopInfo, TeamMember } from '../types';
import { cleanShop, emptyShop } from '../shop';
import { state, hooks, unreadTotal, viewer } from '../state';
import { sb } from '../supabase';
import { isModalOpen, refreshModal } from '../modal';
import { toast } from '../util';
import { notifyNewMessage } from '../notify';
import { openNewPassword } from '../views/auth';
import { openSecondStep } from '../views/mfa';
import { takePending } from '../session';
import {
  PHOTO_BUCKET, buildThreads, friendlyError, groupMessages, listingToRow, pathFromPublicUrl, rowToListing, rowToMessage, rowToProfile, rowToSearch, rowToSlip, threadToRow, SLIP_COLUMNS,
  type ListingRow, type MessageRow, type ProfileRow, type SearchRow, type SlipRow, type ThreadRow,
} from './mapping';

const db = () => { if (!sb) throw new Error('Supabase is not configured'); return sb; };
const uid = () => { if (!state.user) throw new Error('Please sign in first.'); return state.user.id; };
function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(friendlyError(r.error.message));
  return r.data;
}

// what the server currently holds, so writes can be diffs and photos can be cleaned up
let photoPaths: Record<string, string[]> = {};
let serverFavs = new Set<string>();
let serverSearchIds = new Set<string>();

const photoUrl = (path: string) => db().storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;

// ---------- reading ----------
async function loadShop(): Promise<ShopInfo> {
  const rows = must(await db().from('shop_info').select('address,map_url,phone,hours,payments,note')) as { address: string; map_url: string; phone: string; hours: ShopInfo['hours']; payments: string[]; note: string }[];
  const r = rows[0];
  state.shop = r ? cleanShop({ address: r.address, mapUrl: r.map_url, phone: r.phone, hours: r.hours ?? {}, payments: r.payments ?? [], note: r.note }) : emptyShop();
  return state.shop;
}

async function loadListings() {
  const rows = must(await db().from('listings').select('*, listing_photos(path, position)').order('created_at', { ascending: false })) as ListingRow[];
  photoPaths = {};
  const all = rows.map((r) => {
    photoPaths[r.id] = (r.listing_photos ?? []).slice().sort((a, b) => a.position - b.position).map((p) => p.path);
    return rowToListing({ ...r, listing_photos: photoPaths[r.id].map((path, position) => ({ path, position })) });
  });
  state.listings = all.filter((l) => !l.removedAt);
  // a hold that has run out is already treated as for sale above; tell the database so every screen agrees
  if (rows.some((r) => r.status === 'reserved' && r.hold_until && new Date(r.hold_until).getTime() <= Date.now())) void db().rpc('release_expired_holds').then(() => {}, () => {});
  state.removed = all.filter((l) => l.removedAt); // only the team's own queries ever return these (RLS)
}
/** A customer reads their own profile; staff read every customer's (to answer them). Visitors have none. */
async function loadProfiles() {
  if (!state.user) { state.profiles = {}; return; }
  const [p, c] = await Promise.all([
    db().from('profiles').select('id,name,color,created_at'),
    db().from('profile_contacts').select('user_id,contact'),
  ]);
  const contactOf = Object.fromEntries((must(c) as { user_id: string; contact: string }[]).map((x) => [x.user_id, x.contact]));
  state.profiles = Object.fromEntries((must(p) as ProfileRow[]).map((r) => [r.id, rowToProfile(r, contactOf[r.id])]));
}

/** Conversations and the latest messages across them. Customers get their own; admins get everyone's. */
async function loadChat() {
  const [t, m] = await Promise.all([
    db().from('threads').select('id,listing_id,buyer_id,created_at'),
    db().from('messages').select('id,thread_id,sender_id,body,created_at,read_at').order('created_at', { ascending: false }).limit(1000),
  ]);
  const threadRows = must(t) as ThreadRow[];
  // profiles are not live: a customer who signed up after the admin loaded the page is looked up when their chat arrives
  if (state.isAdmin && threadRows.some((r) => !state.profiles[r.buyer_id])) await loadProfiles();
  const before = unreadTotal();
  const grouped = groupMessages((must(m) as MessageRow[]).map(rowToMessage));
  // keep any longer history a thread view already fetched
  for (const k of Object.keys(state.messages)) if ((state.messages[k]?.length ?? 0) > (grouped[k]?.length ?? 0)) grouped[k] = mergeMsgs(state.messages[k], grouped[k] ?? []);
  state.messages = grouped;
  state.threads = buildThreads(threadRows, grouped, viewer());
  const after = unreadTotal();
  if (after > before && chatLoaded) {
    const t0 = state.threads.find((x) => x.unread > 0 && !(isModalOpen() && x.id === state.viewingThread));
    if (t0) toast(state.isAdmin ? 'New message from ' + (state.profiles[t0.customerId]?.name ?? 'a customer') : 'New message from Tech Terminal');
    const t1 = t0 ?? (document.hidden ? state.threads.find((x) => x.unread > 0) : undefined); // a tab in the background still alerts
    if (t1 && state.isAdmin) notifyNewMessage(state.profiles[t1.customerId]?.name ?? 'a customer', t1.last);
  }
  chatLoaded = true;
}
let chatLoaded = false;
const mergeMsgs = (a: import('../types').Message[], b: import('../types').Message[]) => {
  const byId = new Map<string, import('../types').Message>();
  for (const x of [...a, ...b]) byId.set(x.id, x);
  return [...byId.values()].sort((x, y) => x.ts - y.ts || Number(x.id) - Number(y.id));
};

/** Everything that only a signed-in person can see: saved phones and searches, who is on the team, chats. */
async function loadPrivate() {
  const id = uid();
  const [f, s, a] = await Promise.all([
    db().from('favorites').select('listing_id'),
    db().from('saved_searches').select('id,name,query,created_at').order('created_at'),
    db().from('admins').select('user_id,role'), // RLS: admins see the team, everyone else gets nothing
  ]);
  state.favs = (must(f) as { listing_id: string }[]).map((x) => x.listing_id);
  serverFavs = new Set(state.favs);
  state.searches = (must(s) as SearchRow[]).map(rowToSearch);
  serverSearchIds = new Set(state.searches.map((x) => x.id));
  const adminRows = must(a) as { user_id: string; role: string }[];
  state.admins = new Set(adminRows.map((x) => x.user_id));
  state.isAdmin = state.admins.has(id);
  state.isOwner = adminRows.some((x) => x.user_id === id && x.role === 'owner');
  await loadProfiles();
  await loadChat();
}

function clearPrivate() {
  serverFavs = new Set(); serverSearchIds = new Set();
  state.favs = []; state.searches = []; state.isAdmin = false; state.isOwner = false; state.admins = new Set(); state.profiles = {};
  state.threads = []; state.messages = {}; state.viewingThread = null; chatLoaded = false;
}

const refreshAll = () => { hooks.renderAll(); hooks.updateMe(); hooks.updateFavBadge(); hooks.updateAdmin(); hooks.updateMsgBadge(); refreshModal(); };

/** After the second step (or turning it off) the session has a new level: load everything an admin may now see. */
async function reloadAfterStep() {
  state.mfaPending = false;
  await loadListings();
  if (state.user) await loadPrivate();
  refreshAll();
}

/** True when this account has an authenticator and this session has not used it yet. */
async function stepNeeded(): Promise<boolean> {
  const a = await db().auth.mfa.getAuthenticatorAssuranceLevel();
  return !a.error && a.data.nextLevel === 'aal2' && a.data.currentLevel !== 'aal2';
}
async function askStepIfNeeded() {
  if (!state.user) return;
  try {
    state.mfaPending = await stepNeeded();
    if (state.mfaPending) openSecondStep();
  } catch (e) { console.error(e); }
}

// ---------- session ----------
async function applySession(session: Session | null) {
  const next = session?.user ? { id: session.user.id, email: session.user.email ?? undefined } : null;
  const changed = next?.id !== state.user?.id;
  state.user = next;
  state.myId = next?.id ?? '';
  if (!changed) return;
  if (next) {
    try { await loadPrivate(); } catch (e) { toast('Signed in, but some of your data could not load.'); console.error(e); }
    refreshAll();
    void askStepIfNeeded();
    const run = takePending();
    if (run) setTimeout(run, 150);
  } else {
    clearPrivate();
    refreshAll();
  }
}

// ---------- live updates (any change reloads that slice; fine at this size) ----------
const timers: Record<string, number> = {};
function soon(key: string, fn: () => Promise<void>) {
  clearTimeout(timers[key]);
  timers[key] = window.setTimeout(() => { fn().then(refreshAll).catch(console.error); }, 250);
}
function subscribe() {
  db().channel('board')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, () => soon('listings', loadListings))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'listing_photos' }, () => soon('listings', loadListings))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => { if (state.user) soon('chat', loadChat); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'threads' }, () => { if (state.user) soon('chat', loadChat); })
    .subscribe();
}

export async function startSupabase() {
  state.store = 'supabase';
  state.mode = 'connecting';
  const client = db();
  const { data } = await client.auth.getSession();
  state.user = data.session?.user ? { id: data.session.user.id, email: data.session.user.email ?? undefined } : null;
  state.myId = state.user?.id ?? '';
  await loadListings();
  await loadShop().catch((e) => console.error(e)); // the board works without it
  if (state.user) { try { await loadPrivate(); } catch (e) { console.error(e); } }
  state.profilesReady = true;
  setTimeout(() => { void askStepIfNeeded(); }, 600);
  state.loaded = true;
  state.mode = 'live';
  subscribe();
  // Never await Supabase calls inside this callback (it can deadlock the auth lock) – defer them.
  client.auth.onAuthStateChange((event, session) => {
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') openNewPassword();
      else void applySession(session);
    }, 0);
  });
}

// ---------- writing ----------
async function removePhotos(paths: string[]) {
  if (!paths.length) return;
  const r = await db().storage.from(PHOTO_BUCKET).remove(paths); // best effort: an orphaned file is harmless
  if (r.error) console.warn('could not remove photos', r.error.message);
}

const rethread = () => { state.threads = buildThreads(state.threads.map(threadToRow), state.messages, viewer()); };

export const supabaseBackend: Backend = {
  // ----- stock: the database refuses anyone who is not an admin -----
  async save(l: Listing) {
    const known = state.listings.find((x) => x.id === l.id);
    if (known) {
      const row: Record<string, unknown> = listingToRow(l);
      if (l.createdAt !== known.createdAt) row.created_at = new Date(l.createdAt).toISOString(); // an explicit bump; the database stamps now()
      must(await db().from('listings').update(row).eq('id', l.id));
    } else {
      must(await db().from('listings').insert({ ...listingToRow(l), id: l.id, sample: !!l.sample }));
    }
    await loadListings();
    refreshAll();
  },
  async remove(l) {
    must(await db().from('listings').update({ removed_at: new Date().toISOString() }).eq('id', l.id));
    await loadListings();
    refreshAll();
  },
  async restore(l) {
    must(await db().from('listings').update({ removed_at: null }).eq('id', l.id));
    await loadListings();
    refreshAll();
  },
  async purgeRemoved(ids) {
    const paths = must(await db().rpc('purge_removed', ids ? { ids } : {})) as string[] | null;
    await removePhotos(paths ?? []);
    await loadListings();
    refreshAll();
  },
  async refresh() { await loadListings(); refreshAll(); },
  async setPhotos(listingId, imgs) {
    const keep: string[] = [];
    for (const src of imgs) {
      if (src.startsWith('data:')) {
        const blob = await (await fetch(src)).blob();
        const type = ['image/webp', 'image/png'].includes(blob.type) ? blob.type : 'image/jpeg';
        const path = `${listingId}/${crypto.randomUUID()}.${photoExt(type)}`;
        const up = await db().storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: type, cacheControl: '31536000' });
        if (up.error) throw new Error(friendlyError(up.error.message));
        keep.push(path);
      } else {
        const p = pathFromPublicUrl(src);
        if (p) keep.push(p);
      }
    }
    must(await db().from('listing_photos').delete().eq('listing_id', listingId));
    if (keep.length) must(await db().from('listing_photos').insert(keep.map((path, position) => ({ listing_id: listingId, path, position }))));
    await removePhotos((photoPaths[listingId] ?? []).filter((p) => !keep.includes(p)));
    photoPaths[listingId] = keep;
    await loadListings();
    refreshAll();
  },
  // IMEI and note are for the whole team; the cost price is in its own table that only owners can read
  async getPrivate(listingId) {
    const [r, c] = await Promise.all([
      db().from('listing_private').select('imei,note').eq('listing_id', listingId).maybeSingle(),
      state.isOwner ? db().from('listing_costs').select('cost').eq('listing_id', listingId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]);
    const x = must(r) as { imei: string | null; note: string | null } | null, cost = (must(c) as { cost: number } | null)?.cost;
    return { imei: x?.imei ?? undefined, note: x?.note ?? undefined, cost };
  },
  async privateAll() {
    const [r, c] = await Promise.all([
      db().from('listing_private').select('listing_id,imei,note'),
      state.isOwner ? db().from('listing_costs').select('listing_id,cost') : Promise.resolve({ data: [], error: null }),
    ]);
    const out: Record<string, PrivateInfo> = {};
    for (const x of must(r) as { listing_id: string; imei: string | null; note: string | null }[]) out[x.listing_id] = { imei: x.imei ?? undefined, note: x.note ?? undefined };
    for (const x of must(c) as { listing_id: string; cost: number }[]) (out[x.listing_id] ??= {}).cost = x.cost;
    return out;
  },
  async savePrivate(listingId, p) {
    if (!p.imei && !p.note) must(await db().from('listing_private').delete().eq('listing_id', listingId));
    else must(await db().from('listing_private').upsert({ listing_id: listingId, imei: p.imei || null, note: p.note || null, updated_at: new Date().toISOString() }));
    if (state.isOwner) { // staff never touch the cost price (they cannot even see it)
      if (p.cost == null) must(await db().from('listing_costs').delete().eq('listing_id', listingId));
      else must(await db().from('listing_costs').upsert({ listing_id: listingId, cost: p.cost, updated_at: new Date().toISOString() }));
    }
  },
  async getPhotos(listingId) {
    return (photoPaths[listingId] ?? []).map(photoUrl);
  },

  // ----- customers -----
  async saveProfile(p: Profile) {
    const id = uid();
    const first = !state.profiles[id];
    const fields = { name: p.name, color: p.color ?? null };
    // plain insert/update (not upsert): clients only hold privileges on these columns
    if (first) must(await db().from('profiles').insert({ id, ...fields, agreed_terms_at: new Date().toISOString() }));
    else must(await db().from('profiles').update(fields).eq('id', id));
    if (p.contact) must(await db().from('profile_contacts').upsert({ user_id: id, contact: p.contact }));
    else must(await db().from('profile_contacts').delete().eq('user_id', id));
    await loadProfiles();
    refreshAll();
  },
  async saveFavs(ids) {
    const id = uid();
    const want = new Set(ids);
    const add = ids.filter((x) => !serverFavs.has(x)), drop = [...serverFavs].filter((x) => !want.has(x));
    if (add.length) must(await db().from('favorites').insert(add.map((listing_id) => ({ user_id: id, listing_id }))));
    if (drop.length) must(await db().from('favorites').delete().in('listing_id', drop));
    serverFavs = want;
  },
  async saveSearches(list) {
    const id = uid();
    if (list.length) must(await db().from('saved_searches').upsert(list.map((s) => ({ id: s.id, user_id: id, name: s.name, query: { q: s.q, f: s.f } }))));
    const gone = [...serverSearchIds].filter((x) => !list.some((s) => s.id === x));
    if (gone.length) must(await db().from('saved_searches').delete().in('id', gone));
    serverSearchIds = new Set(list.map((s) => s.id));
  },
  async alertsStatus() {
    if (!state.myId || state.myId === 'guest') return { supported: false, on: false };
    const r = await db().from('alert_prefs').select('email_alerts').eq('user_id', uid()).maybeSingle();
    return { supported: true, on: !!r.data?.email_alerts };
  },
  async setAlerts(on) {
    must(await db().from('alert_prefs').upsert({ user_id: uid(), email_alerts: on }));
  },
  async deleteMine() {
    const id = uid();
    must(await db().from('profiles').delete().eq('id', id)); // their chats, saved items and contact cascade
    await db().auth.signOut(); // the sign-in account itself stays; only the store data is erased
  },

  // ----- chat with the store -----
  async openThread(listingId) {
    const me = uid();
    if (state.isAdmin) throw new Error('Admins answer customers from the Messages list.');
    if (!state.listings.some((x) => x.id === listingId)) throw new Error('That phone is no longer available.');
    const have = () => state.threads.find((t) => t.listingId === listingId && t.customerId === me);
    if (have()) return have()!.id;
    const ins = await db().from('threads').insert({ listing_id: listingId, buyer_id: me }).select('id').single();
    if (ins.error) {
      if (!ins.error.message.includes('duplicate')) throw new Error(friendlyError(ins.error.message));
      const again = await db().from('threads').select('id').eq('listing_id', listingId).eq('buyer_id', me).single();
      return (must(again) as { id: string }).id;
    }
    await loadChat();
    refreshAll();
    return (ins.data as { id: string }).id;
  },
  async loadMessages(threadId) {
    const rows = must(await db().from('messages').select('id,thread_id,sender_id,body,created_at,read_at').eq('thread_id', threadId).order('created_at', { ascending: false }).limit(500)) as MessageRow[];
    state.messages[threadId] = mergeMsgs([], rows.map(rowToMessage));
    rethread();
  },
  async sendMessage(threadId, body) {
    const r = await db().from('messages').insert({ thread_id: threadId, sender_id: uid(), body: body.trim() });
    if (r.error) throw new Error(r.error.message.toLowerCase().includes('row-level security') ? 'That message could not be sent.' : friendlyError(r.error.message));
    await loadChat();
    refreshAll();
  },
  async markRead(threadId) {
    const theirs = (state.messages[threadId] ?? []).filter((m) => (state.isAdmin ? !state.admins.has(m.senderId) : m.senderId !== state.myId));
    if (!theirs.some((m) => !m.read)) return;
    for (const m of theirs) m.read = true; // optimistic; the server confirms below
    rethread();
    hooks.updateMsgBadge();
    // One admin reading a customer's message counts for the whole team; an admin must not mark a teammate's reply as read by the customer.
    const customer = state.threads.find((t) => t.id === threadId)?.customerId;
    const q = db().from('messages').update({ read_at: new Date().toISOString() }).eq('thread_id', threadId).is('read_at', null);
    must(await (state.isAdmin && customer ? q.eq('sender_id', customer) : q.neq('sender_id', uid())));
  },
  async deleteThread(threadId) {
    must(await db().from('threads').delete().eq('id', threadId));
    delete state.messages[threadId];
    await loadChat();
    refreshAll();
  },

  // ----- team -----
  async team(): Promise<TeamMember[]> {
    const rows = must(await db().rpc('admin_team')) as { user_id: string; email: string; name: string | null; role: string; two_step: boolean }[];
    return rows.map((r) => ({ id: r.user_id, email: r.email, name: r.name ?? undefined, role: r.role === 'owner' ? 'owner' as const : 'staff' as const, twoStep: r.two_step }));
  },
  async slips() {
    const rows = must(await db().from('warranty_slips').select(SLIP_COLUMNS).order('created_at', { ascending: false }).limit(300)) as SlipRow[];
    return rows.map(rowToSlip);
  },
  async issueSlip(s) {
    const id = must(await db().rpc('issue_warranty_slip', { p_listing: s.listingId, p_customer: s.customerId ?? null, p_name: s.name ?? null, p_email: s.email ?? null, p_days: s.days, p_label: s.label })) as string;
    await loadListings();
    refreshAll();
    const row = must(await db().from('warranty_slips').select(SLIP_COLUMNS).eq('id', id).single()) as SlipRow;
    return rowToSlip(row);
  },
  async voidSlip(id, reason, note, relist) {
    must(await db().rpc('void_warranty_slip', { p_slip: id, p_reason: reason, p_note: note, p_relist: relist }));
    if (relist) { await loadListings(); refreshAll(); }
    return rowToSlip(must(await db().from('warranty_slips').select(SLIP_COLUMNS).eq('id', id).single()) as SlipRow);
  },
  async claims(slipId) {
    const rows = must(await db().from('warranty_claims').select('id,slip_id,note,admin_name,created_at').eq('slip_id', slipId).order('created_at', { ascending: false })) as { id: string; slip_id: string; note: string; admin_name: string | null; created_at: string }[];
    return rows.map((r) => ({ id: r.id, slipId: r.slip_id, note: r.note, by: r.admin_name ?? 'admin', at: new Date(r.created_at).getTime() }));
  },
  async claimCounts() {
    const rows = must(await db().from('warranty_claims').select('slip_id')) as { slip_id: string }[];
    const out: Record<string, number> = {};
    for (const r of rows) out[r.slip_id] = (out[r.slip_id] ?? 0) + 1;
    return out;
  },
  async addClaim(slipId, note) {
    must(await db().from('warranty_claims').insert({ slip_id: slipId, note: note.trim().slice(0, 500) }));
  },
  async shopInfo() { return loadShop(); },
  async saveShopInfo(s) {
    const c = cleanShop(s);
    must(await db().from('shop_info').update({ address: c.address, map_url: c.mapUrl, phone: c.phone, hours: c.hours, payments: c.payments, note: c.note }).eq('id', true));
    state.shop = c;
  },
  async quickReplies() {
    const rows = must(await db().from('team_settings').select('value').eq('key', 'quick_replies')) as { value: unknown }[];
    const v = rows[0]?.value;
    return Array.isArray(v) ? (v as unknown[]).filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string') : null;
  },
  async saveQuickReplies(list) {
    must(await db().from('team_settings').upsert({ key: 'quick_replies', value: list }));
  },
  async emailSlip(id) {
    const r = await db().functions.invoke('send-slip', { body: { slipId: id } });
    if (r.error) return { sent: false, reason: 'The email service could not be reached.' };
    return r.data as { sent: boolean; reason?: string };
  },
  async activity() {
    const rows = must(await db().from('admin_log').select('id,at,admin_name,action,subject,detail').order('at', { ascending: false }).limit(150)) as { id: number; at: string; admin_name: string; action: string; subject: string | null; detail: string | null }[];
    return rows.map((r) => ({ id: String(r.id), at: new Date(r.at).getTime(), who: r.admin_name, action: r.action, subject: r.subject ?? undefined, detail: r.detail ?? undefined }));
  },
  async mfaStatus() {
    const a = await db().auth.mfa.getAuthenticatorAssuranceLevel();
    const f = await db().auth.mfa.listFactors();
    if (a.error || f.error) throw new Error(friendlyError((a.error ?? f.error)!.message));
    return { supported: true, enabled: f.data.totp.length > 0, stepNeeded: a.data.nextLevel === 'aal2' && a.data.currentLevel !== 'aal2' };
  },
  async mfaEnroll() {
    // an abandoned set-up leaves an unfinished factor behind; clear it so a new one can start
    const old = await db().auth.mfa.listFactors();
    for (const x of old.data?.all ?? []) if (x.status === 'unverified') await db().auth.mfa.unenroll({ factorId: x.id });
    const r = await db().auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator ' + Date.now() });
    if (r.error) throw new Error(friendlyError(r.error.message));
    return { factorId: r.data.id, qr: r.data.totp.qr_code, secret: r.data.totp.secret };
  },
  async mfaActivate(factorId, code) {
    const r = await db().auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
    if (r.error) throw new Error(/invalid|expired/i.test(r.error.message) ? 'That code did not work. Check the code in your app and try again.' : friendlyError(r.error.message));
    await reloadAfterStep();
  },
  async mfaVerify(code) {
    const f = await db().auth.mfa.listFactors();
    const factor = f.data?.totp[0];
    if (!factor) throw new Error('No authenticator is set up for this account.');
    await this.mfaActivate(factor.id, code);
  },
  async mfaDisable() {
    const f = await db().auth.mfa.listFactors();
    for (const x of f.data?.all ?? []) {
      const r = await db().auth.mfa.unenroll({ factorId: x.id });
      if (r.error) throw new Error(friendlyError(r.error.message));
    }
    await reloadAfterStep();
  },
  async mfaRecoveryCodes() {
    return must(await db().rpc('mfa_make_recovery_codes')) as string[];
  },
  async mfaRecoveryLeft() {
    return Number(must(await db().rpc('mfa_recovery_left')) ?? 0);
  },
  async mfaRecover(code) {
    const ok = must(await db().rpc('mfa_recover', { p_code: code })) === true;
    if (ok) await reloadAfterStep();
    return ok;
  },
  async resetMfa(email) {
    must(await db().rpc('admin_reset_mfa', { target_email: email }));
  },
  async setAdmin(email, on, owner = false) {
    must(await db().rpc('admin_set', { target_email: email.trim(), make_admin: on, make_owner: owner }));
    const a = must(await db().from('admins').select('user_id')) as { user_id: string }[];
    state.admins = new Set(a.map((x) => x.user_id));
    refreshAll();
  },
};
