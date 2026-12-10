import { describe, it, expect } from 'vitest';
import { CHECKS, emptyPhone, explodedPhone, heroScene, isoScene } from '../src/iso';

describe('isometric illustrations', () => {
  it('draws the numbered hero phones', () => {
    const s = heroScene();
    expect(s.startsWith('<svg')).toBe(true);
    for (const n of ['01', '02', '03', '04', '05']) expect(s).toContain('>' + n + '</text>');
    expect(s).not.toMatch(/NaN|undefined/);
  });
  it('fits the viewBox to the phones', () => {
    const one = isoScene([{ x: 0, y: 0, orient: 'flat', screen: '#336699' }], 40);
    const [, , w, h] = /viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/.exec(one)!.slice(1).map(Number);
    expect(w).toBeGreaterThan(100); expect(h).toBeGreaterThan(40);
    expect(emptyPhone()).toContain('aria-label');
  });
  it('labels every check in the exploded view', () => {
    const s = explodedPhone();
    for (const c of CHECKS) { expect(s).toContain(c.part); expect(s).toContain(c.sub); }
    expect(s).not.toMatch(/NaN|undefined/);
  });
});
