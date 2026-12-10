import { describe, it, expect } from 'vitest';
import { bucketSales, periodStart, topModels, totalsOf } from '../src/report';
import type { Slip } from '../src/types';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const slip = (soldAt: number, price: number, model = 'iPhone 15', brand = 'Apple'): Slip =>
  ({ id: String(soldAt) + price, code: 'TT-0000-0000', name: 'X', brand, model, soldAt, price, label: '', days: 7, expiresAt: soldAt + 1 }) as Slip;

describe('sales report', () => {
  it('starts a week on Monday and a month on the 1st', () => {
    expect(periodStart(at(2026, 12, 11), 'week')).toBe(at(2026, 12, 7, 0)); // Friday -> Monday
    expect(periodStart(at(2026, 12, 13), 'week')).toBe(at(2026, 12, 7, 0)); // Sunday -> Monday before
    expect(periodStart(at(2026, 12, 31), 'month')).toBe(at(2026, 12, 1, 0));
  });
  it('groups sales by week and keeps empty weeks', () => {
    const now = at(2026, 12, 11);
    const b = bucketSales([slip(at(2026, 12, 8), 1000), slip(at(2026, 12, 10), 500), slip(at(2026, 11, 25), 200)], () => undefined, 'week', now, 4);
    expect(b.map((x) => x.count)).toEqual([0, 1, 0, 2]);
    expect(b).toHaveLength(4);
    expect(b[3]).toMatchObject({ count: 2, revenue: 1500 });
    expect(b[0].start).toBeLessThan(b[3].start);
  });
  it('groups by month', () => {
    const b = bucketSales([slip(at(2026, 12, 1), 100), slip(at(2026, 11, 30), 50)], () => undefined, 'month', at(2026, 12, 11), 3);
    expect(b.map((x) => [x.label, x.count])).toEqual([['Oct 2026', 0], ['Nov 2026', 1], ['Dec 2026', 1]]);
  });
  it('counts margin only where a cost is known', () => {
    const s1 = slip(at(2026, 12, 10), 1000), s2 = slip(at(2026, 12, 10, 13), 500);
    const costs: Record<string, number> = { [s1.id]: 700 };
    const t = totalsOf(bucketSales([s1, s2], (s) => costs[s.id], 'week', at(2026, 12, 11), 2));
    expect(t).toEqual({ count: 2, revenue: 1500, margin: 300, costed: 1 });
  });
  it('ignores sales older than the window or in the future', () => {
    const b = bucketSales([slip(at(2025, 1, 1), 9), slip(at(2027, 1, 1), 9)], () => undefined, 'month', at(2026, 12, 11), 3);
    expect(totalsOf(b).count).toBe(0);
  });
  it('lists best sellers', () => {
    const s = [slip(5, 1), slip(6, 1), slip(7, 1, 'Galaxy S24', 'Samsung'), slip(1, 1, 'Old', 'X')];
    expect(topModels(s, 5)).toEqual([{ name: 'Apple iPhone 15', count: 2 }, { name: 'Samsung Galaxy S24', count: 1 }]);
  });
});
