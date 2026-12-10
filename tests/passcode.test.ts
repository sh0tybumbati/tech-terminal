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
