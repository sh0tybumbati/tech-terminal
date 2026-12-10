import { BRANDS, CAT, CONDS, STORAGES } from '../catalog';
import type { Listing } from '../types';
import { state, gate, photoCache } from '../state';
import { el, num, toast } from '../util';
import { backend } from '../backend';
import { checkImei, imeiDigits } from '../imei';
import { closeModal, show } from '../modal';
import { ASPECTS, MAX_PHOTOS, encode, loadImage, moveItem, photoLimits, prepare, render } from '../photo';

/** Add or edit a phone. `template` pre-fills a NEW phone from an existing one ("Add similar"): everything but photos, IMEI and the sale state. */
export function openSell(existing?: Listing, template?: Listing) {
  const edit = !!existing;
  if (!state.isAdmin) { toast('Only store admins can change the stock.'); return; }
  const field = (label: string, node: Node) => el('div', {}, el('label', {}, label), node);
  const f = {
    brand: el('select', {}, BRANDS.map((b) => el('option', { value: b }, b))),
    model: el('select', {}),
    other: el('input', { placeholder: 'e.g. Nothing Phone (2)', style: 'display:none;margin-top:6px', maxlength: 40 }),
    year: el('input', { type: 'number', min: 2010, max: 2027, value: 2025 }),
    storage: el('select', {}),
    cond: el('select', {}, Object.entries(CONDS).map(([k, v]) => el('option', { value: k }, v))),
    battery: el('input', { type: 'number', min: 1, max: 100, placeholder: 'e.g. 91' }),
    color: el('input', { placeholder: 'e.g. Natural Titanium', maxlength: 30 }),
    price: el('input', { type: 'number', min: 500, step: 100, placeholder: 'e.g. 32000' }),
    notes: el('textarea', { rows: 3, maxlength: 500, placeholder: "Scratches, repairs, what's included…" }),
    tested: el('input', { type: 'checkbox' }),
    unlocked: el('input', { type: 'checkbox' }),
    box: el('input', { type: 'checkbox' }),
    warranty: el('input', { list: 'warranty-opts', maxlength: 40, placeholder: 'e.g. 7-day store warranty' }),
    imei: el('input', { maxlength: 40, placeholder: 'IMEI or serial number', autocomplete: 'off' }),
    cost: el('input', { type: 'number', min: 0, step: 100, placeholder: 'What the store paid' }),
    pnote: el('textarea', { rows: 2, maxlength: 500, placeholder: 'Where it came from, repairs done… (only the team sees this)' }),
  };
  const err = el('div', { class: 'err' }), prev = el('div', { class: 'preview' });
  let imgs: string[] = [], imgsChanged = false;
  const live = state.mode === 'live', lim = photoLimits(live);
  const thumbs = el('div', { class: 'thumbs' }), editor = el('div', { class: 'pedit', hidden: 'true' });
  const file = el('input', { type: 'file', accept: 'image/*', multiple: 'true', style: 'display:none', 'aria-label': 'Choose photos' });
  const cam = el('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none', 'aria-label': 'Take a photo' });
  const mv = (b: HTMLButtonElement, off: boolean) => { b.disabled = off; return b; };
  const paintThumbs = () => {
    thumbs.textContent = '';
    imgs.forEach((s, i) => thumbs.append(el('div', { class: 'thumb' + (i === 0 ? ' cover' : '') },
      el('img', { src: s, alt: 'Photo ' + (i + 1) }),
      i === 0 ? el('span', { class: 'cv' }, 'Cover') : null,
      el('button', { class: 'x', 'aria-label': 'Remove photo ' + (i + 1), onclick: () => { imgs.splice(i, 1); imgsChanged = true; closeEditor(); paintThumbs(); } }, '×'),
      el('div', { class: 'tb' },
        mv(el('button', { type: 'button', 'aria-label': 'Move photo ' + (i + 1) + ' earlier', onclick: () => { imgs = moveItem(imgs, i, i - 1); imgsChanged = true; closeEditor(); paintThumbs(); } }, '◀'), i === 0),
        el('button', { type: 'button', 'aria-label': 'Crop or turn photo ' + (i + 1), onclick: () => { void openEditor(i); } }, '✎'),
        mv(el('button', { type: 'button', 'aria-label': 'Move photo ' + (i + 1) + ' later', onclick: () => { imgs = moveItem(imgs, i, i + 1); imgsChanged = true; closeEditor(); paintThumbs(); } }, '▶'), i === imgs.length - 1)))));
    if (imgs.length > 1) thumbs.append(el('div', { class: 'hint', style: 'flex-basis:100%;margin:0' }, 'The first photo is the cover on the phone’s page.'));
  };
  const take = async (list: FileList | null) => {
    for (const fl of Array.from(list ?? [])) {
      if (imgs.length >= MAX_PHOTOS) { toast('Up to ' + MAX_PHOTOS + ' photos per listing.'); break; }
      try { imgs.push(await prepare(fl, live)); imgsChanged = true; } catch { toast('Couldn’t read that image.'); }
    }
    paintThumbs();
  };
  file.onchange = async () => { await take(file.files); file.value = ''; };
  cam.onchange = async () => { await take(cam.files); cam.value = ''; };

  // The crop and turn tool opens under the photos. Drag the picture to move it; the slider zooms.
  function closeEditor() { editor.hidden = true; editor.textContent = ''; }
  async function openEditor(i: number) {
    let im: HTMLImageElement;
    try { im = await loadImage(imgs[i]); } catch { toast('Couldn’t open that photo to edit it.'); return; }
    const st = { turns: 0, ratio: null as number | null, zoom: 1, cx: 0.5, cy: 0.5 };
    const view = document.createElement('canvas'); view.className = 'pcanvas'; view.setAttribute('aria-label', 'Photo preview. Drag to move the picture.');
    const zoom = el('input', { type: 'range', min: '1', max: '4', step: '0.05', value: '1', 'aria-label': 'Zoom' });
    const paint = () => {
      const c = render(im, { ...st, edge: 480 });
      view.width = c.width; view.height = c.height; view.getContext('2d')!.drawImage(c, 0, 0);
    };
    const aspectBtns = ASPECTS.map((a) => el('button', { type: 'button', class: 'btn sm ' + (a.ratio === st.ratio ? 'sec' : 'ghost'), 'aria-pressed': String(a.ratio === st.ratio), onclick: () => { st.ratio = a.ratio; st.cx = st.cy = 0.5; aspectBtns.forEach((b, k) => { const on = ASPECTS[k].ratio === st.ratio; b.className = 'btn sm ' + (on ? 'sec' : 'ghost'); b.setAttribute('aria-pressed', String(on)); }); paint(); } }, a.label));
    zoom.oninput = () => { st.zoom = +zoom.value; paint(); };
    let drag: { x: number; y: number; cx: number; cy: number } | null = null;
    view.onpointerdown = (e) => { drag = { x: e.clientX, y: e.clientY, cx: st.cx, cy: st.cy }; view.setPointerCapture(e.pointerId); };
    view.onpointermove = (e) => {
      if (!drag) return;
      const k = 1 / Math.max(1, st.zoom), r = view.getBoundingClientRect();
      st.cx = drag.cx - ((e.clientX - drag.x) / r.width) * k; st.cy = drag.cy - ((e.clientY - drag.y) / r.height) * k; paint();
    };
    view.onpointerup = view.onpointercancel = () => { drag = null; };
    const turn = el('button', { type: 'button', class: 'btn sm ghost', onclick: () => { st.turns += 1; st.cx = st.cy = 0.5; paint(); } }, '↻ Turn');
    const apply = el('button', { type: 'button', class: 'btn sm', onclick: () => { imgs[i] = encode(render(im, { ...st, edge: lim.edge }), lim.bytes); imgsChanged = true; closeEditor(); paintThumbs(); } }, 'Use this crop');
    editor.hidden = false; editor.textContent = '';
    editor.append(el('div', { class: 'sec-h', style: 'margin:0 0 6px' }, 'Crop photo ' + (i + 1)), view,
      el('div', { class: 'prow-tools' }, ...aspectBtns, turn),
      el('label', { class: 'zoomlbl' }, 'Zoom', zoom),
      el('div', { class: 'acts', style: 'margin-top:8px' }, el('button', { type: 'button', class: 'btn sm ghost', onclick: closeEditor }, 'Cancel'), apply));
    paint();
    editor.scrollIntoView({ block: 'nearest' });
  }
  const pick = () => file.click();
  const drop = el('div', { class: 'drop', tabindex: '0', role: 'button', onclick: pick, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } } }, '📷  Add up to ' + MAX_PHOTOS + ' photos', el('div', { style: 'font-size:12px' }, 'Front, back, the sides and the battery-health screen'));
  const camBtn = matchMedia('(pointer: coarse)').matches ? el('button', { type: 'button', class: 'btn sec sm', style: 'margin-top:8px', onclick: () => cam.click() }, 'Take a photo with the camera') : null;

  function fillModels() {
    const list = CAT[f.brand.value];
    f.model.textContent = '';
    list.forEach((x, i) => f.model.append(el('option', { value: i }, x.n + ' (' + x.y + ')')));
    f.model.append(el('option', { value: 'other' }, 'Other / not listed…'));
    fillStorage();
  }
  function fillStorage() {
    const b = f.brand.value, v = f.model.value, isOther = v === 'other' || b === 'Other';
    f.other.style.display = isOther ? '' : 'none';
    f.model.style.display = b === 'Other' ? 'none' : '';
    let opts = STORAGES;
    if (!isOther) { const x = CAT[b][+v]; opts = x.s; f.year.value = String(x.y); }
    const cur = f.storage.value;
    f.storage.textContent = '';
    opts.forEach((o) => f.storage.append(el('option', { value: o }, o)));
    if (opts.includes(cur)) f.storage.value = cur;
    updatePrev();
  }
  const modelName = () => { const b = f.brand.value, v = f.model.value; return v === 'other' || b === 'Other' ? f.other.value.trim() : CAT[b][+v].n; };
  function updatePrev() {
    const p = Math.round(+f.price.value);
    prev.textContent = '';
    prev.append(el('small', {}, 'PREVIEW ON THE BOARD'), [f.year.value, (modelName() || 'MODEL').toUpperCase(), f.storage.value.replace(/\s/g, ''), p ? num(p) : '0'].join('  '));
  }
  f.brand.onchange = fillModels;
  f.model.onchange = fillStorage;
  [f.other, f.year, f.price, f.storage].forEach((x) => x.addEventListener('input', updatePrev));
  if (gate.pins[0] && !edit) f.brand.value = gate.pins[0];
  fillModels();
  const src = existing ?? template;
  if (src) {
    f.brand.value = src.brand;
    fillModels();
    const idx = CAT[src.brand].findIndex((x) => x.n === src.model);
    if (src.brand !== 'Other') f.model.value = idx >= 0 ? String(idx) : 'other';
    fillStorage();
    if (src.brand === 'Other' || idx < 0) f.other.value = src.model;
    f.other.style.display = src.brand === 'Other' || idx < 0 ? '' : 'none';
    f.year.value = String(src.year); f.storage.value = src.storage; f.cond.value = src.condition; f.battery.value = src.battery ? String(src.battery) : ''; f.color.value = src.color || '';
    f.price.value = String(src.price); f.notes.value = src.notes || '';
    f.warranty.value = src.warranty || '';
    if (existing) backend.getPrivate(existing.id).then((p) => { f.imei.value = p.imei || ''; f.cost.value = p.cost != null ? String(p.cost) : ''; f.pnote.value = p.note || ''; }).catch(() => {});
    f.tested.checked = !!src.tested; f.unlocked.checked = !!src.unlocked; f.box.checked = !!src.box;
    if (existing && (existing.np ?? 0) > 0) backend.getPhotos(existing.id).then((a) => { if (!imgsChanged) { imgs = a.slice(); paintThumbs(); } }).catch(() => {});
    updatePrev();
  }
  // IMEI check: the check digit, and whether another phone already carries the same number
  const imeiNote = el('div', { class: 'hint' });
  let imeis: Record<string, string> = {}; // digits -> listing id
  backend.privateAll().then((all) => { imeis = {}; for (const [id, p] of Object.entries(all)) if (p.imei) imeis[imeiDigits(p.imei)] = id; showImei(); }).catch(() => {});
  const showImei = () => {
    const c = checkImei(f.imei.value);
    const dup = c.kind === 'ok' || c.kind === 'serial' ? imeis[imeiDigits(f.imei.value)] : undefined;
    const other = dup && dup !== existing?.id ? state.listings.find((x) => x.id === dup) : undefined;
    imeiNote.className = 'hint' + (other || c.kind === 'bad' ? ' warn' : c.kind === 'ok' ? ' good' : '');
    imeiNote.textContent = other ? `Already on the ${other.brand} ${other.model} ${other.storage}${other.status === 'sold' ? ' (sold)' : ''}. Check you have the right one.`
      : c.kind === 'ok' ? 'Valid IMEI.' : c.kind === 'bad' ? 'The check digit does not match, so a digit is probably mistyped. Dial *#06# on the phone to compare.'
      : c.kind === 'short' ? `${c.have} of 15 digits` : c.kind === 'serial' ? 'Looks like a serial number, not checked.' : '';
  };
  f.imei.addEventListener('input', showImei);
  const submit = el('button', {
    class: 'btn',
    onclick: async () => {
      const b = f.brand.value, model = modelName(), price = Math.round(+f.price.value), year = Math.round(+f.year.value), battery = f.battery.value ? Math.round(+f.battery.value) : null;
      if (!model) { err.textContent = 'Enter the model name.'; return; }
      if (!(price >= 500 && price <= 1000000)) { err.textContent = 'Enter a price in PHP (500 – 1,000,000).'; return; }
      if (!(year >= 2010 && year <= 2027)) { err.textContent = 'Enter a valid release year.'; return; }
      if (battery !== null && !(battery >= 1 && battery <= 100)) { err.textContent = 'Battery health must be 1–100%.'; return; }
      const base: Partial<Listing> = existing ?? { id: crypto.randomUUID(), status: 'active', createdAt: Date.now() };
      const l = {
        ...base, brand: b, model: model.slice(0, 40), year, storage: f.storage.value, price, condition: f.cond.value, battery, color: f.color.value.trim().slice(0, 30), notes: f.notes.value.trim().slice(0, 500),
        tested: f.tested.checked, unlocked: f.unlocked.checked, box: f.box.checked, warranty: f.warranty.value.trim().slice(0, 40) || undefined, np: imgs.length, updatedAt: Date.now(),
      } as Listing;
      if (existing && price < existing.price) { l.prevPrice = existing.price; l.droppedAt = Date.now(); }
      else if (existing && price > existing.price) { delete l.prevPrice; delete l.droppedAt; }
      submit.disabled = true;
      try {
        await backend.save(l); // the listing must exist before photo rows can point at it
        const cost = f.cost.value === '' ? undefined : Math.max(0, Math.round(+f.cost.value));
        await backend.savePrivate(l.id, { imei: f.imei.value.trim().slice(0, 40) || undefined, cost, note: f.pnote.value.trim().slice(0, 500) || undefined });
        if (!existing || imgsChanged) { if (imgs.length || existing) await backend.setPhotos(l.id, imgs); delete photoCache[l.id]; }
        closeModal();
        toast(existing ? 'Phone updated' : 'Added! Watch it land on the board.');
      } catch (e) { submit.disabled = false; err.textContent = e instanceof Error && e.message ? e.message : 'Could not save – please try again.'; }
    },
  }, edit ? 'Save changes' : 'Add to the board');
  show([el('h2', {}, edit ? 'Edit phone' : 'Add a phone'), el('p', { class: 'sub' }, edit ? 'Lower the price and it gets a “Price drop” badge.' : template ? 'Copied from the ' + template.brand + ' ' + template.model + ': change what differs (colour, battery, price), then add its photos and IMEI.' : 'It goes on the board straight away, for every admin to manage.'),
    el('div', { class: 'grid2' }, field('Brand', f.brand), field('Model', el('div', {}, f.model, f.other))),
    el('div', { class: 'grid2' }, field('Release year', f.year), field('Storage', f.storage)),
    el('div', { class: 'grid2' }, field('Condition', f.cond), field('Battery health % (optional)', f.battery)),
    el('div', { class: 'grid2' }, field('Colour', f.color), field('Price (PHP)', f.price)), prev,
    el('label', {}, 'Photos'), drop, camBtn, file, cam, thumbs, editor,
    el('label', {}, 'Checks'), el('label', { class: 'chk' }, f.tested, 'Fully tested – all functions work'), el('label', { class: 'chk' }, f.unlocked, 'Network / carrier unlocked'), el('label', { class: 'chk' }, f.box, 'Includes box & accessories'),
    field('Notes', f.notes),
    field('Warranty (shown to customers)', el('div', {}, f.warranty, el('datalist', { id: 'warranty-opts' }, ['No warranty', '7-day store warranty', '30-day store warranty', '3-month store warranty'].map((v) => el('option', { value: v }))))),
    el('div', { class: 'privbox' }, el('div', { class: 'sec-h', style: 'margin-top:0' }, 'Team only – customers never see this'),
      el('div', { class: 'grid2' }, field('IMEI / serial', el('div', {}, f.imei, imeiNote)), state.isOwner ? field('Cost price (PHP)', f.cost) : null), field('Internal note', f.pnote)),
    err, el('div', { class: 'acts' }, el('button', { class: 'btn ghost', onclick: closeModal }, 'Cancel'), submit)]);
}
