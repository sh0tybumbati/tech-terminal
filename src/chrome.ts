// Header and small shared UI: status pill, who-am-I button, favourite badge, session guards.
import { $, el, toast } from './util';
import { state, active, myProfile, unreadTotal } from './state';
import { backend } from './backend';
import { openAccount, openProfileForm } from './views/profile';
import { openSignIn } from './views/auth';
import { lsGet, lsSet } from './util';

export function avatar(p: { name?: string; color?: string } | null | undefined, size: number) {
  const name = p?.name || '?';
  return el('span', { class: 'avatar', style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.45)}px;background:${p?.color || '#7a839c'}` }, name.trim().charAt(0).toUpperCase());
}

/** The store's own round badge, used wherever a conversation shows "the store" (the same for every admin). */
export function storeAvatar(size: number) {
  const a = el('span', { class: 'avatar', style: `width:${size}px;height:${size}px;background:#fff;border:2px solid var(--navy)` });
  a.append(el('img', { src: import.meta.env.BASE_URL + 'logo-emblem.png', alt: '', style: `width:${Math.round(size * 0.62)}px;height:auto;display:block` }));
  return a;
}

export function setStatus() {
  const s = $('status');
  s.className = 'pill ' + (state.mode === 'live' ? 'live' : 'demo');
  s.textContent = '';
  s.append(el('i'), state.mode === 'live' ? 'In stock · ' + active().length : (state.seedMode ? 'Static demo' : 'Offline demo'));
  updateBanners();
  s.title = state.mode === 'live' ? 'New phones appear on the board the moment the store adds them.' : 'Sample stock is preloaded; anything you change stays in this browser only.';
}

const WELCOME_KEY = 'pg-welcome-dismissed';
/** The two friendly notes under the board: a first-visit invitation to sign up, and an empty-shop message. */
export function updateBanners() {
  const w = $('welcome');
  const show = state.mode === 'live' && state.loaded && !state.user && !lsGet<boolean>(WELCOME_KEY, false);
  w.hidden = !show;
  if (show && !w.firstChild) {
    w.append(el('div', { class: 'nt' }, el('b', {}, 'New here?'), ' Browse freely. Create a free account to message the store, reserve a phone and save searches.'),
      el('div', { class: 'na' }, el('button', { class: 'btn sm', onclick: () => openSignIn() }, 'Sign in or sign up'),
        el('button', { class: 'linkbtn', onclick: () => { lsSet(WELCOME_KEY, true); w.hidden = true; } }, 'Not now')));
  }
  const e = $('emptyNote');
  const empty = state.loaded && active().length === 0;
  e.hidden = !empty;
  e.textContent = empty ? (state.isAdmin ? 'The board is empty. Use “Add a phone” to put the first phone on it.' : 'No phones are on the board right now. New stock appears here the moment the store adds it, so check back soon, or sign in and message us about what you are after.') : '';
}

export function updateMe() {
  const m = $('me');
  m.textContent = '';
  const p = myProfile();
  if (p) m.append(el('button', { class: 'who', onclick: () => openAccount(), title: 'Your account' }, avatar(p, 32), el('span', { class: 'wn' }, p.name)));
  else if (!state.user) m.append(el('button', { class: 'btn ghost sm', onclick: () => openSignIn() }, 'Sign in'));
  else m.append(el('button', { class: 'btn ghost sm', onclick: () => guardProfile(() => {}) }, state.mode === 'live' ? 'Finish profile' : 'Sign up'));
  updateBanners();
}

/** Admin-only controls: the stock manager and "Post a phone". Customers never see them. */
export function updateAdmin() {
  $('adminBtn').style.display = state.isAdmin ? '' : 'none';
  $('sellBtn').style.display = state.isAdmin ? '' : 'none';
  const demo = $('roleBtn');
  demo.style.display = state.mode === 'local' ? '' : 'none';
  demo.querySelector('.lbl')!.textContent = state.isOwner ? 'Demo: owner' : state.isAdmin ? 'Demo: staff' : 'Demo: customer';
}

export const updateFavBadge = () => { const n = state.favs.length; $('favN').textContent = String(n); $('favN').classList.toggle('z', !n); $('favBtn').classList.toggle('has', n > 0); };

const BASE_TITLE = document.title;
/** Unread message count on the header button and in the browser tab title. */
export function updateMsgBadge() {
  const n = unreadTotal();
  $('msgN').textContent = String(n);
  $('msgN').classList.toggle('z', !n);
  $('msgBtn').classList.toggle('has', n > 0);
  document.title = (n ? '(' + n + ') ' : '') + BASE_TITLE;
}

export function ready() {
  if (!state.store || !state.profilesReady) { toast('Still connecting – try again in a moment.'); return false; }
  return true;
}

/** Run `next` once there is a signed-in person, asking them to sign in first if they are only browsing. */
export function requireUser(next: () => void) {
  if (!ready()) return;
  if (state.user) next(); else openSignIn(next);
}

/** Run `next` once the visitor has an account *and* a profile, asking for whichever is missing. */
export function guardProfile(next: () => void) {
  requireUser(() => {
    if (!myProfile()) openProfileForm(true, next); else next();
  });
}

export function toggleFav(id: string) {
  requireUser(() => {
    const i = state.favs.indexOf(id);
    if (i >= 0) state.favs.splice(i, 1); else state.favs.push(id);
    updateFavBadge();
    void backend.saveFavs(state.favs.slice()).catch(() => toast('Could not save that.'));
  });
}
