import type { Listing } from '../types';
import { state, sellerName } from '../state';
import { ago, el, toast } from '../util';
import { backend } from '../backend';
import { closeModal, show } from '../modal';
import { openDetail } from './detail';

export function openReport(l: Listing) {
  const reason = el('select', {}, ['Scam or fake listing', 'Stolen or blacklisted phone', 'Wrong or misleading details', 'Offensive content', 'Other'].map((x) => el('option', { value: x }, x)));
  const det = el('textarea', { rows: 3, placeholder: 'What should a moderator know? (optional)', maxlength: 300 });
  const err = el('div', { class: 'err' });
  const send = el('button', {
    class: 'btn',
    onclick: async () => {
      send.disabled = true;
      try { await backend.report(l, reason.value, det.value); closeModal(); toast('Thanks – a moderator will take a look.'); }
      catch { send.disabled = false; err.textContent = 'Could not send the report.'; }
    },
  }, 'Send report');
  show([el('h2', {}, 'Report this listing'), el('p', { class: 'sub' }, l.brand + ' ' + l.model + ' by ' + sellerName(l)), el('label', {}, 'Reason'), reason, el('label', {}, 'Details'), det, err,
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: () => openDetail(l.id) }, 'Back'), send)]);
}

export function openAdmin() {
  const rows = state.reports.length ? state.reports.map((r) => el('div', { class: 'prow', style: 'align-items:flex-start;cursor:default' },
    el('div', { class: 'm', style: 'white-space:normal' }, el('b', { style: 'white-space:normal' }, r.model + ' – ' + r.reason), el('small', {}, (r.detail || 'No details') + ' · ' + ago(r.ts))),
    el('div', { class: 'a', style: 'flex-direction:column;align-items:stretch' },
      el('button', { class: 'btn sec sm', onclick: () => openDetail(r.listingId) }, 'View'),
      el('button', { class: 'btn danger sm', onclick: async () => { await backend.hide(r.listingId, r.reason); await backend.clearReport(r.id); toast('Listing hidden'); } }, 'Hide'),
      el('button', { class: 'btn ghost sm', onclick: () => backend.clearReport(r.id) }, 'Dismiss')))) : [el('div', { class: 'empty-s' }, 'No open reports. 🎉')];
  show([el('h2', {}, 'Reports'), el('p', { class: 'sub' }, 'Hidden listings disappear from the board for everyone. Only moderators see this list.'), rows], { live: openAdmin, silent: true });
}
