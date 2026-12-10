import { describe, it, expect } from 'vitest';
import { holdLeft, holdUntil } from '../src/hold';
import { expireHolds, state } from '../src/state';
import type { Listing } from '../src/types';

const H = 3600_000;
describe('holds', () => {
  it('computes the end of a hold', () => {
    expect(holdUntil(24, 1000)).toBe(1000 + 24 * H);
    expect(holdUntil(0, 1000)).toBeUndefined();
  });
  it('says how long is left', () => {
    const now = 1_000_000;
    expect(holdLeft(undefined, now)).toBe('');
    expect(holdLeft(now - 1, now)).toBe('expired');
    expect(holdLeft(now + 20 * 60_000, now)).toBe('under an hour left');
    expect(holdLeft(now + 5 * H, now)).toBe('about 5 hours left');
    expect(holdLeft(now + 1 * H + 10, now)).toBe('about 1 hour left');
    expect(holdLeft(now + 72 * H, now)).toBe('3 days left');
  });
  it('puts a phone back on sale once its hold has run out', () => {
    const base = { brand: 'A', model: 'B', year: 2024, storage: '128 GB', condition: 'A', battery: 90, price: 1, tested: true, unlocked: true, box: false, createdAt: 1 };
    state.listings = [
      { ...base, id: 'old', status: 'reserved', holdUntil: 500 },
      { ...base, id: 'live', status: 'reserved', holdUntil: 5000 },
      { ...base, id: 'open-ended', status: 'reserved' },
    ] as Listing[];
    expect(expireHolds(1000)).toBe(1);
    expect(state.listings.map((l) => l.status)).toEqual(['active', 'reserved', 'reserved']);
    expect(state.listings[0].holdUntil).toBeUndefined();
  });
});
