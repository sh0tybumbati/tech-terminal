import { BRANDS, CONDS, STORAGES } from '../catalog';
import { gate, F0 } from '../state';
import { el } from '../util';
import { closeModal, show } from '../modal';
import { matches, renderBoard } from '../board';
import { openLocation } from './location';
import { originPlace } from '../where';
import { icon } from '../icons';

export function openFilters() {
  const f = gate.f, count = el('span', {});
  const upd = () => { gate.sp = 0; renderBoard(); count.textContent = String(matches().length); };
  const num = (key: 'min' | 'max', ph: string) => { const i = el('input', { type: 'number', min: 0, step: 500, placeholder: ph, value: f[key] }); i.oninput = () => { f[key] = i.value; upd(); }; return i; };
  const sel = (key: 'brand' | 'storage', opts: string[], label: string) => { const s = el('select', {}, [el('option', { value: '' }, label), ...opts.map((o) => el('option', { value: o }, o))]); s.value = f[key]; s.onchange = () => { f[key] = s.value; upd(); }; return s; };
  const chk = (key: 'unlocked' | 'tested' | 'photos', label: string) => { const c = el('input', { type: 'checkbox' }); c.checked = f[key]; c.onchange = () => { f[key] = c.checked; upd(); }; return el('label', { class: 'chk' }, c, label); };
  const conds = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, Object.entries(CONDS).map(([k, v]) => { const c = el('input', { type: 'checkbox' }); c.checked = f.conds.includes(k); c.onchange = () => { f.conds = c.checked ? f.conds.concat(k) : f.conds.filter((x) => x !== k); upd(); }; return el('label', { class: 'chk' }, c, v); }));
  const batt = el('input', { type: 'number', min: 1, max: 100, placeholder: 'e.g. 85', value: f.batt });
  batt.oninput = () => { f.batt = batt.value; upd(); };
  const origin = originPlace();
  const within = el('select', {}, [['', 'Any distance'], ...['5', '10', '25', '50', '100', '250'].map((k) => [k, 'Within ' + k + ' km'])].map(([v, l]) => el('option', { value: v }, l)));
  within.value = f.within;
  within.disabled = !origin;
  within.onchange = () => { f.within = within.value; upd(); };
  const where = el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, within,
    el('button', { class: 'btn ghost sm', onclick: () => openLocation(openFilters) }, icon('pin', 15), origin ? origin.name + ' · change' : 'Set my area to use this'));
  show([el('h2', {}, 'Filters'), el('p', { class: 'sub' }, 'Results show on the board, across all brands.'),
    el('label', {}, 'Brand'), sel('brand', BRANDS, 'Any brand'),
    el('label', {}, 'Price (₱)'), el('div', { class: 'rng' }, num('min', 'Min'), num('max', 'Max')),
    el('label', {}, 'Condition'), conds,
    el('div', { class: 'grid2' }, el('div', {}, el('label', {}, 'Min battery health %'), batt), el('div', {}, el('label', {}, 'Storage'), sel('storage', STORAGES, 'Any'))),
    el('label', {}, 'Distance'), where,
    el('label', {}, 'Only show'), chk('unlocked', 'Unlocked'), chk('tested', 'Fully tested'), chk('photos', 'With photos'),
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: () => { gate.f = { ...F0(), sort: gate.f.sort, near: gate.f.near }; gate.sp = 0; renderBoard(); openFilters(); } }, 'Clear all'), el('button', { class: 'btn', onclick: closeModal }, el('span', {}, 'Show '), count, ' results'))]);
  count.textContent = String(matches().length);
}
