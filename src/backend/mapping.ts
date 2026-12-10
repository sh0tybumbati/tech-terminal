// Pure conversions between Supabase rows and the UI's types (unit tested; no network here).
import type { Listing, Message, Profile, SavedSearch, Filters, Slip, Thread } from '../types';

export interface ListingRow {
  id: string; brand: string; model: string; year: number | null; storage: string; price: number;
  prev_price: number | null; condition: string; battery: number | null; color: string | null; notes: string | null;
  tested: boolean; unlocked: boolean; has_box: boolean; status: string; warranty?: string | null; sample?: boolean; removed_at?: string | null; hold_until?: string | null;
  created_at: string; updated_at?: string; listing_photos?: { path: string; position: number }[] | null;
}
export interface ProfileRow { id: string; name: string; color: string | null; created_at: string }
export interface SearchRow { id: string; name: string; query: { q?: string; f?: Filters } | null; created_at: string }
export interface ThreadRow { id: string; listing_id: string; buyer_id: string; created_at: string }
export interface MessageRow { id: number | string; thread_id: string; sender_id: string; body: string; created_at: string; read_at: string | null }

export interface SlipRow {
  id: string; code: string; listing_id: string | null; customer_id: string | null; customer_name: string; customer_email: string | null;
  brand: string; model: string; storage: string | null; color: string | null; imei: string | null; price: number | null;
  sold_at: string; warranty_label: string; warranty_days: number; expires_at: string; emailed_at: string | null; email_error: string | null;
  voided_at: string | null; void_reason: string | null; void_note: string | null; voided_by_name: string | null;
}
export const SLIP_COLUMNS = 'id,code,listing_id,customer_id,customer_name,customer_email,brand,model,storage,color,imei,price,sold_at,warranty_label,warranty_days,expires_at,emailed_at,email_error,voided_at,void_reason,void_note,voided_by_name';

const ms = (iso: string) => new Date(iso).getTime();

export const rowToSlip = (r: SlipRow): Slip => ({
  id: r.id, code: r.code, listingId: r.listing_id ?? undefined, customerId: r.customer_id ?? undefined,
  name: r.customer_name, email: r.customer_email ?? undefined, brand: r.brand, model: r.model, storage: r.storage ?? undefined,
  color: r.color ?? undefined, imei: r.imei ?? undefined, price: r.price ?? undefined, soldAt: ms(r.sold_at), label: r.warranty_label,
  days: r.warranty_days, expiresAt: ms(r.expires_at), emailedAt: r.emailed_at ? ms(r.emailed_at) : undefined, emailError: r.email_error ?? undefined,
  voidedAt: r.voided_at ? ms(r.voided_at) : undefined, voidReason: (r.void_reason as Slip['voidReason']) ?? undefined, voidNote: r.void_note ?? undefined, voidedBy: r.voided_by_name ?? undefined,
});

export function rowToListing(r: ListingRow): Listing {
  return {
    id: r.id, brand: r.brand, model: r.model, year: r.year ?? 0, storage: r.storage,
    price: r.price, prevPrice: r.prev_price ?? undefined, condition: r.condition.trim(), battery: r.battery,
    color: r.color ?? undefined, notes: r.notes ?? undefined,
    tested: r.tested, unlocked: r.unlocked, box: r.has_box, status: r.status === 'sold' ? 'sold' : r.status === 'reserved' && !(r.hold_until && ms(r.hold_until) <= Date.now()) ? 'reserved' : 'active', holdUntil: r.status === 'reserved' && r.hold_until && ms(r.hold_until) > Date.now() ? ms(r.hold_until) : undefined, warranty: r.warranty || undefined,
    createdAt: ms(r.created_at), updatedAt: r.updated_at ? ms(r.updated_at) : undefined,
    np: r.listing_photos?.length ?? 0, sample: r.sample || undefined, removedAt: r.removed_at ? ms(r.removed_at) : undefined,
  };
}

/** Columns an admin may write. created_at is deliberately absent: the database decides it (bumps are explicit). */
export function listingToRow(l: Listing) {
  return {
    brand: l.brand, model: l.model, year: l.year, storage: l.storage, price: l.price, prev_price: l.prevPrice ?? null,
    condition: l.condition, battery: l.battery, color: l.color || null, notes: l.notes || null,
    tested: l.tested, unlocked: l.unlocked, has_box: l.box, status: l.status, warranty: l.warranty || null,
    hold_until: l.status === 'reserved' && l.holdUntil ? new Date(l.holdUntil).toISOString() : null,
  };
}

export const rowToProfile = (r: ProfileRow, contact?: string): Profile => ({
  name: r.name, color: r.color ?? undefined, contact, joined: ms(r.created_at),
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
  if (m.includes('rate limit')) return 'Too many emails were sent just now. Please wait a few minutes and try again.';
  if (m.includes('invalid login credentials')) return 'Wrong email or password.';
  if (m.includes('email not confirmed')) return 'Please confirm your email first – check your inbox for the link.';
  if (m.includes('token has expired') || m.includes('invalid') && m.includes('token')) return 'That code is wrong or has expired. Request a new one.';
  if (m.includes('already registered')) return 'That email already has an account – try signing in instead.';
  if (m.includes('password should be')) return 'Choose a longer password (at least 8 characters).';
  if (m.includes('too many messages')) return 'You’re sending messages too fast. Wait a minute and try again.';
  if (m.includes('too many conversations')) return 'You’ve started a lot of conversations today. Try again tomorrow.';
  if (m.includes('no account with that email')) return 'Nobody with that email has signed in to the store yet. Ask them to sign in once, then add them.';
  if (m.includes('cannot remove yourself')) return 'You can’t remove yourself from the team.';
  if (m.includes('admins only')) return 'Only store admins can do that.';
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

/** Who is looking at the inbox. `staff` viewers speak for the whole store: every admin's messages count as "ours". */
export interface Viewer { me: string; staff: boolean; admins: Set<string> }

/** Inbox summaries, newest conversation first. Unread = messages from the other side that are not marked read. */
export function buildThreads(rows: ThreadRow[], grouped: Record<string, Message[]>, v: Viewer): Thread[] {
  const store = (m: Message) => (v.staff ? v.admins.has(m.senderId) : m.senderId !== v.me);
  const mine = (m: Message) => (v.staff ? v.admins.has(m.senderId) : m.senderId === v.me);
  return rows.map((r): Thread => {
    const ms_ = grouped[r.id] ?? [];
    const last = ms_[ms_.length - 1];
    return {
      id: r.id, listingId: r.listing_id, customerId: r.buyer_id, createdAt: ms(r.created_at),
      lastAt: last ? last.ts : ms(r.created_at), last: last?.body ?? '', lastFromStore: last ? store(last) : false,
      unread: ms_.filter((m) => !mine(m) && !m.read).length,
    };
  }).sort((a, b) => b.lastAt - a.lastAt);
}

/** The reverse of `buildThreads`' input, for re-deriving summaries from what is already in memory. */
export const threadToRow = (t: Thread): ThreadRow => ({ id: t.id, listing_id: t.listingId, buyer_id: t.customerId, created_at: new Date(t.createdAt).toISOString() });
