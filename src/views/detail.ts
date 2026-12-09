import { CONDS } from '../catalog';
import { state, photoCache } from '../state';
import { ago, el, money, toast } from '../util';
import { backend } from '../backend';
import { closeModal, confirmBtn, hasLiveModal, phoneArt, show } from '../modal';
import { guardProfile, storeAvatar, toggleFav } from '../chrome';
import { messageStore } from './chat';
import { openSell } from './sell';
import { icon } from '../icons';

export function openDetail(id: string, silent?: boolean) {
  const l = state.listings.find((x) => x.id === id);
  if (!l) { if (silent) closeModal(); return; }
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
  const chatting = state.threads.some((t) => t.listingId === id && t.last);
  const sold = l.status === 'sold', held = l.status === 'reserved';
  // customers (and signed-out visitors) message the store; admins answer from the Messages list instead
  const msgBtn = state.isAdmin || sold ? null
    : el('button', { class: 'btn sm', onclick: () => guardProfile(() => { void messageStore(id); }) }, icon('chat', 16), chatting ? 'Continue chat' : 'Message the store');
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
        held ? el('div', { class: 'note', style: 'margin:4px 0 8px' }, 'On hold for another customer. Message the store to be next in line.') : null,
        l.notes ? el('div', { style: 'white-space:pre-wrap;margin:4px 0 8px' }, l.notes) : null,
        el('div', { class: 'seller', style: 'cursor:default' }, storeAvatar(40), el('div', {}, el('b', {}, 'Tech Terminal'), el('div', { style: 'font-size:12.5px;color:var(--mut)' }, 'Sold by the store'))),
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
          msgBtn,
          el('button', { class: 'btn ghost sm', onclick: () => { toggleFav(id); openDetail(id, true); } }, icon('heart', 16, faved), faved ? 'Saved' : 'Save')),
        state.isAdmin ? adminTools(l.id) : buyerTips(),
      )),
  ], { wide: true, live: () => openDetail(id, true) });
}

/** What admins can do to this phone, right where they are looking at it. */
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
      l.status === 'sold'
        ? el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, status: 'active', createdAt: Date.now() }); toast('Back on the board'); closeModal(); } }, 'Back on sale')
        : el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, status: 'sold', soldAt: Date.now() }); toast('Marked as sold'); closeModal(); } }, 'Mark sold'),
      l.status === 'active' ? el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, status: 'reserved' }); toast('Reserved: marked on hold'); closeModal(); } }, 'Reserve') : null,
      l.status === 'reserved' ? el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, status: 'active' }); toast('Hold released'); closeModal(); } }, 'Release hold') : null,
      l.status !== 'sold' ? el('button', { class: 'btn sec sm', onclick: async () => { await backend.save({ ...l, createdAt: Date.now() }); toast('Moved to the top of the board'); closeModal(); } }, 'Move to top') : null,
      confirmBtn('Remove', 'danger', async () => { await backend.remove(l); toast('Phone removed'); closeModal(); })));
}

function buyerTips() {
  const li = (t: string) => el('li', {}, t);
  return el('details', { class: 'tips' }, el('summary', {}, 'Before you buy – quick checklist'), el('ul', {},
    li('Ask the store anything you want to know first: battery health, repairs, what is in the box, how to pay.'),
    li('Check the IMEI (dial *#06#) matches the box and Settings, and that the phone is signed out of Apple ID / Google.'),
    li('Try the touch, both cameras, speakers, charging and the SIM slot before you pay.'),
    li('Pay the store directly. We will never ask you to send money to a personal account or share a code.')));
}
