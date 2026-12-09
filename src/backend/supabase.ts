// Live data layer on Supabase: public board data for everyone, private data and writes for the signed-in user.
import type { Session } from '@supabase/supabase-js';
import type { Backend, Listing, Profile } from '../types';
import { state, hooks } from '../state';
import { sb } from '../supabase';
import { refreshModal } from '../modal';
import { toast } from '../util';
import { openNewPassword } from '../views/auth';
import { takePending } from '../session';
import {
  PHOTO_BUCKET, friendlyError, listingToRow, pathFromPublicUrl, reviewsFromRows, rowToListing, rowToProfile, rowToReport, rowToSearch,
  type ListingRow, type ProfileRow, type ReportRow, type ReviewRow, type SearchRow,
} from './mapping';

const db = () => { if (!sb) throw new Error('Supabase is not configured'); return sb; };
const uid = () => { if (!state.user) throw new Error('Please sign in first.'); return state.user.id; };
function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(friendlyError(r.error.message));
  return r.data;
}

// what the server currently holds, so writes can be diffs and photos can be cleaned up
let contacts: Record<string, string> = {};
let myContact: string | undefined;
let photoPaths: Record<string, string[]> = {};
let serverFavs = new Set<string>();
let serverSearchIds = new Set<string>();

const photoUrl = (path: string) => db().storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;

// ---------- reading ----------
async function loadListings() {
  const rows = must(await db().from('listings').select('*, listing_photos(path, position)').order('created_at', { ascending: false })) as ListingRow[];
  photoPaths = {};
  const hidden = new Set<string>();
  state.listings = rows.map((r) => {
    photoPaths[r.id] = (r.listing_photos ?? []).slice().sort((a, b) => a.position - b.position).map((p) => p.path);
    if (r.hidden) hidden.add(r.id);
    const p = state.profiles[r.seller_id];
    return rowToListing({ ...r, listing_photos: photoPaths[r.id].map((path, position) => ({ path, position })) }, { contact: contacts[r.id], demo: p?.demo, sellerName: p?.name });
  });
  state.hiddenIds = hidden;
}
async function loadProfiles() {
  const rows = must(await db().from('profiles').select('id,name,city,bio,color,created_at,is_demo')) as ProfileRow[];
  state.profiles = Object.fromEntries(rows.map((r) => [r.id, rowToProfile(r, r.id === state.user?.id ? myContact : undefined)]));
}
async function loadReviews() {
  state.reviews = reviewsFromRows(must(await db().from('reviews').select('reviewer_id,seller_id,stars,body,created_at')) as ReviewRow[]);
}
async function loadReports() {
  if (!state.isAdmin) { state.reports = []; return; }
  const rows = must(await db().from('reports').select('*, listings(model, seller_id)').eq('resolved', false).order('created_at', { ascending: false })) as ReportRow[];
  state.reports = rows.map(rowToReport);
}

/** Everything that only a signed-in person can see: contacts, favourites, saved searches, moderator inbox. */
async function loadPrivate() {
  const id = uid();
  const [c, pc, f, s, m] = await Promise.all([
    db().from('listing_contacts').select('listing_id,contact'),
    db().from('profile_contacts').select('contact').eq('user_id', id).maybeSingle(),
    db().from('favorites').select('listing_id'),
    db().from('saved_searches').select('id,name,query,created_at').order('created_at'),
    db().from('moderators').select('user_id').eq('user_id', id).maybeSingle(),
  ]);
  contacts = Object.fromEntries((must(c) as { listing_id: string; contact: string }[]).map((x) => [x.listing_id, x.contact]));
  myContact = (must(pc) as { contact: string } | null)?.contact;
  state.favs = (must(f) as { listing_id: string }[]).map((x) => x.listing_id);
  serverFavs = new Set(state.favs);
  state.searches = (must(s) as SearchRow[]).map(rowToSearch);
  serverSearchIds = new Set(state.searches.map((x) => x.id));
  state.isAdmin = !!must(m);
  await loadReports();
  for (const l of state.listings) l.contact = contacts[l.id];
  if (state.profiles[id]) state.profiles[id].contact = myContact;
}

function clearPrivate() {
  contacts = {}; myContact = undefined; serverFavs = new Set(); serverSearchIds = new Set();
  state.favs = []; state.searches = []; state.isAdmin = false; state.reports = [];
  for (const l of state.listings) l.contact = undefined;
  for (const p of Object.values(state.profiles)) p.contact = undefined;
}

