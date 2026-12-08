import type { Filters } from '../types';
import { state, gate, F0, live, sellerName } from '../state';
import { $, el, money } from '../util';
import { backend } from '../backend';
import { closeModal, show } from '../modal';
import { toggleFav } from '../chrome';
import { renderBoard } from '../board';
import { openDetail } from './detail';

export function openFavs() {
  const ls = state.favs.map((id) => state.listings.find((l) => l.id === id)).filter((l) => !!l);
  const search = (s: (typeof state.searches)[number]) => {
    gate.pins = [];
    gate.q = s.q || '';
    gate.f = { ...F0(), ...(JSON.parse(JSON.stringify(s.f || {})) as Partial<Filters>) };
    gate.sp = 0;
    $<HTMLInputElement>('q').value = gate.q;
    renderBoard();
    closeModal();
    $('board').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  show([el('h2', {}, 'Saved'), el('p', { class: 'sub' }, 'Your private shortlist and searches.'),
    el('div', { class: 'sec-h' }, 'Phones'),
    ls.length ? ls.map((l) => el('div', { class: 'prow', onclick: () => openDetail(l.id) },
      el('div', { class: 'm' }, el('b', {}, l.brand + ' ' + l.model + ' · ' + l.storage), el('small', {}, (live(l) ? money(l.price) : 'No longer available') + ' · ' + sellerName(l))),
      el('div', { class: 'a' }, el('button', { class: 'btn ghost sm', onclick: (e: Event) => { e.stopPropagation(); toggleFav(l.id); openFavs(); } }, 'Remove'))))
      : el('div', { class: 'empty-s' }, 'Nothing saved yet. Tap ♡ Save on a listing.'),
    el('div', { class: 'sec-h' }, 'Searches'),
    state.searches.length ? state.searches.map((s) => el('div', { class: 'prow', onclick: () => search(s) },
      el('div', { class: 'm' }, el('b', {}, s.name), el('small', {}, 'Tap to show on the board')),
      el('div', { class: 'a' }, el('button', { class: 'btn ghost sm', onclick: (e: Event) => { e.stopPropagation(); state.searches = state.searches.filter((x) => x.id !== s.id); void backend.saveSearches(state.searches); openFavs(); } }, 'Delete'))))
      : el('div', { class: 'empty-s' }, 'No saved searches. Search or filter the board, then tap “Save this search”. You’ll get an alert here when a new match is posted while the page is open.'),
  ], { live: openFavs, silent: true });
}
