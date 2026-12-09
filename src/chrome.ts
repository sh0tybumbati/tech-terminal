// Header and small shared UI: status pill, who-am-I button, favourite badge, session guards.
import { $, el, toast } from './util';
import { state, active, myProfile, ratingOf, unreadTotal } from './state';
import { backend } from './backend';
import { openProfile, openProfileForm } from './views/profile';
import { openSignIn } from './views/auth';

export function avatar(p: { name?: string; color?: string } | null | undefined, size: number) {
  const name = p?.name || '?';
  return el('span', { class: 'avatar', style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.45)}px;background:${p?.color || '#7a839c'}` }, name.trim().charAt(0).toUpperCase());
}

export function starsEl(id: string) {
  const r = ratingOf(id), k = Math.round(r.avg);
  return el('span', { class: 'stars', title: r.n ? r.avg.toFixed(1) + ' out of 5' : 'No reviews yet' },
    r.n ? '★★★★★'.slice(0, k) + '☆☆☆☆☆'.slice(0, 5 - k) : '☆☆☆☆☆',
    el('em', {}, r.n ? r.avg.toFixed(1) + ' (' + r.n + ')' : 'No reviews yet'));
}

export function setStatus() {
  const s = $('status');
  s.className = 'pill ' + (state.mode === 'live' ? 'live' : 'demo');
  s.textContent = '';
  s.append(el('i'), state.mode === 'live' ? 'Live · ' + active().length + ' phones' : (state.seedMode ? 'Static demo' : 'Offline demo'));
  s.title = state.mode === 'live' ? 'New phones appear on the board the moment they’re posted.' : 'Sample listings are preloaded; anything you post stays in this browser only.';
}

export function updateMe() {
  const m = $('me');
  m.textContent = '';
  const p = myProfile();
  if (p) m.append(el('button', { class: 'who', onclick: () => openProfile(state.myId), title: 'Your profile' }, avatar(p, 32), el('span', { class: 'wn' }, p.name)));
  else if (!state.user) m.append(el('button', { class: 'btn ghost sm', onclick: () => openSignIn() }, 'Sign in'));
  else m.append(el('button', { class: 'btn ghost sm', onclick: () => guardProfile(() => {}) }, state.mode === 'live' ? 'Finish profile' : 'Sign up'));
}

/** Show the moderator button (and its count) only to moderators. */
export function updateAdmin() {
  $('adminBtn').style.display = state.isAdmin ? '' : 'none';
  $('repN').textContent = String(state.reports.length);
  $('repN').classList.toggle('z', !state.reports.length);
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
    if (state.suspension) { toast('Your account is suspended: ' + state.suspension + '. If you think this is a mistake, contact support.'); return; } if (!myProfile()) openProfileForm(true, next); else next(); });
}

export function toggleFav(id: string) {
  requireUser(() => {
    const i = state.favs.indexOf(id);
    if (i >= 0) state.favs.splice(i, 1); else state.favs.push(id);
    updateFavBadge();
    void backend.saveFavs(state.favs.slice()).catch(() => toast('Could not save that.'));
  });
}
