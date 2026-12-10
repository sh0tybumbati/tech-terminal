// Sales report: group warranty passes (one per sale) by week or month. Margin counts only sales whose phone has a cost price.
import type { Slip } from './types';

export type Period = 'week' | 'month';
export interface Bucket { start: number; label: string; count: number; revenue: number; margin: number; costed: number }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Start of the week (Monday) or month that contains `t`, in local time. */
export function periodStart(t: number, period: Period): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  if (period === 'month') d.setDate(1);
  else d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

function stepBack(start: number, period: Period): number {
  const d = new Date(start);
  if (period === 'month') d.setMonth(d.getMonth() - 1); else d.setDate(d.getDate() - 7);
  return d.getTime();
}

export function bucketLabel(start: number, period: Period): string {
  const d = new Date(start);
  return period === 'month' ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** The last `n` periods, oldest first, ending with the period that contains `now`. Empty periods are kept. */
export function bucketSales(slips: Slip[], costOf: (s: Slip) => number | undefined, period: Period, now = Date.now(), n = 12): Bucket[] {
  const starts: number[] = [];
  for (let s = periodStart(now, period), i = 0; i < n; i++, s = stepBack(s, period)) starts.unshift(s);
  const out: Bucket[] = starts.map((start) => ({ start, label: bucketLabel(start, period), count: 0, revenue: 0, margin: 0, costed: 0 }));
  for (const s of slips) {
    if (s.voidedAt) continue; // a cancelled or returned sale is not a sale
    const b = out.findLast((x) => x.start <= s.soldAt);
    if (!b || s.soldAt > now) continue;
    b.count++;
    b.revenue += s.price ?? 0;
    const cost = costOf(s);
    if (cost != null && s.price != null) { b.margin += s.price - cost; b.costed++; }
  }
  return out;
}

export function totalsOf(b: Bucket[]): Omit<Bucket, 'start' | 'label'> {
  return b.reduce((t, x) => ({ count: t.count + x.count, revenue: t.revenue + x.revenue, margin: t.margin + x.margin, costed: t.costed + x.costed }), { count: 0, revenue: 0, margin: 0, costed: 0 });
}

/** Best sellers in the same slips: brand and model with the number sold, most first. */
export function topModels(slips: Slip[], since: number, limit = 5): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const s of slips) if (s.soldAt >= since && !s.voidedAt) { const k = `${s.brand} ${s.model}`; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

export const REPORT_HEADER = ['Period starts', 'Sales', 'Revenue (PHP)', 'Margin (PHP)', 'Sales with a cost price'];
export const reportRows = (b: Bucket[]) => b.map((x) => [new Date(x.start).toISOString().slice(0, 10), x.count, x.revenue, x.margin, x.costed]);
