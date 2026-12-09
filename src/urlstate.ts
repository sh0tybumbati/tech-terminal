// The board's search and filters in the address bar (?q=iphone&brand=Apple), so a search can be shared or bookmarked.
import type { Filters, Sort } from './types';
import { F0 } from './state';
import { SORTS } from './filter';

const SORT_KEYS = new Set<string>(SORTS.map((s) => s[0]));
const num = (v: string | null) => (v && /^\d{1,9}$/.test(v) ? v : '');

export function toQuery(q: string, f: Filters): string {
  const p = new URLSearchParams();
  if (q) p.set('q', q);
  if (f.brand) p.set('brand', f.brand);
  if (f.storage) p.set('storage', f.storage);
  if (f.min) p.set('min', f.min);
  if (f.max) p.set('max', f.max);
  if (f.conds.length) p.set('grade', f.conds.join(','));
  if (f.batt) p.set('battery', f.batt);
  if (f.unlocked) p.set('unlocked', '1');
  if (f.tested) p.set('tested', '1');
  if (f.photos) p.set('photos', '1');
  if (f.sort !== 'new') p.set('sort', f.sort);
  const s = p.toString();
  return s ? '?' + s : '';
}

/** Parse defensively: the address bar is untrusted input. Unknown or malformed values are ignored. */
export function fromQuery(search: string): { q: string; f: Filters } {
  const p = new URLSearchParams(search);
  const f = F0();
  const short = (v: string | null) => (v ?? '').slice(0, 40);
  f.brand = short(p.get('brand')); f.storage = short(p.get('storage'));
  f.min = num(p.get('min')); f.max = num(p.get('max')); f.batt = num(p.get('battery'));
  f.conds = (p.get('grade') ?? '').split(',').filter((c) => /^[A-Za-z0-9+-]{1,3}$/.test(c)).slice(0, 6);
  f.unlocked = p.get('unlocked') === '1'; f.tested = p.get('tested') === '1'; f.photos = p.get('photos') === '1';
  const s = p.get('sort'); if (s && SORT_KEYS.has(s)) f.sort = s as Sort;
  return { q: short(p.get('q')).trim(), f };
}
