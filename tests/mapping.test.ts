import { describe, expect, it } from 'vitest';
import {
  friendlyError, listingToRow, pathFromPublicUrl, reviewsFromRows, rowToListing, rowToProfile, rowToReport, rowToSearch,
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
