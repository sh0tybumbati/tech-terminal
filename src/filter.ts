import type { Filters, Listing, Sort } from './types';
import { money } from './util';

// The matching rule is shared with the email alerts, so an alert matches exactly what the board shows.
export { passes } from '../supabase/functions/_shared/alerts';

/** How many filters are set. The sort order is not a filter: it never narrows what is shown. */
export const filtersActive = (f: Filters) => {
  return [f.brand, f.min, f.max, f.conds.length, f.batt, f.unlocked, f.tested, f.photos, f.storage].filter(Boolean).length;
};

/** Sort choices in menu order. The first is the default: newest post first. */
export const SORTS: [Sort, string][] = [
  ['new', 'Newest posted'], ['old', 'Oldest posted'],
  ['year-desc', 'Year: newest model'], ['year-asc', 'Year: oldest model'],
  ['size-desc', 'Size: largest'], ['size-asc', 'Size: smallest'],
  ['low', 'Price: low to high'], ['high', 'Price: high to low'],
  ['model-asc', 'Model: A to Z'], ['model-desc', 'Model: Z to A'],
];
export const sortLabel = (s: Sort) => SORTS.find((x) => x[0] === s)?.[1] ?? SORTS[0][1];

/** "256 GB" -> 256, "1 TB" -> 1024. Unknown sizes sort as 0. */
export function storageGB(s: string): number {
  const m = /([\d.]+)\s*(TB|GB)/i.exec(s);
  return m ? parseFloat(m[1]) * (m[2].toUpperCase() === 'TB' ? 1024 : 1) : 0;
}

/** A sorted copy. Ties always fall back to newest post first, so the order is stable and predictable. */
export function sortListings(list: Listing[], sort: Sort): Listing[] {
  const newest = (a: Listing, b: Listing) => b.createdAt - a.createdAt;
  const by = (key: (l: Listing) => number, dir: 1 | -1) => (a: Listing, b: Listing) => dir * (key(a) - key(b)) || newest(a, b);
  const model = (dir: 1 | -1) => (a: Listing, b: Listing) => dir * a.model.localeCompare(b.model, 'en', { numeric: true, sensitivity: 'base' }) || newest(a, b);
  const cmp: Record<Sort, (a: Listing, b: Listing) => number> = {
    new: newest, old: (a, b) => a.createdAt - b.createdAt,
    'year-desc': by((l) => l.year, -1), 'year-asc': by((l) => l.year, 1),
    'size-desc': by((l) => storageGB(l.storage), -1), 'size-asc': by((l) => storageGB(l.storage), 1),
    low: by((l) => l.price, 1), high: by((l) => l.price, -1),
    'model-asc': model(1), 'model-desc': model(-1),
  };
  return list.slice().sort(cmp[sort] ?? newest);
}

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
  return out;
}
export const describeSearch = (q: string, f: Filters) => [q ? '“' + q + '”' : null, ...filterLabels(f).map((x) => x[0]), f.sort !== 'new' ? sortLabel(f.sort) : null].filter(Boolean).join(' · ') || 'Everything';
