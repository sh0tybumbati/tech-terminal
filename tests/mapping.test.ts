import { describe, expect, it } from 'vitest';
import {
  buildThreads, friendlyError, groupMessages, listingToRow, rowToMessage, pathFromPublicUrl, reviewsFromRows, rowToListing, rowToProfile, rowToReport, rowToSearch,
  type ListingRow,
} from '../src/backend/mapping';

const row = (over: Partial<ListingRow> = {}): ListingRow => ({
  id: 'l1', seller_id: 's1', brand: 'Apple', model: 'iPhone 15', year: 2023, storage: '128 GB', price: 32000, prev_price: null,
  condition: 'B', battery: 91, color: 'Blue', notes: null, city: 'Makati', tested: true, unlocked: false, has_box: true, status: 'active',
  hidden: false, created_at: '2026-12-01T10:00:00Z', listing_photos: [{ path: 'u/l1/a.jpg', position: 0 }, { path: 'u/l1/b.jpg', position: 1 }], ...over,
});

describe('rowToListing', () => {
  it('maps database columns to the UI shape', () => {
    const l = rowToListing(row(), { contact: 'Viber 1', sellerName: 'Mia', demo: true });
    expect(l).toMatchObject({ id: 'l1', sellerId: 's1', seller: 'Mia', box: true, np: 2, contact: 'Viber 1', demo: true, status: 'active', condition: 'B' });
    expect(l.createdAt).toBe(Date.parse('2026-12-01T10:00:00Z'));
    expect(l.prevPrice).toBeUndefined();
    expect(l.notes).toBeUndefined();
  });
  it('trims the padding of a char(1) condition and keeps a price drop', () => {
    const l = rowToListing(row({ condition: 'A ', prev_price: 35000 }));
    expect(l.condition).toBe('A');
    expect(l.prevPrice).toBe(35000);
  });
  it('treats a listing with no photo rows as np = 0 and unknown status as active', () => {
    expect(rowToListing(row({ listing_photos: null })).np).toBe(0);
    expect(rowToListing(row({ status: 'weird' })).status).toBe('active');
  });
});

describe('listingToRow', () => {
  it('never sends created_at or seller_id (the database owns those)', () => {
    const r = listingToRow(rowToListing(row()));
    expect(Object.keys(r)).not.toContain('created_at');
    expect(Object.keys(r)).not.toContain('seller_id');
    expect(Object.keys(r)).not.toContain('hidden');
    expect(r).toMatchObject({ has_box: true, prev_price: null, color: 'Blue', notes: null });
  });
});

describe('profiles, reviews, reports, searches', () => {
  it('maps a profile and flags demo sellers', () => {
    const p = rowToProfile({ id: 'u', name: 'Mia', city: null, bio: 'hi', color: '#fff', created_at: '2026-01-01T00:00:00Z', is_demo: true }, 'Viber');
    expect(p).toMatchObject({ name: 'Mia', bio: 'hi', contact: 'Viber', demo: true });
    expect(p.city).toBeUndefined();
  });
  it('groups reviews by reviewer then seller', () => {
    const r = reviewsFromRows([
      { reviewer_id: 'a', seller_id: 's', stars: 5, body: 'great', created_at: '2026-01-01T00:00:00Z' },
      { reviewer_id: 'a', seller_id: 't', stars: 3, body: null, created_at: '2026-01-02T00:00:00Z' },
    ]);
    expect(r.a.s.stars).toBe(5);
    expect(r.a.s.text).toBe('great');
    expect(r.a.t.text).toBeUndefined();
  });
  it('maps a report with and without its listing', () => {
    const base = { id: 'r1', listing_id: 'l1', reporter_id: 'u', reason: 'Scam', detail: null, created_at: '2026-01-01T00:00:00Z' };
    expect(rowToReport({ ...base, listings: { model: 'iPhone', seller_id: 's' } })).toMatchObject({ model: 'iPhone', sellerId: 's', detail: '' });
    expect(rowToReport({ ...base, listings: null }).model).toBe('Unknown listing');
  });
  it('restores a saved search from its jsonb', () => {
    expect(rowToSearch({ id: 'x', name: 'n', query: { q: 'pro' }, created_at: '2026-01-01T00:00:00Z' }).q).toBe('pro');
    expect(rowToSearch({ id: 'x', name: 'n', query: null, created_at: '2026-01-01T00:00:00Z' }).q).toBe('');
  });
});

