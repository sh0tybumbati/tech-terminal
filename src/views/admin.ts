// Store admin: one shared stock list and the team. Customer conversations live in the Messages list.
import type { ActivityEntry, Listing, PrivateInfo, Slip, TeamMember } from '../types';
import { downloadText, stockCsv, toCsv } from '../csv';
import { REMOVED_KEEP_MS, state } from '../state';
import { ago, el, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, isModalOpen, show } from '../modal';
import { openDetail } from './detail';
import { openSell } from './sell';
import { openSale } from './sale';
import { openLabels } from './label';
import { getHoldHours, holdLeft, holdUntil } from '../hold';
import { REPORT_HEADER, bucketSales, reportRows, topModels, totalsOf, type Period } from '../report';
import { isFullCode, normalizeCode, passState, slipMatches } from '../passcode';
import { openPass, passDate } from './pass';
import { icon } from '../icons';
import { setDemoRole } from '../backend/local';

type Tab = 'stock' | 'passes' | 'sales' | 'removed' | 'team' | 'activity';
let tab: Tab = 'stock';
let stockView: 'all' | 'sale' | 'sold' = 'all';
let stockQ = '';
type StockSort = 'new' | 'old' | 'high' | 'low' | 'name';
let stockSort: StockSort = 'new';
const SORTS: [StockSort, string][] = [['new', 'Newest first'], ['old', 'Oldest first'], ['high', 'Price: high to low'], ['low', 'Price: low to high'], ['name', 'Brand and model']];
let team: TeamMember[] | null = null;
let activity: ActivityEntry[] | null = null;
let slips: Slip[] | null = null;
let claimN: Record<string, number> = {};
let passQ = '';

export function openAdmin(silent?: boolean) {
  if (!state.isAdmin) { closeModal(); return; }
  if (!state.isOwner && (tab === 'removed' || tab === 'team')) tab = 'stock'; // owners only
  if (!silent) { tab = 'stock'; privAll = null; salesSlips = null; selected.clear(); } // opening it from the header always starts fresh on the stock list
  const ae = document.activeElement as HTMLInputElement | null;
  const refocus = silent && (ae?.id === 'stockQ' || ae?.id === 'passQ') ? [ae.selectionStart ?? ae.value.length, ae.selectionEnd ?? ae.value.length] : null;
  const keepScroll = silent ? document.querySelector<HTMLElement>('#modal .scrollbody')?.scrollTop ?? 0 : 0;
  const tabBtn = (t: Tab, label: string) => el('button', { class: 'tab' + (tab === t ? ' on' : ''), onclick: () => { tab = t; if (t === 'removed' && state.removed.some((l) => Date.now() - (l.removedAt ?? 0) > REMOVED_KEEP_MS)) void backend.purgeRemoved().catch(() => {}); if (t === 'team') void loadTeam(); if (t === 'activity') { activity = null; void loadActivity(); } if (t === 'passes') { slips = null; void loadSlips(); } if (t === 'sales') { slips = null; void loadSales(); } openAdmin(true); } }, label);
  show([
    el('h2', {}, 'Manage store'),
    el('p', { class: 'sub' }, 'Everyone on the team manages the same stock. Customers only ever see “Tech Terminal”.'),
    el('div', { class: 'tabs' }, tabBtn('stock', 'Stock'), tabBtn('passes', 'Passes'), tabBtn('sales', 'Sales'), state.isOwner ? tabBtn('removed', 'Removed' + (state.removed.length ? ' (' + state.removed.length + ')' : '')) : null, state.isOwner ? tabBtn('team', 'Team') : null, tabBtn('activity', 'Activity')),
    tab === 'stock' ? stockTab() : tab === 'passes' ? passesTab() : tab === 'sales' ? salesTab() : tab === 'removed' ? removedTab() : tab === 'team' ? teamTab() : activityTab(),
    el('div', { class: 'acts' }, el('button', { class: 'btn', onclick: closeModal }, 'Close')),
  ], { fit: true, live: () => openAdmin(true), silent });
  const body = document.querySelector<HTMLElement>('#modal .scrollbody');
  if (body && keepScroll) body.scrollTop = keepScroll;
  if (refocus) { const q = document.getElementById(ae!.id) as HTMLInputElement | null; q?.focus(); q?.setSelectionRange(refocus[0], refocus[1]); }
}

