import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { TL, translate } from '../src/i18n';

const files = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)]));
const source = [...files('src').filter((f) => /\.(ts)$/.test(f) && !f.endsWith('i18n.ts')), 'index.html']
  .map((f) => readFileSync(f, 'utf8')).join('\n').replace(/\\u2019/g, '’');

describe('Taglish interface', () => {
  it('translates exact text and keeps the spaces around it', () => {
    expect(translate('Close')).toBe(TL['Close']);
    expect(translate('  Close ')).toBe('  ' + TL['Close'] + ' ');
  });
  it('leaves other text alone: phone names, notes, what people typed', () => {
    for (const s of ['iPhone 15 Pro', 'Great phone, no scratches', 'Closed deal', '', '   ']) expect(translate(s)).toBe(s);
  });
  it('handles text with numbers and names', () => {
    expect(translate('3 min ago')).toBe('3 min ang nakalipas');
    expect(translate('14 listed · page 1 of 2')).toBe('14 nakalista · pahina 1 ng 2');
    expect(translate('1 match')).toBe('1 tugma');
    expect(translate('Welcome, Ana')).toBe('Maligayang pagdating, Ana');
    expect(translate('Open now, until 7:00 PM')).toBe('Bukas ngayon, hanggang 7:00 PM');
    expect(translate('Closed now, opens Monday at 10:00 AM')).toBe('Sarado ngayon, bubukas sa Lunes ng 10:00 AM');
    expect(translate('Grade B')).toBe('Grado B');
    expect(translate('iPhone 17 Pro Max is better on 5 points, Pixel 9 on 1.')).toContain('5 puntos');
  });
  it('has a non-empty entry for every key, and no entry that points at another key', () => {
    for (const [k, v] of Object.entries(TL)) { expect(v.trim(), k).not.toBe(''); if (v !== k) expect(Object.hasOwn(TL, v), `${k} -> ${v}`).toBe(false); }
  });
  it('only lists text that is really in the app (catches typos in the keys)', () => {
    const missing = Object.keys(TL).filter((k) => !source.includes(k.trim()));
    expect(missing).toEqual([]);
  });
});
