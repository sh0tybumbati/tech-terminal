// Moderator panel: open reports (one card per listing), hidden listings, suspended sellers, and the activity log.
import type { Listing } from '../types';
import { state } from '../state';
import { ago, el, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, show } from '../modal';
import { ACTION_LABEL, HIDE_REASONS, groupReports, hideReason, type ReportGroup } from '../moderation';
import { openDetail } from './detail';
import { openProfile } from './profile';

type Tab = 'reports' | 'hidden' | 'suspended' | 'log';
let tab: Tab = 'reports';

const nameOf = (id: string) => state.profiles[id]?.name || 'Unknown';
const failed = (e: unknown) => toast((e as Error).message || 'That did not work.');

/** Ask for a reason, then hide a listing. `after` runs when the dialog is done (default: close). */
export function openHide(l: { id: string; title: string; seed?: string }, after: () => void = closeModal) {
  const reason = el('select', {}, HIDE_REASONS.map((x) => el('option', { value: x }, x)));
  if (l.seed && HIDE_REASONS.includes(l.seed)) reason.value = l.seed;
  const note = el('textarea', { rows: 2, maxlength: 120, placeholder: 'Optional note for the seller' });
  const err = el('div', { class: 'err' });
  const go = el('button', {
    class: 'btn danger',
    onclick: async () => {
      go.disabled = true;
      try { await backend.hide(l.id, hideReason(reason.value, note.value)); toast('Listing hidden. Its reports are closed.'); after(); }
      catch (e) { go.disabled = false; err.textContent = (e as Error).message; }
    },
  }, 'Hide listing');
  show([el('h2', {}, 'Hide this listing?'), el('p', { class: 'sub' }, l.title + '. It disappears from the board for everyone except you and the seller, who will see your reason.'),
    el('label', {}, 'Reason'), reason, el('label', {}, 'Note'), note, err,
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: after }, 'Back'), go)]);
}

/** Suspend a seller: hides all their listings and stops them posting or messaging. */
export function openSuspend(userId: string, after: () => void = closeModal) {
  const name = nameOf(userId);
  const reason = el('textarea', { rows: 2, maxlength: 160, placeholder: 'Why? (the person can see this)' });
  const err = el('div', { class: 'err' });
  show([el('h2', {}, 'Suspend ' + name + '?'),
    el('ul', { style: 'color:var(--mut);margin:8px 0' }, el('li', {}, 'All their listings are hidden at once.'), el('li', {}, 'They can’t post, edit listings, review, or start or answer messages.'), el('li', {}, 'They can still sign in and delete their own data. You can reinstate them any time.')),
    el('label', {}, 'Reason'), reason, err,
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: after }, 'Back'),
      confirmBtn('Suspend ' + name, 'danger', async () => {
        if (reason.value.trim().length < 3) { err.textContent = 'Give a short reason first.'; return; }
        try { await backend.suspend(userId, true, reason.value.trim()); toast(name + ' is suspended.'); after(); } catch (e) { failed(e); }
      }))]);
}

function reportCard(g: ReportGroup) {
  const title = (g.brand ? g.brand + ' ' : '') + g.model;
  return el('div', { class: 'mcard' },
    el('div', { style: 'display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start' },
      el('div', {}, el('b', {}, title + (g.price ? ' · ' + money(g.price) : '')),
        el('div', { style: 'font-size:13px;color:var(--mut)' }, 'Seller: ', el('button', { class: 'linkbtn', onclick: () => openProfile(g.sellerId) }, nameOf(g.sellerId)))),
      el('span', { class: 'tag warn' }, g.reports.length + (g.reports.length === 1 ? ' report' : ' reports'))),
    g.reports.map((r) => el('div', { class: 'rev' }, el('b', {}, r.reason), r.detail ? ' – ' + r.detail : '',
      el('small', { style: 'color:var(--mut);display:block' }, 'Reported by ' + nameOf(r.by) + ' · ' + ago(r.ts)))),
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px' },
      el('button', { class: 'btn sec sm', onclick: () => openDetail(g.listingId) }, 'View listing'),
      el('button', { class: 'btn danger sm', onclick: () => openHide({ id: g.listingId, title, seed: g.reports[0].reason }, () => openAdmin()) }, 'Hide…'),
      el('button', { class: 'btn ghost sm', onclick: async () => { try { await backend.dismissReports(g.listingId); toast('Reports dismissed.'); } catch (e) { failed(e); } } }, 'Dismiss all'),
      g.sellerId ? el('button', { class: 'btn ghost sm', onclick: () => openSuspend(g.sellerId, () => openAdmin()) }, 'Suspend seller…') : null));
}

