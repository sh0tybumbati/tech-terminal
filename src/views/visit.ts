// "Visit us" (address, hours, payments), the team's editor for it, and booking a visit to see a phone.
import type { Listing, ShopInfo } from '../types';
import { state } from '../state';
import { el, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, show } from '../modal';
import { guardProfile } from '../chrome';
import { DAYS, PAYMENT_CHOICES, addDays, cleanShop, hasHours, manilaParts, mapLink, openNow, shopIsEmpty, time12, visitSlots } from '../shop';
import { messageStore } from './chat';
import { openDetail } from './detail';

export function openVisit() {
  const s = state.shop;
  const status = openNow(s);
  const today = manilaParts().day;
  const link = mapLink(s);
  const kids = [
    el('h2', { style: 'padding-right:34px' }, 'Visit us'),
    status ? el('div', { class: 'visitstatus ' + (status.open ? 'open' : 'closed'), 'aria-live': 'polite' }, el('b', {}, status.text)) : null,
    shopIsEmpty(s) ? el('div', { class: 'note' }, 'The store has not added its address and hours yet. Message the store about any phone and ask.') : null,
    s.address ? el('div', { class: 'vrow' }, el('b', {}, 'Address'), el('div', { style: 'white-space:pre-wrap' }, s.address), link ? el('a', { href: link, target: '_blank', rel: 'noopener' }, 'Open in maps') : null) : null,
    s.phone ? el('div', { class: 'vrow' }, el('b', {}, 'Phone'), el('a', { href: 'tel:' + s.phone.replace(/[^\d+]/g, '') }, s.phone)) : null,
    hasHours(s) ? el('div', { class: 'vrow' }, el('b', {}, 'Opening hours (Philippine time)'),
      el('table', { class: 'hours' }, el('tbody', {}, DAYS.map(([k, name]) => el('tr', { class: k === today ? 'today' : '' }, el('th', { scope: 'row' }, name), el('td', {}, s.hours[k] ? time12(s.hours[k]![0]) + ' to ' + time12(s.hours[k]![1]) : 'Closed')))))) : null,
    s.payments.length ? el('div', { class: 'vrow' }, el('b', {}, 'How you can pay'), el('div', {}, s.payments.map((p) => el('span', { class: 'tag' }, p)))) : null,
    s.note ? el('div', { class: 'vrow', style: 'white-space:pre-wrap' }, s.note) : null,
    el('p', { class: 'hint' }, 'To come and see a phone, open it on the board and tap “Book a visit”.'),
    el('div', { class: 'acts' },
      state.isAdmin ? el('button', { class: 'btn ghost', onclick: () => openShopEditor() }, 'Edit store details') : null,
      el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ];
  show(kids, {});
}

/** Team only: fill in the address, opening hours and payment options. */
export function openShopEditor() {
  const s = state.shop;
  const err = el('div', { class: 'err' });
  const address = el('textarea', { rows: 2, maxlength: 300, 'aria-label': 'Address', placeholder: 'Street, building, city' }) as HTMLTextAreaElement; address.value = s.address;
  const mapUrl = el('input', { type: 'url', 'aria-label': 'Map link', placeholder: 'https://maps.app.goo.gl/… (optional)', value: s.mapUrl }) as HTMLInputElement;
  const phone = el('input', { type: 'tel', 'aria-label': 'Store phone', placeholder: 'e.g. 0917 000 0000', value: s.phone, maxlength: '60' }) as HTMLInputElement;
  const note = el('textarea', { rows: 3, maxlength: 600, 'aria-label': 'Extra note', placeholder: 'e.g. Walk-ins welcome. Please bring a valid ID when you pay.' }) as HTMLTextAreaElement; note.value = s.note;
  const rows = DAYS.map(([k, name]) => {
    const h = s.hours[k];
    const on = el('input', { type: 'checkbox', 'aria-label': name + ' open' }) as HTMLInputElement; on.checked = !!h;
    const a = el('input', { type: 'time', 'aria-label': name + ' opens', value: h?.[0] ?? '10:00' }) as HTMLInputElement;
    const b = el('input', { type: 'time', 'aria-label': name + ' closes', value: h?.[1] ?? '19:00' }) as HTMLInputElement;
    const sync = () => { a.disabled = b.disabled = !on.checked; };
    on.onchange = sync; sync();
    return { k, on, a, b, node: el('div', { class: 'hrow' }, el('label', {}, on, ' ' + name), a, el('span', {}, 'to'), b) };
  });
  const pays = PAYMENT_CHOICES.map((p) => { const c = el('input', { type: 'checkbox', 'aria-label': p }) as HTMLInputElement; c.checked = s.payments.includes(p); return { p, c, node: el('label', { class: 'chk' }, c, ' ' + p) }; });
  const extra = s.payments.filter((p) => !PAYMENT_CHOICES.includes(p));
  const other = el('input', { 'aria-label': 'Other payment options', placeholder: 'Other, separated by commas', value: extra.join(', ') }) as HTMLInputElement;
  show([
    el('h2', { style: 'padding-right:34px' }, 'Store details'),
    el('p', { class: 'sub' }, 'Customers see this on the “Visit us” page. Times are Philippine time.'),
    el('label', { class: 'fl' }, 'Address', address), el('label', { class: 'fl' }, 'Map link', mapUrl), el('label', { class: 'fl' }, 'Phone', phone),
    el('div', { class: 'sec-h' }, 'Opening hours'), el('div', {}, rows.map((r) => r.node)),
    el('div', { class: 'sec-h' }, 'How customers can pay'), el('div', {}, pays.map((x) => x.node)), other,
    el('label', { class: 'fl' }, 'Extra note', note),
    err,
    el('div', { class: 'acts' },
      el('button', { class: 'btn ghost', onclick: openVisit }, 'Cancel'),
      el('button', { class: 'btn', onclick: async () => {
        const hours: ShopInfo['hours'] = {};
        for (const r of rows) if (r.on.checked) {
          if (!r.a.value || !r.b.value || r.a.value >= r.b.value) { err.textContent = `Check the times for ${DAYS.find((d) => d[0] === r.k)![1]}: it must open before it closes.`; return; }
          hours[r.k] = [r.a.value, r.b.value];
        }
        if (mapUrl.value.trim() && !/^https:\/\//i.test(mapUrl.value.trim())) { err.textContent = 'The map link must start with https://'; return; }
        const info = cleanShop({ address: address.value, mapUrl: mapUrl.value, phone: phone.value, note: note.value, hours,
          payments: [...pays.filter((x) => x.c.checked).map((x) => x.p), ...other.value.split(',')] });
        try { await backend.saveShopInfo(info); toast('Store details saved.'); openVisit(); } catch (e) { err.textContent = (e as Error).message; }
      } }, 'Save')),
  ], { wide: true });
}

const dayName = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-PH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }); };

