import { describe, expect, it, beforeEach, vi } from 'vitest';
import { describeSearch, filterLabels, filtersActive, passes, sortListings, storageGB, SORTS } from '../src/filter';
import { F0, EXP_MS, expired, live, ratingOf, state } from '../src/state';
import { seedDemo } from '../src/demo';
import { ago, money, num } from '../src/util';
import { CAT, BRANDS } from '../src/catalog';
import type { Listing } from '../src/types';

const phone = (over: Partial<Listing> = {}): Listing => ({
  id: 'x1', brand: 'Apple', model: 'iPhone 15 Pro', year: 2023, storage: '256 GB', condition: 'B', battery: 88, price: 52000,
  color: 'Natural Titanium', sellerId: 's1', tested: true, unlocked: true, box: false, status: 'active', createdAt: Date.now(), np: 2, ...over,
});

describe('passes()', () => {
  it('matches free text across brand, model, storage, year and colour', () => {
    for (const q of ['apple', 'iphone 15', '256', '2023', 'titanium']) expect(passes(phone(), q, F0())).toBe(true);
    expect(passes(phone(), 'galaxy', F0())).toBe(false);
  });
  it('applies each filter', () => {
    const l = phone();
    expect(passes(l, '', { ...F0(), brand: 'Samsung' })).toBe(false);
    expect(passes(l, '', { ...F0(), min: '60000' })).toBe(false);
    expect(passes(l, '', { ...F0(), max: '50000' })).toBe(false);
    expect(passes(l, '', { ...F0(), min: '50000', max: '60000' })).toBe(true);
    expect(passes(l, '', { ...F0(), conds: ['A'] })).toBe(false);
    expect(passes(l, '', { ...F0(), conds: ['A', 'B'] })).toBe(true);
    expect(passes(l, '', { ...F0(), batt: '90' })).toBe(false);
    expect(passes(l, '', { ...F0(), batt: '85' })).toBe(true);
    expect(passes(l, '', { ...F0(), storage: '512 GB' })).toBe(false);
    expect(passes(phone({ unlocked: false }), '', { ...F0(), unlocked: true })).toBe(false);
    expect(passes(phone({ tested: false }), '', { ...F0(), tested: true })).toBe(false);
    expect(passes(phone({ np: 0 }), '', { ...F0(), photos: true })).toBe(false);
  });
  it('treats a missing battery reading as not meeting a battery minimum', () => {
    expect(passes(phone({ battery: null }), '', { ...F0(), batt: '50' })).toBe(false);
    expect(passes(phone({ battery: null }), '', F0())).toBe(true);
  });
});

describe('filter chips and saved-search names', () => {
  it('counts active filters; the sort order is not a filter', () => {
    expect(filtersActive(F0())).toBe(0);
    expect(filtersActive({ ...F0(), brand: 'Apple', unlocked: true })).toBe(2);
    expect(filtersActive({ ...F0(), sort: 'low' })).toBe(0);
  });
  it('each chip removes only its own filter', () => {
    const f = { ...F0(), brand: 'Apple', min: '1000', max: '5000', unlocked: true };
    const labels = filterLabels(f);
    expect(labels.map((x) => x[0])).toEqual(['Apple', '₱1,000 – ₱5,000', 'Unlocked']);
    labels[1][1]();
    expect([f.min, f.max, f.brand, f.unlocked]).toEqual(['', '', 'Apple', true]);
  });
  it('names a search from its text and filters', () => {
    expect(describeSearch('', F0())).toBe('Everything');
    expect(describeSearch('pro max', { ...F0(), brand: 'Apple', sort: 'high' })).toBe('“pro max” · Apple · Price: high to low');
  });
});

describe('listing lifetime', () => {
  beforeEach(() => { state.hiddenIds = new Set(); });
  it('expires after 30 days unless it is a demo listing', () => {
    const old = phone({ createdAt: Date.now() - EXP_MS - 1000 });
    expect(live(old)).toBe(false);
    expect(expired(old)).toBe(true);
    expect(live({ ...old, demo: true })).toBe(true);
    expect(expired({ ...old, demo: true })).toBe(false);
  });
  it('hides sold and moderator-hidden listings', () => {
    expect(live(phone({ status: 'sold' }))).toBe(false);
    state.hiddenIds.add('x1');
    expect(live(phone())).toBe(false);
  });
});

