// Isometric illustrations as SVG strings: flat colour, bold black outline, hard shadow falling down and to the right.
// World axes: x runs right-and-down, y runs left-and-down, z is up. One unit = `s` pixels along an axis.

const C = 0.8660254; // cos 30°
export type Orient = 'flat' | 'left' | 'right'; // flat = lying screen up; left/right = standing, screen on the left or right face
export interface IsoPhone { x: number; y: number; z?: number; orient: Orient; screen: string; label?: string; ink?: string; back?: boolean }

const W = 1, H = 2.12, T = 0.2; // a phone in units: width, height, thickness
const BODY = ['#f7f9fb', '#d3dbe4', '#a9b6c4']; // top, +y face, +x face
let uid = 0;

type P = [number, number];
const proj = (x: number, y: number, z: number, s: number): P => [(x - y) * C * s, (x + y) * 0.5 * s - z * s];
const pts = (a: P[]) => a.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
const f = (n: number) => n.toFixed(3);

function dims(o: Orient): [number, number, number] { return o === 'flat' ? [H, W, T] : o === 'left' ? [W, T, H] : [T, W, H]; }

/** Corner points of every drawn part of one phone, for fitting the picture. */
function extent(p: IsoPhone, s: number): P[] {
  const [a, b, c] = dims(p.orient), z = p.z ?? 0, out: P[] = [];
  for (const x of [0, a + c * 0.9]) for (const y of [0, b]) for (const zz of [0, c]) out.push(proj(p.x + x, p.y + y, z + zz, s));
  return out;
}

