// Selling a phone: who bought it and how long the warranty runs. Issuing the pass marks the phone sold.
import type { Listing } from '../types';
import { state } from '../state';
import { backend } from '../backend';
import { closeModal, show } from '../modal';
import { el, toast } from '../util';
import { openPass } from './pass';
import { daysFromLabel } from '../../supabase/functions/_shared/passFormat';

const TERMS: [number, string][] = [[7, '7-day store warranty'], [30, '30-day store warranty'], [90, '3-month store warranty'], [180, '6-month store warranty'], [365, '1-year store warranty']];

const nearest = (days: number) => TERMS.reduce((a, b) => (Math.abs(b[0] - days) < Math.abs(a[0] - days) ? b : a))[0];

export function openSale(l: Listing) {
  const talked = new Set(state.threads.filter((t) => t.listingId === l.id).map((t) => t.customerId));
  const customers = Object.entries(state.profiles).filter(([id]) => !state.admins.has(id) && !id.startsWith('demo-admin'))
    .sort((a, b) => Number(talked.has(b[0])) - Number(talked.has(a[0])) || a[1].name.localeCompare(b[1].name));
  const kind = el('select', { 'aria-label': 'Buyer' }, el('option', { value: 'acct' }, 'A customer with an account'), el('option', { value: 'walk' }, 'Someone else (walk-in)'));
  if (!customers.length) kind.value = 'walk';
  const who = el('select', { 'aria-label': 'Customer' }, customers.map(([id, p]) => el('option', { value: id }, p.name + (talked.has(id) ? ' · asked about this phone' : ''))));
  if (customers.length && talked.size) who.value = [...talked].find((id) => state.profiles[id]) ?? customers[0][0];
  const name = el('input', { placeholder: 'Buyer’s name', maxlength: 60, autocomplete: 'off' });
  const email = el('input', { type: 'email', placeholder: 'Buyer’s email (to send the pass)', autocomplete: 'off' });
  const acct = el('div', {}, el('label', {}, 'Customer'), who);
  const walk = el('div', {}, el('label', {}, 'Name'), name, el('label', {}, 'Email'), email);
  const sync = () => { acct.style.display = kind.value === 'acct' ? '' : 'none'; walk.style.display = kind.value === 'walk' ? '' : 'none'; };
  kind.onchange = sync; sync();
  const term = el('select', { 'aria-label': 'Warranty' }, TERMS.map(([d, t]) => el('option', { value: String(d) }, t)));
  term.value = String(nearest(daysFromLabel(l.warranty)));
  const err = el('div', { class: 'err' });
  const issue = el('button', { class: 'btn', onclick: async () => {
    err.textContent = '';
    const days = +term.value, label = TERMS.find((t) => t[0] === days)![1];
    if (kind.value === 'walk' && !name.value.trim()) { err.textContent = 'Enter the buyer’s name.'; return; }
    if (kind.value === 'walk' && email.value.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value.trim())) { err.textContent = 'That email does not look right.'; return; }
    issue.disabled = true;
    try {
      const slip = await backend.issueSlip({ listingId: l.id, customerId: kind.value === 'acct' ? who.value : undefined, name: name.value.trim(), email: email.value.trim() || undefined, days, label });
      let note = 'Sold. Warranty pass ' + slip.code + ' issued.';
      if (slip.email) {
        const r = await backend.emailSlip(slip.id).catch(() => ({ sent: false, reason: '' }));
        if (r.sent) { slip.emailedAt = Date.now(); note += ' Emailed to ' + slip.email + '.'; } else note += ' Not emailed yet (email is not set up).';
      }
      toast(note);
      openPass(slip);
    } catch (e) { issue.disabled = false; err.textContent = e instanceof Error ? e.message : 'Could not issue the pass.'; }
  } }, 'Sell and issue pass');
  const plain = el('button', { class: 'linkbtn', onclick: async () => { await backend.save({ ...l, status: 'sold', soldAt: Date.now() }); toast('Marked as sold (no pass issued).'); closeModal(); } }, 'Just mark it sold, no pass');
  show([
    el('h2', { style: 'padding-right:34px' }, 'Sell ' + l.brand + ' ' + l.model),
    el('p', { class: 'sub' }, 'The buyer gets a warranty boarding pass, in the app and by email when we have their address.'),
    el('label', {}, 'Who bought it?'), kind, acct, walk,
    el('label', {}, 'Warranty'), term, err,
    el('div', { class: 'acts', style: 'justify-content:space-between;align-items:center' }, plain, el('div', { style: 'display:flex;gap:8px' }, el('button', { class: 'btn ghost', onclick: closeModal }, 'Cancel'), issue)),
  ]);
}
