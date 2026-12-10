import { describe, it, expect } from 'vitest';
import { isFullCode, normalizeCode, slipMatches } from '../src/passcode';

const s = { code: 'TT-BCA6-4312', name: 'Maria Santos', brand: 'Apple', model: 'iPhone 15', imei: '490154203237518' };
describe('pass numbers', () => {
  it('accepts any way of typing a number', () => {
    for (const v of ['TT-BCA6-4312', 'tt-bca6-4312', 'ttbca64312', ' TT BCA6 4312 ']) expect(normalizeCode(v)).toBe('TT-BCA6-4312');
    expect(isFullCode('tt bca6 4312')).toBe(true);
    expect(isFullCode('TT-BCA6')).toBe(false);
  });
  it('finds a pass by number, buyer, phone or IMEI', () => {
    expect(slipMatches(s, 'ttbca64312')).toBe(true);
    expect(slipMatches(s, 'TT-ZZZZ-0000')).toBe(false);
    expect(slipMatches(s, 'maria')).toBe(true);
    expect(slipMatches(s, 'iphone 15')).toBe(true);
    expect(slipMatches(s, '3237518')).toBe(true);
    expect(slipMatches(s, 'samsung')).toBe(false);
    expect(slipMatches(s, '')).toBe(true);
  });
  it('a complete but different number does not match by accident', () => {
    expect(slipMatches({ ...s, code: 'TT-BCA6-4313' }, 'TT-BCA6-4312')).toBe(false);
  });
});

import { canVoid, passState } from '../src/passcode';
import { bucketSales, topModels } from '../src/report';
describe('void sales', () => {
  const H = 3600_000, now = Date.parse('2026-12-11T10:00:00Z');
  it('a void pass is void, whatever its dates say', () => {
    expect(passState({ expiresAt: now + 5 * H }, now)).toBe('valid');
    expect(passState({ expiresAt: now - H }, now)).toBe('expired');
    expect(passState({ expiresAt: now + 5 * H, voidedAt: now - H }, now)).toBe('void');
    expect(passState({ expiresAt: now - 5 * H, voidedAt: now - H }, now)).toBe('void');
  });
  it('staff may void only in the first 24 hours; an owner any time', () => {
    expect(canVoid(now - 23 * H, false, now)).toBe(true);
    expect(canVoid(now - 25 * H, false, now)).toBe(false);
    expect(canVoid(now - 400 * H, true, now)).toBe(true);
  });
  it('the sales report leaves void sales out', () => {
    const s = (id: string, price: number, voidedAt?: number) => ({ id, code: id, name: 'x', brand: 'Apple', model: 'iPhone 13', price, soldAt: now - H, label: '', days: 30, expiresAt: now + H, voidedAt }) as never;
    const slips = [s('a', 1000), s('b', 2000, now), s('c', 3000)];
    const b = bucketSales(slips, () => undefined, 'week', now);
    expect(b.reduce((n, x) => n + x.count, 0)).toBe(2);
    expect(b.reduce((n, x) => n + x.revenue, 0)).toBe(4000);
    expect(topModels(slips, 0)[0].count).toBe(2);
  });
});

import { idleStatus, IDLE_LIMIT_MS, IDLE_WARN_MS } from '../src/idle';
describe('idle sign-out timing', () => {
  const t0 = 1_000_000_000;
  it('is active, then warns two minutes before the end, then signs out', () => {
    expect(idleStatus(t0 + 60_000, t0).state).toBe('active');
    expect(idleStatus(t0 + IDLE_LIMIT_MS - IDLE_WARN_MS - 1, t0).state).toBe('active');
    expect(idleStatus(t0 + IDLE_LIMIT_MS - IDLE_WARN_MS, t0).state).toBe('warn');
    expect(idleStatus(t0 + IDLE_LIMIT_MS - 1000, t0)).toEqual({ state: 'warn', leftMs: 1000 });
    expect(idleStatus(t0 + IDLE_LIMIT_MS, t0).state).toBe('out');
    expect(idleStatus(t0 + 10 * IDLE_LIMIT_MS, t0).leftMs).toBe(0);
  });
  it('a clock that went backwards counts as active', () => { expect(idleStatus(t0 - 5000, t0).state).toBe('active'); });
});
