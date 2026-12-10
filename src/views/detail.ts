import { CONDS } from '../catalog';
import type { Listing } from '../types';
import { state, photoCache } from '../state';
import { ago, el, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, hasLiveModal, phoneArt, setModalTitle, show } from '../modal';
import { openLightbox } from '../lightbox';
import { guardProfile, storeAvatar, toggleFav } from '../chrome';
import { messageStore } from './chat';
import { openSell } from './sell';
import { openLabels } from './label';
import { HOLD_CHOICES, getHoldHours, holdLeft, holdUntil, setHoldHours } from '../hold';
import { openSale } from './sale';
import { icon } from '../icons';
import { inCompare, toggleCompare } from './compare';
import { openBooking } from './visit';

export function openDetail(id: string, silent?: boolean) {
  const l = state.listings.find((x) => x.id === id);
  if (!l) { if (silent) closeModal(); return; }
  const main = el('div', { class: 'gmain' }, phoneArt()), thumbs = el('div', { class: 'gthumbs' });
  const paintPhotos = (imgs: string[]) => {
    if (!imgs.length) return;
    const setMain = (i: number) => {
      main.onclick = () => openLightbox(imgs, i, l.brand + ' ' + l.model);
      main.classList.add('zoom'); main.title = 'Tap to enlarge';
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
  if (!silent) history.replaceState(null, '', '#phone=' + id);
  setModalTitle(l.brand + ' ' + l.model);
  const faved = state.favs.includes(id);
  const chatting = state.threads.some((t) => t.listingId === id && t.last);
  const sold = l.status === 'sold', held = l.status === 'reserved';
  // customers (and signed-out visitors) message the store; admins answer from the Messages list instead
  const ask = `Hi! I’d like to ${held ? 'be next in line for' : 'reserve'} the ${l.brand} ${l.model} ${l.storage} (${money(l.price)}). Is it ${held ? 'possible' : 'still available'}?`;
  const msgBtn = state.isAdmin || sold ? null
    : el('button', { class: 'btn sm', onclick: () => guardProfile(() => { void messageStore(id, ask); }) }, icon('chat', 16), chatting ? 'Continue chat' : held ? 'Ask to be next in line' : 'Reserve this phone');
  const copyLink = el('button', { class: 'btn ghost sm', onclick: async () => {
    const url = location.origin + location.pathname + '#phone=' + id;
    try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { toast(url); }
  } }, icon('link', 16), 'Copy link');
  const canShare = typeof navigator.share === 'function';
  const shareBtn = canShare ? el('button', { class: 'btn ghost sm', onclick: async () => {
    try { await navigator.share({ title: `${l.brand} ${l.model} ${l.storage}`, text: `${l.brand} ${l.model} ${l.storage} · ${money(l.price)} at Tech Terminal`, url: location.origin + location.pathname + '#phone=' + id }); } catch { /* closed the sheet */ }
  } }, icon('send', 16), 'Share') : null;
  const specs: [string, string | number][] = [['Year', l.year], ['Storage', l.storage], ['Condition', CONDS[l.condition] || l.condition], ['Battery', l.battery ? l.battery + '%' : 'Not given'], ['Colour', l.color || '—'], ['Added', ago(l.createdAt)]];
  const dropped = !!l.prevPrice && l.prevPrice > l.price;
  show([
    el('h2', { style: 'padding-right:34px' }, l.brand + ' ' + l.model),
    el('div', { class: 'dgrid' },
      el('div', {}, main, thumbs),
      el('div', {},
        el('div', { class: 'price' }, money(l.price), dropped ? el('s', {}, money(l.prevPrice!)) : null),
        el('div', { style: 'margin:6px 0' }, sold ? el('span', { class: 'tag warn' }, 'Sold') : null, held ? el('span', { class: 'tag warn' }, 'Reserved') : null, l.warranty && l.warranty !== 'No warranty' ? el('span', { class: 'tag good' }, l.warranty) : null, el('span', { class: 'tag' }, 'Grade ' + l.condition), l.battery ? el('span', { class: 'tag' }, 'Battery ' + l.battery + '%') : null, l.unlocked ? el('span', { class: 'tag good' }, 'Unlocked') : null, l.tested ? el('span', { class: 'tag good' }, 'Tested') : null, l.box ? el('span', { class: 'tag' }, 'Box & accessories') : null, dropped ? el('span', { class: 'tag warn' }, 'Price drop') : null, l.sample ? el('span', { class: 'tag' }, 'Sample') : null),
        el('dl', { class: 'specs' }, specs.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))])),
        sold ? similar(l) : null,
        held ? el('div', { class: 'note', style: 'margin:4px 0 8px' }, 'On hold for another customer' + (l.holdUntil ? ' for ' + holdLeft(l.holdUntil).replace(' left', ' more') : '') + '. Message the store to be next in line.') : null,
        l.notes ? el('div', { style: 'white-space:pre-wrap;margin:4px 0 8px' }, l.notes) : null,
        el('div', { class: 'seller', style: 'cursor:default' }, storeAvatar(40), el('div', {}, el('b', {}, 'Tech Terminal'), el('div', { style: 'font-size:12.5px;color:var(--mut)' }, 'Sold by the store'))),
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
          msgBtn,
          sold || state.isAdmin ? null : el('button', { class: 'btn ghost sm', onclick: () => openBooking(l) }, icon('clock', 16), 'Book a visit'),
          el('button', { class: 'btn ghost sm', onclick: () => { toggleFav(id); openDetail(id, true); } }, icon('heart', 16, faved), faved ? 'Saved' : 'Save'), sold || state.isAdmin ? null : el('button', { class: 'btn ghost sm', 'aria-pressed': String(inCompare(id)), onclick: () => toggleCompare(id) }, icon('compare', 16), inCompare(id) ? 'In compare (remove)' : 'Compare'), shareBtn, copyLink),
        state.isAdmin ? adminTools(l.id) : buyerTips(),
      )),
  ], { wide: true, live: () => openDetail(id, true) });
}

