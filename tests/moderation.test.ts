import { describe, expect, it } from 'vitest';
import { groupReports, hideReason, HIDE_REASONS } from '../src/moderation';
import { friendlyError, rowToListing, rowToModAction, rowToReport, rowToSuspension, type ListingRow } from '../src/backend/mapping';
import type { Report } from '../src/types';

const rep = (id: string, listingId: string, ts: number, over: Partial<Report> = {}): Report =>
  ({ id, listingId, model: 'iPhone 15', brand: 'Apple', price: 32000, sellerId: 's' + listingId, reason: 'Other', detail: '', by: 'u' + id, ts, ...over });

describe('groupReports', () => {
  it('makes one entry per listing, most-reported first, then most recent', () => {
    const g = groupReports([rep('1', 'a', 100), rep('2', 'b', 300), rep('3', 'a', 200), rep('4', 'c', 400), rep('5', 'b', 250)]);
    expect(g.map((x) => x.listingId)).toEqual(['b', 'a', 'c']); // b and a have 2 reports (b is more recent); c has 1
    expect(g[0].reports.map((r) => r.id)).toEqual(['2', '5']); // newest report first inside a group
    expect(g[1].newest).toBe(200);
  });
  it('is empty with no reports', () => { expect(groupReports([])).toEqual([]); });
  it('keeps the listing details and seller on the group', () => {
    expect(groupReports([rep('1', 'a', 1)])[0]).toMatchObject({ listingId: 'a', model: 'iPhone 15', brand: 'Apple', price: 32000, sellerId: 'sa' });
  });
});

describe('hideReason', () => {
  it('joins the reason and a note, and fits the 200 characters the database allows', () => {
    expect(hideReason('Scam or fake listing', '')).toBe('Scam or fake listing');
    expect(hideReason('Other', '  stolen photos ')).toBe('Other – stolen photos');
    expect(hideReason('Other', 'x'.repeat(500))).toHaveLength(200);
    expect(HIDE_REASONS).toContain('Scam or fake listing');
  });
});

describe('moderation mapping', () => {
  const row = (over: Partial<ListingRow> = {}): ListingRow => ({
    id: 'l', seller_id: 's', brand: 'Apple', model: 'iPhone', year: 2023, storage: '128 GB', price: 1, prev_price: null, condition: 'B',
    battery: 90, color: null, notes: null, city: null, tested: true, unlocked: true, has_box: false, status: 'active', hidden: false,
    created_at: '2026-12-01T00:00:00Z', ...over,
  });
  it('carries a moderator reason only while the listing is hidden', () => {
    expect(rowToListing(row({ hidden: true, hidden_reason: 'Scam' })).hiddenReason).toBe('Scam');
    expect(rowToListing(row({ hidden: true, hidden_reason: null })).hiddenReason).toBe('Hidden by a moderator');
    expect(rowToListing(row({ hidden: false, hidden_reason: 'old' })).hiddenReason).toBeUndefined();
  });
  it('maps reports with the listing they are about', () => {
    const r = rowToReport({ id: 'r', listing_id: 'l', reporter_id: 'u', reason: 'Other', detail: null, created_at: '2026-12-01T00:00:00Z', listings: { brand: 'Apple', model: 'iPhone', price: 5, seller_id: 's' } });
    expect(r).toMatchObject({ brand: 'Apple', price: 5, sellerId: 's' });
  });
  it('maps the audit log and suspensions, tolerating an unknown action', () => {
    expect(rowToModAction({ id: 'a', mod_id: 'm', action: 'suspend', subject: 'Bob', reason: null, created_at: '2026-12-01T00:00:00Z' })).toMatchObject({ action: 'suspend', reason: '' });
    expect(rowToModAction({ id: 'a', mod_id: 'm', action: 'weird', subject: 'x', reason: 'y', created_at: '2026-12-01T00:00:00Z' }).action).toBe('hide');
    expect(rowToSuspension({ user_id: 'u', reason: null, created_at: '2026-12-01T00:00:00Z' })).toMatchObject({ userId: 'u', reason: '' });
  });
  it('explains a suspension in plain language', () => {
    expect(friendlyError('Your account is suspended')).toMatch(/suspended.*contact support/);
  });
});
