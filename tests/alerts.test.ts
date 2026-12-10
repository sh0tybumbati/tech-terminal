import { describe, it, expect } from 'vitest';
import { alertHtml, alertSubject, alertText, passes, peso, planAlert, type AlertListing, type AlertSearch } from '../supabase/functions/_shared/alerts';

const H = 3600_000, now = 1_000 * H;
const L = (o: Partial<AlertListing> & { id: string }): AlertListing => ({ brand: 'Apple', model: 'iPhone 15', storage: '128 GB', year: 2023, price: 30000, condition: 'B', battery: 90, tested: true, unlocked: true, np: 1, createdAt: now - H, status: 'active', ...o });
const base = { now, checkedAt: now - 2 * H, minGapMs: 20 * H, favs: new Set<string>() };
const iphones: AlertSearch = { name: 'iPhones', q: 'iphone', f: {} };

describe('email alerts', () => {
  it('matches the board’s own search rule', () => {
    expect(passes(L({ id: 'a' }), 'iphone 15', {})).toBe(true);
    expect(passes(L({ id: 'a' }), 'pixel', {})).toBe(false);
    expect(passes(L({ id: 'a' }), '', { max: '25000' })).toBe(false);
    expect(passes(L({ id: 'a' }), '', { conds: ['A'], brand: 'Apple' })).toBe(false);
    expect(passes(L({ id: 'a', np: 0 }), '', { photos: true })).toBe(false);
  });
  it('reports new phones that match a saved search, newest first', () => {
    const p = planAlert({ ...base, searches: [iphones], listings: [L({ id: 'old', createdAt: now - 3 * H }), L({ id: 'x', createdAt: now - 1.5 * H }), L({ id: 'y' }), L({ id: 'g', brand: 'Google', model: 'Pixel 8' })] });
    expect(p.matches.map((m) => m.listing.id)).toEqual(['y', 'x']); // 'old' was already seen; the Pixel does not match
    expect(p.matches[0].search).toBe('iPhones');
  });
  it('ignores sold and reserved phones, and ones from the future', () => {
    const p = planAlert({ ...base, searches: [iphones], listings: [L({ id: 's', status: 'sold' }), L({ id: 'r', status: 'reserved' }), L({ id: 'f', createdAt: now + H })] });
    expect(p.matches).toEqual([]);
  });
  it('reports price drops on saved phones, biggest first, once', () => {
    const drop = (id: string, was: number, nowP: number, at = now - H) => L({ id, prevPrice: was, price: nowP, droppedAt: at, createdAt: now - 50 * H });
    const p = planAlert({ ...base, searches: [], favs: new Set(['a', 'b', 'c', 'd']), listings: [drop('a', 30000, 28000), drop('b', 30000, 20000), drop('c', 30000, 25000, now - 5 * H), drop('d', 30000, 31000), drop('e', 30000, 1000)] });
    expect(p.drops.map((l) => l.id)).toEqual(['b', 'a']); // c was reported before, d did not drop, e is not saved
  });
  it('lists a new phone that is also a saved one only once', () => {
    const l = L({ id: 'z', prevPrice: 35000, price: 30000, droppedAt: now - H });
    const p = planAlert({ ...base, searches: [iphones], favs: new Set(['z']), listings: [l] });
    expect(p.matches).toHaveLength(1); expect(p.drops).toHaveLength(0);
  });
  it('keeps news back inside the quiet period', () => {
    const args = { ...base, searches: [iphones], listings: [L({ id: 'y' })] };
    expect(planAlert({ ...args, sentAt: now - 3 * H }).canSend).toBe(false);
    expect(planAlert({ ...args, sentAt: now - 21 * H }).canSend).toBe(true);
    expect(planAlert({ ...args }).canSend).toBe(true);
  });
  it('writes a clear subject', () => {
    const one = planAlert({ ...base, searches: [iphones], listings: [L({ id: 'y' })] });
    expect(alertSubject(one)).toBe('New at Tech Terminal: Apple iPhone 15 128 GB');
    const mixed = { ...one, drops: [L({ id: 'd', prevPrice: 40000, price: 35000 })] };
    expect(alertSubject(mixed)).toBe('1 new phone for you and 1 price drop');
    expect(alertSubject({ ...one, matches: [] , drops: mixed.drops })).toBe('Price drop: Apple iPhone 15 128 GB is now ₱35,000');
  });
  it('formats money and escapes what the store typed', () => {
    expect(peso(1234567)).toBe('₱1,234,567');
    const evil = planAlert({ ...base, searches: [{ name: '<b>x</b>', q: '', f: {} }], listings: [L({ id: 'q"', model: '<script>alert(1)</script>' })] });
    const html = alertHtml(evil, 'https://site.example/');
    expect(html).not.toContain('<script>'); expect(html).toContain('&lt;script&gt;'); expect(html).not.toContain('<b>x</b>');
    expect(alertText(evil, 'https://site.example/')).toContain('https://site.example/#phone=');
  });
  it('tells people how to stop and caps the list', () => {
    const many = Array.from({ length: 12 }, (_, i) => L({ id: 'm' + i }));
    const p = planAlert({ ...base, searches: [iphones], listings: many });
    expect(alertHtml(p, 'https://s/')).toContain('and 4 more');
    expect(alertText(p, 'https://s/')).toContain('turn them off');
  });
});