function hiddenRow(l: Listing) {
  return el('div', { class: 'prow', style: 'cursor:default;align-items:flex-start' },
    el('div', { class: 'm', style: 'white-space:normal' }, el('b', { style: 'white-space:normal' }, l.brand + ' ' + l.model + ' · ' + money(l.price)),
      el('small', {}, (l.hiddenReason || 'Hidden') + ' · ' + nameOf(l.sellerId))),
    el('div', { class: 'a' },
      el('button', { class: 'btn sec sm', onclick: () => openDetail(l.id) }, 'View'),
      el('button', { class: 'btn ghost sm', onclick: async () => { try { await backend.unhide(l.id); toast('Back on the board.'); } catch (e) { failed(e); } } }, 'Unhide')));
}

export function openAdmin(silent?: boolean) {
  const groups = groupReports(state.reports);
  const hidden = state.listings.filter((l) => state.hiddenIds.has(l.id)).sort((a, b) => b.createdAt - a.createdAt);
  const chip = (t: Tab, label: string, n: number) => el('button', {
    class: 'chip' + (tab === t ? ' on' : ''), style: tab === t ? '' : 'background:#eef1f8;color:#2b3a6b;border-color:#c5ccdf',
    onclick: () => { tab = t; openAdmin(true); },
  }, label + (n ? ' ' + n : ''));
  const empty = (msg: string) => el('div', { style: 'color:var(--mut);padding:16px 0' }, msg);
  let body: (Node | string)[];
  if (tab === 'reports') body = groups.length ? groups.map(reportCard) : [empty('No open reports. 🎉')];
  else if (tab === 'hidden') body = hidden.length ? hidden.map(hiddenRow) : [empty('Nothing is hidden.')];
  else if (tab === 'suspended') {
    body = state.suspended.length ? state.suspended.map((s) => el('div', { class: 'prow', style: 'cursor:default;align-items:flex-start' },
      el('div', { class: 'm', style: 'white-space:normal' }, el('b', {}, nameOf(s.userId)), el('small', { style: 'white-space:normal' }, (s.reason || 'No reason') + ' · since ' + ago(s.ts))),
      el('div', { class: 'a' }, el('button', { class: 'btn ghost sm', onclick: () => openProfile(s.userId) }, 'Profile'),
        confirmBtn('Reinstate', 'sec', async () => { try { await backend.suspend(s.userId, false, 'reinstated'); toast(nameOf(s.userId) + ' is reinstated.'); } catch (e) { failed(e); } }))))
      : [empty('Nobody is suspended.')];
  } else {
    body = state.modLog.length ? state.modLog.map((a) => el('div', { class: 'rev' }, el('b', {}, ACTION_LABEL[a.action] ?? a.action), ' – ' + a.subject, a.reason ? el('div', {}, '“' + a.reason + '”') : null,
      el('small', { style: 'color:var(--mut);display:block' }, (state.profiles[a.by]?.name || 'A moderator') + ' · ' + ago(a.ts)))) : [empty('No moderator activity yet.')];
  }
  show([
    el('h2', {}, 'Moderation'),
    el('p', { class: 'sub' }, 'Only moderators see this. Every action is logged with your name.'),
    el('div', { class: 'chips', style: 'margin:10px 0 4px' }, chip('reports', 'Reports', groups.length), chip('hidden', 'Hidden', hidden.length), chip('suspended', 'Suspended', state.suspended.length), chip('log', 'Activity', 0)),
    body,
    el('div', { class: 'acts' }, el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ], { live: () => openAdmin(true), silent, wide: true });
}
