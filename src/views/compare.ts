import type { Listing } from '../types';
import { state } from '../state';
import { el, money, toast } from '../util';
import { closeModal, show } from '../modal';
import { compareRows, tally } from '../compare';
import { openDetail } from './detail';
import { icon } from '../icons';

/** The phones picked for comparison (at most two). They live only in this page, not in storage. */
let picked: string[] = [];
const phone = (id: string) => state.listings.find((l) => l.id === id && l.status !== 'sold');

export const inCompare = (id: string) => picked.includes(id);

/** Add or remove a phone. The second phone opens the comparison at once. */
export function toggleCompare(id: string) {
  if (inCompare(id)) { picked = picked.filter((x) => x !== id); drawTray(); toast('Removed from compare.'); return; }
  picked = [...picked.filter(phone), id].slice(-2);
  drawTray();
  if (picked.length === 2) openCompare();
  else { closeModal(); toast('Added. Pick one more phone.'); }
}

/** A small bar at the bottom of the page while phones are picked. */
export function drawTray() {
  picked = picked.filter(phone); // a phone that sold or was removed drops out
  let tray = document.getElementById('cmpTray');
  if (!picked.length) { tray?.remove(); return; }
  if (!tray) { tray = el('div', { id: 'cmpTray', role: 'region', 'aria-label': 'Compare phones' }); document.body.append(tray); }
  const [a, b] = picked.map(phone);
  const kids: (Node | string)[] = [
    el('span', { class: 'cmpn' }, icon('compare', 16), el('b', {}, a ? a.brand + ' ' + a.model : ''), b ? el('span', {}, ' vs ', el('b', {}, b.brand + ' ' + b.model)) : el('span', { class: 'cmpmore' }, ' · pick one more')),
  ];
  if (b) kids.push(el('button', { class: 'btn sm', onclick: () => openCompare() }, 'Compare'));
  kids.push(el('button', { class: 'btn ghost sm', 'aria-label': 'Clear the compare list', onclick: () => { picked = []; drawTray(); } }, 'Clear'));
  tray.replaceChildren(...kids);
}

export function openCompare() {
  const pair = picked.map(phone).filter((l): l is Listing => !!l);
  if (pair.length < 2) { drawTray(); return; }
  const [a, b] = pair;
  const rows = compareRows(a, b, money);
  const t = tally(rows);
  const summary = t.a === t.b ? 'Each phone is better on the same number of points.'
    : `${t.a > t.b ? a.model : b.model} is better on ${Math.max(t.a, t.b)} points, ${t.a > t.b ? b.model : a.model} on ${Math.min(t.a, t.b)}.`;
  const head = (l: Listing) => el('th', { scope: 'col' }, el('div', { class: 'cmph' }, l.brand + ' ' + l.model), el('button', { class: 'btn ghost sm', onclick: () => openDetail(l.id) }, 'View ' + l.storage));
  const cell = (text: string, win: boolean) => el('td', { class: win ? 'win' : '' }, win ? el('span', { 'aria-hidden': 'true' }, '✓ ') : null, text, win ? el('span', { class: 'sr' }, ' (better)') : null);
  show([
    el('h2', { style: 'padding-right:34px' }, 'Compare phones'),
    el('div', { class: 'hint', style: 'margin:0 0 8px', 'aria-live': 'polite' }, summary),
    el('div', { class: 'cmpwrap' }, el('table', { class: 'cmp' },
      el('thead', {}, el('tr', {}, el('td', {}), head(a), head(b))),
      el('tbody', {}, rows.map((r) => el('tr', {}, el('th', { scope: 'row' }, r.label), cell(r.a, r.better === 'a'), cell(r.b, r.better === 'b')))))),
    el('div', { class: 'hint', style: 'margin-top:8px' }, '✓ marks the better value. Colour is a matter of taste, so it has no mark.'),
    el('div', { class: 'acts' },
      el('button', { class: 'btn ghost', onclick: () => { picked = []; drawTray(); closeModal(); } }, 'Start again'),
      el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ], { wide: true });
}