describe('ratings', () => {
  it('averages every review of a seller', () => {
    state.reviews = { a: { s1: { stars: 5, ts: 1 } }, b: { s1: { stars: 4, ts: 2 }, s2: { stars: 1, ts: 3 } } };
    expect(ratingOf('s1')).toEqual({ n: 2, avg: 4.5 });
    expect(ratingOf('nobody')).toEqual({ n: 0, avg: 0 });
  });
});

describe('demo seed and catalog', () => {
  it('seeds 38 active demo listings that all use known brands and valid grades', () => {
    const rows = seedDemo();
    expect(rows).toHaveLength(38);
    expect(new Set(rows.map((r) => r.id)).size).toBe(38);
    for (const r of rows) {
      expect(BRANDS).toContain(r.brand);
      expect('ABC').toContain(r.condition);
      expect(r.status).toBe('active');
      expect(r.price).toBeGreaterThanOrEqual(500);
    }
  });
  it('lists storage options for every catalogued model', () => {
    for (const b of BRANDS) for (const m of CAT[b]) expect(m.s.length).toBeGreaterThan(0);
  });
});

describe('formatting', () => {
  it('formats money and numbers', () => {
    expect(money(92000)).toBe('₱92,000');
    expect(num('1234567')).toBe('1,234,567');
  });
  it('words relative times', () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-12-09T12:00:00Z'));
    const t = Date.now();
    expect(ago(t - 5_000)).toBe('just now');
    expect(ago(t - 5 * 60_000)).toBe('5 min ago');
    expect(ago(t - 3 * 3_600_000)).toBe('3 h ago');
    expect(ago(t - 2 * 86_400_000)).toBe('2 d ago');
    vi.useRealTimers();
  });
});

describe('sort order', () => {
  const a = phone({ id: 'a', model: 'Galaxy S24', year: 2024, storage: '256 GB', price: 40000, createdAt: 3000 });
  const b = phone({ id: 'b', model: 'Galaxy S9', year: 2018, storage: '1 TB', price: 9000, createdAt: 1000 });
  const c = phone({ id: 'c', model: 'Galaxy S22', year: 2022, storage: '128 GB', price: 25000, createdAt: 2000 });
  const ids = (s: Parameters<typeof sortListings>[1], list = [a, b, c]) => sortListings(list, s).map((l) => l.id).join('');
  it('defaults to newest post first, and can reverse it', () => {
    expect(SORTS[0][0]).toBe('new');
    expect(ids('new')).toBe('acb');
    expect(ids('old')).toBe('bca');
  });
  it('sorts by year, size (TB counts as 1024 GB), price and model in both directions', () => {
    expect(ids('year-desc')).toBe('acb'); expect(ids('year-asc')).toBe('bca');
    expect(ids('size-desc')).toBe('bac'); expect(ids('size-asc')).toBe('cab');
    expect(ids('low')).toBe('bca'); expect(ids('high')).toBe('acb');
    expect(ids('model-asc')).toBe('bca'); expect(ids('model-desc')).toBe('acb'); // numbers sort naturally: S9 < S22 < S24
  });
  it('breaks ties by newest post and does not change the input list', () => {
    const t1 = phone({ id: 't1', price: 100, createdAt: 10 }), t2 = phone({ id: 't2', price: 100, createdAt: 20 });
    expect(ids('low', [t1, t2])).toBe('t2t1');
    const list = [a, b, c];
    sortListings(list, 'low');
    expect(list.map((l) => l.id).join('')).toBe('abc');
  });
  it('reads storage sizes', () => {
    expect([storageGB('64 GB'), storageGB('1 TB'), storageGB('2 TB'), storageGB('')]).toEqual([64, 1024, 2048, 0]);
  });
});
