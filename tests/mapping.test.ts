import { describe, expect, it } from 'vitest';
import {
  buildThreads, friendlyError, groupMessages, listingToRow, rowToMessage, pathFromPublicUrl, rowToListing, rowToProfile, rowToSearch, threadToRow,
  type ListingRow, type Viewer,
} from '../src/backend/mapping';

const row = (over: Partial<ListingRow> = {}): ListingRow => ({
  id: 'l1', brand: 'Apple', model: 'iPhone 15', year: 2023, storage: '128 GB', price: 32000, prev_price: null,
  condition: 'B', battery: 91, color: 'Blue', notes: null, tested: true, unlocked: false, has_box: true, status: 'active',
  created_at: '2026-12-01T10:00:00Z', listing_photos: [{ path: 'l1/a.jpg', position: 0 }, { path: 'l1/b.jpg', position: 1 }], ...over,
});

describe('rowToListing', () => {
  it('maps database columns to the UI shape', () => {
    const l = rowToListing(row({ sample: true }));
    expect(l).toMatchObject({ id: 'l1', box: true, np: 2, sample: true, status: 'active', condition: 'B' });
    expect(l.createdAt).toBe(Date.parse('2026-12-01T10:00:00Z'));
    expect(l.prevPrice).toBeUndefined();
    expect(l.notes).toBeUndefined();
  });
  it('maps the reserved status and the public warranty, and writes both back', () => {
    const l = rowToListing(row({ status: 'reserved', warranty: '7-day store warranty' }));
    expect(l).toMatchObject({ status: 'reserved', warranty: '7-day store warranty' });
    expect(listingToRow(l)).toMatchObject({ status: 'reserved', warranty: '7-day store warranty' });
    expect(listingToRow({ ...l, warranty: undefined }).warranty).toBeNull();
  });
  it('never carries private fields (IMEI, cost) on a listing', () => {
    const l = rowToListing(row({ imei: '123', cost: 5 } as never)) as unknown as Record<string, unknown>;
    for (const k of ['imei', 'cost', 'note']) expect(l[k]).toBeUndefined();
    expect(Object.keys(listingToRow(rowToListing(row())))).not.toContain('imei');
  });
  it('has no seller or location: the stock belongs to the store', () => {
    const l = rowToListing(row()) as unknown as Record<string, unknown>;
    for (const k of ['sellerId', 'seller', 'city', 'contact', 'hiddenReason']) expect(l[k]).toBeUndefined();
  });
  it('trims the padding of a char(1) condition and keeps a price drop', () => {
    const l = rowToListing(row({ condition: 'A ', prev_price: 35000 }));
    expect(l.condition).toBe('A');
    expect(l.prevPrice).toBe(35000);
  });
  it('treats a phone with no photo rows as np = 0 and unknown status as active', () => {
    expect(rowToListing(row({ listing_photos: null })).np).toBe(0);
    expect(rowToListing(row({ status: 'weird' })).status).toBe('active');
  });
});

describe('listingToRow', () => {
  it('never sends created_at (the database owns it) or any seller or moderation column', () => {
    const r = listingToRow(rowToListing(row()));
    for (const k of ['created_at', 'seller_id', 'hidden', 'city']) expect(Object.keys(r)).not.toContain(k);
    expect(r).toMatchObject({ has_box: true, prev_price: null, color: 'Blue', notes: null });
  });
});

describe('profiles and searches', () => {
  it('maps a customer profile', () => {
    const p = rowToProfile({ id: 'u', name: 'Mia', color: '#fff', created_at: '2026-01-01T00:00:00Z' }, 'Viber');
    expect(p).toMatchObject({ name: 'Mia', color: '#fff', contact: 'Viber' });
    expect(p.joined).toBe(Date.parse('2026-01-01T00:00:00Z'));
  });
  it('restores a saved search from its jsonb', () => {
    expect(rowToSearch({ id: 'x', name: 'n', query: { q: 'pro' }, created_at: '2026-01-01T00:00:00Z' }).q).toBe('pro');
    expect(rowToSearch({ id: 'x', name: 'n', query: null, created_at: '2026-01-01T00:00:00Z' }).q).toBe('');
  });
});

describe('photo URLs', () => {
  it('recovers the storage path from a public URL', () => {
    expect(pathFromPublicUrl('https://x.supabase.co/storage/v1/object/public/listing-photos/l1/a%20b.jpg?t=1')).toBe('l1/a b.jpg');
    expect(pathFromPublicUrl('data:image/jpeg;base64,AAAA')).toBeNull();
  });
});

