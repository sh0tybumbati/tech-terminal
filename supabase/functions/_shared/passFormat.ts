// Wording shared by the pass on screen and the pass in the email.
const DATE = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Manila' });
export const passDate = (t: number) => DATE.format(new Date(t)).toUpperCase();

/** "3 MONTHS" / "7 DAYS": the pass's gate, in words a customer understands. */
export function termWords(days: number) {
  if (days % 365 === 0) return days / 365 + (days === 365 ? ' YEAR' : ' YEARS');
  if (days % 30 === 0 && days >= 60) return days / 30 + ' MONTHS';
  return days + (days === 1 ? ' DAY' : ' DAYS');
}

/** Three-letter code for the destination, like an airport: APPLE → APL, SAMSUNG → SMS, vivo → VV. */
export function brandCode(brand: string) {
  const letters = brand.toUpperCase().replace(/[^A-Z]/g, '');
  const noVowels = letters[0] + letters.slice(1).replace(/[AEIOU]/g, '');
  return (noVowels.length >= 3 ? noVowels : letters).slice(0, 3).padEnd(3, 'X');
}

/** Days named in a warranty line such as "30-day store warranty" or "3 months", or 30 when it names none. */
export function daysFromLabel(label?: string): number {
  const m = /(\d+)\s*-?\s*(day|week|month|year)/i.exec(label ?? '');
  if (!m) return 30;
  const n = +m[1], unit = m[2].toLowerCase();
  const days = unit === 'day' ? n : unit === 'week' ? n * 7 : unit === 'month' ? n * 30 : n * 365;
  return Math.min(3650, Math.max(1, days));
}
