// The split-flap departure board: tiles, the two platforms, the brand gate, filters-as-chips and the cycle timer.
import { toQuery } from './urlstate';
import { BRANDS } from './catalog';
import { state, gate, F0, active, live, CYCLE_MS } from './state';
import type { Filters, Listing } from './types';
import { $, el, hhmm, money, num, toast } from './util';
import { icon } from './icons';
import { isModalOpen } from './modal';
import { backend } from './backend';
import { openDetail } from './views/detail';
import { requireUser } from './chrome';
import { SORTS, describeSearch, filterLabels, filtersActive as filtersActiveOf, passes, sortListings } from './filter';

// ---------- flip tiles ----------
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const REDUCE = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
// Rows per platform: a tall board on desktop, a little shorter once the two platforms stack on a phone.
const narrow = window.matchMedia?.('(max-width: 900px)');
const ROWS = () => (narrow?.matches ? 8 : 10);
const W = [4, 18, 5, 7]; // tile widths of the year / model / size / price columns

interface Tile extends HTMLDivElement { _c: string; _t: string; _h?: number }
interface Group extends HTMLDivElement { _tiles: Tile[] }
interface BoardRow extends HTMLDivElement { _id: string | null; _g: Group[] }
interface PanelUI { title: Group; clock: Group; rows: BoardRow[]; foot: HTMLElement; bar: HTMLElement }
const panels: PanelUI[] = [];

function mkTile(): Tile {
  const t = document.createElement('div') as Tile;
  t.className = 'tile';
  t.innerHTML = '<div class="u"><i> </i></div><div class="l"><i> </i></div><div class="fu"><i> </i></div><div class="fl"><i> </i></div>';
  t._c = ' ';
  t._t = ' ';
  return t;
}
const face = (t: Tile, k: number) => (t.children[k] as HTMLElement).firstChild as Text | HTMLElement;
const setFace = (t: Tile, k: number, c: string) => { face(t, k).textContent = c; };
function paint(t: Tile, c: string) { setFace(t, 0, c); setFace(t, 1, c); }
const stopAnims = (t: Tile) => { for (const a of t.getAnimations({ subtree: true })) a.cancel(); };

function flipTile(t: Tile, target: string, delay: number) {
  if (t._t === target) return;
  t._t = target;
  clearTimeout(t._h);
  stopAnims(t);
  paint(t, t._c);
  if (REDUCE) { t._c = target; paint(t, target); return; }
  const seq: string[] = [];
  let ix = ALPHA.indexOf(t._c);
  for (let i = 0; i < 4; i++) { ix = (ix + 1) % ALPHA.length; seq.push(ALPHA[ix]); }
  seq.push(target);
  const step = (k: number) => {
    const next = seq[k], old = t._c, c = t.children as HTMLCollectionOf<HTMLElement>;
    setFace(t, 0, next); setFace(t, 2, old); setFace(t, 3, next);
    c[2].animate([{ transform: 'rotateX(0deg)', filter: 'brightness(1)' }, { transform: 'rotateX(-90deg)', filter: 'brightness(.45)' }], { duration: 85, easing: 'ease-in', fill: 'forwards' });
    t._h = window.setTimeout(() => {
      c[3].animate([{ transform: 'rotateX(90deg)', filter: 'brightness(.45)' }, { transform: 'rotateX(0deg)', filter: 'brightness(1)' }], { duration: 85, easing: 'ease-out', fill: 'forwards' });
      t._h = window.setTimeout(() => { t._c = next; paint(t, next); stopAnims(t); if (k + 1 < seq.length) step(k + 1); }, 85);
    }, 85);
  };
  t._h = window.setTimeout(() => step(0), delay);
}