/** Ask to come and see one phone: the request is sent to the store as a chat message. */
export function openBooking(l: Listing) {
  const s = state.shop;
  const m = manilaParts();
  const days = Array.from({ length: 8 }, (_, i) => addDays(m.ymd, i)).filter((d) => !hasHours(s) || visitSlots(s, d).length);
  const err = el('div', { class: 'err' });
  if (!days.length) {
    show([el('h2', { style: 'padding-right:34px' }, 'Book a visit'), el('div', { class: 'note' }, 'No visit times are open in the next week. Message the store to arrange a time.'),
      el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: () => openDetail(l.id) }, 'Back'), el('button', { class: 'btn', onclick: () => guardProfile(() => { void messageStore(l.id); }) }, 'Message the store'))], {});
    return;
  }
  const daySel = el('select', { 'aria-label': 'Day' }, days.map((d) => el('option', { value: d }, (d === m.ymd ? 'Today, ' : '') + dayName(d)))) as HTMLSelectElement;
  const timeSel = el('select', { 'aria-label': 'Time' }) as HTMLSelectElement;
  const timeFree = el('input', { type: 'time', 'aria-label': 'Time', value: '15:00' }) as HTMLInputElement;
  const slot = el('div', {});
  const fill = () => {
    if (!hasHours(s)) { slot.replaceChildren(timeFree); return; } // no hours saved yet: any time, the store will confirm
    timeSel.replaceChildren(...visitSlots(s, daySel.value).map((t) => el('option', { value: t }, time12(t))));
    slot.replaceChildren(timeSel);
  };
  daySel.onchange = fill; fill();
  const note = el('input', { 'aria-label': 'Anything to add', placeholder: 'Anything to add? (optional)', maxlength: '200' }) as HTMLInputElement;
  const send = el('button', { class: 'btn', onclick: () => guardProfile(async () => {
    const t = hasHours(s) ? timeSel.value : timeFree.value;
    if (!t) { err.textContent = 'Pick a time.'; return; }
    send.disabled = true;
    const text = `Visit request: I would like to come by on ${dayName(daySel.value)} (${daySel.value}) at ${time12(t)} to see the ${l.brand} ${l.model} ${l.storage} (${money(l.price)}).` + (note.value.trim() ? ' ' + note.value.trim().replace(/([^.!?])$/, '$1.') : '') + ' Please confirm.';
    try {
      const id = await backend.openThread(l.id);
      await backend.sendMessage(id, text);
      toast('Visit request sent. The store will confirm in your messages.');
      await messageStore(l.id);
    } catch (e) { err.textContent = (e as Error).message; send.disabled = false; }
  }) }, 'Send visit request');
  show([
    el('h2', { style: 'padding-right:34px' }, 'Book a visit'),
    el('p', { class: 'sub' }, `Ask to come and see the ${l.brand} ${l.model} ${l.storage}. This sends a message to the store, and the store confirms it. Times are Philippine time.`),
    el('label', { class: 'fl' }, 'Day', daySel), el('label', { class: 'fl' }, 'Time', slot), el('label', { class: 'fl' }, 'Note', note),
    !hasHours(s) ? el('div', { class: 'hint' }, 'The store has not set its opening hours yet, so it will tell you if the time does not suit.') : null,
    err,
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: () => openDetail(l.id) }, 'Back'), send),
  ], {});
}
