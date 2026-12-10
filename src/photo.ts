// Phone photos: sizing, cropping and encoding. The maths is pure (unit tested); the canvas parts run in the browser only.

export const MAX_PHOTOS = 5;
/** Aspect choices of the crop tool. `null` keeps the picture's own shape. */
export const ASPECTS: { id: string; label: string; ratio: number | null }[] = [
  { id: 'free', label: 'As taken', ratio: null }, { id: 'sq', label: 'Square', ratio: 1 }, { id: '43', label: '4:3', ratio: 4 / 3 }, { id: '34', label: '3:4', ratio: 3 / 4 },
];

/** Limits per mode. The live store keeps sharp 1280 px WebP files; the offline demo keeps small ones, because its photos live in the browser's small storage. */
export const photoLimits = (live: boolean) => (live ? { edge: 1280, bytes: 260_000 } : { edge: 800, bytes: 90_000 });

/** Size after shrinking so the longest side is at most `max` (never enlarges). */
export function fitWithin(w: number, h: number, max: number) {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

/**
 * The part of a `sw` × `sh` picture that the crop shows. `ratio` is width / height (null: the whole picture's shape),
 * `zoom` ≥ 1 magnifies, and (`cx`, `cy`) is the wanted centre as a fraction (0 to 1) of the picture. The result always lies inside the picture.
 */
export function cropRect(sw: number, sh: number, ratio: number | null, zoom: number, cx: number, cy: number) {
  let bw = sw, bh = sh;
  if (ratio) { if (sw / sh > ratio) bw = sh * ratio; else bh = sw / ratio; }
  const z = Math.min(8, Math.max(1, zoom || 1));
  const w = bw / z, h = bh / z;
  const x = Math.min(sw - w, Math.max(0, (Number.isFinite(cx) ? cx : 0.5) * sw - w / 2));
  const y = Math.min(sh - h, Math.max(0, (Number.isFinite(cy) ? cy : 0.5) * sh - h / 2));
  return { x, y, w, h };
}

/** Move one item of a list to a new place (the first photo is the cover). Out-of-range moves change nothing. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list.slice();
  const out = list.slice(); const [x] = out.splice(from, 1); out.splice(to, 0, x); return out;
}

/** File extension for a stored photo, from its type. */
export const photoExt = (mime: string) => (mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'jpg');

// ----- browser only -----

/** Load a picture from a File, a data: URL or a (same-origin or CORS-enabled) URL. */
export function loadImage(src: File | string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    const im = new Image();
    if (typeof src === 'string' && !src.startsWith('data:')) im.crossOrigin = 'anonymous';
    im.onload = () => { if (typeof src !== 'string') URL.revokeObjectURL(url); res(im); };
    im.onerror = () => { if (typeof src !== 'string') URL.revokeObjectURL(url); rej(new Error('Could not read that image.')); };
    im.src = url;
  });
}

/** Draw a crop of `im` (optionally turned by quarter turns first) to a canvas no longer than `edge` on its longest side. */
export function render(im: CanvasImageSource & { width: number; height: number }, o: { turns: number; ratio: number | null; zoom: number; cx: number; cy: number; edge: number }): HTMLCanvasElement {
  const t = ((o.turns % 4) + 4) % 4;
  // first turn the whole picture so the crop maths works on what the person sees
  const turned = document.createElement('canvas');
  const sw = t % 2 ? im.height : im.width, sh = t % 2 ? im.width : im.height;
  turned.width = sw; turned.height = sh;
  const g = turned.getContext('2d')!;
  g.translate(sw / 2, sh / 2); g.rotate((t * Math.PI) / 2);
  g.drawImage(im, -im.width / 2, -im.height / 2);
  const r = cropRect(sw, sh, o.ratio, o.zoom, o.cx, o.cy), size = fitWithin(r.w, r.h, o.edge);
  const out = document.createElement('canvas'); out.width = size.w; out.height = size.h;
  out.getContext('2d')!.drawImage(turned, r.x, r.y, r.w, r.h, 0, 0, size.w, size.h);
  return out;
}

/** Encode as WebP at the best quality that fits `maxBytes` (JPEG where the browser cannot make WebP). Returns a data: URL. */
export function encode(c: HTMLCanvasElement, maxBytes: number): string {
  const tryType = (type: string) => {
    let q = 0.86, d = c.toDataURL(type, q);
    if (!d.startsWith('data:' + type)) return null;
    while (d.length * 0.75 > maxBytes && q > 0.4) { q -= 0.08; d = c.toDataURL(type, q); }
    return d;
  };
  return tryType('image/webp') ?? tryType('image/jpeg') ?? c.toDataURL('image/jpeg', 0.7);
}

/** One call for a new upload: shrink to the limits and encode. */
export async function prepare(file: File, live: boolean): Promise<string> {
  const lim = photoLimits(live);
  const im = await loadImage(file);
  return encode(render(im, { turns: 0, ratio: null, zoom: 1, cx: 0.5, cy: 0.5, edge: lim.edge }), lim.bytes);
}
