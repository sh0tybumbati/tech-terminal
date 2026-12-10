// The warranty boarding pass: what a customer gets when they buy a phone (on screen, printed, and emailed).
import type { Slip } from '../types';
import { backend } from '../backend';
import { barcodeSvg } from '../barcode';
import { brandCode, passDate, termWords } from '../../supabase/functions/_shared/passFormat';
import { closeModal, confirmBtn, show } from '../modal';
import { VOID_FREE_HOURS, VOID_REASONS, canVoid, passState } from '../passcode';
import { ago, el, toast } from '../util';
import { icon } from '../icons';
import { state } from '../state';

export { brandCode, passDate, termWords };
const field = (label: string, value: string, cls = '') => el('div', { class: 'pf ' + cls }, el('small', {}, label), el('b', {}, value));
const expired = (s: Slip) => s.expiresAt < Date.now();

/** The pass itself, as an element. */
export function passEl(s: Slip): HTMLElement {
  const model = (s.brand + ' ' + s.model + (s.storage ? ' ' + s.storage : '')).toUpperCase();
  return el('div', { class: 'pass' + (expired(s) ? ' expired' : '') + (s.voidedAt ? ' void' : ''), 'aria-label': 'Warranty boarding pass ' + s.code + (s.voidedAt ? ' (void)' : '') },
    s.voidedAt ? el('div', { class: 'pvoid', 'aria-hidden': 'true' }, 'VOID') : null,
    el('div', { class: 'pmain' },
      el('div', { class: 'phd' }, el('span', { class: 'plogo' }, el('img', { src: import.meta.env.BASE_URL + 'logo-emblem.png', alt: '', width: 26, height: 25 })), el('div', {}, el('b', {}, 'TECH TERMINAL'), el('small', {}, 'Warranty boarding pass')), el('span', { class: 'pkind' }, expired(s) ? 'EXPIRED' : 'WARRANTY')),
      el('div', { class: 'prow2' }, field('Passenger', s.name.toUpperCase(), 'grow'), field('Pass no.', s.code)),
      el('div', { class: 'proute' },
        el('div', {}, el('b', { class: 'big' }, 'TT'), el('small', {}, 'TECH TERMINAL')),
        el('div', { class: 'plane', 'aria-hidden': 'true' }, icon('plane', 22)),
        el('div', { class: 'r' }, el('b', { class: 'big' }, brandCode(s.brand)), el('small', {}, s.brand.toUpperCase()))),
      el('div', { class: 'prow2' }, field('Phone', model, 'grow')),
      el('div', { class: 'pgrid4' },
        field('Boarded', passDate(s.soldAt)), field('Gate', termWords(s.days)),
        field('Seat', s.imei ? 'IMEI ···' + s.imei.slice(-4) : s.color ? s.color.toUpperCase() : '—'), field('Valid until', passDate(s.expiresAt))),
      el('div', { class: 'pbar' }, barcodeSvg(s.code, { height: 40, color: '#f5f1e6' }), el('small', {}, s.label + ' · keep this pass and bring it with the phone if you need us'))),
    el('div', { class: 'pstub' },
      el('div', { class: 'pcut', 'aria-hidden': 'true' }),
      field('Passenger', s.name.toUpperCase()), field('Phone', s.brand.toUpperCase() + ' ' + s.model.toUpperCase()), field('Valid until', passDate(s.expiresAt)),
      el('div', { class: 'pbar v' }, barcodeSvg(s.code, { height: 30, module: 1.1, color: '#f5f1e6' }), el('small', {}, s.code))));
}

/** The team's notes on what has happened under this warranty: a log, never edited. */
async function drawClaims(box: HTMLElement, s: Slip) {
  const ta = el('textarea', { rows: 2, maxlength: 500, placeholder: 'What happened? e.g. Screen stopped responding, replaced the display 12 Dec', 'aria-label': 'Claim note' });
  const err = el('div', { class: 'err' });
  const list = el('div', {});
  const load = async () => {
    const cs = await backend.claims(s.id).catch(() => []);
    list.replaceChildren(...(cs.length ? cs.map((c) => el('div', { class: 'claim' }, el('b', {}, c.by), ` · ${ago(c.at)}`, el('div', { style: 'white-space:pre-wrap' }, c.note))) : [el('div', { class: 'hint' }, 'No claims logged.')]));
  };
  const add = el('button', { class: 'btn sm', onclick: async () => {
    const note = ta.value.trim();
    if (!note) { err.textContent = 'Write what happened first.'; return; }
    err.textContent = ''; add.disabled = true;
    try { await backend.addClaim(s.id, note); ta.value = ''; toast('Claim logged.'); await load(); } catch (e) { err.textContent = (e as Error).message; }
    add.disabled = false;
  } }, 'Log a claim');
  box.append(el('div', { class: 'sec-h' }, 'Warranty claims (team only)'), list, ...(s.voidedAt ? [el('div', { class: 'hint' }, 'This pass is void, so no new claim can be logged.')] : [ta, err, el('div', { style: 'margin-top:8px' }, add)]));
  await load();
}

