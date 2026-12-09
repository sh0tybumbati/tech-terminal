import { CONDS } from '../catalog';
import { state, photoCache, expired, sellerCity, sellerName } from '../state';
import { ago, el, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, hasLiveModal, phoneArt, show } from '../modal';
import { avatar, guardProfile, requireUser, starsEl, toggleFav } from '../chrome';
import { openHide } from './admin';
import { messageSeller } from './chat';
import { openProfile } from './profile';
import { kmLabel } from '../places';
import { kmFrom, originPlace } from '../where';
import { openReport } from './report';
import { openSell } from './sell';
import { icon } from '../icons';

export function openDetail(id: string, silent?: boolean) {
  const l = state.listings.find((x) => x.id === id);
  if (!l) { if (silent) closeModal(); return; }
  const mine = l.sellerId === state.myId, sp = state.profiles[l.sellerId], name = sellerName(l);
  const main = el('div', { class: 'gmain' }, phoneArt()), thumbs = el('div', { class: 'gthumbs' });
  const paintPhotos = (imgs: string[]) => {
    if (!imgs.length) return;
    const setMain = (i: number) => {
      main.textContent = '';
      main.append(el('img', { src: imgs[i], alt: l.model + ' photo ' + (i + 1) }));
      [...thumbs.children].forEach((b, k) => b.classList.toggle('on', k === i));
    };
    thumbs.textContent = '';
    if (imgs.length > 1) imgs.forEach((s, i) => thumbs.append(el('button', { 'aria-label': 'Photo ' + (i + 1), onclick: () => setMain(i) }, el('img', { src: s, alt: '' }))));
    setMain(0);
  };
  if ((l.np ?? 0) > 0) {
    if (photoCache[id]) paintPhotos(photoCache[id]);
    else backend.getPhotos(id).then((a) => { photoCache[id] = a; if (hasLiveModal()) paintPhotos(a); }).catch(() => {});
  }
  const faved = state.favs.includes(id);
  const cb = el('button', {
    class: 'btn sec sm',
    onclick: () => requireUser(() => {
      // contact details are only sent to signed-in people; right after signing in, reopen to pick them up
      if (!state.user) return;
      cb.replaceWith(el('span', { style: 'font-weight:600' }, l.contact || 'Not shared – ask the seller in person'));
    }),
  }, 'Show contact');
  const chatting = state.threads.some((t) => t.listingId === id && t.last);
  const sample = l.demo && state.mode === 'live';
  const msgBtn = sample
    ? el('span', { class: 'tag', title: 'Sample listings are placeholders, so there is nobody to reply.' }, 'Sample listing – can’t be messaged')
    : l.status === 'sold' ? null
      : el('button', { class: 'btn sm', onclick: () => guardProfile(() => { void messageSeller(id); }) }, icon('chat', 16), chatting ? 'Continue chat' : 'Message seller');
  const checks = [l.tested && 'Fully tested', l.unlocked && 'Unlocked', l.box && 'Box & accessories'].filter(Boolean).join(', ') || 'None claimed';
  const specs: [string, string | number][] = [['Year', l.year], ['Storage', l.storage], ['Condition', CONDS[l.condition] || l.condition], ['Battery', l.battery ? l.battery + '%' : 'Not given'], ['Colour', l.color || '—'], ['Meet-up area', (sellerCity(l) || 'Ask seller') + (kmFrom(l) != null ? ' · ' + (kmFrom(l)! < 3 ? 'in your area' : kmLabel(kmFrom(l)!) + ' from ' + originPlace()!.name) : '')], ['Checks', checks], ['Posted', ago(l.createdAt)]];
  const dropped = !!l.prevPrice && l.prevPrice > l.price;
  const stale = Date.now() - l.createdAt > 7 * 864e5;
  show([
    el('h2', { style: 'padding-right:34px' }, l.brand + ' ' + l.model),
    el('div', { class: 'dgrid' },
      el('div', {}, main, thumbs),
      el('div', {},
        el('div', { class: 'price' }, money(l.price), dropped ? el('s', {}, money(l.prevPrice!)) : null),
        el('div', { style: 'margin:6px 0' }, el('span', { class: 'tag' }, 'Grade ' + l.condition), l.battery ? el('span', { class: 'tag' }, 'Battery ' + l.battery + '%') : null, l.unlocked ? el('span', { class: 'tag good' }, 'Unlocked') : null, l.tested ? el('span', { class: 'tag good' }, 'Tested') : null, dropped ? el('span', { class: 'tag warn' }, '↓ Price drop') : null, l.demo ? el('span', { class: 'tag' }, 'Demo listing') : null, l.status === 'sold' ? el('span', { class: 'tag warn' }, 'Sold') : null, expired(l) ? el('span', { class: 'tag warn' }, 'Expired') : null),
        el('dl', { class: 'specs' }, specs.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))])),
        l.notes ? el('div', { style: 'white-space:pre-wrap;margin:4px 0 8px' }, l.notes) : null,
        l.hiddenReason ? el('div', { class: 'note', style: 'margin:8px 0' }, (mine ? 'A moderator hid this listing: ' : 'Hidden by a moderator: ') + l.hiddenReason + (mine ? '. Other people can’t see it. If you think this is a mistake, contact support.' : '')) : null,
        el('div', { class: 'seller', onclick: () => openProfile(l.sellerId), role: 'button', tabindex: '0' }, avatar(sp || { name }, 40), el('div', {}, el('b', {}, name), el('div', { style: 'font-size:12.5px;color:var(--mut)' }, sellerCity(l) || 'Seller'), starsEl(l.sellerId))),
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
          mine ? null : msgBtn,
          mine ? null : cb,
          el('button', { class: 'btn ghost sm', onclick: () => { toggleFav(id); openDetail(id, true); } }, icon('heart', 16, faved), faved ? 'Saved' : 'Save'),
          mine ? null : el('button', { class: 'btn ghost sm', onclick: () => guardProfile(() => openReport(l)) }, icon('flag', 15), 'Report')),
        mine ? null : buyerTips(),
        mine ? el('div', { style: 'margin-top:14px;padding-top:12px;border-top:1px solid var(--line)' }, el('div', { class: 'sec-h', style: 'margin-top:0' }, 'Manage your listing'),
          el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
            el('button', { class: 'btn sec sm', onclick: () => openSell(l) }, 'Edit'),
            l.status === 'sold'
              ? el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, status: 'active', createdAt: Date.now() }); toast('Back on the board'); closeModal(); } }, 'Relist')
              : el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, status: 'sold', soldAt: Date.now() }); toast('Marked as sold'); closeModal(); } }, 'Mark sold'),
            (stale || expired(l)) && l.status !== 'sold' ? el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, createdAt: Date.now() }); toast('Bumped to the top'); closeModal(); } }, 'Bump to top') : null,
            confirmBtn('Remove', 'danger', async () => { await backend.remove(l); toast('Listing removed'); closeModal(); }))) : null,
        state.isAdmin && !mine ? el('div', { style: 'margin-top:12px;display:flex;gap:8px;flex-wrap:wrap' },
          state.hiddenIds.has(l.id)
            ? el('button', { class: 'btn sec sm', onclick: async () => { try { await backend.unhide(l.id); toast('Back on the board.'); closeModal(); } catch (e) { toast((e as Error).message); } } }, 'Moderator: unhide')
            : el('button', { class: 'btn danger sm', onclick: () => openHide({ id: l.id, title: l.brand + ' ' + l.model }, () => openDetail(l.id)) }, 'Moderator: hide…')) : null,
      )),
  ], { wide: true, live: () => openDetail(id, true) });
}

function buyerTips() {
  const li = (t: string) => el('li', {}, t);
  return el('details', { class: 'tips' }, el('summary', {}, 'Before you buy – quick checklist'), el('ul', {},
    li('Meet somewhere busy and well lit: a mall, bank lobby or police-station “safe trade” area. Bring a friend if you can.'),
    li('Check the IMEI (dial *#06#) matches the box and Settings. Ask the seller to sign out of Apple ID / Google and remove the activation lock in front of you.'),
    li('Check battery health, touch, both cameras, speakers, charging and the SIM slot. Look for screen burn-in and replaced parts.'),
    li('Pay only after you’re happy. Confirm any GCash/Maya payment in your own app, not from a screenshot.')));
}