describe('photo URLs', () => {
  it('recovers the storage path from a public URL', () => {
    expect(pathFromPublicUrl('https://x.supabase.co/storage/v1/object/public/listing-photos/u1/l1/a%20b.jpg?t=1')).toBe('u1/l1/a b.jpg');
    expect(pathFromPublicUrl('data:image/jpeg;base64,AAAA')).toBeNull();
  });
});

describe('friendlyError', () => {
  it('turns known failures into plain language', () => {
    expect(friendlyError('Too many active listings (limit 15)')).toMatch(/15 active listings/);
    expect(friendlyError('Invalid login credentials')).toBe('Wrong email or password.');
    expect(friendlyError('email rate limit exceeded')).toMatch(/wait a few minutes/);
    expect(friendlyError('Token has expired or is invalid')).toMatch(/code is wrong or has expired/);
    expect(friendlyError('new row violates row-level security policy for table "listings"')).toMatch(/permission/);
  });
  it('passes unknown messages through unchanged', () => {
    expect(friendlyError('something odd')).toBe('something odd');
  });
});

describe('chat threads', () => {
  const T = (id: string, buyer = 'b', seller = 's') => ({ id, listing_id: 'l' + id, buyer_id: buyer, seller_id: seller, created_at: '2026-12-01T10:00:00Z' });
  const M = (id: number, thread: string, sender: string, body: string, at: string, read = false) =>
    rowToMessage({ id, thread_id: thread, sender_id: sender, body, created_at: at, read_at: read ? at : null });
  it('maps a message row', () => {
    expect(M(7, 't1', 'b', 'hi', '2026-12-01T10:05:00Z')).toMatchObject({ id: '7', threadId: 't1', senderId: 'b', body: 'hi', read: false });
  });
  it('orders each thread oldest first, even when rows arrive newest first', () => {
    const g = groupMessages([M(3, 't1', 's', 'c', '2026-12-01T10:03:00Z'), M(1, 't1', 'b', 'a', '2026-12-01T10:01:00Z'), M(2, 't1', 's', 'b', '2026-12-01T10:02:00Z')]);
    expect(g.t1.map((m) => m.body)).toEqual(['a', 'b', 'c']);
  });
  it('summarises threads: newest first, last message, unread count, seller reply', () => {
    const g = groupMessages([
      M(1, 't1', 'b', 'still there?', '2026-12-01T10:01:00Z'),
      M(2, 't1', 's', 'yes!', '2026-12-01T10:02:00Z'),
      M(3, 't2', 'b', 'hello', '2026-12-01T11:00:00Z'),
    ]);
    const out = buildThreads([T('t1'), T('t2')], g, 'b');
    expect(out.map((t) => t.id)).toEqual(['t2', 't1']);
    expect(out[1]).toMatchObject({ last: 'yes!', lastBy: 's', unread: 1, sellerReplied: true });
    expect(out[0]).toMatchObject({ last: 'hello', unread: 0, sellerReplied: false });
    // the seller's own view: the buyer's unanswered message is unread for them
    expect(buildThreads([T('t2')], g, 's')[0].unread).toBe(1);
  });
  it('a thread with no messages has an empty last line', () => {
    expect(buildThreads([T('t9')], {}, 'b')[0]).toMatchObject({ last: '', unread: 0, sellerReplied: false });
  });
  it('explains the chat limits', () => {
    expect(friendlyError('Too many messages: slow down')).toMatch(/too fast/);
    expect(friendlyError('Too many conversations started today')).toMatch(/Try again tomorrow/);
  });
});
