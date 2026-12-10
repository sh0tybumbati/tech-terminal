// Compare two phones: which one is better on each point that has a clear "better".
import type { Listing } from './types';
import { CONDS } from './catalog';

export interface CompareRow { label: string; a: string; b: string; better: 'a' | 'b' | null }

/** "256 GB" -> 256, "1 TB" -> 1024; 0 when it cannot be read. */
export function storageGb(s: string): number {
  const m = /([\d.]+)\s*(TB|GB)/i.exec(s);
  return m ? parseFloat(m[1]) * (m[2].toUpperCase() === 'TB' ? 1024 : 1) : 0;
}

/** Which side wins when a higher (or, with `lowWins`, lower) number is better. Equal or unknown: no winner. */
function pick(a: number | null | undefined, b: number | null | undefined, lowWins = false): 'a' | 'b' | null {
  if (a == null || b == null || a === b) return null;
  return (a < b) === lowWins ? 'a' : 'b';
}
const yes = (v: boolean) => (v ? 'Yes' : 'No');
const hasWarranty = (l: Listing) => !!l.warranty && l.warranty !== 'No warranty';

export function compareRows(a: Listing, b: Listing, money: (n: number) => string): CompareRow[] {
  const rank = (l: Listing) => 'CBA'.indexOf(l.condition); // A is the best grade
  const rows: CompareRow[] = [
    { label: 'Price', a: money(a.price), b: money(b.price), better: pick(a.price, b.price, true) },
    { label: 'Year', a: String(a.year), b: String(b.year), better: pick(a.year, b.year) },
    { label: 'Storage', a: a.storage, b: b.storage, better: pick(storageGb(a.storage) || null, storageGb(b.storage) || null) },
    { label: 'Condition', a: CONDS[a.condition] || a.condition, b: CONDS[b.condition] || b.condition, better: pick(rank(a), rank(b)) },
    { label: 'Battery', a: a.battery ? a.battery + '%' : 'Not given', b: b.battery ? b.battery + '%' : 'Not given', better: pick(a.battery || null, b.battery || null) },
    { label: 'Colour', a: a.color || '—', b: b.color || '—', better: null },
    { label: 'Tested by the store', a: yes(a.tested), b: yes(b.tested), better: pick(+a.tested, +b.tested) },
    { label: 'Unlocked', a: yes(a.unlocked), b: yes(b.unlocked), better: pick(+a.unlocked, +b.unlocked) },
    { label: 'Box', a: yes(a.box), b: yes(b.box), better: pick(+a.box, +b.box) },
    { label: 'Warranty', a: hasWarranty(a) ? a.warranty! : 'None', b: hasWarranty(b) ? b.warranty! : 'None', better: pick(+hasWarranty(a), +hasWarranty(b)) },
  ];
  return rows;
}

/** How many points each side wins; used for the one-line summary. */
export function tally(rows: CompareRow[]): { a: number; b: number } {
  return { a: rows.filter((r) => r.better === 'a').length, b: rows.filter((r) => r.better === 'b').length };
}