function mkGroup(n: number, cls?: string): Group {
  const g = el('div', { class: 'grp ' + (cls || '') }) as Group;
  g._tiles = [];
  for (let i = 0; i < n; i++) { const t = mkTile(); g._tiles.push(t); g.append(t); }
  return g;
}
function setGroup(g: Group, str: string | number, delay: number, right?: boolean) {
  const n = g._tiles.length;
  let s = String(str).toUpperCase().slice(0, n);
  s = right ? s.padStart(n) : s.padEnd(n);
  g._tiles.forEach((t, i) => flipTile(t, s[i], delay + i * 14));
}

function buildBoard() {
  for (let i = 0; i < 2; i++) {
    const p = $('p' + i);
    p.textContent = '';
    const pin = el('div', { class: 'pin' });
    const title = mkGroup(18), clock = mkGroup(5, 'amber');
    const cols = el('div', { class: 'cols' }, ['Year', 'Model', 'Size', 'PHP'].map((x, k) => el('span', { style: 'width:calc(var(--tw)*' + W[k] + ')' + (k === 3 ? ';text-align:right' : '') }, x)));
    const rows: BoardRow[] = [], wrap = el('div', { class: 'rows' });
    for (let k = 0; k < ROWS(); k++) {
      const r = el('div', { class: 'r empty', onclick: () => { if (r._id) openDetail(r._id); } }) as BoardRow;
      r._id = null;
      r._g = W.map((n) => mkGroup(n));
      r.append(...r._g);
      rows.push(r);
      wrap.append(r);
    }
    const foot = el('div', { class: 'foot' });
    const bar = el('i');
    pin.append(el('div', { class: 'ph' }, title, clock), cols, wrap, foot);
    p.append(el('div', { class: 'pprog' }, bar), pin);
    panels.push({ title, clock, rows, foot, bar });
  }
}

// ---------- what to show ----------
export const cycleBrands = () => {
  const b = BRANDS.filter((x) => active().some((l) => l.brand === x));
  return b.length ? b : ['Apple', 'Samsung'];
};
export const rowsOf = (b: string | null) => sortListings(active().filter((l) => l.brand === b), gate.f.sort);
const countOf = (b: string | null) => active().filter((l) => l.brand === b).length;
const newestStamp = (ls: Listing[]) => ls.reduce((m, l) => Math.max(m, l.createdAt), 0) || undefined;

export const filtersActive = () => filtersActiveOf(gate.f);
export const searchMode = () => !!gate.q || filtersActive() > 0;

export const matches = () => sortListings(active().filter((l) => passes(l, gate.q, gate.f)), gate.f.sort);

/** The one brand both platforms share, or null. That is a single held brand, or a board that only has one brand. */
function oneBrand(): string | null {
  if (searchMode()) return null;
  if (gate.pins.length === 1) return gate.pins[0];
  return !gate.pins.length && cycleBrands().length === 1 ? cycleBrands()[0] : null;
}
const single = () => oneBrand() !== null;
const nPages = (i: number) => Math.max(1, Math.ceil(countOf(gate.pn[i].brand) / (single() ? 2 * ROWS() : ROWS())));

function nextBrand(i: number) {
  const order = cycleBrands(), other = gate.pn[1 - i].brand, cur = gate.pn[i].brand, start = cur ? order.indexOf(cur) : -1;
  for (let k = 1; k <= order.length; k++) {
    const b = order[(start + k) % order.length];
    if (b !== other) return b;
  }
  return cur;
}

function syncPanels() {
  const order = cycleBrands(), now = Date.now(), one = oneBrand();
  if (one) {
    // one brand on both platforms: platform 1 shows the first half of each page, platform 2 the second half
    for (const P of gate.pn) if (P.brand !== one) { P.brand = one; P.page = 0; P.t0 = now; }
    return;
  }
  [0, 1].forEach((i) => {
    const P = gate.pn[i], pin = gate.pins[i], other = gate.pn[1 - i], otherPin = gate.pins[1 - i];
    if (pin) { if (P.brand !== pin) { P.brand = pin; P.page = 0; P.t0 = now; } return; }
    const bad = !P.brand || !order.includes(P.brand) || (order.length > 1 && (P.brand === other.brand || P.brand === otherPin));
    if (bad) {
      const cand = order.filter((b) => b !== other.brand && b !== otherPin);
      P.brand = cand[0] || order[0]; P.page = 0; P.t0 = now;
    }
  });
}

