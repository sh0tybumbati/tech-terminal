import { describe, expect, it } from 'vitest';
import { safeCell, stockCsv, toCsv } from '../src/csv';
import type { Listing } from '../src/types';

const l = (o: Partial<Listing> = {}): Listing => ({ id: 'a', brand: 'Apple', model: 'iPhone 15', year: 2023, storage: '128 GB', condition: 'B', battery: 90, price: 30000, tested: true, unlocked: true, box: false, status: 'active', createdAt: Date.parse('2026-12-01T10:00:00Z'), ...o });

describe('CSV export', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(safeCell('a,b')).toBe('"a,b"'); expect(safeCell('say "hi"')).toBe('"say ""hi"""'); expect(safeCell('x\ny')).toBe('"x\ny"'); expect(safeCell(null)).toBe('');
  });
  it('defuses spreadsheet formulas typed into a note', () => {
    for (const s of ['=HYPERLINK("http://evil")', '+1+1', '-2+3', '@SUM(A1)']) expect(safeCell(s).replace(/^"/, '').startsWith("'")).toBe(true);
    expect(safeCell('Blue')).toBe('Blue');
  });
  it('writes one row per phone with the private fields and the margin', () => {
    const csv = stockCsv([l(), l({ id: 'b', model: 'iPhone 14', createdAt: Date.parse('2026-12-02T10:00:00Z'), status: 'sold', sample: true })], { a: { imei: '356938035643809', cost: 24000, note: 'walk-in, "clean"' } });
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('IMEI / serial');
    expect(lines[2]).toContain('356938035643809,24000,6000,"walk-in, ""clean"""');
    expect(lines[1]).toContain('iPhone 14'); expect(lines[1]).toContain('sold'); expect(lines[1].endsWith('yes')).toBe(true); // newest first
  });
  it('toCsv joins rows with CRLF', () => { expect(toCsv([['a', 1], ['b', 2]])).toBe('a,1\r\nb,2\r\n'); });
});
