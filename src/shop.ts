// The store's public details, and helpers for hours: "open now", and the times a visitor can book.
// All times are Philippine time, whatever the visitor's own clock says.
import type { ShopInfo } from './types';

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export const DAYS: [DayKey, string][] = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
export const PAYMENT_CHOICES = ['Cash', 'GCash', 'Maya', 'Bank transfer', 'Credit or debit card'];
export const SHOP_TZ = 'Asia/Manila';

export const emptyShop = (): ShopInfo => ({ address: '', mapUrl: '', phone: '', hours: {}, payments: [], note: '' });
export const shopIsEmpty = (s: ShopInfo) => !s.address && !s.phone && !s.mapUrl && !Object.keys(s.hours).length && !s.payments.length && !s.note;
export const hasHours = (s: ShopInfo) => Object.keys(s.hours).length > 0;

/** "15:30" -> "3:30 PM" */
export function time12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
const mins = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const validTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** The date, weekday and minutes since midnight in Manila for an instant. */
export function manilaParts(now = Date.now()): { ymd: string; day: DayKey; minutes: number } {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: SHOP_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, day: String(p.weekday).slice(0, 3).toLowerCase() as DayKey, minutes: +p.hour * 60 + +p.minute };
}

export const dayOfYmd = (ymd: string): DayKey => {
  const [y, m, d] = ymd.split('-').map(Number);
  return DAYS[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7][0];
};
/** `n` days after a YYYY-MM-DD date (plain calendar arithmetic). */
export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Is the store open right now, and when does that next change? Null when no hours are set. */
export function openNow(s: ShopInfo, now = Date.now()): { open: boolean; text: string } | null {
  if (!hasHours(s)) return null;
  const { day, minutes } = manilaParts(now);
  const today = s.hours[day];
  if (today && minutes >= mins(today[0]) && minutes < mins(today[1])) return { open: true, text: `Open now, until ${time12(today[1])}` };
  if (today && minutes < mins(today[0])) return { open: false, text: `Closed now, opens today at ${time12(today[0])}` };
  for (let i = 1; i <= 7; i++) {
    const k = DAYS[(DAYS.findIndex((d) => d[0] === day) + i) % 7];
    const h = s.hours[k[0]];
    if (h) return { open: false, text: `Closed now, opens ${i === 1 ? 'tomorrow' : k[1]} at ${time12(h[0])}` };
  }
  return { open: false, text: 'Closed now' };
}

/**
 * Times a visitor can ask to come by on one day: every `step` minutes from opening until `step` minutes before closing.
 * Today's times that are less than `lead` minutes away are left out. Empty when the store is closed that day.
 */
export function visitSlots(s: ShopInfo, ymd: string, now = Date.now(), step = 30, lead = 60): string[] {
  const h = s.hours[dayOfYmd(ymd)];
  if (!h) return [];
  const m = manilaParts(now);
  const out: string[] = [];
  for (let t = mins(h[0]); t + step <= mins(h[1]); t += step) {
    if (ymd < m.ymd || (ymd === m.ymd && t < m.minutes + lead)) continue;
    out.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
  }
  return out;
}

/** Clean what an admin typed before saving: trim, keep only real times, only https map links. */
export function cleanShop(s: ShopInfo): ShopInfo {
  const hours: ShopInfo['hours'] = {};
  for (const [k] of DAYS) { const h = s.hours[k]; if (h && validTime(h[0]) && validTime(h[1]) && mins(h[0]) < mins(h[1])) hours[k] = [h[0], h[1]]; }
  const url = s.mapUrl.trim();
  return {
    address: s.address.trim().slice(0, 300), phone: s.phone.trim().slice(0, 60), note: s.note.trim().slice(0, 600),
    mapUrl: /^https:\/\//i.test(url) ? url.slice(0, 500) : '',
    hours, payments: [...new Set(s.payments.map((p) => p.trim()).filter(Boolean))].slice(0, 12),
  };
}

/** A link that opens the address in a map: the owner's link when given, otherwise a map search for the address. */
export const mapLink = (s: ShopInfo): string => s.mapUrl || (s.address ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.address) : '');