// Private details and recent sales feed the stats strip and the CSV export; loaded once per opening of the dialog.
let privAll: Record<string, PrivateInfo> | null = null;
let salesSlips: Slip[] | null = null;
const selected = new Set<string>(); // bulk selection survives live refreshes

const peso = (n: number) => money(Math.round(n));
function statsStrip(): HTMLElement {
  const box = el('div', { class: 'stats' });
  const paint = () => {
    const all = state.listings, sale = all.filter((l) => l.status === 'active'), held = all.filter((l) => l.status === 'reserved'), sold = all.filter((l) => l.status === 'sold');
    const unsold = [...sale, ...held];
    const withCost = privAll ? unsold.filter((l) => privAll![l.id]?.cost != null) : [];
    const margin = withCost.reduce((s, l) => s + (l.price - privAll![l.id].cost!), 0);
    const recent = (salesSlips ?? []).filter((s) => s.soldAt > Date.now() - 30 * 86400000);
    const tile = (label: string, value: string, sub?: string) => el('div', { class: 'stat' }, el('small', {}, label), el('b', {}, value), sub ? el('small', { class: 'sub2' }, sub) : null);
    box.textContent = '';
    const tiles: (HTMLElement | null)[] = [
      tile('For sale', String(sale.length), peso(sale.reduce((s, l) => s + l.price, 0)) + ' on the board'),
      tile('On hold', String(held.length), held.length ? peso(held.reduce((s, l) => s + l.price, 0)) : 'none'),
      tile('Sold', String(sold.length), 'still listed here'),
      state.isOwner ? tile('Potential margin', privAll ? peso(margin) : '…', privAll ? `${withCost.length} phone${withCost.length === 1 ? '' : 's'} with a cost` : undefined) : null,
      tile('Sales, 30 days', salesSlips ? String(recent.length) : '…', salesSlips ? peso(recent.reduce((s, x) => s + (x.price ?? 0), 0)) + ' (with passes)' : undefined)];
    box.append(...tiles.filter((x): x is HTMLElement => !!x));
  };
  paint();
  if (!privAll) void backend.privateAll().then((p) => { privAll = p; paint(); }).catch(() => { privAll = {}; paint(); });
  if (!salesSlips) void backend.slips().then((s) => { salesSlips = s; paint(); }).catch(() => { salesSlips = []; paint(); });
  return box;
}