/** One pass, full size, with Print and (for admins) Email. */
export function openPass(s: Slip, back?: () => void) {
  const status = el('div', { class: 'sub', style: 'margin:10px 0 0;min-height:20px' });
  if (s.voidedAt) status.textContent = 'Void since ' + passDate(s.voidedAt) + (s.voidReason ? ' · ' + (VOID_REASONS.find((r) => r.id === s.voidReason)?.label ?? s.voidReason) : '') + (state.isAdmin && s.voidedBy ? ' · by ' + s.voidedBy : '') + (state.isAdmin && s.voidNote ? ' · “' + s.voidNote + '”' : '') + '. This pass no longer gives cover.';
  else if (s.emailedAt) status.textContent = 'Emailed to ' + (s.email ?? 'the buyer') + '.';
  else if (state.isAdmin) status.textContent = s.email ? 'Not emailed yet.' : 'No email address on file for this buyer.';
  const send = el('button', { class: 'btn sm', onclick: async () => {
    send.disabled = true;
    const r = await backend.emailSlip(s.id).catch(() => ({ sent: false, reason: 'Could not send.' }));
    send.disabled = false;
    if (r.sent) { s.emailedAt = Date.now(); status.textContent = 'Emailed to ' + s.email + '.'; toast('Pass emailed.'); } else { status.textContent = r.reason || 'Not sent.'; }
  } }, s.emailedAt ? 'Email it again' : 'Email it');
  const allowed = canVoid(s.soldAt, state.isOwner);
  const voidBtn = state.isAdmin && !s.voidedAt ? el('button', { class: 'btn ghost', title: allowed ? '' : 'Only an owner can void a sale more than ' + VOID_FREE_HOURS + ' hours old', onclick: () => openVoid(s, back) }, 'Void or return this sale') : null;
  if (voidBtn && !allowed) { voidBtn.disabled = true; status.textContent = (status.textContent ? status.textContent + ' ' : '') + 'Only an owner can void a sale more than ' + VOID_FREE_HOURS + ' hours old.'; }
  const claimsBox = el('div', { class: 'claims' });
  if (state.isAdmin) void drawClaims(claimsBox, s);
  show([
    el('h2', { style: 'padding-right:34px' }, 'Warranty pass'),
    el('div', { class: 'passwrap' }, passEl(s)),
    status,
    claimsBox,
    el('div', { class: 'acts' },
      back ? el('button', { class: 'btn ghost', onclick: back }, 'Back') : null,
      state.isAdmin && s.email && !s.voidedAt ? send : null,
      voidBtn,
      el('button', { class: 'btn ghost', onclick: () => printPass() }, 'Print / save as PDF'),
      el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ], { wide: true });
}

/** Print only the pass (the page's print stylesheet hides everything else while this class is on the body). */
export function printPass() {
  document.body.classList.add('printing-pass');
  const done = () => { document.body.classList.remove('printing-pass'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

/** The customer's own passes. */
export async function openMyPasses() {
  show([el('h2', {}, 'My warranty passes'), el('div', { class: 'empty-s' }, 'Loading…')], { silent: true });
  let list: Slip[] = [];
  try { list = await backend.slips(); } catch { toast('Could not load your passes.'); }
  show([
    el('h2', { style: 'padding-right:34px' }, 'My warranty passes'),
    el('p', { class: 'sub' }, 'A pass is issued when you buy a phone from the store. It is also emailed to you.'),
    list.length ? list.map((s) => el('div', { class: 'prow', onclick: () => openPass(s, () => { void openMyPasses(); }) },
      el('div', { class: 'm' }, el('b', {}, s.brand + ' ' + s.model), el('small', {}, s.code + ' · ' + (s.voidedAt ? 'void' : expired(s) ? 'expired ' + passDate(s.expiresAt) : 'valid until ' + passDate(s.expiresAt)))),
      el('div', { class: 'a' }, el('span', { class: 'tag ' + (passState(s) === 'valid' ? 'good' : 'warn') }, s.voidedAt ? 'Void' : expired(s) ? 'Expired' : termWords(s.days))))) : el('div', { class: 'empty-s' }, 'No passes yet. When you buy a phone, its warranty pass will show up here.'),
    el('div', { class: 'acts' }, el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ]);
}

/** Cancel or return a sale: a reason, an optional note, and whether the phone goes back on sale. The pass stays on record, marked void. */
function openVoid(s: Slip, back?: () => void) {
  const reason = el('select', { 'aria-label': 'Reason' }, VOID_REASONS.map((r) => el('option', { value: r.id }, r.label)));
  const note = el('textarea', { rows: 2, maxlength: 300, placeholder: 'Note for the team (optional)', 'aria-label': 'Note' });
  const relist = el('input', { type: 'checkbox' });
  relist.checked = !!s.listingId; relist.disabled = !s.listingId;
  const err = el('div', { class: 'err' });
  show([
    el('h2', { style: 'padding-right:34px' }, 'Void this sale'),
    el('p', { class: 'sub' }, `${s.brand} ${s.model} · pass ${s.code} · ${s.name}. The pass stays on record but is marked VOID, it no longer gives warranty cover, and the sale leaves the sales report. This cannot be undone.`),
    el('label', {}, 'Why?'), reason,
    el('label', {}, 'Note'), note,
    el('label', { class: 'chk', style: 'margin-top:12px' }, relist, el('span', {}, s.listingId ? 'Put the phone back on sale' : 'The phone is no longer in the stock, so it cannot go back on sale.')),
    err,
    el('div', { class: 'acts' },
      el('button', { class: 'btn ghost', onclick: () => openPass(s, back) }, 'Keep the sale'),
      confirmBtn('Void the sale', 'danger', async () => {
        try {
          const done = await backend.voidSlip(s.id, reason.value as Slip['voidReason'] & string, note.value, relist.checked);
          toast('Sale voided.');
          openPass(done, back);
        } catch (e) { err.textContent = (e as Error).message; }
      })),
  ]);
}