const refreshAll = () => { hooks.renderAll(); hooks.updateMe(); hooks.updateFavBadge(); hooks.updateAdmin(); refreshModal(); };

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
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => soon('profiles', async () => { await loadProfiles(); await loadListings(); }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reviews' }, () => soon('reviews', loadReviews))
    .subscribe();
}

export async function startSupabase() {
  state.store = 'supabase';
  state.mode = 'connecting';
  const client = db();
  const { data } = await client.auth.getSession();
  state.user = data.session?.user ? { id: data.session.user.id, email: data.session.user.email ?? undefined } : null;
  state.myId = state.user?.id ?? '';
  await loadProfiles();
  await Promise.all([loadListings(), loadReviews()]);
  if (state.user) { try { await loadPrivate(); } catch (e) { console.error(e); } await loadProfiles(); await loadListings(); }
  state.profilesReady = true;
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

export const supabaseBackend: Backend = {
  async save(l: Listing) {
    const id = uid();
    const known = state.listings.find((x) => x.id === l.id);
    if (known) {
      const row: Record<string, unknown> = listingToRow(l);
      if (l.createdAt !== known.createdAt) row.created_at = new Date(l.createdAt).toISOString(); // an explicit bump; the database stamps now()
      must(await db().from('listings').update(row).eq('id', l.id));
    } else {
      must(await db().from('listings').insert({ ...listingToRow(l), id: l.id, seller_id: id }));
    }
    if (l.contact) must(await db().from('listing_contacts').upsert({ listing_id: l.id, contact: l.contact }));
    contacts[l.id] = l.contact ?? '';
    await loadListings();
    refreshAll();
  },
  async remove(l) {
    must(await db().from('listings').delete().eq('id', l.id));
    await removePhotos(photoPaths[l.id] ?? []);
    await loadListings();
    refreshAll();
  },
  async setPhotos(listingId, imgs) {
    const id = uid();
    const keep: string[] = [];
    for (const src of imgs) {
      if (src.startsWith('data:')) {
        const blob = await (await fetch(src)).blob();
        const path = `${id}/${listingId}/${crypto.randomUUID()}.jpg`;
        const up = await db().storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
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
  async getPhotos(listingId) {
    return (photoPaths[listingId] ?? []).map(photoUrl);
  },
  async saveProfile(p: Profile) {
    const id = uid();
    const first = !state.profiles[id];
    const fields = { name: p.name, city: p.city || null, bio: p.bio || null, color: p.color ?? null };
    // plain insert/update (not upsert): clients only hold privileges on these columns
    if (first) must(await db().from('profiles').insert({ id, ...fields, agreed_terms_at: new Date().toISOString() }));
    else must(await db().from('profiles').update(fields).eq('id', id));
    if (p.contact) must(await db().from('profile_contacts').upsert({ user_id: id, contact: p.contact }));
    else must(await db().from('profile_contacts').delete().eq('user_id', id));
    myContact = p.contact || undefined;
    await loadProfiles();
    refreshAll();
  },
  async saveReview(sellerId, r) {
    must(await db().from('reviews').upsert({ reviewer_id: uid(), seller_id: sellerId, stars: r.stars, body: r.text || null }));
    await loadReviews();
    refreshAll();
  },
  async report(l, reason, detail) {
    must(await db().from('reports').insert({ listing_id: l.id, reporter_id: uid(), reason, detail: (detail || '').slice(0, 300) || null }));
  },
  async hide(listingId) {
    must(await db().from('listings').update({ hidden: true }).eq('id', listingId));
    await loadListings();
    refreshAll();
  },
  async clearReport(reportId) {
    must(await db().from('reports').update({ resolved: true }).eq('id', reportId));
    await loadReports();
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
  async deleteMine() {
    const id = uid();
    const mine = state.listings.filter((l) => l.sellerId === id).flatMap((l) => photoPaths[l.id] ?? []);
    must(await db().from('profiles').delete().eq('id', id)); // everything of theirs cascades
    await removePhotos(mine);
    await db().auth.signOut(); // the sign-in account itself stays; only the board data is erased
  },
  async refreshReports() {
    await loadReports();
    hooks.updateAdmin();
  },
};
