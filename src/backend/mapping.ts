// Pure conversions between Supabase rows and the UI's types (unit tested; no network here).
import type { Listing, Message, ModAction, Profile, Suspension, Report, Reviews, SavedSearch, Filters, Thread } from '../types';

export interface ListingRow {
  id: string; seller_id: string; brand: string; model: string; year: number | null; storage: string; price: number;
  prev_price: number | null; condition: string; battery: number | null; color: string | null; notes: string | null;
  city: string | null; tested: boolean; unlocked: boolean; has_box: boolean; status: string; hidden: boolean;
  created_at: string; updated_at?: string; hidden_reason?: string | null; listing_photos?: { path: string; position: number }[] | null;
}
export interface ProfileRow { id: string; name: string; city: string | null; bio: string | null; color: string | null; created_at: string; is_demo: boolean }
export interface ReviewRow { reviewer_id: string; seller_id: string; stars: number; body: string | null; created_at: string }
export interface ReportRow {
  id: string; listing_id: string | null; reporter_id: string; reason: string; detail: string | null; created_at: string;
  listings?: { brand?: string; model: string; price?: number; seller_id: string } | null;
}
export interface ModActionRow { id: string; mod_id: string; action: string; subject: string; reason: string | null; created_at: string }
export interface SuspensionRow { user_id: string; reason: string | null; created_at: string }
export interface SearchRow { id: string; name: string; query: { q?: string; f?: Filters } | null; created_at: string }

export interface ThreadRow { id: string; listing_id: string; buyer_id: string; seller_id: string; created_at: string }
export interface MessageRow { id: number | string; thread_id: string; sender_id: string; body: string; created_at: string; read_at: string | null }

const ms = (iso: string) => new Date(iso).getTime();

export function rowToListing(r: ListingRow, extra: { contact?: string; demo?: boolean; sellerName?: string } = {}): Listing {
  return {
    id: r.id, sellerId: r.seller_id, seller: extra.sellerName, brand: r.brand, model: r.model, year: r.year ?? 0, storage: r.storage,
    price: r.price, prevPrice: r.prev_price ?? undefined, condition: r.condition.trim(), battery: r.battery,
    color: r.color ?? undefined, notes: r.notes ?? undefined, city: r.city ?? undefined, contact: extra.contact,
    tested: r.tested, unlocked: r.unlocked, box: r.has_box, status: r.status === 'sold' ? 'sold' : 'active',
    createdAt: ms(r.created_at), updatedAt: r.updated_at ? ms(r.updated_at) : undefined,
    np: r.listing_photos?.length ?? 0, demo: extra.demo || undefined, hiddenReason: r.hidden ? (r.hidden_reason ?? 'Hidden by a moderator') : undefined,
  };
}

/** Columns a seller may write. created_at is deliberately absent: the database decides it (bumps are explicit). */
export function listingToRow(l: Listing) {
  return {
    brand: l.brand, model: l.model, year: l.year, storage: l.storage, price: l.price, prev_price: l.prevPrice ?? null,
    condition: l.condition, battery: l.battery, color: l.color || null, notes: l.notes || null, city: l.city || null,
    tested: l.tested, unlocked: l.unlocked, has_box: l.box, status: l.status,
  };
}

export const rowToProfile = (r: ProfileRow, contact?: string): Profile => ({
  name: r.name, city: r.city ?? undefined, bio: r.bio ?? undefined, color: r.color ?? undefined,
  contact, joined: ms(r.created_at), demo: r.is_demo || undefined,
});

export function reviewsFromRows(rows: ReviewRow[]): Reviews {
  const out: Reviews = {};
  for (const r of rows) (out[r.reviewer_id] ??= {})[r.seller_id] = { stars: r.stars, text: r.body ?? undefined, ts: ms(r.created_at) };
  return out;
}

