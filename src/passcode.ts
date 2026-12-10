// Pass numbers look like TT-BCA6-4312. Scanners and people type them with or without dashes, in any case.

/** "tt bca6 4312" -> "TT-BCA6-4312"; anything that is not a whole pass number is returned trimmed and upper-cased. */
export function normalizeCode(s: string): string {
  const t = s.trim().toUpperCase().replace(/[\s-]/g, '');
  const m = /^TT([0-9A-F]{4})([0-9A-F]{4})$/.exec(t);
  return m ? `TT-${m[1]}-${m[2]}` : s.trim().toUpperCase();
}

export const isFullCode = (s: string) => /^TT-[0-9A-F]{4}-[0-9A-F]{4}$/.test(normalizeCode(s));

/** Does a pass match what was typed? Number (any form), buyer, phone or IMEI. */
export function slipMatches(s: { code: string; name: string; brand: string; model: string; imei?: string }, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  if (isFullCode(q)) return s.code === normalizeCode(q);
  return [s.code, s.name, s.brand, s.model, s.imei ?? ''].join(' ').toLowerCase().includes(t);
}

export type PassState = 'void' | 'expired' | 'valid';
/** The state of a pass: a void one never counts, whatever its dates say. */
export const passState = (s: { voidedAt?: number; expiresAt: number }, now = Date.now()): PassState => (s.voidedAt ? 'void' : s.expiresAt < now ? 'expired' : 'valid');

export const VOID_REASONS: { id: 'mistake' | 'returned' | 'refunded' | 'other'; label: string }[] = [
  { id: 'mistake', label: 'Sold by mistake (wrong phone or buyer)' }, { id: 'returned', label: 'Customer returned the phone' },
  { id: 'refunded', label: 'Money given back' }, { id: 'other', label: 'Other reason' },
];
export const VOID_FREE_HOURS = 24;
/** May this person void this sale? Any admin within 24 hours of the sale; an owner at any time. */
export const canVoid = (soldAt: number, isOwner: boolean, now = Date.now()) => isOwner || now - soldAt <= VOID_FREE_HOURS * 3600_000;
