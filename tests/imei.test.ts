import { describe, it, expect } from 'vitest';
import { checkImei, luhnOk, imeiDigits } from '../src/imei';
import { toQuery, fromQuery } from '../src/urlstate';
import { F0 } from '../src/state';

describe('imei', () => {
  it('accepts the textbook example and rejects a changed digit', () => {
    expect(luhnOk('490154203237518')).toBe(true);
    expect(luhnOk('490154203237519')).toBe(false);
  });
  it('ignores spaces and dashes', () => {
    expect(imeiDigits('49-015420 323751 8')).toBe('490154203237518');
    expect(checkImei('49-015420 323751 8')).toEqual({ kind: 'ok', imei: '490154203237518' });
  });
  it('classifies what was typed', () => {
    expect(checkImei('').kind).toBe('empty');
    expect(checkImei('F2LXK1ABCDEF').kind).toBe('serial');
    expect(checkImei('49015').kind).toBe('short');
    expect(checkImei('490154203237519').kind).toBe('bad');
    expect(checkImei('1'.repeat(20)).kind).toBe('bad');
  });
  it('checks only the first 15 digits of a 16 digit IMEISV', () => {
    expect(checkImei('4901542032375180')).toEqual({ kind: 'ok', imei: '490154203237518' });
  });
});

describe('url state', () => {
  it('round-trips a search', () => {
    const f = { ...F0(), brand: 'Apple', max: '40000', conds: ['A', 'B'], unlocked: true, sort: 'low' as const };
    const q = toQuery('iphone 15', f);
    expect(fromQuery(q)).toEqual({ q: 'iphone 15', f });
  });
  it('is empty for the default view', () => { expect(toQuery('', F0())).toBe(''); });
  it('ignores junk', () => {
    const r = fromQuery('?min=-5&max=abc&sort=<script>&grade=A,<b>&battery=9999999999&unlocked=yes');
    expect(r.f).toEqual({ ...F0(), conds: ['A'] });
  });
});
