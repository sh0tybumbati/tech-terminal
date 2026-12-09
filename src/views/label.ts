// Shelf price tags: one per phone, printed on plain paper (several per page) or a label printer. Safe for customers to read:
// no IMEI, cost or notes. The QR code opens the phone's own page on the site.
import qrcode from 'qrcode-generator';
import type { Listing } from '../types';
import { CONDS } from '../catalog';
import { el, money } from '../util';
import { closeModal, show } from '../modal';

const linkFor = (id: string) => location.origin + location.pathname + '#phone=' + id;

function qrSvg(text: string): string {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

export function labelEl(l: Listing): HTMLElement {
  const facts = [l.condition ? 'Grade ' + (CONDS[l.condition] ?? l.condition) : '', l.battery ? 'Battery ' + l.battery + '%' : '', l.tested ? 'Fully tested' : '', l.unlocked ? 'Unlocked' : '', l.warranty && !/^no warranty$/i.test(l.warranty) ? l.warranty : ''].filter(Boolean);
  const qr = el('div', { class: 'lqr' }); qr.innerHTML = qrSvg(linkFor(l.id));
  return el('div', { class: 'label' },
    el('div', { class: 'lmain' },
      el('div', { class: 'lbrand' }, l.brand.toUpperCase(), el('span', {}, ' · ' + l.year)),
      el('div', { class: 'lmodel' }, l.model),
      el('div', { class: 'lstore' }, l.storage + (l.color ? ' · ' + l.color : '')),
      el('ul', { class: 'lfacts' }, ...facts.map((f) => el('li', {}, f)))),
    el('div', { class: 'lside' }, el('div', { class: 'lprice' }, money(l.price)), qr, el('small', {}, 'Scan for photos and details')));
}

/** Preview the tags and print them. */
export function openLabels(ls: Listing[]) {
  if (!ls.length) return;
  show([el('h2', {}, ls.length === 1 ? 'Shelf label' : `${ls.length} shelf labels`),
    el('p', { class: 'sub' }, 'Printed on plain paper they fit several to a page; cut along the edges. Prices are as on the board right now.'),
    el('div', { class: 'labels' }, ...ls.map(labelEl)),
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: closeModal }, 'Close'), el('button', { class: 'btn', onclick: () => printLabels() }, 'Print'))], { wide: true });
}

function printLabels() {
  document.body.classList.add('printing-pass', 'printing-labels');
  const done = () => { document.body.classList.remove('printing-pass', 'printing-labels'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}