function stockTab() {
  const cmp: Record<StockSort, (a: Listing, b: Listing) => number> = {
    new: (a, b) => b.createdAt - a.createdAt, old: (a, b) => a.createdAt - b.createdAt,
    high: (a, b) => b.price - a.price, low: (a, b) => a.price - b.price,
    name: (a, b) => (a.brand + a.model).localeCompare(b.brand + b.model) || b.createdAt - a.createdAt,
  };
  const all = state.listings.slice().sort(cmp[stockSort]);
  for (const id of selected) if (!all.some((l) => l.id === id)) selected.delete(id);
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
  const rowsVisible = () => [...document.querySelectorAll<HTMLElement>('#modal .pgrid .prow')].filter((r) => r.style.display !== 'none');
  const applyQ = () => {
    const words = stockQ.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    document.querySelectorAll<HTMLElement>('#modal .pgrid .prow').forEach((r) => { const ok = words.every((w) => (r.dataset.t || '').includes(w)); r.style.display = ok ? '' : 'none'; if (ok) n++; });
    none.style.display = words.length && !n ? '' : 'none';
    syncBar();
  };
  q.oninput = () => { stockQ = q.value; applyQ(); };

  // ----- bulk actions -----
  const bar = el('div', { class: 'bulkbar', style: 'display:none' });
  const allBox = el('input', { type: 'checkbox', 'aria-label': 'Select all shown phones' }) as HTMLInputElement;
  allBox.onchange = () => { rowsVisible().forEach((r) => { if (allBox.checked) selected.add(r.dataset.id!); else selected.delete(r.dataset.id!); (r.querySelector('input.sel') as HTMLInputElement).checked = allBox.checked; }); syncBar(); };
  const bulk = (label: string, fn: (l: Listing) => Promise<void>, done: string) => el('button', { class: 'btn sec sm', onclick: async () => {
    const ls = [...selected].map((id) => state.listings.find((x) => x.id === id)).filter((x): x is Listing => !!x);
    for (const l of ls) await fn(l);
    selected.clear(); toast(`${ls.length} phone${ls.length === 1 ? '' : 's'} ${done}.`); openAdmin(true);
  } }, label);
  function syncBar() {
    const n = selected.size;
    bar.style.display = n ? '' : 'none';
    bar.textContent = '';
    const items: (HTMLElement | null)[] = [el('b', {}, `${n} selected`),
      bulk('Put on hold', (l) => backend.save({ ...l, status: 'reserved', holdUntil: holdUntil(getHoldHours()) }), 'put on hold'),
      el('button', { class: 'btn sec sm', onclick: () => openLabels([...selected].map((id) => state.listings.find((x) => x.id === id)).filter((x): x is Listing => !!x)) }, 'Print labels'),
      bulk('Release hold', (l) => backend.save({ ...l, status: 'active' }), 'back on sale'),
      bulk('Mark sold (no pass)', (l) => backend.save({ ...l, status: 'sold', soldAt: Date.now() }), 'marked sold'),
      !state.isOwner ? null : confirmBtn('Remove', 'danger', async () => { const ls = [...selected].map((id) => state.listings.find((x) => x.id === id)).filter((x): x is Listing => !!x); for (const l of ls) await backend.remove(l); selected.clear(); toast(`${ls.length} removed.`, { label: 'Undo', run: async () => { for (const l of ls) await backend.restore(l); } }); openAdmin(true); }),
      el('button', { class: 'linkbtn', onclick: () => { selected.clear(); openAdmin(true); } }, 'Clear')];
    if (n) bar.append(...items.filter((x): x is HTMLElement => !!x));
    const vis = rowsVisible();
    allBox.checked = vis.length > 0 && vis.every((r) => selected.has(r.dataset.id!));
  }

  const row = (l: Listing) => {
    const cb = el('input', { type: 'checkbox', class: 'sel', 'aria-label': 'Select ' + l.brand + ' ' + l.model }) as HTMLInputElement;
    cb.checked = selected.has(l.id);
    cb.onclick = (e) => e.stopPropagation();
    cb.onchange = () => { if (cb.checked) selected.add(l.id); else selected.delete(l.id); syncBar(); };
    return el('div', { class: 'prow', 'data-id': l.id, 'data-t': [l.brand, l.model, l.storage, l.color, l.condition, l.status === 'sold' ? 'sold' : l.status === 'reserved' ? 'reserved' : '', l.sample ? 'sample' : '', String(l.price)].join(' ').toLowerCase(), onclick: () => openDetail(l.id) },
      cb,
      el('div', { class: 'm' }, el('b', {}, l.brand + ' ' + l.model + ' · ' + l.storage), el('small', {}, money(l.price) + ' · ' + ago(l.createdAt) + (l.status === 'sold' ? ' · sold' : l.status === 'reserved' ? ' · reserved' + (l.holdUntil ? ' (' + holdLeft(l.holdUntil) + ')' : '') : '') + (l.sample ? ' · sample' : ''))),
      el('div', { class: 'a' },
        el('button', { class: 'btn sec sm', onclick: (e: Event) => { e.stopPropagation(); openSell(l); } }, 'Edit'),
        l.status === 'sold'
          ? el('button', { class: 'btn sec sm', onclick: async (e: Event) => { e.stopPropagation(); await backend.save({ ...l, status: 'active', createdAt: Date.now() }); toast('Back on sale'); } }, 'Relist')
          : el('button', { class: 'btn sec sm', onclick: (e: Event) => { e.stopPropagation(); openSale(l); } }, 'Sold')));
  };
  const exportBtn = el('button', { class: 'btn ghost sm', style: 'white-space:nowrap', onclick: async () => {
    exportBtn.disabled = true;
    try { downloadText(`tech-terminal-stock-${new Date().toISOString().slice(0, 10)}.csv`, stockCsv(state.listings, privAll ?? await backend.privateAll())); toast('Stock exported.'); }
    catch (e) { toast((e as Error).message); }
    exportBtn.disabled = false;
  } }, 'Export CSV');
  queueMicrotask(applyQ);
  return el('div', { class: 'fitbox' },
    statsStrip(),
    el('div', { class: 'stoolbar' }, el('label', { class: 'selall', title: 'Select all shown' }, allBox), el('div', { class: 'sq' }, q), el('div', {}, sel), el('div', {}, sortSel), state.isOwner ? exportBtn : null,
      el('button', { class: 'btn sm', style: 'white-space:nowrap', onclick: () => openSell() }, icon('plus', 16), 'Add a phone')),
    bar,
    el('div', { class: 'scrollbody' },
    none,
    shown.length ? el('div', { class: 'pgrid' }, shown.map(row)) : el('div', { class: 'empty-s' }, all.length ? 'Nothing here.' : 'No phones yet. Tap “Add a phone” to put the first one on the board.'),
    samples.length && state.isOwner ? el('div', { class: 'note', style: 'margin-top:14px' }, `${samples.length} sample phone${samples.length > 1 ? 's are' : ' is'} still in the stock (placeholders, not real phones). `,
      confirmBtn('Remove all samples', 'ghost', async () => { for (const l of samples) await backend.remove(l); toast('Sample phones removed.', { label: 'Undo', run: async () => { for (const l of samples) await backend.restore(l); } }); openAdmin(true); })) : null));
}

