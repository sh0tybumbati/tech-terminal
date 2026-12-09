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
  back.classList.add('show');
  curLive = opts.live || null;
  if (keep) modal.scrollTop = sy;
  else { modal.scrollTop = 0; back.scrollTop = 0; modal.focus({ preventScroll: true }); }
}

const baseTitle = document.title;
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
  d.innerHTML = '<svg width="84" height="120" viewBox="0 0 84 120" fill="none" stroke="currentColor" stroke-width="3"><rect x="10" y="4" width="64" height="112" rx="12"/><circle cx="42" cy="104" r="4"/><rect x="32" y="12" width="20" height="4" rx="2" fill="currentColor"/></svg><div style="font-size:12px;margin-top:6px">No photos yet</div>';
  return d;
}
