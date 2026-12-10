// Holds that run out: how long a phone is kept for a customer, and how to say how long is left.

import { lsGet, lsSet } from './util';

/** [hours, label]; 0 hours means until a person releases it. */
export const HOLD_CHOICES: [number, string][] = [[24, '24 hours'], [48, '48 hours'], [72, '3 days'], [0, 'until I release it']];

/** The length the team last chose; used by Reserve and by "Put on hold" on a selection. */
export const getHoldHours = (): number => { const h = lsGet<number>('pg-hold-hours', 24); return HOLD_CHOICES.some((c) => c[0] === h) ? h : 24; };
export const setHoldHours = (h: number) => lsSet('pg-hold-hours', h);

export const holdUntil = (hours: number, now = Date.now()): number | undefined => (hours > 0 ? now + hours * 3600_000 : undefined);

/** "about 5 hours left", "2 days left", "under an hour left", or '' when there is no end. */
export function holdLeft(until: number | undefined, now = Date.now()): string {
  if (!until) return '';
  const ms = until - now;
  if (ms <= 0) return 'expired';
  const h = ms / 3600_000;
  if (h < 1) return 'under an hour left';
  if (h <= 49) return `about ${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'} left`;
  const d = Math.round(h / 24);
  return `${d} days left`;
}
