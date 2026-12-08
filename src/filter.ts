import type { Filters, Listing } from './types';
import { money } from './util';

/** Does a listing match the search text and filters? */
export function passes(l: Listing, qq: string, f: Filters) {
  const q = qq.toLowerCase();
  if (q && !(l.brand + ' ' + l.model + ' ' + l.storage + ' ' + l.year + ' ' + (l.color || '')).toLowerCase().includes(q)) return false;
  if (f.brand && l.brand !== f.brand) return false;
  if (f.min && l.price < +f.min) return false;
  if (f.max && l.price > +f.max) return false;
  if (f.conds.length && !f.conds.includes(l.condition)) return false;
  if (f.batt && !((l.battery ?? 0) >= +f.batt)) return false;
  if (f.unlocked && !l.unlocked) return false;
  if (f.tested && !l.tested) return false;
  if (f.photos && !((l.np ?? 0) > 0)) return false;
  if (f.storage && l.storage !== f.storage) return false;
  return true;
}
/** How many filters are set (the sort order counts when it is not the default). */
export const filtersActive = (f: Filters) => {
  return [f.brand, f.min, f.max, f.conds.length, f.batt, f.unlocked, f.tested, f.photos, f.storage, f.sort !== 'new'].filter(Boolean).length;
};

/** One [label, remove-it] pair per active filter, for the chips under the board. */
export function filterLabels(f: Filters): [string, () => void][] {
  const out: [string, () => void][] = [];
  if (f.brand) out.push([f.brand, () => { f.brand = ''; }]);
  if (f.min || f.max) out.push([(f.min ? money(f.min) : 'Any') + ' – ' + (f.max ? money(f.max) : 'Any'), () => { f.min = ''; f.max = ''; }]);
  if (f.conds.length) out.push(['Grade ' + f.conds.join('/'), () => { f.conds = []; }]);
  if (f.batt) out.push(['Battery ≥ ' + f.batt + '%', () => { f.batt = ''; }]);
  if (f.storage) out.push([f.storage, () => { f.storage = ''; }]);
  if (f.unlocked) out.push(['Unlocked', () => { f.unlocked = false; }]);
  if (f.tested) out.push(['Tested', () => { f.tested = false; }]);
  if (f.photos) out.push(['With photos', () => { f.photos = false; }]);
  if (f.sort !== 'new') out.push([({ low: 'Cheapest first', high: 'Priciest first', near: 'My area first' } as Record<string, string>)[f.sort], () => { f.sort = 'new'; }]);
  return out;
}
export const describeSearch = (q: string, f: Filters) => [q ? '“' + q + '”' : null, ...filterLabels(f).map((x) => x[0])].filter(Boolean).join(' · ') || 'Everything';