interface PanelView {
  brand: string; rows: Listing[]; stamp?: number; pg: number; pages: number; total: number;
  right: boolean; loading?: boolean; search?: boolean; pinned?: boolean;
}

function boardView(): PanelView[] {
  if (!state.loaded) {
    const mk = (): PanelView => ({ brand: 'Loading…', rows: [], pg: 1, pages: 1, total: 0, right: true, loading: true });
    return [mk(), mk()];
  }
  syncPanels();
  if (searchMode()) {
    const m = matches(), n = Math.max(1, Math.ceil(m.length / (2 * ROWS()))), pg = gate.sp % n, sl = m.slice(pg * 2 * ROWS(), (pg + 1) * 2 * ROWS()), h = Math.min(ROWS(), Math.ceil(sl.length / 2));
    const title = gate.q ? 'Search: ' + gate.q : 'Filtered';
    const mk = (rows: Listing[], right: boolean): PanelView => ({ search: true, brand: title, rows, right, stamp: newestStamp(sl), pg: pg + 1, pages: n, total: m.length });
    return [mk(sl.slice(0, h), false), mk(sl.slice(h), true)];
  }
  const sg = single();
  return [0, 1].map((i) => {
    const P = gate.pn[i], all = rowsOf(P.brand), pages = nPages(i), pg = (sg ? gate.pn[0].page : P.page) % pages, base = sg ? pg * 2 * ROWS() + (i ? ROWS() : 0) : pg * ROWS();
    return { brand: P.brand ?? '', rows: all.slice(base, base + ROWS()), stamp: newestStamp(all), pg: pg + 1, pages, total: all.length, right: sg && i === 1, pinned: sg ? gate.pins.length > 0 : !!gate.pins[i] };
  });
}

/** A phone just landed: toast it (or the saved search it matches) and bring its brand onto a platform. */
function announce(ids: string[]) {
  const l = state.listings.filter((x) => ids.includes(x.id) && live(x)).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!l) return;
  const hit = state.searches.find((s) => passes(l, s.q || '', s.f || F0()));
  toast(hit ? 'Saved search “' + hit.name + '”: ' + l.brand + ' ' + l.model + ' ' + money(l.price) : 'NEW · ' + l.brand + ' ' + l.model + ' ' + l.storage + ' – ' + money(l.price));
  if (searchMode()) return;
  syncPanels();
  const one = oneBrand();
  if (one) { // both platforms share one brand: a new phone of that brand sends them back to page one
    if (l.brand === one) { gate.pn[0].page = 0; gate.pn[0].t0 = Date.now(); gate.pn[0].hold = Date.now() + 12000; }
    return;
  }
  let i = gate.pn.findIndex((p) => p.brand === l.brand);
  if (i < 0) {
    const free = [0, 1].filter((k) => !gate.pins[k]);
    if (!free.length) return;
    i = free.sort((a, b) => gate.pn[a].t0 - gate.pn[b].t0)[0];
    gate.pn[i].brand = l.brand;
  }
  gate.pn[i].page = 0; gate.pn[i].t0 = Date.now(); gate.pn[i].hold = Date.now() + 12000;
}

// crossing the phone breakpoint changes the row count: rebuild the tiles
narrow?.addEventListener?.('change', () => { if (panels.length) { panels.length = 0; renderBoard(); } });

