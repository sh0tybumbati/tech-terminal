import { describe, expect, it } from 'vitest';
import { PLACES, distanceKm, findPlace, kmLabel, nearestPlace } from '../src/places';
import { F0 } from '../src/state';
import { filterLabels, filtersActive, passes, sortListings } from '../src/filter';
import type { Listing } from '../src/types';

const name = (t: string) => findPlace(t)?.name;

describe('place data', () => {
  it('has unique names and coordinates inside the Philippines', () => {
    const names = PLACES.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    for (const p of PLACES) {
      expect(p.lat, p.name).toBeGreaterThan(4);
      expect(p.lat, p.name).toBeLessThan(21.5);
      expect(p.lng, p.name).toBeGreaterThan(116);
      expect(p.lng, p.name).toBeLessThan(127);
    }
    expect(PLACES.length).toBeGreaterThan(100);
  });
  it('covers all 16 Metro Manila cities and Pateros', () => {
    for (const c of ['Manila', 'Quezon City', 'Caloocan', 'Makati', 'Pasig', 'Taguig', 'Mandaluyong', 'San Juan', 'Marikina', 'Parañaque', 'Las Piñas', 'Muntinlupa', 'Pasay', 'Valenzuela', 'Malabon', 'Navotas', 'Pateros']) expect(name(c), c).toBe(c);
  });
});

describe('findPlace', () => {
  it('ignores case, accents and the word "city"', () => {
    expect(name('makati')).toBe('Makati');
    expect(name('PARANAQUE')).toBe('Parañaque');
    expect(name('dasmarinas')).toBe('Dasmariñas');
    expect(name('Quezon')).toBe('Quezon City');
    expect(name('Cebu')).toBe('Cebu City');
    expect(name('City of Manila')).toBe('Manila');
  });
  it('understands everyday aliases and neighbourhoods', () => {
    expect(name('QC')).toBe('Quezon City');
    expect(name('BGC')).toBe('Taguig');
    expect(name('Alabang')).toBe('Muntinlupa');
    expect(name('Cubao')).toBe('Quezon City');
    expect(name('Greenhills')).toBe('San Juan');
    expect(name('CDO')).toBe('Cagayan de Oro');
    expect(name('gensan')).toBe('General Santos');
  });
  it('finds a place inside longer text or after a comma', () => {
    expect(name('BGC, Taguig')).toBe('Taguig');
    expect(name('Poblacion, Makati')).toBe('Makati');
    expect(name('Makati CBD')).toBe('Makati');
    expect(name('Santa Rosa Laguna')).toBe('Santa Rosa');
    expect(name('Makati, Metro Manila')).toBe('Makati');
  });
  it('keeps look-alike names apart and gives up on unknown or empty text', () => {
    expect(name('San Fernando (La Union)')).toBe('San Fernando (La Union)');
    expect(name('san fernando pampanga')).toBe('San Fernando (Pampanga)');
    expect(name('Atlantis')).toBeUndefined();
    expect(findPlace('')).toBeNull();
    expect(findPlace(undefined)).toBeNull();
  });
});

describe('distance', () => {
  const p = (n: string) => findPlace(n)!;
  it('is plausible between known cities', () => {
    expect(distanceKm(p('Makati'), p('Pasig'))).toBeGreaterThan(5);
    expect(distanceKm(p('Makati'), p('Pasig'))).toBeLessThan(10);
    expect(distanceKm(p('Manila'), p('Cebu City'))).toBeGreaterThan(540);
    expect(distanceKm(p('Manila'), p('Cebu City'))).toBeLessThan(600);
    expect(distanceKm(p('Makati'), p('Makati'))).toBe(0);
  });
  it('reduces a device position to the nearest listed city', () => {
    expect(nearestPlace(14.5547, 121.0244).name).toBe('Makati');
    expect(nearestPlace(7.19, 125.45).name).toBe('Davao City');
  });
  it('labels distances for people', () => {
    expect([kmLabel(1), kmLabel(7.4), kmLabel(570.2)]).toEqual(['same area', '≈ 7 km', '≈ 570 km']);
  });
});

describe('distance filter and nearest-first sort', () => {
  const at = (id: string, city: string, createdAt = 1000): Listing => ({
    id, brand: 'Apple', model: 'iPhone', year: 2023, storage: '128 GB', condition: 'B', battery: 90, price: 1, city,
    sellerId: 's', tested: true, unlocked: true, box: false, status: 'active', createdAt,
  });
  const origin = findPlace('Makati')!;
  const where = (l: Listing) => { const q = findPlace(l.city); return q ? distanceKm(origin, q) : null; };
  const list = [at('far', 'Cebu City', 5), at('near', 'Pasig', 1), at('same', 'Makati', 2), at('mystery', 'Narnia', 9)];
  it('sorts nearest first, unknown places last', () => {
    const score = (l: Listing) => { const k = where(l); return k == null ? -1e9 : -k; };
    expect(sortListings(list, 'near', score).map((l) => l.id)).toEqual(['same', 'near', 'far', 'mystery']);
  });
  it('keeps only listings within the radius, and drops unknown places', () => {
    const f = { ...F0(), within: '25' };
    expect(list.filter((l) => passes(l, '', f, where)).map((l) => l.id)).toEqual(['near', 'same']);
  });
  it('ignores the radius when there is no area to measure from', () => {
    expect(list.every((l) => passes(l, '', { ...F0(), within: '25' }))).toBe(true);
  });
  it('shows the radius as a removable filter chip', () => {
    const f = { ...F0(), within: '10' };
    expect(filtersActive(f)).toBe(1);
    const chips = filterLabels(f);
    expect(chips.map((c) => c[0])).toEqual(['Within 10 km']);
    chips[0][1]();
    expect(f.within).toBe('');
  });
});
