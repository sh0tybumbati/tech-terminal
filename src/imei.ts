// IMEI checks: a real IMEI is 15 digits ending in a Luhn check digit. Serial numbers (letters) are not checked.

/** Digits only (people paste IMEIs with spaces or dashes). */
export const imeiDigits = (s: string) => s.replace(/[\s-]/g, '');

export function luhnOk(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = +digits[digits.length - 1 - i];
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

export type ImeiCheck = { kind: 'empty' } | { kind: 'serial' } | { kind: 'ok'; imei: string } | { kind: 'short'; have: number } | { kind: 'bad' };

/** What to tell the person typing: nothing, "looks like a serial number", valid, still typing, or a failed check digit. */
export function checkImei(raw: string): ImeiCheck {
  const s = imeiDigits(raw.trim());
  if (!s) return { kind: 'empty' };
  if (!/^\d+$/.test(s)) return { kind: 'serial' };
  if (s.length < 15) return { kind: 'short', have: s.length };
  if (s.length > 16) return { kind: 'bad' }; // 16 digits is an IMEISV (no check digit): only the first 15 are checked
  return luhnOk(s.slice(0, 15)) ? { kind: 'ok', imei: s.slice(0, 15) } : { kind: 'bad' };
}