export function renderBoard() {
  if (!panels.length) buildBoard();
  const fresh = new Set<string>(), cur = new Set(state.listings.map((l) => l.id));
  if (state.loaded && state.seen) for (const id of cur) if (!state.prevIds.has(id)) fresh.add(id);
  if (state.loaded) state.seen = true;
  state.prevIds = cur;
  if (fresh.size) announce([...fresh]);
  boardView().forEach((pn, i) => {
    const P = panels[i];
    setGroup(P.title, pn.brand, 0);
    setGroup(P.clock, hhmm(pn.stamp ? new Date(pn.stamp) : new Date()), 0, true);
    for (let k = 0; k < ROWS(); k++) {
      const l = pn.rows[k], r = P.rows[k], d = 120 + k * 70;
      r._id = l ? l.id : null;
      r.classList.toggle('empty', !l);
      r.classList.toggle('hold', l?.status === 'reserved');
      r.classList.toggle('drop', !!l && !!l.prevPrice && l.prevPrice > l.price); // price lowered: the price glows green
      r.classList.toggle('new', !!l && Date.now() - l.createdAt < 24 * 3600 * 1000); // added in the last day: the year glows amber
      if (l) {
        r.title = 'Grade ' + l.condition + ' · tap for details';
        r.tabIndex = 0;
        r.setAttribute('role', 'button');
        r.setAttribute('aria-label', l.brand + ' ' + l.model + ' ' + l.storage + ', ' + money(l.price));
        setGroup(r._g[0], l.year, d); setGroup(r._g[1], l.model, d); setGroup(r._g[2], l.storage.replace(/\s/g, ''), d);
        setGroup(r._g[3], num(l.price), d, true);
      } else {
        r.removeAttribute('title'); r.removeAttribute('tabindex'); r.removeAttribute('role'); r.removeAttribute('aria-label');
        const msg = k === 0 && !pn.right && !pn.loading && !pn.rows.length ? (pn.search ? 'No matches' : 'No phones yet') : '';
        setGroup(r._g[0], '', d); setGroup(r._g[1], msg, d); setGroup(r._g[2], '', d); setGroup(r._g[3], '', d, true);
      }
    }
    P.foot.textContent = pn.loading ? '' : (pn.search ? pn.total + ' match' + (pn.total === 1 ? '' : 'es') : pn.total + ' listed') + (pn.pages > 1 ? ' · page ' + pn.pg + ' of ' + pn.pages : '') + (pn.pinned ? ' · held' : '');
  });
  renderGate();
  if (state.loaded) syncUrl();
}

/** Keep the address bar in step with the search (without adding history entries or dropping the #phone= part). */
function syncUrl() {
  const q = toQuery(gate.q, gate.f);
  if (q === location.search) return;
  history.replaceState(history.state, '', location.pathname + q + location.hash);
}

// ---------- search / filter chips ----------
export function clearSearch() {
  gate.q = ''; gate.sp = 0; gate.f = { ...F0(), sort: gate.f.sort }; // the sort order is a view preference, not part of a search
  $<HTMLInputElement>('q').value = '';
}

export function saveCurrentSearch() {
  requireUser(() => {
    const name = describeSearch(gate.q, gate.f);
    if (state.searches.some((s) => s.name === name)) return toast('You already saved this search.');
    if (state.searches.length >= 10) return toast('You can keep up to 10 saved searches.');
    state.searches.push({ id: crypto.randomUUID(), name, q: gate.q, f: JSON.parse(JSON.stringify(gate.f)) as Filters, ts: Date.now() });
    void backend.saveSearches(state.searches).catch(() => toast('Could not save that search.'));
    toast('Saved. You\u2019ll get an alert here when a new match is posted while the page is open.');
  });
}

