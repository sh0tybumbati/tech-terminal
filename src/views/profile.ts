import { COLORS } from '../catalog';
import type { Listing, Review } from '../types';
import { state, expired, myProfile, canReview } from '../state';
import { ago, el, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, show } from '../modal';
import { avatar, guardProfile, starsEl } from '../chrome';
import { signOut } from '../session';
import { openDetail } from './detail';
import { openSell } from './sell';

let keptReview: { id: string; node: HTMLDivElement } | null = null;

export function openProfile(id: string, silent?: boolean) {
  const p = state.profiles[id], mine = id === state.myId;
  const ls = state.listings.filter((l) => l.sellerId === id && !state.hiddenIds.has(l.id)).sort((a, b) => b.createdAt - a.createdAt);
  const act = ls.filter((l) => l.status !== 'sold' && !expired(l)), sold = ls.filter((l) => l.status === 'sold'), exp = ls.filter(expired);
  const name = p?.name || ls[0]?.seller || 'Seller';
  const row = (l: Listing, manage: boolean) => el('div', { class: 'prow', onclick: () => openDetail(l.id) },
    el('div', { class: 'm' }, el('b', {}, l.brand + ' ' + l.model + ' · ' + l.storage), el('small', {}, money(l.price) + ' · ' + ago(l.createdAt) + (l.status === 'sold' ? ' · sold' : expired(l) ? ' · expired' : ''))),
    manage ? el('div', { class: 'a' }, el('button', { class: 'btn sec sm', onclick: (e: Event) => { e.stopPropagation(); openSell(l); } }, 'Edit'),
      l.status === 'sold' || expired(l)
        ? el('button', { class: 'btn sec sm', onclick: async (e: Event) => { e.stopPropagation(); await backend.save({ ...l, status: 'active', createdAt: Date.now() }); toast('Back on the board'); } }, 'Relist')
        : el('button', { class: 'btn sec sm', onclick: async (e: Event) => { e.stopPropagation(); await backend.save({ ...l, status: 'sold', soldAt: Date.now() }); toast('Marked as sold'); } }, 'Sold')) : null);
  const rv: (Review & { by: string })[] = [];
  for (const k in state.reviews) { const r = state.reviews[k]?.[id]; if (r) rv.push({ ...r, by: k }); }
  rv.sort((a, b) => b.ts - a.ts);
  const myRv = (state.reviews[state.myId] || {})[id];
  const kids = [
    el('div', { class: 'phead' }, avatar(p || { name }, 64), el('div', {}, el('h2', { style: 'margin:0' }, name), starsEl(id), el('div', { style: 'color:var(--mut);font-size:13px;margin-top:2px' }, [p?.city, p?.joined ? 'Member since ' + new Date(p.joined).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : null].filter(Boolean).join(' · ') || 'No profile details'))),
    p?.bio ? el('div', { style: 'white-space:pre-wrap;margin:6px 0' }, p.bio) : null,
    el('div', { class: 'stats' }, el('div', {}, el('b', {}, String(act.length)), el('span', {}, 'for sale')), el('div', {}, el('b', {}, String(sold.length)), el('span', {}, 'sold')), el('div', {}, el('b', {}, String(rv.length)), el('span', {}, 'reviews'))),
    el('div', { class: 'sec-h' }, mine ? 'Your listings' : 'For sale'),
    act.length ? act.map((l) => row(l, mine)) : el('div', { style: 'color:var(--mut)' }, mine ? 'Nothing listed. Tap “Post a phone” to add one.' : 'Nothing listed right now.'),
    mine && state.listings.some((l) => l.sellerId === id && state.hiddenIds.has(l.id)) ? [el('div', { class: 'sec-h' }, 'Hidden by a moderator'), state.listings.filter((l) => l.sellerId === id && state.hiddenIds.has(l.id)).map((l) => el('div', { class: 'prow', onclick: () => openDetail(l.id) }, el('div', { class: 'm' }, el('b', {}, l.brand + ' ' + l.model + ' · ' + l.storage), el('small', {}, l.hiddenReason || 'Hidden'))))] : null,
    exp.length && mine ? [el('div', { class: 'sec-h' }, 'Expired (30+ days) – relist to bring back'), exp.map((l) => row(l, true))] : null,
    sold.length ? [el('div', { class: 'sec-h' }, 'Sold'), sold.slice(0, 5).map((l) => row(l, mine))] : null,
    el('div', { class: 'sec-h' }, 'Reviews'),
    rv.length ? rv.slice(0, 6).map((r) => el('div', { class: 'rev' }, el('div', { style: 'display:flex;gap:8px;align-items:center' }, avatar(state.profiles[r.by] || { name: '?' }, 24), el('b', {}, state.profiles[r.by]?.name || 'A buyer'), el('span', { class: 'stars' }, '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars)), el('small', { style: 'color:var(--mut)' }, ago(r.ts))), r.text ? el('div', { style: 'margin-top:4px' }, r.text) : null)) : el('div', { style: 'color:var(--mut)' }, 'No reviews yet.'),
  ];
  if (!mine) {
    // live refreshes re-render this dialog; keep the same form element so a half-written review survives them
    if (!canReview(id)) kids.push(el('div', { class: 'note blue' }, 'You can review a seller once they’ve replied to a message from you.'));
    else {
      if (!silent || keptReview?.id !== id) keptReview = { id, node: reviewForm(id, myRv) };
      kids.push(keptReview.node);
    }
  }
  kids.push(el('div', { class: 'acts' }, mine && state.mode === 'live' ? el('button', { class: 'btn ghost', onclick: async () => { closeModal(); await signOut(); toast('Signed out.'); } }, 'Sign out') : null, mine ? el('button', { class: 'btn ghost', onclick: () => openProfileForm(false) }, 'Edit profile') : null, el('button', { class: 'btn', onclick: closeModal }, 'Close')));
  show(kids, { live: () => openProfile(id, true), silent });
}

function reviewForm(sid: string, mineRv?: Review) {
  let stars = mineRv ? mineRv.stars : 0;
  const text = el('textarea', { rows: 2, maxlength: 240, placeholder: 'How did the deal go? (optional)' });
  text.value = mineRv ? mineRv.text || '' : '';
  const pick = el('div', { class: 'starpick' }), err = el('div', { class: 'err' });
  const paint = () => { pick.textContent = ''; for (let i = 1; i <= 5; i++) pick.append(el('button', { class: i <= stars ? 'on' : '', 'aria-label': i + ' star' + (i > 1 ? 's' : ''), onclick: () => { stars = i; paint(); } }, '★')); };
  paint();
  const go = el('button', {
    class: 'btn sm',
    onclick: async () => {
      if (!stars) { err.textContent = 'Pick a star rating first.'; return; }
      if (!myProfile()) { guardProfile(() => openProfile(sid)); return; }
      go.disabled = true;
      try { await backend.saveReview(sid, { stars, text: text.value.trim(), ts: Date.now() }); toast('Thanks for the review!'); openProfile(sid); }
      catch { go.disabled = false; err.textContent = 'Could not save your review.'; }
    },
  }, mineRv ? 'Update review' : 'Post review');
  return el('div', { style: 'margin-top:14px;padding:14px;border-radius:12px;background:#f6f8fd' }, el('div', { class: 'sec-h', style: 'margin:0 0 6px' }, mineRv ? 'Your review' : 'Dealt with this seller? Leave a review'), pick, text, err, el('div', { style: 'margin-top:8px' }, go));
}

export function openProfileForm(first: boolean, next?: () => void) {
  const old = myProfile();
  const agree = el('input', { type: 'checkbox' });
  const agreeBlock = el('div', { style: 'margin-top:10px' }, el('details', { class: 'tips' }, el('summary', {}, 'The short version of the rules'), el('ul', {}, el('li', {}, 'Describe phones honestly, with real photos.'), el('li', {}, 'No stolen, blacklisted or counterfeit phones.'), el('li', {}, 'Deals are between you and the other person – follow the safety tips.'), el('li', {}, 'You can delete your profile and data any time.'))), el('label', { class: 'chk' }, agree, 'I agree to the Terms of use and Privacy notice (full text in the page footer).'));
  let color = old?.color || COLORS[Math.floor(Math.random() * COLORS.length)];
  const f = {
    name: el('input', { maxlength: 30, placeholder: 'Shown on your listings', value: old ? old.name : '', autocomplete: 'nickname' }),
    city: el('input', { maxlength: 40, placeholder: 'e.g. Quezon City', value: old ? old.city || '' : '', list: 'ph-places', autocomplete: 'off' }),
    contact: el('input', { maxlength: 80, placeholder: 'Viber / Messenger / phone', value: old ? old.contact || '' : '' }),
    bio: el('textarea', { rows: 3, maxlength: 200, placeholder: 'A line about you – what you sell, where you meet…' }),
  };
  f.bio.value = old ? old.bio || '' : '';
  const err = el('div', { class: 'err' }), sw = el('div', { class: 'swatches' });
  const paintSw = () => { sw.textContent = ''; COLORS.forEach((c) => sw.append(el('button', { class: 'sw' + (c === color ? ' on' : ''), style: 'background:' + c, 'aria-label': 'Avatar colour', onclick: () => { color = c; paintSw(); } }))); };
  paintSw();
  const save = el('button', {
    class: 'btn',
    onclick: async () => {
      const name = f.name.value.trim();
      if (name.length < 2) { err.textContent = 'Pick a display name (2–30 characters).'; return; }
      if (first && !agree.checked) { err.textContent = 'Please accept the Terms and Privacy notice to continue.'; return; }
      save.disabled = true;
      try {
        await backend.saveProfile({ name, city: f.city.value.trim(), contact: f.contact.value.trim(), bio: f.bio.value.trim(), color, joined: old?.joined || Date.now() });
        closeModal();
        toast(first ? 'Welcome aboard, ' + name + '!' : 'Profile saved');
        if (next) setTimeout(next, 200);
      } catch { save.disabled = false; err.textContent = 'Could not save – please try again.'; }
    },
  }, first ? 'Create profile' : 'Save');
  show([el('h2', {}, first ? 'Create your seller profile' : 'Edit profile'),
    first ? el('div', { class: 'note blue', style: 'margin:8px 0 0' }, state.mode === 'live' ? 'This profile is what buyers see.' : 'This is a demo, so there are no passwords or accounts: your profile and anything you post stay in this browser only.') : null,
    el('label', {}, 'Display name'), f.name,
    el('div', { class: 'grid2' }, el('div', {}, el('label', {}, 'City / area'), f.city), el('div', {}, el('label', {}, 'Preferred contact'), f.contact)),
    el('label', {}, 'About you'), f.bio, el('label', {}, 'Avatar colour'), sw,
    first ? agreeBlock : null, err, el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: closeModal }, first ? 'Maybe later' : 'Cancel'), save),
    first ? null : el('div', { style: 'margin-top:22px;padding-top:14px;border-top:1px solid var(--line)' }, el('div', { class: 'sec-h', style: 'margin-top:0' }, 'Privacy'), el('p', { class: 'sub' }, 'Deletes your profile, listings, photos, reviews and saved items. This can’t be undone.'), confirmBtn('Delete my profile & data', 'danger', async () => { await backend.deleteMine(); closeModal(); toast('Your data has been deleted.'); })),
  ]);
}