describe('friendlyError', () => {
  it('turns known failures into plain language', () => {
    expect(friendlyError('Invalid login credentials')).toBe('Wrong email or password.');
    expect(friendlyError('email rate limit exceeded')).toMatch(/wait a few minutes/);
    expect(friendlyError('Token has expired or is invalid')).toMatch(/code is wrong or has expired/);
    expect(friendlyError('new row violates row-level security policy for table "listings"')).toMatch(/permission/);
    expect(friendlyError('Admins only')).toMatch(/Only store admins/);
    expect(friendlyError('No account with that email has signed in yet')).toMatch(/signed in to the store/);
    expect(friendlyError('You cannot remove yourself')).toMatch(/yourself/);
  });
  it('explains the chat limits', () => {
    expect(friendlyError('Too many messages: slow down')).toMatch(/too fast/);
    expect(friendlyError('Too many conversations started today')).toMatch(/Try again tomorrow/);
  });
  it('passes unknown messages through unchanged', () => {
    expect(friendlyError('something odd')).toBe('something odd');
  });
});

describe('chat threads', () => {
  const T = (id: string, customer = 'cust') => ({ id, listing_id: 'l' + id, buyer_id: customer, created_at: '2026-12-01T10:00:00Z' });
  const M = (id: number, thread: string, sender: string, body: string, at: string, read = false) =>
    rowToMessage({ id, thread_id: thread, sender_id: sender, body, created_at: at, read_at: read ? at : null });
  const customer: Viewer = { me: 'cust', staff: false, admins: new Set() };
  const staff: Viewer = { me: 'adminA', staff: true, admins: new Set(['adminA', 'adminB']) };

  it('maps a message row', () => {
    expect(M(7, 't1', 'cust', 'hi', '2026-12-01T10:05:00Z')).toMatchObject({ id: '7', threadId: 't1', senderId: 'cust', body: 'hi', read: false });
  });
  it('orders each thread oldest first, even when rows arrive newest first', () => {
    const g = groupMessages([M(3, 't1', 'adminA', 'c', '2026-12-01T10:03:00Z'), M(1, 't1', 'cust', 'a', '2026-12-01T10:01:00Z'), M(2, 't1', 'adminB', 'b', '2026-12-01T10:02:00Z')]);
    expect(g.t1.map((m) => m.body)).toEqual(['a', 'b', 'c']);
  });
  const g = groupMessages([
    M(1, 't1', 'cust', 'still there?', '2026-12-01T10:01:00Z'),
    M(2, 't1', 'adminB', 'yes!', '2026-12-01T10:02:00Z'),
    M(3, 't2', 'cust', 'hello', '2026-12-01T11:00:00Z'),
  ]);
  it("summarises a customer's inbox: newest first, last message, store replies are the unread ones", () => {
    const out = buildThreads([T('t1'), T('t2')], g, customer);
    expect(out.map((t) => t.id)).toEqual(['t2', 't1']);
    expect(out[1]).toMatchObject({ last: 'yes!', lastFromStore: true, unread: 1, customerId: 'cust' });
    expect(out[0]).toMatchObject({ last: 'hello', lastFromStore: false, unread: 0 });
  });
  it('for staff, any admin counts as the store and customer messages are the unread ones', () => {
    const out = buildThreads([T('t1'), T('t2')], g, staff);
    expect(out.find((t) => t.id === 't2')).toMatchObject({ unread: 1, lastFromStore: false }); // the customer's unanswered hello
    expect(out.find((t) => t.id === 't1')).toMatchObject({ unread: 1, lastFromStore: true }); // adminB's reply does not count as theirs to read
  });
  it("one admin's reply counts as answered for every other admin", () => {
    const other: Viewer = { me: 'adminB', staff: true, admins: staff.admins };
    expect(buildThreads([T('t1')], g, other)[0].lastFromStore).toBe(true);
    expect(buildThreads([T('t1')], g, staff)[0].lastFromStore).toBe(true);
  });
  it('messages marked read are not unread', () => {
    const read = groupMessages([M(1, 't1', 'adminA', 'hi', '2026-12-01T10:01:00Z', true)]);
    expect(buildThreads([T('t1')], read, customer)[0].unread).toBe(0);
  });
  it('a thread with no messages has an empty last line', () => {
    expect(buildThreads([T('t9')], {}, customer)[0]).toMatchObject({ last: '', unread: 0, lastFromStore: false });
  });
  it('round-trips through threadToRow', () => {
    const [t] = buildThreads([T('t1')], g, customer);
    expect(threadToRow(t)).toEqual({ ...T('t1'), created_at: '2026-12-01T10:00:00.000Z' });
  });
});