function renderGate() {
  const g = $('gate');
  g.textContent = '';
  const shown = searchMode() ? [] : gate.pn.map((p) => p.brand);
  g.append(el('button', { class: 'chip' + (gate.pins.length || searchMode() ? '' : ' on'), onclick: () => { gate.pins = []; clearSearch(); renderBoard(); } }, icon('refresh', 15), 'Auto'));
  BRANDS.forEach((b) => {
    const n = active().filter((l) => l.brand === b).length, pinned = gate.pins.indexOf(b);
    g.append(el('button', {
      class: 'chip' + (pinned >= 0 ? ' on' : (shown.includes(b) ? ' live' : '')),
      title: pinned >= 0 ? 'Held on Platform ' + (pinned + 1) + ' – tap to release' : 'Hold this brand on the board',
      onclick: () => {
        clearSearch();
        if (pinned >= 0) gate.pins.splice(pinned, 1); else { gate.pins.push(b); if (gate.pins.length > 2) gate.pins.shift(); }
        renderBoard();
      },
    }, b, el('small', {}, String(n))));
  });
  const ss = $<HTMLSelectElement>('sortSel');
  if (!ss.options.length) {
    SORTS.forEach(([v, l]) => ss.append(el('option', { value: v }, l)));
    ss.onchange = () => {
      gate.f.sort = ss.value as Filters['sort']; gate.sp = 0;
      for (const p of gate.pn) { p.page = 0; p.t0 = Date.now(); }
      renderBoard();
    };
  }
  ss.value = gate.f.sort;
  ss.parentElement!.classList.toggle('on', gate.f.sort !== 'new');
  const n = filtersActive(), fb = $('fBtn');
  fb.textContent = '';
  fb.append(icon('sliders', 17), 'Filters');
  if (n) fb.append(el('b', {}, String(n)));
  fb.className = 'ctl' + (n ? ' on' : '');
  const fc = $('fchips');
  fc.textContent = '';
  filterLabels(gate.f).forEach(([t, fn]) => fc.append(el('button', { class: 'fchip', title: 'Remove filter', onclick: () => { fn(); gate.sp = 0; renderBoard(); } }, t)));
  if (searchMode()) fc.append(el('button', { class: 'fchip save', onclick: saveCurrentSearch }, icon('bookmark', 14), 'Save this search'));
  $('hint').textContent = searchMode()
    ? 'Showing matches from every brand – clear the search and filters or tap Auto to go back to cycling.'
    : gate.pins.length === 1 ? 'Holding ' + gate.pins[0] + ' on both platforms – they fill together, then page on to the next phones. Tap the brand again or Auto to release.'
    : gate.pins.length ? 'Holding ' + gate.pins.join(' & ') + ' – paging through all their posts. Tap a brand again or Auto to release.'
      : 'Each platform pages through all of one brand’s posts before handing off to the next. Tap a brand to hold it (up to two); hover the board to pause. Amber year = added today · green price = price drop · dim row = on hold.';
}

// ---------- cycle timer (called every 100 ms) ----------
export function tick() {
  if (!panels.length || !state.loaded) return;
  const now = Date.now();
  syncPanels();
  const shared = searchMode() || single();
  let changed = false;
  [0, 1].forEach((i) => {
    const P = gate.pn[i], bar = panels[i].bar;
    if (shared && i === 1) { bar.style.width = panels[0].bar.style.width; return; }
    let pages: number, can: boolean;
    if (searchMode()) { pages = Math.max(1, Math.ceil(matches().length / (2 * ROWS()))); can = pages > 1; }
    else { pages = nPages(i); can = pages > 1 || (!shared && !gate.pins[i] && nextBrand(i) !== P.brand); }
    if (!can) { P.t0 = now; bar.style.width = '0'; return; }
    if (gate.paused || now < P.hold || isModalOpen()) P.t0 += 100;
    const f = (now - P.t0) / CYCLE_MS;
    if (f >= 1) {
      P.t0 = now; changed = true; bar.style.width = '0';
      if (searchMode()) gate.sp = (gate.sp + 1) % pages;
      else if (shared) P.page = (P.page + 1) % pages;
      else if (P.page + 1 < pages) P.page++;
      else if (gate.pins[i]) P.page = 0;
      else { P.brand = nextBrand(i); P.page = 0; }
    } else bar.style.width = (f * 100) + '%';
  });
  if (changed) renderBoard();
}