function phone(p: IsoPhone, s: number, line?: string): string {
  const [a, b, c] = dims(p.orient), z = p.z ?? 0, X = p.x, Y = p.y;
  const P3 = (x: number, y: number, zz: number) => proj(X + x, Y + y, z + zz, s);
  const top = [P3(0, 0, c), P3(a, 0, c), P3(a, b, c), P3(0, b, c)];
  const faceX = [P3(a, 0, 0), P3(a, b, 0), P3(a, b, c), P3(a, 0, c)]; // +x face
  const faceY = [P3(0, b, 0), P3(a, b, 0), P3(a, b, c), P3(0, b, c)]; // +y face
  // the hard shadow: the footprint pushed toward +x by the height
  const sh = p.orient === 'flat' && z === 0
    ? [P3(0.12, 0.12, 0), P3(a + 0.16, 0.12, 0), P3(a + 0.16, b + 0.12, 0), P3(0.12, b + 0.12, 0)]
    : [P3(0, 0, 0), P3(a + c * 0.85, 0, 0), P3(a + c * 0.85, b, 0), P3(0, b, 0)];
  const id = 'iso' + ++uid;
  // screen on one face, drawn in that face's own (u,v) coordinates through a matrix
  let mat: string, su: number, sv: number; // screen size in local units
  if (p.orient === 'flat') { const o = P3(0, 0, c); mat = `${f(C * s)} ${f(0.5 * s)} ${f(-C * s)} ${f(0.5 * s)} ${o[0].toFixed(1)} ${o[1].toFixed(1)}`; su = H; sv = W; }
  else if (p.orient === 'left') { const o = P3(0, b, c); mat = `${f(C * s)} ${f(0.5 * s)} 0 ${f(s)} ${o[0].toFixed(1)} ${o[1].toFixed(1)}`; su = W; sv = H; }
  else { const o = P3(a, b, c); mat = `${f(C * s)} ${f(-0.5 * s)} 0 ${f(s)} ${o[0].toFixed(1)} ${o[1].toFixed(1)}`; su = W; sv = H; }
  const m = 0.075, sw = su - 2 * m, sh2 = sv - 2 * m, r = 0.16;
  const flat = p.orient === 'flat';
  const island = flat ? `<rect x="${f(m + 0.1)}" y="${f(sv / 2 - 0.17)}" width="0.1" height="0.34" rx="0.05" fill="#000"/>`
    : `<rect x="${f(su / 2 - 0.17)}" y="${f(m + 0.1)}" width="0.34" height="0.1" rx="0.05" fill="#000"/>`;
  const label = p.label ? (flat
    ? `<text x="0.62" y="${f(sv * 0.5 + 0.2)}" font-size="0.6" font-weight="300" fill="${p.ink ?? '#fff'}">${p.label}</text>`
    : `<text x="${f(0.18)}" y="${f(0.88)}" font-size="0.6" font-weight="300" fill="${p.ink ?? '#fff'}">${p.label}</text>`) : '';
  const wave = `M${f(m)},${f(m + sh2 * 0.62)} C${f(m + sw * 0.3)},${f(m + sh2 * 0.46)} ${f(m + sw * 0.62)},${f(m + sh2 * 0.82)} ${f(m + sw)},${f(m + sh2 * 0.55)} L${f(m + sw)},${f(m + sh2)} L${f(m)},${f(m + sh2)} Z`;
  const wavePath = flat ? `M${f(m + sw * 0.55)},${f(m)} C${f(m + sw * 0.4)},${f(m + sh2 * 0.3)} ${f(m + sw * 0.7)},${f(m + sh2 * 0.6)} ${f(m + sw * 0.5)},${f(m + sh2)} L${f(m + sw)},${f(m + sh2)} L${f(m + sw)},${f(m)} Z` : wave;
  if (line) {
    // line art: white faces, one colour of outline, the front or the back drawn as thin strokes only
    const kl = `stroke="${line}" stroke-width="1.7" stroke-linejoin="round"`, th = 'stroke-width="0.04"';
    const mark = p.back
      ? `<rect x="${f(m + 0.08)}" y="${f(m + 0.08)}" width="0.78" height="0.78" rx="0.2" fill="#fff" stroke="${line}" ${th}/>` + [[0.32, 0.32], [0.32, 0.62], [0.62, 0.47]].map(([cx, cy]) => `<circle cx="${f(m + cx)}" cy="${f(m + cy)}" r="0.1" fill="#fff" stroke="${line}" ${th}/>`).join('')
      : `<rect x="${f(m)}" y="${f(m)}" width="${f(sw)}" height="${f(sh2)}" rx="${r}" fill="#fff" stroke="${line}" ${th}/>${island.replace('fill="#000"', `fill="none" stroke="${line}" ${th}`)}`;
    const side = [P3(0, b, c * 0.5), P3(0, b, c * 0.5)]; void side;
    const fc = flat
      ? `<polygon points="${pts(faceY)}" fill="#fff" ${kl}/><polygon points="${pts(faceX)}" fill="#fff" ${kl}/><polygon points="${pts(top)}" fill="#fff" ${kl}/>`
      : `<polygon points="${pts(top)}" fill="#fff" ${kl}/><polygon points="${pts(faceY)}" fill="#fff" ${kl}/><polygon points="${pts(faceX)}" fill="#fff" ${kl}/>`;
    return `${fc}<g transform="matrix(${mat})">${mark}</g>`;
  }
  const screen = `<g transform="matrix(${mat})" style="font-family:Inter,system-ui,sans-serif"><clipPath id="${id}"><rect x="${f(m)}" y="${f(m)}" width="${f(sw)}" height="${f(sh2)}" rx="${r}"/></clipPath>`
    + `<rect x="${f(m)}" y="${f(m)}" width="${f(sw)}" height="${f(sh2)}" rx="${r}" fill="${p.screen}"/>`
    + `<path d="${wavePath}" fill="#fff" opacity=".16" clip-path="url(#${id})"/>${island}${label}`
    + `<rect x="${f(m)}" y="${f(m)}" width="${f(sw)}" height="${f(sh2)}" rx="${r}" fill="none" stroke="#000" stroke-width="0.05"/></g>`;
  const k = 'stroke="#000" stroke-width="2" stroke-linejoin="round"';
  const faces = flat
    ? `<polygon points="${pts(faceY)}" fill="${BODY[1]}" ${k}/><polygon points="${pts(faceX)}" fill="${BODY[2]}" ${k}/><polygon points="${pts(top)}" fill="${BODY[0]}" ${k}/>`
    : `<polygon points="${pts(top)}" fill="${BODY[0]}" ${k}/><polygon points="${pts(faceY)}" fill="${p.orient === 'left' ? BODY[0] : BODY[1]}" ${k}/><polygon points="${pts(faceX)}" fill="${p.orient === 'right' ? BODY[0] : BODY[2]}" ${k}/>`;
  return `<polygon points="${pts(sh)}" fill="#003152" opacity=".17"/>${faces}${screen}`;
}

