import { $, el, mount, type Kid } from './util';
import { icon } from './icons';

const back = $('back');
const modal = $('modal');
let lastFocus: HTMLElement | null = null;
let curLive: (() => void) | null = null;

interface ShowOpts { wide?: boolean; fit?: boolean; live?: () => void; silent?: boolean }

/** Name the open phone in the tab title (and in shared links' history); closing restores it. */
export const setModalTitle = (t: string) => { document.title = t + ' · ' + baseTitle; };
export const isModalOpen = () => back.classList.contains('show');

/** Open (or, with `silent`, quietly re-render) the dialog. `live` is re-run when shared data changes. */
export function show(kids: Kid[], opts: ShowOpts = {}) {
  const keep = !!opts.silent && isModalOpen();
  if (!keep) lastFocus = document.activeElement as HTMLElement | null;
  const sy = modal.scrollTop;
  modal.textContent = '';
  modal.className = 'modal' + (opts.wide ? ' wide' : '') + (opts.fit ? ' fit' : '');
  mount(modal, el('button', { class: 'mx', 'aria-label': 'Close', onclick: closeModal }, icon('x', 16)), kids);
  labelControls(modal);
  const h = modal.querySelector('h2');
  if (h) { h.id = h.id || 'dlgTitle'; back.setAttribute('aria-labelledby', h.id); }
  back.classList.add('show');
  curLive = opts.live || null;
  if (keep) modal.scrollTop = sy;
  else { modal.scrollTop = 0; back.scrollTop = 0; modal.focus({ preventScroll: true }); }
}

const baseTitle = document.title;
/** Keep Tab inside the open dialog (and the lightbox, which has its own buttons) instead of wandering onto the page behind it. */
export function trapTab(e: KeyboardEvent) {
  if (e.key !== 'Tab' || !isModalOpen()) return;
  const root = document.querySelector<HTMLElement>('.lb') ?? modal;
  const f = [...root.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null || x === document.activeElement);
  if (!f.length) { e.preventDefault(); return; }
  const first = f[0], last = f[f.length - 1], a = document.activeElement as HTMLElement | null;
  if (!root.contains(a) || a === modal) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
}

let fieldN = 0;
/** Tie each label to the control that follows it (they sit next to each other, not nested), so screen readers announce field names. */
function labelControls(root: HTMLElement) {
  root.querySelectorAll<HTMLLabelElement>('label').forEach((lb) => {
    if (lb.control || lb.htmlFor) return;
    const next = lb.nextElementSibling;
    const ctl = next && /^(INPUT|SELECT|TEXTAREA)$/.test(next.tagName) ? next : next?.querySelector('input,select,textarea');
    if (!ctl || ctl.getAttribute('aria-label') || (ctl as HTMLInputElement).type === 'file') return;
    if (!ctl.id) ctl.id = 'fld' + ++fieldN;
    lb.htmlFor = ctl.id;
  });
  // anything still unnamed falls back to its placeholder or title
  root.querySelectorAll<HTMLInputElement>('input:not([type=checkbox]):not([type=file]),select,textarea').forEach((c) => {
    if (c.labels?.length || c.getAttribute('aria-label')) return;
    const n = c.getAttribute('placeholder') || c.title;
    if (n) c.setAttribute('aria-label', n);
  });
}

export function closeModal() {
  if (location.hash.startsWith('#phone=')) history.replaceState(null, '', location.pathname + location.search); // a phone's link only lives while it is open
  if (baseTitle) document.title = baseTitle;
  back.classList.remove('show');
  curLive = null;
  if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
}

export const refreshModal = () => { if (curLive && isModalOpen()) curLive(); };
/** True while a live dialog is open (used to avoid painting photos into a dialog that has closed). */
export const hasLiveModal = () => !!curLive && isModalOpen();

back.addEventListener('mousedown', (e) => { if (e.target === back) closeModal(); });

/** A button that needs a second tap to confirm a destructive action. */
export function confirmBtn(label: string, cls: string, fn: () => Promise<void>) {
  const b = el('button', { class: 'btn sm ' + cls }, label);
  let armed = false;
  let t: number | undefined;
  b.onclick = async () => {
    if (!armed) {
      armed = true;
      b.textContent = 'Tap again to confirm';
      t = window.setTimeout(() => { armed = false; b.textContent = label; }, 3000);
      return;
    }
    clearTimeout(t);
    b.disabled = true;
    await fn();
  };
  return b;
}

export function phoneArt() {
  const d = el('div', { style: 'color:#b4bdd6;text-align:center' });
  d.innerHTML = '<svg width="84" height="120" viewBox="0 0 84 120" fill="none" stroke="currentColor" stroke-width="3"><rect x="10" y="4" width="64" height="112" rx="12"/><circle cx="42" cy="104" r="4"/><rect x="32" y="12" width="20" height="4" rx="2" fill="currentColor"/></svg><div style="font-size:12px;margin-top:6px;color:#586079">No photos yet</div>';
  return d;
}
