// Store admin: one shared stock list and the team. Customer conversations live in the Messages list.
import type { ActivityEntry, Listing, TeamMember } from '../types';
import { state } from '../state';
import { ago, el, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, isModalOpen, show } from '../modal';
import { openDetail } from './detail';
import { openSell } from './sell';
import { openSale } from './sale';
import { openPass, passDate } from './pass';
import type { Slip } from '../types';
import { icon } from '../icons';

type Tab = 'stock' | 'passes' | 'team' | 'activity';
let tab: Tab = 'stock';
let stockView: 'all' | 'sale' | 'sold' = 'all';
let stockQ = '';
type StockSort = 'new' | 'old' | 'high' | 'low' | 'name';
let stockSort: StockSort = 'new';
const SORTS: [StockSort, string][] = [['new', 'Newest first'], ['old', 'Oldest first'], ['high', 'Price: high to low'], ['low', 'Price: low to high'], ['name', 'Brand and model']];
let team: TeamMember[] | null = null;
let activity: ActivityEntry[] | null = null;
let slips: Slip[] | null = null;

export function openAdmin(silent?: boolean) {
  if (!state.isAdmin) { closeModal(); return; }
  if (!silent) tab = 'stock'; // opening it from the header always starts on the stock list
  const ae = document.activeElement as HTMLInputElement | null;
  const refocus = silent && ae?.id === 'stockQ' ? [ae.selectionStart ?? ae.value.length, ae.selectionEnd ?? ae.value.length] : null;
  const keepScroll = silent ? document.querySelector<HTMLElement>('#modal .scrollbody')?.scrollTop ?? 0 : 0;
  const tabBtn = (t: Tab, label: string) => el('button', { class: 'tab' + (tab === t ? ' on' : ''), onclick: () => { tab = t; if (t === 'team') void loadTeam(); if (t === 'activity') { activity = null; void loadActivity(); } if (t === 'passes') { slips = null; void loadSlips(); } openAdmin(true); } }, label);
  show([
    el('h2', {}, 'Manage store'),
    el('p', { class: 'sub' }, 'Everyone on the team manages the same stock. Customers only ever see “Tech Terminal”.'),
    el('div', { class: 'tabs' }, tabBtn('stock', 'Stock'), tabBtn('passes', 'Passes'), tabBtn('team', 'Team'), tabBtn('activity', 'Activity')),
    tab === 'stock' ? stockTab() : tab === 'passes' ? passesTab() : tab === 'team' ? teamTab() : activityTab(),
    el('div', { class: 'acts' }, el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ], { fit: true, live: () => openAdmin(true), silent });
  const body = document.querySelector<HTMLElement>('#modal .scrollbody');
  if (body && keepScroll) body.scrollTop = keepScroll;
  if (refocus) { const q = document.getElementById('stockQ') as HTMLInputElement | null; q?.focus(); q?.setSelectionRange(refocus[0], refocus[1]); }
}

function stockTab() {
  const cmp: Record<StockSort, (a: Listing, b: Listing) => number> = {
    new: (a, b) => b.createdAt - a.createdAt, old: (a, b) => a.createdAt - b.createdAt,
    high: (a, b) => b.price - a.price, low: (a, b) => a.price - b.price,
    name: (a, b) => (a.brand + a.model).localeCompare(b.brand + b.model) || b.createdAt - a.createdAt,
  };
  const all = state.listings.slice().sort(cmp[stockSort]);
  const shown = all.filter((l) => (stockView === 'all' ? true : stockView === 'sold' ? l.status === 'sold' : l.status !== 'sold'));
  const samples = all.filter((l) => l.sample);
  const sel = el('select', { 'aria-label': 'Show' }, [['all', `All (${all.length})`], ['sale', `For sale (${all.filter((l) => l.status !== 'sold').length})`], ['sold', `Sold (${all.filter((l) => l.status === 'sold').length})`]].map(([v, t]) => el('option', { value: v }, t)));
  sel.value = stockView;
  sel.onchange = () => { stockView = sel.value as typeof stockView; openAdmin(true); };
  const sortSel = el('select', { 'aria-label': 'Sort' }, SORTS.map(([v, t]) => el('option', { value: v }, t)));
  sortSel.value = stockSort;
  sortSel.onchange = () => { stockSort = sortSel.value as StockSort; openAdmin(true); };
  // search filters the rows in place (no redraw), so typing never loses focus
  const q = el('input', { id: 'stockQ', type: 'search', placeholder: 'Search the stock…', 'aria-label': 'Search the stock', autocomplete: 'off', value: stockQ });
  const none = el('div', { class: 'empty-s', style: 'display:none' }, 'No phone matches that search.');
  const applyQ = () => {
    const words = stockQ.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    document.querySelectorAll<HTMLElement>('#modal .pgrid .prow').forEach((r) => { const ok = words.every((w) => (r.dataset.t || '').includes(w)); r.style.display = ok ? '' : 'none'; if (ok) n++; });
    none.style.display = words.length && !n ? '' : 'none';
  };
  q.oninput = () => { stockQ = q.value; applyQ(); };
  queueMicrotask(applyQ);
  const row = (l: Listing) => el('div', { class: 'prow', 'data-t': [l.brand, l.model, l.storage, l.color, l.condition, l.status === 'sold' ? 'sold' : l.status === 'reserved' ? 'reserved' : '', l.sample ? 'sample' : '', String(l.price)].join(' ').toLowerCase(), onclick: () => openDetail(l.id) },
    el('div', { class: 'm' }, el('b', {}, l.brand + ' ' + l.model + ' · ' + l.storage), el('small', {}, money(l.price) + ' · ' + ago(l.createdAt) + (l.status === 'sold' ? ' · sold' : l.status === 'reserved' ? ' · reserved' : '') + (l.sample ? ' · sample' : ''))),
    el('div', { class: 'a' },
      el('button', { class: 'btn sec sm', onclick: (e: Event) => { e.stopPropagation(); openSell(l); } }, 'Edit'),
      l.status === 'sold'
        ? el('button', { class: 'btn sec sm', onclick: async (e: Event) => { e.stopPropagation(); await backend.save({ ...l, status: 'active', createdAt: Date.now() }); toast('Back on sale'); } }, 'Relist')
        : el('button', { class: 'btn sec sm', onclick: (e: Event) => { e.stopPropagation(); openSale(l); } }, 'Sold')));
  return el('div', { class: 'fitbox' },
    el('div', { class: 'stoolbar' }, el('div', { class: 'sq' }, q), el('div', {}, sel), el('div', {}, sortSel),
      el('button', { class: 'btn sm', style: 'white-space:nowrap', onclick: () => openSell() }, icon('plus', 16), 'Add a phone')),
    el('div', { class: 'scrollbody' },
    none,
    shown.length ? el('div', { class: 'pgrid' }, shown.map(row)) : el('div', { class: 'empty-s' }, all.length ? 'Nothing here.' : 'No phones yet. Tap “Add a phone” to put the first one on the board.'),
    samples.length ? el('div', { class: 'note', style: 'margin-top:14px' }, `${samples.length} sample phone${samples.length > 1 ? 's are' : ' is'} still in the stock (placeholders, not real phones). `,
      confirmBtn('Remove all samples', 'ghost', async () => { for (const l of samples) await backend.remove(l); toast('Sample phones removed.'); openAdmin(true); })) : null));
}

// A late answer must not reopen a dialog the person already closed, nor start the same load twice.
const stillHere = (t: Tab) => tab === t && isModalOpen() && !!document.querySelector('#modal .tabs');
let loadingSlips = false;
async function loadSlips() {
  if (loadingSlips) return;
  loadingSlips = true;
  try { slips = await backend.slips(); } catch (e) { toast((e as Error).message); slips = []; }
  loadingSlips = false;
  if (stillHere('passes')) openAdmin(true);
}

function passesTab() {
  if (!slips) { void loadSlips(); return el('div', { class: 'fitbox' }, el('div', { class: 'empty-s' }, 'Loading the passes…')); }
  const back = () => { tab = 'passes'; slips = null; openAdmin(true); };
  return el('div', { class: 'fitbox' }, el('div', { class: 'scrollbody' },
    el('div', { class: 'sec-h' }, 'Warranty passes issued'),
    slips.length ? el('div', { class: 'pgrid' }, slips.map((s) => el('div', { class: 'prow', onclick: () => openPass(s, back) },
      el('div', { class: 'm' }, el('b', {}, s.name + ' · ' + s.brand + ' ' + s.model), el('small', {}, s.code + ' · until ' + passDate(s.expiresAt) + (s.emailedAt ? ' · emailed' : s.email ? ' · not emailed' : ' · no email'))),
      el('span', { class: 'tag' }, 'View')))) : el('div', { class: 'empty-s' }, 'No passes yet. Selling a phone (the Sold button) issues one for the buyer.')));
}

let loadingActivity = false;
async function loadActivity() {
  if (loadingActivity) return;
  loadingActivity = true;
  try { activity = await backend.activity(); } catch (e) { toast((e as Error).message); activity = []; }
  loadingActivity = false;
  if (stillHere('activity')) openAdmin(true);
}

function activityTab() {
  if (!activity) { void loadActivity(); return el('div', { class: 'fitbox' }, el('div', { class: 'empty-s' }, 'Loading the activity…')); }
  const rows = activity;
  return el('div', { class: 'fitbox' }, el('div', { class: 'scrollbody' },
    el('div', { class: 'sec-h' }, 'Recent changes by the team'),
    rows.length ? rows.map((a) => el('div', { class: 'prow', style: 'cursor:default' },
      el('div', { class: 'm' }, el('b', {}, a.who + ' ' + a.action + (a.subject ? ' · ' + a.subject : '')), a.detail ? el('small', {}, a.detail) : null),
      el('small', { style: 'color:var(--mut);white-space:nowrap' }, ago(a.at)))) : el('div', { class: 'empty-s' }, 'Nothing yet. Changes to the stock and the team show up here.')));
}

let loadingTeam = false;
async function loadTeam() {
  if (loadingTeam) return;
  loadingTeam = true;
  try { team = await backend.team(); } catch (e) { toast((e as Error).message); team = []; }
  loadingTeam = false;
  if (stillHere('team')) openAdmin(true);
}

function teamTab() {
  if (!team) { void loadTeam(); return el('div', { class: 'empty-s' }, 'Loading the team…'); }
  const email = el('input', { type: 'email', placeholder: 'teammate@example.com', 'aria-label': 'Email', autocomplete: 'off' });
  const err = el('div', { class: 'err' });
  const add = el('button', {
    class: 'btn sm', style: 'white-space:nowrap;flex:none',
    onclick: async () => {
      if (!email.value.trim()) { err.textContent = 'Enter their email.'; return; }
      add.disabled = true;
      try { await backend.setAdmin(email.value, true); team = await backend.team(); toast('Added to the team.'); openAdmin(true); }
      catch (e) { err.textContent = (e as Error).message; add.disabled = false; }
    },
  }, 'Add admin');
  return el('div', { class: 'fitbox' }, el('div', { class: 'scrollbody' },
    el('div', { class: 'sec-h' }, 'Who can manage the store'),
    el('div', { class: 'pgrid' }, team.map((m) => el('div', { class: 'prow', style: 'cursor:default' },
      el('div', { class: 'm' }, el('b', {}, m.name || m.email), el('small', {}, m.name ? m.email : 'No profile yet')),
      m.email.startsWith('you') || m.id === state.myId ? el('small', { style: 'color:var(--mut)' }, 'You')
        : el('div', { class: 'a' }, confirmBtn('Remove', 'ghost', async () => { try { await backend.setAdmin(m.email, false); team = await backend.team(); toast('Removed from the team.'); openAdmin(true); } catch (e) { toast((e as Error).message); } }))))),
    el('div', { class: 'sec-h' }, 'Add a teammate'),
    el('p', { class: 'sub' }, 'They need to have signed in to the store once. Admins can manage all stock, answer customers and add or remove other admins.'),
    el('div', { style: 'display:flex;gap:8px' }, email, add), err));
}
