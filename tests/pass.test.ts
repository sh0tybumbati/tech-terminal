import { describe, expect, it } from 'vitest';
import { CODE39, code39Widths } from '../supabase/functions/_shared/code39';
import { brandCode, daysFromLabel, passDate, termWords } from '../supabase/functions/_shared/passFormat';
import { passEmailHtml, passEmailSubject, passEmailText, type PassEmailData } from '../supabase/functions/_shared/passEmail';
import { rowToSlip } from '../src/backend/mapping';

const data: PassEmailData = {
  code: 'TT-7K3Q-92MX', name: 'Maria Santos', brand: 'Apple', model: 'iPhone 15 Pro', storage: '256 GB', color: 'Blue Titanium', imei: '356938035643809',
  soldAt: Date.parse('2026-12-09T08:00:00Z'), expiresAt: Date.parse('2027-03-09T08:00:00Z'), days: 90, label: '3-month store warranty', siteUrl: 'https://example.test/shop/',
};

describe('Code 39 barcode', () => {
  it('has nine elements per character, exactly three of them wide, and every pattern is different', () => {
    const pats = Object.values(CODE39);
    for (const p of pats) { expect(p).toHaveLength(9); expect([...p].filter((c) => c === 'w')).toHaveLength(3); }
    expect(new Set(pats).size).toBe(pats.length);
  });
  it('encodes every character a pass number uses', () => {
    for (const ch of 'TT-0123456789ABCDEF') expect(CODE39[ch]).toBeTruthy();
  });
  it('frames the text with * and keeps bars and spaces alternating (starts and ends on a bar)', () => {
    const w = code39Widths('TT-7K3Q-92MX');
    const chars = 12 + 2;
    expect(w).toHaveLength(chars * 9 + (chars - 1));
    expect(w.length % 2).toBe(1); // bar, space, … bar
  });
  it('refuses characters it cannot draw', () => { expect(() => code39Widths('tt@1')).toThrow(); });
});

describe('pass wording', () => {
  it('says the term the way a customer would', () => {
    expect(termWords(7)).toBe('7 DAYS'); expect(termWords(1)).toBe('1 DAY'); expect(termWords(30)).toBe('30 DAYS');
    expect(termWords(90)).toBe('3 MONTHS'); expect(termWords(365)).toBe('1 YEAR'); expect(termWords(730)).toBe('2 YEARS');
  });
  it('makes an airport-style code from the brand', () => {
    expect(brandCode('Apple')).toBe('APP'); expect(brandCode('Samsung')).toBe('SMS'); expect(brandCode('vivo')).toBe('VIV'); expect(brandCode('OPPO')).toBe('OPP'); expect(brandCode('X')).toBe('XXX');
  });
  it('formats dates in Manila time, upper case', () => { expect(passDate(Date.parse('2026-12-09T20:00:00Z'))).toBe('10 DEC 2026'); });
  it('reads the days out of a warranty line', () => {
    expect(daysFromLabel('7-day store warranty')).toBe(7); expect(daysFromLabel('3 months')).toBe(90); expect(daysFromLabel('1-year')).toBe(365);
    expect(daysFromLabel('2 weeks')).toBe(14); expect(daysFromLabel(undefined)).toBe(30); expect(daysFromLabel('No warranty')).toBe(30);
  });
});

describe('pass email', () => {
  it('has the buyer, pass number, dates and a barcode of table cells', () => {
    const h = passEmailHtml(data);
    for (const s of ['MARIA SANTOS', 'TT-7K3Q-92MX', 'IPHONE 15 PRO 256 GB', '3 MONTHS', '09 DEC 2026', '09 MAR 2027', 'IMEI ···3809', 'https://example.test/shop/']) expect(h).toContain(s);
    expect((h.match(/<td width="[13]" height="38"/g) ?? []).length).toBe(code39Widths(data.code, 3).length);
    expect(h).not.toMatch(/<script|<style|<svg/i);
  });
  it('escapes anything a customer typed', () => {
    const h = passEmailHtml({ ...data, name: '<script>alert(1)</script> "x"', model: 'A&B' });
    expect(h).not.toContain('<script>alert'); expect(h).toContain('&lt;script&gt;'); expect(h).toContain('A&amp;B');
  });
  it('has a subject and a plain-text version', () => {
    expect(passEmailSubject(data)).toContain('TT-7K3Q-92MX');
    const t = passEmailText(data);
    expect(t).toContain('Pass number: TT-7K3Q-92MX'); expect(t).toContain('Valid until: 09 MAR 2027'); expect(t).not.toMatch(/\n\n\n/);
  });
});

describe('rowToSlip', () => {
  it('maps a database row', () => {
    const s = rowToSlip({ id: 'i', code: 'TT-AAAA-BBBB', listing_id: null, customer_id: 'u', customer_name: 'Maria', customer_email: null, brand: 'Apple', model: 'iPhone', storage: null, color: null, imei: null, price: 1000, sold_at: '2026-12-09T08:00:00Z', warranty_label: '7-day store warranty', warranty_days: 7, expires_at: '2026-12-16T08:00:00Z', emailed_at: null, email_error: null, voided_at: null, void_reason: null, void_note: null, voided_by_name: null });
    expect(s).toMatchObject({ code: 'TT-AAAA-BBBB', customerId: 'u', name: 'Maria', days: 7, price: 1000 });
    expect(s.voidedAt).toBeUndefined(); expect(s.email).toBeUndefined(); expect(s.listingId).toBeUndefined(); expect(s.expiresAt).toBe(Date.parse('2026-12-16T08:00:00Z'));
  });});
