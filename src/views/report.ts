import type { Listing } from '../types';
import { sellerName } from '../state';
import { el, toast } from '../util';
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