/** Draw several phones in one SVG (back to front), fitted to their bounds. */
export function isoScene(phones: IsoPhone[], s = 40, label = 'Phones'): string {
  const all = phones.flatMap((p) => extent(p, s));
  const x0 = Math.min(...all.map((p) => p[0])) - 6, x1 = Math.max(...all.map((p) => p[0])) + 6;
  const y0 = Math.min(...all.map((p) => p[1])) - 6, y1 = Math.max(...all.map((p) => p[1])) + 6;
  const order = phones.slice().sort((a, b) => (a.x + a.y + (a.z ?? 0)) - (b.x + b.y + (b.z ?? 0)));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${(x1 - x0).toFixed(0)} ${(y1 - y0).toFixed(0)}" role="img" aria-label="${label}">${order.map((p) => phone(p, s)).join('')}</svg>`;
}

export const ORANGE = '#FF9505', NAVY = '#003152', STEEL = '#336699', BLACK = '#0a0f14', PALE = '#dbe8f4';

/** The cluster used beside the page heading: five phones, numbered like the departures. */
export function heroScene(): string {
  return isoScene([
    { x: 0.0, y: 1.0, orient: 'right', screen: ORANGE, label: '01', ink: '#000' },
    { x: 2.6, y: -0.6, orient: 'flat', screen: STEEL, label: '02' },
    { x: 0.4, y: 4.4, orient: 'flat', screen: NAVY, label: '03' },
    { x: 3.0, y: 2.0, orient: 'left', screen: BLACK, label: '04', ink: ORANGE },
    { x: 3.8, y: 4.6, orient: 'flat', screen: ORANGE, label: '05', ink: '#000' },
  ], 34, 'Five phones laid out like numbered departures');
}

/** One lying phone, for "no photo yet". */
export function emptyPhone(): string {
  return isoScene([{ x: 0, y: 0, orient: 'flat', screen: STEEL }], 40, 'A phone with no photos yet');
}

// ---------- exploded view: the layers of a phone pulled apart, with callouts ----------

interface Layer { z: number; t: number; fill: [string, string, string]; inset?: number; draw: (u: number, v: number) => string }
const k2 = 'stroke="#000" stroke-width="2" stroke-linejoin="round"';
const rr = (x: number, y: number, w: number, h: number, r: number, fill: string, stroke = true) =>
  `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${r}" fill="${fill}"${stroke ? ' stroke="#000" stroke-width="0.035"' : ''}/>`;

/** Callouts for the checks the store makes; `label` is the part, `sub` says what is looked at. */
export const CHECKS: { part: string; sub: string }[] = [
  { part: 'Glass', sub: 'Cracks, deep scratches' },
  { part: 'Display', sub: 'Dead pixels, burn-in, touch' },
  { part: 'Frame', sub: 'Bends, dents, water marks' },
  { part: 'Battery', sub: 'Health %, swelling' },
  { part: 'Mainboard', sub: 'Signal, Wi-Fi, IMEI, locks' },
  { part: 'Back and cameras', sub: 'Every lens, flash, back glass' },
];