// A late answer must not reopen a dialog the person already closed, nor start the same load twice.
const stillHere = (t: Tab) => tab === t && isModalOpen() && !!document.querySelector('#modal .tabs');
let loadingSlips = false;
async function loadSlips() {
  if (loadingSlips) return;
  loadingSlips = true;
  try { [slips, claimN] = await Promise.all([backend.slips(), backend.claimCounts().catch(() => ({}))]); } catch (e) { toast((e as Error).message); slips = []; }
  loadingSlips = false;
  if (stillHere('passes')) openAdmin(true);
}

let salesPeriod: Period = 'week';
async function loadSales() {
  if (loadingSlips) return;
  loadingSlips = true;
  try { [slips, privAll] = await Promise.all([backend.slips(), privAll ?? backend.privateAll()]); } catch (e) { toast((e as Error).message); slips = []; privAll ??= {}; }
  loadingSlips = false;
  if (stillHere('sales')) openAdmin(true);
}

function salesTab() {
  if (!slips || !privAll) { void loadSales(); return el('div', { class: 'fitbox' }, el('div', { class: 'empty-s' }, 'Loading the sales…')); }
  const sold = slips, priv = privAll;
  const buckets = bucketSales(sold, (s) => (s.listingId ? priv[s.listingId]?.cost : undefined), salesPeriod, Date.now(), 12);
  const t = totalsOf(buckets);
  const sel = el('select', { 'aria-label': 'Group sales by', style: 'width:auto' }, [['week', 'By week (last 12)'], ['month', 'By month (last 12)']].map(([v, l]) => el('option', { value: v }, l)));
  sel.value = salesPeriod;
  sel.onchange = () => { salesPeriod = sel.value as Period; openAdmin(true); };
  const tile = (label: string, value: string, sub?: string) => el('div', { class: 'stat' }, el('small', {}, label), el('b', {}, value), sub ? el('small', { class: 'sub2' }, sub) : null);
  // chart: one bar per period for the revenue; the margin is drawn inside it in orange. The table below carries the same numbers.
  const W = 640, H = 170, pad = 26, bw = (W - pad) / buckets.length, top = Math.max(1, ...buckets.map((b) => b.revenue));
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H + 22}`); svg.setAttribute('class', 'salesChart'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Revenue per ${salesPeriod}: ${peso(t.revenue)} from ${t.count} sales. The same numbers are in the table below.`);
  const rect = (x: number, y: number, w: number, h: number, fill: string) => { const r = document.createElementNS(ns, 'rect'); r.setAttribute('x', String(x)); r.setAttribute('y', String(y)); r.setAttribute('width', String(w)); r.setAttribute('height', String(Math.max(0, h))); r.setAttribute('fill', fill); svg.append(r); };
  buckets.forEach((b, i) => {
    const x = pad + i * bw + 4, w = bw - 8, h = (b.revenue / top) * (H - 10);
    rect(x, H - h, w, h, '#003152');
    if (state.isOwner && b.margin > 0) rect(x, H - Math.min(h, (b.margin / top) * (H - 10)), w, Math.min(h, (b.margin / top) * (H - 10)), '#FF9505');
    if (i % (buckets.length > 8 ? 2 : 1) === 0) { const tx = document.createElementNS(ns, 'text'); tx.setAttribute('x', String(x + w / 2)); tx.setAttribute('y', String(H + 15)); tx.setAttribute('text-anchor', 'middle'); tx.setAttribute('font-size', '11'); tx.setAttribute('fill', '#336699'); tx.textContent = b.label; svg.append(tx); }
  });
  rect(pad, H, W - pad, 1, '#336699');
  const rows = buckets.slice().reverse().map((b) => el('tr', {}, el('td', {}, b.label), el('td', { class: 'num' }, String(b.count)), el('td', { class: 'num' }, peso(b.revenue)), state.isOwner ? el('td', { class: 'num' }, b.costed ? peso(b.margin) : '–') : null));
  const best = topModels(sold, buckets[0].start);
  return el('div', { class: 'fitbox' }, el('div', { class: 'scrollbody' },
    el('div', { class: 'sec-h' }, 'Sales report'),
    el('div', { class: 'acts', style: 'justify-content:space-between;margin:0 0 8px' }, sel,
      !state.isOwner ? null : el('button', { class: 'btn ghost sm', onclick: () => downloadText(`tech-terminal-sales-${salesPeriod}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv([REPORT_HEADER, ...reportRows(buckets)])) }, 'Export CSV')),
    el('div', { class: 'stats' }, tile('Sales', String(t.count), 'in this time'), tile('Revenue', peso(t.revenue)), state.isOwner ? tile('Margin', t.costed ? peso(t.margin) : '–', t.costed ? `${t.costed} of ${t.count} sales have a cost price` : 'add cost prices to see it') : null),
    t.count ? el('div', {}, svg, el('div', { class: 'hint' }, state.isOwner ? 'Navy: revenue. Orange: margin.' : 'Bars show revenue.')) : el('div', { class: 'empty-s' }, 'No sales yet in this time. Selling a phone with the Sold button adds it here.'),
    best.length ? el('div', { class: 'hint', style: 'margin:8px 0' }, 'Best sellers: ' + best.map((x) => `${x.name} (${x.count})`).join(', ')) : null,
    el('table', { class: 'rtable' }, el('thead', {}, el('tr', {}, ['Starts', 'Sales', 'Revenue', ...(state.isOwner ? ['Margin'] : [])].map((h, i) => el('th', { class: i ? 'num' : '', scope: 'col' }, h)))), el('tbody', {}, rows)),
    el('div', { class: 'hint', style: 'margin-top:8px' }, 'Only sales with a warranty pass are counted.' + (state.isOwner ? ' Margin uses the cost price you saved on each phone.' : ''))));
}

function passesTab() {
  if (!slips) { void loadSlips(); return el('div', { class: 'fitbox' }, el('div', { class: 'empty-s' }, 'Loading the passes…')); }
  const all = slips;
  const back = () => { tab = 'passes'; slips = null; openAdmin(true); };
  const day = 86400000;
  const box = el('input', { id: 'passQ', type: 'search', placeholder: 'Scan or type a pass number, buyer, phone or IMEI', 'aria-label': 'Find or verify a pass', autocomplete: 'off', value: passQ });
  const verdict = el('div', { 'aria-live': 'polite' });
  const list = el('div', { class: 'pgrid' });
  const row = (s: Slip) => el('div', { class: 'prow', onclick: () => openPass(s, back) },
    el('div', { class: 'm' }, el('b', {}, s.name + ' · ' + s.brand + ' ' + s.model),
      el('small', {}, s.code + ' · ' + (s.voidedAt ? 'void · ' : '') + (s.expiresAt < Date.now() ? 'expired ' : 'until ') + passDate(s.expiresAt) + (claimN[s.id] ? ' · ' + claimN[s.id] + ' claim' + (claimN[s.id] > 1 ? 's' : '') : '') + (s.emailedAt ? ' · emailed' : s.email ? ' · not emailed' : ''))),
    el('span', { class: 'tag ' + (passState(s) === 'valid' ? 'good' : 'warn') }, s.voidedAt ? 'Void' : s.expiresAt < Date.now() ? 'Expired' : 'Valid'));
  const matches = () => all.filter((s) => slipMatches(s, passQ));
  const draw = () => {
    const f = matches();
    list.replaceChildren(...(f.length ? f.map(row) : [el('div', { class: 'empty-s', style: 'grid-column:1/-1' }, all.length ? 'No pass matches that.' : 'No passes yet. Selling a phone (the Sold button) issues one for the buyer.')]));
    verdict.textContent = '';
    if (isFullCode(passQ)) {
      const s = f[0];
      if (!s) verdict.append(el('div', { class: 'verdict bad' }, el('b', {}, 'Not found. '), 'No pass with the number ' + normalizeCode(passQ) + '. Check it was read correctly.'));
      else {
        const left = Math.ceil((s.expiresAt - Date.now()) / day), ok = left > 0 && !s.voidedAt;
        verdict.append(el('div', { class: 'verdict ' + (ok ? 'good' : 'bad') },
          el('div', {}, el('b', {}, s.voidedAt ? 'VOID pass' : ok ? 'Valid pass' : 'Expired pass'), ` · ${s.code}`),
          s.voidedAt ? el('div', {}, `Voided on ${passDate(s.voidedAt)}${s.voidedBy ? ' by ' + s.voidedBy : ''}. This sale was cancelled or returned: do not give warranty service.`) : null,
          el('div', {}, `${s.name} bought the ${s.brand} ${s.model}${s.storage ? ' ' + s.storage : ''}${s.imei ? ' (IMEI ' + s.imei + ')' : ''}`),
          s.voidedAt ? null : el('div', {}, ok ? `Covered until ${passDate(s.expiresAt)} (${left} day${left === 1 ? '' : 's'} left, ${s.label})` : `Cover ended on ${passDate(s.expiresAt)} (${s.label})`),
          claimN[s.id] ? el('div', {}, `${claimN[s.id]} claim${claimN[s.id] > 1 ? 's' : ''} logged so far`) : null,
          el('button', { class: 'btn sm', style: 'margin-top:8px', onclick: () => openPass(s, back) }, 'Open the pass')));
      }
    }
  };
  box.addEventListener('input', () => { passQ = box.value; draw(); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const f = matches(); if (f.length === 1) openPass(f[0], back); } });
  draw();
  return el('div', { class: 'fitbox' }, el('div', { class: 'scrollbody' },
    el('div', { class: 'sec-h' }, 'Warranty passes'),
    box, verdict, list));
}

/** Phones the team removed: restorable for 30 days, then deleted for good. */
function removedTab() {
  const left = (l: Listing) => Math.max(0, Math.ceil((REMOVED_KEEP_MS - (Date.now() - (l.removedAt ?? 0))) / 86400000));
  return el('div', { class: 'fitbox' }, el('div', { class: 'scrollbody' },
    el('div', { class: 'sec-h' }, 'Recently removed'),
    el('p', { class: 'hint', style: 'margin:0 0 10px' }, 'Customers cannot see these. Restore one to put it back on the board exactly as it was; after 30 days it is deleted for good.'),
    state.removed.length ? el('div', { class: 'pgrid' }, state.removed.map((l) => el('div', { class: 'prow', style: 'cursor:default' },
      el('div', { class: 'm' }, el('b', {}, l.brand + ' ' + l.model + ' · ' + l.storage), el('small', {}, money(l.price) + ' · removed ' + ago(l.removedAt ?? Date.now()) + ' · ' + left(l) + ' day' + (left(l) === 1 ? '' : 's') + ' left')),
      el('div', { style: 'display:flex;gap:6px;flex:none' },
        el('button', { class: 'btn sm', onclick: async () => { await backend.restore(l); toast('Restored. It is back on the board.'); } }, 'Restore'),
        confirmBtn('Delete', 'danger', async () => { await backend.purgeRemoved([l.id]); toast('Deleted for good.'); }))))) : el('div', { class: 'empty-s' }, 'Nothing removed. When you remove a phone it waits here, so a slip of the finger is never the end of it.')));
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
  const role = el('select', { 'aria-label': 'Role', style: 'width:auto' }, el('option', { value: 'staff' }, 'Staff'), el('option', { value: 'owner' }, 'Owner')) as HTMLSelectElement;
  const err = el('div', { class: 'err' });
  const change = async (m: TeamMember, owner: boolean) => {
    try { await backend.setAdmin(m.email, true, owner); team = await backend.team(); toast(owner ? 'Now an owner.' : 'Now staff.'); openAdmin(true); } catch (e) { toast((e as Error).message); }
  };
  const add = el('button', {
    class: 'btn sm', style: 'white-space:nowrap;flex:none',
    onclick: async () => {
      if (!email.value.trim()) { err.textContent = 'Enter their email.'; return; }
      add.disabled = true;
      try { await backend.setAdmin(email.value, true, role.value === 'owner'); team = await backend.team(); toast('Added to the team.'); openAdmin(true); }
      catch (e) { err.textContent = (e as Error).message; add.disabled = false; }
    },
  }, 'Add to the team');
  return el('div', { class: 'fitbox' }, el('div', { class: 'scrollbody' },
    el('div', { class: 'sec-h' }, 'Who can manage the store'),
    el('div', { class: 'pgrid' }, team.map((m) => {
      const me = m.email.startsWith('you') || m.id === state.myId;
      return el('div', { class: 'prow', style: 'cursor:default' },
        el('div', { class: 'm' }, el('b', {}, m.name || m.email), el('small', {}, (m.name ? m.email + ' · ' : 'No profile yet · ') + (m.role === 'owner' ? 'Owner' : 'Staff') + (m.twoStep === undefined ? '' : m.twoStep ? ' · two-step on' : ' · two-step off'))),
        me ? el('small', { style: 'color:var(--mut)' }, 'You')
          : el('div', { class: 'a' },
            m.twoStep ? confirmBtn('Reset two-step', 'ghost', async () => { try { await backend.resetMfa(m.email); team = await backend.team(); toast('Two-step sign-in was reset. They can turn it on again.'); openAdmin(true); } catch (e) { toast((e as Error).message); } }) : null,
            el('button', { class: 'btn sec sm', onclick: () => { void change(m, m.role !== 'owner'); } }, m.role === 'owner' ? 'Make staff' : 'Make owner'),
            confirmBtn('Remove', 'ghost', async () => { try { await backend.setAdmin(m.email, false); team = await backend.team(); toast('Removed from the team.'); openAdmin(true); } catch (e) { toast((e as Error).message); } })));
    })),
    el('div', { class: 'sec-h' }, 'Add a teammate'),
    el('p', { class: 'sub' }, 'They need to have signed in to the store once. If a teammate loses the phone with their authenticator app, use “Reset two-step” next to their name; if you lose yours, use a recovery code (or ask another owner). Staff can manage stock, answer customers and sell phones. They cannot remove phones, see cost prices or margin, export the stock, or change the team. Owners can do everything.'),
    el('div', { style: 'display:flex;gap:8px' }, email, role, add), err,
    state.mode === 'local' ? el('div', { class: 'note', style: 'margin-top:14px' }, 'Demo: see what a staff member sees. ', el('button', { class: 'btn ghost sm', onclick: () => { setDemoRole('staff'); } }, 'Try the staff view')) : null));
}