export const rowToReport = (r: ReportRow): Report => ({
  id: r.id, listingId: r.listing_id ?? '', brand: r.listings?.brand, price: r.listings?.price, model: r.listings?.model ?? 'Unknown listing', sellerId: r.listings?.seller_id ?? '',
  reason: r.reason, detail: r.detail ?? '', by: r.reporter_id, ts: ms(r.created_at),
});

export const rowToSearch = (r: SearchRow): SavedSearch => ({ id: r.id, name: r.name, q: r.query?.q ?? '', f: r.query?.f ?? ({} as Filters), ts: ms(r.created_at) });

/** Public URL of an object in the listing-photos bucket → its storage path (and back). */
export const PHOTO_BUCKET = 'listing-photos';
export function pathFromPublicUrl(url: string): string | null {
  const i = url.indexOf('/' + PHOTO_BUCKET + '/');
  return i < 0 ? null : decodeURIComponent(url.slice(i + PHOTO_BUCKET.length + 2).split('?')[0]);
}

/** Turn a database / auth error into something a person can act on. */
export function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('too many active listings')) return 'You already have 15 active listings. Mark one as sold or remove it first.';
  if (m.includes('rate limit')) return 'Too many emails were sent just now. Please wait a few minutes and try again.';
  if (m.includes('invalid login credentials')) return 'Wrong email or password.';
  if (m.includes('email not confirmed')) return 'Please confirm your email first – check your inbox for the link.';
  if (m.includes('token has expired') || m.includes('invalid') && m.includes('token')) return 'That code is wrong or has expired. Request a new one.';
  if (m.includes('already registered')) return 'That email already has an account – try signing in instead.';
  if (m.includes('password should be')) return 'Choose a longer password (at least 8 characters).';
  if (m.includes('account is suspended')) return 'Your account has been suspended, so you can’t do that. If you think this is a mistake, contact support.';
  if (m.includes('too many messages')) return 'You’re sending messages too fast. Wait a minute and try again.';
  if (m.includes('too many conversations')) return 'You’ve started a lot of conversations today. Try again tomorrow.';
  if (m.includes('row-level security') || m.includes('permission denied')) return 'You don’t have permission to do that.';
  return message;
}

export const rowToMessage = (r: MessageRow): Message => ({
  id: String(r.id), threadId: r.thread_id, senderId: r.sender_id, body: r.body, ts: ms(r.created_at), read: !!r.read_at,
});

/** Group messages by thread, oldest first. */
export function groupMessages(msgs: Message[]): Record<string, Message[]> {
  const out: Record<string, Message[]> = {};
  for (const m of msgs) (out[m.threadId] ??= []).push(m);
  for (const k in out) out[k].sort((a, b) => a.ts - b.ts || Number(a.id) - Number(b.id));
  return out;
}

/** Inbox summaries: newest conversation first. Threads nobody has written in yet are left out of the inbox. */
export function buildThreads(rows: ThreadRow[], grouped: Record<string, Message[]>, me: string): Thread[] {
  return rows.map((r): Thread => {
    const ms_ = grouped[r.id] ?? [];
    const last = ms_[ms_.length - 1];
    return {
      id: r.id, listingId: r.listing_id, buyerId: r.buyer_id, sellerId: r.seller_id, createdAt: ms(r.created_at),
      lastAt: last ? last.ts : ms(r.created_at), last: last?.body ?? '', lastBy: last?.senderId ?? '',
      unread: ms_.filter((m) => m.senderId !== me && !m.read).length,
      sellerReplied: ms_.some((m) => m.senderId === r.seller_id),
    };
  }).sort((a, b) => b.lastAt - a.lastAt);
}

export const rowToModAction = (r: ModActionRow): ModAction => ({
  id: r.id, by: r.mod_id, action: (['hide', 'unhide', 'dismiss', 'suspend', 'reinstate'].includes(r.action) ? r.action : 'hide') as ModAction['action'],
  subject: r.subject, reason: r.reason ?? '', ts: ms(r.created_at),
});
export const rowToSuspension = (r: SuspensionRow): Suspension => ({ userId: r.user_id, reason: r.reason ?? '', ts: ms(r.created_at) });