export function explodedPhone(): string {
  const s = 58, a = H, b = W, gap = 1.42;
  const layers: Layer[] = [
    { z: 0, t: 0.1, fill: ['#eef3f8', '#cfd9e3', '#a9b6c4'], draw: (u, v) =>
      rr(0.12, 0.12, u - 0.24, v - 0.24, 0.16, '#f9fbfd') + [0.3, 0.52, 0.74].map((cy) => `<circle cx="0.32" cy="${f(cy)}" r="0.075" fill="#0a0f14" stroke="#000" stroke-width="0.03"/>`).join('') },
    { z: gap, t: 0.16, fill: ['#ffffff', '#d3dbe4', '#a9b6c4'], draw: (u, v) =>
      rr(0.1, 0.1, u - 0.2, v - 0.2, 0.12, '#e6eef6') + [[0.3, 0.3], [u - 0.3, 0.3], [0.3, v - 0.3], [u - 0.3, v - 0.3]].map(([cx, cy]) => `<circle cx="${f(cx)}" cy="${f(cy)}" r="0.06" fill="${ORANGE}" stroke="#000" stroke-width="0.03"/>`).join('') },
    { z: gap * 2, t: 0.1, fill: ['#ffffff', '#d3dbe4', '#a9b6c4'], draw: (u, v) =>
      rr(0.12, 0.12, u - 0.24, v - 0.24, 0.1, '#f4f8fb', false)
      + rr(0.2, 0.2, 1.1, v - 0.4, 0.06, STEEL) + `<path d="M0.42 ${f(v - 0.3)} L0.74 0.3 M0.7 ${f(v - 0.3)} L1.02 0.3" stroke="#fff" stroke-width="0.05" opacity=".5"/>`
      + rr(1.42, 0.2, u - 1.42 - 0.2, v - 0.4, 0.06, NAVY)
      + rr(1.55, 0.3, 0.3, 0.3, 0.03, ORANGE) + rr(1.55, 0.7, 0.14, 0.14, 0.02, '#9fc0df', false) + rr(1.78, 0.7, 0.14, 0.14, 0.02, '#9fc0df', false) },
    { z: gap * 3, t: 0.08, fill: ['#e6eef6', '#b9c9d9', '#8aa3bb'], draw: (u, v) =>
      rr(0.1, 0.1, u - 0.2, v - 0.2, 0.14, STEEL) + `<path d="M${f(u * 0.55)} 0.1 C${f(u * 0.4)} ${f(v * 0.3)} ${f(u * 0.7)} ${f(v * 0.6)} ${f(u * 0.5)} ${f(v - 0.1)} L${f(u - 0.1)} ${f(v - 0.1)} L${f(u - 0.1)} 0.1 Z" fill="#fff" opacity=".14"/>` },
    { z: gap * 4, t: 0.06, fill: ['#f3f8fc', '#dbe8f4', '#b9cbdc'], draw: (u, v) =>
      rr(0.04, 0.04, u - 0.08, v - 0.08, 0.16, '#ffffff', true) + `<rect x="0.2" y="${f(v / 2 - 0.17)}" width="0.1" height="0.34" rx="0.05" fill="#000"/>`
      + `<path d="M0.9 ${f(v - 0.05)} L1.5 0.05 M1.15 ${f(v - 0.05)} L1.75 0.05" stroke="#9fc0df" stroke-width="0.06"/>` },
  ];
  const proj3 = (x: number, y: number, z: number): P => proj(x, y, z, s);
  const all: P[] = [];
  for (const l of layers) for (const x of [0, a]) for (const y of [0, b]) all.push(proj3(x, y, l.z + l.t));
  const x0 = Math.min(...all.map((p) => p[0])) - 190, x1 = Math.max(...all.map((p) => p[0])) + 190;
  const y0 = Math.min(...all.map((p) => p[1])) - 18, y1 = Math.max(...all.map((p) => p[1])) + 24;
  let out = '';
  // dashed guides behind the plates, down the corners the plates share
  for (const [x, y] of [[a, 0], [a, b], [0, b]] as [number, number][]) {
    const top = proj3(x, y, layers[layers.length - 1].z + layers[layers.length - 1].t), bot = proj3(x, y, 0);
    out += `<line x1="${top[0].toFixed(1)}" y1="${top[1].toFixed(1)}" x2="${bot[0].toFixed(1)}" y2="${bot[1].toFixed(1)}" stroke="#003152" stroke-width="1.2" stroke-dasharray="4 4" opacity=".55"/>`;
  }
  layers.forEach((l, i) => {
    const c = l.t;
    const P3 = (x: number, y: number, zz: number) => proj3(x, y, l.z + zz);
    const top = [P3(0, 0, c), P3(a, 0, c), P3(a, b, c), P3(0, b, c)];
    const fx = [P3(a, 0, 0), P3(a, b, 0), P3(a, b, c), P3(a, 0, c)];
    const fy = [P3(0, b, 0), P3(a, b, 0), P3(a, b, c), P3(0, b, c)];
    const o = top[0];
    const m = `${f(C * s)} ${f(0.5 * s)} ${f(-C * s)} ${f(0.5 * s)} ${o[0].toFixed(1)} ${o[1].toFixed(1)}`;
    out += `<polygon points="${pts([P3(0.1, 0.1, 0), P3(a + 0.1, 0.1, 0), P3(a + 0.1, b + 0.1, 0), P3(0.1, b + 0.1, 0)])}" fill="#003152" opacity="0"/>`
      + `<polygon points="${pts(fy)}" fill="${l.fill[1]}" ${k2}/><polygon points="${pts(fx)}" fill="${l.fill[2]}" ${k2}/><polygon points="${pts(top)}" fill="${l.fill[0]}" ${k2}/>`
      + `<g transform="matrix(${m})">${l.draw(a, b)}</g>`;
    void i;
  });
  // callouts: which side each part sits on, anchored at the plate's edge
  const place: [number, 'r' | 'l'][] = [[4, 'r'], [3, 'l'], [1, 'r'], [2, 'l'], [2, 'r'], [0, 'l']];
  CHECKS.forEach((chk, n) => {
    const [li, side] = place[n];
    const l = layers[li];
    const anchor = side === 'r' ? proj3(a, n === 4 ? 0.62 : 0.15, l.z + l.t / 2) : proj3(n === 3 ? 0.45 : 0.15, b, l.z + l.t / 2);
    const lx = side === 'r' ? x1 - 176 : x0 + 176, yy = anchor[1];
    out += `<polyline points="${anchor[0].toFixed(1)},${anchor[1].toFixed(1)} ${(side === 'r' ? lx - 8 : lx + 8).toFixed(1)},${yy.toFixed(1)} ${(side === 'r' ? lx - 2 : lx + 2).toFixed(1)},${yy.toFixed(1)}" fill="none" stroke="#000" stroke-width="1.5"/>`
      + `<circle cx="${anchor[0].toFixed(1)}" cy="${anchor[1].toFixed(1)}" r="3.6" fill="#fff" stroke="#000" stroke-width="1.5"/>`
      + `<text x="${lx}" y="${(yy - 2).toFixed(1)}" text-anchor="${side === 'r' ? 'start' : 'end'}" font-size="15" font-weight="800" fill="#003152" style="font-family:Inter,system-ui,sans-serif">${chk.part}</text>`
      + `<text x="${lx}" y="${(yy + 14).toFixed(1)}" text-anchor="${side === 'r' ? 'start' : 'end'}" font-size="12" fill="#336699" style="font-family:Inter,system-ui,sans-serif">${chk.sub}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${(x1 - x0).toFixed(0)} ${(y1 - y0).toFixed(0)}" role="img" aria-label="A phone taken apart into its layers, each labelled with what the store checks: ${CHECKS.map((c) => c.part).join(', ')}">${out}</svg>`;
}

/** A tile of outlined phones in every pose, for a faint repeating texture (see public/phones.svg, made by tools/make-pattern.mjs). */
export function linePattern(color = '#336699'): string {
  const s = 36;
  const ph: IsoPhone[] = [
    { x: 0.0, y: 0.0, orient: 'flat', screen: '', back: false },
    { x: 2.65, y: -0.94, orient: 'right', screen: '' },
    { x: 4.06, y: 1.25, orient: 'flat', screen: '', back: true },
    { x: 0.94, y: 2.81, orient: 'left', screen: '', back: true },
    { x: 3.04, y: 3.28, orient: 'right', screen: '' },
    { x: 5.46, y: 3.59, orient: 'flat', screen: '' },
    { x: 5.77, y: -0.31, orient: 'left', screen: '' },
    { x: -0.7, y: 5.15, orient: 'flat', screen: '', back: true },
  ];
  const all = ph.flatMap((p) => extent(p, s));
  const x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]));
  const y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
  const order = ph.slice().sort((a, b) => (a.x + a.y) - (b.x + b.y));
  const w = Math.round(x1 - x0 + 14), h = Math.round(y1 - y0 + 14);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${Math.round(x0 - 7)} ${Math.round(y0 - 7)} ${w} ${h}">${order.map((p) => phone(p, s, color)).join('')}</svg>`;
}
