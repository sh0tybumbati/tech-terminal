// Code 39 barcode drawn as an SVG for the pass on screen (the data and widths live in the shared file the email also uses).
import { code39Widths } from '../supabase/functions/_shared/code39';
export { CODE39, code39Widths } from '../supabase/functions/_shared/code39';

export function barcodeSvg(text: string, opts: { height?: number; color?: string; module?: number } = {}): SVGSVGElement {
  const mod = opts.module ?? 1.6, h = opts.height ?? 44, widths = code39Widths(text);
  const total = widths.reduce((a, b) => a + b, 0) * mod;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${total} ${h}`);
  svg.setAttribute('width', String(total));
  svg.setAttribute('height', String(h));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Barcode ' + text);
  let x = 0;
  widths.forEach((w, i) => {
    if (i % 2 === 0) {
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('x', String(x)); r.setAttribute('y', '0'); r.setAttribute('width', String(w * mod)); r.setAttribute('height', String(h));
      r.setAttribute('fill', opts.color ?? 'currentColor');
      svg.append(r);
    }
    x += w * mod;
  });
  return svg;
}
