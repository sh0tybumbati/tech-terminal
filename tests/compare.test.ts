import { describe, it, expect } from 'vitest';
import { compareRows, storageGb, tally } from '../src/compare';
import type { Listing } from '../src/types';

const base = { id: 'x', brand: 'Apple', model: 'iPhone', year: 2023, storage: '128 GB', condition: 'B', battery: 90, price: 30000, tested: true, unlocked: true, box: false, status: 'active', createdAt: 1 } as Listing;
const m = (n: number) => '₱' + n;
const row = (rows: ReturnType<typeof compareRows>, l: string) => rows.find((r) => r.label === l)!;

describe('compare two phones', () => {
  it('reads storage sizes', () => {
    expect(storageGb('256 GB')).toBe(256); expect(storageGb('1 TB')).toBe(1024); expect(storageGb('?')).toBe(0);
  });
  it('lower price, newer year, more storage, better grade and battery win', () => {
    const a = base, b = { ...base, price: 25000, year: 2024, storage: '1 TB', condition: 'A', battery: 98 } as Listing;
    const r = compareRows(a, b, m);
    for (const l of ['Price', 'Year', 'Storage', 'Condition', 'Battery']) expect(row(r, l).better, l).toBe('b');
    expect(tally(r)).toEqual({ a: 0, b: 5 });
  });
  it('gives no winner for equal values or unknown battery', () => {
    const r = compareRows(base, { ...base, battery: null }, m);
    expect(row(r, 'Price').better).toBeNull(); expect(row(r, 'Battery').better).toBeNull(); expect(row(r, 'Battery').b).toBe('Not given');
    expect(row(r, 'Colour').better).toBeNull();
  });
  it('prefers tested, unlocked, boxed and covered phones', () => {
    const r = compareRows(base, { ...base, tested: false, unlocked: false, box: true, warranty: '7-day store warranty' } as Listing, m);
    expect(row(r, 'Tested by the store').better).toBe('a'); expect(row(r, 'Unlocked').better).toBe('a');
    expect(row(r, 'Box').better).toBe('b'); expect(row(r, 'Warranty').better).toBe('b');
    expect(row(r, 'Warranty').a).toBe('None');
  });
  it('treats "No warranty" as none', () => {
    const r = compareRows({ ...base, warranty: 'No warranty' } as Listing, base, m);
    expect(row(r, 'Warranty').better).toBeNull();
  });
});