/** On a sold phone: a few of the same brand still for sale, closest in price first. */
function similar(l: Listing) {
  const alt = state.listings.filter((x) => x.id !== l.id && x.status !== 'sold' && x.brand === l.brand).sort((a, b) => Math.abs(a.price - l.price) - Math.abs(b.price - l.price)).slice(0, 3);
  if (!alt.length) return el('div', { class: 'note', style: 'margin:4px 0 8px' }, 'This phone has been sold. Message the store and we will look out for another one.');
  return el('div', { style: 'margin:4px 0 10px' }, el('div', { class: 'sec-h', style: 'margin-top:0' }, 'Sold. Similar phones still for sale'),
    alt.map((x) => el('div', { class: 'prow', onclick: () => openDetail(x.id) }, el('div', { class: 'm' }, el('b', {}, x.brand + ' ' + x.model + ' · ' + x.storage), el('small', {}, money(x.price))), el('span', { class: 'tag' }, 'View'))));
}

/** What admins can do to this phone, right where they are looking at it. */
/** Reserve for a chosen length of time; the phone goes back on sale by itself when it runs out. */
function holdControl(l: Listing) {
  const sel = el('select', { 'aria-label': 'How long to hold it', style: 'width:auto;height:34px;padding:0 28px 0 10px;border-radius:10px;font-size:13px' }, HOLD_CHOICES.map(([h, label]) => el('option', { value: String(h) }, label)));
  sel.value = String(getHoldHours());
  sel.onchange = () => setHoldHours(+sel.value);
  return el('span', { style: 'display:inline-flex;gap:6px;align-items:center' },
    el('button', { class: 'btn sec sm', onclick: async () => { const h = +sel.value; setHoldHours(h); await backend.save({ ...l, status: 'reserved', holdUntil: holdUntil(h) }); toast(h ? `Reserved for ${HOLD_CHOICES.find((c) => c[0] === h)![1]}` : 'Reserved until you release it'); closeModal(); } }, 'Reserve for'),
    sel);
}

function adminTools(id: string) {
  const l = state.listings.find((x) => x.id === id)!;
  const priv = el('div', { class: 'privbox', style: 'display:none;margin:0 0 10px' });
  void backend.getPrivate(id).then((p) => {
    if (!p.imei && p.cost == null && !p.note) return;
    const margin = p.cost != null ? l.price - p.cost : null;
    priv.append(...[el('div', { class: 'sec-h', style: 'margin-top:0' }, 'Team only'),
      p.imei ? el('div', {}, 'IMEI / serial: ', el('b', {}, p.imei)) : null,
      p.cost != null ? el('div', {}, 'Cost ', el('b', {}, money(p.cost)), margin != null ? ` · margin ${money(margin)} (${Math.round((margin / l.price) * 100)}%)` : '') : null,
      p.note ? el('div', { style: 'white-space:pre-wrap' }, p.note) : null].filter((x): x is HTMLDivElement => !!x));
    priv.style.display = '';
  }).catch(() => {});
  return el('div', { style: 'margin-top:14px;padding-top:12px;border-top:1px solid var(--line)' }, priv, el('div', { class: 'sec-h', style: 'margin-top:0' }, 'Manage this phone'),
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
      el('button', { class: 'btn sec sm', onclick: () => openSell(l) }, 'Edit'),
      el('button', { class: 'btn sec sm', onclick: () => openSell(undefined, l) }, 'Add similar'),
      el('button', { class: 'btn sec sm', onclick: () => openLabels([l]) }, 'Print label'),
      l.status === 'sold'
        ? el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, status: 'active', createdAt: Date.now() }); toast('Back on the board'); closeModal(); } }, 'Back on sale')
        : el('button', { class: 'btn sec sm', onclick: () => openSale(l) }, 'Mark sold'),
      l.status === 'active' ? holdControl(l) : null,
      l.status === 'reserved' ? el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, status: 'active', holdUntil: undefined }); toast('Hold released'); closeModal(); } }, 'Release hold') : null,
      l.status === 'reserved' ? el('span', { class: 'hint', style: 'align-self:center' }, l.holdUntil ? holdLeft(l.holdUntil) : 'held until released') : null,
      l.status !== 'sold' ? el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, createdAt: Date.now() }); toast('Moved to the top of the board'); closeModal(); } }, 'Move to top') : null,
      state.isOwner ? confirmBtn('Remove', 'danger', async () => { await backend.remove(l); closeModal(); toast('Phone removed.', { label: 'Undo', run: () => backend.restore(l) }); }) : null));
}

function buyerTips() {
  const li = (t: string) => el('li', {}, t);
  return el('details', { class: 'tips' }, el('summary', {}, 'Before you buy – quick checklist'), el('ul', {},
    li('Ask the store anything you want to know first: battery health, repairs, what is in the box, how to pay.'),
    li('Check the IMEI (dial *#06#) matches the box and Settings, and that the phone is signed out of Apple ID / Google.'),
    li('Try the touch, both cameras, speakers, charging and the SIM slot before you pay.'),
    li('Pay the store directly. We will never ask you to send money to a personal account or share a code.')));
}
