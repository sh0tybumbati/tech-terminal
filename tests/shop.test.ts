import { describe, it, expect } from 'vitest';
import { addDays, cleanShop, dayOfYmd, emptyShop, manilaParts, mapLink, openNow, shopIsEmpty, time12, visitSlots } from '../src/shop';
import type { ShopInfo } from '../src/types';

const wk: [string, string] = ['10:00', '19:00'];
const shop: ShopInfo = { ...emptyShop(), hours: { mon: wk, tue: wk, wed: wk, thu: wk, fri: wk, sat: ['10:00', '20:00'] } };
// Manila is UTC+8 all year. Friday 11 Dec 2026, 10:00 in Manila is 02:00 UTC.
const manila = (d: number, h: number, m = 0) => Date.UTC(2026, 11, d, h - 8, m);

describe('store hours', () => {
  it('formats times', () => {
    expect(time12('00:00')).toBe('12:00 AM'); expect(time12('12:30')).toBe('12:30 PM'); expect(time12('19:05')).toBe('7:05 PM');
  });
  it('reads the date in Manila, not in the visitor’s zone', () => {
    expect(manilaParts(manila(11, 10))).toEqual({ ymd: '2026-12-11', day: 'fri', minutes: 600 });
    expect(manilaParts(Date.UTC(2026, 11, 11, 17, 0)).ymd).toBe('2026-12-12'); // 17:00 UTC is already tomorrow in Manila
  });
  it('does calendar arithmetic', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02'); expect(dayOfYmd('2026-12-13')).toBe('sun');
  });
  it('says whether the store is open', () => {
    expect(openNow(emptyShop())).toBeNull();
    expect(openNow(shop, manila(11, 12))).toEqual({ open: true, text: 'Open now, until 7:00 PM' });
    expect(openNow(shop, manila(11, 8))?.text).toBe('Closed now, opens today at 10:00 AM');
    expect(openNow(shop, manila(11, 20))?.text).toBe('Closed now, opens tomorrow at 10:00 AM'); // Friday evening, Saturday is open
    expect(openNow(shop, manila(12, 21))?.text).toBe('Closed now, opens Monday at 10:00 AM'); // Saturday night, Sunday is closed
  });
  it('lists bookable times', () => {
    const early = manila(11, 6);
    expect(visitSlots(shop, '2026-12-11', early)[0]).toBe('10:00');
    expect(visitSlots(shop, '2026-12-11', early).at(-1)).toBe('18:30');
    expect(visitSlots(shop, '2026-12-13', early)).toEqual([]); // Sunday is closed
    expect(visitSlots(shop, '2026-12-11', manila(11, 14, 10))[0]).toBe('15:30'); // at least an hour ahead, on the half hour
    expect(visitSlots(shop, '2026-12-11', manila(11, 18))).toEqual([]); // too late today
    expect(visitSlots(shop, '2026-12-10', early)).toEqual([]); // the past
  });
  it('cleans what an admin typed', () => {
    const c = cleanShop({ address: '  Mall  ', mapUrl: 'http://evil', phone: ' 09 ', note: '', payments: ['GCash', ' GCash ', ''],
      hours: { mon: ['10:00', '19:00'], tue: ['19:00', '10:00'], wed: ['9', '12'] as unknown as [string, string] } });
    expect(c.address).toBe('Mall'); expect(c.mapUrl).toBe(''); expect(c.payments).toEqual(['GCash']);
    expect(Object.keys(c.hours)).toEqual(['mon']); // a day that closes before it opens, or is not a time, is dropped
    expect(cleanShop({ ...emptyShop(), mapUrl: 'https://maps.app.goo.gl/x' }).mapUrl).toBe('https://maps.app.goo.gl/x');
  });
  it('detects an empty page and builds a map link', () => {
    expect(shopIsEmpty(emptyShop())).toBe(true); expect(shopIsEmpty(shop)).toBe(false);
    expect(mapLink(emptyShop())).toBe('');
    expect(mapLink({ ...emptyShop(), address: 'A B' })).toContain('query=A%20B');
    expect(mapLink({ ...emptyShop(), address: 'A', mapUrl: 'https://x.y' })).toBe('https://x.y');
  });
});
