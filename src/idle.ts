// Idle sign-out for the team. An admin who has not used the page for 30 minutes is signed out (a shared or lost phone must
// not keep running the store). Two minutes before that a bar warns and offers "Stay signed in". Customers are not affected.
import { state } from './state';
import { el, toast } from './util';
import { signOut } from './session';

export const IDLE_LIMIT_MS = 30 * 60_000;
export const IDLE_WARN_MS = 2 * 60_000;

export type IdleStatus = { state: 'active' | 'warn' | 'out'; leftMs: number };
/** Where an idle timer stands. `last` is the time of the last use. A clock that went backwards counts as active. */
export function idleStatus(now: number, last: number, limit = IDLE_LIMIT_MS, warn = IDLE_WARN_MS): IdleStatus {
  const idle = Math.max(0, now - last), leftMs = limit - idle;
  return { state: leftMs <= 0 ? 'out' : leftMs <= warn ? 'warn' : 'active', leftMs: Math.max(0, leftMs) };
}

const KEY = 'tt-last-active'; // shared by every tab, so a second open tab keeps the first one alive
const limitMs = () => { const n = Number(localStorage.getItem('tt-idle-ms')); return Number.isFinite(n) && n >= 4000 ? n : IDLE_LIMIT_MS; }; // the override is for tests only
const warnMs = () => Math.min(IDLE_WARN_MS, limitMs() / 3);
const readLast = () => Number(localStorage.getItem(KEY)) || Date.now();
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

export function startIdleGuard() {
  let lastWrite = 0;
  const touch = (force = false) => { const n = Date.now(); if (force || n - lastWrite > 4000) { lastWrite = n; localStorage.setItem(KEY, String(n)); } };
  touch(true);
  for (const ev of ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll']) window.addEventListener(ev, () => { touch(); if (bar.isConnected) hide(); }, { capture: true, passive: true });

  const text = el('span', {});
  const stay = el('button', { class: 'btn sm', onclick: () => { touch(true); hide(); check(); } }, 'Stay signed in');
  const bar = el('div', { class: 'idlebar', role: 'alert' }, text, stay);
  const hide = () => bar.remove();

  function check() {
    if (!state.isAdmin || state.mode !== 'live') { hide(); touch(true); return; } // only a signed-in team member is watched
    const s = idleStatus(Date.now(), readLast(), limitMs(), warnMs());
    if (s.state === 'out') {
      hide();
      void signOut().then(() => toast('You were signed out after ' + (limitMs() === IDLE_LIMIT_MS ? '30 minutes' : 'a while') + ' without use. Sign in again to carry on.'));
      touch(true);
    } else if (s.state === 'warn') {
      text.textContent = `No activity: signing you out in ${mmss(s.leftMs)}.`;
      if (!bar.isConnected) document.body.append(bar);
    } else hide();
  }
  setInterval(check, Math.min(15000, Math.max(1000, limitMs() / 4)));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); }); // a phone that slept signs out on wake-up
}
