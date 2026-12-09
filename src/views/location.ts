// "Where are you?": pick a city (or let the device pick the nearest one). Only a place name is kept, in this browser.
import { gate, hooks, myProfile } from '../state';
import { el, lsSet, toast } from '../util';
import { closeModal, show } from '../modal';
import { findPlace, nearestPlace, type Place } from '../places';
import { originPlace } from '../where';
import { icon } from '../icons';

export function openLocation(after: () => void = closeModal) {
  const input = el('input', { list: 'ph-places', placeholder: 'Start typing a city, e.g. Makati', value: gate.f.near || originPlace()?.name || '', autocomplete: 'off', 'aria-label': 'Your city' });
  const err = el('div', { class: 'err' });
  const apply = (p: Place | null) => {
    gate.f.near = p ? p.name : '';
    if (!p) gate.f.within = '';
    lsSet('pg-near', gate.f.near);
    gate.sp = 0;
    for (const x of gate.pn) { x.page = 0; x.t0 = Date.now(); }
    hooks.renderAll();
  };
  const save = () => {
    const text = input.value.trim();
    if (!text) { apply(null); toast('Area cleared.'); after(); return; }
    const p = findPlace(text);
    if (!p) { err.textContent = 'We don’t know that place yet. Pick one from the suggestions: any nearby city works.'; return; }
    apply(p);
    toast('Showing distances from ' + p.name + '.');
    after();
  };
  input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
  const gpsLabel = () => gps.replaceChildren(icon('locate', 16), 'Use my location');
  const gps = el('button', { class: 'btn sec sm' });
  gpsLabel();
  gps.onclick = () => {
    err.textContent = '';
    if (!navigator.geolocation) { err.textContent = 'This browser can’t share a location. Type your city instead.'; return; }
    gps.disabled = true;
    gps.textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = nearestPlace(pos.coords.latitude, pos.coords.longitude); // reduced to a city right here; the coordinates are not kept or sent
        apply(p);
        toast('Using ' + p.name + ', the nearest city to you. Your exact position isn’t stored or sent anywhere.');
        after();
      },
      (e) => { gps.disabled = false; gpsLabel(); err.textContent = e.code === 1 ? 'Location permission was denied. You can type your city instead.' : 'Couldn’t get your location. Type your city instead.'; },
      { timeout: 10000, maximumAge: 600000 });
  };
  const mine = findPlace(myProfile()?.city);
  show([
    el('h2', {}, 'Where are you?'),
    el('p', { class: 'sub' }, 'Pick your city so phones can be sorted and filtered by distance. It’s only used on your device to work out distances: it isn’t shown to anyone and isn’t sent to us.'),
    el('label', {}, 'Your city or area'), input,
    el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' }, gps,
      mine && mine.name !== gate.f.near ? el('button', { class: 'btn ghost sm', onclick: () => { input.value = mine.name; save(); } }, 'Use my profile city (' + mine.name + ')') : null),
    err,
    el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: () => { input.value = ''; save(); } }, 'Clear'), el('button', { class: 'btn', onclick: save }, 'Save')),
  ]);
  input.focus({ preventScroll: true });
}
