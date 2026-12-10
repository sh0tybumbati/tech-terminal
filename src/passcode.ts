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
